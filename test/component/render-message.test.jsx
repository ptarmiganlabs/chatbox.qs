import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import MessageRow from '../../src/ui/render-message';

const participant = (over = {}) => ({
    key: 'Ada',
    elem: 10,
    label: 'Ada Lovelace',
    color: '#4477aa',
    avatarUrl: null,
    side: 'left',
    unknown: false,
    ...over,
});

const message = (over = {}) => ({
    id: 'm1',
    elem: 1,
    body: 'hello',
    bodyFormat: 'text',
    author: participant(),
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
    side: 'left',
    ...over,
});

describe('MessageRow', () => {
    it('renders the body and author', () => {
        render(<MessageRow message={message()} showAuthor showAvatar selectable={false} />);
        expect(screen.getByText('hello')).toBeInTheDocument();
        expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
    });

    describe('untrusted data never reaches the DOM as markup', () => {
        it('renders an HTML message body as literal text, not elements', () => {
            const evil = '<img src=x onerror="alert(1)">';
            const { container } = render(
                <MessageRow
                    message={message({ body: evil })}
                    showAuthor
                    showAvatar
                    selectable={false}
                />
            );
            // The text is visible verbatim...
            expect(screen.getByText(evil)).toBeInTheDocument();
            // ...and no element was actually created from it.
            expect(container.querySelector('img[src="x"]')).toBeNull();
        });

        it('renders a script-shaped author name as text', () => {
            const evil = '<script>alert(1)</script>';
            const { container } = render(
                <MessageRow
                    message={message({ author: participant({ label: evil }) })}
                    showAuthor
                    showAvatar
                    selectable={false}
                />
            );
            expect(container.querySelector('script')).toBeNull();
            expect(screen.getByText(evil)).toBeInTheDocument();
        });
    });

    describe('avatars', () => {
        it('falls back to initials when there is no avatar URL', () => {
            render(<MessageRow message={message()} showAuthor showAvatar selectable={false} />);
            expect(screen.getByText('AL')).toBeInTheDocument();
        });

        it('renders an img when a validated URL is present', () => {
            const { container } = render(
                <MessageRow
                    message={message({
                        author: participant({ avatarUrl: '/content/Default/a.png' }),
                    })}
                    showAuthor
                    showAvatar
                    selectable={false}
                />
            );
            const img = container.querySelector('img');
            expect(img).toHaveAttribute('src', '/content/Default/a.png');
            expect(img).toHaveAttribute('loading', 'lazy');
            expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
        });

        it('reserves the avatar column for grouped messages so bubbles stay aligned', () => {
            const { container } = render(
                <MessageRow message={message()} showAuthor={false} showAvatar selectable={false} />
            );
            expect(container.querySelector('img')).toBeNull();
            expect(screen.queryByText('AL')).not.toBeInTheDocument();
        });
    });

    describe('selection', () => {
        it('fires on click and on keyboard activation when selectable', () => {
            const onSelect = vi.fn();
            render(
                <MessageRow
                    message={message()}
                    showAuthor
                    showAvatar
                    selectable
                    onSelect={onSelect}
                />
            );
            const bubble = screen.getByRole('button');

            fireEvent.click(bubble);
            fireEvent.keyDown(bubble, { key: 'Enter' });
            fireEvent.keyDown(bubble, { key: ' ' });
            expect(onSelect).toHaveBeenCalledTimes(3);
        });

        it('exposes no button role and ignores clicks when not selectable', () => {
            const onSelect = vi.fn();
            render(
                <MessageRow
                    message={message()}
                    showAuthor
                    showAvatar
                    selectable={false}
                    onSelect={onSelect}
                />
            );
            expect(screen.queryByRole('button')).toBeNull();
            fireEvent.click(screen.getByText('hello'));
            expect(onSelect).not.toHaveBeenCalled();
        });
    });

    it('marks a merged bubble so the data problem is visible, not silent', () => {
        render(
            <MessageRow
                message={message({ merged: true })}
                showAuthor
                showAvatar
                selectable={false}
            />
        );
        expect(screen.getByText('merged')).toBeInTheDocument();
    });

    it('shows the timestamp and badge when present', () => {
        render(
            <MessageRow
                message={message({ tsText: '09:41', badge: 'urgent' })}
                showAuthor
                showAvatar
                selectable={false}
            />
        );
        expect(screen.getByText('09:41')).toBeInTheDocument();
        expect(screen.getByText('urgent')).toBeInTheDocument();
    });
});

