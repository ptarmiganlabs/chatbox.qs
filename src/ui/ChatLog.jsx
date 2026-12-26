/**
 * The conversation view: the bar, banners and details around the messages, and everything that finds
 * its way through them — search, stepping, the ruler, keyboard focus.
 *
 * The scrolling list itself, and keeping the reader's place in it, is src/ui/ConversationList.jsx; this
 * view reaches it through the list's handle, by message index.
 *
 * `role="list"` rather than `role="log"`: a Qlik chart re-renders wholesale on
 * every selection change, and a polite live region would announce the entire
 * conversation each time.
 */
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import styles from './chat.module.css';
import { buildDayGroups, startsCluster } from '../chat/grouping';
import DetailReveal, { resolveRevealMode } from './DetailReveal';
import { resolveDensity } from './density';
import {
    canReceiveTabStop,
    isFindKey,
    keyAction,
    keywordStepDirection,
    laneFocusIndex,
    nextFocusIndex,
    pressesControl,
    stepDirection,
} from './keyboard';
import { readPlaceSnapshot, readSnapshot, shouldRenderAll } from './snapshot';
import MessageRow from './render-message';
import ExportDialog from './ExportDialog';
import ConversationBar from './ConversationBar';
import Notice from './Notice';
import HighlightRuler from './HighlightRuler';
import { isInView, scrollToElement } from './scroll';
import {
    NO_PLACES,
    STOP_KINDS,
    counterText as stopCounterText,
    stepStop,
} from '../highlight/navigator';
import { rulerTicks } from '../highlight/ruler';
import { createConversationFinder, partOf } from '../highlight/conversation-finder';
import { drawnCount } from '../highlight/conversation-highlights';
import { legendEntries } from '../highlight/legend';
import { swatchStyle } from '../highlight/category-styles';
import { AUTO_FONT_SIZE, FONT_SIZES, readFontSize } from '../highlight/settings';
import { HIGHLIGHT_KINDS } from '../qix/highlight-source';
import { counted, formatCount } from '../util/format';
import { readKindChipSettings } from '../chat/kind-chips';
import { Empty } from './states';
import ConversationList from './ConversationList';
import LaneBoard, { laneCaption } from './LaneBoard';
import { lanePlace } from '../chat/lanes';
import { readOrder } from '../chat/order';
import { NO_FOCUS, bubbleKey, resolveFocusIndex } from './reader-place';

export { bubbleKey, messageAtTop, returnIndex } from './reader-place';

/** How long typing must pause before the query is searched, in milliseconds. */
const QUERY_DELAY_MS = 150;

/**
 * Report whether a bubble can be clicked, for the configured selection target.
 *
 * The fallback for when the host passes no `isMessageSelectable` predicate. The
 * gate must test the element number of the cell that will ACTUALLY be selected:
 * checking the author's element number while selecting the message offers a
 * click that the engine then rejects. An action this cannot evaluate is not
 * offered at all, rather than guessed at.
 *
 * @param {object} message - A normalized Message.
 * @param {string} [mode] - The configured onBubbleClick mode.
 * @returns {boolean} True when the click will produce a valid selection.
 */
export function isSelectable(message, mode) {
    if (mode === 'selectMessage') return message.elem >= 0;
    if (mode === undefined || mode === 'selectAuthor') return (message.author?.elem ?? -1) >= 0;
    return false;
}

/**
 * A thin line across the top of the conversation while newer rows load.
 *
 * Determinate when the paging progress is known, a moving sliver otherwise. It overlays the top edge
 * rather than taking a row of its own, so the list does not shift down and back as it comes and goes.
 *
 * @param {object} props - Component props.
 * @param {{loaded: ?number, total: ?number}} props.reloading - The paging progress, when known.
 * @returns {object} The rendered line.
 */
function ReloadingLine({ reloading }) {
    const { loaded, total } = reloading;
    const known = Number.isFinite(loaded) && Number.isFinite(total) && total > 0;
    const fraction = known ? Math.min(1, Math.max(0, loaded / total)) : null;
    return (
        <div
            className={styles.reloading}
            role="progressbar"
            aria-label="Loading messages"
            aria-valuemin={known ? 0 : undefined}
            aria-valuemax={known ? total : undefined}
            aria-valuenow={known ? loaded : undefined}
        >
            <div
                className={known ? styles.reloadingBar : styles.reloadingSliver}
                style={known ? { '--cqs-progress': String(fraction) } : undefined}
            />
        </div>
    );
}

