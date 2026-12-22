import { describe, it, expect } from 'vitest';
import { buildBoard } from '../../src/chat/lanes';
import { HIGHLIGHT_KINDS } from '../../src/qix/highlight-source';
import {
    buildExportModel,
    dateSpanText,
    dayHeading,
    exportCounts,
    exportedOnText,
    laneAt,
    namesText,
    participantNames,
    partwayNote,
    truncationNote,
} from '../../src/export/export-model';

const people = {
    Ada: { key: 'Ada', label: 'Ada', color: '#4477aa' },
    Bob: { key: 'Bob', label: 'Bob', color: '#ee6677' },
    Cy: { key: 'Cy', label: 'Cy', color: '#228833' },
};

/** A message in a thread, dated by minutes into 8 September 2026 unless `ts` is given. */
const message = (
    id,
    thread,
    body,
    { author = 'Ada', minutes = null, ts, recipients = null } = {}
) => ({
    id,
    key: `k${id}`,
    body,
    bodyFormat: 'text',
    authorKey: author,
    author: people[author],
    recipients: recipients ? recipients.map((name) => people[name]) : null,
    threadId: thread,
    threadElem: thread === null ? -2 : 1,
    ts:
        ts !== undefined
            ? ts
            : minutes === null
              ? null
              : Date.UTC(2026, 8, 8, 9, 0) + minutes * 60000,
    tsText: null,
    side: author === 'Bob' ? 'right' : 'left',
});

const DAY = 86400000;

/** A view, as the object hands it over, of a list of messages without lanes. */
const listView = (messages, extra = {}) => ({
    conversation: { messages, meta: { truncated: false }, diagnostics: [] },
    board: null,
    settings: { groupGapSec: 120 },
    layout: { title: 'Support chats' },
    ...extra,
});

/** A view of messages side by side, in at most `max` lanes. */
const boardView = (messages, scroll = 'linked', extra = {}, max = 4) => {
    const board = buildBoard(messages, { max, scroll });
    return {
        conversation: { messages: board.messages, meta: { truncated: false }, diagnostics: [] },
        board,
        settings: { groupGapSec: 120 },
        layout: { title: 'Support chats' },
        ...extra,
    };
};

/** The bodies of the messages in each row, a day row as its label. */
const shape = (rows) =>
    rows.map((row) =>
        row.kind === 'day'
            ? `day:${row.label}`
            : row.cells.map((cell) => cell?.message.body ?? null)
    );

describe('buildExportModel, one conversation', () => {
    const messages = [
        message('1', 'T1', 'hello', { minutes: 0, recipients: ['Bob'] }),
        message('2', 'T1', 'are you there?', { minutes: 1, recipients: ['Bob'] }),
        message('3', 'T1', 'yes', { author: 'Bob', minutes: 2 }),
        message('4', 'T1', 'next day', { minutes: 60 * 24 + 5, recipients: ['Bob'] }),
    ];

    it('holds every message, with a day row where a day starts', () => {
        const model = buildExportModel(listView(messages));
        expect(shape(model.rows)).toEqual([
            `day:${dayHeading(messages[0].ts)}`,
            ['hello'],
            ['are you there?'],
            ['yes'],
            `day:${dayHeading(messages[3].ts)}`,
            ['next day'],
        ]);
        expect(model.columns).toEqual([{ label: null, count: 4 }]);
        expect(model.headed).toBe(false);
        expect(model.messageCount).toBe(4);
    });

    it('names a conversation of one thread after the thread, and says who, when and how many', () => {
        const model = buildExportModel(listView(messages));
        expect(model.heading).toBe('T1');
        expect(model.facts).toEqual(['Ada and Bob', dateSpanText(messages), '4 messages']);
        expect(model.title).toBe('Support chats');
        expect(model.conversationLabel).toBeNull();
    });

    it("names one that spans threads after the object's title, or Conversation without one", () => {
        const mixed = [...messages, message('5', 'T2', 'other', { minutes: 3 })];
        expect(buildExportModel(listView(mixed)).heading).toBe('Support chats');
        expect(buildExportModel(listView(mixed, { layout: { title: ' ' } })).heading).toBe(
            'Conversation'
        );
    });

    it('shows the author once per cluster, as the object does', () => {
        const model = buildExportModel(listView(messages));
        const cells = model.rows
            .filter((row) => row.kind === 'messages')
            .map((row) => row.cells[0]);
        expect(cells.map((cell) => cell.showAuthor)).toEqual([true, false, true, true]);
        // Each cell keeps the message's index, by which its highlights are found.
        expect(cells.map((cell) => cell.index)).toEqual([0, 1, 2, 3]);
    });

    it('leaves the days out when the object does', () => {
        const model = buildExportModel(listView(messages, { settings: { dateSeparators: false } }));
        expect(model.rows.every((row) => row.kind === 'messages')).toBe(true);
    });

    it('answers null with nothing to export', () => {
        expect(buildExportModel(listView([]))).toBeNull();
        expect(buildExportModel(null)).toBeNull();
    });

    it('says when the export was made, by the date', () => {
        const model = buildExportModel(listView(messages), { now: Date.UTC(2026, 10, 18, 12) });
        expect(model.footer).toBe(exportedOnText(Date.UTC(2026, 10, 18, 12)));
        expect(model.footer).toMatch(/^Exported .*2026/);
    });
});

