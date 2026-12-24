/**
 * Make the tables in messages fit their messages, with every word and number whole where there is room.
 *
 * A browser makes no column narrower than its longest word, so a table with long words sticks out of its
 * message. Where words may be split anywhere, as a bubble's own text may, it goes too far the other way: a
 * column beside a long text shrinks to a letter or two, and 58892 reads as 588 and 92 (GOTCHAS 68). No CSS
 * says "whole, as long as they fit". So the stylesheets keep the words in a table whole, and this looks which
 * tables are too wide for that, and does no more about it than it takes.
 */

/** A longer word is an address, a path or an id, and loses nothing when it goes on in the next line. */
const LONG_WORD = 20;

/**
 * Tell whether a word is a number, with its unit, sign or currency at the most.
 *
 * @param {string} word - The word.
 * @returns {boolean} True for 58,892, 00:12:31, -3% or 45MB; false for a name, or for an id with digits in it.
 */
const isNumber = (word) =>
    word.length <= LONG_WORD && /\p{Nd}/u.test(word) && !/\p{Letter}{4}/u.test(word);

/** A number alone in its cell. A browser would break 2026-12-24 after a hyphen, and 1 250 000 at a space. */
const ALONE = /^\S*\p{Nd}\S*(\s\p{Nd}{3})*$/u;

/**
 * Allow the words in some of a table's cells to be split.
 *
 * @param {Element} table - The table, which is too wide, so that each column is as narrow as it gets.
 * @param {number} least - The narrowest a column may become for it, in ems. One that is as narrow already
 *     stays as it is.
 * @param {function(Array<string>): boolean} which - Picks the cells, by their words.
 * @returns {function(): void} Does it.
 */
function split(table, least, which) {
    const em = parseFloat(table.ownerDocument.defaultView.getComputedStyle(table).fontSize) || 0;
    const cells = [...table.querySelectorAll('th, td')].filter(
        (cell) => cell.offsetWidth > least * em && which(cell.textContent.split(/\s+/))
    );
    return () => {
        for (const { style } of cells) {
            style.overflowWrap = 'anywhere';
            style.minWidth = `${least}em`;
            style.whiteSpace = '';
        }
    };
}

/**
 * Make a table's text smaller, but never smaller than the time below a message can be.
 *
 * @param {number} size - The new size, where the message's own text is 1.
 * @returns {function(Element): function(): void} The way to do it.
 */
const shrink = (size) => (table) => () => {
    table.style.fontSize = `max(9px, ${size}em)`;
};

// What can be done about a table that is too wide, the mildest first. Each comes on top of those before it.
// A way looks at the table, and answers with a function that changes it.
const WAYS = [
    // Less space around the words.
    (table) => () => table.setAttribute('data-tight', ''),
    // Smaller text would hardly make room for a long address, so that is split before the text is shrunk.
    (table) => split(table, 6, (words) => words.some((word) => word.length > LONG_WORD)),
    shrink(0.9),
    shrink(0.8),
    shrink(0.7),
    // The last of the space beside the words, before any of them is split.
    (table) => () => table.setAttribute('data-tight', 'most'),
    // A word that is cut in two can still be read. A number cut in two reads as two numbers.
    (table) => split(table, 3, (words) => !words.some(isNumber)),
    shrink(0.55),
    (table) => split(table, 0, () => true),
];

/**
 * Tell whether a table is wider than what it is in.
 *
 * @param {Element} table - The table.
 * @returns {boolean} True when it sticks out, by more than the browser's rounding.
 */
function isTooWide(table) {
    const around = table.parentElement;
    const { paddingLeft, paddingRight } = around.ownerDocument.defaultView.getComputedStyle(around);
    const padding = (parseFloat(paddingLeft) || 0) + (parseFloat(paddingRight) || 0);
    return table.offsetWidth > around.clientWidth - padding + 1;
}

/**
 * Fit tables to the messages they are in.
 *
 * It starts over each time, so it can be called again when there is more room or less, or when a message
 * holds other words. All tables are looked at before one is changed: an export with a thousand of them is
 * then laid out once for each way, and not once for each table.
 *
 * @param {Iterable<Element>} tables - The tables, in the page and laid out.
 * @returns {void}
 */
export function fitTables(tables) {
    let wide = [...tables];
    for (const table of wide) {
        table.removeAttribute('data-tight');
        table.style.fontSize = '';
        for (const { style, textContent } of table.querySelectorAll('th, td')) {
            const text = textContent.trim();
            style.overflowWrap = '';
            style.minWidth = '';
            style.whiteSpace = ALONE.test(text) && isNumber(text) ? 'nowrap' : '';
        }
    }
    for (const way of WAYS) {
        wide = wide.filter(isTooWide);
        const changes = wide.map((table) => way(table));
        for (const change of changes) change();
    }
}

/**
 * Keep a table on the sheet fitted while the list around it becomes wider or narrower, and its text larger or
 * smaller.
 *
 * @param {Element} table - The table, fitted.
 * @returns {function(): void} Stops it.
 */
export function keepFitted(table) {
    // The row is as wide as the list. A table that was made smaller is not, nor is the bubble around it, so
    // neither would tell that there is room again.
    const row = table.closest('[data-row]') ?? table;
    /**
     * Read the sizes that tell whether something has changed.
     *
     * @returns {string} The room there is, and the table's own width and height.
     */
    const sizes = () => `${row.clientWidth} ${table.offsetWidth} ${table.offsetHeight}`;
    let fitted = sizes();
    let frame = null;
    const observer = new ResizeObserver(() => {
        // Not right here: a browser reports it as an error when what is observed is resized in this call.
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
            // Fitting a table resizes it, which is reported here as well.
            if (sizes() === fitted) return;
            fitTables([table]);
            fitted = sizes();
        });
    });
    observer.observe(row);
    observer.observe(table);
    return () => {
        cancelAnimationFrame(frame);
        observer.disconnect();
    };
}
