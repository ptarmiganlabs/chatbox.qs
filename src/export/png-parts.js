/**
 * Cutting an exported conversation into images.
 *
 * A slide is 16:9, so a conversation that does not fit one is cut into several, each ready to paste onto
 * a slide of its own; one tall image is cut too, only where a browser can no longer draw it in one
 * canvas. Either way the cut falls between rows, and a day heading is never left at the foot of an image
 * with its messages on the next. A message is cut only when it is too long for an image of its own, and then
 * between two lines of its text (`message-cuts.js`). Pure.
 */
import { IMAGE_PADDING, SLIDE_MIN_WIDTH } from './export-styles';

/** How many device pixels an image has per CSS pixel: 960 CSS pixels wide makes a 1920 × 1080 slide. */
export const IMAGE_SCALE = 2;

/** The tallest canvas Chrome, Edge and Firefox all draw, in device pixels. */
const CANVAS_MAX_SIDE = 32000;

/** The largest canvas they all draw, in device pixels, with room to spare. */
const CANVAS_MAX_AREA = 240000000;

/**
 * How far a slide may shrink to take one more row rather than leave it for the next slide. Text at 92%
 * of its size reads the same; a slide with one message on it, left over from the one before, does not.
 */
export const SLIDE_SHRINK = 0.92;

/**
 * How far a slide may shrink to hold one long message whole. It is drawn at twice its size, so text at half
 * its size still has the pixels it has on a screen. A longer message goes on, at full size, on the next slide.
 */
export const SLIDE_LEAST = 0.5;

/**
 * Work out the size of a slide.
 *
 * @param {number} sheetWidth - How wide the conversation is drawn.
 * @returns {{width: number, height: number}} At least 960 × 540 CSS pixels, wider for conversations side by
 *     side, always 16:9.
 */
export function slideSize(sheetWidth) {
    const width = Math.max(SLIDE_MIN_WIDTH, Math.ceil(sheetWidth + 2 * IMAGE_PADDING.x));
    return { width, height: Math.round((width * 9) / 16) };
}

/**
 * Work out how tall one tall image may be.
 *
 * @param {number} width - The image's width in CSS pixels.
 * @param {number} [scale] - Device pixels per CSS pixel.
 * @returns {number} The most CSS pixels a canvas of that width can hold.
 */
export function tallLimit(width, scale = IMAGE_SCALE) {
    const bySide = Math.floor(CANVAS_MAX_SIDE / scale);
    const byArea = Math.floor(CANVAS_MAX_AREA / (Math.max(1, width) * scale * scale));
    return Math.max(1, Math.min(bySide, byArea));
}

/**
 * Find the last place to cut a message before an image ends.
 *
 * @param {Array<{from: number, to: number}>} gaps - The gaps between its lines, from the top.
 * @param {number} from - How much of it was on the images before.
 * @param {number} end - How far down it the image reaches.
 * @returns {number} Where to cut it: as low as the image reaches in the last gap, or right through whatever is
 *     there when there is no gap, as in a picture taller than the image. Always further than `from`.
 */
function cutBefore(gaps, from, end) {
    // Within a pixel of the last cut it is the gap that one was made in.
    const reached = gaps.filter((gap) => gap.from > from + 1 && gap.from <= end);
    const lowest = Math.min(reached[reached.length - 1]?.to ?? end, end);
    // On a whole pixel of the image, for a sharp edge. A box is measured to about a 64th of a pixel.
    const whole = Math.floor((lowest + 1 / 32) * IMAGE_SCALE) / IMAGE_SCALE;
    return Math.max(from + 1, whole);
}

/**
 * Cut the messages of a row where an image ends.
 *
 * @param {Array<?object>} cells - The row's messages, from `cellsOf`.
 * @param {Array<?number>} from - How much of each was on the images before; null for one that has ended.
 * @param {number} room - How much room the image has for the row.
 * @returns {?Array<?number>} Where each is cut, null for one that ends on this image; null when they all do.
 */
function cutRow(cells, from, room) {
    const to = cells.map((cell, index) => {
        if (from[index] === null) return null;
        const end = from[index] + room - cell.pad;
        return cell.height > end ? cutBefore(cell.gaps, from[index], end) : null;
    });
    return to.some((at) => at !== null) ? to : null;
}

