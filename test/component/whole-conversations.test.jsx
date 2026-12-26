import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, within } from '@testing-library/react';
import supernova from '../../src/index';
import { forgetStates } from '../../src/qix/whole-conversations';
import { flushPromises } from '../fakes/engine';
import { host, mountObject } from '../helpers/object-host';

/** Whole conversations through the object itself: the cube beside it, and what becomes of that one. */
vi.mock('@nebula.js/stardust', async () => (await import('../helpers/object-host')).nebulaHooks());

/** The messages in the conversations a selection reaches, and how many of them match it. */
const COUNT = 6;
const MATCHING = 2;

/** The object's cube as a developer sets it up: `text` is the message text measure's expression. */
const cubeOf = (text, { thread = 'Thread', attributes = [] } = {}) => ({
    qDimensions: [
        {
            qDef: { cId: 'd_msgid', qFieldDefs: ['MsgId'] },
            qAttributeExpressions: attributes.map((qExpression) => ({ qExpression })),
        },
        { qDef: { cId: 'd_author', qFieldDefs: ['Author'] } },
        ...(thread ? [{ qDef: { cId: 'd_thread', qFieldDefs: [thread] } }] : []),
    ],
    qMeasures: [{ qDef: { cId: 'm_text', qDef: text, qLabel: 'Message' } }],
});

/** The rows of a cube, `rows` of them: each message says which expression it was read with. */
const pagesOf = (cube, rows, areas) =>
    areas.map((area) => ({
        qArea: area,
        qMatrix: Array.from({ length: rows }, (_, i) => [
            ...cube.qDimensions.map(({ qDef }) => ({
                qText: { d_msgid: String(i + 1), d_author: 'Ada' }[qDef.cId] ?? '1',
                qNum: qDef.cId === 'd_msgid' ? i + 1 : 1,
                qElemNumber: qDef.cId === 'd_msgid' ? i + 1 : 0,
                qState: 'O',
            })),
            { qText: `${cube.qMeasures[0].qDef.qDef} ${i + 1}`, qNum: 'NaN' },
        ]).slice(area.qTop, area.qTop + area.qHeight),
    }));

/**
 * What the engine answers for a cube. A measure with a label is that label here: its expression is not
 * told. The first thousand rows come along, which is all of them in a conversation as short as this.
 */
const layoutOf = (cube, rows) => ({
    qSize: { qcx: cube.qDimensions.length + 1, qcy: rows },
    qDimensionInfo: cube.qDimensions.map(({ qDef }) => ({
        cId: qDef.cId,
        qGroupFieldDefs: qDef.qFieldDefs,
    })),
    qMeasureInfo: [{ cId: 'm_text', qFallbackTitle: 'Message' }],
    qDataPages: pagesOf(cube, rows, [
        { qTop: 0, qLeft: 0, qWidth: cube.qDimensions.length + 1, qHeight: 1000 },
    ]),
});

/**
 * An engine with the object's cube in it, and Qlik's client in front of it.
 *
 * A session object is made from the definition it is given and does not change when the object does.
 * Destroyed, it answers nothing more. Its layout is one object for as long as it lives, brought up to
 * date by every answer (GOTCHAS 77).
 */
