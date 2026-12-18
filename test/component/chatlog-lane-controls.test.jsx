import { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { VirtuosoMockContext } from 'react-virtuoso';
import ChatLog from '../../src/ui/ChatLog';
import { buildBoard, laneWindowStart } from '../../src/chat/lanes';
import { createConversationFinder } from '../../src/highlight/conversation-finder';

/** Wrap in the mock viewport Virtuoso needs to render rows in jsdom. */
function Viewport({ children }) {
    return (
        <VirtuosoMockContext.Provider value={{ viewportHeight: 800, itemHeight: 60 }}>
            {children}
        </VirtuosoMockContext.Provider>
    );
}

const ada = { key: 'Ada', elem: 10, label: 'Ada', color: '#4477aa', side: 'left' };

/** A message in a thread, at a cube row. The thread's element number is its last character's code. */
const message = (id, thread) => ({
    id,
    key: `k${id}`,
    elem: Number(id),
    body: `message ${id}`,
    bodyFormat: 'text',
    authorKey: 'Ada',
    author: ada,
    threadId: thread,
    threadElem: thread === '' ? -1 : thread.charCodeAt(thread.length - 1),
    rowIdx: Number(id),
    ts: null,
    tsText: null,
    kpis: [],
    state: 'O',
    merged: false,
    rowCount: 1,
    side: 'left',
});

// Ranked by latest activity, latest first: T4, T3, T2, T1, then the messages in no conversation,
// whose own message came first of all. The engine writes that lane's element number as -2.
const MESSAGES = [
    { ...message('1', ''), threadId: null, threadElem: -2 },
    message('2', 'T1'),
    message('3', 'T2'),
    message('4', 'T3'),
    message('5', 'T4'),
];

const settings = { dateSeparators: false, onBubbleClick: 'none' };
const keyboard = { enabled: true, active: true, blur: vi.fn() };

/** Render lanes, with the picking and stepping the object would hand down. */
function renderLanes({ max = 2, offset = 0, ...props } = {}) {
    const board = buildBoard(MESSAGES, { max, scroll: 'free', offset });
    const utils = render(
        <ChatLog
            conversation={{
                messages: board.messages,
                participants: new Map(),
                meta: { total: board.messages.length, truncated: false },
                diagnostics: [],
            }}
            board={board}
            settings={settings}
            rect={{ width: 900, height: 600 }}
            keyboard={keyboard}
            {...props}
        />,
        { wrapper: Viewport }
    );
    return { ...utils, board };
}

describe('lane headers that select their conversation', () => {
    const picking = (over = {}) => ({
        hint: 'Selects this conversation. Pick several, then confirm.',
        onPick: vi.fn(),
        ...over,
    });

    it('stays plain text while headers do not select', () => {
        renderLanes();
        expect(screen.queryByRole('button', { name: /T4/ })).toBeNull();
        expect(screen.getByText('T4')).toBeInTheDocument();
    });

    it('hands each header clicked to the picker, so several can be confirmed together', () => {
        const pick = picking();
        renderLanes({ lanePicking: pick });
        const header = screen.getByRole('button', { name: /T4/ });
        expect(header).toHaveAttribute('title', expect.stringContaining('confirm'));

        fireEvent.click(header);
        expect(pick.onPick).toHaveBeenLastCalledWith(expect.objectContaining({ label: 'T4' }));
        fireEvent.click(screen.getByRole('button', { name: /T3/ }));
        expect(pick.onPick).toHaveBeenLastCalledWith(expect.objectContaining({ label: 'T3' }));
        expect(pick.onPick).toHaveBeenCalledTimes(2);
    });

    it('leaves the lane for messages without a conversation unclickable', () => {
        // There is no value behind it to select, so a click could only ever do nothing.
        renderLanes({ max: 10, lanePicking: picking() });
        const none = screen.getByText('(no conversation)');
        expect(none.closest('button')).toBeNull();
    });

    it('takes no tab stop before Sense hands focus over, and none in a snapshot', () => {
        const { unmount } = renderLanes({
            lanePicking: picking(),
            keyboard: { enabled: true, active: false },
        });
        expect(screen.getByRole('button', { name: /T4/ })).toHaveAttribute('tabindex', '-1');
        unmount();

        renderLanes({
            lanePicking: picking(),
            layout: { snapshotData: { chatbox: { firstVisibleIndex: 0, openId: null } } },
        });
        expect(screen.queryByRole('button', { name: /T4/ })).toBeNull();
    });
});

describe('stepping the window of conversations', () => {
    const steps = (board, onStep) => ({
        first: board.first,
        shown: board.lanes.length,
        total: board.total,
        onStep,
    });

    it('says where the window is and walks it a page at a time', () => {
        const onStep = vi.fn();
        const { board } = renderLanes({ max: 2 });
        const { unmount } = renderLanes({ max: 2, laneSteps: steps(board, onStep) });
        const group = screen.getByRole('group', { name: 'Conversations shown' });
        expect(within(group).getByText('1–2 of 5')).toBeInTheDocument();
        // At the start of the ranking there is nothing earlier to step to.
        expect(
            within(group).getByRole('button', { name: 'Previous conversations' })
        ).toBeDisabled();

        fireEvent.click(within(group).getByRole('button', { name: 'Next conversations' }));
        expect(onStep).toHaveBeenCalledWith(1);
        unmount();

        const moved = renderLanes({ max: 2, offset: 2 });
        renderLanes({ max: 2, offset: 2, laneSteps: steps(moved.board, onStep) });
        expect(screen.getByText('3–4 of 5')).toBeInTheDocument();
    });

    it('clamps the window to what there is, rather than running off the end', () => {
        const { board } = renderLanes({ max: 2, offset: 99 });
        expect(board.first).toBe(3);
        expect(board.lanes.map((lane) => lane.label)).toEqual(['T1', '(no conversation)']);
    });

    it('leaves the group out when every conversation is already shown', () => {
        renderLanes({ max: 10 });
        expect(screen.queryByRole('group', { name: 'Conversations shown' })).toBeNull();
    });
});

describe('paging from the ends of the lane headers', () => {
    /** Lanes that really step, as the object steps them, starting at an offset. */
    function Stepping({ max, start, scroll, meta, search = null }) {
        const [offset, setOffset] = useState(start);
        const board = buildBoard(MESSAGES, { max, scroll, offset });
        return (
            <ChatLog
                conversation={{
                    messages: board.messages,
                    participants: new Map(),
                    meta: { total: board.messages.length, truncated: false, ...meta },
                    diagnostics: [],
                }}
                board={board}
                settings={settings}
                rect={{ width: 900, height: 600 }}
                keyboard={keyboard}
                search={search}
                laneSteps={{
                    first: board.first,
                    shown: board.lanes.length,
                    total: board.total,
                    onStep: (direction) =>
                        setOffset(laneWindowStart(board.first + direction * max, max, board.total)),
                }}
            />
        );
    }
    const renderStepping = ({ max = 2, start = 0, scroll = 'free', meta = {}, search } = {}) =>
        render(<Stepping max={max} start={start} scroll={scroll} meta={meta} search={search} />, {
            wrapper: Viewport,
        });
    const names = (container) =>
        [...container.querySelectorAll('section')].map((s) => s.getAttribute('aria-label'));

    it.each(['free', 'linked'])('brings the conversations beyond the lanes, %s', (scroll) => {
        const { container } = renderStepping({ scroll });
        expect(names(container)).toEqual(['T4', 'T3']);

        fireEvent.click(screen.getByRole('button', { name: '3 next conversations' }));
        expect(names(container)).toEqual(['T2', 'T1']);
        expect(screen.getByRole('button', { name: '1 next conversation' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: '2 previous conversations' }));
        expect(names(container)).toEqual(['T4', 'T3']);
    });

    it('stays in place at an end, doing nothing, so no click lands on the header instead', () => {
        const { container } = renderStepping();
        const back = screen.getByRole('button', { name: 'No previous conversations' });
        expect(back).toHaveAttribute('aria-disabled', 'true');
        fireEvent.click(back);
        expect(names(container)).toEqual(['T4', 'T3']);
    });

    it.each(['free', 'linked'])(
        'keeps the focus of a reader who pages by keyboard, %s',
        (scroll) => {
            // The button goes with its lane's header, and focus with it, unless it is handed on.
            renderStepping({ max: 1, scroll });
            screen.getByRole('button', { name: '4 next conversations' }).focus();
            for (const left of ['3 next conversations', '2 next conversations']) {
                fireEvent.click(document.activeElement);
                expect(document.activeElement).toHaveAccessibleName(left);
            }
            fireEvent.click(document.activeElement);
            fireEvent.click(document.activeElement);
            expect(document.activeElement).toHaveAccessibleName('No next conversations');
        }
    );

    it.each([
        ['next', '3 next conversations'],
        ['greyed-out previous', 'No previous conversations'],
    ])(
        'leaves the search starting where the reader is, after a click on the %s button',
        (_, name) => {
            // The button sits in the first or the last lane, which is not the one being read: a search
            // that started there would pass over the matches in the lanes before it.
            const search = {
                finder: createConversationFinder(),
                initialQuery: '',
                onQueryChange: vi.fn(),
            };
            const { container } = renderStepping({ search });
            // Reading the lane the button is not in.
            const lanes = container.querySelectorAll('section');
            const reading = name.startsWith('No') ? 1 : 0;
            fireEvent.pointerDown(lanes[reading].querySelector('[role="list"]'));

            const button = screen.getByRole('button', { name });
            fireEvent.pointerDown(button.querySelector('svg'));
            act(() => button.focus());
            fireEvent.click(button);

            const box = screen.getByRole('searchbox');
            fireEvent.change(box, { target: { value: 'message' } });
            fireEvent.keyDown(box, { key: 'Enter' });
            expect(screen.getByText(`${reading + 1} of 2`)).toBeInTheDocument();
        }
    );

    it('gives the line above the lanes back to the messages, unless it has more to say', () => {
        const { unmount } = renderStepping();
        expect(screen.getByText('1–2 of 5')).toBeInTheDocument();
        expect(screen.queryByText('2 of 5 conversations')).toBeNull();
        unmount();

        renderStepping({
            meta: { truncated: true, truncatedTo: 'newest', rowsLoaded: 5000, total: 12000 },
        });
        expect(
            screen.getByText('2 of 5 conversations among the newest 5,000 of 12,000 rows')
        ).toBeInTheDocument();
    });

    it('is left out when every conversation is shown, and in an export', () => {
        renderLanes({ max: 2 });
        expect(screen.queryByRole('button', { name: /conversations?$/ })).toBeNull();
        // An export has no bar to count them, so the line stays.
        expect(screen.getByText('2 of 5 conversations')).toBeInTheDocument();
    });
});

describe('a lane header the engine refused', () => {
    it('is not drawn as picked, so nobody confirms a selection that never happened', () => {
        // A locked field answers false. A header green over a selection that did not happen is
        // worse than no feedback: the reader confirms what they believe they chose.
        const picked = new Set();
        renderLanes({
            lanePicking: {
                hint: 'Selects this conversation. Pick several, then confirm.',
                picked,
                onPick: () => {},
            },
        });
        const header = screen.getByRole('button', { name: /T4/ });
        expect(header).toHaveAttribute('aria-pressed', 'false');
    });

    it('is drawn as picked once it is in the picked set', () => {
        const board = buildBoard(MESSAGES, { max: 2, scroll: 'free' });
        const { key, label } = board.lanes[0];
        renderLanes({
            lanePicking: {
                hint: 'Selects this conversation. Pick several, then confirm.',
                picked: new Set([key]),
                onPick: () => {},
            },
        });
        expect(screen.getByRole('button', { name: new RegExp(label) })).toHaveAttribute(
            'aria-pressed',
            'true'
        );
    });
});

describe('automatic density with conversations side by side', () => {
    // Decided in #42, option 3: automatic density follows each lane's width, as for a tile that
    // narrow, and is documented rather than changed. These pin the decision, so changing it is a
    // choice somebody makes on purpose rather than a side effect.
    const densityOf = (container) =>
        container.querySelector('[data-density]')?.getAttribute('data-density');

    it('draws three lanes on an 810-pixel object at ultra: each lane is 270 pixels', () => {
        const { container } = renderLanes({ max: 3, rect: { width: 810, height: 600 } });
        expect(densityOf(container)).toBe('ultra');
    });

    it('draws wider lanes roomier: two on a 900-pixel object are 450 pixels each', () => {
        const { container } = renderLanes({ max: 2, rect: { width: 900, height: 600 } });
        expect(densityOf(container)).toBe('compact');
    });

    it('takes a density set in the panel over the lane width, for every lane', () => {
        const { container } = renderLanes({
            max: 3,
            rect: { width: 810, height: 600 },
            settings: { ...settings, density: 'comfortable' },
        });
        expect(densityOf(container)).toBe('comfortable');
    });
});
