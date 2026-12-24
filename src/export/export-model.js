/**
 * What an exported conversation holds, worked out once for every format.
 *
 * An export is drawn for reading, and for a slide, rather than copied from the screen: every message the
 * object holds, or every one from the reader's place on, laid out as a table. A column per conversation, so
 * conversations side by side line up in time as linked lanes do on screen, and a row per line of
 * messages, so a page or an image is cut between rows, unless a message is too long for one. The PDF, the
 * PNG and the HTML file are all drawn from this one model (`ExportDocument.jsx`).
 *
 * Pure: it reads the view the object last rendered with, and touches no DOM.
 */
import { dayKey, dayStarts, localWallClock, startsCluster, wallClockOf } from '../chat/grouping';
import { laneKeyOf, laneLabelOf } from '../chat/lanes';
import { ORDERS, readOrder } from '../chat/order';
import { HIGHLIGHT_KINDS } from '../qix/highlight-source';
import { legendEntries } from '../highlight/legend';
import { bubbleKey } from '../ui/reader-place';
import { counted, formatCount } from '../util/format';

/** The formats an export can be written in. */
export const EXPORT_FORMATS = Object.freeze(['pdf', 'png', 'html']);

/** The shapes a PNG export can take: images sized for a 16:9 slide, or one tall image. */
export const PNG_SHAPES = Object.freeze(['slides', 'tall']);

/** The names a title lists before it says how many more there are. */
export const NAMES_LISTED = 4;

/** The gap that starts a new cluster of one author's messages when the setting holds none. */
const DEFAULT_GAP_SEC = 120;

/**
 * A formatter that writes a wall-clock time's date.
 *
 * Wall-clock milliseconds hold their date as UTC, so every formatter here names UTC as its zone.
 *
 * @param {object} options - Intl.DateTimeFormat options, without the zone.
 * @returns {?Intl.DateTimeFormat} The formatter, or null where the runtime has none.
 */
function utcFormatter(options) {
    try {
        return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' });
    } catch {
        return null;
    }
}

const DAY_HEADING = utcFormatter({
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
});
const SPAN_DATE = utcFormatter({ day: 'numeric', month: 'long', year: 'numeric' });

/**
 * Write the day a day separator names.
 *
 * Always the date itself: an export is read later, when Today and Yesterday no longer are.
 *
 * @param {number} wallClock - Wall-clock milliseconds, as `wallClockOf` gives them.
 * @returns {string} For example "Tuesday, 8 September 2026"; the YYYY-MM-DD key without a formatter.
 */
export function dayHeading(wallClock) {
    try {
        return DAY_HEADING ? DAY_HEADING.format(new Date(wallClock)) : dayKey(wallClock);
    } catch {
        return dayKey(wallClock);
    }
}

/**
 * Write the days a conversation covers.
 *
 * @param {Array<object>} messages - The messages exported.
 * @returns {?string} For example "8 September 2026" or "8–12 September 2026"; null when none is dated.
 */
export function dateSpanText(messages) {
    let first = null;
    let last = null;
    for (const message of messages) {
        const wallClock = wallClockOf(message);
        if (wallClock === null) continue;
        if (first === null || wallClock < first) first = wallClock;
        if (last === null || wallClock > last) last = wallClock;
    }
    if (first === null) return null;
    if (dayKey(first) === dayKey(last)) return formatDay(first);
    try {
        if (SPAN_DATE && typeof SPAN_DATE.formatRange === 'function') {
            return SPAN_DATE.formatRange(new Date(first), new Date(last));
        }
    } catch {
        // A runtime without formatRange writes the two days apart.
    }
    return `${formatDay(first)} – ${formatDay(last)}`;
}

/**
 * Write one day of a span.
 *
 * @param {number} wallClock - Wall-clock milliseconds.
 * @returns {string} For example "8 September 2026".
 */
function formatDay(wallClock) {
    try {
        return SPAN_DATE ? SPAN_DATE.format(new Date(wallClock)) : dayKey(wallClock);
    } catch {
        return dayKey(wallClock);
    }
}

/**
 * Write when the export was made, for its footer.
 *
 * @param {number} now - Epoch milliseconds.
 * @returns {string} For example "Exported 18 November 2026", by the reader's own clock.
 */
export function exportedOnText(now) {
    return `Exported ${formatDay(localWallClock(now))}`;
}

/**
 * List the people in the messages exported, in the order they first appear.
 *
 * @param {Array<object>} messages - The messages exported.
 * @returns {Array<string>} Each author and recipient once, by name.
 */
