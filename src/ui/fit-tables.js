/**
 * Make the tables in messages fit their messages, with every word and number whole where there is room.
 *
 * A browser makes no column narrower than its longest word, so a table with long words sticks out of its
 * message. Where words may be split anywhere, as a bubble's own text may, it goes too far the other way: a
 * column beside a long text shrinks to a letter or two, and 58892 reads as 588 and 92 (GOTCHAS 68). No CSS
 * says "whole, as long as they fit". So the stylesheets keep the words in a table whole, and this looks which
 * tables are too wide for that, and does no more about it than it takes.
 */

/** A longer word is an address, an id or a compound, and a longer text is a sentence. */
const LONG = 20;

/** A picture that is no wider than this, in pixels, is an icon, and stays on one line with a word beside it. */
const ICON = 48;

/** The characters of Chinese, Japanese and Korean. A line can end after any of them. */
const CJK = /[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Hangul}]/gu;

/**
 * Tell whether a word is a number, with its unit, sign or currency at the most.
 *
 * @param {string} word - The word, or all the text of a cell.
 * @returns {boolean} True for 58,892, 00:12:31, 412 ms or 45MB; false for a name, or for an id with digits in it.
 */
const isNumber = (word) =>
    word.length <= LONG && /\p{Nd}/u.test(word) && !/\p{Letter}{4}/u.test(word);

/**
 * Tell whether a number is in one piece, without a space that it can go on after in the next line.
 *
 * @param {string} text - All the text of a cell.
 * @returns {boolean} True for 2026-12-24, and for 1 250 000 kr, where a space can be inside the number. False
 *     for 412 ms and for SEK 480,000.
 */
const isOnePiece = (text) =>
    isNumber(text) && (!/\s/.test(text) || /\p{Nd}\s\p{Nd}{3}(?!\p{Nd})/u.test(text));

/**
 * Tell whether a text has an address, a path or an id in it, which loses nothing when it goes on in the next
 * line.
 *
 * @param {string} text - All the text of a cell.
 * @returns {boolean} True when a long word has a digit in it, or a sign between its letters. False for a long
 *     compound, also with a hyphen in it or a comma after it.
 */
