import { act, render } from '@testing-library/react';
import { vi } from 'vitest';
import { flushPromises } from '../fakes/engine';

/**
 * The object itself, outside Sense.
 *
 * src/index.js runs on nebula's hooks, which work only inside nebula. React's own have the same
 * contract, so they stand in here, and the object's component runs as a React component. What nebula
 * hands the object — the layout, the model, the element — comes from `host`.
 *
 * A test file that mounts the object puts the hooks in place, and imports the object itself:
 *
 *     import supernova from '../../src/index';
 *
 *     vi.mock('@nebula.js/stardust', async () =>
 *         (await import('../helpers/object-host')).nebulaHooks()
 *     );
 *
 * This file cannot import it for them: the object imports nebula, whose stand-in is waiting for this file.
 */
export const host = { current: null };

/** What the object imports from nebula, on React's hooks. */
export async function nebulaHooks() {
    const { useEffect, useRef, useState } = await import('react');
    return {
        // As nebula's: not while React is at work, or the object could not have React draw it there and then.
        useEffect: (effect, deps) =>
            useEffect(() => {
                let current = true;
                let teardown;
                queueMicrotask(() => {
                    if (current) teardown = effect();
                });
                return () => {
                    current = false;
                    teardown?.();
                };
            }, deps),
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
        onContextMenu: (callback) => {
            host.current.contextMenu = callback;
        },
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
}

/**
 * Put the object on a sheet, over a cube with these rows. `styles` is what the theme answers, and `model`
 * holds what the object's model answers in another way than here.
 */
export async function mountObject(
    supernova,
    { layout, rows, app = null, styles = {}, model = {} }
) {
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
                { qArea: area, qMatrix: rows.slice(area.qTop, area.qTop + area.qHeight) },
            ]),
            ...model,
        },
        theme: {
            name: () => 'test',
            getStyle: (_base, _path, attribute) => styles[attribute],
            getColorPickerColor: () => '#000',
        },
        rect: { width: 900, height: 600 },
        selections: { isActive: () => host.current.selecting === true },
        interactions: { active: true, select: true },
        keyboard: { enabled: true, active: true },
        contextMenu: null,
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
        /** Take the object off its sheet. */
        unmount: view.unmount,
        /** Give the object a new layout, as a property change does. */
        relayout: async (next) => {
            host.current.layout = next;
            view.rerender(<Host />);
            await act(flushPromises);
        },
        /** Right-click a part of the object, and choose an item from its menu. */
        choose: async (label, target = element) => {
            const items = new Map();
            const menu = { addItem: (item) => items.set(item.translation, item) };
            host.current.contextMenu(menu, { target });
            act(() => items.get(label).select());
            await act(flushPromises);
        },
    };
}