export function participantNames(messages) {
    const names = [];
    const seen = new Set();
    /**
     * Add one person.
     *
     * @param {*} label - Their name.
     * @returns {void}
     */
    const add = (label) => {
        if (typeof label !== 'string' || label === '' || seen.has(label)) return;
        seen.add(label);
        names.push(label);
    };
    for (const message of messages) {
        add(message.author?.label);
        for (const recipient of message.recipients ?? []) add(recipient?.label);
    }
    return names;
}

/**
 * Write the people as a title line lists them.
 *
 * @param {Array<string>} names - Everyone, from {@link participantNames}.
 * @param {number} [max] - The most names to list.
 * @returns {?string} For example "Ada, Bob and Cy", or "Ada, Bob, Cy, Dee and 3 others"; null for nobody.
 */
export function namesText(names, max = NAMES_LISTED) {
    if (names.length === 0) return null;
    if (names.length === 1) return names[0];
    if (names.length <= max + 1) {
        return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    }
    const rest = names.length - max;
    return `${names.slice(0, max).join(', ')} and ${counted(rest, 'other', 'others')}`;
}

/**
 * Say what the message limit left out, in words that fit a document rather than a screen.
 *
 * @param {?object} meta - The conversation's `meta`, from `normalize`.
 * @param {number} messageCount - How many messages the object holds.
 * @returns {?string} The note; null when nothing was left out.
 */
export function truncationNote(meta, messageCount) {
    if (!meta?.truncated) return null;
    if (!Number.isFinite(meta.rowsLoaded) || !Number.isFinite(meta.total)) {
        return 'Some messages are not included: the object reads at most Maximum messages.';
    }
    const unit = meta.rowsLoaded === messageCount ? ['message', 'messages'] : ['row', 'rows'];
    const read = `${formatCount(meta.rowsLoaded)} of ${counted(meta.total, ...unit)}`;
    if (meta.truncatedTo === 'newest')
        return `Older messages are not included: only the newest ${read} were read.`;
    if (meta.truncatedTo === 'oldest')
        return `Newer messages are not included: only the oldest ${read} were read.`;
    return `Some messages are not included: ${read} were read.`;
}

/**
 * Say what an export that starts partway leaves out, so it never passes for the whole conversation.
 *
 * @param {number} skipped - How many messages come before its first one, in every conversation exported.
 * @param {*} order - The message order: Newest first has the newer messages before the older ones.
 * @returns {?string} For example "Starts partway: 128 older messages were left out."; null when nothing was.
 */
export function partwayNote(skipped, order) {
    if (!(skipped > 0)) return null;
    const which = readOrder(order) === ORDERS.NEWEST ? 'newer' : 'older';
    const were = counted(skipped, `${which} message was`, `${which} messages were`);
    return `Starts partway: ${were} left out.`;
}

/**
 * Find where each conversation shown starts, from the reader's place on.
 *
 * A place belongs to the messages it was read among. Every new layout brings new ones, and so does a resize
 * that changes how many conversations fit, so the messages to start at are looked up among them by key, as
 * the list finds its own place again. A conversation whose start has gone, or that was not shown before,
 * starts at its first message: everything is a better answer than a start the reader never saw. All of them
 * do once the order is flipped, since the list then starts again at its top.
 *
 * @param {object} view - The view, as {@link buildExportModel} takes it.
 * @param {object} place - Where the reader was, as {@link buildExportModel} takes it.
 * @returns {Array<number>} The index each conversation starts at; an empty list for every message.
 */
function startsOf(view, place) {
    const { board = null } = view;
    const { messages } = view.conversation;
    if (place.messages === messages) return place.starts;
    if (readOrder(place.order) !== readOrder(view.settings?.order)) return [];
    const at = new Map(messages.map((message, index) => [bubbleKey(message), index]));
    /**
     * Find a message of the place among the ones shown now.
     *
     * @param {?object} message - The message.
     * @returns {number} Its index; 0, which holds everything, when it has gone.
     */
    const now = (message) => (message && at.get(bubbleKey(message))) ?? 0;
    const starts = place.starts.map((start) => place.messages[start]);
    if (!board) return [now(starts[0])];
    if (!board.rows)
        return board.lanes.map(({ key }) => now(starts.find((each) => laneKeyOf(each) === key)));
    // Linked lanes share the row at the top, whose first message may have gone with a lane that no longer fits.
    const shown = new Set(board.lanes.map((lane) => lane.key));
    const first = place.messages.slice(place.starts[0]).find((each) => shown.has(laneKeyOf(each)));
    const start = board.rows.start[board.rows.of[now(first)]];
    return board.lanes.map(() => start);
}

