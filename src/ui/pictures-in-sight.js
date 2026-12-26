/**
 * Waits for the pictures that can be seen, before Sense takes a picture of the object.
 *
 * For its own downloads Sense draws the object again, and photographs it as soon as nebula says that the drawing is
 * finished. The browser asks for the pictures in it only once it is drawn, so a photo in a message was missing in most
 * of the files (GOTCHAS 73).
 */

/**
 * The longest to wait, in milliseconds.
 *
 * Sense's printing service gives up after 10 seconds unless it is set up otherwise, and the reader then gets an error
 * and no file at all. Where the server cannot reach the site of a picture, every download takes this much longer.
 */
const LIMIT_MS = 2000;

/**
 * Wait for the next frame.
 *
 * @returns {Promise<void>} Resolves when the browser is about to draw it.
 */
function nextFrame() {
    return new Promise((resolve) => {
        requestAnimationFrame(() => resolve());
    });
}

/**
 * Find the pictures that can be seen.
 *
 * Only those: an avatar out of sight is not loaded until it is scrolled to, which never happens here.
 *
 * @param {HTMLElement} element - The object's element.
 * @returns {Array<HTMLImageElement>} The pictures inside both the object and the window, also partly. One that has not
 *     loaded yet may have no size, but it has a place. One that is not drawn at all has none.
 */
function picturesInSight(element) {
    const box = element.getBoundingClientRect();
    const top = Math.max(box.top, 0);
    const left = Math.max(box.left, 0);
    const bottom = Math.min(box.bottom, window.innerHeight);
    const right = Math.min(box.right, window.innerWidth);
    return [...element.querySelectorAll('img')].filter((image) =>
        [...image.getClientRects()].some(
            (rect) =>
                rect.bottom >= top && rect.top <= bottom && rect.right >= left && rect.left <= right
        )
    );
}

/**
 * Wait until every picture that can be seen has loaded, or cannot be loaded.
 *
 * @param {HTMLElement} element - The object's element. The object is drawn in the next frame at the latest.
 * @param {function(): boolean} isLate - Whether to stop looking for more.
 * @returns {Promise<void>} Resolves when no picture in sight is left to wait for.
 */
async function loadInSight(element, isLate) {
    const waitedFor = new Set();
    while (!isLate()) {
        // The object is drawn in the first frame, and a table is fitted to a picture that has loaded in it. Both decide
        // which pictures can be seen, and that shows in the second one.
        await nextFrame();
        await nextFrame();
        const pictures = picturesInSight(element).filter((image) => !waitedFor.has(image));
        if (pictures.length === 0) return;
        for (const image of pictures) waitedFor.add(image);
        // Decoded, not only loaded: a browser may draw a large picture later than what is around it.
        await Promise.all(pictures.map((image) => image.decode?.().catch(() => undefined)));
    }
}

/**
 * Wait until the pictures that can be seen are there, or until it is too long to wait.
 *
 * @param {HTMLElement} element - The object's element. The object is drawn in the next frame at the latest.
 * @param {number} [limitMs] - The longest to wait.
 * @returns {Promise<void>} Never rejects.
 */
export async function waitForPictures(element, limitMs = LIMIT_MS) {
    let late = false;
    let timer = null;
    const timeUp = new Promise((resolve) => {
        timer = setTimeout(() => {
            late = true;
            resolve();
        }, limitMs);
    });
    await Promise.race([loadInSight(element, () => late), timeUp]);
    clearTimeout(timer);
}
