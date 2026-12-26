/**
 * Scrolling the conversation to a message or a mark, without scrolling anything around it.
 *
 * `element.scrollIntoView` scrolls every scrollable ancestor, and in Qlik Sense that includes the sheet,
 * so the list sets its own `scrollTop` instead. A message's place can move once the messages around it
 * are measured, so the position is corrected over a few animation frames, until it stays put; a newer
 * scroll cancels the corrections of an older one.
 *
 * `scrollToElement` and `isInView` are ported from textview.qs `src/render/scroll.js` at df84a5e.
 */

/** The latest scroll per container; corrections for any other scroll stop. */
const latest = new WeakMap();

/** How many animation frames a scroll may spend correcting itself. */
const CORRECTION_FRAMES = 6;

/**
 * Scroll a container so that an element inside it sits a third of the way down.
 *
 * @param {HTMLElement} container - The scrolling element.
 * @param {HTMLElement} element - The element to bring into view.
 * @param {object} [options] - Options.
 * @param {number} [options.position] - Where the element should end up, as a fraction of the
 *     container's height.
 * @returns {void}
 */
export function scrollToElement(container, element, { position = 1 / 3 } = {}) {
    const token = {};
    latest.set(container, token);
    const view = container.ownerDocument?.defaultView;
    let frames = CORRECTION_FRAMES;

    /**
     * Move the element to its place, and check again on the next frame if it moved.
     *
     * @returns {void}
     */
    const place = () => {
        if (latest.get(container) !== token) return;
        const offset = element.getBoundingClientRect().top - container.getBoundingClientRect().top;
        const delta = offset - container.clientHeight * position;
        if (Math.abs(delta) < 1) return;
        const before = container.scrollTop;
        container.scrollTop = before + delta;
        frames -= 1;
        // Stop at either end of the text, where the container cannot scroll any further.
        if (container.scrollTop === before || frames === 0) return;
        if (typeof view?.requestAnimationFrame === 'function') view.requestAnimationFrame(place);
    };
    place();
}

/**
 * Scroll a container no further than it takes to have an element inside it in view.
 *
 * @param {HTMLElement} container - The scrolling element.
 * @param {HTMLElement} element - The element; its top is shown when it is taller than the container.
 * @returns {void}
 */
export function keepInView(container, element) {
    // A scroll that is still correcting itself is over.
    latest.delete(container);
    const top = container.getBoundingClientRect().top;
    const box = element.getBoundingClientRect();
    const above = box.top - top;
    const below = box.bottom - (top + container.clientHeight);
    if (above < 0) container.scrollTop += above;
    else if (below > 0) container.scrollTop += Math.min(above, below);
}

/**
 * Tell whether any of an element is in view inside a container.
 *
 * @param {HTMLElement} container - The scrolling element.
 * @param {HTMLElement} element - The element.
 * @returns {boolean} True when some of its height is within the container.
 */
export function isPartlyInView(container, element) {
    const { top } = container.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return box.bottom >= top && box.top <= top + container.clientHeight;
}

/**
 * Tell whether an element is fully in view inside a container.
 *
 * @param {HTMLElement} container - The scrolling element.
 * @param {HTMLElement} element - The element.
 * @param {object} [options] - Options.
 * @param {number} [options.inset] - Pixels on the left covered by something stuck there.
 * @returns {boolean} True when the element lies within the container's visible area.
 */
export function isInView(container, element, { inset = 0 } = {}) {
    const box = container.getBoundingClientRect();
    const target = element.getBoundingClientRect();
    return (
        target.top >= box.top &&
        target.bottom <= box.top + container.clientHeight &&
        target.left >= box.left + inset &&
        target.right <= box.left + container.clientWidth
    );
}
