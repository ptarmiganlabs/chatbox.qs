/**
 * Where the reader is in a conversation, and where to put them back once other messages are shown.
 *
 * Shared by every list that shows messages: the single conversation, and each lane or row of
 * conversations shown side by side. Moved here unchanged from ChatLog, which still re-exports them.
 */

/**
 * The key that identifies a bubble within the conversation.
 *
 * Message ids can repeat — two authors sharing one, or two messages that only
 * share an id — so the open detail, the React row key and the snapshot state all
 * key on this instead. normalize() sets it; the id is the fallback for a message
 * built by hand.
 *
 * @param {object} message - A normalized Message.
 * @returns {string} A key unique within the conversation.
 */
export function bubbleKey(message) {
    return message.key ?? message.id;
}

/** No message holds focus. Shared: never change it. */
export const NO_FOCUS = Object.freeze({ key: null, index: -1 });

/**
 * Find the focused message among the messages shown now.
 *
 * Focus is held by the message's key as well as its index. A selection, or lanes that change with the
 * object's width, can move a message to another index, and an index alone would then hand focus to a
 * different message — or, past the end of fewer messages, to none, leaving no tab stop.
 *
 * @param {{key: ?string, index: number}} focus - The message focus was put on, and its index then.
 * @param {Array<object>} messages - The messages shown now.
 * @returns {number} Its index now; -1 when nothing is focused or the message is no longer shown.
 */
export function resolveFocusIndex(focus, messages) {
    if (focus?.key === null || focus?.key === undefined) return -1;
    const { index } = focus;
    if (index >= 0 && index < messages.length && bubbleKey(messages[index]) === focus.key)
        return index;
    return messages.findIndex((message) => bubbleKey(message) === focus.key);
}

/** How far a row must reach below the top of the view to count as shown, in pixels. */
const SHOWN_BELOW_TOP_PX = 2;

/**
 * Find the message the reader is at: the first one whose bottom is below the top of the view.
 *
 * Read from the rows on screen rather than from the virtualizer's range, which also counts the rows it
 * draws beyond the view. The day header the virtualizer holds at the top of the view covers the rows
 * under it, so the view starts below it; a row reaching a fraction of a pixel further is not shown.
 *
 * @param {?HTMLElement} view - The element that scrolls.
 * @param {?HTMLElement} list - The element the rows are in.
 * @returns {number} The message's index, or -1 when no row is laid out below the top of the view.
 */
export function messageAtTop(view, list) {
    const viewTop = view?.getBoundingClientRect?.().top;
    if (typeof viewTop !== 'number') return -1;
    const held = view.querySelector?.('[data-testid="virtuoso-top-item-list"]');
    const top = Math.max(viewTop, held?.getBoundingClientRect().bottom ?? viewTop);
    for (const node of list?.querySelectorAll?.('[data-message-index]') ?? []) {
        if (node.getBoundingClientRect().bottom > top + SHOWN_BELOW_TOP_PX) {
            return Number(node.getAttribute('data-message-index'));
        }
    }
    return -1;
}

/**
 * Tell whether the reader has scrolled to the end of a list.
 *
 * @param {?HTMLElement} view - The element that scrolls.
 * @returns {boolean} True at the end; false where nothing has been scrolled, as in a list that fits its view.
 */
export function isAtEnd(view) {
    if (!(view?.scrollTop > 0)) return false;
    return view.scrollHeight - view.scrollTop - view.clientHeight <= SHOWN_BELOW_TOP_PX;
}

/**
 * Find where the reader was in a list, from what a snapshot recorded.
 *
 * @param {?Array<{key: string, end: boolean}>} places - The reader's place in each list that was shown, from
 *     `readPlaceSnapshot`.
 * @param {Array<object>} messages - The messages of one of those lists.
 * @returns {{index: number, end: boolean}} The index of the message at the top of the view, and whether the
 *     reader was at the end of the list; the top of the list when none of the places is in it.
 */
export function placeIn(places, messages) {
    for (const { key, end } of places ?? []) {
        const index = messages.findIndex((message) => bubbleKey(message) === key);
        if (index >= 0) return { index, end };
    }
    return { index: 0, end: false };
}

/**
 * Find where to put the reader back once other messages are shown.
 *
 * @param {{messages: Array<object>, index: number}} place - The messages that were shown, and the index
 *     of the one the reader was at.
 * @param {Array<object>} messages - The messages shown now.
 * @returns {number} The index of the reader's message among `messages`; when a selection removed it, of
 *     the first message after it that is still shown, else of the last one before it; -1 when none is.
 */
export function returnIndex(place, messages) {
    const before = place?.messages ?? [];
    const from = Math.min(Math.max(place?.index ?? 0, 0), before.length);
    // A render that rebuilt the same messages leaves the reader's message where it was.
    if (from < messages.length && from < before.length) {
        if (bubbleKey(messages[from]) === bubbleKey(before[from])) return from;
    }
    const at = new Map(messages.map((message, index) => [bubbleKey(message), index]));
    for (let i = from; i < before.length; i++) {
        const index = at.get(bubbleKey(before[i]));
        if (index !== undefined) return index;
    }
    for (let i = from - 1; i >= 0; i--) {
        const index = at.get(bubbleKey(before[i]));
        if (index !== undefined) return index;
    }
    return -1;
}
