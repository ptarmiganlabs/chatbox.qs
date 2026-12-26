/**
 * Conversations side by side: a lane per conversation, each headed by its name.
 *
 * With free scrolling every lane is a list of its own, which keeps its own place. With linked scrolling
 * the lanes are columns of one list, whose items are rows lined up in time: a row holds at most one
 * message per lane, and everything in it is later than everything above it, so every height on screen is
 * the same moment in all lanes. The conversation view reaches either through one handle, by message
 * index, as it reaches a single list.
 *
 * Conversation names are field data, and reach the DOM as React children and attributes only.
 */
import { useImperativeHandle, useLayoutEffect, useMemo, useRef } from 'react';
import { buildDayGroups } from '../chat/grouping';
import { conversationsShownText, rowDayGroups } from '../chat/lanes';
import { counted, formatCount } from '../util/format';
import ConversationList from './ConversationList';
import { ICONS, Icon, tooltip } from './controls';
import styles from './chat.module.css';

/**
 * Say which conversations the lanes show, when that is not simply all of them.
 *
 * With lanes, the newest rows are read up to the message limit, so the conversations with the latest
 * activity are read even when the limit cuts the rows short. The conversations are counted among the rows
 * read, though — older ones may not have been read, and with fewer conversations read than lanes allowed,
 * one of them would have had a lane — so the line says which rows it counted.
 *
 * @param {object} board - The board.
 * @param {object} [meta] - The conversation's `meta`: `truncated`, `truncatedTo`, `rowsLoaded` and `total`.
 * @returns {?string} For example "4 of 12 conversations", or "3 conversations among the newest 5,000 of
 *     12,000 rows"; null when every conversation is shown and every row was read.
 */
export function laneCaption(board, meta = {}) {
    if (!board) return null;
    const shown = conversationsShownText(board);
    if (!meta?.truncated) return board.lanes.length < board.total ? shown : null;
    if (!Number.isFinite(meta.rowsLoaded) || !Number.isFinite(meta.total)) return shown;
    const which = meta.truncatedTo ? `the ${meta.truncatedTo} ` : '';
    return `${shown} among ${which}${formatCount(meta.rowsLoaded)} of ${counted(meta.total, 'row', 'rows')}`;
}

/**
 * Render the button at one end of the lane headers, which brings the conversations beyond it.
 *
 * It sits where the lanes run out, since that is where a reader looks for more of them, and says how
 * many there are that way. With none it stays, marked disabled: a button that went would leave a header
 * under the pointer, and the next click would select that conversation. It is `aria-disabled` rather
 * than `disabled` so it keeps the focus of a reader who pages with the keyboard.
 *
 * @param {object} props - Component props.
 * @param {object} [props.ref] - Receives the button.
 * @param {number} props.direction - -1 for the ones before, 1 for the ones after.
 * @param {number} props.count - How many conversations there are that way.
 * @param {boolean} props.tabbable - Whether it takes the object's tab stop.
 * @param {Function} props.onClick - What a click does, while there are any.
 * @returns {object} The rendered button.
 */
function PageButton({ ref, direction, count, tabbable, onClick }) {
    const back = direction < 0;
    const where = back ? 'previous' : 'next';
    const label =
        count > 0
            ? `${formatCount(count)} ${where} ${count === 1 ? 'conversation' : 'conversations'}`
            : `No ${where} conversations`;
    const activity = back ? 'more' : 'less';
    const hint = count > 0 ? `Shows the ones with ${activity} recent activity` : '';
    const icon = <Icon paths={back ? ICONS.left : ICONS.right} />;
    return (
        <button
            ref={ref}
            type="button"
            className={styles.lanePage}
            title={tooltip(label, hint)}
            aria-label={label}
            aria-disabled={count > 0 ? undefined : 'true'}
            data-lane-page={direction}
            tabIndex={tabbable ? 0 : -1}
            onClick={count > 0 ? onClick : undefined}
        >
            {back ? icon : null}
            {count > 0 ? <span>{formatCount(count)}</span> : null}
            {back ? null : icon}
        </button>
    );
}

