import { describe, it, expect, vi } from 'vitest';
import { fireEvent, within } from '@testing-library/react';
import supernova from '../../src/index';
import { mountObject } from '../helpers/object-host';

/** The reader's text size through the object itself, which keeps it while no conversation is on screen. */
vi.mock('@nebula.js/stardust', async () => (await import('../helpers/object-host')).nebulaHooks());

const ROWS = [1, 2].map((n) => [
    { qText: String(n), qNum: n, qElemNumber: n },
    { qText: 'Ada', qElemNumber: 0, qState: 'O' },
    { qText: `message ${n}`, qNum: 'NaN' },
    { qText: '1', qNum: 1 },
]);

/** A layout over the first of the messages: `count` of them, as a selection leaves. */
const layoutWith = (chatbox = {}, count = ROWS.length) => ({
    qInfo: { qId: 'obj' },
    qHyperCube: {
        qSize: { qcx: 4, qcy: count },
        qDimensionInfo: [
            { cId: 'd_msgid', qGroupFieldDefs: ['MsgId'] },
            { cId: 'd_author', qGroupFieldDefs: ['Author'] },
        ],
        qMeasureInfo: [{ cId: 'm_text' }, { cId: 'm_dupcheck' }],
        qDataPages: [
            {
                qArea: { qTop: 0, qLeft: 0, qWidth: 4, qHeight: count },
                qMatrix: ROWS.slice(0, count),
            },
        ],
    },
    chatbox: { virtualize: false, dateSeparators: false, ...chatbox },
});

const control = (element) => within(element).queryByRole('combobox', { name: 'Text size' });
const pick = (element, size) =>
    fireEvent.change(control(element), { target: { value: String(size) } });
/** The size the conversation is drawn at; '' while it follows the density. */
const drawnAt = (element) => element.firstElementChild.style.getPropertyValue('--cqs-read-size');

describe('the text size, through the object', () => {
    it('stays as the reader picked it through a selection without messages', async () => {
        const { element, relayout } = await mountObject(supernova, {
            layout: layoutWith(),
            rows: ROWS,
        });
        expect(drawnAt(element)).toBe('');
        pick(element, 24);
        expect(drawnAt(element)).toBe('24px');

        await relayout(layoutWith({}, 0));
        expect(element).toHaveTextContent('No messages for the current selection.');
        expect(control(element)).toBeNull();

        // Regression (#89): the conversation came back in the size of the setting.
        await relayout(layoutWith());
        expect(control(element)).toHaveValue('24');
        expect(drawnAt(element)).toBe('24px');
    });

    it('is the setting’s when that was changed meanwhile', async () => {
        const { element, relayout } = await mountObject(supernova, {
            layout: layoutWith(),
            rows: ROWS,
        });
        pick(element, 24);
        await relayout(layoutWith({ fontSize: 18 }, 0));
        await relayout(layoutWith({ fontSize: 18 }));
        expect(control(element)).toHaveValue('18');
        expect(drawnAt(element)).toBe('18px');
    });

    it('does not come back once the setting has won', async () => {
        const { element, relayout } = await mountObject(supernova, {
            layout: layoutWith(),
            rows: ROWS,
        });
        pick(element, 24);
        // A developer changes the setting, and changes it back.
        await relayout(layoutWith({ fontSize: 18 }));
        expect(drawnAt(element)).toBe('18px');
        await relayout(layoutWith());
        expect(drawnAt(element)).toBe('');

        await relayout(layoutWith({}, 0));
        await relayout(layoutWith());
        expect(control(element)).toHaveValue('0');
        expect(drawnAt(element)).toBe('');
    });
});
