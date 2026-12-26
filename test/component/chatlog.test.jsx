import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VirtuosoMockContext } from 'react-virtuoso';
import ChatLog, { isSelectable } from '../../src/ui/ChatLog';
import { ZONE_NAMES, inTimeZone } from '../helpers/time-zones';

/** Virtuoso measures with the real DOM; jsdom has no layout, so mock the viewport. */
function renderList(ui) {
    return render(ui, {
        wrapper: ({ children }) => (
            <VirtuosoMockContext.Provider value={{ viewportHeight: 800, itemHeight: 60 }}>
                {children}
            </VirtuosoMockContext.Provider>
        ),
    });
}

/** A timestamp as a Qlik timestamp gives it: a wall-clock time, read as UTC. */
const at = (y, m, d, h = 12, min = 0) => Date.UTC(y, m - 1, d, h, min);

const message = (over = {}) => ({
    id: 'm1',
    elem: 1,
    body: 'hello',
    bodyFormat: 'text',
    authorKey: 'Ada',
    author: { key: 'Ada', elem: 10, label: 'Ada', color: '#4477aa', side: 'left' },
    ts: null,
    tsText: null,
    threadId: null,
    kind: null,
    media: [],
    accent: null,
    badge: null,
    kpis: [],
    state: 'O',
    rowIdx: 0,
    merged: false,
    rowCount: 1,
    side: 'left',
    ...over,
});

const conversation = (messages) => ({
    messages,
    participants: new Map(),
    meta: { total: messages.length, loaded: messages.length, truncated: false, mergedCount: 0 },
    diagnostics: [],
});

describe('ChatLog date separators', () => {
    const twoDays = [
        message({ id: '1', body: 'first', ts: at(2026, 9, 8, 9) }),
        message({ id: '2', body: 'second', ts: at(2026, 9, 9, 9) }),
    ];

    it('renders a heading per day', () => {
        renderList(<ChatLog conversation={conversation(twoDays)} settings={{}} />);
        expect(screen.getByText('first')).toBeInTheDocument();
        expect(screen.getByText('second')).toBeInTheDocument();
        // Two distinct days means two headings.
        expect(screen.getAllByText(/\d|Today|Yesterday/).length).toBeGreaterThanOrEqual(2);
    });

    it('renders no headings when the setting is off', () => {
        const { container } = renderList(
            <ChatLog conversation={conversation(twoDays)} settings={{ dateSeparators: false }} />
        );
        expect(container.innerHTML).not.toMatch(/separator/);
    });

    it('renders no headings when nothing can be dated', () => {
        const { container } = renderList(
            <ChatLog
                conversation={conversation([message({ id: '1' }), message({ id: '2' })])}
                settings={{}}
            />
        );
        expect(container.innerHTML).not.toMatch(/separator/);
    });

    it.each(ZONE_NAMES)('shows each message under the day the data holds in %s', (zone) => {
        // Regression (GOTCHAS 32): read by the reader's clock, the message at 23:30 went under the next
        // day east of UTC, and the one at 00:30 under the day before west of it.
        const day = (y, m, d) =>
            new Intl.DateTimeFormat(undefined, {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                timeZone: 'UTC',
            }).format(Date.UTC(y, m - 1, d));
        const messages = [
            message({ id: '1', body: 'late', ts: at(2020, 2, 28, 23, 30) }),
            message({ id: '2', body: 'early', ts: at(2020, 2, 29, 0, 30) }),
        ];
        inTimeZone(zone, () => {
            const { container } = renderList(
                <ChatLog conversation={conversation(messages)} settings={{ virtualize: false }} />
            );
            // Separators and messages in the order they are drawn: each day, then its message.
            const drawn = [...container.querySelectorAll('[class*="separator"], [data-row]')].map(
                (node) =>
                    node.hasAttribute('data-row')
                        ? messages[node.dataset.row].body
                        : node.textContent
            );
            expect(drawn).toEqual([day(2020, 2, 28), 'late', day(2020, 2, 29), 'early']);
        });
    });

    it.each(ZONE_NAMES)(
        'says Today and Yesterday by the clock a snapshot recorded, drawn in %s',
        (zone) => {
            // An export is drawn again on the server, on a clock of its own; a story is viewed later.
            const messages = [
                message({ id: '1', body: 'late', ts: at(2020, 2, 28, 23, 30) }),
                message({ id: '2', body: 'early', ts: at(2020, 2, 29, 0, 30) }),
            ];
            // Taken at 00:40 on 29 February 2020 on the reader's clock.
            const today = Date.UTC(2020, 1, 29, 0, 40);
            const layout = {
                snapshotData: { chatbox: { firstVisibleIndex: 0, openId: null, today } },
            };
            inTimeZone(zone, () => {
                const { container } = renderList(
                    <ChatLog conversation={conversation(messages)} settings={{}} layout={layout} />
                );
                const separators = [...container.querySelectorAll('[class*="separator"]')];
                expect(separators.map((node) => node.textContent)).toEqual(['Yesterday', 'Today']);
            });
        }
    );

    it('shows every message even when grouped', () => {
        // A groupCounts array that does not sum to the message count silently
        // drops messages off the end of the list.
        const many = [
            message({ id: '1', body: 'a', ts: at(2026, 9, 8) }),
            message({ id: '2', body: 'b', ts: at(2026, 9, 8) }),
            message({ id: '3', body: 'c', ts: at(2026, 9, 9) }),
        ];
        renderList(<ChatLog conversation={conversation(many)} settings={{}} />);
        for (const body of ['a', 'b', 'c']) {
            expect(screen.getByText(body)).toBeInTheDocument();
        }
    });
});

