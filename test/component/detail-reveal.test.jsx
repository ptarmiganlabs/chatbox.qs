import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import DetailReveal from '../../src/ui/DetailReveal';

const msg = (over = {}) => ({
    id: 'm1',
    elem: 1,
    body: 'Morning — did the reload finish?',
    bodyFormat: 'text',
    author: { key: 'Ada', elem: 10, label: 'Ada Lovelace', color: '#4477aa', side: 'left' },
    ts: 1757318400000,
    tsText: '08:12',
    threadId: 'T1',
    kind: 'text',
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

describe('DetailReveal', () => {
    it('shows the message and its facts', () => {
        render(
            <DetailReveal
                message={msg()}
                messages={[msg()]}
                index={0}
                mode="pane"
                onClose={vi.fn()}
            />
        );
        expect(screen.getByText('Morning — did the reload finish?')).toBeInTheDocument();
        expect(screen.getByText('08:12')).toBeInTheDocument();
        expect(screen.getByText('T1')).toBeInTheDocument();
        // Named once, in the header — not repeated as a fact underneath it.
        expect(screen.getAllByText('Ada Lovelace')).toHaveLength(1);
        expect(screen.queryByText('Participant')).not.toBeInTheDocument();
    });

    it('names the participant inline, where there is no header to do it', () => {
        render(
            <DetailReveal
                message={msg()}
                messages={[msg()]}
                index={0}
                mode="inline"
                onClose={vi.fn()}
            />
        );
        expect(screen.getByText('Participant')).toBeInTheDocument();
        expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
    });

    it('omits facts that have no value rather than showing blanks', () => {
        render(
            <DetailReveal
                message={msg({ threadId: null, kind: null, tsText: null })}
                messages={[msg()]}
                index={0}
                mode="pane"
                onClose={vi.fn()}
            />
        );
        expect(screen.queryByText('Thread')).not.toBeInTheDocument();
        expect(screen.queryByText('Kind')).not.toBeInTheDocument();
    });

    it('lists every kind of a message whose kinds show as chips', () => {
        render(
            <DetailReveal
                message={msg({ kind: 'billing,urgent,vip', kinds: ['billing', 'urgent', 'vip'] })}
                messages={[msg()]}
                index={0}
                mode="pane"
                onClose={vi.fn()}
            />
        );
        expect(screen.getByText('billing, urgent, vip')).toBeInTheDocument();
    });

    it('closes from the header in pane and overlay modes', () => {
        const onClose = vi.fn();
        render(
            <DetailReveal
                message={msg()}
                messages={[msg()]}
                index={0}
                mode="overlay"
                onClose={onClose}
            />
        );
        fireEvent.click(screen.getByLabelText('Close details'));
        expect(onClose).toHaveBeenCalled();
    });

    it('closes from the inline affordance, which has no header', () => {
        const onClose = vi.fn();
        render(
            <DetailReveal
                message={msg()}
                messages={[msg()]}
                index={0}
                mode="inline"
                onClose={onClose}
            />
        );
        expect(screen.queryByLabelText('Close details')).not.toBeInTheDocument();
        fireEvent.click(screen.getByText('Close'));
        expect(onClose).toHaveBeenCalled();
    });

    it.each([
        [3, /combines 3 messages/],
        [12000, /combines 12,000 messages/],
    ])('explains a merged bubble in the detail too: %i messages', (rowCount, text) => {
        render(
            <DetailReveal
                message={msg({ merged: true, rowCount })}
                messages={[msg()]}
                index={0}
                mode="pane"
                onClose={vi.fn()}
            />
        );
        expect(screen.getByText(text)).toBeInTheDocument();
    });

    describe('KPIs', () => {
        const withKpi = (num) =>
            msg({ kpis: [{ key: 'k', label: 'Sentiment', text: String(num), num }] });

        it('renders a KPI with its label and value', () => {
            render(
                <DetailReveal
                    message={withKpi(0.82)}
                    messages={[withKpi(0.1), withKpi(0.82), withKpi(0.5)]}
                    index={1}
                    mode="pane"
                    onClose={vi.fn()}
                />
            );
            expect(screen.getByText('Sentiment')).toBeInTheDocument();
            expect(screen.getByText('0.82')).toBeInTheDocument();
            expect(screen.getByRole('img', { name: /Sentiment/ })).toBeInTheDocument();
        });

        it('omits the sparkline when the conversation is too short to trend', () => {
            render(
                <DetailReveal
                    message={withKpi(0.82)}
                    messages={[withKpi(0.82)]}
                    index={0}
                    mode="pane"
                    onClose={vi.fn()}
                />
            );
            expect(screen.getByText('Sentiment')).toBeInTheDocument();
            expect(screen.queryByRole('img')).not.toBeInTheDocument();
        });

        it('shows a dash for a KPI with no value', () => {
            render(
                <DetailReveal
                    message={msg({ kpis: [{ key: 'k', label: 'Sentiment', text: '', num: null }] })}
                    messages={[msg()]}
                    index={0}
                    mode="pane"
                    onClose={vi.fn()}
                />
            );
            expect(screen.getByText('—')).toBeInTheDocument();
        });
    });

    it('reports media as unsupported rather than pretending to render it', () => {
        render(
            <DetailReveal
                message={msg({ media: [{ ref: 'a.png', kind: 'image', caption: null }] })}
                messages={[msg()]}
                index={0}
                mode="pane"
                onClose={vi.fn()}
            />
        );
        expect(screen.getByText(/1 attachment.*not yet supported/)).toBeInTheDocument();
    });
});

describe('DetailReveal — collapsed rows', () => {
    it('says a KPI varies instead of showing one row’s value', () => {
        const kpi = { key: 'k', label: 'Tokens', text: '', num: null, varies: true };
        const message = msg({ kpis: [kpi] });
        render(
            <DetailReveal
                message={message}
                messages={[message]}
                index={0}
                mode="pane"
                onClose={vi.fn()}
            />
        );
        expect(screen.getByText('Varies')).toBeInTheDocument();
    });

    it('explains a Message ID that another message shares', () => {
        const message = msg({ idConflict: true });
        render(
            <DetailReveal
                message={message}
                messages={[message]}
                index={0}
                mode="pane"
                onClose={vi.fn()}
            />
        );
        expect(screen.getByText(/has this Message ID/)).toBeInTheDocument();
    });
});

describe('DetailReveal — recipients', () => {
    const to = (...names) => names.map((name) => ({ key: name, label: name, unknown: false }));

    it('lists who the message went to', () => {
        const message = msg({ recipients: to('Bob', 'Cy') });
        render(
            <DetailReveal
                message={message}
                messages={[message]}
                index={0}
                mode="pane"
                onClose={vi.fn()}
            />
        );
        expect(screen.getByText('To')).toBeInTheDocument();
        expect(screen.getByText('Bob, Cy')).toBeInTheDocument();
    });

    it('calls the author From inline when there are recipients', () => {
        const message = msg({ recipients: to('Bob') });
        render(
            <DetailReveal
                message={message}
                messages={[message]}
                index={0}
                mode="inline"
                onClose={vi.fn()}
            />
        );
        expect(screen.getByText('From')).toBeInTheDocument();
        expect(screen.queryByText('Participant')).not.toBeInTheDocument();
    });

    it('warns when the recipient list may be incomplete', () => {
        const message = msg({ recipients: to('Bob'), recipientsPartial: true });
        render(
            <DetailReveal
                message={message}
                messages={[message]}
                index={0}
                mode="pane"
                onClose={vi.fn()}
            />
        );
        expect(screen.getByText(/Some recipients may be missing/)).toBeInTheDocument();
    });
});
