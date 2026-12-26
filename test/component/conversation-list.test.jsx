import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRef } from 'react';
import { render, screen } from '@testing-library/react';
import { applyCss, objectCss } from '../helpers/stylesheet';

// Virtuoso cannot scroll in jsdom, so its handle is spied on, and the range callback it would call while
// scrolling is captured for the test to call.
const virtuoso = vi.hoisted(() => ({
    scrollToIndex: vi.fn(),
    scrollIntoView: vi.fn(),
    rangeChanged: null,
}));

vi.mock('react-virtuoso', async (importOriginal) => {
    const actual = await importOriginal();
    const React = await import('react');
    const wrap = (Component) =>
        React.forwardRef(function Spied(props, ref) {
            virtuoso.rangeChanged = props.rangeChanged;
            React.useImperativeHandle(ref, () => ({
                scrollToIndex: virtuoso.scrollToIndex,
                scrollIntoView: virtuoso.scrollIntoView,
            }));
            return React.createElement(Component, { ...props, rangeChanged: undefined });
        });
    // One component under two names, as in the library (GOTCHAS 76).
    const Spied = wrap(actual.Virtuoso);
    return { ...actual, Virtuoso: Spied, GroupedVirtuoso: Spied };
});

const { VirtuosoMockContext } = await import('react-virtuoso');
const { default: ConversationList } = await import('../../src/ui/ConversationList');

/** Wrap in the mock viewport Virtuoso needs to render rows in jsdom. */
function Viewport({ children }) {
    return (
        <VirtuosoMockContext.Provider value={{ viewportHeight: 800, itemHeight: 60 }}>
            {children}
        </VirtuosoMockContext.Provider>
    );
}

const message = (id) => ({ id, key: `k${id}`, body: `message ${id}` });
const messages = (ids) => ids.map(message);

/** Render a row the way the conversation view does, tagged with its conversation index. */
const renderItem = (list, offset) => (index) => (
    <div data-message-index={index} data-row={index}>
        {list[index - offset].body}
    </div>
);

/** Render a list at an offset, returning its handle. */
function renderList({ list, offset = 0, ...props }) {
    const ref = createRef();
    const utils = render(
        <ConversationList
            ref={ref}
            messages={list}
            offset={offset}
            renderItem={renderItem(list, offset)}
            label="Lane"
            {...props}
        />,
        { wrapper: Viewport }
    );
    /** Render again with other props. */
    const again = ({ list: next = list, offset: at = offset, ...more }) =>
        utils.rerender(
            <ConversationList
                ref={ref}
                messages={next}
                offset={at}
                renderItem={renderItem(next, at)}
                label="Lane"
                {...props}
                {...more}
            />
        );
    return { ...utils, ref, again };
}

beforeEach(() => {
    virtuoso.scrollToIndex.mockClear();
    virtuoso.scrollIntoView.mockClear();
});