describe('ChatLog when the date separators go', () => {
    // Regression (GOTCHAS 76): the library went on with the days it was given last, and counted their
    // headings as messages. These tests run on the library itself.
    const dated = [8, 9, 10].map((day) =>
        message({ id: String(day), body: `day ${day}`, ts: at(2026, 9, day) })
    );
    const undated = ['a', 'b', 'c'].map((id) => message({ id, body: `undated ${id}` }));
    const bodies = (container) =>
        [...container.querySelectorAll('[data-message-index]')].map(
            (row) => /(day \d+|undated \w)/.exec(row.textContent)?.[0]
        );

    it('shows every message once the setting is off', () => {
        const all = conversation([...dated, ...undated]);
        const { container, rerender } = renderList(<ChatLog conversation={all} settings={{}} />);
        const shown = ['day 8', 'day 9', 'day 10', 'undated a', 'undated b', 'undated c'];
        expect(bodies(container)).toEqual(shown);
        expect(container.innerHTML).toMatch(/separator/);

        rerender(<ChatLog conversation={all} settings={{ dateSeparators: false }} />);
        expect(bodies(container)).toEqual(shown);
        expect(container.innerHTML).not.toMatch(/separator/);
    });

    it('shows every message of a selection that leaves only messages without a timestamp', () => {
        const { container, rerender } = renderList(
            <ChatLog conversation={conversation([...dated, ...undated])} settings={{}} />
        );
        rerender(<ChatLog conversation={conversation(undated)} settings={{}} />);
        expect(bodies(container)).toEqual(['undated a', 'undated b', 'undated c']);
        expect(container.innerHTML).not.toMatch(/separator/);
    });

    it('leaves the keyboard with the message that has it', async () => {
        const props = {
            conversation: conversation([...dated, ...undated]),
            keyboard: { enabled: true, active: true, blur: () => {} },
        };
        const { container, rerender } = renderList(<ChatLog {...props} settings={{}} />);
        const bubble = () => container.querySelector('[data-message-index="4"]');
        fireEvent.keyDown(container.querySelector('[role="list"]'), { key: 'End' });
        fireEvent.keyDown(container.querySelector('[role="list"]'), { key: 'ArrowUp' });
        await waitFor(() => expect(bubble()).toHaveFocus());

        const before = bubble();
        rerender(<ChatLog {...props} settings={{ dateSeparators: false }} />);
        expect(before).not.toBeInTheDocument();
        await waitFor(() => expect(bubble()).toHaveFocus());
    });
});

describe('ChatLog density', () => {
    it('tags the root with the resolved density', () => {
        const { container } = renderList(
            <ChatLog
                conversation={conversation([message()])}
                settings={{}}
                rect={{ width: 900, height: 600 }}
            />
        );
        expect(container.querySelector('[data-density="comfortable"]')).toBeTruthy();
    });

    it('tightens for a narrow object', () => {
        const { container } = renderList(
            <ChatLog
                conversation={conversation([message()])}
                settings={{}}
                rect={{ width: 300, height: 600 }}
            />
        );
        expect(container.querySelector('[data-density="ultra"]')).toBeTruthy();
    });

    it('honours an explicit density over the measured size', () => {
        const { container } = renderList(
            <ChatLog
                conversation={conversation([message()])}
                settings={{ density: 'comfortable' }}
                rect={{ width: 200, height: 200 }}
            />
        );
        expect(container.querySelector('[data-density="comfortable"]')).toBeTruthy();
    });
});

