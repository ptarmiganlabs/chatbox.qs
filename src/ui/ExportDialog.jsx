/**
 * The export dialog: which conversation, how much of it, in which format, and how.
 *
 * Opened from the object's context menu, inside the object. With conversations side by side it asks
 * whether to export the one right-clicked or every one shown, preselecting the one right-clicked. Once the
 * reader has scrolled it asks whether to export every message or start at the first one on screen; then
 * PDF, PNG or HTML, and for a PNG whether it is cut into 16:9 slides or drawn as one tall image, and
 * whether its background is transparent. The title block is on by default and can be left out, for a
 * slide that has a title of its own.
 *
 * Every message is what it offers first each time, whatever the last export held: a part of a conversation
 * is only ever exported by someone who has just asked for it.
 *
 * Keys pressed in it stay in it: the conversation underneath moves its focus on the arrow keys.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { formatCount } from '../util/format';
import styles from './chat.module.css';

/** What the dialog offers first, before the reader has chosen anything. */
export const EXPORT_DEFAULTS = Object.freeze({
    format: 'pdf',
    shape: 'slides',
    transparent: false,
    title: true,
});

/** What each format does, said under the choice. */
const FORMAT_HINTS = {
    pdf: 'Opens the print dialog: choose Save as PDF there.',
    png: {
        slides: 'Images sized for a 16:9 slide. A long conversation becomes several, saved as a zip.',
        tall: 'One tall image. A very long conversation becomes several, saved as a zip.',
    },
    html: 'One file that opens in any browser.',
};

/**
 * Say what a format will do.
 *
 * @param {string} format - 'pdf', 'png' or 'html'.
 * @param {string} shape - For a PNG, 'slides' or 'tall'.
 * @returns {string} The hint.
 */
export function formatHint(format, shape) {
    if (format === 'png') return FORMAT_HINTS.png[shape] ?? FORMAT_HINTS.png.slides;
    return FORMAT_HINTS[format] ?? FORMAT_HINTS.pdf;
}

/**
 * Add up how many messages an export would hold.
 *
 * @param {Array<{all: number, fromPlace: number}>} counts - The counts of the conversations in it.
 * @returns {{all: number, fromPlace: number}} Every message, and the ones from the reader's place on.
 */
function totalOf(counts) {
    return counts.reduce(
        (sum, each) => ({
            all: sum.all + each.all,
            fromPlace: sum.fromPlace + each.fromPlace,
        }),
        { all: 0, fromPlace: 0 }
    );
}

/**
 * Render the export dialog.
 *
 * @param {object} props - Component props.
 * @param {?Array<{label: string, count: number}>} [props.lanes] - The conversations shown side by side;
 *     null for one conversation.
 * @param {?number} [props.lane] - The lane right-clicked, or null when the click was not in one.
 * @param {Array<{all: number, fromPlace: number}>} [props.counts] - How many messages there are, and how many
 *     from the first one on screen on: an entry per lane, or one for one conversation.
 * @param {object} [props.initial] - The choices to start from: the last export's, or the defaults.
 * @param {Function} props.onCancel - Closes the dialog.
 * @param {function(object, function(number, number): void): Promise<void>} props.onExport - Runs the
 *     export with the choice (`format`, `lane`, `range`, `title`, `shape`, `transparent`) and a progress
 *     callback.
 * @returns {object} The dialog.
 */
