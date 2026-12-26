import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { applyCss, objectCss, outlineOf } from '../helpers/stylesheet';

/**
 * The keyboard in the conversation, where the list draws only some of its rows: the browser drops the focus
 * with a row that is taken away (GOTCHAS 75). user-event moves the focus with Tab and with a click as the browser
 * does, which fireEvent does not.
 */

// jsdom lays nothing out, so the real virtualizer draws the same rows for good. This one draws ten, from where it
// was last scrolled to, and can be told to scroll or to draw its rows anew. Each is known by its lane.
const virtuoso = vi.hoisted(() => ({ rows: 10, lists: new Map() }));

vi.mock('react-virtuoso', async () => {
    const React = await import('react');
    const Virtuoso = React.forwardRef(function Drawn(props, ref) {
        const { context, totalCount, itemContent, scrollerRef, rangeChanged, tabIndex } = props;
        const [top, setTop] = React.useState(0);
        const [times, setTimes] = React.useState(0);
        const from = Math.max(0, Math.min(top, totalCount - virtuoso.rows));
        const drawn = Array.from(
            { length: Math.min(virtuoso.rows, totalCount) },
            (_, i) => from + i
        );
        virtuoso.lists.set(context?.lane ?? 'only', {
            scrollTo: setTop,
            drawAnew: () => setTimes((n) => n + 1),
        });
        React.useImperativeHandle(ref, () => ({
            scrollToIndex: ({ index }) => setTop(index),
            scrollIntoView: ({ index, done }) => {
                if (!drawn.includes(index)) setTop(index);
                done?.();
            },
        }));
        React.useLayoutEffect(() => rangeChanged?.({ startIndex: from }), [from]);
        return React.createElement(
            'div',
            { ref: scrollerRef, tabIndex },
            drawn.map((index) =>
                React.createElement('div', { key: `${index} ${times}` }, itemContent(index))
            )
        );
    });
    return { Virtuoso, GroupedVirtuoso: Virtuoso };
});

// Nor does jsdom know which code is too wide. Here, code that says so is.
vi.mock('../../src/ui/code-blocks', () => ({
    keepScrollbarClear: (block, onScrolls) => {
        onScrolls(block.textContent.includes('too wide'));
        return () => {};
    },
}));

const { default: ChatLog } = await import('../../src/ui/ChatLog');
const { buildBoard } = await import('../../src/chat/lanes');
const { createConversationFinder } = await import('../../src/highlight/conversation-finder');

const LINKS = 'See [the log](https://example.com/log).';
const CODE = '```\nThis is too wide.\n```\n\n```\nThis is not.\n```';

/** The message at an index. Each has links or code in it. */
const message = (index, thread = null) => ({
    id: String(index),
    key: `k${index}`,
    elem: index,
    body: index % 2 ? CODE : LINKS,
    bodyFormat: 'markdown',
    authorKey: 'Ada',
    author: { key: 'Ada', elem: 10, label: 'Ada', color: '#4477aa', side: 'left' },
    threadId: thread,
    threadElem: thread?.charCodeAt(1),
    rowIdx: index,
    ts: null,
    tsText: null,
    kpis: [],
    state: 'O',
    merged: false,
    rowCount: 1,
    side: 'left',
});
const SIXTY = Array.from({ length: 60 }, (_, index) => message(index));

const conversationOf = (messages) => ({
    messages,
    participants: new Map(),
    meta: { total: messages.length, truncated: false },
    diagnostics: [],
});

/** What Sense hands the object: whether it may have the focus, and the way back to the sheet. */
const handedOver = { enabled: true, active: true, blur: vi.fn() };
const keptBack = { ...handedOver, active: false };

/** Render the object on a sheet of the Sense client, with another object after it. */
function renderObject(props = {}) {
    const object = (over) => (
        <div data-testid="sense-analysis-content">
            <ChatLog
                conversation={conversationOf(SIXTY)}
                settings={{ dateSeparators: false, onBubbleClick: 'none' }}
                rect={{ width: 900, height: 600 }}
                keyboard={handedOver}
                onCopyMessage={() => {}}
                {...props}
                {...over}
            />
            <button type="button">Another object</button>
        </div>
    );
    const { container, rerender } = render(object());
    return {
        container,
        user: userEvent.setup(),
        /** Change some of the object's props. */
        change: (over) => rerender(object(over)),
    };
}

