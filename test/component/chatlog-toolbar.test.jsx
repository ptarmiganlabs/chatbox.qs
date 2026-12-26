import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { VirtuosoMockContext } from 'react-virtuoso';
import ChatLog from '../../src/ui/ChatLog';
import { ICONS } from '../../src/ui/controls';
import styles from '../../src/ui/chat.module.css';
import { AUTO_FONT_SIZE } from '../../src/highlight/settings';
import { createConversationFinder } from '../../src/highlight/conversation-finder';
import { applyCss, objectCss } from '../helpers/stylesheet';

/** Wrap in the mock viewport Virtuoso needs to render rows in jsdom. */
function Viewport({ children }) {
    return (
        <VirtuosoMockContext.Provider value={{ viewportHeight: 800, itemHeight: 60 }}>
            {children}
        </VirtuosoMockContext.Provider>
    );
}

const message = (id, body) => ({
    id,
    key: `k${id}`,
    elem: Number(id),
    body,
    bodyFormat: 'text',
    authorKey: 'Ada',
    author: { key: 'Ada', elem: 10, label: 'Ada', color: '#4477aa', side: 'left' },
    ts: null,
    tsText: null,
    kpis: [],
    state: 'O',
    merged: false,
    rowCount: 1,
    side: 'left',
});

const MESSAGES = [message('1', 'the reload failed'), message('2', 'reload again')];
const conversation = { messages: MESSAGES, participants: new Map(), meta: {}, diagnostics: [] };
const keyboard = { enabled: true, active: true, blur: vi.fn() };

/** The search prop, as src/index.js builds it while the search box is switched on. */
const searchProp = () => ({
    finder: createConversationFinder(),
    initialQuery: '',
    onQueryChange: vi.fn(),
});

/** Render the conversation with the bar. */
function renderLog(settings = {}, props = {}) {
    const utils = render(
        <ChatLog
            conversation={conversation}
            settings={{ dateSeparators: false, ...settings }}
            rect={{ width: 900, height: 600 }}
            keyboard={keyboard}
            {...props}
        />,
        { wrapper: Viewport }
    );
    return { ...utils, root: utils.container.firstChild };
}

describe('ChatLog text size', () => {
    it('follows density until a size is set, and then draws the conversation at it', () => {
        const { root, rerender, container } = renderLog();
        // Nothing is written on the root while the size follows density: the density class owns it.
        expect(root.style.getPropertyValue('--cqs-read-size')).toBe('');
        expect(screen.getByRole('combobox', { name: 'Text size' })).toHaveValue(
            String(AUTO_FONT_SIZE)
        );

        rerender(
            <Viewport>
                <ChatLog
                    conversation={conversation}
                    settings={{ dateSeparators: false, fontSize: 18 }}
                    rect={{ width: 900, height: 600 }}
                    keyboard={keyboard}
                />
            </Viewport>
        );
        expect(container.firstChild.style.getPropertyValue('--cqs-read-size')).toBe('18px');
    });

    it("takes the reader's pick, and gives it up when the setting itself changes", () => {
        const { root, rerender, container } = renderLog({ fontSize: 12 });
        fireEvent.change(screen.getByRole('combobox', { name: 'Text size' }), {
            target: { value: '24' },
        });
        expect(root.style.getPropertyValue('--cqs-read-size')).toBe('24px');

        // A developer who changes the setting means it: the reader's older pick does not outlive it.
        rerender(
            <Viewport>
                <ChatLog
                    conversation={conversation}
                    settings={{ dateSeparators: false, fontSize: 14 }}
                    rect={{ width: 900, height: 600 }}
                    keyboard={keyboard}
                />
            </Viewport>
        );
        expect(container.firstChild.style.getPropertyValue('--cqs-read-size')).toBe('14px');
    });

    it('leaves the control out when it is switched off, and out of a snapshot', () => {
        renderLog({ showTextSize: false });
        expect(screen.queryByRole('combobox', { name: 'Text size' })).toBeNull();

        const snapshot = render(
            <ChatLog
                conversation={conversation}
                settings={{ dateSeparators: false }}
                layout={{ snapshotData: { chatbox: { firstVisibleIndex: 0, openId: null } } }}
            />
        );
        expect(
            within(snapshot.container).queryByRole('combobox', { name: 'Text size' })
        ).toBeNull();
    });
});

