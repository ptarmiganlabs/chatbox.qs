/**
 * Where a message that is too long for one image can be cut.
 *
 * Between two lines of its text, as a printed page is cut, and never through one. A message can hold code,
 * lists, tables and pictures as well as text, in more than one size, so its lines are not counted: they are
 * read from the layout, in the frame the export is drawn in.
 */
import { IMAGE_SCALE } from './png-parts';

/** How many lines a cut leaves together at the least, before it and after it, as a browser does in print. */
const LINES_TOGETHER = 2;

/** How far two lines can reach into each other, in CSS pixels, only because the browser rounds. */
const ROUNDING = 2;

/** How far something has to reach into a line, in CSS pixels, to stay with it. */
const JOINED = 2 * ROUNDING;

/** The most a cut moves, in CSS pixels, to keep clear of a highlight. Further into a line it could meet letters. */
const CLEAR = 2;

/**
 * Find the gap between two lines, clear of their highlights.
 *
 * A highlight is as tall as its font, with its underline below that. In a font that nearly fills its line, as the
 * one of Qlik Sense does, the underline ends just over the edge of the line. A cut on that edge would leave the end
 * of it on the next image, as a thin coloured line.
 *
 * @param {{bottom: number, foot: number}} above - Where the upper line ends, and its lowest highlight.
 * @param {{top: number, head: number}} below - Where the lower line starts, and its highest highlight.
 * @returns {{from: number, to: number}} The gap: from the foot of the one to the head of the other.
 */
function gapBetween({ bottom, foot }, { top, head }) {
    // The first whole pixel of the image under it. A box is measured to about a 64th of a pixel.
    const under = Math.ceil((foot - 1 / 32) * IMAGE_SCALE) / IMAGE_SCALE;
    let to = top;
    // Where both reach over the edge there is no place clear of both, and the edge is as good as any.
    if (under > top && head >= top) to = Math.min(top + CLEAR, under);
    else if (under <= top && head < top) to = Math.max(top - CLEAR, head);
    return { from: Math.min(Math.max(bottom, under), to), to };
}

/**
 * Find the gaps between the lines of a message.
 *
 * @param {Array<{top: number, bottom: number}>} boxes - Where each piece of its text is, and each picture.
 * @param {Array<{top: number, bottom: number}>} [marks] - Where each piece of a highlight is.
 * @returns {Array<{from: number, to: number}>} The gaps it can be cut in, from the top: each from the foot of
 *     a line to the head of the next one, which is often the same place.
 */
export function gapsBetween(boxes, marks = []) {
    const lines = [];
    for (const { top, bottom } of [...boxes].sort((a, b) => a.top - b.top)) {
        const line = lines[lines.length - 1];
        // Pieces side by side make one line, such as the words around a mark, or the cells of a table.
        if (line && top < line.bottom - ROUNDING) line.bottom = Math.max(line.bottom, bottom);
        else lines.push({ top, bottom, head: Infinity, foot: -Infinity });
    }
    if (lines.length < 2) return [];
    // A highlight belongs to the line its middle is in.
    let at = 0;
    for (const { top, bottom } of [...marks].sort((a, b) => a.top + a.bottom - b.top - b.bottom)) {
        while (lines[at + 1]?.top < (top + bottom) / 2) at += 1;
        lines[at].head = Math.min(lines[at].head, top);
        lines[at].foot = Math.max(lines[at].foot, bottom);
    }
    const gaps = lines.slice(1).map((line, index) => gapBetween(lines[index], line));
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
    for (const picture of body.querySelectorAll('img, [data-no-picture]')) {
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
    /**
     * Say how far down the message a point of the frame is.
     *
     * @param {number} y - The point.
     * @returns {number} How far below its head, in the export's own pixels.
     */
    const place = (y) => (y - drawn.top) * scale - pad;
    const body = message.querySelector('.cx-body');
    if (!body) return { pad, height: height - pad, gaps: [] };
    const marks = [...body.querySelectorAll('mark')]
        .flatMap((mark) => [...mark.getClientRects()])
        .map(({ top, bottom }) => ({ top: place(top), bottom: place(bottom) }));
    return { pad, height: height - pad, gaps: gapsBetween(boxesOf(body, place), marks) };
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
