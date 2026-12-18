import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, within } from '@testing-library/react';
import supernova from '../../src/index';
import { flushPromises } from '../fakes/engine';

/**
 * The message order through the object itself: the button, the rows read, the list and a snapshot.
 *
 * src/index.js runs on nebula's hooks, which work only inside nebula. React's own have the same
 * contract, so they stand in here, and the object's component runs as a React component. What nebula
 * hands the object — the layout, the model, the element — comes from `host`.
 */
const host = vi.hoisted(() => ({ current: null }));

vi.mock('@nebula.js/stardust', async () => {
    const { useEffect, useRef, useState } = await import('react');
    return {
        useEffect,
        useRef,
        useState,
        useElement: () => host.current.element,
        useModel: () => host.current.model,
        useApp: () => host.current.app,
        useTheme: () => host.current.theme,
        useRect: () => host.current.rect,
        useSelections: () => host.current.selections,
        useInteractionState: () => host.current.interactions,
        useKeyboard: () => host.current.keyboard,
        useLayout: () => host.current.layout,
        useStaleLayout: () => host.current.layout,
        onContextMenu: () => {},
        onTakeSnapshot: (callback) => {
            host.current.takeSnapshot = callback;
        },
        // As nebula's: the previous value stays while a newer promise is in flight.
        usePromise: (make, deps) => {
            const [settled, setSettled] = useState([undefined, undefined]);
            useEffect(() => {
                let current = true;
                make().then(
                    (value) => current && setSettled([value, undefined]),
                    (error) => current && setSettled([undefined, error])
                );
                return () => {
                    current = false;
                };
            }, deps);
            return settled;
        },
    };
});

const row = (n) => [
    { qText: String(n), qNum: n, qElemNumber: n },
    { qText: 'Ada', qElemNumber: 0, qState: 'O' },
    { qText: `message ${n}`, qNum: 'NaN' },
    { qText: '1', qNum: 1 },
];
const COUNT = 6;
const ROWS = Array.from({ length: COUNT }, (_, i) => row(i + 1));

/** A layout over the six messages, as the engine evaluates it, with its first page. */
const layoutWith = (chatbox = {}, held = COUNT) => ({
    qInfo: { qId: 'obj' },
    qHyperCube: {
        qSize: { qcx: 4, qcy: COUNT },
        qDimensionInfo: [
            { cId: 'd_msgid', qGroupFieldDefs: ['MsgId'] },
            { cId: 'd_author', qGroupFieldDefs: ['Author'] },
        ],
        qMeasureInfo: [{ cId: 'm_text' }, { cId: 'm_dupcheck' }],
        qDataPages: [
            {
                qArea: { qTop: 0, qLeft: 0, qWidth: 4, qHeight: held },
                qMatrix: ROWS.slice(0, held),
            },
        ],
    },
    // Every row drawn: jsdom lays nothing out for the virtualizer to work from.
    chatbox: { virtualize: false, dateSeparators: false, ...chatbox },
});

/**
 * An app that makes a widened cube beside the object: `held` rows of the six, which a selection
 * changes at once, whatever layout the object still has of it.
 */
function widenedApp(layout) {
    const app = {
        held: COUNT,
        wide: null,
        addSessionAlternateState: async () => ({}),
        clearAll: async () => {},
        destroySessionObject: async () => true,
        createSessionObject: async (definition) => {
            if (!definition.qHyperCubeDef) return { id: 'probe', getLayout: async () => ({}) };
            app.wide = {
                id: 'wide',
                on: () => {},
                removeListener: () => {},
                getLayout: async () => ({
                    qHyperCube: {
                        ...layout.qHyperCube,
                        qSize: { qcx: 4, qcy: app.held },
                        qDataPages: [],
                    },
                }),
                getHyperCubeData: vi.fn(async (_path, [area]) => [
                    {
                        qArea: area,
                        qMatrix: ROWS.slice(0, app.held).slice(area.qTop, area.qTop + area.qHeight),
                    },
                ]),
            };
            return app.wide;
        },
    };
    return app;
}