export function ExportDialog({
    lanes = null,
    lane = null,
    counts = [],
    initial = EXPORT_DEFAULTS,
    onCancel,
    onExport,
}) {
    const several = Array.isArray(lanes) && lanes.length > 1;
    const clicked =
        several && Number.isInteger(lane) && lane >= 0 && lane < lanes.length ? lane : null;
    const [scope, setScope] = useState(clicked !== null ? 'lane' : 'all');
    const [range, setRange] = useState('all');
    const [format, setFormat] = useState(initial.format ?? EXPORT_DEFAULTS.format);
    const [shape, setShape] = useState(initial.shape ?? EXPORT_DEFAULTS.shape);
    const [transparent, setTransparent] = useState(Boolean(initial.transparent));
    const [title, setTitle] = useState(initial.title !== false);
    const [busy, setBusy] = useState(null);
    const firstRef = useRef(null);
    // The control in focus, to tell when a render takes it away.
    const focusedRef = useRef(null);
    const id = useId();

    const one = clicked !== null && scope === 'lane';
    const total = totalOf(one ? counts.slice(clicked, clicked + 1) : counts);
    // Asked only where the answers differ. At the top they are the same export; and a lane whose messages all
    // lie above the row the reader is at, with linked lanes, has none to start from.
    const partway = total.fromPlace > 0 && total.fromPlace < total.all;

    useEffect(() => {
        firstRef.current?.focus({ preventScroll: true });
    }, []);

    // New messages can leave nothing to choose between. A choice that goes while it has focus drops the focus
    // on the page, where Escape no longer reaches the dialog, so the first choice left takes it.
    useLayoutEffect(() => {
        if (focusedRef.current?.isConnected === false)
            firstRef.current?.focus({ preventScroll: true });
    });

    /**
     * Run the export with what is chosen.
     *
     * @param {object} event - The form's submit event.
     * @returns {Promise<void>} Resolves once the export has run.
     */
    const submit = async (event) => {
        event.preventDefault();
        if (busy) return;
        setBusy('Exporting…');
        // One conversation on a board is exported as itself, under its own name.
        let chosen = null;
        if (several) chosen = scope === 'lane' ? clicked : null;
        else if (Array.isArray(lanes) && lanes.length === 1) chosen = 0;
        await onExport(
            {
                format,
                lane: chosen,
                range: partway ? range : 'all',
                title,
                shape,
                transparent,
            },
            (index, count) =>
                setBusy(
                    count > 1
                        ? `Drawing image ${formatCount(index)} of ${formatCount(count)}…`
                        : 'Exporting…'
                )
        );
    };

    /**
     * Keep keys in the dialog, and close it on Escape.
     *
     * @param {object} event - The keyboard event.
     * @returns {void}
     */
    const onKeyDown = (event) => {
        event.stopPropagation();
        if ((event.key === 'Escape' || event.key === 'Esc') && !busy) {
            event.preventDefault();
            onCancel();
        }
    };

    /**
     * Render one radio button of a group.
     *
     * @param {string} name - The group.
     * @param {string} value - This button's value.
     * @param {string} current - The group's value now.
     * @param {function(string): void} set - Sets the group's value.
     * @param {*} label - What the button says.
     * @param {?object} [ref] - Receives the input, for the one focused first.
     * @returns {object} The button.
     */
    const radio = (name, value, current, set, label, ref) => (
        <label className={styles.exportChoice}>
            <input
                ref={ref}
                type="radio"
                name={`${id}-${name}`}
                value={value}
                checked={current === value}
                disabled={Boolean(busy)}
                onChange={() => set(value)}
            />
            <span>{label}</span>
        </label>
    );

    return (
        <div
            className={styles.exportOverlay}
            onFocus={(event) => {
                focusedRef.current = event.target;
            }}
            onBlur={() => {
                focusedRef.current = null;
            }}
            onKeyDown={onKeyDown}
            onPointerDown={(event) => {
                event.stopPropagation();
                if (event.target === event.currentTarget && !busy) onCancel();
            }}
            onContextMenu={(event) => event.stopPropagation()}
        >
            <form
                className={styles.exportDialog}
                role="dialog"
                aria-modal="true"
                aria-labelledby={`${id}-title`}
                onSubmit={submit}
            >
                <h2 id={`${id}-title`} className={styles.exportTitle}>
                    Export conversation
                </h2>
                {several ? (
                    <fieldset className={styles.exportGroup}>
                        <legend>Conversations</legend>
                        {clicked !== null
                            ? radio(
                                  'scope',
                                  'lane',
                                  scope,
                                  setScope,
                                  <>
                                      This one: <strong>{lanes[clicked].label}</strong>
                                  </>,
                                  firstRef
                              )
                            : null}
                        {radio(
                            'scope',
                            'all',
                            scope,
                            setScope,
                            `All ${formatCount(lanes.length)} shown, side by side`,
                            clicked === null ? firstRef : undefined
                        )}
                    </fieldset>
                ) : null}
                {partway ? (
                    <fieldset className={styles.exportGroup}>
                        <legend>Messages</legend>
                        {radio(
                            'range',
                            'all',
                            range,
                            setRange,
                            `All ${formatCount(total.all)}`,
                            several ? undefined : firstRef
                        )}
                        {radio(
                            'range',
                            'place',
                            range,
                            setRange,
                            `From the first one on screen${several && !one ? ' in each' : ''} (${formatCount(total.fromPlace)})`
                        )}
                    </fieldset>
                ) : null}
                <fieldset className={styles.exportGroup}>
                    <legend>Format</legend>
                    <div className={styles.exportSegments}>
                        {[
                            ['pdf', 'PDF'],
                            ['png', 'PNG'],
                            ['html', 'HTML'],
                        ].map(([value, label]) => (
                            <label key={value} className={styles.exportSegment}>
                                <input
                                    ref={
                                        !several && !partway && value === format
                                            ? firstRef
                                            : undefined
                                    }
                                    type="radio"
                                    name={`${id}-format`}
                                    value={value}
                                    checked={format === value}
                                    disabled={Boolean(busy)}
                                    onChange={() => setFormat(value)}
                                />
                                <span>{label}</span>
                            </label>
                        ))}
                    </div>
                    <p className={styles.exportHint}>{formatHint(format, shape)}</p>
                </fieldset>
                {format === 'png' ? (
                    <fieldset className={styles.exportGroup}>
                        <legend>Image</legend>
                        {radio('shape', 'slides', shape, setShape, 'Slide-sized, 16:9')}
                        {radio('shape', 'tall', shape, setShape, 'One tall image')}
                        <label className={styles.exportChoice}>
                            <input
                                type="checkbox"
                                checked={transparent}
                                disabled={Boolean(busy)}
                                onChange={(event) => setTransparent(event.target.checked)}
                            />
                            <span>Transparent background</span>
                        </label>
                    </fieldset>
                ) : null}
                <fieldset className={styles.exportGroup}>
                    <legend>Content</legend>
                    <label className={styles.exportChoice}>
                        <input
                            type="checkbox"
                            checked={title}
                            disabled={Boolean(busy)}
                            onChange={(event) => setTitle(event.target.checked)}
                        />
                        <span>Title with people, dates and counts</span>
                    </label>
                </fieldset>
                <div className={styles.exportActions}>
                    <span className={styles.exportBusy} role="status" aria-live="polite">
                        {busy ?? ''}
                    </span>
                    <button
                        type="button"
                        className={styles.exportButton}
                        disabled={Boolean(busy)}
                        onClick={onCancel}
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        className={`${styles.exportButton} ${styles.exportPrimary}`}
                        disabled={Boolean(busy)}
                    >
                        Export
                    </button>
                </div>
            </form>
        </div>
    );
}

export default ExportDialog;