/**
 * Cut the rows into parts that each fit the room an image has for them.
 *
 * A row is kept whole when an image of its own can hold it, shrunk as far as `least`. The messages of a
 * taller one continue on the next image, each cut between two of its own lines.
 *
 * @param {Array<{kind: string, height: number}>} rows - Every row, in order, with its measured height.
 * @param {object} room - How much room the rows have.
 * @param {number} room.first - On the first image, which has the title block.
 * @param {number} room.rest - On every other image.
 * @param {number} [room.shrink] - How far an image may be shrunk to hold more, from 1 for not at all;
 *     an image that is then drawn shrinks by {@link fitFactor}.
 * @param {number} [room.least] - How far one may be shrunk to hold a single row whole.
 * @param {function(number): ?Array<?object>} [cellsOf] - Answers the messages of a row, by its index, and where
 *     each can be cut (`message-cuts.js`). It is only asked about a row that is too tall. Without an
 *     answer, that row is a part on its own.
 * @returns {Array<{start: number, end: number, from?: Array<?number>, to?: Array<?number>}>} The parts, as row
 *     ranges with `end` exclusive. When the first row of a part began on the image before, `from` has how much
 *     of each of its messages was on that one, and null for one that has ended. When the last row continues on the
 *     next image, `to` has where each of its messages is cut, and null for one that ends here.
 */
export function planParts(rows, { first, rest, shrink = 1, least = shrink }, cellsOf = () => null) {
    const heights = rows.map((row) => Math.max(0, Number(row.height) || 0));
    const parts = [];
    let start = 0;
    let from = null;
    let used = 0;
    let room = first;
    /**
     * End an image, and start the next one.
     *
     * @param {number} end - The row after its last one.
     * @param {?Array<?number>} [to] - Where that last row is cut, when it continues on the next image.
     * @returns {void}
     */
    const cut = (end, to = null) => {
        parts.push({ start, end, ...(from && { from }), ...(to && { to }) });
        start = to ? end - 1 : end;
        from = to;
        used = 0;
        room = rest;
    };
    rows.forEach((row, index) => {
        const height = heights[index];
        // A day heading belongs with the messages under it.
        let group = index;
        while (group > start && rows[group - 1].kind === 'day') group -= 1;
        const headings = heights.slice(group, index).reduce((sum, each) => sum + each, 0);
        // An image with part of a message on it is never shrunk: the lines could then wrap in other places.
        if (group > start && used + height > (from ? room : room / shrink)) {
            cut(group);
            used = headings;
        }
        // From here on the row has the image to itself, with its heading, or it fits.
        if (group > start || used + height <= room / least) {
            used += height;
            return;
        }
        const cells = cellsOf(index);
        // Under the title there is less room. It is left alone when the row is whole on the next image, or when
        // not even the first lines fit under it.
        const under = room - used;
        const begins = cells?.every(
            (cell) =>
                !cell || cell.height + cell.pad <= under || cell.gaps[0]?.from + cell.pad <= under
        );
        if (room < rest && (used + height <= rest / least || !begins)) {
            cut(group);
            used = headings;
        }
        if (!cells || used + height <= room / least) {
            used += height;
            return;
        }
        let drawn = cells.map((cell) => (cell ? 0 : null));
        for (let to = cutRow(cells, drawn, room - used); to; to = cutRow(cells, drawn, room)) {
            cut(index + 1, to);
            drawn = to;
        }
        used += Math.max(
            0,
            ...cells.map((cell, at) =>
                drawn[at] === null ? 0 : cell.pad + cell.height - drawn[at]
            )
        );
    });
    if (start < rows.length || parts.length === 0) cut(rows.length);
    return parts;
}

/**
 * Work out how much a slide's content must shrink to fit it.
 *
 * @param {number} needed - How tall the content is.
 * @param {number} room - How tall the slide's room for it is.
 * @returns {number} 1 when it fits; otherwise the factor that makes it fit, never below a quarter.
 */
export function fitFactor(needed, room) {
    if (!(needed > room) || !(room > 0)) return 1;
    return Math.max(0.25, Math.floor((room / needed) * 1000) / 1000);
}