describe('buildExportModel, conversations side by side', () => {
    // Lanes by latest activity: T2 first, then T1.
    const messages = [
        message('1', 'T1', 'one opens', { minutes: 0 }),
        message('2', 'T2', 'two opens', { author: 'Bob', minutes: 0 }),
        message('3', 'T2', 'two again', { author: 'Bob', minutes: 10 }),
        message('4', 'T1', 'one closes', { minutes: 11 }),
        message('5', 'T2', 'two closes', { author: 'Cy', minutes: 30 }),
    ];

    it('lines the conversations up in time, a column each, as linked lanes do', () => {
        const view = boardView(messages);
        const model = buildExportModel(view);
        expect(model.columns.map((column) => column.label)).toEqual(
            view.board.lanes.map((lane) => lane.label)
        );
        expect(model.headed).toBe(true);
        const t2 = view.board.lanes.findIndex((lane) => lane.label === 'T2');
        const rows = shape(model.rows).filter((row) => Array.isArray(row));
        // Every message once, each in its own conversation's column.
        const inT2 = rows.map((row) => row[t2]).filter(Boolean);
        expect(inT2).toEqual(['two opens', 'two again', 'two closes']);
        expect(rows.flat().filter(Boolean)).toHaveLength(5);
        expect(model.heading).toBe('Support chats');
        expect(model.facts.at(-1)).toBe('2 conversations · 5 messages');
    });

    it('names an untitled object by how many conversations it holds', () => {
        const model = buildExportModel(boardView(messages, 'linked', { layout: {} }));
        expect(model.heading).toBe('2 conversations');
    });

    it('packs each conversation on its own with free scrolling, with its day inside its column', () => {
        const view = boardView(messages, 'free');
        const model = buildExportModel(view);
        const t1 = view.board.lanes.findIndex((lane) => lane.label === 'T1');
        expect(model.rows.every((row) => row.kind === 'messages')).toBe(true);
        expect(model.rows.map((row) => row.cells[t1]?.message.body ?? null)).toEqual([
            'one opens',
            'one closes',
            null,
        ]);
        expect(model.rows[0].cells[t1].day).toBe(dayHeading(messages[0].ts));
        expect(model.rows[1].cells[t1].day).toBeNull();
    });

    it('exports one lane on its own, under its own name', () => {
        const view = boardView(messages);
        const t1 = view.board.lanes.findIndex((lane) => lane.label === 'T1');
        const model = buildExportModel(view, { lane: t1 });
        expect(model.heading).toBe('T1');
        expect(model.conversationLabel).toBe('T1');
        expect(model.columns).toEqual([{ label: 'T1', count: 2 }]);
        expect(model.headed).toBe(false);
        expect(shape(model.rows).filter((row) => Array.isArray(row))).toEqual([
            ['one opens'],
            ['one closes'],
        ]);
        // Indices are the board's, which the highlights are kept by.
        const index = model.rows.find((row) => row.kind === 'messages').cells[0].index;
        expect(view.conversation.messages[index].body).toBe('one opens');
    });

    it('exports every lane when the lane asked for is not on the board', () => {
        expect(buildExportModel(boardView(messages), { lane: 7 }).columns).toHaveLength(2);
    });
});