describe('ChatLog keyboard navigation', () => {
    const five = Array.from({ length: 5 }, (_, i) =>
        message({ id: String(i + 1), body: `msg ${i + 1}` })
    );

    /** Sense manages keyboard handling and has handed focus to this object. */
    const active = { enabled: true, active: true, blur: () => {} };
    /** Sense manages keyboard handling and has NOT handed focus over. */
    const inactive = { enabled: true, active: false, blur: () => {} };

    /** Everything in `node` that a Tab press would reach: explicit stops and implicit ones alike. */
    const tabbables = (node) => [
        ...node.querySelectorAll('[tabindex="0"], button:not([tabindex]), a[href]:not([tabindex])'),
    ];

    it('costs the same tab stops whether it holds five messages or fifty', () => {
        // The point of roving tabindex. Counting stops rather than asserting one: the focused row
        // carries its own controls — Details, the copy button — and what must never happen is the
        // count growing with the conversation. A virtualized list draws twenty rows, so a control
        // tabbable on every drawn row would be twenty presses to tab past.
        const fifty = Array.from({ length: 50 }, (_, i) =>
            message({ id: String(i + 1), body: `msg ${i + 1}` })
        );
        const props = {
            settings: { showTextSize: false },
            keyboard: active,
            onCopyMessage: () => {},
        };
        const small = renderList(<ChatLog conversation={conversation(five)} {...props} />);
        const smallStops = tabbables(small.container).length;
        small.unmount();

        const large = renderList(<ChatLog conversation={conversation(fifty)} {...props} />);
        expect(tabbables(large.container)).toHaveLength(smallStops);
        // And exactly one message is the one focus rests on.
        expect(large.container.querySelectorAll('[data-message-index][tabindex="0"]')).toHaveLength(
            1
        );
    });

    it("makes the virtualizer's own scroller non-tabbable", () => {
        // react-virtuoso sets tabIndex=0 on its scroller by default. Left alone that is a stop for
        // the list present even when Sense has not handed focus over, so the roving tabindex would
        // not govern. Pinned here because a virtuoso upgrade could reintroduce it.
        const { container } = renderList(
            <ChatLog
                conversation={conversation(five)}
                settings={{ showTextSize: false }}
                keyboard={active}
            />
        );
        // Every stop the list offers belongs to the focused message: its bubble, or a control
        // inside that row. The scroller is neither. And there is at least one — a loop over nothing
        // passes, and a conversation with no stop at all is the other way this can break.
        const stops = tabbables(container);
        expect(stops.length).toBeGreaterThan(0);
        for (const stop of stops) {
            expect(stop.closest('[data-row]'), stop.outerHTML.slice(0, 70)).not.toBeNull();
        }
    });

    it('exposes NO tab stop when Sense has not handed focus over', () => {
        // The bar is drawn here, so this covers its controls too: nothing in the object takes a tab
        // stop until Sense hands focus over, or a sheet of chatboxes would take dozens to tab past.
        const { container } = renderList(
            <ChatLog conversation={conversation(five)} settings={{}} keyboard={inactive} />
        );
        expect(container.querySelector('[class*="toolStrip"]')).not.toBeNull();
        expect(container.querySelectorAll('[tabindex="0"]')).toHaveLength(0);
    });

    it('moves focus with arrow keys', () => {
        const { container } = renderList(
            <ChatLog conversation={conversation(five)} settings={{}} keyboard={active} />
        );
        const list = container.querySelector('[role="list"]');

        fireEvent.keyDown(list, { key: 'ArrowDown' });
        expect(container.querySelector('[data-message-index="0"][tabindex="0"]')).toBeTruthy();

        fireEvent.keyDown(list, { key: 'ArrowDown' });
        expect(container.querySelector('[data-message-index="1"][tabindex="0"]')).toBeTruthy();

        fireEvent.keyDown(list, { key: 'ArrowUp' });
        expect(container.querySelector('[data-message-index="0"][tabindex="0"]')).toBeTruthy();
    });

    it('jumps to either end with Home and End', () => {
        const { container } = renderList(
            <ChatLog conversation={conversation(five)} settings={{}} keyboard={active} />
        );
        const list = container.querySelector('[role="list"]');
        fireEvent.keyDown(list, { key: 'End' });
        expect(container.querySelector('[data-message-index="4"][tabindex="0"]')).toBeTruthy();
        fireEvent.keyDown(list, { key: 'Home' });
        expect(container.querySelector('[data-message-index="0"][tabindex="0"]')).toBeTruthy();
    });

    it('opens and closes the detail with Enter and Escape', () => {
        const { container } = renderList(
            <ChatLog
                conversation={conversation(five)}
                settings={{}}
                rect={{ width: 900, height: 600 }}
                keyboard={active}
            />
        );
        const list = container.querySelector('[role="list"]');
        fireEvent.keyDown(list, { key: 'ArrowDown' });
        fireEvent.keyDown(list, { key: 'Enter' });
        expect(screen.getByLabelText('Message details')).toBeInTheDocument();

        fireEvent.keyDown(list, { key: 'Escape' });
        expect(screen.queryByLabelText('Message details')).not.toBeInTheDocument();
    });

    it('hands focus back to Sense on Escape when no detail is open', () => {
        // Otherwise the reader is trapped in the conversation and cannot tab on
        // to the rest of the sheet.
        let blurred = null;
        const keyboard = {
            enabled: true,
            active: true,
            blur: (v) => {
                blurred = v;
            },
        };
        const { container } = renderList(
            <ChatLog conversation={conversation(five)} settings={{}} keyboard={keyboard} />
        );
        const list = container.querySelector('[role="list"]');
        fireEvent.keyDown(list, { key: 'ArrowDown' });
        fireEvent.keyDown(list, { key: 'Escape' });
        expect(blurred).toBe(true);
    });

    it('ignores keys entirely when it may not hold focus', () => {
        const { container } = renderList(
            <ChatLog conversation={conversation(five)} settings={{}} keyboard={inactive} />
        );
        const list = container.querySelector('[role="list"]');
        fireEvent.keyDown(list, { key: 'ArrowDown' });
        expect(container.querySelectorAll('[tabindex="0"]')).toHaveLength(0);
    });

    it('keeps focus on the same message when a selection moves it to another index', () => {
        const { container, rerender } = renderList(
            <ChatLog conversation={conversation(five)} settings={{}} keyboard={active} />
        );
        const list = container.querySelector('[role="list"]');
        fireEvent.keyDown(list, { key: 'ArrowDown' });
        fireEvent.keyDown(list, { key: 'ArrowDown' });
        fireEvent.keyDown(list, { key: 'ArrowDown' });
        // A selection removes the first message: "msg 3" is now at index 1.
        rerender(
            <ChatLog conversation={conversation(five.slice(1))} settings={{}} keyboard={active} />
        );
        const stops = container.querySelectorAll('[data-message-index][tabindex="0"]');
        expect(stops).toHaveLength(1);
        expect(stops[0].getAttribute('data-message-index')).toBe('1');
        expect(stops[0].textContent).toContain('msg 3');
    });

    it('gives the tab stop back to the first message when the focused one is gone', () => {
        const { container, rerender } = renderList(
            <ChatLog conversation={conversation(five)} settings={{}} keyboard={active} />
        );
        const list = container.querySelector('[role="list"]');
        fireEvent.keyDown(list, { key: 'End' });
        rerender(
            <ChatLog
                conversation={conversation(five.slice(0, 3))}
                settings={{}}
                keyboard={active}
            />
        );
        const stops = container.querySelectorAll('[data-message-index][tabindex="0"]');
        expect(stops).toHaveLength(1);
        expect(stops[0].getAttribute('data-message-index')).toBe('0');
    });

    it('announces how many messages the list holds', () => {
        renderList(<ChatLog conversation={conversation(five)} settings={{}} keyboard={active} />);
        expect(screen.getByLabelText('Conversation, 5 messages')).toBeInTheDocument();
    });

    it('announces a conversation of one message as one', () => {
        renderList(
            <ChatLog
                conversation={conversation(five.slice(0, 1))}
                settings={{}}
                keyboard={active}
            />
        );
        expect(screen.getByLabelText('Conversation, 1 message')).toBeInTheDocument();
    });
});