/**
 * List the messages of each conversation shown, all of them or from the reader's place on.
 *
 * @param {object} view - The view, as {@link buildExportModel} takes it.
 * @param {?object} [place] - Where the reader was, as {@link buildExportModel} takes it; null for every message.
 * @returns {Array<Array<number>>} The messages' indices in the view: a list per lane, or one list.
 */
function indicesShown(view, place = null) {
    const { messages } = view.conversation;
    const conversations = view.board
        ? view.board.lanes.map((lane) => [...lane.indices])
        : [messages.map((_, index) => index)];
    if (!place) return conversations;
    const starts = startsOf(view, place);
    return conversations.map((indices, number) =>
        indices.filter((index) => index >= (starts[number] ?? 0))
    );
}

/**
 * Count what an export can hold: every message, and the ones from the reader's place on.
 *
 * @param {object} view - The view, as {@link buildExportModel} takes it.
 * @param {?object} place - Where the reader was, as {@link buildExportModel} takes it.
 * @returns {Array<{all: number, fromPlace: number}>} The counts per lane, or one entry without lanes.
 */
export function exportCounts(view, place) {
    const fromPlace = indicesShown(view, place);
    return indicesShown(view).map((indices, number) => ({
        all: indices.length,
        fromPlace: fromPlace[number].length,
    }));
}

/**
 * Count the highlights of some of the messages, by category.
 *
 * @param {?object} result - The conversation highlighter's result, for every message shown.
 * @param {Array<number>} indices - The messages to count in.
 * @returns {{byCategory: Map<string, number>, none: number}} The counts, as the result keeps its own.
 */
function highlightCounts(result, indices) {
    const byCategory = new Map();
    let none = 0;
    for (const index of indices) {
        const entry = result?.byMessage?.[index];
        if (!entry) continue;
        for (const [name, count] of entry.byCategory)
            byCategory.set(name, (byCategory.get(name) ?? 0) + count);
        none += entry.none;
    }
    return { byCategory, none };
}

/**
 * Name the conversation of a whole export without lanes.
 *
 * @param {Array<object>} messages - The messages.
 * @param {string} title - The object's title.
 * @returns {string} The thread's name when every message has the same one; the object's title otherwise.
 */
function singleHeading(messages, title) {
    const first = messages[0];
    const oneThread =
        first &&
        first.threadId !== null &&
        first.threadId !== undefined &&
        messages.every((message) => laneKeyOf(message) === laneKeyOf(first));
    if (oneThread) return laneLabelOf(first);
    return title || 'Conversation';
}

/**
 * List the messages to read the days of an export from: the ones it holds, but for an undated first one.
 *
 * A message without a timestamp belongs to the day of the last dated one before it, as on screen. An export
 * that starts at it leaves that one out, so its day is read from there.
 *
 * @param {Array<object>} messages - Every message of the view, by index.
 * @param {Array<number>} indices - The indices of the messages exported, in order.
 * @param {?Int32Array} [prevInLane] - The message before each one in its own lane, from the board, to look
 *     only there; null to look among them all.
 * @returns {Array<object>} A message for each index.
 */
function datedMessages(messages, indices, prevInLane = null) {
    let first = indices[0] ?? -1;
    while (first >= 0 && wallClockOf(messages[first]) === null)
        first = prevInLane ? prevInLane[first] : first - 1;
    return indices.map((index, position) => messages[position === 0 && first >= 0 ? first : index]);
}

/**
 * Lay out one column of messages: a day row where a day starts, and a row per message.
 *
 * @param {Array<object>} messages - Every message of the view, by index.
 * @param {Array<number>} indices - The indices of the column's messages, in order.
 * @param {object} options - How.
 * @param {number} options.gapSec - The gap that starts a new cluster.
 * @param {boolean} options.days - Whether days are separated.
 * @param {?Int32Array} [options.prevInLane] - For one of several lanes, the board's `prevInLane`.
 * @returns {Array<object>} The rows.
 */
function columnRows(messages, indices, { gapSec, days, prevInLane = null }) {
    const column = indices.map((index) => messages[index]);
    const dated = datedMessages(messages, indices, prevInLane);
    const starts = days ? dayStarts(dated) : new Uint8Array(column.length);
    const rows = [];
    indices.forEach((index, position) => {
        const message = messages[index];
        if (starts[position]) {
            const wallClock = wallClockOf(dated[position]);
            if (wallClock !== null) {
                rows.push({ kind: 'day', key: `d${index}`, label: dayHeading(wallClock) });
            }
        }
        const previous = position > 0 ? column[position - 1] : null;
        rows.push({
            kind: 'messages',
            key: `m${index}`,
            cells: [
                { message, index, showAuthor: startsCluster(message, previous, gapSec), day: null },
            ],
        });
    });
    return rows;
}