/**
 * Render the conversation.
 *
 * @param {object} props - Component props.
 * @param {object} [props.ref] - Receives the handle: `readingPlace()`, for an export that starts where the
 *   reader is, Sense's own among them.
 * @param {object} props.conversation - A normalized Conversation.
 * @param {object} [props.settings] - The `chatbox` property bag.
 * @param {boolean} [props.canSelect] - Whether selections are permitted.
 * @param {Function} [props.onSelect] - Called with a message on click.
 * @param {Function} [props.isMessageSelectable] - Whether a click on a message would select
 *   anything; derived from the same builder the click runs.
 * @param {object} [props.rect] - The object's rect, for choosing a detail presentation.
 * @param {object} [props.keyboard] - The object returned by useKeyboard().
 * @param {object} [props.layout] - The object layout, for snapshot state.
 * @param {Function} [props.onViewState] - Reports { firstVisibleIndex, openId } as it changes.
 * @param {?{loaded: ?number, total: ?number}} [props.reloading] - Set while newer rows load and
 *   this is the conversation that was on screen; see src/ui/reload-view.js.
 * @param {?object} [props.highlights] - The highlights to draw, from src/highlight/highlight-view.js,
 *   with `onSelectValues(values, toggle)` and `onSelectCategory(name, toggle)`; null while off.
 * @param {?{id: number, text: string, level: string}} [props.notice] - A notice to show in the corner.
 * @param {?object} [props.search] - The search box: `finder`, `initialQuery` and `onQueryChange(query)`;
 *   null to leave it out.
 * @param {?object} [props.board] - Conversations side by side, from src/chat/lanes.js; the conversation's
 *   messages are then the board's, in its order. Null for one conversation.
 * @param {?object} [props.whole] - The whole-conversations toggle: `on` (what the reader chose),
 *     `widened` (whether a widened cube is really in use), `disabled`, `reason` and `onToggle()`;
 *     null in an export, where there is no engine to widen with.
 * @param {?object} [props.orderControl] - The message order button: `order` ('oldest' or 'newest', as
 *     shown) and `onToggle()`; null while it is switched off, and in an export.
 * @param {?Function} [props.onCopyMessage] - Copies one message; null while the copy button is off.
 * @param {?object} [props.lanePicking] - How a lane header selects its conversation: `hint`,
 *     `picked` and `onPick(lane)`; null while headers do not select.
 * @param {?object} [props.laneSteps] - Stepping the window of conversations: `first`, `shown`,
 *     `total` and `onStep(direction)`; null where every conversation is already shown.
 * @param {?string} [props.laneNotice] - Why conversations cannot be shown side by side, as a banner.
 * @param {?object} [props.exportDialog] - The export dialog's props, while it is open; see
 *     src/ui/ExportDialog.jsx.
 * @returns {object} The rendered conversation.
 */
