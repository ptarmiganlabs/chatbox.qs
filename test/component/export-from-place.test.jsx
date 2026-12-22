import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, within } from '@testing-library/react';
import supernova from '../../src/index';
import { flushPromises } from '../fakes/engine';
import { host, mountObject } from '../helpers/object-host';

/**
 * An export that starts where the reader is, through the object itself. Its own: the place is read as the
 * dialog opens, the dialog asks about it, and the file holds what was asked for. And Sense's, which draws the
 * object again from a snapshot of its layout.
 */
vi.mock('@nebula.js/stardust', async () => (await import('../helpers/object-host')).nebulaHooks());

/** The messages by number: the odd ones in thread T1, the even ones in T2. */
const NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8];
const row = (n) => [
    { qText: String(n), qNum: n, qElemNumber: n },
    { qText: 'Ada', qElemNumber: 0, qState: 'O' },
    { qText: n % 2 ? 'T1' : 'T2', qElemNumber: n % 2, qState: 'O' },
    { qText: `message ${n}`, qNum: 'NaN' },
    { qText: '1', qNum: 1 },
];

/** A layout over these messages, as the engine evaluates it, with all of them in its first page. */
const layoutWith = (chatbox = {}, numbers = NUMBERS) => ({
    qInfo: { qId: 'obj' },
    qHyperCube: {
        qSize: { qcx: 5, qcy: numbers.length },
        qDimensionInfo: [
            { cId: 'd_msgid', qGroupFieldDefs: ['MsgId'] },
            { cId: 'd_author', qGroupFieldDefs: ['Author'] },
            { cId: 'd_thread', qGroupFieldDefs: ['Thread'] },
        ],
        qMeasureInfo: [{ cId: 'm_text' }, { cId: 'm_dupcheck' }],
        qDataPages: [
            {
                qArea: { qTop: 0, qLeft: 0, qWidth: 5, qHeight: numbers.length },
                qMatrix: numbers.map(row),
            },
        ],
    },
    // Every row drawn: jsdom lays nothing out for the virtualizer to work from.
    chatbox: { virtualize: false, dateSeparators: false, ...chatbox },
});

const mount = (layout = layoutWith()) => mountObject(supernova, { layout, rows: NUMBERS.map(row) });

/** The messages the reader has scrolled past, by number. Every other row is laid out in the view. */
let passed = new Set();
const scrollPast = (...numbers) => {
    passed = new Set(numbers);
};

