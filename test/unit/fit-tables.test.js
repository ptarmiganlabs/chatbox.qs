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

/** Give a picture a size, as it has when it has loaded. */
const load = (picture, naturalWidth, naturalHeight = naturalWidth) =>
    Object.defineProperties(picture, {
        naturalWidth: { value: naturalWidth, configurable: true },
        naturalHeight: { value: naturalHeight, configurable: true },
    });

/** Put a picture into the first row of a table, before the text of a cell. */
function addPicture(table, column, width, height) {
    const picture = document.createElement('img');
    table.rows[0].cells[column].prepend(picture);
    return width ? load(picture, width, height) : picture;
}

/** Read the widths that a picture was given. */
const widthsOf = ({ style }) => [style.minWidth, style.width];

/** Say what was done to a table to make it fit. */
const done = (table) => ({
    tight: table.getAttribute('data-tight'),
    size: table.style.fontSize,
    split: [...table.querySelectorAll('td')]
        .filter((cell) => cell.style.overflowWrap === 'anywhere')
        .map((cell) => cell.textContent),
});

/** Read one property of the style of every cell. */
const styles = (table, property) =>
    [...table.querySelectorAll('td, th')].map((cell) => cell.style[property]);

/** List the cells that are kept on one line. */
const onOneLine = (table) =>
    [...table.querySelectorAll('td')]
        .filter((cell) => cell.style.whiteSpace === 'nowrap')
        .map((cell) => cell.textContent);