export function ChatLog({
    ref,
    conversation,
    settings = {},
    canSelect = false,
    onSelect,
    isMessageSelectable,
    rect,
    keyboard,
    layout,
    onViewState,
    reloading = null,
    highlights = null,
    notice = null,
    search = null,
    board = null,
    laneNotice = null,
    lanePicking = null,
    laneSteps = null,
    onCopyMessage = null,
    whole = null,
    orderControl = null,
    exportDialog = null,
}) {
    // State captured when a snapshot was taken. Null for a normal render.
    const snapshot = readSnapshot(layout);
    // Where the reader was in each list, for an export to start there. A live conversation opens at its
    // top, in either order: Oldest first where it starts, not on the newest message as a chat app would.
    const places = readPlaceSnapshot(layout);
    const renderAll = shouldRenderAll(layout, settings);
    const { messages, diagnostics } = conversation;

    // Which message's detail is open, by id. Held here rather than per-row so
    // opening one closes any other, and so the pane and overlay presentations
    // have somewhere to read from.
    const [openId, setOpenId] = useState(snapshot?.openId ?? null);

    // Side by side, a pane would squeeze every lane: an automatic choice overlays the details instead.
    const resolvedReveal = resolveRevealMode(rect, settings.revealMode);
    const revealMode =
        board && resolvedReveal === 'pane' && (settings.revealMode ?? 'auto') === 'auto'
            ? 'overlay'
            : resolvedReveal;
    // A lane is as narrow as a small tile, so spacing follows the lane's width.
    const density = resolveDensity(
        board && rect ? { width: rect.width / board.lanes.length, height: rect.height } : rect,
        settings.density
    );

    // A snapshot says Today and Yesterday by the reader's clock when it was taken; otherwise by now.
    const today = snapshot?.today ?? undefined;
    // Null when nothing can be dated — also the signal to fall back to the
    // ungrouped list rather than show a heading that means nothing.
    const dayGroups =
        settings.dateSeparators === false || board
            ? null
            : buildDayGroups(conversation.messages, today);
    const detailsOnClick = settings.onBubbleClick === 'showDetails';

    /**
     * Open, close or toggle the detail for a message.
     *
     * @param {object} message - The message that was activated.
     * @returns {void}
     */
    const toggleDetail = useCallback((message) => {
        setOpenId((current) => (current === bubbleKey(message) ? null : bubbleKey(message)));
    }, []);

    /**
     * Dismiss the open detail.
     *
     * @returns {void}
     */
    const closeDetail = useCallback(() => setOpenId(null), []);

    // The scrolling list, whose handle scrolls to messages and says where the reader is.
    const bodyRef = useRef(null);

    // What is shown now, for the handle, which is made once.
    const latest = useRef(null);
    latest.current = { messages, board, order: settings.order };

    useImperativeHandle(
        ref,
        () => ({
            /**
             * Find where the reader is in every conversation shown.
             *
             * @returns {{messages: Array<object>, order: string, starts: Array<number>, ends: Array<boolean>}}
             *     The messages shown, their order, the index among them of the first one on screen, and whether
             *     the reader has scrolled to the end: one of each per lane, or a single one without lanes.
             */
            readingPlace() {
                const { messages: shown, board: lanes, order } = latest.current;
                const body = bodyRef.current;
                const lists = lanes ? lanes.lanes.map((_, lane) => lane) : [0];
                return {
                    messages: shown,
                    order,
                    starts: lists.map((lane) => body?.readingIndex(lane) ?? 0),
                    ends: lists.map((lane) => body?.atEnd(lane) ?? false),
                };
            },
        }),
        []
    );

    /**
     * Report where the reader is when the list's first drawn message changes.
     *
     * @param {number} firstVisibleIndex - The index of the first message the list draws.
     * @returns {void}
     */
    const handleRange = (firstVisibleIndex) => {
        onViewState?.({ firstVisibleIndex, openId });
    };

    useEffect(() => {
        onViewState?.({ firstVisibleIndex: bodyRef.current?.firstVisibleIndex() ?? 0, openId });
    }, [onViewState, openId]);

    // Roving tabindex: exactly one message is tabbable at a time, so the whole
    // conversation costs the sheet a single tab stop instead of one per message.
    // Focus is held by the message, not only its index: a selection or lanes that
    // change move a message to another index (see resolveFocusIndex).
    const [focus, setFocus] = useState(NO_FOCUS);
    // A flip starts the list again at its top, at the first message in the new order. Kept where it
    // was, the reader would stay at the message they were reading, now at the far end: a reader at the
    // top of Oldest first who asks for Newest first would be shown the oldest messages, at the bottom.
    const orderKey = readOrder(settings.order);
    // So the tab stop starts again there too. Left on the message that had it, it would sit at the far
    // end, where the new list has not drawn it and nothing could be tabbed to; or, where it is drawn,
    // take focus from the button that was just pressed.
    const [focusOrder, setFocusOrder] = useState(orderKey);
    const flipped = focusOrder !== orderKey;
    if (flipped) {
        setFocusOrder(orderKey);
        setFocus(NO_FOCUS);
    }
    const focusIndex = flipped ? -1 : resolveFocusIndex(focus, messages);
    const tabbable = canReceiveTabStop(keyboard);
    // Set when a step has already scrolled to the message focus moves to.
    const revealedRef = useRef(false);
    // Focus follows a message the new messages moved without scrolling to it: the
    // list keeps the reader's place (GOTCHAS 28), and the message is focused again
    // only where it is drawn.
    if (focusIndex >= 0 && focusIndex !== focus.index) revealedRef.current = true;

    /**
     * Put focus on a message, or on none.
     *
     * @param {number} index - The message's index, or -1 for none.
     * @returns {void}
     */
    const focusAt = (index) => {
        setFocus(
            index >= 0 && index < messages.length
                ? { key: bubbleKey(messages[index]), index }
                : NO_FOCUS
        );
    };

    // Move real DOM focus after the index changes. In a virtualized list the
    // target may not be mounted yet, so scroll it into view first and focus on
    // the next frame once it exists. Focus never scrolls on its own: that would
    // undo a step's scroll to its mark, and can scroll the Sense sheet.
    useEffect(() => {
        if (focusIndex < 0 || !tabbable) return undefined;
        const revealed = revealedRef.current;
        revealedRef.current = false;
        if (!revealed) bodyRef.current?.reveal(focusIndex);
        const frame = requestAnimationFrame(() => {
            const { list } = bodyRef.current?.container(focusIndex) ?? {};
            const node = list?.querySelector(`[data-message-index="${focusIndex}"]`);
            node?.focus?.({ preventScroll: true });
        });
        return () => cancelAnimationFrame(frame);
    }, [focusIndex, tabbable]);

    // Remember where a moved message is now, or that it is gone, so the next render finds it at once.
    useEffect(() => {
        if (focus.index === focusIndex) return;
        setFocus(focusIndex < 0 ? NO_FOCUS : { key: focus.key, index: focusIndex });
    }, [focus, focusIndex]);

    // One place per group — the find box and the keywords — and the group the reader stepped
    // to last, which is the one drawn as current. A place counts only while the stops it was
    // found among are still the ones shown, compared by identity: both finders hand back the very
    // same array while nothing has changed, so a search, or a selection that changes the values,
    // drops that group's place and leaves the other's alone with no bookkeeping (textview.qs).
    const [current, setCurrent] = useState(NO_PLACES);
    const [stepped, setStepped] = useState(null);

    // Every warning is rendered, not just the first. Truncation and merged
    // bubbles can both be live at once, and showing only one silently hides
    // the fact that messages were dropped.
    const warnings = (diagnostics ?? []).filter((d) => d.severity === 'warning');
    if (laneNotice) warnings.push({ code: 'lanes', message: laneNotice });
    // A highlight problem stays in sight whatever the switches say: without it, "no highlights" looks
    // like "nothing to highlight".
    const highlightBanner = highlights?.placement?.banner ?? null;
    if (highlightBanner) {
        warnings.push({
            code: 'highlights',
            message: highlightBanner.text,
            level: highlightBanner.level,
        });
    }

    const highlightValues = highlights?.answer?.kind === HIGHLIGHT_KINDS.VALUES;
    const legend =
        highlights && highlights.settings.category.showLegend
            ? legendEntries(
                  highlights.styles,
                  highlights.result,
                  highlights.answer.categories?.list ?? []
              )
            : [];
    const showLabels = Boolean(
        highlights?.styles?.enabled && highlights.settings.category.showLabels
    );
    // Nothing is selected while the rows shown are the ones before a selection.
    const clickMode = reloading ? null : (highlights?.clickMode ?? null);
    const live = snapshot === null;
    const gapSec = Number(settings.groupGapSec) >= 0 ? Number(settings.groupGapSec) : 120;
    const showAvatars = settings.showAvatars !== false;
    const chipSettings = readKindChipSettings(settings.kindChips);
    const kindChips = chipSettings.show ? chipSettings : null;

    // The search box: what is typed, and the query searched once typing pauses. The query outlives
    // the conversation: a selection searches the new messages for it.
    const searchable = live && search !== null;
    const [query, setQuery] = useState(search?.initialQuery ?? '');
    const [appliedQuery, setAppliedQuery] = useState(search?.initialQuery ?? '');
    const searchInputRef = useRef(null);
    const ownFinderRef = useRef(null);
    if (!search?.finder && !ownFinderRef.current) ownFinderRef.current = createConversationFinder();
    const finder = search?.finder ?? ownFinderRef.current;
    const onQueryChangeRef = useRef(null);
    onQueryChangeRef.current = search?.onQueryChange ?? null;
    useEffect(() => {
        if (query === appliedQuery) return undefined;
        const timer = setTimeout(() => setAppliedQuery(query), QUERY_DELAY_MS);
        return () => clearTimeout(timer);
    }, [query, appliedQuery]);
    useEffect(() => {
        onQueryChangeRef.current?.(appliedQuery);
    }, [appliedQuery]);
    // Side by side, a message's header line follows the previous message in its own lane.
    const previous = board?.prevInLane ?? null;
    const finds = searchable
        ? finder.find({ messages, query: appliedQuery, gapSec, previous })
        : null;

    // Where each group's stops come from. A lookup rather than a test with a fallback: a kind
    // this does not know is a mistake here, and quietly stepping the other group would be a poor
    // way to find out.
    const keywordStops = highlightValues ? highlights.result : null;
    const stopsOf = { [STOP_KINDS.FIND]: finds, [STOP_KINDS.KEYWORD]: keywordStops };

    /**
     * Find a group's place, if it still belongs to that group's stops.
     *
     * @param {string} kind - A value of {@link STOP_KINDS}.
     * @returns {?{messageIndex: number, ordinal: number}} The place, or null.
     */
    const placeOf = (kind) => {
        const held = current[kind];
        const stopsNow = stopsOf[kind];
        if (!held || !stopsNow || held.stops !== stopsNow) return null;
        const messageIndex = stopsNow.indexByKey.get(held.key) ?? -1;
        return messageIndex >= 0 ? { messageIndex, ordinal: held.ordinal } : null;
    };

    // The ruler follows what is typed, as it always has, whichever group was stepped last.
    const stops = finds ?? keywordStops;
    const stopKind = finds ? STOP_KINDS.FIND : STOP_KINDS.KEYWORD;
    const stopTotal = stops?.total ?? 0;
    // Exactly one stop is ever drawn as current: the one in the group stepped to last.
    const currentKind = stepped !== null && placeOf(stepped) ? stepped : null;
    const currentStop = currentKind === null ? null : placeOf(currentKind);

    /**
     * Describe the current stop within one message, for drawing it.
     *
     * @param {number} index - The message's index.
     * @returns {?{kind: string, ordinal: number, part: string}} The current mark in the message: its
     *     kind, its ordinal within its part, and the part — author, recipients or body — or null.
     */
    const currentMarkIn = (index) => {
        if (currentStop?.messageIndex !== index) return null;
        if (currentKind === STOP_KINDS.KEYWORD) {
            return { kind: STOP_KINDS.KEYWORD, ordinal: currentStop.ordinal, part: 'body' };
        }
        const within = partOf(finds.byMessage[index], currentStop.ordinal);
        return within
            ? { kind: STOP_KINDS.FIND, ordinal: within.ordinal, part: within.part }
            : null;
    };

    /**
     * Write what one group's counter says.
     *
     * @param {string} kind - A value of {@link STOP_KINDS}.
     * @param {boolean} asked - Whether the group has been given a question to answer.
     * @returns {string} The counter's text.
     */
    const counterFor = (kind, asked) => {
        const stopsNow = stopsOf[kind];
        // Each group counts its own place, whichever one was stepped last: only the outline is
        // exclusive. A reader who steps the keywords has not lost their place among the matches.
        const place = placeOf(kind);
        return stopCounterText({
            kind,
            index: place ? stopsNow.firstStop[place.messageIndex] + place.ordinal : -1,
            count: stopsNow?.total ?? 0,
            truncated:
                kind === STOP_KINDS.FIND
                    ? Boolean(stopsNow?.truncated)
                    : Boolean(stopsNow?.searchTruncated),
            asked,
        });
    };

    // The reader's text size, if they picked one. The setting wins the moment it changes: a
    // developer who sets a size means it, and a reader's old pick must not quietly outlive it.
    const sizeSetting = readFontSize(settings.fontSize);
    const [sizePicked, setSizePicked] = useState(null);
    const [sizeFrom, setSizeFrom] = useState(sizeSetting);
    if (sizeFrom !== sizeSetting) {
        setSizeFrom(sizeSetting);
        setSizePicked(null);
    }
    // An export draws from the setting, not from a reader's pick: a snapshot records where the
    // reader was and what they had open, not how large they liked the text.
    const fontSize = sizePicked ?? sizeSetting;

    const sizeShown = live && settings.showTextSize !== false;
    // While the conversation is widened, the bar says what is on screen rather than leaving the
    // reader to wonder why messages they did not select are there.
    // Counted once per set of messages, not once per render. The object renders again for every
    // resize step, notice and keystroke, and Maximum messages allows fifty thousand of them; the
    // board hands over its own subset, so this cannot be counted up in normalize.
    const contextCount = useMemo(
        () => (whole?.widened ? messages.filter((message) => message.context).length : 0),
        [messages, whole?.widened]
    );
    const wholeInfo =
        whole?.widened && messages.length > 0
            ? {
                  text: `${counted(messages.length, 'message', 'messages')}${
                      board
                          ? ` in ${counted(board.lanes.length, 'conversation', 'conversations')}`
                          : ''
                  } · ${formatCount(messages.length - contextCount)} matching the selection`,
                  level: 'info',
              }
            : null;
    // Never in an export, which is drawn in the order the reader had.
    const orderShown = live ? orderControl : null;
    // Never in an export, which draws the object again without a clipboard to copy to.
    const copyShown = live && Boolean(onCopyMessage) && settings.showMessageCopy !== false;

    const showRuler = settings.showRuler !== false;
    // One ruler for the conversation; with free scrolling one per lane, over the lane's messages; with
    // linked scrolling one beside the rows, where messages that share a row share a place.
    const laneRulers = board?.scroll === 'free';
    const ticks = useMemo(() => {
        if (!showRuler || !stops || stopTotal === 0)
            return laneRulers ? board.lanes.map(() => []) : [];
        const tickStyles = stopKind === 'highlight' ? (highlights?.styles ?? null) : null;
        if (laneRulers) {
            return board.lanes.map((lane) =>
                rulerTicks({
                    stops,
                    count: lane.count,
                    first: lane.start,
                    kind: stopKind,
                    styles: tickStyles,
                })
            );
        }
        return rulerTicks({
            stops,
            count: messages.length,
            kind: stopKind,
            styles: tickStyles,
            ...(board?.rows
                ? {
                      slots: board.rows.count,
                      /**
                       * Find the row a message is in.
                       *
                       * @param {number} index - The message's board index.
                       * @returns {number} Its row.
                       */
                      slotOf: (index) => board.rows.of[index],
                  }
                : {}),
        });
    }, [
        showRuler,
        stops,
        stopTotal,
        messages.length,
        stopKind,
        highlights?.styles,
        board,
        laneRulers,
    ]);

    /**
     * Find the message the reader is at: the first one whose bottom is below the top of the view.
     *
     * @returns {number} Its index.
     */
    const readingIndex = () => bodyRef.current?.readingIndex() ?? 0;

    /**
     * Scroll the current mark into view once its message is drawn, unless it already is.
     *
     * @param {number} messageIndex - The message the mark is in.
     * @returns {void}
     */
    const revealMark = (messageIndex) => {
        const { list, scroller } = bodyRef.current?.container(messageIndex) ?? {};
        if (!list || !scroller) return;
        const row = `[data-row="${messageIndex}"]`;
        const target = list.querySelector(`${row} mark[data-current]`) ?? list.querySelector(row);
        if (target && !isInView(scroller, target)) scrollToElement(scroller, target);
    };

    /**
     * Make a stop current and bring it into view.
     *
     * @param {{messageIndex: number, ordinal: number}} next - The stop.
     * @param {object} stopsNow - The stops it is one of.
     * @param {string} kindNow - Their kind, 'highlight' or 'find'.
     * @param {boolean} moveFocus - Whether focus moves to the stop's message.
     * @returns {void}
     */
    const goTo = (next, stopsNow, kindNow, moveFocus) => {
        const { messageIndex } = next;
        setCurrent((places) => ({
            ...places,
            [kindNow]: {
                key: bubbleKey(messages[messageIndex]),
                ordinal: next.ordinal,
                stops: stopsNow,
            },
        }));
        setStepped(kindNow);
        /**
         * Reveal the mark on the frame after its message is drawn.
         *
         * @returns {void}
         */
        const afterScroll = () => requestAnimationFrame(() => revealMark(messageIndex));
        bodyRef.current?.reveal(messageIndex, { behavior: 'auto', done: afterScroll });
        if (moveFocus && tabbable) {
            revealedRef.current = true;
            focusAt(messageIndex);
        }
    };

    /**
     * Step to the next or the previous stop.
     *
     * @param {number} direction - 1 for the next stop, -1 for the previous one.
     * @param {boolean} fromList - Whether the step came from a key pressed in the list, which moves
     *     focus to the stop's message.
     * @param {string} kindNow - Which group to step: a value of {@link STOP_KINDS}.
     * @param {?object} [stopsNow] - The stops to step through; that group's when not given.
     * @returns {boolean} True when there was a stop to step to.
     */
    const step = (direction, fromList, kindNow, stopsNow = stopsOf[kindNow]) => {
        if (!stopsNow || stopsNow.total === 0) return false;
        const from = focusIndex >= 0 ? focusIndex : readingIndex();
        const next = stepStop({
            stops: stopsNow,
            current: stopsNow === stopsOf[kindNow] ? placeOf(kindNow) : null,
            direction,
            from,
        });
        if (next === null) return false;
        goTo(next, stopsNow, kindNow, fromList);
        return true;
    };

    // Once a query settles, the first match from where the reader is becomes current, and comes into
    // view if it is not. Focus stays in the search box.
    const settledRef = useRef(appliedQuery);
    useEffect(() => {
        if (settledRef.current === appliedQuery) return;
        settledRef.current = appliedQuery;
        if (!finds || finds.total === 0) return;
        const from = focusIndex >= 0 ? focusIndex : readingIndex();
        const next = stepStop({ stops: finds, current: null, direction: 1, from });
        if (next !== null) goTo(next, finds, STOP_KINDS.FIND, false);
    }, [appliedQuery, finds]);

    /**
     * Find the marks for a message's detail quote.
     *
     * A markdown message's quote shows its source, whose offsets differ from the text the body renders,
     * so the values and the query are found in the source for the quote.
     *
     * @param {object} message - The message.
     * @param {number} index - Its index.
     * @returns {?object} The quote's `highlights`, `finds`, `describe` and `current`, and what a click on
     *     a highlight does; null with neither highlights nor a search.
     */
    const quoteFor = (message, index) => {
        if (!highlightValues && !finds) return null;
        const markdown = message.bodyFormat === 'markdown';
        let spans = [];
        if (highlightValues) {
            spans = markdown
                ? highlights.matchPlain(message.body)
                : (highlights.result.byMessage[index]?.spans ?? []);
        }
        let found = [];
        if (finds) {
            found = markdown
                ? finder.findPlain(message.body, appliedQuery)
                : finds.byMessage[index].body;
        }
        const here = markdown ? null : currentMarkIn(index);
        return {
            highlights: spans,
            finds: found,
            describe: highlights?.describe,
            current: here?.part === 'body' ? here : null,
            clickMode,
            onPick: highlights?.onSelectValues,
        };
    };

    /**
     * Select the value of a highlight a message's click landed on.
     *
     * @param {number} index - The message's index.
     * @param {number} ordinal - The highlight's ordinal in the message.
     * @param {boolean} toggle - Whether Ctrl or Cmd was held.
     * @returns {void}
     */
    const handleHighlightClick = (index, ordinal, toggle) => {
        const span = highlights?.result?.byMessage?.[index]?.spans?.[ordinal];
        if (span) highlights.onSelectValues?.(span.values, toggle);
    };

    // Chips select their category while a click on a highlight selects; "No category" never does.
    const categoryList = highlights?.answer?.categories?.list ?? [];
    const picking =
        clickMode && legend.length && highlights.onSelectCategory
            ? {
                  locked: highlights.answer.locked?.category === true,
                  field: highlights.answer.categories.field,
                  selectedCount: categoryList.filter((category) => category.selected).length,
                  tabbable: canReceiveTabStop(keyboard),
                  /**
                   * Select a chip's category.
                   *
                   * @param {{name: string}} entry - The chip's entry.
                   * @param {boolean} toggle - Whether Ctrl or Cmd was held.
                   * @returns {void}
                   */
                  onPick: (entry, toggle) => highlights.onSelectCategory(entry.name, toggle),
              }
            : null;

    const openIndex = openId ? messages.findIndex((m) => bubbleKey(m) === openId) : -1;
    // A selection can remove the open message from the cube entirely, which
    // would otherwise leave a pane rendering a stale bubble.
    const openMessage = openIndex >= 0 ? messages[openIndex] : null;

    if (!messages.length) {
        return (
            <div className={styles.root}>
                <Empty />
            </div>
        );
    }

    /**
     * Handle keyboard navigation for the whole list.
     *
     * Bound on the container rather than per row, so it keeps working while
     * focus is on a row that virtualization is about to unmount.
     *
     * @param {object} event - The React keyboard event.
     * @returns {void}
     */
    const handleKeyDown = (event) => {
        if (!tabbable) return;
        // Alt and an arrow walks the keywords, which the root handles. It is not a plain arrow, and
        // moving focus on it as well would step and scroll away from the keyword in one press.
        if (keywordStepDirection(event) !== null) return;

        const moved = board
            ? laneFocusIndex(event.key, focusIndex, board, {
                  /**
                   * Find where the reader is in a lane.
                   *
                   * @param {number} lane - The lane.
                   * @returns {number} The board index of the message at the top of it.
                   */
                  anchor: (lane) => bodyRef.current?.readingIndex(lane) ?? -1,
              })
            : nextFocusIndex(event.key, focusIndex, messages.length);
        if (moved !== null) {
            event.preventDefault();
            // Moving on leaves the stop the reader stepped to.
            setCurrent(NO_PLACES);
            setStepped(null);
            focusAt(moved);
            return;
        }

        const action = keyAction(event.key);
        if (action === 'activate' && focusIndex >= 0) {
            // The copy button, Details and a link in the text answer these keys themselves.
            if (pressesControl(event)) return;
            event.preventDefault();
            // Enter on a message holding the highlight stepped to selects its value; otherwise, and
            // with Space, it opens the details as it always has.
            if (
                event.key === 'Enter' &&
                currentKind === STOP_KINDS.KEYWORD &&
                clickMode === 'select' &&
                currentStop?.messageIndex === focusIndex
            ) {
                const span = keywordStops.byMessage[focusIndex].spans[currentStop.ordinal];
                highlights.onSelectValues?.(span.values, Boolean(event.ctrlKey || event.metaKey));
                return;
            }
            toggleDetail(messages[focusIndex]);
            return;
        }
        if (action === 'dismiss') {
            event.preventDefault();
            // Escape closes the detail if one is open, then lets go of the stop stepped to; the
            // next Escape hands focus back to Sense so the reader can carry on tabbing the sheet
            // rather than being trapped in the conversation.
            if (openId) {
                closeDetail();
            } else if (currentStop) {
                setCurrent(NO_PLACES);
                setStepped(null);
            } else {
                setFocus(NO_FOCUS);
                keyboard?.blur?.(true);
            }
        }
    };

    /**
     * Handle the keys the whole object answers: Ctrl/Cmd+F goes to the search box, and F3 or
     * Ctrl/Cmd+G steps from anywhere in it.
     *
     * With no search box, or nothing to step to, the keys keep their meaning in the browser.
     *
     * @param {object} event - The React keyboard event.
     * @returns {void}
     */
    const handleRootKeyDown = (event) => {
        if (searchable && isFindKey(event)) {
            event.preventDefault();
            searchInputRef.current?.focus();
            searchInputRef.current?.select?.();
            return;
        }
        const fromList = Boolean(bodyRef.current?.contains(event.target));
        const keyword = keywordStepDirection(event);
        if (keyword !== null) {
            if (step(keyword, fromList, STOP_KINDS.KEYWORD)) event.preventDefault();
            return;
        }
        const direction = stepDirection(event);
        if (direction === null) return;
        if (step(direction, fromList, STOP_KINDS.FIND)) event.preventDefault();
    };

    /**
     * Handle Enter, Shift+Enter and Escape in the search box, on what is typed now.
     *
     * @param {object} event - The React keyboard event.
     * @returns {void}
     */
    const handleSearchKeyDown = (event) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            let stopsNow = finds;
            // Enter acts on what is typed, not on what the pause would search.
            if (query !== appliedQuery) {
                settledRef.current = query;
                setAppliedQuery(query);
                stopsNow =
                    query.trim() === '' ? null : finder.find({ messages, query, gapSec, previous });
            }
            step(event.shiftKey ? -1 : 1, false, STOP_KINDS.FIND, stopsNow);
            return;
        }
        if (event.key === 'Escape' || event.key === 'Esc') {
            event.preventDefault();
            event.stopPropagation();
            // The first Escape clears the query; the next hands focus back to Sense.
            if (query !== '' || appliedQuery !== '') {
                settledRef.current = '';
                setQuery('');
                setAppliedQuery('');
                // The keyword group keeps its own place: clearing the box is not a step.
                setCurrent((places) => ({ ...places, [STOP_KINDS.FIND]: null }));
                if (stepped === STOP_KINDS.FIND) setStepped(null);
            } else {
                keyboard?.blur?.(true);
            }
        }
    };

    /**
     * Go to a message the ruler was clicked at.
     *
     * @param {number} index - The message's index.
     * @returns {void}
     */
    const jumpTo = (index) => {
        setCurrent(NO_PLACES);
        setStepped(null);
        bodyRef.current?.jumpTo(index);
    };

    /**
     * Render one virtualized row.
     *
     * @param {number} index - Index of the message to render.
     * @returns {object} The rendered row.
     */
    const renderRow = (index) => {
        const message = messages[index];
        const before = previous ? previous[index] : index - 1;
        const showAuthor = startsCluster(message, before >= 0 ? messages[before] : null, gapSec);
        const isOpen = bubbleKey(message) === openId;
        return (
            <>
                <MessageRow
                    message={message}
                    index={index}
                    focused={index === focusIndex}
                    tabbable={tabbable && (focusIndex === -1 ? index === 0 : index === focusIndex)}
                    showAuthor={showAuthor}
                    showAvatar={showAvatars}
                    selectable={
                        detailsOnClick ||
                        (canSelect &&
                            (isMessageSelectable
                                ? isMessageSelectable(message)
                                : isSelectable(message, settings.onBubbleClick)))
                    }
                    expanded={isOpen}
                    onSelect={detailsOnClick ? toggleDetail : onSelect}
                    onShowDetails={detailsOnClick ? undefined : toggleDetail}
                    highlights={highlightValues ? highlights.result.byMessage[index] : null}
                    drawn={
                        highlightValues
                            ? drawnCount(highlights.result, index, renderAll)
                            : undefined
                    }
                    describe={highlights?.describe}
                    highlightClick={clickMode}
                    onHighlightClick={handleHighlightClick}
                    current={currentMarkIn(index)}
                    finds={finds ? finds.byMessage[index] : null}
                    kindChips={kindChips}
                    onCopy={copyShown ? onCopyMessage : null}
                />
                {isOpen && revealMode === 'inline' ? (
                    <DetailReveal
                        message={message}
                        {...lanePlace(board, messages, index)}
                        mode="inline"
                        onClose={closeDetail}
                        quote={quoteFor(message, index)}
                    />
                ) : null}
            </>
        );
    };

    /**
     * Render the overview ruler of conversations side by side.
     *
     * @param {?number} number - A lane, with free scrolling; null for the ruler beside linked rows.
     * @returns {?object} The ruler, or null when it has nothing to show.
     */
    const renderLaneRuler = (number) => {
        const lane = number === null ? null : board.lanes[number];
        const shown = lane ? (ticks[number] ?? []) : ticks;
        if (shown.length === 0) return null;
        const { rows } = board;
        return (
            <HighlightRuler
                ticks={shown}
                count={lane ? lane.count : messages.length}
                kind={stopKind}
                interactive={live}
                onJump={jumpTo}
                indexAt={(fraction) =>
                    lane
                        ? lane.start + Math.min(lane.count - 1, Math.floor(fraction * lane.count))
                        : rows.start[Math.min(rows.count - 1, Math.floor(fraction * rows.count))]
                }
            />
        );
    };

    const detail =
        openMessage && revealMode !== 'inline' ? (
            <DetailReveal
                message={openMessage}
                {...lanePlace(board, messages, openIndex)}
                mode={revealMode}
                onClose={closeDetail}
                quote={quoteFor(openMessage, openIndex)}
            />
        ) : null;

    // The bar is there when it has something to put in it; it takes no room otherwise.
    const barShown = Boolean(
        highlights || searchable || sizeShown || laneSteps || whole || orderShown
    );

    const rootClass = [
        styles.root,
        styles[`density${density[0].toUpperCase()}${density.slice(1)}`],
        revealMode === 'pane' && detail ? styles.rootPaned : '',
    ]
        .filter(Boolean)
        .join(' ');

    return (
        <div
            className={rootClass}
            style={fontSize === AUTO_FONT_SIZE ? undefined : { '--cqs-read-size': `${fontSize}px` }}
            data-density={density}
            data-labels={showLabels ? 'true' : undefined}
            data-marks={clickMode ?? undefined}
            onKeyDown={handleRootKeyDown}
        >
            {reloading ? <ReloadingLine reloading={reloading} /> : null}
            <Notice notice={notice} />
            {exportDialog ? <ExportDialog key={exportDialog.id} {...exportDialog} /> : null}
            {warnings.map((w) => (
                <div
                    key={w.code}
                    className={`${styles.banner} ${styles.bannerWarning}`}
                    data-level={w.level}
                >
                    {w.message}
                </div>
            ))}
            {barShown ? (
                <ConversationBar
                    info={highlights?.placement?.bar ?? null}
                    widened={wholeInfo}
                    entries={legend}
                    picking={picking}
                    find={
                        searchable
                            ? {
                                  query,
                                  inputRef: searchInputRef,
                                  tabbable,
                                  counter: counterFor(STOP_KINDS.FIND, appliedQuery !== ''),
                                  canStep: (finds?.total ?? 0) > 0,
                                  onChange: setQuery,
                                  onKeyDown: handleSearchKeyDown,
                                  /**
                                   * Step the matches from the bar, leaving focus on the button.
                                   *
                                   * @param {number} direction - 1 for next, -1 for previous.
                                   * @returns {void}
                                   */
                                  onStep: (direction) => {
                                      step(direction, false, STOP_KINDS.FIND);
                                  },
                              }
                            : null
                    }
                    keywords={
                        live && keywordStops
                            ? {
                                  counter: counterFor(STOP_KINDS.KEYWORD, true),
                                  canStep: keywordStops.total > 0,
                                  tabbable,
                                  swatch: swatchStyle(highlights.styles, keywordStops.counts),
                                  /**
                                   * Step the keywords from the bar, leaving focus on the button.
                                   *
                                   * @param {number} direction - 1 for next, -1 for previous.
                                   * @returns {void}
                                   */
                                  onStep: (direction) => {
                                      step(direction, false, STOP_KINDS.KEYWORD);
                                  },
                              }
                            : null
                    }
                    lanes={
                        laneSteps
                            ? {
                                  label: `${formatCount(laneSteps.first + 1)}–${formatCount(
                                      laneSteps.first + laneSteps.shown
                                  )} of ${formatCount(laneSteps.total)}`,
                                  canPrevious: laneSteps.first > 0,
                                  canNext: laneSteps.first + laneSteps.shown < laneSteps.total,
                                  tabbable,
                                  onStep: laneSteps.onStep,
                              }
                            : null
                    }
                    view={
                        sizeShown || whole || orderShown
                            ? {
                                  showSize: sizeShown,
                                  whole,
                                  order: orderShown,
                                  fontSize,
                                  sizes: [AUTO_FONT_SIZE, ...FONT_SIZES],
                                  tabbable,
                                  /**
                                   * Take the reader's text size.
                                   *
                                   * @param {number} size - The size picked.
                                   * @returns {void}
                                   */
                                  onPickFontSize: (size) => setSizePicked(readFontSize(size)),
                              }
                            : null
                    }
                />
            ) : null}
            <div className={styles.main}>
                {board ? (
                    <LaneBoard
                        key={orderKey}
                        ref={bodyRef}
                        board={board}
                        renderRow={renderRow}
                        dateSeparators={settings.dateSeparators !== false}
                        today={today}
                        renderAll={renderAll}
                        live={live}
                        places={places}
                        busy={Boolean(reloading)}
                        // The bar's "1–4 of 12" already says how many are shown: the line goes to
                        // the messages, unless it has more to say or there is no bar to say it.
                        caption={
                            laneSteps && !conversation.meta?.truncated
                                ? null
                                : laneCaption(board, conversation.meta)
                        }
                        paging={laneSteps ? { ...laneSteps, tabbable } : null}
                        picking={live && lanePicking ? { ...lanePicking, tabbable } : null}
                        onKeyDown={handleKeyDown}
                        onRange={handleRange}
                        renderRuler={renderLaneRuler}
                    />
                ) : (
                    <ConversationList
                        key={orderKey}
                        ref={bodyRef}
                        messages={messages}
                        dayGroups={dayGroups}
                        renderItem={renderRow}
                        renderAll={renderAll}
                        live={live}
                        places={places}
                        label={`Conversation, ${messages.length} messages`}
                        busy={Boolean(reloading)}
                        onKeyDown={handleKeyDown}
                        onRange={handleRange}
                    />
                )}
                {!board && ticks.length ? (
                    <HighlightRuler
                        ticks={ticks}
                        count={messages.length}
                        kind={stopKind}
                        interactive={live}
                        onJump={jumpTo}
                    />
                ) : null}
                {detail}
            </div>
        </div>
    );
}

export default ChatLog;