describe('MessageRow — merged and excluded regressions', () => {
    it('explains a merged bubble instead of rendering a bare dash', () => {
        render(
            <MessageRow
                message={message({ body: '', merged: true, rowCount: 2 })}
                showAuthor
                showAvatar
                selectable={false}
            />
        );
        expect(screen.getByText(/2 messages share this Message ID/)).toBeInTheDocument();
        expect(screen.getByText('Concat()')).toBeInTheDocument();
    });

    it('groups the digits of how many messages share the id', () => {
        render(
            <MessageRow
                message={message({ body: '', merged: true, rowCount: 12000 })}
                showAuthor
                showAvatar
                selectable={false}
            />
        );
        expect(screen.getByText(/^12,000 messages share this Message ID/)).toBeInTheDocument();
    });

    it('dims ALTERNATIVE state, not only excluded', () => {
        // Native Sense charts grey both 'X' (excluded) and 'A' (alternative).
        const { container: excluded } = render(
            <MessageRow
                message={message({ state: 'X' })}
                showAuthor
                showAvatar
                selectable={false}
            />
        );
        const { container: alternative } = render(
            <MessageRow
                message={message({ state: 'A' })}
                showAuthor
                showAvatar
                selectable={false}
            />
        );
        const dimClass = [...excluded.querySelectorAll('[class]')]
            .map((el) => el.className)
            .find((c) => c.includes('dimmed'));
        expect(dimClass).toBeTruthy();
        expect(
            [...alternative.querySelectorAll('[class]')].some((el) =>
                el.className.includes('dimmed')
            )
        ).toBe(true);
    });

    it('does not dim an ordinary optional value', () => {
        const { container } = render(
            <MessageRow
                message={message({ state: 'O' })}
                showAuthor
                showAvatar
                selectable={false}
            />
        );
        expect(
            [...container.querySelectorAll('[class]')].some((el) => el.className.includes('dimmed'))
        ).toBe(false);
    });
});

describe('MessageRow — shared message ids', () => {
    it('flags a bubble whose id belongs to a different message too', () => {
        render(
            <MessageRow
                message={message({ idConflict: true })}
                showAuthor
                showAvatar
                selectable={false}
            />
        );
        const badge = screen.getByText('shared id');
        expect(badge).toHaveAttribute('title', 'A different message has the same Message ID');
    });

    it('shows no such badge on an ordinary bubble', () => {
        render(<MessageRow message={message()} showAuthor showAvatar selectable={false} />);
        expect(screen.queryByText('shared id')).not.toBeInTheDocument();
    });
});

describe('MessageRow — recipients', () => {
    const to = (...names) => names.map((name) => ({ key: name, label: name, unknown: false }));

    it('names the recipients after the author, with the arrow hidden from screen readers', () => {
        const { container } = render(
            <MessageRow
                message={message({ recipients: to('Bob', 'Cy') })}
                showAuthor
                showAvatar
                selectable={false}
            />
        );
        // The author still matches on its own.
        expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
        expect(screen.getByText('Bob, Cy')).toBeInTheDocument();
        expect(screen.getByText('→').getAttribute('aria-hidden')).toBe('true');
        expect(container.textContent).toContain('to');
    });

    it('counts the recipients of a group message', () => {
        render(
            <MessageRow
                message={message({ recipients: to('Bob', 'Cy', 'Dan', 'Eve') })}
                showAuthor
                showAvatar
                selectable={false}
            />
        );
        expect(screen.getByText('4 recipients')).toBeInTheDocument();
        expect(screen.getByText('Bob, Cy, Dan and 1 more')).toBeInTheDocument();
    });

    it('groups the digits of how many people a message went to', () => {
        const everyone = Array.from({ length: 1203 }, (_, i) => `P${i}`);
        render(
            <MessageRow
                message={message({ recipients: to(...everyone) })}
                showAuthor
                showAvatar
                selectable={false}
            />
        );
        expect(screen.getByText('1,203 recipients')).toBeInTheDocument();
        expect(screen.getByText('P0, P1, P2 and 1,200 more')).toBeInTheDocument();
    });

    it('shows no count for a one-to-one message', () => {
        render(
            <MessageRow
                message={message({ recipients: to('Bob') })}
                showAuthor
                showAvatar
                selectable={false}
            />
        );
        expect(screen.queryByText(/recipients/)).not.toBeInTheDocument();
    });

    it('renders a recipient name that looks like markup as text', () => {
        const evil = '<img src=x onerror="alert(1)">';
        const { container } = render(
            <MessageRow
                message={message({ recipients: to(evil) })}
                showAuthor
                showAvatar
                selectable={false}
            />
        );
        expect(screen.getByText(evil)).toBeInTheDocument();
        expect(container.querySelector('img[src="x"]')).toBeNull();
    });

    it('shows no arrow in the participant model', () => {
        render(<MessageRow message={message()} showAuthor showAvatar selectable={false} />);
        expect(screen.queryByText('→')).not.toBeInTheDocument();
    });
});