describe('ChatLog toolbar groups', () => {
    it('keeps the find box and the keywords in groups of their own', () => {
        // A reader who mistakes one group for the other has been failed by the toolbar: the find box
        // steps up and down and the keywords left and right, and each counts in its own pill.
        renderLog({}, { search: searchProp() });
        const search = screen.getByRole('search');
        expect(within(search).getByRole('searchbox', { name: 'Search messages' })).toBeTruthy();
        const next = within(search).getByRole('button', { name: 'Next match' });
        expect(next.querySelector('path')).toHaveAttribute('d', ICONS.down[0]);
        expect(screen.queryByRole('group', { name: 'Keywords' })).toBeNull();
    });

    it('leaves the find box out when the search box is switched off', () => {
        // The object withholds the search prop when the setting is off; the bar draws what it is given.
        renderLog({ showSearch: false });
        expect(screen.queryByRole('search')).toBeNull();
        // The bar is still there for the text size, and takes no more room than that.
        const size = screen.getByRole('combobox', { name: 'Text size' });
        expect(size).toBeTruthy();
        const strip = size.closest(`.${styles.toolStrip}`);
        expect([...strip.children].map((part) => part.className)).toEqual([styles.actions]);
    });
});

describe('ChatLog toolbar tooltips', () => {
    const order = (over = {}) => ({ order: 'oldest', onToggle: vi.fn(), ...over });
    const whole = (over = {}) => ({
        on: false,
        widened: false,
        disabled: false,
        reason: '',
        onToggle: vi.fn(),
        ...over,
    });

    it('says what every control does, beyond its name', () => {
        const { container } = renderLog(
            {},
            {
                search: searchProp(),
                whole: whole(),
                orderControl: order(),
                laneSteps: { first: 2, shown: 2, total: 9, onStep: vi.fn() },
            }
        );
        const bar = container.querySelector('[role="search"]').parentElement;
        const controls = [...bar.querySelectorAll('button, input, select')];
        expect(controls).toHaveLength(8);
        for (const control of controls) {
            const name = control.getAttribute('aria-label');
            const [first, second] = control.title.split('\n');
            expect(first, name).toContain(name);
            expect(second, name).toBeTruthy();
        }
        // The counters answer too: their own, or the group's they sit in.
        for (const counter of bar.querySelectorAll('[role="status"]')) {
            expect(counter.closest('[title]'), counter.textContent).not.toBeNull();
        }
    });

    it('names the keys a control answers to', () => {
        renderLog({}, { search: searchProp() });
        expect(screen.getByRole('searchbox').title).toContain('(Ctrl+F)');
        expect(screen.getByRole('button', { name: 'Next match' }).title).toContain('(F3)');
    });

    it('says why a step button does nothing, when there is nothing to step to', () => {
        renderLog({}, { search: searchProp() });
        const next = screen.getByRole('button', { name: 'Next match' });
        expect(next).toBeDisabled();
        expect(next.title).toContain('There is no search match to go to');
    });

    it('says what the next click on a toggle does, whichever way it stands', () => {
        const { unmount } = renderLog({}, { whole: whole(), orderControl: order() });
        const wholeName = { name: 'Show whole conversations' };
        const orderName = { name: 'Show newest first' };
        expect(screen.getByRole('button', wholeName).title).toContain('Shows the rest');
        expect(screen.getByRole('button', orderName).title).toContain('Puts the newest');
        unmount();

        renderLog({}, { whole: whole({ on: true }), orderControl: order({ order: 'newest' }) });
        expect(screen.getByRole('button', wholeName).title).toContain('Click to show only');
        expect(screen.getByRole('button', orderName).title).toContain('Click to put the oldest');
    });
});

describe('ChatLog copy button on a message', () => {
    it('hands a message to the copy handler, and leaves the button out when switched off', () => {
        const onCopyMessage = vi.fn();
        const { unmount } = renderLog({}, { onCopyMessage });
        fireEvent.click(screen.getAllByRole('button', { name: 'Copy this message' })[0]);
        expect(onCopyMessage).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
        unmount();

        renderLog({ showMessageCopy: false }, { onCopyMessage });
        expect(screen.queryByRole('button', { name: 'Copy this message' })).toBeNull();
    });

    it('leaves it out of a snapshot, which has no clipboard to copy to', () => {
        render(
            <ChatLog
                conversation={conversation}
                settings={{ dateSeparators: false }}
                onCopyMessage={vi.fn()}
                layout={{ snapshotData: { chatbox: { firstVisibleIndex: 0, openId: null } } }}
            />
        );
        expect(screen.queryByRole('button', { name: 'Copy this message' })).toBeNull();
    });
});