/**
 * Lay out conversations side by side and lined up in time, as linked lanes are.
 *
 * @param {object} board - The board, from `buildBoard`, with `rows`.
 * @param {Array<number>} indices - The indices of the messages to lay out, in order.
 * @param {object} options - How.
 * @param {number} options.gapSec - The gap that starts a new cluster.
 * @param {boolean} options.days - Whether days are separated.
 * @returns {Array<object>} The rows.
 */
function linkedRows(board, indices, { gapSec, days }) {
    const { rows, laneOf, messages, lanes } = board;
    // Counted among the messages laid out, not the board's own: an export that starts partway through a day
    // names that day too.
    const dated = datedMessages(messages, indices);
    const starts = days ? dayStarts(dated) : null;
    const previous = new Array(lanes.length).fill(null);
    const out = [];
    let row = -1;
    let cells = null;
    indices.forEach((index, position) => {
        const message = messages[index];
        if (rows.of[index] !== row) {
            row = rows.of[index];
            cells = new Array(lanes.length).fill(null);
            out.push({ kind: 'messages', key: `r${row}`, cells });
        }
        const wallClock = starts?.[position] ? wallClockOf(dated[position]) : null;
        // Above the row the message is in, which is the last one so far.
        if (wallClock !== null)
            out.splice(-1, 0, { kind: 'day', key: `d${index}`, label: dayHeading(wallClock) });
        const lane = laneOf[index];
        cells[lane] = {
            message,
            index,
            showAuthor: startsCluster(message, previous[lane], gapSec),
            day: null,
        };
        previous[lane] = message;
    });
    return out;
}

/**
 * Lay out conversations side by side, each packed on its own, as free lanes are.
 *
 * Row N holds each conversation's Nth message, and a day starts inside a column rather than across them.
 *
 * @param {Array<object>} messages - Every message of the view, by index.
 * @param {Array<Array<number>>} conversations - The indices of each conversation's messages, in order.
 * @param {object} options - How.
 * @param {number} options.gapSec - The gap that starts a new cluster.
 * @param {boolean} options.days - Whether days are separated.
 * @param {Int32Array} options.prevInLane - The board's `prevInLane`.
 * @returns {Array<object>} The rows.
 */
function freeRows(messages, conversations, { gapSec, days, prevInLane }) {
    const depth = Math.max(0, ...conversations.map((indices) => indices.length));
    const dated = conversations.map((indices) => datedMessages(messages, indices, prevInLane));
    const out = [];
    for (let position = 0; position < depth; position++) {
        const cells = conversations.map((indices, lane) => {
            if (position >= indices.length) return null;
            const index = indices[position];
            const message = messages[index];
            const previous = position > 0 ? messages[indices[position - 1]] : null;
            const wallClock = wallClockOf(dated[lane][position]);
            const previousClock = previous ? wallClockOf(dated[lane][position - 1]) : null;
            const newDay =
                days &&
                wallClock !== null &&
                (previousClock === null || dayKey(previousClock) !== dayKey(wallClock));
            return {
                message,
                index,
                showAuthor: startsCluster(message, previous, gapSec),
                day: newDay ? dayHeading(wallClock) : null,
            };
        });
        out.push({ kind: 'messages', key: `p${position}`, cells });
    }
    return out;
}

/**
 * Find the lane a right-click landed in.
 *
 * @param {?object} board - The board shown, or null.
 * @param {?EventTarget} target - What was right-clicked.
 * @returns {?number} The lane's index, or null when the click was not in a lane.
 */
export function laneAt(board, target) {
    if (!board || typeof target?.closest !== 'function') return null;
    const lane = target.closest('[data-lane]');
    const number = lane ? Number(lane.getAttribute('data-lane')) : NaN;
    if (Number.isInteger(number) && number >= 0 && number < board.lanes.length) return number;
    const bubble = target.closest('[data-message-index]');
    const index = bubble ? Number(bubble.getAttribute('data-message-index')) : NaN;
    if (Number.isInteger(index) && index >= 0 && index < board.laneOf.length)
        return board.laneOf[index];
    return null;
}

