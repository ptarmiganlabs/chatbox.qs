import { describe, it, expect } from 'vitest';
import { render, within } from '@testing-library/react';
import { buildBoard } from '../../src/chat/lanes';
import { buildExportModel } from '../../src/export/export-model';
import ExportDocument, { footerText, sheetWidth } from '../../src/export/ExportDocument';
import { NAME_CONTRAST, contrastRatio } from '../../src/export/export-colors';
import { EXPORT_CSS, LANE_WIDTH, SINGLE_WIDTH } from '../../src/export/export-styles';
import { colorFromText } from '../../src/theme/color-parse';
import { applyCss } from '../helpers/stylesheet';

const people = {
    Ada: {
        key: 'Ada',
        label: 'Ada Lovelace',
        color: '#4477aa',
        avatarUrl: 'https://pics.example/ada.png',
    },
    Bob: { key: 'Bob', label: 'Bob', color: '#ee6677' },
};

const message = (id, thread, body, { author = 'Ada', minutes = 0, ...rest } = {}) => ({
    id,
    key: `k${id}`,
    body,
    bodyFormat: 'text',
    authorKey: author,
    author: people[author],
    recipients: null,
    threadId: thread,
    threadElem: 1,
    ts: Date.UTC(2026, 8, 8, 9, 0) + minutes * 60000,
    tsText: `09:${String(minutes).padStart(2, '0')}`,
    side: author === 'Bob' ? 'right' : 'left',
    ...rest,
});

const MESSAGES = [
    message('1', 'T1', 'Where is my order?', { recipients: [people.Bob] }),
    message('2', 'T1', 'On its way **today**', {
        author: 'Bob',
        minutes: 1,
        bodyFormat: 'markdown',
    }),
    message('3', 'T1', 'Thanks', { minutes: 2, context: true, badge: 'resolved' }),
];

const THEME = { '--cqs-bg': '#101010', '--cqs-surface': '#101010', '--cqs-text': '#f0f0f0' };

/** A view of the messages, without lanes. */
const view = (messages = MESSAGES, extra = {}) => ({
    conversation: { messages, meta: { truncated: false }, diagnostics: [] },
    board: null,
    settings: {},
    layout: { title: 'Support chats' },
    ...extra,
});

/** Draw the export of a view. */
function draw(model, props = {}) {
    return render(<ExportDocument model={model} format="html" theme={THEME} {...props} />);
}