/**
 * Render the conversations side by side.
 *
 * @param {object} props - Component props.
 * @param {object} [props.ref] - Receives the handle, the same as a `ConversationList`'s, by message index;
 *   `readingIndex(lane)` takes the lane to read, the one last scrolled, clicked or focused by default, and
 *   `atEnd(lane)` the lane to ask about.
 * @param {object} props.board - The board, from `buildBoard`.
 * @param {function(number): object} props.renderRow - Renders the message at a board index.
 * @param {boolean} [props.dateSeparators] - Whether lanes have day headers.
 * @param {number} [props.today] - The reader's wall clock for Today and Yesterday, as a snapshot recorded it;
 *   the reader's clock now by default.
 * @param {boolean} [props.renderAll] - Render every message rather than virtualizing.
 * @param {boolean} [props.live] - Whether this is a live object, not an export render.
 * @param {?Array<object>} [props.places] - For an export, where the reader was in each lane, from
 *   `readPlaceSnapshot`.
 * @param {boolean} [props.busy] - Whether newer messages are loading.
 * @param {?string} [props.caption] - The line above the lanes, from `laneCaption`.
 * @param {number} [props.tabStop] - The board index of the message with the object's tab stop, while it is not
 *   drawn: its list takes the stop instead. -1 otherwise.
 * @param {Function} [props.onKeyDown] - Keyboard handler for the lists.
 * @param {function(number): void} [props.onRange] - Called with the board index of the first message a
 *   lane draws, as it changes.
 * @param {function(?number): ?object} [props.renderRuler] - Renders the overview ruler: a lane's, by lane
 *   number, with free scrolling; the one beside the rows, given null, with linked scrolling.
 * @param {?object} [props.picking] - How a lane header selects its conversation: `tabbable`,
 *   `hint`, `picked` (the keys picked in the open selection session, or null) and `onPick(lane)`;
 *   null while headers do not select.
 * @param {?object} [props.paging] - Stepping the window of conversations from the ends of the headers:
 *   `first`, `shown`, `total`, `tabbable` and `onStep(direction)`; null while all of them are shown.
 * @returns {object} The rendered lanes.
 */