const NOTHING = { tight: null, size: '', split: [] };
const MONTHS = ['North', '12,450', '13,100', '11,980'];
const LINK = ['4711', 'https://support.example.com/tickets/4711', 'Ada'];
const TAX = ['Umsatzsteuervoranmeldung', '1,250,000', '١٬٣١٢٬٥٠٠'];
const NOTE = ['58,892', 'The reload stopped after the carrier table was read'];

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

    it.each([
        LINK[1],
        'ada.lovelace@support.example.com',
        'C:\\ProgramData\\Qlik\\Sense\\Log',
        'qsEow_userSyncTaskStatus',
        '735000000000001234567890',
    ])('splits %s before it makes the text smaller, and nothing beside it', (address) => {
        expect(fitted(['4711', address, 'Ada'], 150)).toEqual({
            tight: '',
            size: '',
            split: [address],
        });
    });

    it.each([
        'Umsatzsteuervoranmeldung,',
        '(Kundenbeziehungsmanagement)',
        'Körperschaftsteuer-Vorauszahlungen',
        'l’internationalisation',
        'Kundenbeziehungsmanagement'.normalize('NFD').replace('u', 'u\u0308'),
    ])('keeps %s whole, which is a long word and no address', (word) => {
        expect(fitted(['4711', word, 'Ada'], 180).split).toEqual([]);
    });

    it('keeps a split address wide enough to read, however small the text gets', () => {
        const table = draw(LINK);
        page.room = 106;
        fitTables([table]);
        expect(done(table)).toEqual({ tight: '', size: 'max(9px, 0.7em)', split: [LINK[1]] });
        expect(styles(table, 'minWidth')).toEqual(['', '6em', '']);
    });

    it('lets a unit go below its number before it makes the text smaller', () => {
        const table = draw(['412 ms', 'Q3 2026', 'Follow-up', '2026-12-24', '1 250 000 kr']);
        page.room = 336;
        fitTables([table]);
        expect(done(table)).toEqual({ ...NOTHING, tight: '' });
        expect(onOneLine(table)).toHaveLength(5);
        page.room = 280;
        fitTables([table]);
        expect(done(table)).toEqual({ ...NOTHING, tight: '' });
        // A new line could cut these in two.
        expect(onOneLine(table)).toEqual(['2026-12-24', '1 250 000 kr']);
    });

    it('keeps a unit beside its number where splitting an address makes room for it', () => {
        const table = draw(['412 ms', LINK[1]]);
        page.room = 200;
        fitTables([table]);
        expect(done(table).split).toEqual([LINK[1]]);
        expect(onOneLine(table)).toEqual(['412 ms']);
    });

    it('gives a sentence more room than its longest word needs, until the text is at 80%', () => {
        const table = draw(NOTE);
        page.room = 135;
        fitTables([table]);
        expect(done(table).size).toBe('max(9px, 0.8em)');
        expect(styles(table, 'minWidth')).toEqual(['', '8em']);
        page.room = 100;
        fitTables([table]);
        expect(done(table).size).toBe('max(9px, 0.8em)');
        expect(styles(table, 'minWidth')).toEqual(['', '']);
    });

    it('gives no such room to a heading, which may take a few lines', () => {
        const table = draw(NOTE);
        table.rows[0].cells[1].outerHTML = `<th>${NOTE[1]}</th>`;
        fitTables([table]);
        expect(styles(table, 'minWidth')).toEqual(['', '']);
    });

    it('keeps Japanese and Korean from getting one character on each line', () => {
        const table = draw(['りんご', 'データベース管理者', '서울', '58,892円']);
        table.rows[0].cells[0].outerHTML = '<th>りんご</th>';
        fitTables([table]);
        // Room for the whole word, or for eight characters of a longer one.
        expect(styles(table, 'minWidth')).toEqual(['3.2em', '8.2em', '2.2em', '1.2em']);
        expect(onOneLine(table)).toEqual(['58,892円']);
        page.room = 190;
        fitTables([table]);
        expect(done(table)).toEqual({ tight: '', size: 'max(9px, 0.8em)', split: [] });
        expect(styles(table, 'minWidth')).toEqual(['3.2em', '5.2em', '2.2em', '1.2em']);
    });

    it('takes the last of the space before it splits a word', () => {
        expect(fitted(TAX, 212)).toEqual({ tight: 'most', size: 'max(9px, 0.7em)', split: [] });
    });

    it('splits words before numbers, and into shorter pieces when the text is as small as it gets', () => {
        const [word, ...numbers] = TAX;
        const table = draw(TAX);
        const steps = [150, 115, 104, 80].map((room) => {
            page.room = room;
            fitTables([table]);
            const { size, split } = done(table);
            return { size, split, least: table.rows[0].cells[0].style.minWidth };
        });
        expect(steps).toEqual([
            { size: 'max(9px, 0.7em)', split: [word], least: '3em' },
            { size: 'max(9px, 0.55em)', split: [word], least: '3em' },
            { size: 'max(9px, 0.55em)', split: [word], least: '2em' },
            { size: 'max(9px, 0.55em)', split: [word, ...numbers], least: '' },
        ]);
    });

    it('splits words into shorter pieces before a date goes on in the next line', () => {
        const table = draw([TAX[0], '2026-12-24']);
        page.room = 70;
        fitTables([table]);
        expect(styles(table, 'minWidth')).toEqual(['2em', '']);
        expect(onOneLine(table)).toEqual(['2026-12-24']);
    });

    it('splits the words beside a number, in a column that stays wide enough for the number', () => {
        const least = (text, room) => {
            page.room = room;
            const table = draw([text, '58,892']);
            fitTables([table]);
            expect(done(table)).toMatchObject({ size: 'max(9px, 0.55em)', split: [text] });
            return table.rows[0].cells[0].style.minWidth;
        };
        expect(least('Took 4 minutes longer than expected', 50)).toBe('2em');
        expect(least('Stopped after the update to v2.3beta', 50)).toBe('2em');
        expect(least('Waiting for the carrier ........', 50)).toBe('2em');
        expect(least('Umsatzsteuervoranmeldung 2026', 55)).toBe('2.6em');
        // A date can go on after its hyphens.
        expect(least('Took longer than on 2026-12-24', 55)).toBe('2.6em');
        expect(least('Umsatzsteuervoranmeldung (1,204,551 €)', 91)).toBe('6.5em');
        expect(least('売上は1,204,551円でした。前月より増えています', 84)).toBe('5.85em');
        // An id or an address loses nothing when it is cut between its digits.
        expect(least('735000000000001234567890', 50)).toBe('2em');
        expect(least('https://example.com/99428112', 50)).toBe('2em');
    });

    it('leaves a column whole that is narrow already', () => {
        const cells = ['Ada', ...TAX];
        expect(fitted(cells, 160).split).toEqual([TAX[0]]);
    });

    it('keeps a value on one line, and other text not', () => {
        page.room = 2000;
        const values = [
            '2026-12-24',
            '1 250 000',
            '−62,500',
            '00:12:31',
            '45MB',
            '١ ٢٥٠',
            'SEK 480,000',
            'Follow-up',
        ];
        const other = ['', 'Sales 2026', 'Nordic Freight', '6cd48900-fe61-4b69-921e', 'オレンジ'];
        const table = draw(values, other);
        fitTables([table]);
        expect(onOneLine(table)).toEqual(values);
    });

    it('lets a date go on after a hyphen, and a number after a space, before it cuts one in two', () => {
        const numbers = ['2026-12-24', '1 250 000', '58,892'];
        const table = draw(numbers);
        page.room = 118;
        fitTables([table]);
        expect(onOneLine(table)).toEqual(numbers);
        page.room = 70;
        fitTables([table]);
        expect(onOneLine(table)).toEqual([]);
        expect(done(table).split).toEqual([]);
    });

    it('counts only the room inside what a table is in, such as a quote', () => {
        page.room = 200;
        const table = draw(MONTHS);
        table.parentElement.style.paddingLeft = '30px';
        fitTables([table]);
        expect(done(table).tight).toBe('');
    });

    it('starts over, so a table has nothing left of it once there is room', () => {
        const cells = [...TAX, 'Northern', NOTE[1], 'データベース管理者'];
        const table = draw(cells);
        page.room = 80;
        fitTables([table]);
        page.room = 2000;
        fitTables([table]);
        const fresh = draw(cells);
        fitTables([fresh]);
        expect(done(table)).toEqual(NOTHING);
        for (const property of ['minWidth', 'whiteSpace', 'overflowWrap']) {
            expect(styles(table, property)).toEqual(styles(fresh, property));
        }
    });

    it('goes by the text that a cell has now', () => {
        page.room = 2000;
        const table = draw([NOTE[1], '412 ms']);
        fitTables([table]);
        const [first, second] = table.rows[0].cells;
        [first.textContent, second.textContent] = ['412 ms', NOTE[1]];
        fitTables([table]);
        expect(styles(table, 'minWidth')).toEqual(['', '8em']);
        expect(styles(table, 'whiteSpace')).toEqual(['nowrap', '']);
    });

    describe('with pictures', () => {
        it('leaves them as wide as they are where there is room for that', () => {
            const table = draw(['', '', '58,892']);
            const pictures = [addPicture(table, 0, 120), addPicture(table, 1, 200)];
            fitTables([table]);
            expect(done(table)).toEqual(NOTHING);
            expect(pictures.map(widthsOf)).toEqual([
                ['120px', ''],
                ['200px', ''],
            ]);
        });

        it('makes a large one narrower before anything else, and leaves an icon as it is', () => {
            const table = draw(['', '', '58,892']);
            const [icon, photo] = [addPicture(table, 0, 16), addPicture(table, 1, 4000)];
            fitTables([table]);
            expect(done(table)).toEqual(NOTHING);
            // Without a least width, a browser gives the room of both to a long text beside them.
            expect(widthsOf(icon)).toEqual(['min(16px, 10em)', '']);
            expect(widthsOf(photo)).toEqual(['min(4000px, 10em)', '']);
        });

        it('makes them as small as icons before the text gets as small as the time', () => {
            const fitted = (room) => {
                page.room = room;
                const table = draw(['', ...MONTHS]);
                const picture = addPicture(table, 0, 4000, 3000);
                fitTables([table]);
                return [done(table).tight, done(table).size, ...widthsOf(picture)];
            };
            const wide = ['min(4000px, 10em)', ''];
            const narrower = ['min(4000px, 5em)', 'min(4000px, 10em)'];
            const small = ['min(4000px, 2em)', 'min(4000px, 5em)'];
            expect([370, 340, 270, 240, 210, 180, 160].map(fitted)).toEqual([
                [null, '', ...wide],
                ['', '', ...wide],
                ['', '', ...narrower],
                ['', 'max(9px, 0.9em)', ...narrower],
                ['', 'max(9px, 0.8em)', ...narrower],
                ['', 'max(9px, 0.8em)', ...small],
                ['', 'max(9px, 0.7em)', ...small],
            ]);
        });

        it('keeps a word beside an icon, and lets it go below a large picture', () => {
            const table = draw(['Finished', 'Leaf']);
            addPicture(table, 0, 16);
            addPicture(table, 1, 4000);
            fitTables([table]);
            expect(onOneLine(table)).toEqual(['Finished']);
        });

        it('draws an icon no wider than the room that its column keeps for it, beside a number', () => {
            page.room = 160;
            const table = draw(['412', ...MONTHS]);
            const icon = addPicture(table, 0, 32);
            fitTables([table]);
            // The number stays on the icon's line. With a wider icon, it would stick out of its cell.
            expect(onOneLine(table)).toContain('412');
            expect(widthsOf(icon)).toEqual(['min(32px, 2em)', 'min(32px, 2em)']);
        });

        it('goes by the width a tall one has where its height is limited, as on a slide', () => {
            const table = draw(['', '', '58,892']);
            const [tall, icon] = [addPicture(table, 0, 300, 1200), addPicture(table, 1, 16)];
            for (const picture of [tall, icon]) picture.style.maxHeight = '300px';
            fitTables([table]);
            // Any wider, and it would be drawn out of proportion.
            expect([tall, icon].map(widthsOf)).toEqual([
                ['75px', ''],
                ['16px', ''],
            ]);
        });

        it('takes a height in percent for no limit, as a browser does in a message', () => {
            // The page around the object can have such a rule for all its pictures.
            const table = draw(['', '58,892']);
            const picture = addPicture(table, 0, 300, 1200);
            picture.style.maxHeight = '100%';
            fitTables([table]);
            expect(widthsOf(picture)).toEqual(['300px', '']);
        });

        it('leaves one that has not loaded to the browser, as it can have any width', () => {
            page.room = 160;
            const table = draw(['', ...MONTHS]);
            const picture = addPicture(table, 0);
            fitTables([table]);
            expect(done(table).size).not.toBe('');
            expect(widthsOf(picture)).toEqual(['', '']);
        });

        it('gives them back their width once there is room', () => {
            const table = draw(['', ...MONTHS]);
            const picture = addPicture(table, 0, 120);
            page.room = 160;
            fitTables([table]);
            expect(widthsOf(picture)).toEqual(['min(120px, 2em)', 'min(120px, 5em)']);
            page.room = 400;
            fitTables([table]);
            expect(widthsOf(picture)).toEqual(['120px', '']);
        });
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
        expect(page.layouts).toBeLessThanOrEqual(12);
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

    it('fits a table again when a picture in it has loaded, also when the table is as wide as before', () => {
        watchSizes();
        const table = draw(['', ...NOTE]);
        const picture = addPicture(table, 0);
        fitTables([table]);
        const before = table.offsetWidth;
        keepFitted(table);
        load(picture, 16);
        expect(table.offsetWidth).toBe(before);
        // The event stays at the picture: it does not bubble.
        picture.dispatchEvent(new Event('load'));
        expect(widthsOf(picture)).toEqual(['16px', '']);
    });

    it('stops when the message goes', () => {
        const watching = watchSizes();
        const table = draw(['', ...MONTHS]);
        const picture = addPicture(table, 0);
        const stop = keepFitted(table);
        expect(watching.size).toBe(1);
        stop();
        expect(watching.size).toBe(0);
        load(picture, 16).dispatchEvent(new Event('load'));
        expect(widthsOf(picture)).toEqual(['', '']);
    });
});