const bubble = (index) => document.querySelector(`[data-message-index="${index}"]`);
const inMessage = (index, selector) => bubble(index).querySelector(selector);
const textSize = () => screen.getByRole('combobox', { name: 'Text size' });
const details = () => screen.queryByLabelText('Message details');

/** The message that has the focus, or what else has it. */
const focused = () => {
    const at = document.activeElement;
    if (at.dataset.messageIndex) return Number(at.dataset.messageIndex);
    return at.getAttribute('role') === 'list' ? 'the list' : at;
};

/** Everything a Tab press would reach in the object: its explicit stops and the implicit ones alike. */
const tabStops = (container) => [
    ...container.querySelectorAll(
        '[tabindex="0"], a[href]:not([tabindex]), :is(button, input, select):not([tabindex])'
    ),
];

/** The messages that have a tab stop, or hold one. */
const stopsIn = (container) => [
    ...new Set(
        tabStops(container).map((stop) => stop.closest('[data-row]')?.dataset.row ?? 'elsewhere')
    ),
];

/** Have the list do something, as it would by itself, and let the focus settle. */
const listDoes = (what, lane = 'only') => act(async () => what(virtuoso.lists.get(lane)));

/** Let a frame pass, in which the focus may still move. */
const nextFrame = () => act(async () => new Promise((done) => requestAnimationFrame(done)));

/** Put the focus on something, as another part of the page might. */
const focusOn = (element) => act(async () => element.focus());

// Time passes only when it is told to: a message that is out of sight for a moment may be on its way.
let skipped;
const later = () => {
    skipped += 1000;
};

beforeEach(() => {
    skipped = 0;
    const now = performance.now.bind(performance);
    vi.spyOn(performance, 'now').mockImplementation(() => now() + skipped);
    virtuoso.lists.clear();
    handedOver.blur.mockClear();
});

afterEach(() => vi.restoreAllMocks());

describe('the message with the keyboard', () => {
    it('is the one that Tab went to', async () => {
        const { user } = renderObject();
        await focusOn(textSize());
        await user.tab();
        expect(focused()).toBe(0);
        await user.keyboard('{ArrowDown}');
        expect(focused()).toBe(1);
        await user.keyboard('{Enter}');
        expect(bubble(1)).toHaveAttribute('aria-expanded', 'true');
    });

    it('answers Enter at once, before any arrow key', async () => {
        const { user } = renderObject();
        await focusOn(textSize());
        await user.tab();
        await user.keyboard('{Enter}');
        expect(details()).toBeInTheDocument();
    });

    it.each([
        ['the message', () => bubble(4)],
        ['a link in it', () => inMessage(4, 'a')],
        ['its copy button', () => inMessage(4, 'button')],
    ])('is the one that was clicked, on %s', async (_, target) => {
        const { user, container } = renderObject();
        await user.click(target());
        expect(stopsIn(container)).toEqual(['elsewhere', '4']);
        await user.keyboard('{ArrowDown}');
        expect(focused()).toBe(5);
    });

    it('is the clicked one also when Sense hands the keyboard over after the click', async () => {
        const { user, change } = renderObject({ keyboard: keptBack });
        await user.click(bubble(4));
        await user.keyboard('{ArrowDown}');
        expect(focused()).toBe(4);
        change({ keyboard: handedOver });
        await user.keyboard('{ArrowDown}');
        expect(focused()).toBe(5);
    });

    it('has it again when Sense hands it over again, without a scroll', async () => {
        const { user, change } = renderObject();
        await user.click(bubble(3));
        await focusOn(screen.getByText('Another object'));
        change({ keyboard: keptBack });
        await listDoes((list) => list.scrollTo(2));
        await act(async () => change({ keyboard: handedOver }));
        expect(focused()).toBe(3);
        expect(bubble(1)).toBeNull();
    });
});

