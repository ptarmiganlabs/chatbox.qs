/**
 * Keep the scrollbar of a wide code block from covering what is below it, in Safari.
 *
 * With `overflow-x: auto`, a browser finds out whether a block needs a scrollbar when it lays the block out.
 * Inside a flex box or a grid, where every message is, Safari then adds the bar, or takes it away, only after it
 * has placed everything around the block. So the bar covered the time and the Details link of a message, or left
 * a gap where it had been, until something had the message laid out again (GOTCHAS 74). A bar that the style asks
 * for is there from the start, in every browser.
 *
 * Whoever draws a block is told whether it scrolls, since only one that does is worth a stop for the keyboard.
 */

/** The code blocks that are new, or have another size, to be looked at in the next frame. */
const changed = new Set();

/** Who is told whether a block scrolls, by block. */
const listeners = new Map();

/** The browser's observer of their sizes: one for all of them, so that they are looked at together. */
let observer = null;

let frame = null;

/**
 * Ask for a scrollbar in the style of each changed code block with a line that is too long.
 *
 * @returns {void}
 */
function settle() {
    frame = null;
    const blocks = [...changed];
    changed.clear();
    // All are looked at before one is changed: hundreds of them are then laid out once, not hundreds of times.
    const wide = new Set(blocks.filter((block) => block.scrollWidth > block.clientWidth));
    const freed = blocks.filter((block) => block.style.overflowX && !wide.has(block));
    for (const block of blocks) listeners.get(block)?.(wide.has(block));
    for (const block of wide) block.style.overflowX = 'scroll';
    if (!freed.length) return;
    // Its bar would go too late as well, with `auto`. So it goes first, and the browser decides again after that:
    // with `hidden` for good, code that became too wide without a change of size would be out of reach.
    for (const block of freed) block.style.overflowX = 'hidden';
    freed[0].getBoundingClientRect();
    for (const block of freed) block.style.overflowX = '';
}

/**
 * Keep the scrollbar of a code block clear of what is below it, for as long as the block is there.
 *
 * @param {Element} block - The code block, in the page.
 * @param {function(boolean): void} [onScrolls] - Told whether the block scrolls, each time it is looked at.
 * @returns {function(): void} Stops it.
 */
export function keepScrollbarClear(block, onScrolls) {
    observer ??= new ResizeObserver((entries) => {
        for (const { target } of entries) changed.add(target);
        // Not right here: a browser reports it as an error when what is observed is resized in the observer's call.
        frame ??= requestAnimationFrame(settle);
    });
    // It tells the size once at the start, and then each time it is another. The bar itself does not count.
    if (onScrolls) listeners.set(block, onScrolls);
    observer.observe(block);
    return () => {
        observer.unobserve(block);
        changed.delete(block);
        listeners.delete(block);
    };
}
