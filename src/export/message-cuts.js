/**
 * Where a message that is too long for one image can be cut.
 *
 * Between two lines of its text, as a printed page is cut, and never through one. A message can hold code,
 * lists, tables and pictures as well as text, in more than one size, so its lines are not counted: they are
 * read from the layout, in the frame the export is drawn in.
 */

/** How many lines a cut leaves together at the least, before it and after it, as a browser does in print. */
const LINES_TOGETHER = 2;

/** How far two lines can reach into each other, in CSS pixels, only because the browser rounds. */
const ROUNDING = 2;

/** How far something has to reach into a line, in CSS pixels, to stay with it. */
const JOINED = 2 * ROUNDING;

/**
 * Find the gaps between the lines of a message.
 *
 * @param {Array<{top: number, bottom: number}>} boxes - Where each piece of its text is, and each picture.
 * @returns {Array<{from: number, to: number}>} The gaps it can be cut in, from the top: each from the foot of
 *     a line to the head of the next one, which is often the same place.
 */
export function gapsBetween(boxes) {
    const lines = [];
    for (const { top, bottom } of [...boxes].sort((a, b) => a.top - b.top)) {
        const line = lines[lines.length - 1];
        // Pieces side by side make one line, such as the words around a mark, or the cells of a table.
        if (line && top < line.bottom - ROUNDING) line.bottom = Math.max(line.bottom, bottom);
        else lines.push({ top, bottom });
    }
    const gaps = lines
        .slice(1)
        .map(({ top }, index) => ({ from: Math.min(lines[index].bottom, top), to: top }));
    const kept = gaps.slice(LINES_TOGETHER - 1, 1 - LINES_TOGETHER);
    return kept.length > 0 ? kept : gaps;
}

/**
 * Read where the lines of a message are, with what has to stay with them.
 *
 * @param {Element} body - The message's text, laid out in its frame.
 * @param {function(number): number} place - Answers how far down the message a point of the frame is.
 * @returns {Array<{top: number, bottom: number}>} A box for every piece of it, for `gapsBetween`.
 */
function boxesOf(body, place) {
    const doc = body.ownerDocument;
    const win = doc.defaultView;
    const boxes = [];
    const range = doc.createRange();
    const texts = doc.createTreeWalker(body, win.NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
        range.selectNodeContents(texts.currentNode);
        const line = parseFloat(win.getComputedStyle(texts.currentNode.parentElement).lineHeight);
        for (const { top, bottom, width } of range.getClientRects()) {
            // An empty line has a box with no width. It can be cut anywhere.
            if (!(width > 0)) continue;
            // The box of a text is as tall as its font, which can be more or less than its line.
            const middle = place((top + bottom) / 2);
            const half = (line || place(bottom) - place(top)) / 2;
            boxes.push({ top: middle - half, bottom: middle + half });
        }
    }
    for (const picture of body.querySelectorAll('img')) {
        const { top, bottom } = picture.getBoundingClientRect();
        boxes.push({ top: place(top), bottom: place(bottom) });
    }
    // The edge of a code block, a table or one of its cells stays with the line next to it.
    for (const block of body.querySelectorAll('pre, table, th, td')) {
        const { paddingTop, paddingBottom } = win.getComputedStyle(block);
        const box = block.getBoundingClientRect();
        const [top, bottom] = [place(box.top), place(box.bottom)];
        boxes.push(
            { top, bottom: top + (parseFloat(paddingTop) || 0) + JOINED },
            { top: bottom - (parseFloat(paddingBottom) || 0) - JOINED, bottom }
        );
    }
    // A heading, and the names of a table's columns, stay with the line after them.
    for (const heading of body.querySelectorAll('h1, h2, h3, h4, h5, h6, thead')) {
        const { marginBottom } = win.getComputedStyle(heading);
        const { top, bottom } = heading.getBoundingClientRect();
        boxes.push({
            top: place(top),
            bottom: place(bottom) + (parseFloat(marginBottom) || 0) + JOINED,
        });
    }
    return boxes;
}

/**
 * Measure one message, and find where it can be cut.
 *
 * @param {Element} message - The message, laid out in its frame.
 * @returns {{pad: number, height: number, gaps: Array<{from: number, to: number}>}} The space above the
 *     message, how tall it is without that space, and the gaps between its lines, as distances from its head.
 */
function measureMessage(message) {
    const style = message.ownerDocument.defaultView.getComputedStyle(message);
    const pad = parseFloat(style.paddingTop) || 0;
    const height = parseFloat(style.height) || 0;
    // A box is in the pixels of the frame, which can be zoomed. A style is in the export's own.
    const drawn = message.getBoundingClientRect();
    const scale = drawn.height > 0 ? height / drawn.height : 1;
    const body = message.querySelector('.cx-body');
    const boxes = body ? boxesOf(body, (y) => (y - drawn.top) * scale - pad) : [];
    return { pad, height: height - pad, gaps: gapsBetween(boxes) };
}

/**
 * Measure the messages of a row of the export, and find where each can be cut.
 *
 * @param {HTMLTableRowElement} row - The row, laid out in its frame.
 * @returns {Array<?{pad: number, height: number, gaps: Array<{from: number, to: number}>}>} What
 *     `measureMessage` answers for each conversation, and null for one with no message in this row.
 */
export function cellsOf(row) {
    return [...row.cells].map((cell) => {
        const message = cell.querySelector('.cx-msg');
        return message ? measureMessage(message) : null;
    });
}
