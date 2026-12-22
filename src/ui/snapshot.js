/**
 * Snapshot and export support.
 *
 * Sense does not photograph the live DOM. It captures the object's *layout*,
 * then re-renders from that layout in a backend browser and photographs the
 * result. Scroll offset, the virtualization window, and every piece of component
 * state are gone by then — so anything that must survive has to be written into
 * the layout while the snapshot is being taken, and read back on the far side.
 *
 * Pure functions, so the round trip is testable without a Sense client.
 */
import { localWallClock } from '../chat/grouping';
import { ORDERS } from '../chat/order';
import { bubbleKey } from './reader-place';

/** Where our state lives inside the layout copy. */
const KEY = 'snapshotData';

/** Where the lanes shown live, beside the view state rather than inside it. */
const LANES_KEY = 'chatboxLanes';

/** Where the reader's place in each list lives, beside the view state rather than inside it. */
const PLACE_KEY = 'chatboxPlace';

/** Marks a snapshot whose cube carries the rows shown, and how many phantom rows were left out. */
const ROWS_KEY = 'chatboxRows';

/** The furthest from 1970 a Date can be, either way, in milliseconds. */
const DATE_RANGE_MS = 8.64e15;

/**
 * Report whether this layout is a snapshot being re-rendered.
 *
 * @param {object} [layout] - The object layout.
 * @returns {boolean} True when rendering from captured snapshot state.
 */
export function isSnapshot(layout) {
    return Boolean(layout?.[KEY]?.chatbox);
}

/**
 * Write the view state into a layout copy, for a snapshot.
 *
 * The reader's wall clock goes with it, so the day separators say Today and
 * Yesterday as they did when the snapshot was taken: an export is drawn again on
 * the server, whose clock may be in another time zone, and a story is viewed later.
 *
 * @param {object} layout - The layout copy handed to onTakeSnapshot.
 * @param {object} [state] - { firstVisibleIndex, openId }.
 * @param {number} [now] - When the snapshot is taken, in epoch milliseconds; defaults to the current clock.
 * @returns {object} The same layout, mutated.
 */
export function writeSnapshot(layout, state = {}, now = Date.now()) {
    if (!layout || typeof layout !== 'object') return layout;
    const existing = layout[KEY] && typeof layout[KEY] === 'object' ? layout[KEY] : {};
    layout[KEY] = {
        ...existing,
        chatbox: {
            firstVisibleIndex:
                Number.isInteger(state.firstVisibleIndex) && state.firstVisibleIndex >= 0
                    ? state.firstVisibleIndex
                    : 0,
            openId: typeof state.openId === 'string' ? state.openId : null,
            today: localWallClock(now),
        },
    };
    return layout;
}

/**
 * Read back the view state a snapshot captured.
 *
 * @param {object} [layout] - The object layout.
 * @returns {?object} { firstVisibleIndex, openId, today }, or null when not a snapshot. `today` is the
 *     reader's wall clock when the snapshot was taken; null for a snapshot taken before it was recorded.
 */
export function readSnapshot(layout) {
    const state = layout?.[KEY]?.chatbox;
    if (!state) return null;
    const today = state.today;
    return {
        firstVisibleIndex: Number.isInteger(state.firstVisibleIndex) ? state.firstVisibleIndex : 0,
        openId: typeof state.openId === 'string' ? state.openId : null,
        today: Number.isFinite(today) && Math.abs(today) <= DATE_RANGE_MS ? today : null,
    };
}

/**
 * Write the message order shown into a layout copy, for a snapshot.
 *
 * A reader can flip the order from the bar. An export draws one tile of the conversation, from where the
 * reader was on: drawn in the stored order, it would run the other way from there than the reader had it. So
 * the order goes into the copy's settings, where everything that draws the snapshot reads it.
 *
 * @param {object} layout - The layout copy handed to onTakeSnapshot.
 * @param {?string} order - 'oldest' or 'newest' as shown; anything else leaves the layout as it is.
 * @returns {object} The same layout, with a `chatbox` of its own when the order was written.
 */