describe("buildExportModel, from the reader's place on", () => {
    /** Where the reader is: the message at the top of each conversation, by its body. */
    const placeAt = (view, ...bodies) => {
        const { messages } = view.conversation;
        return {
            messages,
            order: view.settings.order,
            starts: bodies.map((body) => messages.findIndex((each) => each.body === body)),
        };
    };
    const cellsOf = (model, column = 0) =>
        model.rows.filter((row) => row.kind === 'messages').map((row) => row.cells[column]);
    const partwayOf = (model) => model.notes.find((note) => note.kind === 'partway')?.text;

    // The first two are one cluster; the last is the next day.
    const messages = [
        message('1', 'T1', 'hello', { minutes: 0 }),
        message('2', 'T1', 'are you there?', { minutes: 1 }),
        message('3', 'T1', 'yes', { author: 'Bob', minutes: 2 }),
        message('4', 'T1', 'next day', { minutes: 60 * 24 + 5 }),
    ];

    it('starts a conversation there, naming the day and the author though neither starts there', () => {
        const view = listView(messages);
        const model = buildExportModel(view, { place: placeAt(view, 'are you there?') });
        expect(shape(model.rows)).toEqual([
            `day:${dayHeading(messages[0].ts)}`,
            ['are you there?'],
            ['yes'],
            `day:${dayHeading(messages[3].ts)}`,
            ['next day'],
        ]);
        expect(cellsOf(model)[0].showAuthor).toBe(true);
        // Indices stay the view's, which the highlights are kept by.
        expect(cellsOf(model).map((cell) => cell.index)).toEqual([1, 2, 3]);
    });

    it('describes what it holds, and says how many it left out', () => {
        const view = listView(messages);
        const model = buildExportModel(view, { place: placeAt(view, 'yes') });
        expect(model.columns).toEqual([{ label: null, count: 2 }]);
        expect(model.messageCount).toBe(2);
        expect(model.facts).toEqual(['Bob and Ada', dateSpanText(messages.slice(2)), '2 messages']);
        expect(partwayOf(model)).toBe('Starts partway: 2 older messages were left out.');
        // Still the same conversation, under the same name.
        expect(model.heading).toBe('T1');
    });

    it('says the newer ones were left out in Newest first', () => {
        const view = listView([...messages].reverse(), {
            settings: { groupGapSec: 120, order: 'newest' },
        });
        const model = buildExportModel(view, { place: placeAt(view, 'yes') });
        expect(shape(model.rows).filter(Array.isArray)).toEqual([
            ['yes'],
            ['are you there?'],
            ['hello'],
        ]);
        expect(partwayOf(model)).toBe('Starts partway: 1 newer message was left out.');
    });

    it('is the whole conversation, with no note, at the top of it', () => {
        const view = listView(messages);
        expect(buildExportModel(view, { place: placeAt(view, 'hello'), now: 0 })).toEqual(
            buildExportModel(view, { now: 0 })
        );
    });

    it('keeps its place when a new layout brings the same messages, in either order', () => {
        const newest = { settings: { groupGapSec: 120, order: 'newest' } };
        for (const [shown, extra, left] of [
            [messages, {}, ['yes', 'next day']],
            [[...messages].reverse(), newest, ['yes', 'are you there?', 'hello']],
        ]) {
            const place = placeAt(listView(shown, extra), 'yes');
            // Every layout is read into messages of its own, with the same keys.
            const later = listView(
                shown.map((each) => ({ ...each })),
                extra
            );
            expect(cellsOf(buildExportModel(later, { place })).map((c) => c.message.body)).toEqual(
                left
            );
            expect(exportCounts(later, place)).toEqual([{ all: 4, fromPlace: left.length }]);
        }
    });

    it('finds its start among other messages, and holds everything once that one has gone', () => {
        const place = placeAt(listView(messages), 'yes');
        const without = (body) => listView(messages.filter((each) => each.body !== body));
        expect(exportCounts(without('hello'), place)).toEqual([{ all: 3, fromPlace: 2 }]);
        const gone = without('yes');
        expect(exportCounts(gone, place)).toEqual([{ all: 3, fromPlace: 3 }]);
        expect(partwayOf(buildExportModel(gone, { place }))).toBeUndefined();
    });

    it('holds everything once the order is flipped, since the list starts again at its top', () => {
        const place = placeAt(listView(messages), 'yes');
        const flipped = listView([...messages].reverse(), {
            settings: { groupGapSec: 120, order: 'newest' },
        });
        expect(exportCounts(flipped, place)).toEqual([{ all: 4, fromPlace: 4 }]);
    });

    it('copes with a place past the messages it was read among', () => {
        const place = { messages, starts: [40] };
        expect(exportCounts(listView([...messages]), place)).toEqual([{ all: 4, fromPlace: 4 }]);
    });

    it('names the day of a first message without a timestamp above it, and only there', () => {
        const undated = [
            message('1', 'T1', 'dated', { minutes: 0 }),
            message('2', 'T1', 'undated'),
            message('3', 'T1', 'same day', { minutes: 1 }),
            message('4', 'T1', 'next day', { minutes: 60 * 24 }),
        ];
        const view = listView(undated);
        expect(shape(buildExportModel(view, { place: placeAt(view, 'undated') }).rows)).toEqual([
            `day:${dayHeading(undated[0].ts)}`,
            ['undated'],
            ['same day'],
            `day:${dayHeading(undated[3].ts)}`,
            ['next day'],
        ]);
    });

    it('names no day above a first message that has none on screen either', () => {
        const view = listView([
            message('1', 'T1', 'undated'),
            message('2', 'T1', 'undated too'),
            message('3', 'T1', 'dated', { minutes: 0 }),
        ]);
        expect(shape(buildExportModel(view, { place: placeAt(view, 'undated too') }).rows)).toEqual(
            [['undated too'], `day:${dayHeading(view.conversation.messages[2].ts)}`, ['dated']]
        );
    });

    describe('with conversations side by side', () => {
        // T1 is over before the last of T2, and both run on over midnight.
        const both = [
            message('1', 'T1', 'one opens', { minutes: 0 }),
            message('2', 'T2', 'two opens', { author: 'Bob', minutes: 0 }),
            message('3', 'T1', 'one goes on', { minutes: 1 }),
            message('4', 'T2', 'two goes on', { author: 'Bob', minutes: 1 }),
            message('5', 'T1', 'one closes', { minutes: 60 }),
            message('6', 'T2', 'two next day', { author: 'Bob', minutes: 60 * 24 }),
            message('7', 'T2', 'two closes', { author: 'Bob', minutes: 60 * 24 + 1 }),
        ];
        const lanesOf = (view) => {
            const number = (label) => view.board.lanes.findIndex((lane) => lane.label === label);
            return { t1: number('T1'), t2: number('T2') };
        };
        /** The reader's place by lane, as the board's lanes are ordered. */
        const placeIn = (view, bodies) =>
            placeAt(view, ...view.board.lanes.map((lane) => bodies[lane.label]));
        const bodies = (model, column) => cellsOf(model, column).map((cell) => cell?.message.body);

        it('starts each free lane at its own place', () => {
            const view = boardView(both, 'free');
            const { t1, t2 } = lanesOf(view);
            const place = placeIn(view, { T1: 'one goes on', T2: 'two next day' });
            const model = buildExportModel(view, { place });
            expect(bodies(model, t1)).toEqual(['one goes on', 'one closes']);
            expect(bodies(model, t2)).toEqual(['two next day', 'two closes']);
            expect(model.columns.map((column) => column.count)).toEqual([2, 2]);
            for (const cell of model.rows[0].cells) {
                expect(cell.showAuthor).toBe(true);
                expect(cell.day).toBe(dayHeading(cell.message.ts));
            }
            expect(partwayOf(model)).toBe('Starts partway: 3 older messages were left out.');
            expect(exportCounts(view, place)[t1]).toEqual({ all: 3, fromPlace: 2 });
            expect(exportCounts(view, place)[t2]).toEqual({ all: 4, fromPlace: 2 });
        });

        it('exports one lane from its own place, whatever the others are at', () => {
            const view = boardView(both, 'free');
            const { t1 } = lanesOf(view);
            const place = placeIn(view, { T1: 'one closes', T2: 'two opens' });
            const model = buildExportModel(view, { lane: t1, place });
            expect(bodies(model)).toEqual(['one closes']);
            expect(model.heading).toBe('T1');
            expect(partwayOf(model)).toBe('Starts partway: 2 older messages were left out.');
        });

        it('starts linked lanes at the row the reader is at', () => {
            const view = boardView(both);
            const { t1, t2 } = lanesOf(view);
            // Linked lanes share the row, so they share its first message as their place.
            const row = view.board.rows.of[both.findIndex((each) => each.body === 'one goes on')];
            const first = view.board.rows.start[row];
            const place = { messages: view.conversation.messages, starts: [first, first] };
            const model = buildExportModel(view, { place });
            expect(bodies(model, t1).filter(Boolean)).toEqual(['one goes on', 'one closes']);
            expect(bodies(model, t2).filter(Boolean)).toEqual([
                'two goes on',
                'two next day',
                'two closes',
            ]);
            // The day it starts in is named, and so is each lane's author.
            expect(model.rows[0]).toMatchObject({ kind: 'day', label: dayHeading(both[0].ts) });
            expect(model.rows[1].cells.map((cell) => cell.showAuthor)).toEqual([true, true]);
            expect(partwayOf(model)).toBe('Starts partway: 2 older messages were left out.');
        });

        it('keeps the column of a linked lane that has nothing further down', () => {
            const view = boardView(both);
            const { t1, t2 } = lanesOf(view);
            const start = view.conversation.messages.findIndex((m) => m.body === 'two next day');
            const place = { messages: view.conversation.messages, starts: [start, start] };
            const model = buildExportModel(view, { place });
            expect(model.columns[t1]).toEqual({ label: 'T1', count: 0 });
            expect(bodies(model, t2)).toEqual(['two next day', 'two closes']);
            // On its own that lane has nothing to export.
            expect(buildExportModel(view, { lane: t1, place })).toBeNull();
            expect(exportCounts(view, place)[t1]).toEqual({ all: 3, fromPlace: 0 });
        });

        it('keeps each free lane at its own place when the lanes change', () => {
            const place = placeIn(boardView(both, 'free'), {
                T1: 'one goes on',
                T2: 'two next day',
            });
            // T1 has the latest message now, so the lanes swap places, and T3 joins them.
            const later = boardView(
                [
                    ...both,
                    message('8', 'T3', 'three opens', { minutes: 60 * 25 }),
                    message('9', 'T1', 'one returns', { minutes: 60 * 26 }),
                ],
                'free'
            );
            expect(later.board.lanes.map((lane) => lane.label)).toEqual(['T1', 'T3', 'T2']);
            // A conversation the reader has not seen before opens at its first message.
            expect(exportCounts(later, place)).toEqual([
                { all: 4, fromPlace: 3 },
                { all: 1, fromPlace: 1 },
                { all: 4, fromPlace: 2 },
            ]);
            expect(bodies(buildExportModel(later, { lane: 2, place }))).toEqual([
                'two next day',
                'two closes',
            ]);
        });

        it('holds all of a free lane whose start has gone, and starts the others at theirs', () => {
            const view = boardView(both, 'free');
            const place = placeIn(view, { T1: 'one goes on', T2: 'two next day' });
            const later = boardView(
                both.filter((each) => each.body !== 'one goes on'),
                'free'
            );
            const { t1, t2 } = lanesOf(later);
            expect(exportCounts(later, place)[t1]).toEqual({ all: 2, fromPlace: 2 });
            expect(exportCounts(later, place)[t2]).toEqual({ all: 4, fromPlace: 2 });
        });

        describe('linked, when another number of them fits', () => {
            // By latest activity: T1, T2, T3. The row at 10 minutes opens with T3's message.
            const three = [
                message('1', 'T3', 'three opens', { minutes: 0 }),
                message('2', 'T1', 'one opens', { minutes: 0 }),
                message('3', 'T3', 'three closes', { minutes: 10 }),
                message('4', 'T2', 'two opens', { minutes: 20 }),
                message('5', 'T2', 'two closes', { minutes: 30 }),
                message('6', 'T1', 'one closes', { minutes: 40 }),
            ];
            const rowOf = (view, body) => {
                const { rows } = view.board;
                const at = view.conversation.messages.findIndex((each) => each.body === body);
                const start = rows.start[rows.of[at]];
                return {
                    messages: view.conversation.messages,
                    starts: view.board.lanes.map(() => start),
                };
            };
            const heldBy = (view, place) =>
                buildExportModel(view, { place })
                    .rows.filter((row) => row.kind === 'messages')
                    .map((row) => row.cells.map((cell) => cell?.message.body ?? null));

            it('goes on from the row at the top when its first message went with its lane', () => {
                const place = rowOf(boardView(three), 'three closes');
                const narrower = boardView(three, 'linked', {}, 2);
                expect(narrower.board.lanes.map((lane) => lane.label)).toEqual(['T1', 'T2']);
                expect(heldBy(narrower, place)).toEqual([
                    [null, 'two opens'],
                    [null, 'two closes'],
                    ['one closes', null],
                ]);
            });

            it('holds the whole of that row when a lane more begins it', () => {
                const close = [
                    message('1', 'T1', 'one opens', { minutes: 0 }),
                    message('2', 'T2', 'two first', { minutes: 10 }),
                    message('3', 'T1', 'one second', { minutes: 11 }),
                    message('4', 'T1', 'one closes', { minutes: 40 }),
                ];
                const place = rowOf(boardView(close, 'linked', {}, 1), 'one second');
                expect(heldBy(boardView(close), place)).toEqual([
                    ['one second', 'two first'],
                    ['one closes', null],
                ]);
            });
        });

        describe('at a message without a timestamp', () => {
            // T2 is a day ahead, so the day of a message depends on which messages it is read among.
            const undated = [
                message('1', 'T1', 'dated', { minutes: 0 }),
                message('2', 'T1', 'undated'),
                message('3', 'T1', 'same day', { minutes: 1 }),
                message('4', 'T2', 'other day', { author: 'Bob', minutes: 60 * 24 }),
                message('5', 'T1', 'undated again'),
                message('6', 'T1', 'other day too', { minutes: 60 * 24 + 1 }),
            ];
            const first = dayHeading(undated[0].ts);
            const second = dayHeading(undated[3].ts);
            const at = (view, body) => placeAt(view, ...view.board.lanes.map(() => body));

            it('names the day of linked lanes above the row, and only there', () => {
                const view = boardView(undated);
                const { t1 } = lanesOf(view);
                const rows = (body) =>
                    buildExportModel(view, { place: at(view, body) }).rows.map((row) =>
                        row.kind === 'day' ? row.label : (row.cells[t1]?.message.body ?? null)
                    );
                expect(rows('undated')).toEqual([
                    first,
                    'undated',
                    'same day',
                    second,
                    'undated again',
                    'other day too',
                ]);
                expect(rows('undated again')).toEqual([second, 'undated again', 'other day too']);
            });

            it('names the day of a free lane, or of a lane on its own, from that lane', () => {
                const view = boardView(undated, 'free');
                const { t1 } = lanesOf(view);
                const place = placeIn(view, { T1: 'undated', T2: 'other day' });
                const days = buildExportModel(view, { place }).rows.map(
                    (row) => row.cells[t1]?.day
                );
                expect(days.slice(0, 2)).toEqual([first, null]);

                for (const scroll of ['free', 'linked']) {
                    const board = boardView(undated, scroll);
                    const { t1: lane } = lanesOf(board);
                    const model = buildExportModel(board, {
                        lane,
                        place: at(board, 'undated again'),
                    });
                    expect(shape(model.rows)).toEqual([
                        `day:${first}`,
                        ['undated again'],
                        `day:${second}`,
                        ['other day too'],
                    ]);
                }
            });
        });
    });
});

