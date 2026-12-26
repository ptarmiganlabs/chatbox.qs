/**
 * The renderer adapter seam.
 *
 * This is the only module that knows what the presentation layer is. Everything
 * below it (normalize, paging, the qix readers) deals in the domain model;
 * everything above it deals in layout. Swapping the bubble implementation — or
 * the list virtualizer, or dropping in a component kit — is a rewrite of this
 * file rather than of the extension.
 *
 * Message bodies are rendered as React children, never as HTML. Every chat-ish
 * Sense extension published so far interpolates cell text straight into the
 * DOM; since an extension runs on the hub's own origin inside the user's
 * session, that is a session-stealing XSS vector rather than a style choice.
 */
import { formatRecipients } from '../chat/recipients';
import { formatCount } from '../util/format';
import BubbleBody, { InTabOrder } from './BubbleBody';
import { routeClick } from './click-route';
import HighlightedText from './HighlightedText';
import KindChips from './KindChips';
import styles from './chat.module.css';
import { ICONS, Icon } from './controls';

/**
 * Initials for an avatar fallback.
 *
 * @param {string} label - The participant's display name.
 * @returns {string} One or two uppercase initials.
 */
export function initials(label) {
    const parts = String(label || '?')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Render one message row.
 *
 * @param {object} props - Component props.
 * @param {object} props.message - A normalized Message.
 * @param {boolean} props.showAuthor - Whether to show the author header.
 * @param {boolean} props.showAvatar - Whether to render the avatar column.
 * @param {boolean} props.selectable - Whether clicking should act on the message.
 * @param {number} [props.index] - Position in the conversation, for focus management.
 * @param {boolean} [props.focused] - Whether a key gave this message the keyboard: it shows its ring then,
 *   whatever the browser makes of it.
 * @param {boolean} [props.tabbable] - Whether this row is the list's single tab stop.
 * @param {Function} [props.holdRef] - Receives the bubble of the row with the tab stop.
 * @param {boolean} [props.expanded] - Whether this message's detail is open.
 * @param {Function} [props.onSelect] - Click handler receiving the message.
 * @param {Function} [props.onShowDetails] - Opens the detail view, when clicking selects instead.
 * @param {?object} [props.highlights] - This message's highlights, from the conversation highlighter.
 * @param {number} [props.drawn] - How many of them are drawn.
 * @param {function(object): object} [props.describe] - Describes a highlight span.
 * @param {?string} [props.highlightClick] - 'select' while a click on a highlight selects its value,
 *   'locked' while its field is locked, null otherwise.
 * @param {Function} [props.onHighlightClick] - Called with (index, ordinal, toggle) for a click that
 *   selects a highlight's value.
 * @param {?{kind: string, ordinal: number, part?: string}} [props.current] - The current mark in this
 *   message: a highlight in its body, or a search match in the part it names.
 * @param {?object} [props.finds] - This message's search matches: `author`, `recipients` and `body`.
 * @param {?{max: number}} [props.kindChips] - How many of the message's kinds to show as chips above its
 *   text; null to show none.
 * @param {?Function} [props.onCopy] - Copies this message, from a button that appears on hover;
 *     null while the copy button is off, in an export, or in edit mode.
 * @returns {object} The rendered row.
 */
export function MessageRow({
    message,
    index,
    focused,
    tabbable,
    holdRef,
    showAuthor,
    showAvatar,
    selectable,
    expanded,
    onSelect,
    onShowDetails,
    highlights = null,
    drawn,
    describe,
    highlightClick = null,
    onHighlightClick,
    current = null,
    finds = null,
    kindChips = null,
    onCopy = null,
}) {
    /**
     * Find the current mark within one part of the message.
     *
     * @param {string} part - 'author', 'recipients' or 'body'.
     * @returns {?{kind: string, ordinal: number}} The current mark there, or null.
     */
    const currentIn = (part) =>
        current !== null && (current.part ?? 'body') === part
            ? { kind: current.kind, ordinal: current.ordinal }
            : null;
    const own = message.side === 'right';
    const groupSize = message.recipients?.length ?? 0;
    const accent = message.accent || message.author?.color || 'transparent';

    const rowClass = [styles.row, own ? styles.rowOwn : ''].filter(Boolean).join(' ');
    const bubbleClass = [
        styles.bubble,
        own ? styles.bubbleOwn : '',
        message.merged ? styles.bubbleMerged : '',
        // The pointer only where a click on the bubble does something: the Details link, a button
        // with its own pointer, is not a reason to offer the whole bubble (GOTCHAS 56).
        selectable ? styles.selectable : '',
        // A gutter for the copy button, so it never covers the first line of a short message.
        onCopy ? styles.bubbleCopyRoom : '',
        expanded ? styles.bubbleOpen : '',
        focused ? styles.bubbleFocused : '',
        // 'X' excluded and 'A' alternative are both "not currently possible".
        // Native Sense charts grey both; dimming only 'X' left alternative-state
        // values looking fully selectable.
        message.state === 'X' || message.state === 'A' ? styles.dimmed : '',
        // A message the conversation was widened to reach: it is there to give the ones that match
        // their context, and reads as context rather than as an answer.
        message.context ? styles.dimmed : '',
    ]
        .filter(Boolean)
        .join(' ');

    /**
     * Forward a click to the selection handler, unless it was for copying text or a link.
     *
     * @param {object} event - The React mouse event.
     * @returns {void}
     */
    const handleClick = (event) => {
        const route = routeClick(event, highlightClick);
        if (route.kind === 'none') return;
        if (route.kind === 'highlight') {
            onHighlightClick?.(index, route.ordinal, route.toggle);
            return;
        }
        if (selectable) onSelect?.(message);
    };

    /**
     * Activate on Enter or Space, matching button semantics.
     *
     * @param {object} event - The keyboard event.
     * @returns {void}
     */
    const handleKeyDown = (event) => {
        if (!selectable) return;
        // Only when the list is not driving navigation. With roving focus the
        // container owns Enter and Space, and handling them here as well would
        // fire the action twice.
        if (tabbable === undefined && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            onSelect?.(message);
        }
    };

    let avatar = null;
    if (showAvatar) {
        // A reader who clicks the face is pointing at the message beside it, so the picture does
        // what the bubble does — and, like the bubble, offers a click only where one does something.
        // It stays out of the accessibility tree and takes no tab stop: the bubble offers the same
        // action to a keyboard, and two ways in would be two stops per row.
        const onAvatar = selectable ? handleClick : undefined;
        const avatarClass = `${styles.avatar}${onAvatar ? ` ${styles.selectable}` : ''}`;
        if (!showAuthor) {
            avatar = <div className={styles.avatarSpacer} aria-hidden="true" />;
        } else if (message.author?.avatarUrl) {
            avatar = (
                <img
                    className={avatarClass}
                    src={message.author.avatarUrl}
                    alt=""
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    style={{ '--cqs-accent': accent }}
                    onClick={onAvatar}
                />
            );
        } else {
            avatar = (
                <div
                    className={`${avatarClass} ${styles.avatarFallback}`}
                    style={{ '--cqs-accent': accent }}
                    aria-hidden="true"
                    onClick={onAvatar}
                >
                    {initials(message.author?.label)}
                </div>
            );
        }
    }

    return (
        <div
            className={rowClass}
            role="listitem"
            data-row={index}
            style={{ '--cqs-accent': accent }}
        >
            {avatar}
            <div className={styles.bubbleWrap}>
                {showAuthor ? (
                    <div className={styles.author}>
                        <span>
                            <HighlightedText
                                text={message.author?.label}
                                finds={finds?.author}
                                current={currentIn('author')}
                            />
                        </span>
                        {message.recipients?.length ? (
                            <span
                                className={styles.recipients}
                                title={message.recipients.map((r) => r.label).join(', ')}
                            >
                                {/* The arrow is decoration; a screen reader hears "to". */}
                                <span aria-hidden="true"> → </span>
                                <span className={styles.srOnly}> to </span>
                                <HighlightedText
                                    text={formatRecipients(message.recipients, {
                                        partial: message.recipientsPartial,
                                    })}
                                    finds={finds?.recipients}
                                    current={currentIn('recipients')}
                                />
                            </span>
                        ) : null}
                    </div>
                ) : null}
                <div
                    ref={holdRef}
                    className={bubbleClass}
                    onClick={handleClick}
                    onKeyDown={handleKeyDown}
                    data-message-index={index}
                    data-context={message.context ? 'true' : undefined}
                    role={selectable ? 'button' : undefined}
                    // Roving tabindex: only one row in the whole conversation is
                    // reachable by Tab; the rest are reachable by arrow key.
                    // Tabbing through hundreds of messages would otherwise make
                    // the entire sheet unnavigable.
                    tabIndex={tabbable ? 0 : -1}
                    aria-expanded={
                        onShowDetails || expanded !== undefined ? Boolean(expanded) : undefined
                    }
                >
                    {onCopy ? (
                        <button
                            type="button"
                            className={styles.copyMessage}
                            title="Copy this message"
                            aria-label="Copy this message"
                            // Roving with the focus, as Details does beside it: the focused row's
                            // controls are reachable and no others, so tabbing past the conversation
                            // costs the same whether it holds five messages or five thousand.
                            tabIndex={tabbable ? 0 : -1}
                            onClick={(event) => {
                                // A click on it is never a click on the message.
                                event.stopPropagation();
                                onCopy(message);
                            }}
                        >
                            <Icon paths={ICONS.copy} />
                        </button>
                    ) : null}
                    {kindChips && message.kinds?.length ? (
                        <KindChips
                            kinds={message.kinds}
                            max={kindChips.max}
                            capped={message.kindsCapped}
                        />
                    ) : null}
                    {message.body ? (
                        // Its links, and code that scrolls, rove as the buttons do.
                        <InTabOrder value={tabbable}>
                            <BubbleBody
                                body={message.body}
                                format={message.bodyFormat}
                                highlights={highlights}
                                drawn={drawn}
                                describe={describe}
                                current={currentIn('body')}
                                finds={finds}
                            />
                        </InTabOrder>
                    ) : message.merged ? (
                        <div className={styles.bodyMissing}>
                            {formatCount(message.rowCount)} messages share this Message ID, so{' '}
                            <code>Only()</code> returns nothing. Use a unique id, or{' '}
                            <code>Concat()</code> to show them together.
                        </div>
                    ) : (
                        <div className={styles.body} />
                    )}
                    {message.tsText ||
                    message.badge ||
                    message.merged ||
                    message.idConflict ||
                    groupSize > 1 ||
                    onShowDetails ? (
                        <div className={styles.meta}>
                            {message.tsText ? <span>{message.tsText}</span> : null}
                            {message.badge ? (
                                <span className={styles.badge}>{message.badge}</span>
                            ) : null}
                            {groupSize > 1 ? (
                                <span className={styles.badge}>
                                    {formatCount(groupSize)} recipients
                                </span>
                            ) : null}
                            {message.merged ? (
                                <span className={styles.badge} title="Message ID is not unique">
                                    merged
                                </span>
                            ) : null}
                            {message.idConflict ? (
                                <span
                                    className={styles.badge}
                                    title="A different message has the same Message ID"
                                >
                                    shared id
                                </span>
                            ) : null}
                            {onShowDetails ? (
                                <button
                                    type="button"
                                    className={styles.detailsLink}
                                    aria-expanded={Boolean(expanded)}
                                    // The conversation contributes the focused row's controls and
                                    // nothing else, so the stops it costs do not grow with the
                                    // messages: a virtualized list draws twenty rows, and twenty
                                    // Details buttons were twenty presses to tab past.
                                    tabIndex={tabbable ? 0 : -1}
                                    onClick={(event) => {
                                        // The bubble itself is bound to selection.
                                        event.stopPropagation();
                                        onShowDetails(message);
                                    }}
                                >
                                    {expanded ? 'Hide details' : 'Details'}
                                </button>
                            ) : null}
                        </div>
                    ) : null}
                </div>
            </div>
        </div>
    );
}

export default MessageRow;