export function LaneBoard({
    ref,
    board,
    renderRow,
    dateSeparators = true,
    today,
    renderAll = false,
    live = true,
    places = null,
    busy = false,
    caption = null,
    picking = null,
    paging = null,
    tabStop = -1,
    onKeyDown,
    onRange,
    renderRuler,
}) {
    const rootRef = useRef(null);
    // Each lane's list, by lane key: a lane that stays keeps its list, and its place, whatever lanes
    // come or go beside it.
    const lists = useRef(new Map());
    // A stable ref callback per lane, so React does not detach and attach a lane's list on every render.
    // A lane's callback goes when its list does, so the map holds only the lanes on screen.
    const refs = useRef(new Map());
    // The lane the reader last scrolled, clicked or focused: where "where the reader is" is read.
    const activeRef = useRef(0);

    // The one list of rows, with linked scrolling.
    const rowsRef = useRef(null);

    const latest = useRef(null);
    latest.current = { board };

    // The buttons at the ends of the headers, by direction, and the one to focus again after a step: a
    // lane's header goes with its lane, and the button in it, so a reader who pages with the keyboard
    // would be dropped out of the object at every press.
    const pageButtons = useRef({});
    const refocusRef = useRef(null);
    useLayoutEffect(() => {
        const direction = refocusRef.current;
        refocusRef.current = null;
        const button = direction === null ? null : pageButtons.current[direction];
        if (!button) return;
        // Only focus that was lost with the old button: a reader who has moved on keeps their place.
        const { activeElement, body } = button.ownerDocument;
        if (activeElement === null || activeElement === body) button.focus({ preventScroll: true });
    }, [board]);

    /**
     * Get the handle of the list a message is in: its lane's, or the list of rows.
     *
     * @param {number} index - The message's board index.
     * @returns {?object} The list handle.
     */
    const listOf = (index) => {
        const { board: now } = latest.current;
        if (now.rows) return rowsRef.current;
        const lane = now.lanes[now.laneOf[index]];
        return lane ? (lists.current.get(lane.key) ?? null) : null;
    };

    /**
     * Get a stable ref callback for a lane's list.
     *
     * @param {string} key - The lane key.
     * @returns {function(?object): void} The callback.
     */
    const refFor = (key) => {
        let callback = refs.current.get(key);
        if (!callback) {
            /**
             * Keep hold of a lane's list handle, and let go of the lane when its list goes.
             *
             * @param {?object} handle - The handle, or null when the lane goes.
             * @returns {void}
             */
            callback = (handle) => {
                if (handle) {
                    lists.current.set(key, handle);
                    return;
                }
                lists.current.delete(key);
                // Only this callback's own entry: a lane that has come back has a new one.
                if (refs.current.get(key) === callback) refs.current.delete(key);
            };
            refs.current.set(key, callback);
        }
        return callback;
    };

    // The day headers, worked out once per board rather than on every render: the object renders again
    // for every step of a resize, and the board stays the same while the lanes do.
    const dayGroups = useMemo(() => {
        if (!dateSeparators) return null;
        if (board.rows) return rowDayGroups(board, today);
        return board.lanes.map((lane) => buildDayGroups(lane.messages, today));
    }, [board, dateSeparators, today]);

    useImperativeHandle(
        ref,
        () => ({
            /**
             * Find the message the reader is at in a lane.
             *
             * @param {number} [lane] - The lane; the one last used by default.
             * @returns {number} The message's board index.
             */
            readingIndex(lane = activeRef.current) {
                const { board: now } = latest.current;
                if (now.rows) {
                    // A row's messages share its height: the reader is at the row's first.
                    const index = rowsRef.current?.readingIndex() ?? 0;
                    return now.rows.start[now.rows.of[index] ?? 0] ?? 0;
                }
                const target = now.lanes[lane] ?? now.lanes[0];
                const list = target ? lists.current.get(target.key) : null;
                return list ? list.readingIndex() : (target?.start ?? 0);
            },

            /**
             * Tell whether the reader has scrolled to the end of a lane.
             *
             * @param {number} lane - The lane.
             * @returns {boolean} True at its end; at the end of the rows when the lanes share them.
             */
            atEnd(lane) {
                const { board: now } = latest.current;
                const list = now.rows ? rowsRef.current : lists.current.get(now.lanes[lane]?.key);
                return list?.atEnd() ?? false;
            },

            /**
             * Tell the first message the lane last used draws.
             *
             * @returns {number} Its board index.
             */
            firstVisibleIndex() {
                const { board: now } = latest.current;
                if (now.rows) return rowsRef.current?.firstVisibleIndex() ?? 0;
                const target = now.lanes[activeRef.current] ?? now.lanes[0];
                return lists.current.get(target?.key)?.firstVisibleIndex() ?? 0;
            },

            /**
             * Scroll a message to the top of its lane.
             *
             * @param {number} index - The message's board index.
             * @returns {void}
             */
            jumpTo(index) {
                listOf(index)?.jumpTo(index);
            },

            /**
             * Bring a message into view in its lane.
             *
             * @param {number} index - The message's board index.
             * @param {object} [options] - Virtuoso's `scrollIntoView` options, `done` among them.
             * @returns {void}
             */
            reveal(index, options = {}) {
                const list = listOf(index);
                if (list) list.reveal(index, options);
                else options.done?.();
            },

            /**
             * Tell where a message's row is drawn, and what scrolls it.
             *
             * @param {number} index - The message's board index.
             * @returns {{list: ?HTMLElement, scroller: ?HTMLElement}} Its lane's list and scrolling element.
             */
            container(index) {
                return listOf(index)?.container(index) ?? { list: null, scroller: null };
            },

            /**
             * Tell whether a node is inside the lanes.
             *
             * @param {?Node} node - The node.
             * @returns {boolean} True when the lanes hold it.
             */
            contains(node) {
                return Boolean(rootRef.current?.contains(node));
            },
        }),
        []
    );

    const captionLine = caption ? (
        <div
            className={styles.laneCaption}
            title="The conversations with the latest activity. Select conversations to choose which are shown."
        >
            {caption}
        </div>
    ) : null;

    /**
     * Render a lane's header: its name and how many messages it has.
     *
     * @param {object} lane - The lane.
     * @returns {object} The header.
     */
    const header = (lane) => {
        const content = (
            <>
                <span className={styles.laneName}>{lane.label}</span>
                <span className={styles.laneCount}>{formatCount(lane.count)}</span>
            </>
        );
        // A lane with no value behind it — the one for messages without a conversation — has
        // nothing to select. A thread dimension that is an expression has: its values are picked by
        // the column, not by a field.
        if (picking === null || lane.elem < 0) {
            return (
                <div className={styles.laneHeader} title={lane.label}>
                    {content}
                </div>
            );
        }
        return (
            <button
                type="button"
                className={styles.laneHeader}
                aria-pressed={picking.picked ? picking.picked.has(lane.key) : undefined}
                tabIndex={picking.tabbable ? 0 : -1}
                title={`${lane.label}\n${picking.hint}`}
                onClick={() => picking.onPick(lane)}
            >
                {content}
            </button>
        );
    };

    /**
     * Render the button at one end of the headers.
     *
     * @param {number} direction - -1 for the start, 1 for the end.
     * @param {number} count - How many conversations there are that way.
     * @returns {object} The button.
     */
    const pageButton = (direction, count) => (
        <PageButton
            ref={(node) => {
                // Only its own entry: the button in the lane that comes may attach first.
                if (node) pageButtons.current[direction] = node;
            }}
            direction={direction}
            count={count}
            tabbable={paging.tabbable}
            onClick={(event) => {
                const button = event.currentTarget;
                refocusRef.current =
                    button.ownerDocument.activeElement === button ? direction : null;
                paging.onStep(direction);
            }}
        />
    );

    /**
     * Render what is above a lane: its header, and beside the first and the last lane's, the buttons
     * that bring the conversations beyond them.
     *
     * @param {object} lane - The lane.
     * @param {number} number - The lane's number.
     * @returns {object} The header, with any button beside it.
     */
    const head = (lane, number) => {
        const isFirst = number === 0;
        const isLast = number === board.lanes.length - 1;
        if (!paging || (!isFirst && !isLast)) return header(lane);
        return (
            <div className={styles.laneHead}>
                {isFirst ? pageButton(-1, paging.first) : null}
                {header(lane)}
                {isLast ? pageButton(1, paging.total - paging.first - paging.shown) : null}
            </div>
        );
    };

    if (board.rows) {
        const { rows, laneOf, lanes } = board;
        const ruler = renderRuler?.(null) ?? null;
        // The scrollbar takes its width from the rows. The list keeps that width free whether it scrolls or not,
        // and so do the headers, so that their columns line up. A snapshot has no list that scrolls.
        const gutter = live ? { scrollbarGutter: 'stable' } : null;
        /**
         * Render a row: a cell per lane, holding the lane's message in the row or nothing.
         *
         * @param {number} row - The row's index.
         * @returns {object} The row.
         */
        const renderCells = (row) => {
            const cells = new Array(lanes.length).fill(-1);
            for (let index = rows.start[row]; index < rows.start[row + 1]; index++) {
                cells[laneOf[index]] = index;
            }
            return (
                <div className={styles.laneRow} data-lane-row={row}>
                    {cells.map((index, number) => (
                        <div key={lanes[number].key} className={styles.laneCell} data-lane={number}>
                            {index >= 0 ? renderRow(index) : null}
                        </div>
                    ))}
                </div>
            );
        };
        return (
            <div
                className={styles.lanes}
                ref={rootRef}
                data-scroll={board.scroll}
                style={{ '--cqs-lanes': String(lanes.length) }}
            >
                {captionLine}
                <div
                    className={styles.laneHeaders}
                    style={gutter}
                    data-ruler={ruler ? 'true' : undefined}
                >
                    {lanes.map((lane, number) => (
                        <section key={lane.key} aria-label={lane.label} data-lane={number}>
                            {head(lane, number)}
                        </section>
                    ))}
                </div>
                <div className={styles.laneBody}>
                    <ConversationList
                        ref={rowsRef}
                        messages={board.messages}
                        rows={rows}
                        dayGroups={dayGroups}
                        renderItem={renderCells}
                        renderAll={renderAll}
                        live={live}
                        places={places}
                        label={`Conversations side by side, ${counted(board.messages.length, 'message', 'messages')}`}
                        busy={busy}
                        tabStop={tabStop}
                        onKeyDown={onKeyDown}
                        onRange={onRange}
                        context={{ lane: 'linked' }}
                        scrollerStyle={gutter}
                    />
                    {ruler}
                </div>
            </div>
        );
    }

    return (
        <div className={styles.lanes} ref={rootRef} data-scroll={board.scroll}>
            {captionLine}
            <div className={styles.laneColumns}>
                {board.lanes.map((lane, number) => {
                    /**
                     * Make this lane the one the reader is in.
                     *
                     * Not from a button at the ends of the headers: it pages every lane, and the
                     * lane it happens to sit in is not the one being read.
                     *
                     * @param {object} event - The pointer, wheel or focus event.
                     * @returns {void}
                     */
                    const use = (event) => {
                        if (event.target.closest?.('[data-lane-page]')) return;
                        activeRef.current = number;
                    };
                    return (
                        <section
                            key={lane.key}
                            className={styles.lane}
                            aria-label={lane.label}
                            data-lane={number}
                            onPointerDown={use}
                            onWheel={use}
                            onFocusCapture={use}
                        >
                            {head(lane, number)}
                            <div className={styles.laneBody}>
                                <ConversationList
                                    ref={refFor(lane.key)}
                                    messages={lane.messages}
                                    offset={lane.start}
                                    dayGroups={dayGroups?.[number] ?? null}
                                    renderItem={renderRow}
                                    renderAll={renderAll}
                                    live={live}
                                    places={places}
                                    label={`${lane.label}, ${counted(lane.count, 'message', 'messages')}`}
                                    busy={busy}
                                    tabStop={tabStop}
                                    onKeyDown={onKeyDown}
                                    onRange={onRange}
                                    context={{ lane: lane.key }}
                                />
                                {renderRuler?.(number) ?? null}
                            </div>
                        </section>
                    );
                })}
            </div>
        </div>
    );
}

export default LaneBoard;