describe('ChatLog keys on the controls inside a message', () => {
    // The browser presses a focused button with Enter and Space, and opens a focused link with Enter, but
    // only while nobody prevents it. user-event does as the browser does; fireEvent would not.
    const active = { enabled: true, active: true, blur: () => {} };
    const two = [
        message({
            id: '1',
            key: 'k1',
            body: 'It is in [the log](https://example.com/log).',
            bodyFormat: 'markdown',
        }),
        message({ id: '2', key: 'k2', body: 'Thanks' }),
    ];
    const details = () => screen.queryByLabelText('Message details');
    const KEYS = [
        ['Enter', '{Enter}'],
        ['Space', ' '],
    ];

    /** Wait until a message has focus, which follows an arrow key on the next frame. */
    const messageFocused = (container, index) =>
        waitFor(() =>
            expect(container.querySelector(`[data-message-index="${index}"]`)).toHaveFocus()
        );

    /** Render the conversation, go to its first message with the arrow key, then to a control in it. */
    async function onControl(role, name, props = {}) {
        const user = userEvent.setup();
        const { container } = renderList(
            <ChatLog
                conversation={conversation(two)}
                settings={{ dateSeparators: false }}
                rect={{ width: 900, height: 600 }}
                keyboard={active}
                {...props}
            />
        );
        fireEvent.keyDown(container.querySelector('[role="list"]'), { key: 'ArrowDown' });
        await messageFocused(container, 0);
        const control = screen.getAllByRole(role, { name })[0];
        act(() => control.focus());
        return { container, user, control };
    }

    it.each(KEYS)('copies the message with %s on its copy button', async (_, key) => {
        const onCopyMessage = vi.fn();
        const { user } = await onControl('button', 'Copy this message', { onCopyMessage });
        await user.keyboard(key);
        expect(onCopyMessage).toHaveBeenCalledTimes(1);
        expect(onCopyMessage).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
        expect(details()).toBeNull();
    });

    it.each(KEYS)('opens the details with %s on Details, and closes them again', async (_, key) => {
        const { user } = await onControl('button', 'Details');
        // Answered by the button and the list both, one press would open and close them.
        await user.keyboard(key);
        expect(details()).toBeInTheDocument();
        await user.keyboard(key);
        expect(details()).toBeNull();
    });

    it('opens a link in the text with Enter, and the details with Space, which no link answers', async () => {
        const { user, control } = await onControl('link', 'the log');
        const opened = vi.fn((event) => event.preventDefault());
        control.addEventListener('click', opened);
        await user.keyboard('{Enter}');
        expect(opened).toHaveBeenCalledTimes(1);
        expect(details()).toBeNull();

        await user.keyboard(' ');
        expect(opened).toHaveBeenCalledTimes(1);
        expect(details()).toBeInTheDocument();
    });

    it('still moves on, and still closes the details, from a control', async () => {
        const { user, container } = await onControl('button', 'Copy this message', {
            onCopyMessage: vi.fn(),
        });
        await user.keyboard('{ArrowDown}');
        await messageFocused(container, 1);

        act(() => screen.getAllByRole('button', { name: 'Details' })[1].focus());
        await user.keyboard('{Enter}');
        expect(details()).toBeInTheDocument();
        await user.keyboard('{Escape}');
        expect(details()).toBeNull();
    });
});

