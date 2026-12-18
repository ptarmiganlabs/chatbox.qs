/**
 * Message order: which end of the conversation is shown first.
 *
 * Two sources decide it. **Behaviour → Message order** is what the app developer chose, Oldest first
 * unless they changed it: the newest message at the bottom, as a chat reads. The button in the bar is the
 * reader's own, for as long as the object is open, and it gives way the moment the setting itself changes,
 * so a developer who changes the order is not overruled by a reader's old pick. Text size resolves the
 * same way.
 *
 * Pure: no engine, no DOM.
 */

/** The orders there are. */
export const ORDERS = Object.freeze({ OLDEST: 'oldest', NEWEST: 'newest' });

/** What an object saved before the setting existed, or holding anything else, is shown in. */
export const DEFAULT_ORDER = ORDERS.OLDEST;

/**
 * Read a stored order, refusing anything that is not one.
 *
 * @param {*} value - The stored value.
 * @returns {string} {@link ORDERS.NEWEST} or {@link ORDERS.OLDEST}.
 */
export function readOrder(value) {
    return value === ORDERS.NEWEST ? ORDERS.NEWEST : DEFAULT_ORDER;
}

/**
 * The other order.
 *
 * @param {*} order - An order, read as {@link readOrder} reads it.
 * @returns {string} The order the button flips to.
 */
export function flipOrder(order) {
    return readOrder(order) === ORDERS.NEWEST ? ORDERS.OLDEST : ORDERS.NEWEST;
}

/**
 * Record the reader's pick, with the setting it was made over.
 *
 * @param {*} setting - The stored setting when the reader picked.
 * @param {*} order - The order they picked.
 * @returns {{order: string, from: string}} The pick.
 */
export function pickOrder(setting, order) {
    return { order: readOrder(order), from: readOrder(setting) };
}

/**
 * Keep the reader's pick, or let it go once the setting is no longer the one it was made over.
 *
 * {@link resolveOrder} already passes over a pick made over another setting, in the very render the
 * setting changes in. That alone only hides it: the setting changed back would bring it back, over a
 * developer who has chosen twice since. So the object also forgets it, with this, after that render.
 *
 * @param {*} setting - The stored setting.
 * @param {?{order: string, from: string}} picked - From {@link pickOrder}, or null.
 * @returns {?{order: string, from: string}} The same pick, or null once it has given way.
 */
export function keepPick(setting, picked) {
    return picked && picked.from === readOrder(setting) ? picked : null;
}

/**
 * Resolve the order shown: the reader's pick while the setting is still what it was when they made it,
 * the setting otherwise.
 *
 * @param {*} setting - The stored setting.
 * @param {?{order: string, from: string}} picked - From {@link pickOrder}, or null.
 * @returns {string} The order to show.
 */
export function resolveOrder(setting, picked) {
    return readOrder(keepPick(setting, picked)?.order ?? setting);
}

/**
 * The settings the conversation is drawn with: the stored ones, in the order resolved.
 *
 * The bag itself when it already says so, so an object nobody has flipped keeps the settings it always
 * had.
 *
 * @param {object} settings - The `chatbox` property bag.
 * @param {string} order - From {@link resolveOrder}.
 * @returns {object} The bag, or a copy of it with `order` set.
 */
export function withOrder(settings, order) {
    const bag = settings ?? {};
    return readOrder(bag.order) === order ? bag : { ...bag, order };
}

export default resolveOrder;