describe('ConversationList', () => {
    it('renders each message by its index in the whole conversation', () => {
        const { container } = renderList({ list: messages(['a', 'b']), offset: 5 });
        const rows = [...container.querySelectorAll('[data-message-index]')];
        expect(rows.map((row) => row.getAttribute('data-message-index'))).toEqual(['5', '6']);
        expect(screen.getByRole('list', { name: 'Lane' })).toBeInTheDocument();
    });

    it('scrolls the virtualizer to the index within the list', () => {
        const { ref } = renderList({ list: messages(['a', 'b', 'c']), offset: 10 });
        ref.current.jumpTo(12);
        expect(virtuoso.scrollToIndex).toHaveBeenCalledWith({
            index: 2,
            align: 'start',
            behavior: 'auto',
        });
        const done = vi.fn();
        ref.current.reveal(11, { behavior: 'auto', done });
        expect(virtuoso.scrollIntoView).toHaveBeenCalledWith({ index: 1, behavior: 'auto', done });
    });

    it('reports where the reader is in conversation indices', () => {
        const onRange = vi.fn();
        const { ref } = renderList({ list: messages(['a', 'b', 'c']), offset: 10, onRange });
        virtuoso.rangeChanged({ startIndex: 2, endIndex: 2 });
        expect(onRange).toHaveBeenLastCalledWith(12);
        expect(ref.current.firstVisibleIndex()).toBe(12);
        // Nothing is laid out in jsdom, so the reading place falls back to the range.
        expect(ref.current.readingIndex()).toBe(12);
    });

    it('returns the reader to their message by its place within the list', () => {
        const { again } = renderList({ list: messages(['a', 'b', 'c', 'd']), offset: 3 });
        virtuoso.rangeChanged({ startIndex: 2, endIndex: 3 });
        // A selection removed "a", and an earlier list grew by two, so the offset moved too.
        again({ list: messages(['b', 'c', 'd']), offset: 5 });
        expect(virtuoso.scrollToIndex).toHaveBeenCalledWith({ index: 1, align: 'start' });
    });

    it('shows every message once the day headers are gone, and none of the headers', () => {
        const days = { groupCounts: [1, 1, 2], labels: ['Mon', 'Tue', 'Wed'] };
        const list = messages(['a', 'b', 'c', 'd']);
        const { container, again } = renderList({ list, dayGroups: days });
        const bodies = () =>
            [...container.querySelectorAll('[data-message-index]')].map((row) => row.textContent);
        const all = list.map((m) => m.body);
        expect(bodies()).toEqual(all);
        expect(screen.getByText('Wed')).toBeInTheDocument();

        // The headers go for the same messages, as when Date separators is turned off.
        again({ list, dayGroups: null });
        expect(bodies()).toEqual(all);
        expect(screen.queryByText(/Mon|Tue|Wed/)).not.toBeInTheDocument();

        again({ list, dayGroups: days });
        expect(bodies()).toEqual(all);
        // They go with the messages, as with a selection of messages without a timestamp.
        again({ list: messages(['b', 'd']), dayGroups: null });
        expect(bodies()).toEqual(['message b', 'message d']);
        expect(screen.queryByText(/Mon|Tue|Wed/)).not.toBeInTheDocument();
    });

    it('returns the reader to their message when the day headers come or go', () => {
        const days = { groupCounts: [2, 2], labels: ['Mon', 'Tue'] };
        const list = messages(['a', 'b', 'c', 'd']);
        const { again } = renderList({ list, dayGroups: days });
        virtuoso.rangeChanged({ startIndex: 2, endIndex: 3 });
        // The message is at the place it was, but a new virtualizer starts at its top.
        again({ list, dayGroups: null });
        expect(virtuoso.scrollToIndex).toHaveBeenLastCalledWith({ index: 2, align: 'start' });
        virtuoso.scrollToIndex.mockClear();
        virtuoso.rangeChanged({ startIndex: 3, endIndex: 3 });
        again({ list, dayGroups: days });
        expect(virtuoso.scrollToIndex).toHaveBeenLastCalledWith({ index: 3, align: 'start' });
    });

    it('does not scroll when only the offset changes', () => {
        const list = messages(['a', 'b', 'c']);
        const { again } = renderList({ list, offset: 0 });
        virtuoso.rangeChanged({ startIndex: 1, endIndex: 2 });
        again({ list, offset: 4 });
        again({ list: messages(['a', 'b', 'c']), offset: 4 });
        expect(virtuoso.scrollToIndex).not.toHaveBeenCalled();
    });

    it('with every message rendered, reveals at once and puts each day before its first message', () => {
        const ref = createRef();
        const list = messages(['a', 'b', 'c']);
        render(
            <ConversationList
                ref={ref}
                messages={list}
                offset={0}
                renderItem={renderItem(list, 0)}
                renderAll
                dayGroups={{ groupCounts: [2, 1], labels: ['Mon', 'Tue'] }}
                label="Lane"
            />
        );
        const done = vi.fn();
        ref.current.reveal(1, { done });
        expect(done).toHaveBeenCalledTimes(1);
        expect(virtuoso.scrollIntoView).not.toHaveBeenCalled();
        const text = screen.getByRole('list').textContent;
        expect(text).toBe('Monmessage amessage bTuemessage c');
        expect(ref.current.container(0).scroller).toBe(screen.getByRole('list'));
    });

    it('with every message rendered, scrolls itself to a message, and no further than it takes', () => {
        const { ref } = renderList({ list: messages(['a', 'b', 'c']), renderAll: true });
        const list = screen.getByRole('list');
        Object.defineProperty(list, 'clientHeight', { value: 100 });
        list.getBoundingClientRect = () => ({ top: 0, bottom: 100 });
        const last = list.querySelector('[data-row="2"]');
        last.getBoundingClientRect = () => ({
            top: 160 - list.scrollTop,
            bottom: 240 - list.scrollTop,
        });
        // A step scrolls to its mark itself, once the message is there.
        ref.current.reveal(2, { done: () => {} });
        expect(list.scrollTop).toBe(0);
        ref.current.reveal(2);
        expect(list.scrollTop).toBe(140);
    });
});

