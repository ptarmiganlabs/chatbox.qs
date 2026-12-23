import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, within } from '@testing-library/react';
import supernova from '../../src/index';
import { flushPromises } from '../fakes/engine';
import { mountObject } from '../helpers/object-host';

/**
 * The object on a sheet with a colour of its own, in a theme whose background is see-through, as Sense
 * Classic's is (GOTCHAS 64). The sheet shows through the object, so what covers messages takes its colour.
 * An exported page lies on no sheet, and does not.
 */
vi.mock('@nebula.js/stardust', async () => (await import('../helpers/object-host')).nebulaHooks());

const SENSE_CLASSIC = { backgroundColor: 'transparent', color: '#595959' };
const row = (n) => [
    { qText: String(n), qNum: n, qElemNumber: n },
    { qText: 'Ada', qElemNumber: 0, qState: 'O' },
    { qText: `message ${n}`, qNum: 'NaN' },
    { qText: '1', qNum: 1 },
];
const rows = [1, 2, 3].map(row);
const layout = {
    qInfo: { qId: 'obj' },
    qHyperCube: {
        qSize: { qcx: 4, qcy: rows.length },
        qDimensionInfo: [
            { cId: 'd_msgid', qGroupFieldDefs: ['MsgId'] },
            { cId: 'd_author', qGroupFieldDefs: ['Author'] },
        ],
        qMeasureInfo: [{ cId: 'm_text' }, { cId: 'm_dupcheck' }],
        qDataPages: [
            { qArea: { qTop: 0, qLeft: 0, qWidth: 4, qHeight: rows.length }, qMatrix: rows },
        ],
    },
    chatbox: { virtualize: false },
};
const mount = (styles) => mountObject(supernova, { layout, rows, styles });
const surfaceOf = (element) => element.style.getPropertyValue('--cqs-surface');

let saved;
beforeEach(() => {
    saved = [];
    URL.createObjectURL = vi.fn((blob) => {
        saved.push(blob);
        return 'blob:test';
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    document.body.style.backgroundColor = '#cfe3f7';
});
afterEach(() => {
    vi.restoreAllMocks();
    document.body.removeAttribute('style');
    document.body.replaceChildren();
});

describe('a sheet with a colour of its own, seen through the object', () => {
    it('gives its colour to what covers messages', async () => {
        const { element } = await mount(SENSE_CLASSIC);
        expect(surfaceOf(element)).toBe('rgba(207, 227, 247, 1)');
        expect(element.style.getPropertyValue('--cqs-bg')).toBe('transparent');
    });

    it('is followed when it changes, as when an author picks another', async () => {
        const { element, unmount } = await mount(SENSE_CLASSIC);
        document.body.style.backgroundColor = '#fff4d6';
        await act(flushPromises);
        expect(surfaceOf(element)).toBe('rgba(255, 244, 214, 1)');
        // Too dark for the theme's text, and light again.
        document.body.style.backgroundColor = '#0b2447';
        await act(flushPromises);
        expect(surfaceOf(element)).toBe('rgba(255, 255, 255, 1)');
        unmount();
        document.body.style.backgroundColor = '#cfe3f7';
        await act(flushPromises);
        expect(surfaceOf(element)).toBe('rgba(255, 255, 255, 1)');
    });

    it('is looked at again when the object draws again', async () => {
        // A colour from a stylesheet: nothing changes on the sheet's own elements.
        document.body.removeAttribute('style');
        const css = document.head.appendChild(document.createElement('style'));
        css.textContent = 'body { background-color: #cfe3f7; }';
        const { element, relayout } = await mount(SENSE_CLASSIC);
        expect(surfaceOf(element)).toBe('rgba(207, 227, 247, 1)');
        css.textContent = 'body { background-color: #fff4d6; }';
        await relayout({ ...layout });
        expect(surfaceOf(element)).toBe('rgba(255, 244, 214, 1)');
        css.remove();
    });

    it('is neither used nor watched in a theme whose background covers', async () => {
        const observe = vi.spyOn(MutationObserver.prototype, 'observe');
        const { element } = await mount({ backgroundColor: '#FFFFFF', color: '#404040' });
        expect(surfaceOf(element)).toBe('#FFFFFF');
        expect(observe.mock.calls.map(([node]) => node)).not.toContain(document.body);
    });

    it('is left out of an export', async () => {
        const { element, choose } = await mount(SENSE_CLASSIC);
        await choose('Export conversation…');
        const dialog = within(within(element).getByRole('dialog'));
        fireEvent.click(dialog.getByRole('radio', { name: 'HTML' }));
        fireEvent.click(dialog.getByRole('button', { name: 'Export' }));
        for (let i = 0; i < 20 && !saved.length; i++) await act(flushPromises);
        const html = await saved.at(-1).text();
        expect(html).toMatch(/--cqs-surface:\s*rgba\(255, 255, 255, 1\)/);
        expect(html).not.toContain('207, 227, 247');
    });
});