describe('ChatLog snapshot rendering', () => {
    const ten = Array.from({ length: 10 }, (_, i) => message({ id: String(i), body: `msg ${i}` }));

    /** A layout as it arrives when Sense re-renders a snapshot. */
    const snapLayout = (state) => ({
        snapshotData: { chatbox: { firstVisibleIndex: 0, openId: null, ...state } },
    });

    it('renders EVERY message for a snapshot, ignoring the virtualize setting', () => {
        // The export browser photographs whatever it is given. A virtualized
        // render captures one screen and drops the rest, which reads as data
        // loss rather than a rendering choice.
        renderList(
            <ChatLog
                conversation={conversation(ten)}
                settings={{ virtualize: true }}
                layout={snapLayout()}
            />
        );
        for (let i = 0; i < 10; i += 1) {
            expect(screen.getByText(`msg ${i}`)).toBeInTheDocument();
        }
    });

    it('restores the detail that was open when the snapshot was taken', () => {
        renderList(
            <ChatLog
                conversation={conversation(ten)}
                settings={{}}
                rect={{ width: 900, height: 600 }}
                layout={snapLayout({ openId: '3' })}
            />
        );
        expect(screen.getByLabelText('Message details')).toBeInTheDocument();
    });

    it('opens nothing on an ordinary render', () => {
        renderList(
            <ChatLog
                conversation={conversation(ten)}
                settings={{}}
                rect={{ width: 900, height: 600 }}
                layout={{}}
            />
        );
        expect(screen.queryByLabelText('Message details')).not.toBeInTheDocument();
    });
});

