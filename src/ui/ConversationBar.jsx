/**
 * The bar above the conversation: what the highlights come to, their legend, and the controls.
 *
 * The controls are grouped into pills — the find box, the keywords, the conversations side by side,
 * and the view. The tint behind a group, rather than a border on each control, is what says where one
 * group ends and the next begins, and it is the only thing that reads on a light and a dark theme
 * without a second rule. A reader who mistakes one group for another has been failed by the toolbar,
 * not by their attention: the find box steps up and down, and the keywords left and right.
 *
 * It takes no room of its own when it has nothing to say. The legend lists the categories with their
 * counts, and scrolls when it is taller than a few lines rather than squeezing the conversation.
 *
 * Category names and values are field data, and reach the DOM as React children and attributes only.
 */
import { ORDERS } from '../chat/order';
import { categoryClickHint } from '../highlight/click-selection';
import { entrySummary } from '../highlight/legend';
import { fontSizeLabel } from '../highlight/settings';
import { formatCount } from '../util/format';
import { ICONS, ToolButton, tooltip } from './controls';
import styles from './chat.module.css';

/**
 * Render one legend entry: a toggle button while clicking selects its category, a list item otherwise.
 *
 * @param {object} props - Component props.
 * @param {object} props.entry - From `legendEntries`.
 * @param {?object} [props.picking] - How chips select: `locked`, `field`, `selectedCount`, `tabbable`
 *     and `onPick(entry, toggle)`; null while they do not.
 * @returns {object} The rendered chip.
 */
function LegendChip({ entry, picking = null }) {
    const content = (
        <>
            <span
                className={styles.swatch}
                style={{ '--cqs-chip-color': entry.color }}
                aria-hidden="true"
            />
            <span>{entry.label}</span>
            <span className={styles.chipCount}>{formatCount(entry.count)}</span>
        </>
    );
    const shared = {
        className: styles.chip,
        'data-empty': entry.empty ? 'true' : undefined,
        'data-none': entry.name === null ? 'true' : undefined,
    };
    // "No category" has no value behind it to select.
    if (picking === null || entry.elemNumber < 0) {
        return (
            <span
                {...shared}
                role={picking === null ? 'listitem' : undefined}
                title={entrySummary(entry)}
            >
                {content}
            </span>
        );
    }
    return (
        <button
            {...shared}
            type="button"
            aria-pressed={entry.selected}
            disabled={picking.locked}
            tabIndex={picking.tabbable ? 0 : -1}
            title={`${entrySummary(entry)}\n${categoryClickHint(entry, picking)}`}
            onClick={(event) => picking.onPick(entry, Boolean(event.ctrlKey || event.metaKey))}
        >
            {content}
        </button>
    );
}

/**
 * Key a legend entry, keeping "No category" apart from a category of any name.
 *
 * @param {{name: ?string}} entry - The entry.
 * @returns {string} A key unique within the legend.
 */
function entryKey(entry) {
    return entry.name === null ? 'none' : `category:${entry.name}`;
}

/**
 * Render a pair of step buttons.
 *
 * @param {object} props - Component props.
 * @param {string} props.noun - What is stepped through, for the buttons' names.
 * @param {string} props.what - The same in a reader's words, for the buttons' tooltips.
 * @param {string[]} props.back - The icon for the previous one, from `ICONS`.
 * @param {string[]} props.forward - The icon for the next one, from `ICONS`.
 * @param {boolean} props.canStep - Whether there is anything to step to.
 * @param {boolean} props.tabbable - Whether the buttons take the object's tab stop.
 * @param {?string} [props.backKeys] - The keys for the previous one.
 * @param {?string} [props.forwardKeys] - The keys for the next one.
 * @param {Function} props.onStep - Takes 1 for the next, -1 for the previous.
 * @returns {object} The rendered buttons.
 */
function Steps({
    noun,
    what,
    back,
    forward,
    canStep,
    tabbable,
    backKeys = undefined,
    forwardKeys = undefined,
    onStep,
}) {
    const nothing = `There is no ${what} to go to`;
    return (
        <>
            <ToolButton
                className={styles.step}
                label={`Previous ${noun}`}
                hint={canStep ? `Goes back to the ${what} before this one` : nothing}
                paths={back}
                disabled={!canStep}
                tabbable={tabbable}
                keyShortcuts={backKeys}
                onClick={() => onStep(-1)}
            />
            <ToolButton
                className={styles.step}
                label={`Next ${noun}`}
                hint={canStep ? `Goes on to the ${what} after this one` : nothing}
                paths={forward}
                disabled={!canStep}
                tabbable={tabbable}
                keyShortcuts={forwardKeys}
                onClick={() => onStep(1)}
            />
        </>
    );
}