describe('buildExportModel, notes and highlights', () => {
    const messages = [
        message('1', 'T1', 'hello', { minutes: 0 }),
        { ...message('2', 'T1', 'context', { minutes: 1 }), context: true },
    ];

    it('says what the message limit left out, and what faded messages are', () => {
        const view = listView(messages);
        view.conversation.meta = {
            truncated: true,
            rowsLoaded: 2,
            total: 9000,
            truncatedTo: 'newest',
        };
        const model = buildExportModel(view);
        expect(model.notes.map((note) => note.kind)).toEqual(['truncated', 'context']);
        expect(model.notes[0].text).toBe(
            'Older messages are not included: only the newest 2 of 9,000 messages were read.'
        );
    });

    it('draws a legend of the categories that occur', () => {
        const styles = {
            enabled: true,
            order: ['carrier', 'product'],
            byName: new Map([
                ['carrier', { name: 'carrier', line: '#aa0000' }],
                ['product', { name: 'product', line: '#00aa00' }],
            ]),
            none: { line: '#999999' },
        };
        const highlights = {
            answer: { kind: HIGHLIGHT_KINDS.VALUES, categories: { list: [] } },
            styles,
            settings: { category: { showLegend: true, showLabels: true } },
            result: {
                counts: { byCategory: new Map([['carrier', 3]]), none: 0 },
                messageCounts: { byCategory: new Map([['carrier', 1]]), none: 0 },
                byMessage: [],
            },
        };
        const model = buildExportModel(listView(messages, { highlights }));
        expect(model.legend).toEqual([{ label: 'carrier', color: '#aa0000' }]);
        expect(model.showLabels).toBe(true);
    });

    it('draws a legend of what an export of a part holds, not of the whole view', () => {
        const styles = {
            enabled: true,
            order: ['carrier', 'product'],
            byName: new Map([
                ['carrier', { name: 'carrier', line: '#aa0000' }],
                ['product', { name: 'product', line: '#00aa00' }],
            ]),
            none: { line: '#999999' },
        };
        const entry = (names, none = 0) => ({
            byCategory: new Map(names.map((name) => [name, 1])),
            none,
        });
        const both = [
            message('1', 'T1', 'a carrier', { minutes: 0 }),
            message('2', 'T2', 'a product', { minutes: 1 }),
            message('3', 'T1', 'neither, but marked', { minutes: 2 }),
        ];
        const view = boardView(both, 'linked', {
            highlights: {
                answer: { kind: HIGHLIGHT_KINDS.VALUES, categories: { list: [] } },
                styles,
                settings: { category: { showLegend: true, showLabels: true } },
                result: {
                    counts: {
                        byCategory: new Map([
                            ['carrier', 1],
                            ['product', 1],
                        ]),
                        none: 1,
                    },
                    byMessage: [entry(['carrier']), entry(['product']), entry([], 1)],
                },
            },
        });
        const labels = (options) =>
            buildExportModel(view, options).legend.map((each) => each.label);
        const lane = (label) => view.board.lanes.findIndex((each) => each.label === label);
        expect(labels()).toEqual(['carrier', 'product', 'No category']);
        expect(labels({ lane: lane('T1') })).toEqual(['carrier', 'No category']);
        expect(labels({ lane: lane('T2') })).toEqual(['product']);
        const place = { messages: view.conversation.messages, starts: [1, 1] };
        expect(labels({ place })).toEqual(['product', 'No category']);
    });
});