/** Put the object on a sheet. */
async function mount(layout, app = null) {
    const element = document.createElement('div');
    document.body.append(element);
    host.current = {
        app,
        element,
        layout,
        model: {
            getProperties: async () => ({}),
            getEffectiveProperties: async () => ({ qHyperCubeDef: { qDimensions: [] } }),
            getHyperCubeData: vi.fn(async (_path, [area]) => [
                { qArea: area, qMatrix: ROWS.slice(area.qTop, area.qTop + area.qHeight) },
            ]),
        },
        theme: { name: () => 'test', getStyle: () => undefined, getColorPickerColor: () => '#000' },
        rect: { width: 900, height: 600 },
        selections: { isActive: () => host.current.selecting === true },
        interactions: { active: true, select: true },
        keyboard: { enabled: true, active: true },
        takeSnapshot: null,
    };
    const { component } = supernova({});
    /** Runs the object's component; it draws into `element`, not here. */
    function Host() {
        component();
        return null;
    }
    const view = render(<Host />);
    await act(flushPromises);
    return {
        element,
        model: host.current.model,
        /** Give the object a new layout, as a property change does. */
        relayout: async (next) => {
            host.current.layout = next;
            view.rerender(<Host />);
            await act(flushPromises);
        },
    };
}

const shown = (element) =>
    [...within(element).getByRole('list').querySelectorAll('[data-message-index]')].map(
        (node) => node.textContent.match(/message (\d+)/)[1]
    );
const button = (element) => within(element).getByRole('button', { name: 'Show newest first' });
const press = async (element) => {
    fireEvent.click(button(element));
    await act(flushPromises);
};
const OLDEST_FIRST = ['1', '2', '3', '4', '5', '6'];
const NEWEST_FIRST = [...OLDEST_FIRST].reverse();

