/**
 * Which message has the keyboard, and keeping the browser's focus with it.
 *
 * One message takes the object's tab stop (roving tabindex): the one the reader last went to, or the first. So
 * the whole conversation costs the sheet a single stop instead of one per message. The browser has a focus of its
 * own, and two things pull them apart:
 *
 * - The reader moves the browser's focus without the arrow keys, with Tab or a click. The message follows it.
 * - The list takes the message's row away. It draws only the rows near the view, and draws a row anew once it has
 *   measured the ones around it. The browser drops the focus with the row, and the next key reaches nothing. So
 *   while the row is gone the list itself has the focus, or the tab stop, and hands it back once the row is drawn
 *   again (GOTCHAS 75).
 *
 * The focus is only ever moved for a key pressed in the conversation, or when what had it was taken away: never
 * from the search box, and never from another object on the sheet.
 */
import { useEffect, useRef, useState } from 'react';
import { NO_FOCUS, bubbleKey, resolveFocusIndex } from './reader-place';
import { isPartlyInView } from './scroll';

/** How long the list may need to scroll to a message and draw it, in milliseconds. */
const REVEAL_MS = 200;

/**
 * Find the message an element is, or is in.
 *
 * @param {?Element} node - The element.
 * @returns {number} The message's index, or -1 for an element that is in none.
 */
export function messageIndexOf(node) {
    const bubble = node?.closest?.('[data-message-index]');
    return bubble ? Number(bubble.dataset.messageIndex) : -1;
}

/**
 * Keep the browser's focus with the message that has the tab stop, or with its list while it is not drawn.
 *
 * It looks once what has been drawn and taken away is settled, in a microtask: a row can go and come back within
 * one update of the list, and no key gets in between.
 *
 * @param {object} options - Options.
 * @param {function(): ?{list: ?HTMLElement, scroller: ?HTMLElement}} options.find - Finds the list the message is
 *     in, and what scrolls it; null while nothing in the object may have the focus.
 * @param {function(boolean): void} options.onDrawn - Told whether the message is drawn.
 * @returns {object} `holdRef` for the message's bubble, `openRef` for what can be closed with the focus in it,
 *     `follow()`, `stay()`, `settleSoon()`, `isAway()` and `isMoving()`.
 */
function createKeeper({ find, onDrawn }) {
    // The message's bubble, while it is drawn, and when a key last asked for one or the list last took one away.
    let bubble = null;
    let since = 0;
    // Whether the focus is to go where the tab stop is, and whether it is to stay where it is.
    let following = false;
    let staying = false;
    let moving = false;
    let queued = false;

    /**
     * Put the focus where it belongs, now that what is drawn has settled.
     *
     * @returns {void}
     */
    const settle = () => {
        queued = false;
        const wanted = following;
        following = false;
        staying = false;
        const list = find()?.list;
        if (!list) return;
        // A list that has drawn nothing yet says nothing about this message.
        if (bubble || list.querySelector('[data-message-index]')) onDrawn(bubble !== null);
        const { activeElement } = list.ownerDocument;
        const target = bubble ?? list;
        if (target === activeElement || !(wanted || activeElement === list)) return;
        moving = true;
        // Without scrolling: that would undo a step's scroll to its mark, and can scroll the Sense sheet.
        target.focus({ preventScroll: true });
        moving = false;
    };

    /**
     * Settle after what is being drawn now.
     *
     * @returns {void}
     */
    const settleSoon = () => {
        if (queued) return;
        queued = true;
        queueMicrotask(settle);
    };

    /**
     * Have the focus follow the tab stop when it is in an element that is taken away, or gives up the tab stop.
     *
     * @param {HTMLElement} node - The element, still in the page.
     * @returns {void}
     */
    const leave = (node) => {
        if (!staying && node.contains(node.ownerDocument.activeElement)) following = true;
        settleSoon();
    };

    return {
        /**
         * Take the bubble of the message with the tab stop, for as long as it is drawn and has the stop.
         *
         * @param {HTMLElement} node - The bubble.
         * @returns {function(): void} Lets go of it.
         */
        holdRef: (node) => {
            bubble = node;
            settleSoon();
            return () => {
                // The next one may have its bubble already.
                if (bubble === node) bubble = null;
                since = performance.now();
                leave(node);
            };
        },

        /**
         * Watch what the reader can close while the focus is in it: the message's details.
         *
         * @param {HTMLElement} node - The details.
         * @returns {function(): void} Stops watching.
         */
        openRef: (node) => () => leave(node),

        /**
         * Have the focus go to the message that gets the tab stop now, wherever it is in the conversation.
         *
         * @param {boolean} coming - Whether the list is on its way to that message, for a key.
         * @returns {void}
         */
        follow: (coming) => {
            following = true;
            if (coming) since = performance.now();
        },

        /**
         * Leave the focus where it is, though the message it is on gives up the tab stop.
         *
         * @returns {void}
         */
        stay: () => {
            staying = true;
            settleSoon();
        },

        settleSoon,

        /**
         * Tell whether the reader has scrolled away from the message.
         *
         * @returns {boolean} True when none of it is in view, and the list is not on its way to it.
         */
        isAway: () => {
            if (performance.now() - since < REVEAL_MS) return false;
            const scroller = find()?.scroller;
            return !(bubble && scroller && isPartlyInView(scroller, bubble));
        },

        /**
         * Tell whether the focus is being moved from here, not by the reader.
         *
         * @returns {boolean} True while it is.
         */
        isMoving: () => moving,
    };
}

