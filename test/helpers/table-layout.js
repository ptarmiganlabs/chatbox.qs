/**
 * Lay tables out, as far as their widths go: jsdom lays nothing out.
 *
 * It follows what a browser does. A column is as wide as the longest piece of text in it that may not be
 * broken, at the least, and as its longest text in one line, at the most. A table takes the room there is,
 * and sticks out where its columns need more. Text is half as wide as it is tall, and 14 pixels tall. Japanese
 * is as wide as it is tall, and may be broken after each character.
 */
import { vi } from 'vitest';

const TEXT = 14;
const JAPANESE = /[\u3000-\u9fff]/g;

/**
 * Read the size of a table's text.
 *
 * @param {Element} table - The table.
 * @returns {number} Its size in pixels.
 */
function sizeOf(table) {
    const [, least, size] = /^max\((\d+)px, ([\d.]+)em\)$/.exec(table.style.fontSize) ?? [];
    return size ? Math.max(Number(least), size * TEXT) : TEXT;
}

/**
 * Measure a piece of text.
 *
 * @param {string} text - The text.
 * @returns {number} Its width in ems.
 */
const widthOf = (text) => (text.length + (text.match(JAPANESE)?.length ?? 0)) / 2;

/**
 * Work out how narrow and how wide each column of a table can be.
 *
 * @param {Element} table - The table.
 * @returns {Array<{least: number, most: number}>} A range for each column, in pixels.
 */
function columnsOf(table) {
    const size = sizeOf(table);
    // The space on both sides of a cell's text, as the stylesheets have it, but without the borders.
    const around = { '': 0.4 * size, most: 0.2 * size }[table.getAttribute('data-tight')] ?? 12;
    const columns = [];
    for (const row of table.rows) {
        [...row.cells].forEach(({ textContent, style }, index) => {
            let pieces = textContent.split(/\s+|(?<=[-\u3000-\u9fff])/);
            if (style.whiteSpace === 'nowrap') pieces = [textContent];
            if (style.overflowWrap === 'anywhere') pieces = ['x'];
            const longest = Math.max(...pieces.map(widthOf), parseFloat(style.minWidth) || 0);
            const least = longest * size + around;
            const most = Math.max(least, widthOf(textContent) * size + around);
            const column = (columns[index] ??= { least: 0, most: 0 });
            column.least = Math.max(column.least, least);
            column.most = Math.max(column.most, most);
        });
    }
    return columns;
}

/**
 * Lay out the tables of a window, for the rest of the running test.
 *
 * @param {number} room - How wide the messages around them can be, in pixels.
 * @param {Window} [win] - The window: the test's own, or an export's frame.
 * @returns {{room: number, layouts: number}} The room, which can be changed, and how many times the page was
 *     laid out because something had changed since the last time.
 */
export function layOutTables(room, win = window) {
    const page = { room, layouts: 0 };
    let last = null;
    /**
     * Count a layout, where a browser would need one to answer.
     *
     * @returns {void}
     */
    const layOut = () => {
        const now = win.document.body.innerHTML + page.room;
        if (now !== last) page.layouts += 1;
        last = now;
    };
    const sum = (columns, side) => columns.reduce((total, column) => total + column[side], 0);
    vi.spyOn(win.HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function width() {
        layOut();
        const table = this.closest('table');
        if (!table) return 0;
        const columns = columnsOf(table);
        const least = sum(columns, 'least');
        if (this !== table) return columns[this.cellIndex].least;
        return Math.round(Math.max(least, Math.min(sum(columns, 'most'), page.room)));
    });
    vi.spyOn(win.Element.prototype, 'clientWidth', 'get').mockImplementation(function width() {
        layOut();
        const { paddingLeft, paddingRight } = this.style;
        return page.room + (parseFloat(paddingLeft) || 0) + (parseFloat(paddingRight) || 0);
    });
    const real = win.getComputedStyle.bind(win);
    vi.spyOn(win, 'getComputedStyle').mockImplementation((element) =>
        element.tagName === 'TABLE' ? { fontSize: `${sizeOf(element)}px` } : real(element)
    );
    return page;
}