describe('the keyboard, when the list takes away the row it is on', () => {
    it('stays on a message whose row is drawn anew', async () => {
        const { user } = renderObject();
        await user.click(bubble(0));
        await user.keyboard('{End}');
        expect(focused()).toBe(59);
        const before = bubble(59);
        // As the virtualizer does once it has measured the rows at the end.
        await listDoes((list) => list.drawAnew());
        expect(bubble(59)).not.toBe(before);
        expect(focused()).toBe(59);
        await user.keyboard('{ArrowUp}');
        expect(focused()).toBe(58);
    });

    it('is with the list while the message is scrolled away, and on the message again after that', async () => {
        const { user, container } = renderObject();
        await user.click(inMessage(3, 'button'));
        await listDoes((list) => list.scrollTo(30));
        expect(focused()).toBe('the list');
        expect(tabStops(container).filter((stop) => stop.closest('[role="list"]'))).toEqual([
            document.activeElement,
        ]);
        await listDoes((list) => list.scrollTo(0));
        expect(focused()).toBe(3);
        expect(stopsIn(container)).toEqual(['elsewhere', '3']);
        expect(container.querySelector('[role="list"]')).toHaveAttribute('tabindex', '-1');
    });

    it.each([
        ['{ArrowDown}', 30],
        ['{ArrowUp}', 30],
        ['{Enter}', 30],
        ['{PageDown}', 40],
        ['{PageUp}', 20],
        ['{Home}', 0],
        ['{End}', 59],
    ])('goes on with %s from what is on screen after that', async (key, expected) => {
        const { user } = renderObject();
        await user.click(bubble(3));
        await listDoes((list) => list.scrollTo(30));
        later();
        await user.keyboard(key);
        expect(focused()).toBe(expected);
        expect(details()).toBeNull();
    });

    it('goes on from what is on screen at once when Sense hands it over again after a scroll', async () => {
        const { user, change } = renderObject();
        await user.click(bubble(3));
        await focusOn(screen.getByText('Another object'));
        change({ keyboard: keptBack });
        await listDoes((list) => list.scrollTo(30));
        later();
        await act(async () => change({ keyboard: handedOver }));
        expect(focused()).toBe('the list');
        await user.keyboard('{ArrowDown}');
        expect(focused()).toBe(30);
    });

    it('goes on from a message that is drawn but out of view the same way', async () => {
        const { user, container } = renderObject();
        await user.click(bubble(3));
        // The rows above the view and below it are drawn too. Here the view begins at message 5.
        const box = (top, bottom) => ({ top, bottom, height: bottom - top });
        container.querySelectorAll('[data-message-index]').forEach((node, index) => {
            node.getBoundingClientRect = () => box((index - 5) * 60, (index - 4) * 60 - 5);
        });
        later();
        await user.keyboard('{ArrowDown}');
        expect(focused()).toBe(5);
    });

    it('is not taken from anything else on the sheet', async () => {
        const { user, change } = renderObject();
        await user.click(bubble(0));
        await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
        for (const other of [textSize(), screen.getByText('Another object')]) {
            await focusOn(other);
            await listDoes((list) => list.drawAnew());
            await nextFrame();
            expect(document.activeElement).toBe(other);
            // A selection that moves the message.
            await act(async () => change({ conversation: conversationOf(SIXTY.slice(1)) }));
            await nextFrame();
            expect(document.activeElement).toBe(other);
            await act(async () => change({ conversation: conversationOf(SIXTY) }));
            await listDoes((list) => list.scrollTo(30));
            await nextFrame();
            expect(document.activeElement).toBe(other);
            await listDoes((list) => list.scrollTo(0));
        }
    });

    it('leaves a step through the matches to start from what is on screen, too', async () => {
        const messages = SIXTY.map((m, i) => (i % 15 ? m : { ...m, body: 'a needle' }));
        const { user } = renderObject({
            conversation: conversationOf(messages),
            search: { finder: createConversationFinder(), initialQuery: 'needle' },
        });
        await user.click(bubble(3));
        await listDoes((list) => list.scrollTo(32));
        later();
        await user.keyboard('{F3}');
        expect(focused()).toBe(45);
    });

    it('moves with the message that a selection moves', async () => {
        const { user, change } = renderObject();
        await user.click(bubble(3));
        await act(async () => change({ conversation: conversationOf(SIXTY.slice(2)) }));
        expect(focused()).toBe(1);
        expect(document.activeElement).toBe(bubble(1));
    });
});