let saved;
beforeEach(() => {
    scrollPast();
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function measure() {
        const box = (top, bottom) => ({
            top,
            bottom,
            left: 0,
            right: 900,
            width: 900,
            height: bottom - top,
        });
        if (!this.hasAttribute('data-message-index')) return box(0, 600);
        const number = Number(this.textContent.match(/message (\d+)/)[1]);
        return passed.has(number) ? box(-60, 0) : box(0, 60);
    });
    saved = [];
    URL.createObjectURL = vi.fn((blob) => {
        saved.push(blob);
        return 'blob:test';
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
});

const dialogOf = (element) => within(element).getByRole('dialog');
const radio = (element, name) => within(dialogOf(element)).getByRole('radio', { name });
const asked = (element) => within(dialogOf(element)).queryByRole('group', { name: 'Messages' });
/** The lane a thread is shown in, to right-click. */
const laneOf = (element, thread) =>
    [...element.querySelectorAll('[data-message-index]')].find((node) =>
        node.textContent.includes(`message ${thread === 'T1' ? 1 : 2}`)
    );

/** Export as HTML, and read which messages the file holds, in its order. */
async function exportHtml(element) {
    fireEvent.click(radio(element, 'HTML'));
    fireEvent.click(within(dialogOf(element)).getByRole('button', { name: 'Export' }));
    // The file is built in several steps, each of which waits for the one before.
    for (let i = 0; i < 20 && within(element).queryByRole('dialog'); i++) await act(flushPromises);
    expect(within(element).queryByRole('dialog')).toBeNull();
    const html = await saved.at(-1).text();
    return {
        html,
        numbers: [...html.matchAll(/message (\d+)</g)].map(([, number]) => Number(number)),
    };
}

describe("an export from the reader's place, through the object", () => {
    it('asks how much once the reader has scrolled, and saves what was asked for', async () => {
        const { element, choose } = await mount();
        scrollPast(1, 2, 3, 4);
        await choose('Export conversation…');
        expect(radio(element, 'All 8')).toBeChecked();
        fireEvent.click(radio(element, 'From the first one on screen (4)'));
        const { html, numbers } = await exportHtml(element);
        expect(numbers).toEqual([5, 6, 7, 8]);
        expect(html).toContain('Starts partway: 4 older messages were left out.');
        expect(element).toHaveTextContent('Saved 4 messages as HTML');
    });

    it('offers every message first the next time, with the format chosen last', async () => {
        const { element, choose } = await mount();
        scrollPast(1, 2, 3, 4);
        await choose('Export conversation…');
        fireEvent.click(radio(element, 'From the first one on screen (4)'));
        await exportHtml(element);

        await choose('Export conversation…');
        expect(radio(element, 'HTML')).toBeChecked();
        expect(radio(element, 'All 8')).toBeChecked();
        const { html, numbers } = await exportHtml(element);
        expect(numbers).toEqual(NUMBERS);
        expect(html).not.toContain('Starts partway');
    });

    it('does not ask at the top of the conversation', async () => {
        const { element, choose } = await mount();
        await choose('Export conversation…');
        expect(asked(element)).toBeNull();
        expect((await exportHtml(element)).numbers).toEqual(NUMBERS);
    });

    it('starts where the reader was when they opened the dialog', async () => {
        const { element, choose } = await mount();
        scrollPast(1, 2, 3, 4);
        await choose('Export conversation…');
        scrollPast(1, 2, 3, 4, 5, 6);
        fireEvent.click(radio(element, 'From the first one on screen (4)'));
        expect((await exportHtml(element)).numbers).toEqual([5, 6, 7, 8]);
    });

    it('leaves out the newer messages in Newest first', async () => {
        const { element, choose } = await mount(layoutWith({ order: 'newest' }));
        scrollPast(8, 7, 6);
        await choose('Export conversation…');
        fireEvent.click(radio(element, 'From the first one on screen (5)'));
        const { html, numbers } = await exportHtml(element);
        expect(numbers).toEqual([5, 4, 3, 2, 1]);
        expect(html).toContain('Starts partway: 3 newer messages were left out.');
    });

    it.each([
        ['Oldest first', 'oldest', [1, 2, 3, 4], [5, 6, 7, 8]],
        ['Newest first', 'newest', [8, 7, 6, 5], [4, 3, 2, 1]],
    ])('keeps what was chosen when a new layout brings the same messages, %s', async (...args) => {
        const [, order, above, left] = args;
        const { element, choose, relayout } = await mount(layoutWith({ order }));
        scrollPast(...above);
        await choose('Export conversation…');
        fireEvent.click(radio(element, 'From the first one on screen (4)'));
        await relayout(layoutWith({ order }));
        expect(radio(element, 'From the first one on screen (4)')).toBeChecked();
        expect((await exportHtml(element)).numbers).toEqual(left);
    });

    it('asks when the dialog was opened while new rows were loading', async () => {
        const { element, model, choose, relayout } = await mount();
        scrollPast(1, 2, 3, 4);
        // The layout holds two of the eight rows, so the object asks for the rest.
        const layout = layoutWith();
        const [page] = layout.qHyperCube.qDataPages;
        page.qArea = { ...page.qArea, qHeight: 2 };
        page.qMatrix = page.qMatrix.slice(0, 2);
        let arrive;
        model.getHyperCubeData.mockImplementationOnce(
            (_path, [area]) =>
                new Promise((resolve) => {
                    const qMatrix = NUMBERS.map(row).slice(area.qTop, area.qTop + area.qHeight);
                    arrive = () => resolve([{ qArea: area, qMatrix }]);
                })
        );
        await relayout(layout);
        await choose('Export conversation…');
        expect(within(element).queryByRole('dialog')).toBeNull();
        arrive();
        await act(flushPromises);
        fireEvent.click(radio(element, 'From the first one on screen (4)'));
        expect((await exportHtml(element)).numbers).toEqual([5, 6, 7, 8]);
    });

    it('stops asking once the order is flipped, which starts the list again at its top', async () => {
        const { element, choose } = await mount();
        scrollPast(1, 2, 3, 4);
        await choose('Export conversation…');
        expect(asked(element)).not.toBeNull();
        fireEvent.click(within(element).getByRole('button', { name: 'Show newest first' }));
        await act(flushPromises);
        expect(asked(element)).toBeNull();
        expect((await exportHtml(element)).numbers).toEqual([...NUMBERS].reverse());
    });

    it('exports everything once a selection has removed the message to start at, and stops asking', async () => {
        const { element, choose, relayout } = await mount();
        scrollPast(1, 2, 3, 4);
        await choose('Export conversation…');
        fireEvent.click(radio(element, 'From the first one on screen (4)'));
        // As many are left as a place kept from before would still find some to start from.
        await relayout(layoutWith({}, [1, 2, 3, 6, 7, 8]));
        expect(asked(element)).toBeNull();
        expect((await exportHtml(element)).numbers).toEqual([1, 2, 3, 6, 7, 8]);
    });

    describe('with conversations side by side', () => {
        it('starts each conversation at its own place when they scroll freely', async () => {
            const { element, choose } = await mount(
                layoutWith({ lanes: { show: true, scroll: 'free' } })
            );
            scrollPast(1, 3, 5, 2);
            await choose('Export conversation…');
            fireEvent.click(radio(element, 'From the first one on screen in each (4)'));
            const { html, numbers } = await exportHtml(element);
            // Row by row, T2 first: the conversation with the latest message is on the left.
            expect(numbers).toEqual([4, 7, 6, 8]);
            expect(html).toContain('Starts partway: 4 older messages were left out.');
        });

        it('exports the one right-clicked from its own place', async () => {
            const { element, choose } = await mount(
                layoutWith({ lanes: { show: true, scroll: 'free' } })
            );
            scrollPast(1, 3, 5, 2);
            await choose('Export conversation…', laneOf(element, 'T1'));
            expect(radio(element, 'This one: T1')).toBeChecked();
            expect(radio(element, 'All 4')).toBeChecked();
            fireEvent.click(radio(element, 'From the first one on screen (1)'));
            const { html, numbers } = await exportHtml(element);
            expect(numbers).toEqual([7]);
            expect(html).toContain('Starts partway: 3 older messages were left out.');
        });

        it('starts linked conversations at the row the reader is at', async () => {
            const { element, choose } = await mount(
                layoutWith({ lanes: { show: true, scroll: 'linked' } })
            );
            scrollPast(1, 2, 3, 4);
            await choose('Export conversation…');
            fireEvent.click(radio(element, 'From the first one on screen in each (4)'));
            expect((await exportHtml(element)).numbers.toSorted()).toEqual([5, 6, 7, 8]);
        });

        it.each(['free', 'linked'])(
            'keeps its place in the one that still fits a narrower object, %s',
            async (scroll) => {
                const { element, choose, relayout } = await mount(
                    layoutWith({ lanes: { show: true, scroll } })
                );
                scrollPast(1, 2, 3, 4);
                await choose('Export conversation…');
                expect(
                    radio(element, 'From the first one on screen in each (4)')
                ).not.toBeChecked();
                // Only the size changes: T2 has the latest message, so it is the one that stays.
                host.current.rect = { width: 300, height: 600 };
                await relayout(host.current.layout);
                // The question of which conversation went with the other one, and it had focus.
                expect(radio(element, 'All 4')).toHaveFocus();
                fireEvent.click(radio(element, 'From the first one on screen (2)'));
                expect((await exportHtml(element)).numbers).toEqual([6, 8]);
            }
        );
    });
});

describe("Sense's own export, from the reader's place", () => {
    /** Scroll every list to its end, as far as jsdom can tell. */
    const scrollToEnd = (lists) => {
        for (const list of lists) {
            Object.defineProperties(list, {
                scrollTop: { configurable: true, value: 1400 },
                clientHeight: { configurable: true, value: 600 },
                scrollHeight: { configurable: true, value: 2000 },
            });
        }
    };
    const listsOf = (element) => within(element).getAllByRole('list');
    const numbersIn = (node) =>
        [...(node?.querySelectorAll('[data-message-index]') ?? [])].map((each) =>
            Number(each.textContent.match(/message (\d+)/)[1])
        );

    /** Take a snapshot of the object, draw the object from it as the server does, and read each list. */
    async function draw(layout) {
        const copy = await host.current.takeSnapshot(JSON.parse(JSON.stringify(layout)));
        document.body.replaceChildren();
        const { element, model } = await mount(JSON.parse(JSON.stringify(copy)));
        expect(model.getHyperCubeData).not.toHaveBeenCalled();
        return listsOf(element).map((list) => ({
            all: numbersIn(list),
            above: numbersIn(list.querySelector('[class*="listAbove"]')),
            from: numbersIn(list.querySelector('[class*="listFrom"]')),
        }));
    }

    it.each([
        ['Oldest first', 'oldest', NUMBERS],
        ['Newest first', 'newest', [...NUMBERS].reverse()],
    ])('starts at the first message on screen, %s', async (_, order, numbers) => {
        const layout = layoutWith({ order });
        await mount(layout);
        scrollPast(...numbers.slice(0, 5));
        expect(await draw(layout)).toEqual([
            { all: numbers, above: numbers.slice(0, 5), from: numbers.slice(5) },
        ]);
    });

    it('starts at the top for a reader who has not scrolled', async () => {
        const layout = layoutWith();
        await mount(layout);
        expect(await draw(layout)).toEqual([{ all: NUMBERS, above: [], from: [] }]);
    });

    it('ends with the last message for a reader at the end', async () => {
        const layout = layoutWith();
        const { element } = await mount(layout);
        scrollPast(1, 2, 3, 4, 5);
        scrollToEnd(listsOf(element));
        expect(await draw(layout)).toEqual([{ all: NUMBERS, above: NUMBERS, from: [] }]);
    });

    it('starts each conversation at its own place when they scroll freely', async () => {
        const layout = layoutWith({ lanes: { show: true, scroll: 'free' } });
        const { element } = await mount(layout);
        // T2 is on the left, with the latest message. T1's reader is at the end.
        scrollPast(2, 1, 3, 5);
        scrollToEnd(listsOf(element).slice(1));
        expect(await draw(layout)).toEqual([
            { all: [2, 4, 6, 8], above: [2], from: [4, 6, 8] },
            { all: [1, 3, 5, 7], above: [1, 3, 5, 7], from: [] },
        ]);
    });

    it('leaves a conversation at its top when the others have been scrolled', async () => {
        const layout = layoutWith({ lanes: { show: true, scroll: 'free' } });
        await mount(layout);
        scrollPast(1, 3);
        expect(await draw(layout)).toEqual([
            { all: [2, 4, 6, 8], above: [], from: [] },
            { all: [1, 3, 5, 7], above: [1, 3], from: [5, 7] },
        ]);
    });

    it('starts linked conversations at the row at the top', async () => {
        const layout = layoutWith({ lanes: { show: true, scroll: 'linked' } });
        await mount(layout);
        // Row by row: 1 and 2 side by side, then 3 and 4, 5 and 6, 7 and 8. The reader still sees 4.
        scrollPast(1, 2, 3);
        const [{ above, from }] = await draw(layout);
        expect([above.toSorted(), from.toSorted()]).toEqual([
            [1, 2],
            [3, 4, 5, 6, 7, 8],
        ]);
    });

    it('ends with the last row for a reader at the end of linked conversations', async () => {
        const layout = layoutWith({ lanes: { show: true, scroll: 'linked' } });
        const { element } = await mount(layout);
        scrollPast(1, 2, 3, 4);
        scrollToEnd(listsOf(element));
        const [{ above, from }] = await draw(layout);
        expect([above.toSorted(), from]).toEqual([NUMBERS, []]);
    });
});