describe('the message order, through the object', () => {
    it('opens on the oldest message, and flips both ways without asking the engine for rows', async () => {
        const { element, model } = await mount(layoutWith());
        expect(shown(element)).toEqual(OLDEST_FIRST);
        expect(button(element)).toHaveAttribute('aria-pressed', 'false');

        await press(element);
        expect(shown(element)).toEqual(NEWEST_FIRST);
        expect(button(element)).toHaveAttribute('aria-pressed', 'true');

        await press(element);
        expect(shown(element)).toEqual(OLDEST_FIRST);
        expect(model.getHyperCubeData).not.toHaveBeenCalled();
    });

    it('reads the other end past Maximum messages, keeping the old view up until it arrives', async () => {
        const { element, model } = await mount(layoutWith({ maxMessages: 2 }, 2));
        expect(shown(element)).toEqual(['1', '2']);
        expect(element).toHaveTextContent('Showing the oldest 2 of 6 messages.');

        let arrive;
        model.getHyperCubeData.mockImplementationOnce(
            (_path, [area]) =>
                new Promise((resolve) => {
                    arrive = () =>
                        resolve([
                            {
                                qArea: area,
                                qMatrix: ROWS.slice(area.qTop, area.qTop + area.qHeight),
                            },
                        ]);
                })
        );
        await press(element);
        // Never the oldest rows the other way round; the button says at once what was asked.
        expect(shown(element)).toEqual(['1', '2']);
        expect(button(element)).toHaveAttribute('aria-pressed', 'true');

        arrive();
        await act(flushPromises);
        expect(shown(element)).toEqual(['6', '5']);
        expect(element).toHaveTextContent('Showing the newest 2 of 6 messages.');
    });

    it('keeps the conversation and the button when the other end cannot be read, and can try again', async () => {
        const { element, model } = await mount(layoutWith({ maxMessages: 2 }, 2));
        model.getHyperCubeData.mockRejectedValue(new Error('refused'));
        await press(element);
        expect(element).not.toHaveTextContent('Could not load the conversation');
        expect(shown(element)).toEqual(['1', '2']);
        expect(button(element)).toHaveAttribute('aria-pressed', 'false');
        expect(element).toHaveTextContent('the engine could not read the other end');

        model.getHyperCubeData.mockImplementation(async (_path, [area]) => [
            { qArea: area, qMatrix: ROWS.slice(area.qTop, area.qTop + area.qHeight) },
        ]);
        await press(element);
        expect(shown(element)).toEqual(['6', '5']);
    });

    it('reads no widened rows while a selection is open, when that cube is not the size it was', async () => {
        const layout = layoutWith({ maxMessages: 2, wholeConversations: true }, 2);
        const app = widenedApp(layout);
        const { element, relayout } = await mount(layout, app);
        expect(element).toHaveTextContent('matching the selection');
        expect(shown(element)).toEqual(['1', '2']);

        // The selection opens between two renders, and the widened cube shrinks to it at once: the
        // click itself is turned down, and says why.
        host.current.selecting = true;
        app.held = 2;
        app.wide.getHyperCubeData.mockClear();
        await press(element);
        expect(app.wide.getHyperCubeData).not.toHaveBeenCalled();
        expect(shown(element)).toEqual(['1', '2']);
        expect(element).toHaveTextContent('confirm or cancel the selection first');
        // And from the next render on the button itself says so.
        await relayout({ ...layout });
        expect(
            within(element).getByRole('button', {
                name: 'Message order: confirm or cancel the selection first',
            })
        ).toBeDisabled();

        // Cancelled: every row is back, and the button with them.
        host.current.selecting = false;
        app.held = COUNT;
        await relayout({ ...layout });
        await press(element);
        expect(shown(element)).toEqual(['6', '5']);
    });

    it("reads the other end of the object's own cube while a selection is open", async () => {
        // Sense leaves that cube as it was until the selection is confirmed.
        const layout = layoutWith({ maxMessages: 2 }, 2);
        const { element, relayout } = await mount(layout);
        host.current.selecting = true;
        await relayout({ ...layout });
        await press(element);
        expect(shown(element)).toEqual(['6', '5']);
    });

    it('flips at once while a selection is open when every row is already read', async () => {
        const { element, relayout } = await mount(layoutWith());
        host.current.selecting = true;
        await relayout(layoutWith());
        await press(element);
        expect(shown(element)).toEqual(NEWEST_FIRST);
    });

    it("gives the reader's pick up for good when the setting changes, even if it changes back", async () => {
        const { element, relayout } = await mount(layoutWith({ order: 'oldest' }));
        await press(element);
        expect(shown(element)).toEqual(NEWEST_FIRST);
        // Any other property change leaves the pick alone.
        await relayout(layoutWith({ order: 'oldest', showAvatars: false }));
        expect(shown(element)).toEqual(NEWEST_FIRST);

        await relayout(layoutWith({ order: 'newest' }));
        expect(shown(element)).toEqual(NEWEST_FIRST);
        await relayout(layoutWith({ order: 'oldest' }));
        expect(shown(element)).toEqual(OLDEST_FIRST);
        expect(button(element)).toHaveAttribute('aria-pressed', 'false');
    });

    it('draws an export in the order the reader had, from the top, without the button', async () => {
        const { element } = await mount(layoutWith({ order: 'oldest' }));
        await press(element);
        const copy = await host.current.takeSnapshot(JSON.parse(JSON.stringify(layoutWith())));

        const exported = await mount(copy);
        expect(shown(exported.element)).toEqual(NEWEST_FIRST);
        expect(
            within(exported.element).queryByRole('button', { name: 'Show newest first' })
        ).toBeNull();
        expect(exported.model.getHyperCubeData).not.toHaveBeenCalled();
    });

    it('leaves the button out when the panel switches it off', async () => {
        const { element } = await mount(layoutWith({ showOrderToggle: false }));
        expect(shown(element)).toEqual(OLDEST_FIRST);
        expect(within(element).queryByRole('button', { name: 'Show newest first' })).toBeNull();
    });
});
