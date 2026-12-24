import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fitTables, keepFitted } from '../../src/ui/fit-tables';
import { layOutTables } from '../helpers/table-layout';

/**
 * Put a message with a table on the page.
 *
 * @param {...Array<string>} rows - The text of its cells.
 * @returns {Element} The table.
 */
function draw(...rows) {
    const message = document.createElement('div');
    message.setAttribute('data-row', '0');
    const table = message.appendChild(document.createElement('table'));
    for (const cells of rows) {
        const row = table.insertRow();
        for (const text of cells) row.insertCell().textContent = text;
    }
    document.body.append(message);
    return table;
}

/** Say what was done to a table to make it fit. */
const done = (table) => ({
    tight: table.getAttribute('data-tight'),
    size: table.style.fontSize,
    split: [...table.querySelectorAll('td')]
        .filter((cell) => cell.style.overflowWrap === 'anywhere')
        .map((cell) => cell.textContent),
});

const NOTHING = { tight: null, size: '', split: [] };
const MONTHS = ['North', '12,450', '13,100', '11,980'];
const LINK = ['4711', 'https://support.example.com/tickets/4711', 'Ada'];
const TAX = ['Die Umsatzsteuervoran', '1,250,000', '1,312,500'];

let page;
beforeEach(() => {
    page = layOutTables(400);
});
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

describe('fitTables', () => {
    /** Fit a table with these cells to a room, and say what was done to it. */
    const fitted = (cells, room) => {
        page.room = room;
        const table = draw(cells);
        fitTables([table]);
        return done(table);
    };

    it('leaves a table that fits as it is', () => {
        expect(fitted(MONTHS, 210)).toEqual(NOTHING);
    });

    it('takes space from around the words first, and makes the text smaller after that', () => {
        expect(fitted(MONTHS, 200)).toEqual({ ...NOTHING, tight: '' });
        const sizes = [170, 150, 130].map((room) => fitted(MONTHS, room));
        expect(sizes).toEqual([
            { tight: '', size: 'max(9px, 0.9em)', split: [] },
            { tight: '', size: 'max(9px, 0.8em)', split: [] },
            { tight: '', size: 'max(9px, 0.7em)', split: [] },
        ]);
    });

    it('splits a long address before it makes the text smaller, and nothing beside it', () => {
        expect(fitted(LINK, 200)).toEqual({ tight: '', size: '', split: [LINK[1]] });
    });

    it('takes the last of the space before it splits a word', () => {
        expect(fitted(TAX, 180)).toEqual({ tight: 'most', size: 'max(9px, 0.7em)', split: [] });
    });

    it('splits words before numbers, whatever the size', () => {
        const [word, ...numbers] = TAX;
        expect(fitted(TAX, 140)).toEqual({ tight: 'most', size: 'max(9px, 0.7em)', split: [word] });
        // The text is made as small as it gets before a number is cut in two.
        expect(fitted(TAX, 115)).toEqual({
            tight: 'most',
            size: 'max(9px, 0.55em)',
            split: [word],
        });
        expect(fitted(TAX, 80)).toEqual({
            tight: 'most',
            size: 'max(9px, 0.55em)',
            split: [word, ...numbers],
        });
    });

    it('leaves a column whole that is narrow already', () => {
        const cells = ['Ada', ...TAX];
        expect(fitted(cells, 160).split).toEqual([TAX[0]]);
    });

    it('keeps a number that is alone in its cell on one line, and other text not', () => {
        page.room = 2000;
        const whole = ['2026-12-24', '1 250 000', '−62,500', '00:12:31', '45MB', '١٬٢٥٠'];
        const other = [
            '',
            '–',
            'Sales 2026',
            'SEK 480,000',
            'release-2026',
            '6cd48900-fe61-4b69-921e',
        ];
        const table = draw(whole, other);
        fitTables([table]);
        const kept = [...table.querySelectorAll('td')].filter(
            (cell) => cell.style.whiteSpace === 'nowrap'
        );
        expect(kept.map((cell) => cell.textContent)).toEqual(whole);
    });

    it('lets a date break after a hyphen when nothing else is left', () => {
        page.room = 60;
        const table = draw(['2026-12-24', '2026-12-25']);
        fitTables([table]);
        expect([...table.rows[0].cells].map((cell) => cell.style.whiteSpace)).toEqual(['', '']);
    });

    it('counts only the room inside what a table is in, such as a quote', () => {
        page.room = 200;
        const table = draw(MONTHS);
        table.parentElement.style.paddingLeft = '30px';
        fitTables([table]);
        expect(done(table).tight).toBe('');
    });

    it('starts over, so a table has nothing left of it once there is room', () => {
        page.room = 80;
        const table = draw(TAX);
        fitTables([table]);
        page.room = 400;
        fitTables([table]);
        expect(done(table)).toEqual(NOTHING);
        expect([...table.rows[0].cells].map((cell) => cell.style.minWidth)).toEqual(['', '', '']);
    });

    it('fits each table by itself, and all of them in a few layouts of the page', () => {
        page.room = 130;
        const tables = Array.from({ length: 60 }, (_, index) =>
            draw([MONTHS, LINK, TAX][index % 3])
        );
        fitTables(tables);
        expect(done(tables[0])).toEqual({ tight: '', size: 'max(9px, 0.7em)', split: [] });
        expect(done(tables[1]).split).toEqual([LINK[1]]);
        expect(done(tables[2]).split).toEqual([TAX[0]]);
        // One for each thing that can be done, whatever the number of tables.
        expect(page.layouts).toBeLessThanOrEqual(9);
    });
});

describe('keepFitted', () => {
    /** Stand in for the browser's own observer, and for its frames, which come at once here. */
    function watchSizes() {
        const watching = new Set();
        vi.stubGlobal(
            'ResizeObserver',
            class {
                seen = [];
                constructor(tell) {
                    this.tell = tell;
                    watching.add(this);
                }
                observe(element) {
                    this.seen.push(element);
                }
                disconnect() {
                    watching.delete(this);
                }
            }
        );
        vi.stubGlobal('requestAnimationFrame', (run) => run());
        vi.stubGlobal('cancelAnimationFrame', () => {});
        return watching;
    }

    it('fits a table again when the list around it has less room, or more', () => {
        const watching = watchSizes();
        const table = draw(MONTHS);
        fitTables([table]);
        keepFitted(table);
        const [observer] = watching;
        // The row tells that there is room again: a table that was made smaller stays as it is.
        expect(observer.seen).toEqual([table.closest('[data-row]'), table]);
        page.room = 150;
        observer.tell();
        expect(done(table).size).toBe('max(9px, 0.8em)');
        page.room = 400;
        observer.tell();
        expect(done(table)).toEqual(NOTHING);
    });

    it('does nothing about the resize that fitting makes, so it comes to an end', () => {
        const watching = watchSizes();
        const table = draw(MONTHS);
        keepFitted(table);
        page.room = 150;
        const [observer] = watching;
        observer.tell();
        const touched = vi.spyOn(table, 'removeAttribute');
        observer.tell();
        expect(touched).not.toHaveBeenCalled();
    });

    it('stops when the message goes', () => {
        const watching = watchSizes();
        const stop = keepFitted(draw(MONTHS));
        expect(watching.size).toBe(1);
        stop();
        expect(watching.size).toBe(0);
    });
});