/** What the search box does and the keys it answers to. */
const SEARCH_TOOLTIP = tooltip(
    'Search messages',
    'Finds text in the messages shown, and selects nothing.\nEnter: next match. Shift+Enter: previous match. Escape: clear.',
    'Ctrl+F'
);

/** What the conversation counter counts, and how to choose for oneself. */
const LANES_TOOLTIP =
    'Which conversations are shown, and how many there are. The most recently active come first.\nSelect conversations to choose which are shown.';

/** What the text size control does. */
const TEXT_SIZE_TOOLTIP = tooltip(
    'Text size',
    'How large the messages are drawn. Only for you: nothing is saved.\nFollow density picks a size to suit the space.'
);

/**
 * Say what a click on the whole-conversations toggle does now.
 *
 * @param {{on: boolean}} whole - The toggle.
 * @returns {string} The tooltip's second line.
 */
function wholeHint({ on }) {
    return on
        ? 'On: messages outside the selection are shown too, dimmed. Click to show only the ones matching it.'
        : 'Shows the rest of each conversation around the messages matching the selection, dimmed.';
}

/**
 * Say what a click on the message order button does now.
 *
 * @param {{order: string}} order - The button's state.
 * @returns {string} The tooltip's second line.
 */
function orderHint({ order }) {
    return order === ORDERS.NEWEST
        ? 'On: the newest message is at the top. Click to put the oldest there.'
        : 'Puts the newest message at the top. Now the oldest is.';
}

/**
 * Render the bar above the conversation.
 *
 * @param {object} props - Component props.
 * @param {?{text: string, level: string}} [props.info] - The highlight summary, when it is shown here.
 * @param {?{text: string, level: string}} [props.widened] - What a widened conversation is showing.
 *     It sits under the highlight summary rather than in its place: the two are wanted together,
 *     since a keyword selected is exactly when a reader asks why the other messages are there.
 * @param {Array<object>} [props.entries] - The legend's entries; none hides the legend.
 * @param {boolean} [props.tabbable] - Whether anything in the object may have a tab stop.
 * @param {?object} [props.picking] - How chips select a category; null while they do not.
 * @param {?object} [props.find] - The find box: `query`, `inputRef`, `tabbable`, `counter`, `canStep`,
 *     `onChange(query)`, `onKeyDown(event)` and `onStep(direction)`; null to leave it out.
 * @param {?object} [props.keywords] - The keyword group: `counter`, `canStep`, `tabbable`, `swatch`
 *     and `onStep(direction)`; null to leave it out.
 * @param {?object} [props.lanes] - The conversation stepper: `label`, `canPrevious`, `canNext`,
 *     `tabbable` and `onStep(direction)`; null to leave it out.
 * @param {?object} [props.view] - The view group: `showSize`, `fontSize`, `sizes`, `tabbable`,
 *     `onPickFontSize(size)`, `whole` for the whole-conversations toggle when there is one, and
 *     `order` for the message order button: `order` ('oldest' or 'newest') and `onToggle()`.
 * @returns {?object} The rendered bar, or null when it has nothing to show.
 */