describe('ConversationList in an export', () => {
    const list = messages(['a', 'b', 'c', 'd', 'e']);
    const days = { groupCounts: [2, 3], labels: ['Mon', 'Tue'] };

    /** Draw the list as an export does, and read what is above the start, and from it on. */
    const draw = (places, props = {}) => {
        const { container } = renderList({
            list,
            renderAll: true,
            live: false,
            dayGroups: days,
            places,
            ...props,
        });
        const text = (part) => container.querySelector(`[class*="${part}"]`)?.textContent ?? null;
        return {
            all: screen.getByRole('list').textContent,
            held: text('listHeld'),
            above: text('listAbove'),
            from: text('listFrom'),
        };
    };
    const everything = 'Monmessage amessage bTuemessage cmessage dmessage e';

    it("starts at the reader's message, under the day it belongs to", () => {
        expect(draw([{ key: 'kd', end: false }])).toMatchObject({
            held: 'Tue',
            above: 'Monmessage amessage bTuemessage c',
            from: 'message dmessage e',
        });
    });

    it('starts at a day whose first message it is, with nothing held above it', () => {
        expect(draw([{ key: 'kc', end: false }])).toMatchObject({
            held: null,
            above: 'Monmessage amessage b',
            from: 'Tuemessage cmessage dmessage e',
        });
    });

    it('holds no day that has no name, and none without day headings', () => {
        const undated = { groupCounts: [2, 3], labels: ['Mon', ''] };
        expect(draw([{ key: 'kd', end: false }], { dayGroups: undated }).held).toBeNull();
        document.body.replaceChildren();
        expect(draw([{ key: 'kd', end: false }], { dayGroups: null })).toMatchObject({
            held: null,
            above: 'message amessage bmessage c',
            from: 'message dmessage e',
        });
    });

    it('ends with the last message for a reader at the end', () => {
        expect(draw([{ key: 'kd', end: true }])).toMatchObject({
            held: null,
            above: everything,
            from: '',
        });
    });

    it.each([
        ['with no place', null],
        ['at the first message', [{ key: 'ka', end: false }]],
        ['at a message that is not in the list', [{ key: 'kz', end: true }]],
    ])('draws the messages from the top %s', (_, places) => {
        expect(draw(places)).toEqual({ all: everything, held: null, above: null, from: null });
        // Laid out as before there were places, which the snapshots saved in stories do not have.
        expect(screen.getByRole('list').className).not.toContain('listPartway');
    });

    it('starts at the row the message is in, with rows', () => {
        // Two rows: a, b and c side by side in the first, d and e in the second.
        const rows = { count: 2, start: Int32Array.of(0, 3, 5), of: Int32Array.of(0, 0, 0, 1, 1) };
        const renderRow = (row) => <div>{`row ${row}`}</div>;
        const props = { rows, renderItem: renderRow, dayGroups: null };
        expect(draw([{ key: 'ke', end: false }], props)).toMatchObject({
            above: 'row 0',
            from: 'row 1',
        });
        document.body.replaceChildren();
        expect(draw([{ key: 'kd', end: true }], props)).toMatchObject({
            above: 'row 0row 1',
            from: '',
        });
    });

    it('gives the messages above only the height that is left, and cuts them at their top', () => {
        applyCss(objectCss());
        draw([{ key: 'kd', end: false }]);
        const drawn = screen.getByRole('list');
        const styleOf = (part) => getComputedStyle(drawn.querySelector(`[class*="${part}"]`));
        expect(getComputedStyle(drawn)).toMatchObject({ display: 'grid', alignContent: 'start' });
        // One column that a wide message cannot stretch, and rows no taller than the messages.
        expect(getComputedStyle(drawn).getPropertyValue('grid-template')).toBe(
            'auto auto / minmax(0, 1fr)'
        );
        // The copy of the day shares the space above with the messages there, and keeps its own height in it.
        const cellOf = (part) => styleOf(part).getPropertyValue('grid-area');
        expect(['listHeld', 'listAbove', 'listFrom'].map(cellOf)).toEqual([
            '1 / 1',
            '1 / 1',
            '2 / 1',
        ]);
        expect(styleOf('listHeld').visibility).toBe('hidden');
        expect(styleOf('listAbove')).toMatchObject({
            minHeight: '0px',
            overflow: 'hidden',
            justifyContent: 'flex-end',
        });
        // Their day stays named at the top, as the virtualizer holds it on screen.
        const [day] = drawn.querySelectorAll('[class*="listAbove"] [class*="separator"]');
        expect(getComputedStyle(day)).toMatchObject({ position: 'sticky', top: '0px' });
    });
});

describe('where the reader is in a ConversationList', () => {
    /** Lay the list's scroller out, which jsdom does not. */
    const scrolled = (container, { top, view = 600, content = 2000 }) => {
        const scroller = container.querySelector('[data-testid="virtuoso-scroller"]');
        Object.defineProperties(scroller, {
            scrollTop: { configurable: true, value: top },
            clientHeight: { configurable: true, value: view },
            scrollHeight: { configurable: true, value: content },
        });
    };

    it.each([
        ['at the end', { top: 1400 }, true],
        ['a fraction of a pixel from it, as a zoomed page leaves it', { top: 1398.6 }, true],
        ['above it', { top: 1390 }, false],
        ['at the top', { top: 0 }, false],
        ['at the top of a list that fits', { top: 0, content: 600 }, false],
    ])('tells whether the reader is at the end: %s', (_, place, end) => {
        const { container, ref } = renderList({ list: messages(['a', 'b', 'c']) });
        scrolled(container, place);
        expect(ref.current.atEnd()).toBe(end);
    });
});