function engineWith(cube) {
    const engine = {
        /** The object's cube, as it is now; the messages that match the selection; and those around them. */
        cube,
        matching: MATCHING,
        around: COUNT,
        /** The widened cubes made, and the ids of those destroyed. */
        copies: [],
        released: [],
        /** What making a cube waits for, and what reading the object's properties waits for. */
        making: null,
        reading: null,
        refuses: false,
        addSessionAlternateState: vi.fn(async () => ({})),
        clearAll: vi.fn(async () => {}),
        destroySessionObject: vi.fn(async (id) => {
            if (id !== 'probe') engine.released.push(id);
            return true;
        }),
        createSessionObject: vi.fn(async (definition) => {
            if (!definition.qHyperCubeDef) return { id: 'probe', getLayout: async () => ({}) };
            const made = structuredClone(definition.qHyperCubeDef);
            const id = `copy${engine.copies.length + 1}`;
            let changed = null;
            const alive = (answer) => {
                if (engine.released.includes(id)) throw new Error('Object not found');
                return answer;
            };
            const layout = { qHyperCube: {} };
            const copy = {
                id,
                made,
                on: (_event, handler) => (changed = handler),
                removeListener: () => (changed = null),
                changes: () => changed?.(),
                getLayout: vi.fn(async () => {
                    Object.assign(layout.qHyperCube, alive(layoutOf(made, engine.around)));
                    return layout;
                }),
                getHyperCubeData: vi.fn(async (_path, areas) =>
                    alive(pagesOf(made, engine.around, areas))
                ),
            };
            engine.copies.push(copy);
            await engine.making;
            if (engine.refuses) throw new Error('Invalid parameters');
            return copy;
        }),
        /** The object's own layout: another one after every change and every selection. */
        layout: (chatbox = {}) => ({
            qInfo: { qId: 'obj' },
            qHyperCube: layoutOf(engine.cube, engine.matching),
            // Every row drawn: jsdom lays nothing out for the virtualizer to work from.
            chatbox: { virtualize: false, wholeConversations: true, ...chatbox },
        }),
        /** What the object's model answers. */
        model: {
            getEffectiveProperties: vi.fn(async () => {
                const properties = { qHyperCubeDef: structuredClone(engine.cube) };
                await engine.reading;
                return properties;
            }),
            getHyperCubeData: vi.fn(async (_path, areas) =>
                pagesOf(engine.cube, engine.matching, areas)
            ),
        },
        /** The widened cubes the engine still holds. */
        held: () => engine.copies.filter(({ id }) => !engine.released.includes(id)),
    };
    return engine;
}

/**
 * Put the object on a sheet, over what the engine holds.
 *
 * `change` gives the object another cube. `select` leaves so many messages that match and so many around
 * them, and tells the object and its widened cube, in the order given.
 */
const mount = async (engine, chatbox) => {
    const mounted = await mountObject(supernova, {
        layout: engine.layout(chatbox),
        rows: [],
        app: engine,
        model: engine.model,
    });
    return {
        ...mounted,
        change: (cube) => {
            engine.cube = cube;
            return mounted.relayout(engine.layout(chatbox));
        },
        select: async ([matching, around], order = ['object', 'widened']) => {
            Object.assign(engine, { matching, around });
            const tell = {
                object: () => mounted.relayout(engine.layout(chatbox)),
                widened: () =>
                    act(async () => {
                        for (const copy of engine.held()) copy.changes();
                        await flushPromises();
                    }),
            };
            for (const told of order) await tell[told]();
        },
    };
};

/** The messages on the screen, as `expression number`; null while no conversation is drawn. */
const shown = (element) => {
    const list = within(element).queryByRole('list');
    return (
        list &&
        [...list.querySelectorAll('[data-message-index]')].map(
            (node) => /(?:old|new) \d/.exec(node.textContent)?.[0]
        )
    );
};
const messages = (text, count = COUNT) =>
    Array.from({ length: count }, (_, i) => `${text} ${i + 1}`);

describe('whole conversations, when something is selected', () => {
    beforeEach(() => forgetStates());

    it.each([
        ['object', 'widened'],
        ['widened', 'object'],
    ])(
        'shows the conversations of this selection, told of by the %s cube first',
        async (...order) => {
            const engine = engineWith(cubeOf('old'));
            const { element, select } = await mount(engine);
            expect(shown(element)).toEqual(messages('old', 6));
            await select([1, 3], order);
            expect(shown(element)).toEqual(messages('old', 3));
            await select([2, 5], order);
            expect(shown(element)).toEqual(messages('old', 5));
        }
    );

    it('shows them where only the messages around the matching ones are others', async () => {
        const engine = engineWith(cubeOf('old'));
        const { element, select } = await mount(engine);
        await select([MATCHING, 4], ['widened']);
        expect(shown(element)).toEqual(messages('old', 4));
    });

    it('shows them once a selection in the object itself is confirmed', async () => {
        const engine = engineWith(cubeOf('old'));
        const { element, select, relayout } = await mount(engine);
        host.current.selecting = true;
        await select([1, 3], ['widened']);
        expect(shown(element)).toEqual(messages('old', 6));

        host.current.selecting = false;
        await relayout(engine.layout());
        expect(shown(element)).toEqual(messages('old', 3));
    });
});
