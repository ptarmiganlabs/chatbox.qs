import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import ChatLog from '../../src/ui/ChatLog';
import { buildBoard } from '../../src/chat/lanes';
import { applyCss, objectCss } from '../helpers/stylesheet';

// jsdom lays nothing out, so nothing here can be slow, or too high. What can be looked at is the style that
// decides how high the list is (GOTCHAS 72).

/** A message in a conversation, at a cube row. */
const message = (id, threadId) => ({
    id,
    key: `k${id}`,
    elem: Number(id),
    body: `message ${id}`,
    bodyFormat: 'text',
    authorKey: 'Ada',
    author: { key: 'Ada', elem: 10, label: 'Ada', color: '#4477aa', side: 'left' },
    threadId,
    threadElem: threadId.charCodeAt(1),
    rowIdx: Number(id),
    ts: null,
    tsText: null,
    kpis: [],
    state: 'O',
    merged: false,
    rowCount: 1,
    side: 'left',
});

const MESSAGES = [message('1', 'T1'), message('2', 'T2'), message('3', 'T1'), message('4', 'T2')];

/** Draw every message of the conversations, side by side when they are to scroll in some way. */
function draw(scroll) {
    const board = scroll ? buildBoard(MESSAGES, { max: 2, scroll }) : undefined;
    render(
        <ChatLog
            conversation={{
                messages: board?.messages ?? MESSAGES,
                participants: new Map(),
                meta: { total: MESSAGES.length, truncated: false },
                diagnostics: [],
            }}
            board={board}
            settings={{ dateSeparators: false, virtualize: false }}
            rect={{ width: 900, height: 600 }}
        />
    );
}

/** From a list out to the object: how high each part asks to be that stands in a column. */
function heightsAround(list) {
    const asked = [];
    for (let part = list; !part.className.includes('root'); part = part.parentElement) {
        const { display, flexDirection } = getComputedStyle(part.parentElement);
        if (display === 'flex' && flexDirection === 'column') {
            asked.push(getComputedStyle(part).flexBasis);
        }
    }
    return asked;
}

describe('how high the list is', () => {
    it.each([
        ['one conversation', undefined, 1, ['0%']],
        ['conversations that scroll together', 'linked', 1, ['0%', '0%']],
        ['conversations that scroll on their own', 'free', 2, ['0%', '0%', '0%']],
    ])('comes from the object, not from the messages: %s', (_, scroll, lists, asked) => {
        applyCss(objectCss());
        draw(scroll);
        const drawn = screen.getAllByRole('list');
        expect(drawn).toHaveLength(lists);
        // Not auto: every message is laid out to find that. Not 0 either, which is a list of no height in a
        // frame that has none of its own, where 0% is as high as the messages.
        for (const list of drawn) expect(heightsAround(list)).toEqual(asked);
    });
});