describe('a conversation whose first message is scrolled away', () => {
    it('can still be tabbed to, and gives the keyboard to the message at the top', async () => {
        const { user, container } = renderObject();
        await listDoes((list) => list.scrollTo(30));
        await focusOn(textSize());
        await user.tab();
        expect(focused()).toBe(30);
        expect(stopsIn(container)).toEqual(['elsewhere', '30']);
    });

    it('is passed with one more Tab, and tabbed back to', async () => {
        const { user } = renderObject({ onCopyMessage: undefined });
        await listDoes((list) => list.scrollTo(30));
        await focusOn(screen.getByText('Another object'));
        await user.tab({ shift: true });
        expect(focused()).toBe(30);
        await user.tab({ shift: true });
        expect(document.activeElement).toBe(textSize());
    });

    it('is one tab stop in the lane that has the keyboard, with lanes side by side', async () => {
        const threads = ['T1', 'T2'];
        const messages = Array.from({ length: 80 }, (_, i) => message(i, threads[i % 2]));
        const board = buildBoard(messages, { max: 2, scroll: 'free' });
        const { user, container } = renderObject({
            conversation: conversationOf(board.messages),
            board,
        });
        const lists = [...container.querySelectorAll('[role="list"]')];
        await user.click(bubble(board.lanes[1].start + 2));
        await listDoes((list) => list.scrollTo(20), 'v:T1');
        expect(lists.map((list) => list.tabIndex)).toEqual([-1, 0]);
        later();
        await user.keyboard('{ArrowDown}');
        expect(focused()).toBe(board.lanes[1].start + 20);
        expect(lists.map((list) => list.tabIndex)).toEqual([-1, -1]);
    });
});

describe('with conversations that scroll together', () => {
    // The second one has a message near the start, and its next one here.
    const beside = (next) => {
        const messages = SIXTY.map((_, i) => message(i, i === 3 || i === next ? 'T2' : 'T1'));
        const board = buildBoard(messages, { max: 2, scroll: 'linked' });
        return { conversation: conversationOf(board.messages), board };
    };

    it.each([
        ['stays in the conversation it was in, where that is on screen', 33, 33],
        ['goes to the message at the top, where it is not', 55, 30],
    ])('the keyboard %s, after a scroll', async (_, next, expected) => {
        const props = beside(next);
        const { user } = renderObject(props);
        await user.click(bubble(3));
        await listDoes((list) => list.scrollTo(props.board.rows.of[30]), 'linked');
        later();
        await user.keyboard('{ArrowDown}');
        expect(focused()).toBe(expected);
        // And the same with Tab.
        await user.click(bubble(expected));
        await listDoes((list) => list.scrollTo(0), 'linked');
        await user.click(bubble(3));
        await focusOn(textSize());
        await listDoes((list) => list.scrollTo(props.board.rows.of[30]), 'linked');
        later();
        await user.tab();
        expect(focused()).toBe(expected);
    });
});

describe('Escape', () => {
    it.each([
        ['the text size', textSize],
        ['the order', () => screen.getByRole('button', { name: 'Show newest first' })],
        ['the close button of the details', () => screen.getByLabelText('Close details')],
    ])('closes the details from %s, then leaves the object', async (_, control) => {
        const { user } = renderObject({ orderControl: { order: 'oldest', onToggle: () => {} } });
        await user.click(bubble(2));
        await user.keyboard('{Enter}');
        await focusOn(control());
        await user.keyboard('{Escape}');
        expect(details()).toBeNull();
        expect(handedOver.blur).not.toHaveBeenCalled();
        await user.keyboard('{Escape}');
        expect(handedOver.blur).toHaveBeenCalledExactlyOnceWith(true);
    });

    it('does nothing in an object that has not been given the keyboard', async () => {
        const { user } = renderObject({ keyboard: keptBack });
        await focusOn(textSize());
        await user.keyboard('{Escape}');
        expect(handedOver.blur).not.toHaveBeenCalled();
    });

    it('leaves the first message its tab stop, and the focus to Sense', async () => {
        const { user, container } = renderObject();
        await user.click(bubble(3));
        handedOver.blur.mockImplementationOnce(() => screen.getByText('Another object').focus());
        await user.keyboard('{Escape}');
        expect(document.activeElement).toBe(screen.getByText('Another object'));
        expect(stopsIn(container)).toEqual(['elsewhere', '0']);
    });
});

describe('closing the details from the keyboard', () => {
    it.each([
        ['beside the conversation', 'pane', 'Close details'],
        ['in it', 'inline', 'Close'],
    ])('gives the focus back to the message, with details %s', async (_, revealMode, name) => {
        const { user } = renderObject({
            settings: { dateSeparators: false, onBubbleClick: 'none', revealMode },
        });
        await user.click(bubble(2));
        await user.keyboard('{Enter}');
        await focusOn(screen.getByRole('button', { name }));
        await user.keyboard('{Enter}');
        expect(screen.queryByRole('button', { name })).toBeNull();
        expect(focused()).toBe(2);
    });
});