describe('ExportDocument', () => {
    it('opens with the title block: the conversation, who, when and how many', () => {
        const model = buildExportModel(view());
        const { container } = draw(model);
        const title = container.querySelector('.cx-title');
        expect(within(title).getByRole('heading', { level: 1 })).toHaveTextContent('T1');
        expect(title).toHaveTextContent('Ada Lovelace and Bob');
        expect(title).toHaveTextContent('3 messages');
        expect(title).toHaveTextContent('Faded messages are context');
    });

    it('leaves the title block out when asked, and says briefly what was left out', () => {
        const truncated = view();
        truncated.conversation.meta = {
            truncated: true,
            rowsLoaded: 3,
            total: 10,
            truncatedTo: 'newest',
        };
        const model = buildExportModel(truncated);
        const { container } = draw(model, { title: false });
        expect(container.querySelector('.cx-title')).toBeNull();
        expect(container.querySelector('.cx-footer')).toHaveTextContent(
            /Exported .* · Not every message is included/
        );
    });

    it('draws every message, its sender once per cluster, and the time it was sent', () => {
        const { container } = draw(buildExportModel(view()));
        const messages = container.querySelectorAll('.cx-msg');
        expect(messages).toHaveLength(3);
        expect(messages[0].querySelector('.cx-author')).toHaveTextContent('Ada Lovelace → Bob');
        expect(messages[0]).toHaveTextContent('09:00');
        expect(messages[1].getAttribute('data-own')).toBe('true');
        expect(messages[2].getAttribute('data-context')).toBe('true');
        expect(messages[2].querySelector('.cx-badge')).toHaveTextContent('resolved');
    });

    it('draws markdown as the object does, and text as text', () => {
        const { container } = draw(buildExportModel(view()));
        const bodies = container.querySelectorAll('.cx-body');
        expect(bodies[1].getAttribute('data-format')).toBe('markdown');
        expect(bodies[1].querySelector('strong')).toHaveTextContent('today');
        const hostile = buildExportModel(
            view([message('9', 'T1', '<img src=x onerror=alert(1)>')])
        );
        const drawn = draw(hostile).container;
        expect(drawn.querySelector('.cx-body img')).toBeNull();
        expect(drawn.querySelector('.cx-body')).toHaveTextContent('<img src=x onerror=alert(1)>');
    });

    it('hides the heading over footnotes as the object does, but not one a message wrote', () => {
        // The export has only its own sheet, so neither the object's rule nor Sense's reaches it.
        applyCss(EXPORT_CSS);
        const body = '## Footnotes\n\nIt doubled.[^1]\n\n[^1]: Measured on 12 December.';
        const noted = view([message('1', 'T1', body, { bodyFormat: 'markdown' })]);
        const { container } = draw(buildExportModel(noted));
        const [typed, generated] = within(container.querySelector('.cx-body')).getAllByRole(
            'heading',
            { name: 'Footnotes' }
        );
        expect(typed).not.toHaveStyle({ position: 'absolute' });
        expect(generated).toHaveStyle({
            position: 'absolute',
            width: '1px',
            height: '1px',
            overflow: 'hidden',
        });
        expect(container.querySelector('.cx-body')).toHaveTextContent('Measured on 12 December.');
    });

    it('gives a table in a message the look it has in the object, not that of the page around it', () => {
        // The page is a table itself: a column for each conversation, which stand 24 pixels apart.
        applyCss(EXPORT_CSS);
        const body = '| Region | Rows |\n|---|---:|\n| North | 58,892 |';
        const markdown = { bodyFormat: 'markdown' };
        const messages = [message('1', 'T1', body, markdown), message('2', 'T2', body, markdown)];
        const board = buildBoard(messages, { max: 3, scroll: 'linked' });
        const { container } = draw(
            buildExportModel(view(board.messages, { board, settings: { showAvatars: false } }))
        );
        const [, rows] = container.querySelectorAll('.cx-body th');
        expect(rows).toHaveStyle({ padding: '2px 6px', fontWeight: '700', textAlign: 'right' });
        const [, number] = container.querySelectorAll('.cx-body td');
        expect(number).toHaveStyle({
            padding: '2px 6px',
            verticalAlign: 'middle',
            overflowWrap: 'break-word',
        });
        const rules = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]);
        // A least width is the room for the text there too, though not for anything else on the page.
        const cells = rules.find((rule) => rule.selectorText === '.cx-body th, .cx-body td');
        expect(cells.style.getPropertyValue('box-sizing')).toBe('content-box');
        // Only rules for messages may match here, whichever wins: jsdom goes by their order alone.
        const reaching = rules
            .flatMap((rule) => rule.selectorText?.split(/,\s*/) ?? [])
            .filter((selector) => !selector.includes('::') && number.matches(selector));
        expect(reaching).toEqual(['.cx-page *', '.cx-body td']);
        const [first, second] = container.querySelectorAll('.cx-row > td');
        expect(first).toHaveStyle({ padding: '0px', verticalAlign: 'top' });
        expect(second).toHaveStyle({ padding: '0px 0px 0px 24px', verticalAlign: 'top' });
        // Smaller text takes the space around it along: 0.2em of the 14 pixels of the page.
        container.querySelector('.cx-body table').setAttribute('data-tight', '');
        expect(container.querySelector('.cx-body td')).toHaveStyle({ padding: '1px 2.8px' });
        container.querySelector('.cx-body table').setAttribute('data-tight', 'most');
        expect(container.querySelector('.cx-body td')).toHaveStyle({ padding: '1px 1.4px' });
    });

    it('shows a picture where it can be drawn, and initials where it cannot', () => {
        const model = buildExportModel(view());
        const pictured = draw(model, {
            avatars: new Map([['https://pics.example/ada.png', 'data:image/png;base64,AAAA']]),
        }).container;
        expect(pictured.querySelector('img.cx-avatar').getAttribute('src')).toBe(
            'data:image/png;base64,AAAA'
        );
        const refused = draw(model, {
            avatars: new Map([['https://pics.example/ada.png', null]]),
        }).container;
        expect(refused.querySelector('img.cx-avatar')).toBeNull();
        expect(refused.querySelector('.cx-initials')).toHaveTextContent('AL');
    });

    describe('with pictures in its messages', () => {
        const chart = message(
            '1',
            'T1',
            '![Sales](/content/sales.png "Q4") ![](/content/none.png)',
            {
                bodyFormat: 'markdown',
            }
        );
        const model = buildExportModel(view([chart]));
        const pictures = new Map([
            ['/content/sales.png', { src: 'data:image/png;base64,AAAA', long: false }],
            ['/content/none.png', null],
        ]);

        it('leaves them to the browser, unless it has to carry them', () => {
            const { container } = draw(model);
            const drawn = [...container.querySelectorAll('.cx-body img')];
            expect(drawn.map((each) => each.getAttribute('src'))).toEqual([...pictures.keys()]);
        });

        it('draws those it carries, and describes the ones it has to do without', () => {
            const { container } = draw(model, { pictures });
            const [drawn, ...others] = container.querySelectorAll('.cx-body img');
            expect(others).toEqual([]);
            expect(drawn).toHaveAttribute('src', 'data:image/png;base64,AAAA');
            expect(drawn).toHaveAttribute('title', 'Q4');
            expect(container.querySelector('[data-no-picture]')).toHaveTextContent(/^Picture$/);
            // Nor does it draw an icon for one that nobody looked for.
            const none = draw(model, { pictures: new Map() }).container;
            expect(none.querySelector('.cx-body img')).toBeNull();
            expect(none.querySelector('.cx-body')).toHaveTextContent('Picture: Sales Picture');
        });

        it('keeps them low enough for a slide, except one that would be too narrow to read', () => {
            const sized = (shape, long = false) => {
                const carried = new Map([['/content/sales.png', { src: 'data:,', long }]]);
                const size = { width: 960, height: shape === 'slides' ? 540 : null };
                const props = { format: 'png', pictures: carried, shape, size };
                const { container } = draw(model, props);
                const page = container.querySelector('.cx-page');
                return [
                    page.style.getPropertyValue('--cx-picture-height'),
                    page.querySelector('.cx-body img').hasAttribute('data-long'),
                ];
            };
            expect(sized('slides')).toEqual(['360px', false]);
            expect(sized('slides', true)).toEqual(['360px', true]);
            expect(sized('tall')).toEqual(['', false]);
            const heights = [...EXPORT_CSS.matchAll(/(\S*) \{[^}]*max-height: ([^;]+);/g)];
            expect(heights.map(([, element, height]) => [element, height])).toEqual([
                ['img', 'var(--cx-picture-height, none)'],
                ['img[data-long]', 'none'],
            ]);
        });
    });

    it('says whether the page has avatars, which the gutter of a right-hand message clears', () => {
        const withFaces = draw(buildExportModel(view())).container.querySelector('.cx-page');
        expect(withFaces.getAttribute('data-avatars')).toBe('true');
        const without = buildExportModel(view(MESSAGES, { settings: { showAvatars: false } }));
        const page = draw(without).container.querySelector('.cx-page');
        expect(page.hasAttribute('data-avatars')).toBe(false);
        expect(page.querySelector('.cx-avatar, .cx-avatar-space')).toBeNull();
    });

    it('gives a right-hand message no more than its own room, however wide the table in it is', () => {
        // Such a bubble is as wide as what is in it. With no limit, its table would never be too wide for it.
        applyCss(EXPORT_CSS);
        const { container } = draw(buildExportModel(view()));
        const bubble = container.querySelector('.cx-msg[data-own="true"] .cx-bubble');
        expect(bubble).toHaveStyle({ maxWidth: '100%' });
    });

    it('carries the theme on the page', () => {
        const { container } = draw(buildExportModel(view()));
        const page = container.querySelector('.cx-page');
        expect(page.style.getPropertyValue('--cqs-surface')).toBe('#101010');
        expect(page.getAttribute('data-format')).toBe('html');
    });

    it('makes a pale or deep name readable on the page a see-through theme gets', () => {
        // The theme's own background is no colour to compare with, so the names stayed as they were.
        const names = (surface, color) => {
            const model = buildExportModel(
                view([message('1', 'T1', 'Hello', { author: { ...people.Bob, color } })])
            );
            const theme = { '--cqs-bg': 'transparent', '--cqs-surface': surface };
            const { container } = draw(model, { theme });
            return container.querySelector('.cx-msg').style.getPropertyValue('--cx-name');
        };
        for (const [surface, color] of [
            ['rgba(255, 255, 255, 1)', '#ffe08a'],
            ['rgba(30, 30, 30, 1)', '#1b2a49'],
        ]) {
            const name = names(surface, color);
            expect(name).not.toBe(color);
            expect(
                contrastRatio(colorFromText(name), colorFromText(surface))
            ).toBeGreaterThanOrEqual(NAME_CONTRAST);
        }
    });

    it('heads each conversation side by side, and draws a part with its number', () => {
        const messages = [
            message('1', 'T1', 'one', { minutes: 0 }),
            message('2', 'T2', 'two', { minutes: 1, threadElem: 2 }),
        ];
        const board = buildBoard(messages, { max: 4, scroll: 'linked' });
        const model = buildExportModel(view(board.messages, { board }));
        const { container } = draw(model, {
            format: 'png',
            shape: 'slides',
            part: { index: 1, count: 3 },
            size: { width: 960, height: 540 },
        });
        const heads = container.querySelectorAll('.cx-heads th');
        expect([...heads].map((head) => head.querySelector('.cx-head-name').textContent)).toEqual(
            board.lanes.map((lane) => lane.label)
        );
        // Only the first image has the title block.
        expect(container.querySelector('.cx-title')).toBeNull();
        expect(container.querySelector('.cx-footer')).toHaveTextContent('2 of 3');
        expect(container.querySelector('.cx-page').style.height).toBe('540px');
    });

    it('shows only the part of a long message that is on the image', () => {
        applyCss(EXPORT_CSS);
        const model = buildExportModel(view());
        const rows = model.rows.slice(1);
        /** Draws the image, and tells what is seen of each message: from where, and how much. */
        const seen = (cuts) => {
            const part = { index: 1, count: 3, ...cuts };
            const { container, unmount } = draw(model, { format: 'png', rows, part });
            const messages = [...container.querySelectorAll('.cx-msg')].map((each) => {
                const window = each.querySelector('.cx-part');
                if (!window) return 'whole';
                expect(getComputedStyle(window).overflow).toBe('hidden');
                // All of the message is there, so its lines are where they were measured.
                expect(window.querySelector('.cx-bubble')).toHaveTextContent(/\w+.*09:0\d/);
                return [window.firstElementChild.style.marginTop, window.style.height];
            });
            unmount();
            return messages;
        };
        expect(seen({})).toEqual(['whole', 'whole', 'whole']);
        // Only the last row can continue on the next image, and only the first one can come from the one before.
        expect(seen({ to: [190] })).toEqual(['whole', 'whole', ['0px', '190px']]);
        expect(seen({ from: [370] })).toEqual([['-370px', ''], 'whole', 'whole']);
        expect(seen({ from: [190], to: [370] })).toEqual([
            ['-190px', ''],
            'whole',
            ['0px', '370px'],
        ]);
    });

    it('cuts each conversation of a row where it says, and draws nothing of one that has ended', () => {
        const messages = [1, 2, 3].map((id) =>
            message(String(id), `T${id}`, `text ${id}`, { threadElem: id })
        );
        const board = buildBoard(messages, { max: 4, scroll: 'free' });
        const model = buildExportModel(view(board.messages, { board }));
        const rows = model.rows.filter(({ kind }) => kind !== 'day');
        expect(rows).toHaveLength(1);
        const part = { index: 1, count: 3, from: [190, null, 160], to: [370, null, null] };
        const { container } = draw(model, { format: 'png', rows, part });
        const cells = [...container.querySelectorAll('.cx-row > td')];
        expect(cells.map((cell) => cell.textContent.includes('text'))).toEqual([true, false, true]);
        const windows = cells.map((cell) => cell.querySelector('.cx-part'));
        expect(windows[0].style.height).toBe('180px');
        expect(windows[0].firstElementChild.style.marginTop).toBe('-190px');
        expect(windows[2].style.height).toBe('');
        expect(windows[2].firstElementChild.style.marginTop).toBe('-160px');
    });

    it('is a column to read for one conversation, and a lane each side by side', () => {
        expect(sheetWidth({ columns: [{}] })).toBe(SINGLE_WIDTH);
        expect(sheetWidth({ columns: [{}, {}, {}] })).toBe(3 * LANE_WIDTH - 24);
    });

    it('says in the footer that messages are missing from one that starts partway', () => {
        const all = view();
        const { messages } = all.conversation;
        const model = buildExportModel(all, { place: { messages, starts: [1] } });
        expect(footerText(model, null, true).left).toBe(model.footer);
        expect(footerText(model, null, false).left).toBe(
            `${model.footer} · Not every message is included`
        );
    });

    it('numbers the footer only when there are several images', () => {
        const model = { footer: 'Exported today', notes: [] };
        expect(footerText(model, null, true)).toEqual({ left: 'Exported today', right: null });
        expect(footerText(model, { index: 0, count: 1 }, true).right).toBeNull();
        expect(footerText(model, { index: 2, count: 4 }, false).right).toBe('3 of 4');
    });
});
