/**
 * Chatbox.qs — a Qlik Sense visualization extension that renders chat-style
 * conversations from the app's data model.
 *
 * This file owns lifecycle only. Data shaping lives in src/chat and src/qix;
 * rendering lives in src/ui behind the render-message adapter seam.
 */
import {
    useApp,
    useEffect,
    useElement,
    useInteractionState,
    useKeyboard,
    onContextMenu,
    onTakeSnapshot,
    useLayout,
    useModel,
    useRect,
    usePromise,
    useRef,
    useSelections,
    useStaleLayout,
    useState,
    useTheme,
} from '@nebula.js/stardust';

import definition from './object-properties';
import dataTargets from './data';
import ext from './ext/index';
import { normalize } from './chat/normalize';
import { readConversationRows, readSnapshotRows, rowWindowFor } from './qix/conversation-rows';
import { ROLES, conversationModelOf, fieldOfColumn, resolveRoles } from './qix/column-map';
import { buildContextGate, gateDimensionExpression, gateProblemText } from './qix/context-gate';
import {
    createWidened,
    ensureState,
    readWidened,
    releaseWidened,
    repairStoredGate,
} from './qix/whole-conversations';
import { buildLaneSelection, buildSelection, clicksMaySelect } from './qix/selection';
import { describeAssignments } from './qix/role-labels';
import { syncAttributeExpressions } from './qix/sync-attrs';
import { createTimeOrder } from './qix/time-order';
import {
    isSnapshot,
    readLaneSnapshot,
    shouldRenderAll,
    writeLaneSnapshot,
    writeOrderSnapshot,
    writePlaceSnapshot,
    writeRowSnapshot,
    writeSnapshot,
} from './ui/snapshot';
import { flipOrder, keepPick, pickOrder, readOrder, resolveOrder, withOrder } from './chat/order';
import { createBoardCache, laneKeys, laneWindowStart, readLaneSettings } from './chat/lanes';
import { reloadingView } from './ui/reload-view';
import { createHighlightLoader } from './qix/highlight-loader';
import { loadHighlightResult } from './highlight/highlight-result';
import { createHighlightView } from './highlight/highlight-view';
import { createConversationFinder } from './highlight/conversation-finder';
import {
    planCategorySelection,
    planValueSelection,
    selectionMadeNotice,
    selectionNotice,
} from './highlight/click-selection';
import { readTextToolSettings } from './highlight/settings';
import {
    SELECTION_OUTCOMES,
    selectInFieldBesideObjectSelections,
    stateNameOf,
} from './qix/field-selection';
import { selectInObjectSession } from './qix/object-selection';
import { render, destroy } from './ui/chat-renderer';
import { waitForPictures } from './ui/pictures-in-sight';
import ChatLog from './ui/ChatLog';
import { Empty, Failed, Loading, NotConfigured, emptyStateMessage } from './ui/states';
import { watchColorBehind } from './ui/color-behind';
import { isSeeThrough, themeVars } from './ui/theme-vars';
import { extensionState } from './util/extension-state';
import logger, { PACKAGE_VERSION } from './util/logger';
import { copyConversation } from './export/copy-conversation';
import { copyMessage } from './export/copy-message';
import { exportCounts, laneAt } from './export/export-model';
import { runExport } from './export/run-export';
import { EXPORT_DEFAULTS } from './ui/ExportDialog';

/** How long a notice stays in the corner, in milliseconds. */
const NOTICE_MS = 5000;

/** Why the message order button waits while a selection is open. */
const ORDER_WAITS_TEXT = 'Message order: confirm or cancel the selection first';

/**
 * The supernova.
 *
 * @param {object} galaxy - The nebula environment.
 * @returns {object} The visualization definition.
 */