describe('links and code in the messages', () => {
    it('take a tab stop only in the message with the keyboard, and only code that scrolls', async () => {
        const { user, container } = renderObject();
        expect(stopsIn(container)).toEqual(['elsewhere', '0']);
        expect(inMessage(0, 'a')).not.toHaveAttribute('tabindex');
        await user.click(bubble(0));
        await user.keyboard('{ArrowDown}');
        expect(stopsIn(container)).toEqual(['elsewhere', '1']);
        expect(inMessage(0, 'a')).toHaveAttribute('tabindex', '-1');
        const [tooWide, fits] = bubble(1).querySelectorAll('pre');
        expect(tooWide).toHaveAttribute('tabindex', '0');
        expect(fits).not.toHaveAttribute('tabindex');
        // A click can still put the focus there, to scroll it with the arrow keys.
        expect(inMessage(3, 'pre')).toHaveAttribute('tabindex', '-1');
    });

    it('take none in an object that has not been given the keyboard, and nor do open details', async () => {
        const { user, container } = renderObject({
            keyboard: keptBack,
            settings: { dateSeparators: false },
        });
        await user.click(inMessage(0, 'button[aria-expanded]'));
        expect(details()).toBeInTheDocument();
        expect(tabStops(container.querySelector('[data-density]'))).toEqual([]);
        // What scrolls is a tab stop in Chrome, unless it says it is none.
        for (const scrolls of [details(), inMessage(1, 'pre')]) {
            expect(scrolls).toHaveAttribute('tabindex', '-1');
        }
    });

    it('leave the left and right arrows to code that is too wide, with lanes side by side', async () => {
        const messages = Array.from({ length: 8 }, (_, i) =>
            message(i + (i > 3), i > 3 ? 'T2' : 'T1')
        );
        const board = buildBoard(messages, { max: 2, scroll: 'free' });
        const { user } = renderObject({ conversation: conversationOf(board.messages), board });
        const wide = document.querySelector('pre');
        const from = Number(wide.closest('[data-message-index]').dataset.messageIndex);
        const other = board.laneOf[from] === 0 ? '{ArrowRight}' : '{ArrowLeft}';
        await user.click(wide);
        await user.keyboard(other);
        expect(document.activeElement).toBe(wide);
        await focusOn(bubble(from));
        await user.keyboard(other);
        expect(board.laneOf[focused()]).not.toBe(board.laneOf[from]);
    });
});

describe('the ring of what has the keyboard', () => {
    const hasRing = (element) => outlineOf(element).startsWith('2px solid');

    /** Style the page as in Qlik Sense, whose client takes the outline of whatever has the focus on a sheet. */
    const inSense = () => {
        // From the client of May 2026. It outweighs a rule with a single class.
        applyCss('[data-testid="sense-analysis-content"] :focus { outline: none; }');
        applyCss(objectCss());
    };

    it('is drawn in Qlik Sense, on the message and on everything in it', async () => {
        inSense();
        const { user } = renderObject();
        await focusOn(textSize());
        await user.tab();
        const seen = [];
        for (let i = 0; i < 4; i += 1) {
            const at = document.activeElement;
            seen.push([at.tagName, hasRing(at)]);
            await user.tab();
        }
        expect(seen).toEqual([
            ['DIV', true],
            ['BUTTON', true],
            ['A', true],
            ['BUTTON', true],
        ]);
        await focusOn(bubble(0));
        await user.keyboard('{ArrowDown}');
        expect(hasRing(bubble(1))).toBe(true);
        expect(hasRing(bubble(0))).toBe(false);
        await focusOn(inMessage(1, 'pre'));
        expect(hasRing(inMessage(1, 'pre'))).toBe(true);
        expect(hasRing(bubble(1))).toBe(false);
    });

    it.each([
        ['pane', 'Close details'],
        ['inline', 'Close'],
    ])('is drawn on the close button of the details, shown as %s', async (revealMode, name) => {
        inSense();
        const { user } = renderObject({ settings: { dateSeparators: false, revealMode } });
        await focusOn(bubble(0));
        await user.keyboard('{Enter}');
        await focusOn(screen.getByRole('button', { name }));
        expect(hasRing(document.activeElement)).toBe(true);
    });
});