describe('ChatLog with the conversation widened', () => {
    const widened = [
        { ...message('1'), context: true },
        { ...message('2'), context: false },
        { ...message('3'), context: true },
    ];
    const whole = (over = {}) => ({
        on: true,
        widened: true,
        disabled: false,
        reason: '',
        onToggle: vi.fn(),
        ...over,
    });

    /** Render the widened conversation. */
    const renderWide = (props = {}) =>
        render(
            <ChatLog
                conversation={{
                    messages: widened,
                    participants: new Map(),
                    meta: {},
                    diagnostics: [],
                }}
                settings={{ dateSeparators: false }}
                rect={{ width: 900, height: 600 }}
                keyboard={keyboard}
                whole={whole()}
                {...props}
            />,
            { wrapper: Viewport }
        );

    it('draws the messages it was widened to reach as context, and the rest as answers', () => {
        const { container } = renderWide();
        const bubbles = [...container.querySelectorAll('[data-message-index]')];
        expect(bubbles.map((b) => b.getAttribute('data-context'))).toEqual(['true', null, 'true']);
        expect(bubbles[0].className).toMatch(/dimmed/);
        expect(bubbles[1].className).not.toMatch(/dimmed/);
    });

    it('says what is on screen, so nobody wonders why unselected messages are there', () => {
        renderWide();
        expect(screen.getByText('3 messages · 1 matching the selection')).toBeInTheDocument();
    });

    it('says it beneath the highlight summary rather than in its place', () => {
        // The two are wanted together: a keyword selected is exactly when a reader asks why the
        // other messages are there, and the summary is what says a keyword is selected at all.
        applyCss(objectCss());
        renderWide({
            highlights: {
                placement: {
                    bar: {
                        text: '1 selected value \u00b7 1 highlight in 1 message',
                        level: 'info',
                    },
                },
                settings: { category: { showLegend: false }, highlight: {} },
                answer: { kind: 'no-selection' },
                result: null,
                styles: null,
            },
        });
        const summary = screen.getByText('1 selected value \u00b7 1 highlight in 1 message');
        const shown = screen.getByText('3 messages \u00b7 1 matching the selection');
        expect(summary.nextElementSibling).toBe(shown);
        // Regression (#89): laid out as the footer of a message is, the two shared one row in small print.
        expect(getComputedStyle(summary.parentElement).display).toBe('block');
    });

    it('offers the toggle pressed, and says why when the cube cannot be widened', () => {
        const { unmount } = renderWide();
        expect(screen.getByRole('button', { name: 'Show whole conversations' })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
        unmount();

        renderWide({
            whole: whole({
                on: false,
                widened: false,
                disabled: true,
                reason: 'Whole conversations need Participant on a field, not an expression.',
            }),
        });
        const off = screen.getByRole('button', {
            name: 'Whole conversations need Participant on a field, not an expression.',
        });
        expect(off).toBeDisabled();
    });

    it('shows the toggle pressed the moment it is asked, before the widened rows arrive', () => {
        // The choice and the data are two things. The toggle answers the click at once; the summary
        // waits for rows that are really widened. A toggle that waited too looked like a button that
        // did nothing — the defect this split exists to prevent.
        renderWide({ whole: whole({ on: true, widened: false }) });
        expect(screen.getByRole('button', { name: 'Show whole conversations' })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
        expect(screen.queryByText(/matching the selection/)).toBeNull();
    });

    it('keeps saying what is on screen while widened rows are still up after turning it off', () => {
        // Turning the mode off takes an engine round trip to bring the strict rows back. Until they
        // arrive the widened ones are still drawn, context dimmed, and the summary stays to say why.
        renderWide({ whole: whole({ on: false, widened: true }) });
        expect(screen.getByRole('button', { name: 'Show whole conversations' })).toHaveAttribute(
            'aria-pressed',
            'false'
        );
        expect(screen.getByText('3 messages \u00b7 1 matching the selection')).toBeInTheDocument();
    });

    it('leaves the toggle out of a snapshot, which has no engine to widen with', () => {
        render(
            <ChatLog
                conversation={{
                    messages: widened,
                    participants: new Map(),
                    meta: {},
                    diagnostics: [],
                }}
                settings={{ dateSeparators: false }}
                whole={null}
                layout={{ snapshotData: { chatbox: { firstVisibleIndex: 0, openId: null } } }}
            />
        );
        expect(screen.queryByRole('button', { name: /whole conversations/i })).toBeNull();
    });
});

describe('ChatLog message order button', () => {
    const orderControl = (order = 'oldest') => ({ order, onToggle: vi.fn() });

    it('is pressed while the newest message is shown first, and flips the order when clicked', () => {
        const control = orderControl('oldest');
        const { rerender } = renderLog({ order: 'oldest' }, { orderControl: control });
        const button = screen.getByRole('button', { name: 'Show newest first' });
        expect(button).toHaveAttribute('aria-pressed', 'false');
        expect(button).toHaveAttribute('type', 'button');
        fireEvent.click(button);
        expect(control.onToggle).toHaveBeenCalledTimes(1);

        rerender(
            <Viewport>
                <ChatLog
                    conversation={conversation}
                    settings={{ dateSeparators: false, order: 'newest' }}
                    rect={{ width: 900, height: 600 }}
                    keyboard={keyboard}
                    orderControl={orderControl('newest')}
                />
            </Viewport>
        );
        expect(screen.getByRole('button', { name: 'Show newest first' })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
    });

    it('starts the list again at its top when the order flips, and not otherwise', () => {
        /** Render the log in an order, with a text size. */
        const log = (order, fontSize = 0) => (
            <Viewport>
                <ChatLog
                    conversation={conversation}
                    settings={{ dateSeparators: false, order, fontSize }}
                    rect={{ width: 900, height: 600 }}
                    keyboard={keyboard}
                    orderControl={orderControl(order)}
                />
            </Viewport>
        );
        const { rerender } = render(log('oldest'));
        const list = () => screen.getByRole('list', { name: /^Conversation,/ });
        const first = list();
        rerender(log('oldest', 18));
        expect(list()).toBe(first);
        // A list drawn afresh starts at its first message; one kept would hold the reader's old place,
        // now at the far end.
        rerender(log('newest', 18));
        expect(list()).not.toBe(first);
    });

    /** Two messages in an order, as the object hands them over: a flip reverses the messages. */
    const ordered = (order) => (
        <Viewport>
            <ChatLog
                conversation={{
                    ...conversation,
                    messages: order === 'newest' ? [...MESSAGES].reverse() : MESSAGES,
                }}
                settings={{ dateSeparators: false, order }}
                rect={{ width: 900, height: 600 }}
                keyboard={keyboard}
                orderControl={orderControl(order)}
            />
        </Viewport>
    );
    const nextFrame = () => act(() => new Promise((done) => requestAnimationFrame(() => done())));
    const rows = () => [...document.querySelectorAll('[data-message-index]')];

    it('leaves focus on the button, and the tab stop on the first message, after a flip', async () => {
        const { rerender } = render(ordered('oldest'));
        // The reader moves to the first message, then goes to the button.
        fireEvent.keyDown(screen.getByRole('list', { name: /^Conversation,/ }), { key: 'Home' });
        await nextFrame();
        expect(document.activeElement).toBe(rows()[0]);
        const button = screen.getByRole('button', { name: 'Show newest first' });
        button.focus();

        rerender(ordered('newest'));
        await nextFrame();
        expect(document.activeElement).toBe(button);
        expect(rows().map((row) => row.tabIndex)).toEqual([0, -1]);
        expect(rows()[0]).toHaveTextContent('reload again');
    });

    it('leaves the button out when it is switched off, and out of a snapshot', () => {
        renderLog({ showTextSize: false });
        expect(screen.queryByRole('button', { name: 'Show newest first' })).toBeNull();

        const snapshot = render(
            <ChatLog
                conversation={conversation}
                settings={{ dateSeparators: false }}
                layout={{ snapshotData: { chatbox: { firstVisibleIndex: 0, openId: null } } }}
                orderControl={orderControl('newest')}
            />
        );
        expect(
            within(snapshot.container).queryByRole('button', { name: 'Show newest first' })
        ).toBeNull();
    });

    it('brings the bar on its own, with every other control in it switched off', () => {
        renderLog({ showTextSize: false }, { orderControl: orderControl() });
        expect(screen.getByRole('button', { name: 'Show newest first' })).toBeInTheDocument();
    });
});