describe('MessageRow — selectable text', () => {
    it('does not act on the message when a click ends a text selection in it', () => {
        const onSelect = vi.fn();
        render(
            <MessageRow message={message()} showAuthor showAvatar selectable onSelect={onSelect} />
        );
        const body = screen.getByText('hello');
        const range = document.createRange();
        range.setStart(body.firstChild, 0);
        range.setEnd(body.firstChild, 4);
        document.getSelection().removeAllRanges();
        document.getSelection().addRange(range);

        fireEvent.click(body);
        expect(onSelect).not.toHaveBeenCalled();

        document.getSelection().removeAllRanges();
        fireEvent.click(body);
        expect(onSelect).toHaveBeenCalledTimes(1);
    });

    it('lets a link in a markdown body open without also acting on the message', () => {
        const onSelect = vi.fn();
        render(
            <MessageRow
                message={message({
                    body: 'See [the order](https://x.se/1)',
                    bodyFormat: 'markdown',
                })}
                showAuthor
                showAvatar
                selectable
                onSelect={onSelect}
            />
        );
        fireEvent.click(screen.getByRole('link', { name: 'the order' }));
        expect(onSelect).not.toHaveBeenCalled();
        fireEvent.click(screen.getByText(/See/));
        expect(onSelect).toHaveBeenCalledTimes(1);
    });
});

describe('MessageRow — clicking a highlight', () => {
    const highlighted = {
        text: 'Please reload now',
        spans: [{ start: 7, end: 13, values: ['reload'], categories: [] }],
    };

    /** Render a selectable row with one highlight. */
    function renderRow(props = {}) {
        const onSelect = vi.fn();
        const onHighlightClick = vi.fn();
        const utils = render(
            <MessageRow
                message={message({ body: 'Please reload now' })}
                index={4}
                showAuthor
                showAvatar
                selectable
                onSelect={onSelect}
                highlights={highlighted}
                drawn={1}
                highlightClick="select"
                onHighlightClick={onHighlightClick}
                {...props}
            />
        );
        return { ...utils, onSelect, onHighlightClick };
    }

    it('selects the highlight’s value instead of acting on the message', () => {
        const { container, onSelect, onHighlightClick } = renderRow();
        fireEvent.click(container.querySelector('mark'));
        expect(onHighlightClick).toHaveBeenCalledWith(4, 0, false);
        expect(onSelect).not.toHaveBeenCalled();

        fireEvent.click(container.querySelector('mark'), { ctrlKey: true });
        expect(onHighlightClick).toHaveBeenLastCalledWith(4, 0, true);
    });

    it('acts on the message for a click beside the highlight', () => {
        const { onSelect, onHighlightClick } = renderRow();
        fireEvent.click(screen.getByText(/now/));
        expect(onSelect).toHaveBeenCalledTimes(1);
        expect(onHighlightClick).not.toHaveBeenCalled();
    });

    it('acts on the message for a click on a highlight while clicking highlights does not select', () => {
        const { container, onSelect, onHighlightClick } = renderRow({ highlightClick: null });
        fireEvent.click(container.querySelector('mark'));
        expect(onSelect).toHaveBeenCalledTimes(1);
        expect(onHighlightClick).not.toHaveBeenCalled();
    });
});