describe('the words of the title block', () => {
    it('lists the people, then how many more there are', () => {
        expect(namesText([])).toBeNull();
        expect(namesText(['Ada'])).toBe('Ada');
        expect(namesText(['Ada', 'Bob', 'Cy'])).toBe('Ada, Bob and Cy');
        expect(namesText(['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C, D and E');
        expect(namesText(['A', 'B', 'C', 'D', 'E', 'F'])).toBe('A, B, C, D and 2 others');
    });

    it('takes authors and recipients alike, once each, in the order they appear', () => {
        const messages = [
            message('1', 'T1', 'x', { author: 'Bob', recipients: ['Ada', 'Cy'] }),
            message('2', 'T1', 'y', { author: 'Ada', recipients: ['Bob'] }),
        ];
        expect(participantNames(messages)).toEqual(['Bob', 'Ada', 'Cy']);
    });

    it('writes one day, or the first and last', () => {
        const one = [
            message('1', 'T1', 'x', { minutes: 0 }),
            message('2', 'T1', 'y', { minutes: 9 }),
        ];
        expect(dateSpanText(one)).toMatch(/8/);
        expect(dateSpanText(one)).toMatch(/2026/);
        const two = [one[0], message('3', 'T1', 'z', { ts: one[0].ts + 4 * DAY })];
        expect(dateSpanText(two)).not.toBe(dateSpanText(one));
        expect(dateSpanText(two)).toMatch(/12/);
        expect(dateSpanText([message('4', 'T1', 'undated')])).toBeNull();
    });

    it('writes a day separator as the date itself, never Today', () => {
        expect(dayHeading(Date.now())).not.toMatch(/today/i);
        expect(dayHeading(Date.UTC(2026, 8, 8, 23, 30))).toMatch(/2026/);
    });

    it('says how many messages a start partway left out, and nothing without any', () => {
        expect(partwayNote(0, 'oldest')).toBeNull();
        expect(partwayNote(1, 'oldest')).toBe('Starts partway: 1 older message was left out.');
        expect(partwayNote(1280, 'newest')).toBe(
            'Starts partway: 1,280 newer messages were left out.'
        );
        // Unset is Oldest first.
        expect(partwayNote(3, undefined)).toBe('Starts partway: 3 older messages were left out.');
    });

    it('writes what the limit left out by which end it kept', () => {
        expect(truncationNote({ truncated: false }, 3)).toBeNull();
        expect(
            truncationNote(
                { truncated: true, rowsLoaded: 50, total: 80, truncatedTo: 'oldest' },
                40
            )
        ).toBe('Newer messages are not included: only the oldest 50 of 80 rows were read.');
        expect(
            truncationNote({ truncated: true, rowsLoaded: 5, total: 8, truncatedTo: null }, 5)
        ).toBe('Some messages are not included: 5 of 8 messages were read.');
    });
});

describe('laneAt', () => {
    const board = buildBoard(
        [message('1', 'T1', 'a', { minutes: 0 }), message('2', 'T2', 'b', { minutes: 1 })],
        { max: 4, scroll: 'linked' }
    );

    /** An element inside another that carries an attribute. */
    const inside = (attribute, value) => {
        const outer = document.createElement('div');
        outer.setAttribute(attribute, value);
        const inner = document.createElement('span');
        outer.appendChild(inner);
        return inner;
    };

    it('reads the lane from the element right-clicked', () => {
        expect(laneAt(board, inside('data-lane', '1'))).toBe(1);
    });

    it('reads it from a bubble, by its message', () => {
        const index = board.messages.findIndex((each) => each.body === 'a');
        expect(laneAt(board, inside('data-message-index', String(index)))).toBe(
            board.laneOf[index]
        );
    });

    it('answers null outside a lane, without lanes, or for a lane not on the board', () => {
        expect(laneAt(board, document.createElement('div'))).toBeNull();
        expect(laneAt(null, inside('data-lane', '0'))).toBeNull();
        expect(laneAt(board, inside('data-lane', '5'))).toBeNull();
        expect(laneAt(board, null)).toBeNull();
    });
});