export default function supernova(galaxy) {
    return {
        // Must match the .qext name slug or Sense cannot resolve the extension
        // once it has been placed on a sheet.
        name: __EXTENSION_TYPE__,

        qae: {
            properties: definition,
            data: dataTargets,
        },

        ext: ext(galaxy),

        /**
         * The visualization's render body. Owns lifecycle only.
         *
         * @returns {void}
         */
        component() {
            const element = useElement();
            const model = useModel();
            const app = useApp();
            const theme = useTheme();
            // Drives which detail presentation fits — a Sense object spans
            // roughly 300 to 4000 px, so this cannot be a fixed choice.
            const rect = useRect();
            const selections = useSelections();
            const interactions = useInteractionState();
            // Governs whether the conversation may hold a tab stop at all — see
            // canReceiveTabStop. A long list that ignores this puts one tab stop
            // per message into the sheet.
            const keyboard = useKeyboard();

            // Where the reader is in the conversation. Held in a ref because
            // the snapshot callback runs outside React's render and must read
            // the value as it is now, not as it was when the callback was made.
            const viewStateRef = useRef({ firstVisibleIndex: 0, openId: null });

            // Held in a ref so its identity is stable across renders. A fresh
            // function each render would change the `rangeChanged` prop on the
            // virtualizer every time, and re-run the effect that reports view
            // state — needless work on every frame of a drag-resize, which is
            // precisely when a long conversation can least afford it.
            const handleViewStateRef = useRef(null);
            if (!handleViewStateRef.current) {
                /**
                 * Record the view state reported by the conversation.
                 *
                 * @param {object} state - { firstVisibleIndex, openId }.
                 * @returns {void}
                 */
                handleViewStateRef.current = (state) => {
                    viewStateRef.current = state;
                };
            }

            // Sense does not photograph the live DOM: it captures this layout,
            // re-renders from it in a backend browser and photographs that. So
            // anything that must survive — where the reader is, the open detail —
            // has to be written into the layout copy here.
            //
            // The rows go too: the export's model has no data calls (GOTCHAS 29). The rows on screen
            // are the ones last normalized while a conversation is shown — widened or not.
            // The order goes as the reader had it, and with it where they are in every list, so the export
            // starts at the first message they have on screen (GOTCHAS 63).
            onTakeSnapshot(async (snapshotLayout) => {
                const shown = lastViewRef.current ? conversationCacheRef.current : null;
                return writeRowSnapshot(
                    writePlaceSnapshot(
                        writeLaneSnapshot(
                            writeOrderSnapshot(
                                writeSnapshot(snapshotLayout, viewStateRef.current),
                                lastViewRef.current
                                    ? readOrder(lastViewRef.current.settings?.order)
                                    : null
                            ),
                            laneKeys(lastViewRef.current?.board ?? null)
                        ),
                        chatRef.current?.readingPlace() ?? null
                    ),
                    shown && {
                        rows: shown.page.rows,
                        area: shown.page.area,
                        phantomTail: shown.page.phantomTail,
                        hyperCube: shown.layout?.qHyperCube,
                    }
                );
            });

            // Page against the STALE layout: it is pinned while a selection is
            // in progress, so an in-flight brush cannot restart a multi-round-trip
            // paging loop. The live layout is only used for the qState highlight.
            const staleLayout = useStaleLayout();
            const liveLayout = useLayout();

            const [progress, setProgress] = useState(null);

            // The props of the conversation last shown, so a reload after a selection can keep it
            // on screen instead of swapping in Loading — see src/ui/reload-view.js.
            const lastViewRef = useRef(null);

            // The conversation and its lanes, kept while what they are built from is unchanged. Every
            // step of a resize and every notice renders again, and new message arrays for the same
            // conversation would make each list look again for where the reader is, and each ruler
            // count its ticks again, for nothing.
            const conversationCacheRef = useRef(null);
            const boardCacheRef = useRef(null);
            if (!boardCacheRef.current) boardCacheRef.current = createBoardCache();

            // Highlighting keywords. The loader owns the companion object that reads the highlight
            // field; the view keeps the matched conversation between renders. Both live in refs,
            // because the conversation component can unmount and remount between renders.
            const loaderRef = useRef(null);
            if (!loaderRef.current) loaderRef.current = createHighlightLoader({ logger });
            const highlightViewRef = useRef(null);
            if (!highlightViewRef.current) highlightViewRef.current = createHighlightView();
            // Monotonic token for highlight loads, like runIdRef for rows.
            const highlightRunRef = useRef(0);

            // The conversation's handle, which says where the reader is when they open the export dialog.
            const chatRef = useRef(null);

            // The export dialog, while it is open: which lane was right-clicked to open it, where the reader
            // was, and an id that starts it afresh each time. The choices of the last export are offered
            // again, except how much to export: that is every message unless the reader asks each time.
            const [exportAsk, setExportAsk] = useState(null);
            const exportIdRef = useRef(0);
            const exportChoiceRef = useRef(EXPORT_DEFAULTS);

            // Copy the conversation shown, as text or JSON, from the object's context menu. The hook is
            // not in stardust's type declarations but is exported at runtime (7.4.0), as textview.qs
            // and QvsView.qs use it. The items appear only while a conversation is shown. Nebula hands
            // the callback the event that opened the menu, which says which lane was right-clicked.
            onContextMenu((menu, event) => {
                const view = lastViewRef.current;
                if (!view?.conversation?.messages?.length) return;
                for (const [format, label] of [
                    ['text', 'Copy conversation as text'],
                    ['json', 'Copy conversation as JSON'],
                ]) {
                    menu.addItem({
                        translation: label,
                        tid: `chatbox-copy-${format}`,
                        icon: 'copy',
                        /**
                         * Copy the conversation last shown, and say how it went.
                         *
                         * @returns {Promise<void>} Resolves once the notice is set.
                         */
                        select: async () => {
                            const message = await copyConversation({
                                view: lastViewRef.current,
                                format,
                                projectionOf: highlightViewRef.current.projections.get,
                                version: PACKAGE_VERSION,
                            });
                            if (message) setNotice({ ...message, id: ++noticeIdRef.current });
                        },
                    });
                }
                // The whole conversation, not the part on screen, as a PDF, a PNG or an HTML file:
                // Sense's own export draws the object once, at one size (src/export/run-export.js).
                const lane = laneAt(
                    view.board,
                    event?.target ?? event?.originalEvent?.target ?? null
                );
                menu.addItem({
                    translation: 'Export conversation…',
                    tid: 'chatbox-export',
                    icon: 'export',
                    /**
                     * Open the export dialog, with the lane right-clicked chosen.
                     *
                     * @returns {void}
                     */
                    select: () =>
                        setExportAsk({
                            id: ++exportIdRef.current,
                            lane,
                            place: chatRef.current?.readingPlace() ?? null,
                        }),
                });
            });

            // Search: the finder shares the markdown projections with the highlighter, and the query
            // is kept here, so it survives the conversation component unmounting and mounting again.
            const finderRef = useRef(null);
            if (!finderRef.current) {
                finderRef.current = createConversationFinder({
                    projections: highlightViewRef.current.projections,
                });
            }
            // Whole conversations: the reader's own choice, null while they follow the setting,
            // and the widened cube beside the object's own. The version is bumped when that cube
            // appears, changes or goes, which is what fetches the rows again. `signature` and `gate`
            // are what was last asked for, `asks` counts the times it was; `making` says that a cube
            // is being made, and `owed` that one is due once a selection is confirmed or cancelled.
            const [wholePicked, setWholePicked] = useState(null);
            const [widenedVersion, setWidenedVersion] = useState(0);
            // The lane headers picked in the selection session that is still open. Sense shows
            // a chart's picked values in green; a board that showed nothing would leave the
            // reader counting clicks to know what they had chosen.
            const [pickedLanes, setPickedLanes] = useState(null);
            const wholeRef = useRef({
                signature: '',
                gate: null,
                asks: 0,
                making: false,
                owed: false,
                stateName: null,
                from: null,
                repaired: false,
                object: null,
                layout: null,
                onChanged: null,
                stalled: false,
            });

            /**
             * Let go of the widened cube: stop listening to it, and tell the engine to drop it.
             *
             * A session object outlives the component that made it, and so does a listener bound to
             * one, so an object left on a sheet the reader walked away from would keep a hypercube
             * over the whole message table resident for the rest of the session.
             *
             * @returns {Promise<void>} Resolves once the engine has been told.
             */
            const detachWidened = async () => {
                const held = wholeRef.current;
                const object = held.object;
                const onChanged = held.onChanged;
                held.object = null;
                held.layout = null;
                held.onChanged = null;
                if (!object) return;
                try {
                    object.removeListener?.('changed', onChanged);
                } catch (err) {
                    logger.warn('whole conversations: could not stop listening:', err);
                }
                await releaseWidened({ app, object, logger });
            };

            /**
             * Read the widened cube's layout again and fetch the rows it now holds.
             *
             * @param {?object} object - The widened session object, or null.
             * @returns {Promise<void>} Resolves once the version is bumped.
             */
            const refreshWidened = async (object) => {
                if (!object || wholeRef.current.object !== object) {
                    setWidenedVersion((version) => version + 1);
                    return;
                }
                const layout = await readWidened(object);
                // Another cube may have taken its place meanwhile, and has a layout of its own.
                if (wholeRef.current.object === object) wholeRef.current.layout = layout;
                setWidenedVersion((version) => version + 1);
            };

            /**
             * Make the widened cube that was last asked for, and put it in the place of the one before.
             *
             * The one before stays until the new one can be read. Let go first, the reader would be
             * shown the strict conversation in between, at every change a developer makes.
             *
             * @returns {Promise<void>} Resolves once it is in place, or was not needed.
             */
            const makeWidened = async () => {
                const held = wholeRef.current;
                const { signature, gate } = held;
                /**
                 * Report whether the cube there is has to stay for now.
                 *
                 * Another in its place would take the board from under a reader who is choosing, as its
                 * answer to the selection would (GOTCHAS 49).
                 *
                 * @returns {boolean} True when there is one, and a selection is open.
                 */
                const mustWait = () => Boolean(held.object && selections?.isActive?.());
                if (mustWait()) {
                    held.owed = true;
                    return;
                }
                held.stateName =
                    held.stateName ??
                    (await ensureState({ app, objectId: staleLayout?.qInfo?.qId, logger }));
                const current = held.object;
                const object = await createWidened({
                    app,
                    model,
                    stateName: held.stateName,
                    gate,
                    current,
                    logger,
                });
                // Still what the object holds. If it was let go meanwhile, an ask since then sees to it.
                if (object && object === current) return;
                // The state this object remembered may be one the engine no longer has;
                // `createWidened` has already forgotten it where that is why it failed,
                // and the ask is cheap where it is not.
                if (!object) held.stateName = null;

                let missed = false;
                // Its own changes matter: a selection changes which conversations are in
                // scope without changing the object's own cube at all.
                /**
                 * Read the widened cube again when the engine says it changed.
                 *
                 * @returns {Promise<void>} Resolves once the rows are asked for.
                 */
                const onChanged = async () => {
                    if (held.object !== object) {
                        missed = true;
                        return;
                    }
                    // Not while the reader is still choosing. Nebula freezes the object's
                    // own layout in the modal state so a chart does not redraw from under
                    // the pointer; the widened cube is a different object and is not
                    // frozen, so a first lane header picked would take the others off the
                    // board before a second could be picked. The board waits, as the rest
                    // of the object does, and catches up when the selection is confirmed
                    // or cancelled.
                    if (selections?.isActive?.()) {
                        held.stalled = true;
                        return;
                    }
                    await refreshWidened(object);
                };
                let layout = null;
                if (object && held.signature === signature) {
                    object.on('changed', onChanged);
                    layout = await readWidened(object);
                }
                // Asked for something else since, or for nothing.
                if (held.signature !== signature) {
                    await releaseWidened({ app, object, logger });
                    return;
                }
                // The reader began to choose while it was being made.
                if (mustWait()) {
                    held.owed = true;
                    await releaseWidened({ app, object, logger });
                    return;
                }
                const released = detachWidened();
                if (object) {
                    Object.assign(held, { object, layout, onChanged });
                } else {
                    // A mode that was asked for and did not happen says so. It used to
                    // leave the toggle pressed over a conversation that had not widened,
                    // which reads as a button that does nothing.
                    setNotice({
                        level: 'error',
                        text: 'Whole conversations: the engine would not read the conversation in a state of its own',
                        id: ++noticeIdRef.current,
                    });
                }
                setWidenedVersion((version) => version + 1);
                if (missed) await refreshWidened(object);
                await released;
            };

            /**
             * Have the widened cube be what whole conversations and the object ask for now.
             *
             * One at a time, and the last ask counts: an ask made while a cube is on its way is taken
             * up when that one is there. Two at once would each make one, and the slower of them, which
             * need not be the later, would stay.
             *
             * @param {string} signature - The gate's expression; '' when no cube is to be there.
             * @param {object} gate - From `buildContextGate`.
             * @returns {Promise<void>} Resolves once it is what was asked for, or another ask sees to it.
             */
            const askForWidened = async (signature, gate) => {
                const held = wholeRef.current;
                Object.assign(held, { signature, gate, asks: held.asks + 1, owed: false });
                if (signature === '') {
                    await detachWidened();
                    setWidenedVersion((version) => version + 1);
                    return;
                }
                if (held.making) return;
                held.making = true;
                try {
                    let taken;
                    do {
                        taken = held.asks;
                        await makeWidened();
                    } while (held.asks !== taken && held.signature !== '');
                } finally {
                    held.making = false;
                }
            };

            // How far down the ranking the lanes shown start. The reader steps it; it is never
            // reset on a selection, because buildBoard clamps it to what there is, and a reader who
            // stepped to older conversations has said where they want to be.
            const [laneOffset, setLaneOffset] = useState(0);

            // The message order the reader picked from the bar, with the setting it was picked over; null
            // while they follow the setting. See src/chat/order.js.
            const [orderPicked, setOrderPicked] = useState(null);

            const queryRef = useRef('');
            const handleQueryRef = useRef(null);
            if (!handleQueryRef.current) {
                /**
                 * Keep the query the reader searched for.
                 *
                 * @param {string} query - The query.
                 * @returns {void}
                 */
                handleQueryRef.current = (query) => {
                    queryRef.current = query;
                };
            }

            // The text size the reader picked from the bar. Kept here as the query is, for the conversation
            // that comes after a selection without messages.
            const sizePickRef = useRef(null);
            const handleSizePickRef = useRef(null);
            if (!handleSizePickRef.current) {
                /**
                 * Keep the text size the reader picked.
                 *
                 * @param {?{size: number, from: number}} pick - The size and the setting it was picked over,
                 *     or null while there is none.
                 * @returns {void}
                 */
                handleSizePickRef.current = (pick) => {
                    sizePickRef.current = pick;
                };
            }

            // A short notice in the corner: why a click selected nothing, or what a copy did. It clears
            // itself after a few seconds.
            const [notice, setNotice] = useState(null);
            const noticeIdRef = useRef(0);
            useEffect(() => {
                if (!notice) return undefined;
                const timer = setTimeout(() => setNotice(null), NOTICE_MS);
                /**
                 * Stop the timer when the notice is replaced or the object leaves the sheet.
                 *
                 * @returns {void}
                 */
                return () => clearTimeout(timer);
            }, [notice]);

            // Bumped when the companion changes: a selection in a highlight field that is not
            // associated with the messages leaves this object's own layout untouched.
            const [companionVersion, setCompanionVersion] = useState(0);
            useEffect(
                () =>
                    loaderRef.current.subscribe(() => {
                        setCompanionVersion((version) => version + 1);
                    }),
                []
            );
            useEffect(() => {
                /**
                 * Release the companion object when the object leaves the sheet.
                 *
                 * @returns {void}
                 */
                return () => {
                    highlightRunRef.current += 1;
                    loaderRef.current.destroy();
                };
            }, []);

            // Stash the enigma handles for property-panel callbacks, which run
            // outside hook scope and cannot call useModel()/useApp() themselves.
            extensionState.model = model;
            extensionState.app = app;

            // Monotonic run token. usePromise exposes no AbortSignal, so this is
            // the whole cancellation mechanism: a superseded run is detected
            // between pages and its rows are discarded rather than appended.
            const runIdRef = useRef(0);
            // The rows last read, with the object layout they were read for: what a flip of the order
            // that fails falls back on, without asking an engine that has just refused.
            const heldPageRef = useRef(null);
            // Sorts the messages by their timestamp for this session, where nobody saves it.
            const timeOrderRef = useRef(null);
            if (!timeOrderRef.current) timeOrderRef.current = createTimeOrder();
            useEffect(() => {
                /**
                 * Invalidate any in-flight fetch when the object unmounts.
                 *
                 * @returns {void}
                 */
                return () => {
                    runIdRef.current += 1;
                };
            }, []);

            // The stored settings, in the order shown: the reader's pick from the bar sits over Message order
            // until the setting itself changes. Everything below reads the order from here — which rows are
            // read, the order they are shown in, a copy, an export — so it is one order throughout.
            const storedSettings = staleLayout?.chatbox ?? {};
            const order = resolveOrder(storedSettings.order, orderPicked);
            const settings = withOrder(storedSettings, order);
            // A pick the setting has overruled is forgotten, not only passed over: the setting changed
            // back must not bring it back.
            useEffect(() => {
                setOrderPicked((picked) => keepPick(storedSettings.order, picked));
            }, [storedSettings.order]);
            // Which rows the order reads. Only past Maximum messages does a flip need other rows from the
            // engine; within it, the rows already read are shown the other way round.
            const rowCount = (
                wholeRef.current.object && wholeRef.current.layout
                    ? wholeRef.current.layout
                    : staleLayout
            )?.qHyperCube?.qSize?.qcy;
            const rowWindow = rowWindowFor(settings, rowCount);
            const flipReadsRows =
                rowWindowFor(withOrder(settings, flipOrder(order)), rowCount) !== rowWindow;
            /**
             * Report whether a flip has to wait for the reader to confirm or cancel a selection.
             *
             * Only with whole conversations. The engine leaves the object's own cube as it was while
             * its selection is open, so its rows are where they were. The widened cube follows the
             * selection at once, while the layout held for it does not: rows read now would be looked
             * for where the old row count says they are, in a cube that may hold far fewer, and an
             * empty answer would take the conversation off the screen. Measured in Sense 2026-12-18.
             *
             * @returns {boolean} True when a flip would read the widened cube's rows while a selection
             *     is open.
             */
            const flipMustWait = () =>
                flipReadsRows &&
                Boolean(wholeRef.current.object && wholeRef.current.layout) &&
                Boolean(
                    selections?.isActive?.() || liveLayout?.qSelectionInfo?.qInSelections === true
                );
            // The message order button in the bar. Never in an export, which is drawn in the order the
            // reader had when it was taken.
            const orderControl =
                isSnapshot(staleLayout) || settings.showOrderToggle === false
                    ? null
                    : {
                          order,
                          disabled: flipMustWait(),
                          reason: ORDER_WAITS_TEXT,
                          /**
                           * Flip the order for this reader, for as long as the object is open.
                           *
                           * @returns {void}
                           */
                          onToggle: () => {
                              // Asked again at the click: a selection can open without a render.
                              if (flipMustWait()) {
                                  setNotice({
                                      level: 'warning',
                                      text: ORDER_WAITS_TEXT,
                                      id: ++noticeIdRef.current,
                                  });
                                  return;
                              }
                              setOrderPicked(pickOrder(storedSettings.order, flipOrder(order)));
                          },
                      };

            /**
             * Work out what whole conversations asks for, as the object and the reader have it now.
             *
             * By the object's own layout, never by the widened one's: after a change to a dimension, that
             * one still has the field from before.
             *
             * @param {object} toolSettings - From `readTextToolSettings`.
             * @returns {{gate: object, chosen: boolean, signature: string}} The gate; whether the mode is
             *     chosen; and the gate's expression, '' when no widened cube is to be there.
             */
            const wholeAsk = (toolSettings) => {
                const { byRole } = resolveRoles(staleLayout, settings.roles, {
                    conversationModel: conversationModelOf(settings),
                });
                const gate = buildContextGate(byRole, {
                    highlightField: toolSettings.highlight.field,
                    categoryField: toolSettings.category.field,
                    // The state as the layout reports it, which is the one the object reads in.
                    objectState: stateNameOf(staleLayout),
                });
                // Chosen is all it takes. There was a short-circuit here that skipped widening
                // while nothing was selected, on the grounds that the widened cube would then hold
                // exactly what the object's own does and its gate is an Aggr over every message in
                // the app. It bought about 80 ms on a 12,000-message app and cost the invariant
                // everything else rests on: that choosing the mode means the cube exists. Without
                // it the first lane header picked was itself the selection that brought the cube
                // into being, and whether the mode engaged at all came to depend on reading the
                // selection state out of a layout correctly. Both are worse than the 80 ms.
                const chosen =
                    (wholePicked ?? toolSettings.wholeConversations) && !isSnapshot(staleLayout);
                return {
                    gate,
                    chosen,
                    signature: chosen && !gate.problem ? gateDimensionExpression(gate) : '',
                };
            };

            // The widened cube is a copy, and stays as it is when the object changes. A new layout may be
            // a selection, which both cubes follow by themselves, or a change to the object, and does not
            // say which. So the copy is compared with the object each time, beside the reading of the
            // rows: nearly always nothing has changed, and no reader waits for the answer (GOTCHAS 78).
            useEffect(() => {
                const held = wholeRef.current;
                if (!staleLayout?.qHyperCube || !(held.object || held.making)) return;
                const { signature, gate } = wholeAsk(readTextToolSettings(settings));
                askForWidened(signature, gate);
            }, [staleLayout]);

            // Reconcile the panel's metadata expressions into the cube. The panel
            // cannot bind to the hypercube directly without manufacturing an
            // invalid dimension, so this is what makes those settings take effect.
            useEffect(() => {
                if (!model || !staleLayout) return;
                syncAttributeExpressions({
                    model,
                    layout: staleLayout,
                    // Never during a snapshot render. Edit mode should already
                    // be false there, but a render that patches properties is
                    // export-hostile enough to be worth guarding twice.
                    canEdit: Boolean(interactions?.edit) && !isSnapshot(staleLayout),
                });
            }, [model, staleLayout, interactions]);

            // The fetch lives in usePromise, not useEffect: nebula tracks pending
            // usePromise promises to decide the chart has finished rendering.
            // In a useEffect, exports would be declared complete before the data
            // arrived and would capture only the first page.
            const [page, fetchError] = usePromise(async () => {
                if (!model || !staleLayout?.qHyperCube) return null;
                const runId = ++runIdRef.current;
                // An export: no engine to page, sort or widen with, and the rows are in the layout.
                if (isSnapshot(staleLayout)) {
                    return {
                        ...readSnapshotRows({ layout: staleLayout, settings }),
                        derivedFrom: staleLayout,
                        rowWindow,
                    };
                }
                // The widened cube when there is one; the object's own otherwise. Read from the ref
                // so a cube that arrives between renders is used as soon as the version says so.
                const wide =
                    wholeRef.current.object && wholeRef.current.layout
                        ? { model: wholeRef.current.object, layout: wholeRef.current.layout }
                        : null;
                const readModel = wide?.model ?? model;
                const readLayout = wide?.layout ?? staleLayout;
                setProgress(null);
                // The rows last read, where they came from these same layouts: only the order has been
                // flipped since.
                const held =
                    heldPageRef.current?.layout === staleLayout &&
                    heldPageRef.current.page.derivedFrom === readLayout
                        ? heldPageRef.current.page
                        : null;
                if (held?.rowWindow === rowWindow) return held;
                // The messages are shown in the cube's order, so sort the cube by the timestamp
                // before any row is read (src/qix/time-order.js). A patch changes the layout, and
                // the run that brings reads the rows: this layout is still sorted the old way.
                const resorted = await timeOrderRef.current.ensure({
                    model,
                    layout: staleLayout,
                    edit: Boolean(interactions?.edit),
                    snapshot: isSnapshot(staleLayout),
                });
                if (resorted || runIdRef.current !== runId) return null;
                // Up to Maximum messages: the newest rows for Newest first and lanes, past
                // any phantom rows at the end of the cube.
                let result;
                try {
                    result = await readConversationRows({
                        model: readModel,
                        layout: readLayout,
                        settings,
                        /**
                         * Report whether this run has been superseded.
                         *
                         * @returns {boolean} True when a newer run has started.
                         */
                        isStale: () => runIdRef.current !== runId,
                        /**
                         * Surface paging progress to the loading state.
                         *
                         * @param {number} loaded - Rows loaded so far.
                         * @param {number} total - Rows expected.
                         * @returns {void}
                         */
                        onProgress: (loaded, total) => setProgress({ loaded, total }),
                    });
                } catch (error) {
                    // A flip that could not read its rows is taken back, and says so: the conversation
                    // it was asked over is still here, and an error in its place would take the button
                    // away too, with nothing left to flip back or try again with.
                    if (!held || runIdRef.current !== runId) throw error;
                    logger.warn('could not read the rows of the other message order:', error);
                    setOrderPicked(pickOrder(storedSettings.order, flipOrder(order)));
                    setNotice({
                        level: 'error',
                        text: 'Message order: the engine could not read the other end of the conversation',
                        id: ++noticeIdRef.current,
                    });
                    return held;
                }
                // Tag the result with the layout it was fetched for. usePromise
                // keeps the PREVIOUS resolved value while a new promise is in
                // flight, so without this the old rows are normalized against
                // the new layout's column map — silently mismatched columns. The rows read are tagged
                // too: a flip of the order that reads the other end of the cube must not show the old
                // end's rows the other way round while the new ones are on their way.
                const read = { ...result, derivedFrom: readLayout, rowWindow };
                if (runIdRef.current === runId) {
                    heldPageRef.current = { layout: staleLayout, page: read };
                }
                return read;
            }, [staleLayout, model, settings.maxMessages, rowWindow, widenedVersion]);

            // The highlight values load beside the rows, in usePromise for the same reason: nebula
            // waits for it before it declares the render complete. The conversation does not wait for
            // them, and the answer never rejects — see src/highlight/highlight-result.js.
            const [highlightResult] = usePromise(async () => {
                const run = ++highlightRunRef.current;
                return loadHighlightResult({
                    layout: staleLayout,
                    app,
                    loader: loaderRef.current,
                    version: companionVersion,
                    /**
                     * Report whether a newer highlight load has started.
                     *
                     * @returns {boolean} True when this load has been superseded.
                     */
                    isStale: () => highlightRunRef.current !== run,
                });
            }, [staleLayout, app, companionVersion]);

            // Sense's own downloads, and a story: Sense takes its picture once nebula says that the drawing is
            // finished, and nebula waits for this too. It starts when the rows are there, and the render effect
            // below draws them in the next frame.
            const snapshotPage = isSnapshot(staleLayout) ? page : null;
            usePromise(async () => {
                if (snapshotPage && element) await waitForPictures(element);
            }, [snapshotPage, element]);

            // What covers messages has the colour of the sheet where the sheet shows through the object
            // (GOTCHAS 64). A sheet that changes colour under it does not make the object draw again.
            useEffect(() => {
                if (!element || !isSeeThrough(theme)) return undefined;
                return watchColorBehind(element, () => {
                    const { '--cqs-surface': surface } = themeVars(theme, element);
                    element.style.setProperty('--cqs-surface', surface);
                });
            }, [element, theme?.name?.(), rect?.width, rect?.height]);

            useEffect(() => {
                if (!element) return undefined;

                const hc = staleLayout?.qHyperCube;
                for (const [key, value] of Object.entries(themeVars(theme, element))) {
                    element.style.setProperty(key, value);
                }

                const conversationModel = conversationModelOf(settings);
                if (!hc) {
                    lastViewRef.current = null;
                    render(element, NotConfigured, { missing: [], conversationModel });
                    return undefined;
                }

                // The widened cube when there is one, the object's own otherwise. Its layout
                // carries the same roles by cId, plus the gate column normalize reads. Settings
                // always come from the object: the widened cube holds a hypercube and nothing else.
                const widened =
                    wholeRef.current.object && wholeRef.current.layout
                        ? { model: wholeRef.current.object, layout: wholeRef.current.layout }
                        : null;
                const sourceLayout = widened?.layout ?? staleLayout;

                const { columns, byRole, missing } = resolveRoles(sourceLayout, settings.roles, {
                    conversationModel,
                });
                if (missing.length) {
                    lastViewRef.current = null;
                    render(element, NotConfigured, {
                        missing,
                        conversationModel,
                        assigned: describeAssignments(columns, byRole, conversationModel),
                    });
                    return undefined;
                }

                // An aborted run is our own doing, not a failure to report.
                if (fetchError && fetchError.name !== 'AbortError') {
                    logger.warn('paging failed:', fetchError);
                    lastViewRef.current = null;
                    render(element, Failed, { error: fetchError });
                    return undefined;
                }

                if (!page || page.derivedFrom !== sourceLayout || page.rowWindow !== rowWindow) {
                    const reloading = reloadingView(lastViewRef.current, {
                        rect,
                        keyboard,
                        progress,
                        notice,
                    });
                    if (reloading) {
                        // The order button says what was asked the moment it is asked, while the rows
                        // the other end of the cube holds are on their way, as the whole-conversations
                        // toggle does; and a second click flips it back rather than asking again.
                        render(element, ChatLog, { ...reloading, orderControl });
                    } else {
                        render(element, Loading, {
                            loaded: progress?.loaded,
                            total: progress?.total,
                        });
                    }
                    return undefined;
                }

                const themeName = theme?.name?.();
                const cached = conversationCacheRef.current;
                if (
                    cached === null ||
                    cached.page !== page ||
                    cached.layout !== sourceLayout ||
                    cached.themeName !== themeName ||
                    cached.order !== order
                ) {
                    conversationCacheRef.current = {
                        page,
                        layout: sourceLayout,
                        themeName,
                        order,
                        conversation: normalize({
                            layout: sourceLayout,
                            rows: page.rows,
                            props: settings,
                            theme,
                            area: page.area,
                            phantomTail: page.phantomTail,
                        }),
                    };
                }
                const { conversation } = conversationCacheRef.current;

                // Whether a click may select at all: never in edit mode, in an export
                // render, or while Sense holds the object inactive (GOTCHAS 56). One gate for
                // every click that selects — a message, a highlight or chip, a lane header.
                const maySelect = clicksMaySelect({
                    interactions,
                    snapshot: isSnapshot(staleLayout),
                });
                const canSelect = maySelect && settings.onBubbleClick !== 'none';

                /**
                 * Build the selection steps a click on this message would run.
                 *
                 * @param {object} message - The message.
                 * @returns {object[]} Steps; empty when the click selects nothing.
                 */
                const selectionFor = (message) =>
                    buildSelection({
                        action: settings.onBubbleClick,
                        message,
                        byRole,
                        participants: conversation.participants,
                        recipientElems: conversation.recipientElems,
                    });

                /**
                 * Report whether clicking a message would select anything.
                 *
                 * Derived from the same builder the click runs, so the view can
                 * never offer a click that then selects nothing.
                 *
                 * @param {object} message - The message.
                 * @returns {boolean} True when there is at least one step.
                 */
                const isMessageSelectable = (message) => selectionFor(message).length > 0;

                /**
                 * Name the dimension a selection step selects in, for a reader who is told it failed.
                 *
                 * The field behind it where there is one; what the dimension is called where it is an
                 * expression, which the hypercube still selects in by column.
                 *
                 * @param {?object} step - The step, from buildSelection or buildLaneSelection.
                 * @returns {string} The name.
                 */
                const dimensionName = (step) => {
                    const column = columns.find(
                        (candidate) => candidate.kind === 'dim' && candidate.col === step?.dimIdx
                    );
                    return fieldOfColumn(column) || column?.label || 'the dimension clicked';
                };

                /**
                 * Say why a click through the object's selection mode selected nothing.
                 *
                 * @param {{outcome: string, step?: object}} result - From selectInObjectSession.
                 * @returns {void}
                 */
                const tellRefusal = (result) => {
                    const message = selectionNotice(dimensionName(result.step), result);
                    if (message) setNotice({ ...message, id: ++noticeIdRef.current });
                };

                /**
                 * Apply a selection for a clicked message.
                 *
                 * Through the object's own selection mode, as a lane header does, and with the same
                 * answer to a refusal: stardust has already emptied the session by then, so it is
                 * ended rather than left open over nothing, and the corner says why (GOTCHAS 14).
                 *
                 * @param {object} message - The message that was clicked.
                 * @returns {Promise<void>} Resolves once the selection is sent.
                 */
                const onSelect = async (message) => {
                    if (!canSelect || !selections) return;
                    const steps = selectionFor(message);
                    if (!steps.length) return;
                    const result = await selectInObjectSession({ selections, steps, logger });
                    if (result.outcome !== SELECTION_OUTCOMES.SELECTED) tellRefusal(result);
                };

                if (!conversation.messages.length) {
                    // The engine's own calc-condition message is the most useful
                    // thing we can show here — it is what the app author wrote
                    // to explain why the chart is intentionally blank.
                    const calcMsg =
                        liveLayout?.qHyperCube?.qCalcCondMsg ||
                        staleLayout?.qHyperCube?.qCalcCondMsg ||
                        null;
                    lastViewRef.current = null;
                    render(element, Empty, { message: emptyStateMessage(conversation, calcMsg) });
                    return undefined;
                }

                // Whole conversations. The setting is what a developer chose; the reader's own
                // choice sits over it and is dropped the moment the setting itself changes, the way
                // the text size resolves. Never in an export: a snapshot is drawn on a server with
                // no engine to make a state on.
                const toolSettings = readTextToolSettings(settings);
                if (wholeRef.current.from !== toolSettings.wholeConversations) {
                    wholeRef.current.from = toolSettings.wholeConversations;
                    if (wholePicked !== null) setWholePicked(null);
                }
                // An object saved by an earlier build with the gate patched into it is put right
                // here, where its properties may be written at all. Once per session when it works:
                // a repair that failed is tried again the next time the sheet is edited, rather
                // than being remembered as done. Never twice at once — the effect runs again for
                // every layout while the first is still writing.
                if (!interactions?.edit && wholeRef.current.repaired === 'failed') {
                    wholeRef.current.repaired = false;
                }
                if (interactions?.edit && wholeRef.current.repaired === false) {
                    wholeRef.current.repaired = 'pending';
                    repairStoredGate({ model, logger }).then((outcome) => {
                        wholeRef.current.repaired = outcome === null ? 'failed' : true;
                    });
                }

                // The selection session is over: the headers are no longer anybody's pick.
                if (pickedLanes !== null && !selections?.isActive?.()) setPickedLanes(null);

                // A selection confirmed or cancelled while the board was waiting: catch up now.
                if (wholeRef.current.stalled && !selections?.isActive?.()) {
                    wholeRef.current.stalled = false;
                    refreshWidened(wholeRef.current.object);
                }

                const { gate, chosen: wholeChosen, signature } = wholeAsk(toolSettings);
                const { owed } = wholeRef.current;
                if (
                    signature !== wholeRef.current.signature ||
                    (owed && !selections?.isActive?.())
                ) {
                    // Fire and forget: the widened cube arriving bumps a version, which fetches.
                    askForWidened(signature, gate);
                }
                // Whether the rows on screen are the widened ones, which is what the summary in the
                // bar describes — not whether the mode is still chosen. Turning it off clears the
                // signature at once while the widened rows stay up until the strict ones arrive, a
                // whole engine round trip later; reading the signature here took the summary away for
                // that time and left the context messages dimmed with nothing to say why. The
                // toggle shows the choice (`wholeChosen`); this follows the data.
                const wholeOn = widened !== null;

                // Conversations side by side: a board of lanes, whose order of messages everything below
                // follows — the highlights, search, stepping and copying count messages by their index in
                // it. An export shows the lanes a snapshot recorded, not the ones its size would fit.
                const laneSettings = readLaneSettings(settings.lanes);
                const hasThread = Boolean(byRole[ROLES.THREAD]);
                const board = boardCacheRef.current.get({
                    messages: conversation.messages,
                    settings: laneSettings,
                    hasThread,
                    width: rect?.width ?? 0,
                    keys: readLaneSnapshot(staleLayout)?.keys ?? null,
                    gapSec: settings.groupGapSec,
                    offset: laneOffset,
                });
                const shown = board ? { ...conversation, messages: board.messages } : conversation;

                // A click on a highlight or a chip selects in the highlight or category field, under the
                // same gate as a click on a bubble.
                const canSelectHighlights =
                    maySelect && readTextToolSettings(settings).highlight.clickToSelect;

                const highlightView = highlightViewRef.current.build({
                    tagged: highlightResult,
                    layout: staleLayout,
                    version: companionVersion,
                    messages: shown.messages,
                    theme,
                    renderAll: shouldRenderAll(staleLayout, settings),
                    canSelect: canSelectHighlights,
                });

                /**
                 * Carry out a selection a click on a highlight or a chip planned, and say when it
                 * did not happen.
                 *
                 * @param {object} plan - From planValueSelection or planCategorySelection.
                 * @returns {Promise<void>} Resolves once the selection is sent.
                 */
                const pick = async (plan) => {
                    const result = plan.locked
                        ? { outcome: 'locked' }
                        : await selectInFieldBesideObjectSelections({
                              selections,
                              app,
                              field: plan.field,
                              stateName: stateNameOf(staleLayout),
                              elemNumbers: plan.elemNumbers,
                              toggle: plan.toggle,
                              logger,
                          });
                    // A click that worked says so too, not only one that failed.
                    const message =
                        selectionNotice(plan.field, result) ??
                        (result?.outcome === SELECTION_OUTCOMES.SELECTED
                            ? selectionMadeNotice(plan.field, plan.labels, plan.toggle)
                            : null);
                    if (message) setNotice({ ...message, id: ++noticeIdRef.current });
                };

                const highlights = highlightView && {
                    ...highlightView,
                    /**
                     * Select every spelling of a highlight's value in the highlight field.
                     *
                     * @param {string[]} values - The spellings the highlight stands for.
                     * @param {boolean} toggle - Whether Ctrl or Cmd was held.
                     * @returns {Promise<void>} Resolves once the selection is sent.
                     */
                    onSelectValues: (values, toggle) =>
                        pick(planValueSelection(highlightView.answer, values, toggle)),
                    /**
                     * Select a category in the category field.
                     *
                     * @param {string} name - The category.
                     * @param {boolean} toggle - Whether Ctrl or Cmd was held.
                     * @returns {Promise<void>} Resolves once the selection is sent.
                     */
                    onSelectCategory: (name, toggle) =>
                        pick(planCategorySelection(highlightView.answer, name, toggle)),
                };

                // The same gate a click on a message passes.
                const canSelectLanes = maySelect;

                // A lane header selects its conversation through the object's own selection
                // mode, as a filter pane does: pick one header, then another, then confirm or
                // cancel them together. A thread dimension that is an expression still selects —
                // the hypercube addresses a column, not a field name.
                const lanePicking =
                    canSelectLanes && board && byRole[ROLES.THREAD]
                        ? {
                              hint: 'Selects this conversation. Pick several, then confirm.',
                              picked: pickedLanes,
                              /**
                               * Select a lane's conversation beside any already picked.
                               *
                               * @param {object} lane - The lane whose header was clicked.
                               * @returns {Promise<void>} Resolves once the selection is sent.
                               */
                              onPick: async (lane) => {
                                  const steps = buildLaneSelection({ lane, byRole });
                                  if (!steps.length || !selections) return;
                                  const result = await selectInObjectSession({
                                      selections,
                                      steps,
                                      logger,
                                  });
                                  // Only a selection the engine took is drawn as picked: a header
                                  // green over a selection that never happened is worse than no
                                  // feedback, because the reader confirms what they believe they
                                  // chose. A refusal has also ended the session, which takes every
                                  // header picked in it off the board on the next render.
                                  if (result.outcome === SELECTION_OUTCOMES.SELECTED) {
                                      setPickedLanes((picked) => {
                                          const next = new Set(picked ?? []);
                                          if (next.has(lane.key)) next.delete(lane.key);
                                          else next.add(lane.key);
                                          return next;
                                      });
                                      return;
                                  }
                                  // And it says so, as a click on a keyword does: a header that
                                  // stays grey under the pointer reads as a click that missed.
                                  tellRefusal(result);
                              },
                          }
                        : null;

                // Stepping the window of conversations: only where there are more than fit, and
                // never in an export, which shows the lanes its snapshot recorded.
                const laneSteps =
                    board && board.total > board.lanes.length && !isSnapshot(staleLayout)
                        ? {
                              first: board.first,
                              shown: board.lanes.length,
                              total: board.total,
                              /**
                               * Move the window of conversations.
                               *
                               * @param {number} direction - 1 for later in the ranking, -1 for earlier.
                               * @returns {void}
                               */
                              onStep: (direction) => {
                                  setLaneOffset(
                                      laneWindowStart(
                                          board.first + direction * board.lanes.length,
                                          board.lanes.length,
                                          board.total
                                      )
                                  );
                              },
                          }
                        : null;

                // The toggle in the bar. Disabled rather than hidden where the cube cannot be
                // widened: a control that vanishes teaches nobody why.
                const wholeControl = isSnapshot(staleLayout)
                    ? null
                    : {
                          on: wholeChosen,
                          widened: wholeOn,
                          disabled: Boolean(gate.problem),
                          reason: gateProblemText(gate.problem, conversationModel),
                          /**
                           * Flip the mode for this reader, for as long as the object is open.
                           *
                           * @returns {void}
                           */
                          onToggle: () =>
                              setWholePicked(!(wholePicked ?? toolSettings.wholeConversations)),
                      };

                const view = {
                    ref: chatRef,
                    conversation: shown,
                    board,
                    // The theme as the object draws it, for an export: drawn outside the object, on no sheet.
                    exportTheme: themeVars(theme),
                    exportDialog: exportAsk
                        ? {
                              id: exportAsk.id,
                              lanes: board
                                  ? board.lanes.map((lane) => ({
                                        label: lane.label,
                                        count: lane.count,
                                    }))
                                  : null,
                              lane: exportAsk.lane,
                              counts: exportCounts(
                                  { conversation: shown, board, settings },
                                  exportAsk.place
                              ),
                              initial: exportChoiceRef.current,
                              /**
                               * Close the dialog without exporting.
                               *
                               * @returns {void}
                               */
                              onCancel: () => setExportAsk(null),
                              /**
                               * Export what the reader chose, then close the dialog and say how it went.
                               *
                               * @param {object} choice - From the dialog.
                               * @param {function(number, number): void} onProgress - Told which image is drawn.
                               * @returns {Promise<void>} Resolves once the export has run.
                               */
                              onExport: async (choice, onProgress) => {
                                  const { format, shape, transparent, title } = choice;
                                  exportChoiceRef.current = { format, shape, transparent, title };
                                  const result = await runExport({
                                      view: lastViewRef.current,
                                      choice,
                                      place: exportAsk.place,
                                      onProgress,
                                  });
                                  setExportAsk(null);
                                  if (result) setNotice({ ...result, id: ++noticeIdRef.current });
                              },
                          }
                        : null,
                    lanePicking,
                    laneSteps,
                    whole: wholeControl,
                    orderControl,
                    /**
                     * Copy one message, and say how it went.
                     *
                     * @param {object} message - The message under the pointer.
                     * @returns {Promise<void>} Resolves once the notice is set.
                     */
                    onCopyMessage: async (message) => {
                        const result = await copyMessage({ message });
                        if (result) setNotice({ ...result, id: ++noticeIdRef.current });
                    },
                    // Lanes switched on without a thread to put in them: said in a banner, since the
                    // conversation then shows as one.
                    laneNotice:
                        laneSettings.show && !hasThread
                            ? 'Conversations side by side need a Conversation / thread dimension.'
                            : null,
                    settings,
                    canSelect,
                    onSelect,
                    isMessageSelectable,
                    rect,
                    keyboard,
                    layout: staleLayout,
                    onViewState: handleViewStateRef.current,
                    reloading: null,
                    highlights,
                    notice,
                    // The search box, where a reader can use it: never in an export render, nor where
                    // Sense allows no interaction with the object.
                    search:
                        !isSnapshot(staleLayout) &&
                        interactions?.active !== false &&
                        readTextToolSettings(settings).showSearch
                            ? {
                                  finder: finderRef.current,
                                  initialQuery: queryRef.current,
                                  onQueryChange: handleQueryRef.current,
                              }
                            : null,
                    textSize: {
                        initialPick: sizePickRef.current,
                        onPickChange: handleSizePickRef.current,
                    },
                };
                lastViewRef.current = view;
                render(element, ChatLog, view);
                return undefined;
            }, [
                element,
                staleLayout,
                liveLayout,
                page,
                fetchError,
                progress,
                // theme.name(), not theme: the theme object identity is stable
                // across an app theme switch, so depending on it never re-renders.
                theme?.name?.(),
                rect?.width,
                rect?.height,
                keyboard?.active,
                keyboard?.enabled,
                interactions,
                selections,
                highlightResult,
                companionVersion,
                notice,
                // State the object holds itself. Without these the render runs only when the engine
                // says something changed, and a button that changes nothing else — the whole
                // conversations toggle, the lane stepper — does nothing at all.
                wholePicked,
                orderPicked,
                widenedVersion,
                pickedLanes,
                laneOffset,
                exportAsk,
            ]);

            // Let go of the widened cube when the object leaves the sheet. Its own effect, because
            // it belongs to the app handle rather than to the element the view renders into.
            useEffect(() => {
                /**
                 * Release the widened cube and stop listening to it.
                 *
                 * @returns {void}
                 */
                return () => {
                    wholeRef.current.signature = '';
                    detachWidened();
                };
            }, [app]);

            // Tear the root down when the object is removed from the sheet.
            useEffect(() => {
                /**
                 * Unmount the React root when the object leaves the sheet.
                 *
                 * @returns {void}
                 */
                return () => {
                    if (element) destroy(element);
                };
            }, [element]);
        },
    };
}
