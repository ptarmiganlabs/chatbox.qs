import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { waitForPictures } from '../../src/ui/pictures-in-sight';
import { deferred } from '../fakes/engine';

/** Two frames, in which the object is drawn, and a little more. */
const FRAMES = 40;

/** The object: 600 pixels wide and high, in a window that is 1024 by 768. */
let element;
beforeEach(() => {
    vi.useFakeTimers();
    element = document.createElement('div');
    place(element, { top: 0, height: 600, width: 600 });
    document.body.append(element);
});
afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
});

/** Give an element a place in the window. */
function place(node, { top, left = 0, width = 100, height = 100 }) {
    const rect = { top, left, bottom: top + height, right: left + width };
    node.getBoundingClientRect = () => rect;
    node.getClientRects = () => [rect];
}

/** Put a picture in the object. It loads, or fails to, when the test says so. */
function addPicture(where) {
    const image = document.createElement('img');
    const loading = deferred();
    image.decode = vi.fn(() => loading.promise);
    place(image, where);
    element.append(image);
    return { image, ...loading };
}

/** Start to wait. `isOver` tells whether the wait has ended. */
function start() {
    const isOver = vi.fn();
    waitForPictures(element).then(isOver);
    return isOver;
}

describe('waiting for the pictures in sight', () => {
    it('is over at once where there is none', async () => {
        const isOver = start();
        await vi.advanceTimersByTimeAsync(FRAMES);
        expect(isOver).toHaveBeenCalled();
    });

    it('sees a picture that is drawn in the next frame', async () => {
        const isOver = start();
        requestAnimationFrame(() => addPicture({ top: 10 }));
        await vi.advanceTimersByTimeAsync(1000);
        expect(isOver).not.toHaveBeenCalled();
    });

    it('lasts until all of them have loaded', async () => {
        const pictures = [addPicture({ top: 10 }), addPicture({ top: 300 })];
        const isOver = start();
        await vi.advanceTimersByTimeAsync(500);
        pictures[1].resolve();
        await vi.advanceTimersByTimeAsync(500);
        expect(isOver).not.toHaveBeenCalled();
        pictures[0].resolve();
        await vi.advanceTimersByTimeAsync(FRAMES);
        expect(isOver).toHaveBeenCalled();
    });

    it.each([
        [
            'a picture without a size, which it gets when it has loaded',
            { top: 10, height: 0, width: 0 },
        ],
        ['a picture of which only a part is in sight', { top: 590 }],
    ])('counts %s', async (_, where) => {
        addPicture(where);
        const isOver = start();
        await vi.advanceTimersByTimeAsync(1000);
        expect(isOver).not.toHaveBeenCalled();
    });

    it.each([
        ['above the object', { top: -200 }],
        ['below it', { top: 700 }],
        ['beside it', { top: 10, left: 700 }],
    ])('does not count a picture %s', async (_, where) => {
        const { image } = addPicture(where);
        const isOver = start();
        await vi.advanceTimersByTimeAsync(FRAMES);
        expect(isOver).toHaveBeenCalled();
        expect(image.decode).not.toHaveBeenCalled();
    });

    it('does not count a picture outside the window, which the browser may not load', async () => {
        place(element, { top: 0, height: 2000, width: 600 });
        addPicture({ top: 1500 });
        const isOver = start();
        await vi.advanceTimersByTimeAsync(FRAMES);
        expect(isOver).toHaveBeenCalled();
    });

    it('does not count a picture that is not drawn', async () => {
        addPicture({ top: 10 }).image.getClientRects = () => [];
        const isOver = start();
        await vi.advanceTimersByTimeAsync(FRAMES);
        expect(isOver).toHaveBeenCalled();
    });

    it('waits for a picture that comes into sight once another has loaded', async () => {
        const first = addPicture({ top: 10 });
        const second = addPicture({ top: 700 });
        const isOver = start();
        await vi.advanceTimersByTimeAsync(FRAMES);
        // The table around the first picture is fitted to it, one frame after it has loaded.
        first.resolve();
        requestAnimationFrame(() => place(second.image, { top: 500 }));
        await vi.advanceTimersByTimeAsync(1000);
        expect(isOver).not.toHaveBeenCalled();
        second.resolve();
        await vi.advanceTimersByTimeAsync(FRAMES);
        expect(isOver).toHaveBeenCalled();
    });

    it('goes on without a picture that cannot be loaded', async () => {
        const gone = addPicture({ top: 10 });
        const isOver = start();
        await vi.advanceTimersByTimeAsync(FRAMES);
        gone.reject(new Error('cannot be decoded'));
        await vi.advanceTimersByTimeAsync(FRAMES);
        expect(isOver).toHaveBeenCalled();
    });

    it('gives up after two seconds, before the server gives up on the download', async () => {
        const slow = addPicture({ top: 10 });
        const isOver = start();
        await vi.advanceTimersByTimeAsync(1990);
        expect(isOver).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(20);
        expect(isOver).toHaveBeenCalled();
        // And it stays that way: nobody waits for the next one any more.
        const next = addPicture({ top: 200 });
        slow.resolve();
        await vi.advanceTimersByTimeAsync(1000);
        expect(next.image.decode).not.toHaveBeenCalled();
    });

    it('gives up where the browser draws no frames, as in a tab in the background', async () => {
        vi.stubGlobal('requestAnimationFrame', () => 0);
        const isOver = start();
        await vi.advanceTimersByTimeAsync(2010);
        vi.unstubAllGlobals();
        expect(isOver).toHaveBeenCalled();
    });
});