export function ConversationBar({
    info = null,
    widened = null,
    entries = [],
    tabbable = true,
    picking = null,
    find = null,
    keywords = null,
    lanes = null,
    view = null,
}) {
    const hasActions = find !== null || keywords !== null || lanes !== null || view !== null;
    if (!info && !hasActions && entries.length === 0) return null;
    const lines = [info, widened].filter(Boolean);
    return (
        <div className={styles.bar}>
            {info || hasActions ? (
                <div className={styles.toolStrip}>
                    {lines.length > 0 ? (
                        <div className={styles.summaries}>
                            {lines.map((line) => (
                                <p
                                    key={line.text}
                                    className={styles.summary}
                                    title={line.text}
                                    data-level={line.level}
                                >
                                    {line.text}
                                </p>
                            ))}
                        </div>
                    ) : null}
                    {hasActions ? (
                        <div className={styles.actions}>
                            {find ? (
                                <div className={`${styles.group} ${styles.findBox}`} role="search">
                                    <input
                                        ref={find.inputRef}
                                        type="search"
                                        className={styles.search}
                                        placeholder="Search messages"
                                        title={SEARCH_TOOLTIP}
                                        aria-label="Search messages"
                                        autoComplete="off"
                                        spellCheck={false}
                                        value={find.query}
                                        tabIndex={find.tabbable ? 0 : -1}
                                        onChange={(event) => find.onChange(event.target.value)}
                                        onKeyDown={find.onKeyDown}
                                    />
                                    <span
                                        className={styles.counter}
                                        role="status"
                                        title="How many places the search text was found, and which one you are at"
                                    >
                                        {find.counter}
                                    </span>
                                    <Steps
                                        noun="match"
                                        what="search match"
                                        back={ICONS.up}
                                        forward={ICONS.down}
                                        canStep={find.canStep}
                                        tabbable={find.tabbable}
                                        backKeys="Shift+F3"
                                        forwardKeys="F3"
                                        onStep={find.onStep}
                                    />
                                </div>
                            ) : null}
                            {keywords ? (
                                <div
                                    className={`${styles.group} ${styles.keywordSteps}`}
                                    role="group"
                                    aria-label="Keywords"
                                    title="How many highlighted keywords there are, and which one you are at"
                                >
                                    <span
                                        className={styles.keywordSwatch}
                                        style={keywords.swatch ?? undefined}
                                        aria-hidden="true"
                                    />
                                    <span className={styles.counter} role="status">
                                        {keywords.counter}
                                    </span>
                                    <Steps
                                        noun="keyword"
                                        what="highlighted keyword"
                                        back={ICONS.left}
                                        forward={ICONS.right}
                                        canStep={keywords.canStep}
                                        tabbable={keywords.tabbable}
                                        backKeys="Alt+Up"
                                        forwardKeys="Alt+Down"
                                        onStep={keywords.onStep}
                                    />
                                </div>
                            ) : null}
                            {lanes ? (
                                <div
                                    className={`${styles.group} ${styles.laneSteps}`}
                                    role="group"
                                    aria-label="Conversations shown"
                                    title={LANES_TOOLTIP}
                                >
                                    <ToolButton
                                        className={styles.step}
                                        label="Previous conversations"
                                        hint={
                                            lanes.canPrevious
                                                ? 'Shows the ones with more recent activity'
                                                : 'The most recently active are already shown'
                                        }
                                        paths={ICONS.left}
                                        disabled={!lanes.canPrevious}
                                        tabbable={lanes.tabbable}
                                        onClick={() => lanes.onStep(-1)}
                                    />
                                    <span className={styles.counter} role="status">
                                        {lanes.label}
                                    </span>
                                    <ToolButton
                                        className={styles.step}
                                        label="Next conversations"
                                        hint={
                                            lanes.canNext
                                                ? 'Shows the ones with less recent activity'
                                                : 'The least recently active are already shown'
                                        }
                                        paths={ICONS.right}
                                        disabled={!lanes.canNext}
                                        tabbable={lanes.tabbable}
                                        onClick={() => lanes.onStep(1)}
                                    />
                                </div>
                            ) : null}
                            {view ? (
                                <div className={styles.group}>
                                    {view.whole ? (
                                        <ToolButton
                                            className={styles.toggle}
                                            label={
                                                view.whole.disabled
                                                    ? view.whole.reason
                                                    : 'Show whole conversations'
                                            }
                                            hint={view.whole.disabled ? '' : wholeHint(view.whole)}
                                            paths={ICONS.whole}
                                            pressed={view.whole.on}
                                            disabled={view.whole.disabled}
                                            tabbable={view.tabbable}
                                            onClick={view.whole.onToggle}
                                        />
                                    ) : null}
                                    {view.order ? (
                                        <ToolButton
                                            className={styles.toggle}
                                            label={
                                                view.order.disabled
                                                    ? view.order.reason
                                                    : 'Show newest first'
                                            }
                                            hint={view.order.disabled ? '' : orderHint(view.order)}
                                            paths={ICONS.newestFirst}
                                            pressed={view.order.order === ORDERS.NEWEST}
                                            disabled={view.order.disabled}
                                            tabbable={view.tabbable}
                                            onClick={view.order.onToggle}
                                        />
                                    ) : null}
                                    {view.showSize === false ? null : (
                                        <select
                                            className={styles.fontSize}
                                            title={TEXT_SIZE_TOOLTIP}
                                            aria-label="Text size"
                                            value={String(view.fontSize)}
                                            tabIndex={view.tabbable ? 0 : -1}
                                            onChange={(event) =>
                                                view.onPickFontSize(Number(event.target.value))
                                            }
                                        >
                                            {view.sizes.map((size) => (
                                                <option key={size} value={String(size)}>
                                                    {fontSizeLabel(size)}
                                                </option>
                                            ))}
                                        </select>
                                    )}
                                </div>
                            ) : null}
                        </div>
                    ) : null}
                </div>
            ) : null}
            {entries.length ? (
                // Buttons cannot be list items, so a legend of toggle buttons is a group.
                <div
                    className={styles.legend}
                    role={picking ? 'group' : 'list'}
                    aria-label="Categories"
                    // A tall one scrolls, and Chrome makes a tab stop of what scrolls.
                    tabIndex={tabbable ? undefined : -1}
                >
                    {entries.map((entry) => (
                        <LegendChip key={entryKey(entry)} entry={entry} picking={picking} />
                    ))}
                </div>
            ) : null}
        </div>
    );
}

export default ConversationBar;
