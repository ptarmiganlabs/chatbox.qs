/**
 * One scrolling list of messages, and keeping the reader's place in it.
 *
 * Virtualization is react-virtuoso, which covers the two things that are genuinely hard here in one
 * zero-dependency package: variable-height rows (message bubbles are never uniform) and a list that
 * survives container resize — and a Qlik object is resized constantly, by sheet edits, grid drags and
 * fullscreen.
 *
 * The list knows nothing about what a row shows: the conversation view renders each one. It owns the
 * scrolling, and the rules for putting the reader back at their message once a selection replaces the
 * messages (GOTCHAS 28), so every list that shows messages keeps its place the same way.
 *
 * Indices: the messages given are a stretch of the conversation starting at `offset`. Everything that
 * comes in or goes out — scrolling to a message, where the reader is — uses the index in the whole
 * conversation; inside, the virtualizer counts from 0.
 *
 * Items: the virtualizer's items are the messages, or, given `rows`, rows of messages — conversations
 * side by side lined up in time, where one row holds a message from each of several lanes. Scrolling to a
 * message then scrolls to its row, and the reader's place is still kept by message.
 */
import { useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { GroupedVirtuoso, Virtuoso } from 'react-virtuoso';
import styles from './chat.module.css';
import { bubbleKey, isAtEnd, messageAtTop, placeIn, returnIndex } from './reader-place';
import { keepInView, scrollToElement } from './scroll';

/**
 * Find the item a message is in.
 *
 * @param {?{of: Int32Array}} rows - The rows, or null when every message is an item.
 * @param {number} index - The message's index within the list.
 * @returns {number} The item's index.
 */
function itemOf(rows, index) {
    return rows ? (rows.of[index] ?? -1) : index;
}

/**
 * Find the first message of an item.
 *
 * @param {?{start: Int32Array}} rows - The rows, or null when every message is an item.
 * @param {number} item - The item's index.
 * @returns {number} The message's index within the list.
 */
function firstMessageOf(rows, item) {
    return rows ? (rows.start[item] ?? 0) : item;
}

/**
 * Tell which items each day holds.
 *
 * @param {?{groupCounts: number[], labels: string[]}} dayGroups - Day groups over the items, or null for no
 *   day headers.
 * @param {number} count - How many items there are.
 * @returns {Array<{label: string, first: number, end: number}>} Each day's heading, its first item and the
 *   item after its last; without day headers, one with no heading that holds every item.
 */
function daysOf(dayGroups, count) {
    let end = 0;
    return (dayGroups?.groupCounts ?? [count]).map((items, day) => {
        const first = end;
        end += items;
        return { label: dayGroups?.labels[day] ?? '', first, end };
    });
}

/**
 * Render a list of messages.
 *
 * @param {object} props - Component props.
 * @param {object} [props.ref] - Receives the handle: `readingIndex()`, `atEnd()`, `firstVisibleIndex()`,
 *   `jumpTo(index)`, `reveal(index, options)`, `container(index)` and `contains(node)`.
 * @param {Array<object>} props.messages - The messages in this list, in display order.
 * @param {number} [props.offset] - The conversation index of the first of them.
 * @param {?{count: number, start: Int32Array, of: Int32Array}} [props.rows] - Rows of messages to show as
 *   the items, from src/chat/lanes.js; null to show each message as an item.
 * @param {?{groupCounts: number[], labels: string[]}} [props.dayGroups] - Day groups over the items, or
 *   null for no day headers.
 * @param {function(number): object} props.renderItem - Renders an item: the message at a conversation
 *   index, or given `rows`, the row at a row index.
 * @param {boolean} [props.renderAll] - Render every message rather than virtualizing.
 * @param {boolean} [props.live] - Whether this is a live object, not an export render.
 * @param {?Array<{key: string, end: boolean}>} [props.places] - For an export, where the reader was in each
 *   list shown, from `readPlaceSnapshot`: this list starts at the one that is in it. Null to start at the top.
 * @param {string} props.label - The list's accessible name.
 * @param {boolean} [props.busy] - Whether newer messages are loading.
 * @param {number} [props.tabStop] - The conversation index of the message with the object's tab stop, while it is
 *   not drawn: the list it is in takes the stop instead. -1 otherwise.
 * @param {Function} [props.onKeyDown] - Keyboard handler for the list.
 * @param {function(number): void} [props.onRange] - Called with the conversation index of the first
 *   message the virtualizer draws, as it changes.
 * @param {object} [props.context] - Handed to the virtualizer as its context: which list it is.
 * @param {?object} [props.scrollerStyle] - Style for the element that scrolls: the virtualizer's, or the list
 *   itself when it draws every message.
 * @returns {object} The rendered list.
 */
export function ConversationList({
    ref,
    messages,
    offset = 0,
    rows = null,
    dayGroups = null,
    renderItem,
    renderAll = false,
    live = true,
    places = null,
    label,
    busy = false,
    tabStop = -1,
    onKeyDown,
    onRange,
    context,
    scrollerStyle = null,
}) {
    const listRef = useRef(null);
    const virtuosoRef = useRef(null);
    // The element that scrolls: Virtuoso's scroller, or the list itself when every row is rendered.
    const scrollerRef = useRef(null);
    // The first item the virtualizer draws. The fallback for where the reader is, where nothing is laid out.
    const firstVisibleRef = useRef(0);

    // The props as they are now, for the handle and the callbacks, which are made once.
    const latest = useRef(null);
    latest.current = { offset, rows, renderAll, onRange };

    // Both handed to the virtualizer, and made once: a new function each render would change its props
    // on every frame of a drag-resize.
    const handleScrollerRef = useRef(null);
    if (!handleScrollerRef.current) {
        /**
         * Keep hold of the virtualizer's scrolling element.
         *
         * @param {?HTMLElement} node - The scroller, or null when it goes.
         * @returns {void}
         */
        handleScrollerRef.current = (node) => {
            scrollerRef.current = node;
        };
    }
    const handleRangeRef = useRef(null);
    if (!handleRangeRef.current) {
        /**
         * Record the visible range and report it upward.
         *
         * @param {object} range - Virtuoso's { startIndex, endIndex }.
         * @returns {void}
         */
        handleRangeRef.current = (range) => {
            firstVisibleRef.current = range?.startIndex ?? 0;
            const { offset: at, rows: items, onRange: report } = latest.current;
            report?.(at + firstMessageOf(items, firstVisibleRef.current));
        };
    }

    // Whether there are day headers. The library's Virtuoso and GroupedVirtuoso are one component, and it
    // keeps the groups it was given last when none follow. So a list whose day headers come or go gets a
    // new virtualizer, by the keys below (GOTCHAS 76).
    const grouped = Boolean(dayGroups);

    // Where the reader is: the messages on screen, and the index of the one at the top of the view. A
    // selection replaces the messages, and the reader's message can move to another index or go.
    // `shownRef` holds the messages on screen, with the offset and rows they were drawn with, and
    // `restoreRef` the place to return to — the message, and the item it was in, -1 when a new virtualizer
    // starts at its top — once the new messages are shown.
    const shownRef = useRef({ messages, offset, rows, grouped });
    const restoreRef = useRef(null);
    if (shownRef.current.messages !== messages || shownRef.current.grouped !== grouped) {
        // Read while rendering, while the rows on screen are still the messages the reader saw: once they
        // are replaced, the virtualizer keeps its pixel offset and reports whatever now sits there. Read
        // from the rows, because the virtualizer's range starts with rows drawn above the view, which a
        // selection may remove. Its range is the fallback where nothing is laid out.
        if (restoreRef.current === null) {
            const shown = shownRef.current;
            const atTop = renderAll ? -1 : messageAtTop(scrollerRef.current, listRef.current);
            const index =
                atTop >= 0
                    ? atTop - shown.offset
                    : firstMessageOf(shown.rows, firstVisibleRef.current);
            restoreRef.current = {
                messages: shown.messages,
                index,
                item: shown.grouped === grouped ? itemOf(shown.rows, index) : -1,
            };
        }
        shownRef.current = { messages, offset, rows, grouped };
    } else {
        shownRef.current.offset = offset;
        shownRef.current.rows = rows;
    }

    // When newer rows replace the messages, or a new virtualizer the one before, put the reader back at the
    // message they were reading, or at the nearest one still shown when the selection removed it. After a
    // selection, the kept pixel offset lands on whatever message now happens to sit there, or past the end
    // of a shorter list. A layout effect, so the jump back happens before the new messages are painted at
    // the wrong place.
    useLayoutEffect(() => {
        const place = restoreRef.current;
        if (place === null) return;
        restoreRef.current = null;
        if (renderAll) return;
        const index = returnIndex(place, messages);
        if (index < 0) return;
        const item = itemOf(rows, index);
        // The virtualizer keeps its pixel offset, so an item at the place it was needs no scroll.
        if (item < 0 || item === place.item) return;
        firstVisibleRef.current = item;
        const location = { index: item, align: 'start' };
        virtuosoRef.current?.scrollToIndex?.(location);
        // Once more after this commit: the virtualizer draws the new list's height in an update of its
        // own, and until then a message further down than the old list reached is out of the browser's
        // reach, so the first scroll stops at the old end.
        let current = true;
        queueMicrotask(() => {
            if (current) virtuosoRef.current?.scrollToIndex?.(location);
        });
        return () => {
            current = false;
        };
    }, [messages, rows, renderAll, grouped]);

    useImperativeHandle(
        ref,
        () => ({
            /**
             * Find the message the reader is at: the first one whose bottom is below the top of the view.
             *
             * @returns {number} Its conversation index.
             */
            readingIndex() {
                const list = listRef.current;
                const atTop = messageAtTop(
                    latest.current.renderAll ? list : scrollerRef.current,
                    list
                );
                const { offset: at, rows: items } = latest.current;
                return atTop >= 0 ? atTop : at + firstMessageOf(items, firstVisibleRef.current);
            },

            /**
             * Tell whether the reader has scrolled to the end of the list.
             *
             * @returns {boolean} True at the end of a list that does not fit its view.
             */
            atEnd() {
                return isAtEnd(latest.current.renderAll ? listRef.current : scrollerRef.current);
            },

            /**
             * Tell the first message the virtualizer draws.
             *
             * @returns {number} Its conversation index.
             */
            firstVisibleIndex() {
                const { offset: at, rows: items } = latest.current;
                return at + firstMessageOf(items, firstVisibleRef.current);
            },

            /**
             * Scroll a message to the top of the view.
             *
             * @param {number} index - The message's conversation index.
             * @returns {void}
             */
            jumpTo(index) {
                const list = listRef.current;
                if (!latest.current.renderAll) {
                    virtuosoRef.current?.scrollToIndex?.({
                        index: itemOf(latest.current.rows, index - latest.current.offset),
                        align: 'start',
                        behavior: 'auto',
                    });
                    return;
                }
                const node = list?.querySelector(`[data-message-index="${index}"]`);
                if (node) scrollToElement(list, node, { position: 0 });
            },

            /**
             * Bring a message into view, where the virtualizer may not have drawn it yet.
             *
             * @param {number} index - The message's conversation index.
             * @param {object} [options] - Virtuoso's `scrollIntoView` options, `done` among them; with
             *   every row rendered, `done` is called at once, and does the scrolling where it is given.
             * @returns {void}
             */
            reveal(index, options = {}) {
                if (latest.current.renderAll) {
                    const list = listRef.current;
                    const row = list?.querySelector(`[data-row="${index}"]`);
                    if (options.done) options.done();
                    else if (row) keepInView(list, row);
                    return;
                }
                virtuosoRef.current?.scrollIntoView?.({
                    index: itemOf(latest.current.rows, index - latest.current.offset),
                    ...options,
                });
            },

            /**
             * Tell where a message's row is drawn, and what scrolls it.
             *
             * @param {number} _index - The message's conversation index.
             * @returns {{list: ?HTMLElement, scroller: ?HTMLElement}} The list and its scrolling element.
             */
            container(_index) {
                const list = listRef.current;
                return { list, scroller: latest.current.renderAll ? list : scrollerRef.current };
            },

            /**
             * Tell whether a node is inside this list.
             *
             * @param {?Node} node - The node.
             * @returns {boolean} True when the list holds it.
             */
            contains(node) {
                return Boolean(listRef.current?.contains(node));
            },
        }),
        []
    );

    /**
     * Render some of the items in full, day by day.
     *
     * GroupedVirtuoso renders its own sticky headers, so this is only needed
     * where virtualization is off — the export path, which re-renders every row.
     *
     * @param {Array<object>} days - The days, from {@link daysOf}.
     * @param {number} from - The first item to render.
     * @param {number} to - The item after the last one.
     * @returns {Array<?object>} The days, each with its heading unless it began before these items.
     */
    const renderDays = (days, from, to) =>
        days.map(({ label, first, end }) => {
            const items = [];
            for (let i = Math.max(first, from); i < Math.min(end, to); i += 1) {
                items.push(
                    <div key={bubbleKey(messages[firstMessageOf(rows, i)])}>{itemContent(i)}</div>
                );
            }
            if (items.length === 0) return null;
            return (
                <div key={first}>
                    {label && first >= from ? (
                        <div className={styles.separator}>{label}</div>
                    ) : null}
                    {items}
                </div>
            );
        });

    /**
     * Render the virtualizer's item.
     *
     * @param {number} index - The item's index within this list.
     * @returns {object} The rendered item.
     */
    const itemContent = (index) => renderItem(rows ? index : offset + index);
    const itemCount = rows ? rows.count : messages.length;

    // Where an export starts: at the item that was at the top of the reader's view. For a reader at the end
    // that is past the last item, so the export ends with it: started at the item at the top, which is
    // seldom whole on screen, the last message would be cut instead.
    const place = placeIn(places, messages);
    const start = place.end ? itemCount : itemOf(rows, place.index);

    /**
     * Render every item, for an export: from where the reader was, with the ones above it in the height that
     * is left (see `.listPartway`), so that the end of a conversation does not leave the picture half empty.
     *
     * @returns {object|Array<?object>} The rendered items.
     */
    const renderEveryItem = () => {
        const days = daysOf(dayGroups, itemCount);
        if (start <= 0) return renderDays(days, 0, itemCount);
        // The day the start is in the middle of keeps its heading at the top, as on screen.
        const day = days.find(({ first, end }) => first < start && start < end)?.label;
        return (
            <>
                {day ? (
                    <div className={`${styles.separator} ${styles.listHeld}`} aria-hidden="true">
                        {day}
                    </div>
                ) : null}
                <div className={styles.listAbove}>{renderDays(days, 0, start)}</div>
                <div className={styles.listFrom}>{renderDays(days, start, itemCount)}</div>
            </>
        );
    };

    const isTabStop = tabStop >= offset && tabStop < offset + messages.length;

    let listClass = styles.list;
    // Every row rendered in a live object: the list itself must scroll.
    const scrollsItself = renderAll && live;
    if (scrollsItself) listClass += ` ${styles.listScroll}`;
    if (start > 0) listClass += ` ${styles.listPartway}`;

    return (
        <div
            className={listClass}
            style={scrollsItself ? scrollerStyle : null}
            role="list"
            aria-label={label}
            aria-busy={busy ? 'true' : undefined}
            // Never without one: the list takes the focus of a message that is scrolled away, and Chrome
            // makes a list that scrolls itself a tab stop when nothing says otherwise.
            tabIndex={isTabStop ? 0 : -1}
            ref={listRef}
            onKeyDown={onKeyDown}
        >
            {renderAll ? (
                // Export and print re-render from the layout in a headless
                // browser, where a virtualized window would capture only the
                // rows that happened to be visible.
                renderEveryItem()
            ) : dayGroups ? (
                // GroupedVirtuoso gives genuinely sticky day headers. A
                // separator rendered as an ordinary item cannot stick,
                // because the virtualizer positions items itself.
                <GroupedVirtuoso
                    key="days"
                    ref={virtuosoRef}
                    rangeChanged={handleRangeRef.current}
                    scrollerRef={handleScrollerRef.current}
                    // react-virtuoso makes its scroller tabbable by
                    // default. Left alone that is a second tab stop for
                    // the list, and it exists even when Sense has not
                    // handed focus to this object — so the roving
                    // tabindex would not actually be the only one.
                    tabIndex={-1}
                    style={{ height: '100%', ...scrollerStyle }}
                    context={context}
                    groupCounts={dayGroups.groupCounts}
                    groupContent={(groupIndex) => (
                        <div className={styles.separator}>{dayGroups.labels[groupIndex]}</div>
                    )}
                    itemContent={itemContent}
                    // No followOutput: a list short enough to fit counts as scrolled
                    // to the bottom, so following the rows a cleared selection brings
                    // back would carry the reader past their message (GOTCHAS 28).
                    increaseViewportBy={200}
                />
            ) : (
                <Virtuoso
                    key="plain"
                    ref={virtuosoRef}
                    rangeChanged={handleRangeRef.current}
                    scrollerRef={handleScrollerRef.current}
                    // react-virtuoso makes its scroller tabbable by
                    // default. Left alone that is a second tab stop for
                    // the list, and it exists even when Sense has not
                    // handed focus to this object — so the roving
                    // tabindex would not actually be the only one.
                    tabIndex={-1}
                    style={{ height: '100%', ...scrollerStyle }}
                    context={context}
                    totalCount={itemCount}
                    itemContent={itemContent}
                    // No followOutput: a list short enough to fit counts as scrolled
                    // to the bottom, so following the rows a cleared selection brings
                    // back would carry the reader past their message (GOTCHAS 28).
                    increaseViewportBy={200}
                />
            )}
        </div>
    );
}

export default ConversationList;