export function writeOrderSnapshot(layout, order) {
    if (!layout || typeof layout !== 'object') return layout;
    if (order !== ORDERS.OLDEST && order !== ORDERS.NEWEST) return layout;
    const bag = layout.chatbox && typeof layout.chatbox === 'object' ? layout.chatbox : {};
    if (bag.order === order) return layout;
    // A copy: the bag may be shared with the live layout the copy was made from.
    layout.chatbox = { ...bag, order };
    return layout;
}

/**
 * Write the conversations shown side by side into a layout copy, for a snapshot.
 *
 * An export draws the object at the export's size, where a different number of lanes may fit: the
 * snapshot shows the lanes the reader saw instead.
 *
 * @param {object} layout - The layout copy handed to onTakeSnapshot.
 * @param {?Array<string>} keys - The lane keys shown, in order, or null without lanes.
 * @returns {object} The same layout, mutated when there are lanes.
 */
export function writeLaneSnapshot(layout, keys) {
    if (!layout || typeof layout !== 'object') return layout;
    const kept = Array.isArray(keys) ? keys.filter((key) => typeof key === 'string') : [];
    if (kept.length === 0) return layout;
    const existing = layout[KEY] && typeof layout[KEY] === 'object' ? layout[KEY] : {};
    layout[KEY] = { ...existing, [LANES_KEY]: { keys: kept } };
    return layout;
}

/**
 * Read back the conversations a snapshot showed side by side.
 *
 * @param {object} [layout] - The object layout.
 * @returns {?{keys: Array<string>}} The lane keys, or null when this is not a snapshot or had no lanes.
 */
export function readLaneSnapshot(layout) {
    if (!isSnapshot(layout)) return null;
    const keys = layout[KEY][LANES_KEY]?.keys;
    const kept = Array.isArray(keys) ? keys.filter((key) => typeof key === 'string') : [];
    return kept.length > 0 ? { keys: kept } : null;
}

/**
 * Write where the reader is into a layout copy, for a snapshot.
 *
 * An export draws the conversation again and cannot be scrolled, so without this it would always show the
 * start of it. The message at the top of each list is recorded rather than how far it was scrolled, which
 * says nothing at another size.
 *
 * It is not `firstVisibleIndex`, in the view state, which nothing draws from: stories keep snapshots that
 * have it and have always been drawn from the top, and it counts the messages drawn out of view above.
 *
 * @param {object} layout - The layout copy handed to onTakeSnapshot.
 * @param {?object} place - Where the reader is, from the conversation's `readingPlace()`: `messages`, and for
 *     each list shown the index of the first one on screen in `starts` and whether it is scrolled to its end
 *     in `ends`. Null when no conversation is shown.
 * @returns {object} The same layout, mutated when there is a place.
 */
export function writePlaceSnapshot(layout, place) {
    if (!layout || typeof layout !== 'object') return layout;
    const tops = (place?.starts ?? [])
        .map((start, list) => ({ message: place.messages[start], end: place.ends[list] }))
        .filter(({ message }) => message)
        .map(({ message, end }) => ({ key: bubbleKey(message), end }));
    if (tops.length === 0) return layout;
    const existing = layout[KEY] && typeof layout[KEY] === 'object' ? layout[KEY] : {};
    layout[KEY] = { ...existing, [PLACE_KEY]: { tops } };
    return layout;
}

/**
 * Read back where the reader was when a snapshot was taken.
 *
 * @param {object} [layout] - The object layout.
 * @returns {?Array<{key: string, end: boolean}>} For each list shown, the key of the message at its top and
 *     whether the reader was at its end; null when this is not a snapshot, or one taken before this was
 *     recorded.
 */