/**
 * Work out what an export holds.
 *
 * @param {object} view - The props the object last rendered with: `conversation` (the messages shown, in
 *     board order with lanes), `board`, `highlights`, `settings` and `layout`.
 * @param {object} [options] - What to export.
 * @param {?number} [options.lane] - The lane to export alone; null for every conversation shown.
 * @param {?{messages: Array<object>, order: string, starts: Array<number>}} [options.place] - Where the reader
 *     was, from the conversation's `readingPlace()`, to start each conversation there; null for every message.
 * @param {number} [options.now] - When, in epoch milliseconds.
 * @returns {?object} The model: `heading`, `facts` (lines under the heading), `notes`, `legend`,
 *     `showLabels`, `columns` (one per conversation, each `label` and `count`), `headed` (whether the
 *     columns have headers), `rows`, `messageCount`, `footer`, `title` (for the file name) and
 *     `conversationLabel` (the lane exported, or null); null with nothing to export.
 */
export function buildExportModel(view, { lane = null, place = null, now = Date.now() } = {}) {
    const messages = view?.conversation?.messages ?? [];
    if (messages.length === 0) return null;
    const settings = view.settings ?? {};
    const board = view.board ?? null;
    const gapSec =
        Number(settings.groupGapSec) >= 0 ? Number(settings.groupGapSec) : DEFAULT_GAP_SEC;
    const days = settings.dateSeparators !== false;
    const title = typeof view.layout?.title === 'string' ? view.layout.title.trim() : '';

    const conversations = indicesShown(view, place);
    let columns;
    let rows;
    let indices;
    let heading;
    let conversationLabel = null;
    let held = messages.length;
    const single = board && Number.isInteger(lane) && lane >= 0 && lane < board.lanes.length;
    if (single) {
        const chosen = board.lanes[lane];
        indices = conversations[lane];
        columns = [{ label: chosen.label, count: indices.length }];
        rows = columnRows(messages, indices, { gapSec, days, prevInLane: board.prevInLane });
        heading = chosen.label;
        conversationLabel = chosen.label;
        held = chosen.indices.length;
    } else if (board) {
        indices = conversations.flat().sort((a, b) => a - b);
        columns = board.lanes.map((each, number) => ({
            label: each.label,
            count: conversations[number].length,
        }));
        rows = board.rows
            ? linkedRows(board, indices, { gapSec, days })
            : freeRows(messages, conversations, { gapSec, days, prevInLane: board.prevInLane });
        heading = title || counted(board.lanes.length, 'conversation', 'conversations');
    } else {
        [indices] = conversations;
        columns = [{ label: null, count: indices.length }];
        rows = columnRows(messages, indices, { gapSec, days });
        heading = singleHeading(messages, title);
    }
    if (indices.length === 0) return null;
    const exported = indices.map((index) => messages[index]);

    const counts =
        columns.length > 1
            ? `${counted(columns.length, 'conversation', 'conversations')} · ${counted(exported.length, 'message', 'messages')}`
            : counted(exported.length, 'message', 'messages');
    const facts = [namesText(participantNames(exported)), dateSpanText(exported), counts].filter(
        Boolean
    );

    const notes = [];
    const partway = partwayNote(held - exported.length, settings.order);
    if (partway) notes.push({ kind: 'partway', text: partway });
    const truncated = truncationNote(view.conversation.meta, view.conversation.messages.length);
    if (truncated) notes.push({ kind: 'truncated', text: truncated });
    if (exported.some((message) => message.context)) {
        notes.push({
            kind: 'context',
            text: 'Faded messages are context: they are in the same conversations, but outside the selection.',
        });
    }

    const highlights = view.highlights ?? null;
    const values = highlights?.answer?.kind === HIGHLIGHT_KINDS.VALUES;
    // The legend lists what occurs in the export, which may hold only some of the messages counted.
    const result =
        exported.length === messages.length
            ? highlights?.result
            : { ...highlights?.result, counts: highlightCounts(highlights?.result, indices) };
    const legend =
        values && highlights.styles?.enabled && highlights.settings?.category?.showLegend
            ? legendEntries(highlights.styles, result, highlights.answer.categories?.list ?? [])
                  .filter((entry) => !entry.empty)
                  .map((entry) => ({ label: entry.label, color: entry.color }))
            : [];

    return {
        heading,
        facts,
        notes,
        legend,
        showLabels: Boolean(
            values && highlights.styles?.enabled && highlights.settings?.category?.showLabels
        ),
        columns,
        headed: columns.length > 1,
        rows,
        messageCount: exported.length,
        avatars: settings.showAvatars !== false,
        footer: exportedOnText(now),
        title,
        conversationLabel,
    };
}
