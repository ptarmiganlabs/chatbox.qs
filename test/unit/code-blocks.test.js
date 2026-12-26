import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';

/** How high a scrollbar is, and a line of code. */
const BAR = 14;
const LINE = 20;

/**
 * Stand in for a page of code blocks that is laid out as Safari does it inside a flex box: with `auto`, a
 * scrollbar comes or goes only after the text below the block has its place. jsdom lays nothing out.
 */
function layOutLikeSafari() {
    const page = { layouts: 0, blocks: [], told: null, frames: [] };
    let laidOut = '';
    const layOut = () => {
        const now = page.blocks
            .map(({ block, code, room }) => `${block.style.overflowX} ${code} ${room}`)
            .join();
        if (now === laidOut) return;
        laidOut = now;
        page.layouts += 1;
        for (const it of page.blocks) {
            const asked = it.block.style.overflowX;
            if (asked) it.bar = asked === 'scroll';
            it.below = LINE + (it.bar ? BAR : 0);
            if (!asked) it.bar = it.code > it.room;
        }
    };
    /** Add a block whose code and whose room are so many pixels wide. */
    page.add = (code, room) => {
        const it = { block: document.createElement('pre'), code, room, bar: false, below: 0 };
        const read = (value) => ({ get: () => (layOut(), value()), configurable: true });
        Object.defineProperties(it.block, {
            scrollWidth: read(() => Math.max(it.code, it.room)),
            clientWidth: read(() => it.room),
        });
        it.block.getBoundingClientRect = () => (layOut(), { height: LINE });
        /** The space from the block to the text below it. Below zero, the block covers the text. */
        it.space = () => (layOut(), it.below - LINE - (it.bar ? BAR : 0));
        page.blocks.push(it);
        return it;
    };
    /** Tell the observer that blocks have another size, and let the next frame come. */
    page.resized = (...its) => {
        layOut();
        page.told(its.map(({ block }) => ({ target: block })));
    };
    page.nextFrame = () => page.frames.splice(0).forEach((run) => run());
    return page;
}

describe('keepScrollbarClear', () => {
    let page;
    let keepScrollbarClear;
    const watched = new Set();

    beforeEach(async () => {
        page = layOutLikeSafari();
        watched.clear();
        vi.stubGlobal(
            'ResizeObserver',
            class {
                constructor(tell) {
                    page.told = tell;
                }
                observe(block) {
                    watched.add(block);
                }
                unobserve(block) {
                    watched.delete(block);
                }
            }
        );
        vi.stubGlobal('requestAnimationFrame', (run) => page.frames.push(run));
        // There is one observer for all blocks, made for the first of them.
        vi.resetModules();
        ({ keepScrollbarClear } = await import('../../src/ui/code-blocks'));
    });

    afterEach(() => vi.unstubAllGlobals());

    it('makes room for the scrollbar of a line that is too long', () => {
        const query = page.add(900, 300);
        // As it is drawn, the bar covers the text below.
        expect(query.space()).toBe(-BAR);
        keepScrollbarClear(query.block);
        page.resized(query);
        page.nextFrame();
        expect(query.bar).toBe(true);
        expect(query.space()).toBe(0);
    });

    it('leaves no gap where the scrollbar was, once the line fits', () => {
        const query = page.add(900, 300);
        keepScrollbarClear(query.block);
        page.resized(query);
        page.nextFrame();
        query.room = 1200;
        page.resized(query);
        page.nextFrame();
        expect(query.bar).toBe(false);
        expect(query.space()).toBe(0);
        // The browser decides again: code that becomes too wide after this can still be scrolled to.
        expect(query.block.style.overflowX).toBe('');
        query.room = 300;
        page.resized(query);
        page.nextFrame();
        expect(query.space()).toBe(0);
        expect(query.bar).toBe(true);
    });

    it('does nothing to code that fits', () => {
        const query = page.add(200, 300);
        keepScrollbarClear(query.block);
        page.resized(query);
        page.nextFrame();
        expect(query.block.getAttribute('style')).toBeNull();
        expect(page.layouts).toBe(1);
    });

    it('looks at all of them before it changes one, so the page is laid out a few times at the most', () => {
        const queries = Array.from({ length: 60 }, (_, index) =>
            page.add(index % 2 ? 900 : 200, 300)
        );
        for (const { block } of queries) keepScrollbarClear(block);
        page.resized(...queries);
        page.nextFrame();
        expect(queries.map((query) => query.space())).toEqual(queries.map(() => 0));
        expect(page.layouts).toBe(2);
        // Half of them get their bar, and the other half lose theirs.
        for (const query of queries) query.code = query.code === 900 ? 200 : 900;
        page.resized(...queries);
        page.nextFrame();
        expect(queries.map((query) => query.space())).toEqual(queries.map(() => 0));
        expect(page.layouts).toBe(5);
    });

    it('changes nothing in the observer’s own call, which a browser would report as an error', () => {
        const query = page.add(900, 300);
        keepScrollbarClear(query.block);
        page.resized(query);
        page.resized(query);
        expect(query.block.style.overflowX).toBe('');
        expect(page.frames).toHaveLength(1);
    });

    it('says whether a block scrolls, as often as it looks', () => {
        const [query, short] = [page.add(900, 300), page.add(200, 300)];
        const [told, toldShort] = [vi.fn(), vi.fn()];
        const stop = keepScrollbarClear(query.block, told);
        keepScrollbarClear(short.block, toldShort);
        page.resized(query, short);
        page.nextFrame();
        expect(told.mock.calls).toEqual([[true]]);
        expect(toldShort.mock.calls).toEqual([[false]]);
        query.room = 1200;
        page.resized(query);
        page.nextFrame();
        expect(told).toHaveBeenLastCalledWith(false);
        page.resized(query);
        stop();
        page.nextFrame();
        expect(told).toHaveBeenCalledTimes(2);
        expect(toldShort).toHaveBeenCalledTimes(1);
    });

    it('stops when the message goes', () => {
        const query = page.add(900, 300);
        const stop = keepScrollbarClear(query.block);
        expect(watched).toContain(query.block);
        page.resized(query);
        stop();
        expect(watched.size).toBe(0);
        page.nextFrame();
        expect(query.block.style.overflowX).toBe('');
    });
});