export function readPlaceSnapshot(layout) {
    if (!isSnapshot(layout)) return null;
    const tops = layout[KEY][PLACE_KEY]?.tops;
    const kept = Array.isArray(tops) ? tops.filter((top) => typeof top?.key === 'string') : [];
    return kept.length > 0 ? kept.map(({ key, end }) => ({ key, end: end === true })) : null;
}

/**
 * Write the rows shown into a layout copy, for a snapshot.
 *
 * An export draws the object again from this layout with a model that has no data calls at all — no
 * getHyperCubeData — so the rows must travel in it. They go where a layout keeps rows anyway, as the
 * cube's one data page, and the cube they came from goes with them: with Whole conversations that is
 * the widened cube, whose columns are not the object's own.
 *
 * @param {object} layout - The layout copy handed to onTakeSnapshot.
 * @param {?object} shown - What is on screen: { rows, area, phantomTail } as the row read returned
 *   them, and `hyperCube`, the qHyperCube of the layout they were read against. Null when no
 *   conversation is shown, which leaves the layout as it is.
 * @returns {object} The same layout, mutated when there are rows.
 */
export function writeRowSnapshot(layout, shown) {
    if (!layout || typeof layout !== 'object') return layout;
    const rows = shown?.rows;
    const hyperCube = shown?.hyperCube ?? layout.qHyperCube;
    if (!Array.isArray(rows) || !hyperCube || typeof hyperCube !== 'object') return layout;
    // A copy: the rows and the widened cube belong to the live session, and the layout copy is
    // serialized and sent away after this returns.
    const cube = JSON.parse(JSON.stringify(hyperCube));
    delete cube.qDataPages;
    const top = Number.isInteger(shown.area?.qTop) && shown.area.qTop >= 0 ? shown.area.qTop : 0;
    const width = cube.qSize?.qcx ?? shown.area?.qWidth ?? rows[0]?.length ?? 0;
    layout.qHyperCube = {
        ...cube,
        qDataPages: [
            {
                qArea: { qTop: top, qLeft: 0, qWidth: width, qHeight: rows.length },
                qMatrix: JSON.parse(JSON.stringify(rows)),
            },
        ],
    };
    const phantomTail = Math.max(0, Math.floor(shown.phantomTail) || 0);
    const existing = layout[KEY] && typeof layout[KEY] === 'object' ? layout[KEY] : {};
    layout[KEY] = { ...existing, [ROWS_KEY]: { phantomTail } };
    return layout;
}

/**
 * Read back the rows a snapshot carried.
 *
 * @param {object} [layout] - The object layout.
 * @returns {?object} { rows, area, total, truncated, phantomTail }, shaped as the row read returns
 *   them; null when this is not a snapshot or it carried no rows.
 */
export function readRowSnapshot(layout) {
    if (!isSnapshot(layout)) return null;
    const record = layout[KEY][ROWS_KEY];
    const page = layout.qHyperCube?.qDataPages?.[0];
    if (!record || !Array.isArray(page?.qMatrix)) return null;
    const rows = page.qMatrix;
    const total = layout.qHyperCube.qSize?.qcy ?? rows.length;
    return {
        rows,
        area: {
            qTop: page.qArea?.qTop ?? 0,
            qLeft: 0,
            qWidth: page.qArea?.qWidth ?? layout.qHyperCube.qSize?.qcx ?? 0,
            qHeight: rows.length,
        },
        total,
        truncated: total > rows.length,
        phantomTail: Math.max(0, Math.floor(record.phantomTail) || 0),
    };
}

/**
 * Report whether virtualization should be turned off for this render.
 *
 * A virtualized list renders only what fits the viewport. The export browser
 * photographs whatever it is given, so a virtualized render captures one screen
 * of a conversation and silently drops the rest. Snapshot and export renders
 * therefore render every message.
 *
 * @param {object} [layout] - The object layout.
 * @param {object} [settings] - The `chatbox` property bag.
 * @returns {boolean} True when the list should render every message.
 */
export function shouldRenderAll(layout, settings) {
    if (isSnapshot(layout)) return true;
    return settings?.virtualize === false;
}