describe('MessageRow — kind chips', () => {
    const kinds = ['billing', 'urgent', 'vip', 'refund', 'late'];

    it('shows the first kinds as chips above the message text', () => {
        const { container } = render(
            <MessageRow
                message={message({ kinds: kinds.slice(0, 2) })}
                showAuthor
                showAvatar
                selectable={false}
                kindChips={{ max: 3 }}
            />
        );
        const bubble = container.querySelector('[data-message-index]') ?? container;
        const chips = [...bubble.querySelectorAll('span[title]')].map((chip) => chip.textContent);
        expect(chips).toEqual(['billing', 'urgent']);
        // Above the text: the chips come first in the bubble.
        const text = screen.getByText('hello');
        const first = screen.getByText('billing');
        expect(first.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('folds the kinds past the maximum into one chip that names them', () => {
        render(
            <MessageRow
                message={message({ kinds })}
                showAuthor
                showAvatar
                selectable={false}
                kindChips={{ max: 3 }}
            />
        );
        for (const kind of ['billing', 'urgent', 'vip']) {
            expect(screen.getByText(kind)).toBeInTheDocument();
        }
        expect(screen.queryByText('refund')).not.toBeInTheDocument();
        const more = screen.getByText('+2');
        expect(more).toHaveAttribute('aria-hidden', 'true');
        expect(more.parentElement).toHaveAttribute('title', 'refund, late');
        expect(screen.getByText('and 2 more kinds')).toBeInTheDocument();
    });

    it('says when a message had more kinds than were kept', () => {
        render(
            <MessageRow
                message={message({ kinds, kindsCapped: true })}
                showAuthor
                showAvatar
                selectable={false}
                kindChips={{ max: 4 }}
            />
        );
        expect(screen.getByText('+1+')).toBeInTheDocument();
        expect(screen.getByText('+1+').parentElement).toHaveAttribute('title', 'late, and more');
        expect(screen.getByText('and over 1 more kind')).toBeInTheDocument();
    });

    it('shows no chips while chips are off, or for a message without kinds', () => {
        const { container, rerender } = render(
            <MessageRow message={message({ kinds })} showAuthor showAvatar selectable={false} />
        );
        expect(screen.queryByText('billing')).not.toBeInTheDocument();
        rerender(
            <MessageRow
                message={message({ kinds: [] })}
                showAuthor
                showAvatar
                selectable={false}
                kindChips={{ max: 3 }}
            />
        );
        expect(container.querySelector('span[title]')).toBeNull();
    });

    it('renders a kind shaped like markup as text', () => {
        const evil = '<img src=x onerror="alert(1)">';
        const { container } = render(
            <MessageRow
                message={message({ kinds: [evil] })}
                showAuthor
                showAvatar
                selectable={false}
                kindChips={{ max: 3 }}
            />
        );
        expect(screen.getByText(evil)).toBeInTheDocument();
        expect(container.querySelector('img[src="x"]')).toBeNull();
    });

    it('lists at most 20 hidden kinds in the tooltip', async () => {
        const { hiddenKindsTitle } = await import('../../src/ui/KindChips');
        const hidden = Array.from({ length: 23 }, (_, i) => `k${i}`);
        expect(hiddenKindsTitle(hidden, false)).toBe(
            `${hidden.slice(0, 20).join(', ')}, and 3 more`
        );
        expect(hiddenKindsTitle(hidden, true)).toBe(
            `${hidden.slice(0, 20).join(', ')}, and over 3 more`
        );
        expect(hiddenKindsTitle(['a', 'b'], false)).toBe('a, b');
    });
});

describe('MessageRow — the copy button', () => {
    it('is left out until a copy handler is given', () => {
        render(<MessageRow message={message()} showAuthor showAvatar selectable={false} />);
        expect(screen.queryByRole('button', { name: 'Copy this message' })).toBeNull();
    });

    it('copies its own message, and the click is never a click on the message', () => {
        const onCopy = vi.fn();
        const onSelect = vi.fn();
        const one = message({ body: 'the reload failed' });
        render(
            <MessageRow
                message={one}
                showAuthor
                showAvatar
                selectable
                onSelect={onSelect}
                onCopy={onCopy}
            />
        );
        fireEvent.click(screen.getByRole('button', { name: 'Copy this message' }));
        expect(onCopy).toHaveBeenCalledWith(one);
        expect(onSelect).not.toHaveBeenCalled();
    });

    it('takes a tab stop only on the row that has one', () => {
        // The conversation keeps a single tab stop; a button per message would put hundreds in the
        // sheet, and tabbing past a long chat would take hundreds of presses.
        const { rerender } = render(
            <MessageRow message={message()} showAuthor selectable={false} onCopy={vi.fn()} />
        );
        expect(screen.getByRole('button', { name: 'Copy this message' })).toHaveAttribute(
            'tabindex',
            '-1'
        );

        rerender(
            <MessageRow
                message={message()}
                showAuthor
                selectable={false}
                tabbable
                onCopy={vi.fn()}
            />
        );
        expect(screen.getByRole('button', { name: 'Copy this message' })).toHaveAttribute(
            'tabindex',
            '0'
        );
    });

    it('is given room in the bubble, so it never covers the message it copies', () => {
        // It sits in the bubble's own upper corner, over the text's column rather than over the
        // padding, and a two-word message is narrower than the button. The gutter is held open
        // whether the button is drawn or not: reflowing the text under the pointer is worse again.
        const { container, rerender } = render(
            <MessageRow message={message({ body: 'ok' })} index={0} showAuthor onCopy={vi.fn()} />
        );
        const bubble = container.querySelector('[data-message-index]');
        expect(bubble.className).toMatch(/bubbleCopyRoom/);

        rerender(<MessageRow message={message({ body: 'ok' })} index={0} showAuthor />);
        expect(container.querySelector('[data-message-index]').className).not.toMatch(
            /bubbleCopyRoom/
        );
    });
});

describe('MessageRow — the avatar', () => {
    it('does what the bubble does, because it is part of the same message', () => {
        const onSelect = vi.fn();
        const one = message({ author: participant({ avatarUrl: null }) });
        const { container } = render(
            <MessageRow message={one} showAuthor showAvatar selectable onSelect={onSelect} />
        );
        const avatar = container.querySelector('[class*="avatarFallback"]');
        expect(avatar).not.toBeNull();
        fireEvent.click(avatar);
        expect(onSelect).toHaveBeenCalledWith(one);
    });

    it('takes no tab stop and stays out of the accessibility tree', () => {
        // The bubble beside it offers the same action to a keyboard; two ways in would be two tab
        // stops per row, which is what the roving tabindex exists to prevent.
        const { container } = render(
            <MessageRow
                message={message()}
                showAuthor
                showAvatar
                selectable
                tabbable
                onSelect={vi.fn()}
            />
        );
        const avatar = container.querySelector('[class*="avatarFallback"]');
        expect(avatar).toHaveAttribute('aria-hidden', 'true');
        expect(avatar.getAttribute('tabindex')).toBeNull();
    });

    it('does nothing at all where a click on the message does nothing', () => {
        const onSelect = vi.fn();
        const { container } = render(
            <MessageRow
                message={message()}
                showAuthor
                showAvatar
                selectable={false}
                onSelect={onSelect}
            />
        );
        fireEvent.click(container.querySelector('[class*="avatarFallback"]'));
        expect(onSelect).not.toHaveBeenCalled();
    });
});

// Found on Qlik Sense May 2026: in edit mode a click on a message selected its author. The object no
// longer lets a click select there, so a bubble must not look or announce itself as clickable either.
describe('MessageRow — a bubble whose click selects nothing, as in edit mode', () => {
    /**
     * Render a message whose click selects nothing but whose details can still be opened.
     *
     * @param {object} [props] - Further props.
     * @returns {object} The render result, the bubble, and the spies.
     */
    function renderInert(props = {}) {
        const onSelect = vi.fn();
        const onShowDetails = vi.fn();
        const result = render(
            <MessageRow
                message={message({ author: participant({ avatarUrl: null }) })}
                index={0}
                showAuthor
                showAvatar
                selectable={false}
                onSelect={onSelect}
                onShowDetails={onShowDetails}
                {...props}
            />
        );
        const bubble = result.container.querySelector('[data-message-index="0"]');
        const avatar = result.container.querySelector('[class*="avatarFallback"]');
        return { ...result, bubble, avatar, onSelect, onShowDetails };
    }

    it('offers no pointer and no button role, although it has a Details link', () => {
        const { bubble } = renderInert();
        expect(bubble.className).not.toMatch(/selectable/);
        expect(bubble.getAttribute('role')).toBeNull();
    });

    it('selects nothing on a click, Enter or Space, and still opens its details', () => {
        const { bubble, onSelect, onShowDetails } = renderInert();
        fireEvent.click(bubble);
        fireEvent.keyDown(bubble, { key: 'Enter' });
        fireEvent.keyDown(bubble, { key: ' ' });
        expect(onSelect).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Details' }));
        expect(onShowDetails).toHaveBeenCalledTimes(1);
    });

    it('gives the avatar no pointer and no click either: it does what the bubble does', () => {
        // The Details link is no more a reason to offer the face than the bubble.
        const { avatar, onSelect } = renderInert();
        expect(avatar.className).not.toMatch(/selectable/);
        fireEvent.click(avatar);
        expect(onSelect).not.toHaveBeenCalled();
    });

    it('offers the pointer and the button role again where a click selects', () => {
        const { bubble, avatar, onSelect } = renderInert({ selectable: true });
        expect(bubble.className).toMatch(/selectable/);
        expect(bubble.getAttribute('role')).toBe('button');
        expect(avatar.className).toMatch(/selectable/);
        fireEvent.click(bubble);
        expect(onSelect).toHaveBeenCalledTimes(1);
    });
});