describe('ChatLog bubbles that share a message id', () => {
    // Ids repeat legitimately (two authors sharing one) or through a data error.
    // normalize() gives each bubble a unique key; the view must key on it.
    const shared = [
        message({ id: '7', key: '7', body: 'first' }),
        message({ id: '7', key: '7#2', body: 'second' }),
    ];
    const active = { enabled: true, active: true, blur: () => {} };

    it('opens only the bubble that was activated', () => {
        const { container } = renderList(
            <ChatLog
                conversation={conversation(shared)}
                settings={{}}
                // Narrow enough for inline details, which render per row.
                rect={{ width: 300, height: 600 }}
                keyboard={active}
            />
        );
        const list = container.querySelector('[role="list"]');
        fireEvent.keyDown(list, { key: 'ArrowDown' });
        fireEvent.keyDown(list, { key: 'ArrowDown' });
        fireEvent.keyDown(list, { key: 'Enter' });

        expect(screen.getAllByRole('button', { name: 'Close' })).toHaveLength(1);
    });

    it('renders both in the export path without duplicate React keys', () => {
        const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
        renderList(
            <ChatLog
                conversation={conversation(shared)}
                settings={{}}
                layout={{ snapshotData: { chatbox: { firstVisibleIndex: 0, openId: null } } }}
            />
        );
        expect(screen.getByText('first')).toBeInTheDocument();
        expect(screen.getByText('second')).toBeInTheDocument();
        const keyWarnings = errors.mock.calls.filter((args) =>
            String(args[0]).includes('same key')
        );
        errors.mockRestore();
        expect(keyWarnings).toEqual([]);
    });
});

describe('ChatLog click gating', () => {
    const two = [message({ id: '1', body: 'one' }), message({ id: '2', body: 'two' })];

    it('offers a click only where the selection builder says it selects something', () => {
        const { container } = renderList(
            <ChatLog
                conversation={conversation(two)}
                settings={{ onBubbleClick: 'selectConversation' }}
                canSelect
                onSelect={() => {}}
                isMessageSelectable={(m) => m.id === '1'}
            />
        );
        expect(container.querySelector('[data-message-index="0"]').getAttribute('role')).toBe(
            'button'
        );
        expect(container.querySelector('[data-message-index="1"]').getAttribute('role')).toBeNull();
    });

    // In edit mode, an export render or an inactive object, src/index.js passes canSelect false
    // (clicksMaySelect). Found on Qlik Sense May 2026, where a click in edit mode selected an author.
    it('offers no message a click, by mouse or key, while selecting is not allowed', () => {
        const onSelect = vi.fn();
        const { container } = renderList(
            <ChatLog
                conversation={conversation(two)}
                settings={{ onBubbleClick: 'selectAuthor' }}
                rect={{ width: 900, height: 600 }}
                keyboard={{ enabled: true, active: true, blur: () => {} }}
                canSelect={false}
                onSelect={onSelect}
                isMessageSelectable={() => true}
            />
        );
        const bubbles = [...container.querySelectorAll('[data-message-index]')];
        expect(bubbles.map((bubble) => bubble.getAttribute('role'))).toEqual([null, null]);
        expect(bubbles.some((bubble) => /selectable/.test(bubble.className))).toBe(false);

        fireEvent.click(bubbles[0]);
        const list = container.querySelector('[role="list"]');
        fireEvent.keyDown(list, { key: 'ArrowDown' });
        fireEvent.keyDown(list, { key: ' ' });
        expect(onSelect).not.toHaveBeenCalled();
        // Reading the details is not a selection, and stays possible.
        expect(screen.getByLabelText('Message details')).toBeInTheDocument();
    });
});

describe('isSelectable', () => {
    it('keeps the author and message gates it always had', () => {
        const m = message();
        expect(isSelectable(m, 'selectAuthor')).toBe(true);
        expect(isSelectable(m, undefined)).toBe(true);
        expect(isSelectable({ ...m, elem: -2 }, 'selectMessage')).toBe(false);
    });

    it('refuses an action it cannot evaluate rather than guessing author', () => {
        expect(isSelectable(message(), 'selectConversation')).toBe(false);
        expect(isSelectable(message(), 'none')).toBe(false);
    });
});