/**
 * Hold which message has the keyboard.
 *
 * Held by the message, not only its index: a selection, or lanes that change, move a message to another index (see
 * resolveFocusIndex).
 *
 * @param {object} options - Options.
 * @param {Array<object>} options.messages - The messages shown.
 * @param {?object} options.board - The lanes, with conversations side by side; null for one conversation.
 * @param {string} options.order - Their order. A flip starts the list again at its top, and the tab stop with it.
 * @param {boolean} options.tabbable - Whether anything in the object may have the focus.
 * @param {{current: ?object}} options.bodyRef - The list's handle.
 * @returns {object} `index`, the message with the keyboard, or -1; `byKey`, whether a key put it there; `stop`, the
 *     message with the tab stop, or -1; `listStop`, the same while that message is not drawn and its list is the
 *     tab stop instead, else -1; the refs `holdRef` and `openRef`; and `focusAt(index)`, `letGo()`, `isAway()`,
 *     `topIndex()` and `onFocus(event)`.
 */
export function useRovingFocus({ messages, board, order, tabbable, bodyRef }) {
    const [focus, setFocus] = useState(NO_FOCUS);
    // Kept on the message that had it, the tab stop would sit at the far end after a flip, where the new list has
    // not drawn it; or, where it is drawn, take the focus from the button that was just pressed.
    const [focusOrder, setFocusOrder] = useState(order);
    const flipped = focusOrder !== order;
    if (flipped) {
        setFocusOrder(order);
        setFocus(NO_FOCUS);
    }
    const index = flipped ? -1 : resolveFocusIndex(focus, messages);
    const stop = tabbable ? Math.max(index, 0) : -1;
    const [drawn, setDrawn] = useState(true);
    const listStop = drawn ? -1 : stop;

    // The keeper is made once, so that its refs are the same at every render.
    const latest = useRef(null);
    latest.current = { stop, drawn };
    const keeperRef = useRef(null);
    keeperRef.current ??= createKeeper({
        /**
         * Find the list the message with the tab stop is in.
         *
         * @returns {?object} The list and its scroller, or null while nothing in the object may have the focus.
         */
        find: () => {
            const at = latest.current.stop;
            return at < 0 ? null : (bodyRef.current?.container(at) ?? null);
        },
        /**
         * Remember whether that message is drawn. Only a change is a new render.
         *
         * @param {boolean} isDrawn - Whether it is.
         * @returns {void}
         */
        onDrawn: (isDrawn) => {
            if (isDrawn !== latest.current.drawn) setDrawn(isDrawn);
        },
    });
    const keeper = keeperRef.current;

    // Sense hands the keyboard over again: to the message that had it, if one did. The list stays where the reader
    // left it, though they may have scrolled on.
    useEffect(() => {
        if (tabbable && index >= 0) keeper.follow(false);
    }, [tabbable]);

    useEffect(() => keeper.settleSoon(), [focus, tabbable]);

    // Remember where a moved message is now, or that it is gone, so the next render finds it at once.
    useEffect(() => {
        if (focus.index === index) return;
        setFocus(index < 0 ? NO_FOCUS : { ...focus, index });
    }, [focus, index]);

    /**
     * Find the message the keys go on from once the reader has scrolled away: the one at the top of the view, in the
     * lane with the tab stop.
     *
     * @returns {number} Its index.
     */
    const topIndex = () => {
        const body = bodyRef.current;
        const lane = board?.laneOf[stop];
        const top = body?.readingIndex(lane) ?? 0;
        if (!body || !board?.rows) return top;
        // Lanes that scroll together share their rows, and tell the first message of the one at the top, whichever
        // lane it is in. The next message of the lane itself can be far below the view.
        const next = board.laneOf.indexOf(lane, top);
        const { list, scroller } = body.container(top);
        const bubble = list?.querySelector(`[data-message-index="${next}"]`);
        return bubble && isPartlyInView(scroller, bubble) ? next : top;
    };

    /**
     * Give a message the keyboard, for a key pressed in the conversation.
     *
     * @param {number} at - The message's index.
     * @returns {void}
     */
    const focusAt = (at) => {
        if (!messages[at]) return;
        keeper.follow(true);
        setFocus({ key: bubbleKey(messages[at]), index: at, byKey: true });
    };

    return {
        index,
        byKey: focus.byKey === true,
        stop,
        listStop,
        holdRef: keeper.holdRef,
        openRef: keeper.openRef,
        isAway: keeper.isAway,
        topIndex,
        focusAt,

        /**
         * Take the keyboard from the message that has it, when the reader leaves the conversation.
         *
         * @returns {void}
         */
        letGo: () => {
            setFocus(NO_FOCUS);
            keeper.stay();
        },

        /**
         * Follow the browser's focus to the message the reader took it to.
         *
         * The list has the tab stop while the message is out of sight. A reader who gets there with Tab goes on to
         * the message at the top of the view.
         *
         * @param {object} event - The React focus event, from anywhere in the object.
         * @returns {void}
         */
        onFocus: (event) => {
            if (!tabbable) return;
            const { target } = event;
            const at = messageIndexOf(target);
            if (at >= 0) {
                if (at !== index && messages[at]) {
                    setFocus({ key: bubbleKey(messages[at]), index: at, byKey: false });
                }
                return;
            }
            if (listStop < 0 || keeper.isMoving()) return;
            if (target !== bodyRef.current?.container(listStop).list) return;
            const top = topIndex();
            focusAt(top);
            bodyRef.current.reveal(top);
        },
    };
}