const hasAddress = (text) =>
    text
        .split(/\s+/)
        .some(
            (word) =>
                word.length > LONG &&
                /\p{Nd}|\p{Letter}[^\p{Letter}\p{Mark}'’-]+\p{Letter}/u.test(word)
        );

/**
 * Work out how wide a column has to be for the Chinese, Japanese or Korean in a text, which a browser would
 * make as narrow as one character.
 *
 * @param {string} text - All the text of a cell.
 * @param {number} most - How many characters there has to be room for in a line, at the most.
 * @returns {number} The width in ems, or 0 for a text without such characters.
 */
function widthFor(text, most) {
    const characters = text.match(CJK);
    // Some fonts have characters that are a little wider than an em.
    return characters ? Math.min(characters.length, most) + 0.2 : 0;
}

/**
 * Work out how wide a column has to be for the longest number in a text, so that the words beside it can be
 * split and the number is not.
 *
 * @param {string} text - All the text of a cell.
 * @returns {number} The width in ems, or 0 for a text without numbers. The digits of an address or an id do
 *     not count, and a date can go on after its hyphens.
 */
function widthOfNumbers(text) {
    const parts = text
        .replace(CJK, ' ')
        .split(/\s+/)
        .filter((word) => word.length <= LONG)
        .flatMap((word) => word.split(/[\p{Letter}-]+/u))
        .filter((part) => /\p{Nd}/u.test(part));
    // Few fonts have digits that are wider than this, and points and commas are narrower.
    return 0.65 * parts.reduce((longest, part) => Math.max(longest, part.length), 0);
}

/**
 * Write a cell's least width the way its style has it.
 *
 * @param {number} least - The width in ems.
 * @returns {string} The value, which is empty for 0.
 */
const ems = (least) => (least ? `${Number(least.toFixed(2))}em` : '');

/**
 * Read the cells of a table.
 *
 * @param {Element} table - The table.
 * @returns {Array<{cell: Element, style: CSSStyleDeclaration, text: string}>} Each cell, with its own style
 *     and its text.
 */
const cellsOf = (table) =>
    [...table.querySelectorAll('th, td')].map((cell) => ({
        cell,
        style: cell.style,
        text: cell.textContent.trim(),
    }));

/**
 * Make a table's text smaller, but never smaller than the time below a message can be.
 *
 * @param {number} size - The new size, where the message's own text is 1.
 * @returns {function(Element): function(): void} The way to do it.
 */
const shrink = (size) => (table) => () => {
    table.style.fontSize = `max(9px, ${size}em)`;
};

/**
 * Work out how wide a picture is when it has all the room it needs.
 *
 * @param {HTMLImageElement} picture - The picture.
 * @returns {number} Its own width in pixels, or less where the page limits its height, as a slide does. 0 for
 *     one that has not loaded, which can turn out to have any width.
 */
function widthOf(picture) {
    const { naturalWidth, naturalHeight } = picture;
    const { maxHeight } = picture.ownerDocument.defaultView.getComputedStyle(picture);
    // A height in percent is no limit here, since a message is as high as what is in it.
    const most = maxHeight.endsWith('px') ? parseFloat(maxHeight) : Infinity;
    return naturalHeight
        ? (naturalWidth * Math.min(naturalHeight, most)) / naturalHeight
        : naturalWidth;
}

/**
 * Write the width of a picture the way its style has it.
 *
 * @param {number} whole - The width it has when it has all the room it needs, in pixels.
 * @param {string} [limit] - The most it may be.
 * @returns {string} The value, which is empty for a picture without a width.
 */
function upTo(whole, limit) {
    if (!whole) return '';
    return limit ? `min(${whole}px, ${limit})` : `${whole}px`;
}

/**
 * Say how narrow and how wide the pictures in a table can be.
 *
 * The stylesheets say that a picture is as wide as what it is in, at the most. In a table, a browser takes that
 * to mean that it can also be as narrow as you like, and gives its room to the text beside it: an icon of 16
 * pixels became 1 (GOTCHAS 71).
 *
 * @param {string} [least] - The least width of a picture, unless it is narrower itself. Without it, it keeps
 *     all of its own width.
 * @param {string} [most] - The width that one larger than an icon has where there is room. Without it, as much
 *     as it can get.
 * @returns {function(Element): function(): void} The way to do it.
 */
const sizePictures = (least, most) => (table) => {
    const pictures = [...table.querySelectorAll('img')].map((picture) => ({
        cell: picture.closest('th, td'),
        style: picture.style,
        whole: widthOf(picture),
    }));
    return () => {
        for (const { cell, style, whole } of pictures) {
            style.minWidth = upTo(whole, least);
            // A number stays on one line with an icon, and the column has room for the least of both.
            style.width = most ? upTo(whole, whole > ICON ? most : least) : '';
            // A large one takes up its whole line. A word that had to stay on it would stick out of the cell.
            if (whole > ICON) cell.style.whiteSpace = '';
        }
    };
};

/**
 * Allow a new line in some of the cells that were kept on one line.
 *
 * @param {function(string): boolean} which - Picks the cells, by their text.
 * @returns {function(Element): function(): void} The way to do it.
 */
const wrap = (which) => (table) => () => {
    for (const { style, text } of cellsOf(table)) if (which(text)) style.whiteSpace = '';
};

/**
 * Allow the words in some of a table's cells to be split, but not the numbers beside them.
 *
 * @param {number} least - The narrowest a column may become for it, in ems. One that is as narrow already
 *     stays as it is.
 * @param {function(string): boolean} which - Picks the cells, by their text.
 * @returns {function(Element): function(): void} The way to do it, for a table that is too wide, so that each
 *     column is as narrow as it gets.
 */
const split = (least, which) => (table) => {
    const em = parseFloat(table.ownerDocument.defaultView.getComputedStyle(table).fontSize) || 0;
    const cells = cellsOf(table)
        .filter(({ text }) => which(text))
        .map((entry) => ({ ...entry, width: Math.max(least, widthOfNumbers(entry.text)) }))
        .filter(({ cell, width }) => cell.offsetWidth > width * em);
    return () => {
        for (const { style, width } of cells) {
            style.overflowWrap = 'anywhere';
            style.minWidth = ems(width);
        }
    };
};

// What can be done about a table that is too wide, the mildest first. Each comes on top of those before it.
// A way looks at the table, and answers with a function that changes it.
const WAYS = [
    // Smaller pictures.
    sizePictures('10em'),
    // Less space around the words.
    (table) => () => table.setAttribute('data-tight', ''),
    // Text needs the room more than a picture does.
    sizePictures('5em', '10em'),
    // Smaller text would hardly make room for a long address, so that is split before the text is shrunk.
    split(6, hasAddress),
    // A unit may go below its number.
    wrap((text) => !isOnePiece(text)),
    shrink(0.9),
    shrink(0.8),
    // The column of a sentence may be as narrow as its longest word, or as five characters of Japanese.
    (table) => () => {
        for (const { style, text } of cellsOf(table)) {
            if (!hasAddress(text)) style.minWidth = ems(widthFor(text, 5));
        }
    },
    // Pictures as small as an icon, before the text gets as small as the time.
    sizePictures('2em', '5em'),
    shrink(0.7),
    // The last of the space beside the words, before any of them is split.
    (table) => () => table.setAttribute('data-tight', 'most'),
    // A word that is cut in two can still be read. A number cut in two reads as two numbers.
    split(3, (text) => !isNumber(text)),
    shrink(0.55),
    split(2, (text) => !isNumber(text)),
    // A date may go on after a hyphen, and 1 250 000 after a space.
    wrap(() => true),
    // Then there is no other way than to split everything, numbers too.
    (table) => () => {
        for (const { style } of cellsOf(table)) {
            style.overflowWrap = 'anywhere';
            style.minWidth = '';
        }
    },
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
    const wholePictures = wide.map((table) => sizePictures()(table));
    for (const table of wide) {
        table.removeAttribute('data-tight');
        table.style.fontSize = '';
        for (const { cell, style, text } of cellsOf(table)) {
            style.overflowWrap = '';
            // With its longest word as the only limit, the column of a sentence can end up with a word per line.
            const isSentence = cell.tagName === 'TD' && text.length > LONG;
            style.minWidth = ems(isSentence ? 8 : widthFor(text, 8));
            // A unit stays beside its number, and a browser would break a word after its hyphen.
            const isWord = text.length <= LONG && /^\S+$/.test(text) && !widthFor(text, 1);
            style.whiteSpace = isWord || isNumber(text) ? 'nowrap' : '';
        }
    }
    for (const change of wholePictures) change();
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
    /**
     * Fit the table again in the next frame, if something has changed.
     *
     * @returns {void}
     */
    const fitSoon = () => {
        // Not right here: a browser reports it as an error when what is observed is resized in the observer's call.
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
            // Fitting a table resizes it, which is reported as well.
            if (sizes() === fitted) return;
            fitTables([table]);
            fitted = sizes();
        });
    };
    /**
     * Fit the table to a picture in it that has loaded, and has a size only now.
     *
     * @returns {void}
     */
    const onLoad = () => {
        // The table can have the same size as before, with an icon in it that is one pixel wide.
        fitted = null;
        fitSoon();
    };
    const observer = new ResizeObserver(fitSoon);
    observer.observe(row);
    observer.observe(table);
    // This event does not bubble, but it can be caught on its way down.
    table.addEventListener('load', onLoad, true);
    return () => {
        cancelAnimationFrame(frame);
        observer.disconnect();
        table.removeEventListener('load', onLoad, true);
    };
}
