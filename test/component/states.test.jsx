import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Loading, NotConfigured, emptyStateMessage } from '../../src/ui/states';

describe('NotConfigured', () => {
    it('asks for a Participant dimension in the participant model', () => {
        render(<NotConfigured missing={['author']} />);
        expect(screen.getByText(/a Participant dimension/)).toBeInTheDocument();
        // Human names, not role ids.
        expect(screen.getByText('Missing: Participant')).toBeInTheDocument();
    });

    it('asks for From and To dimensions in the From → To model', () => {
        render(<NotConfigured missing={['recipient']} conversationModel="fromTo" />);
        expect(screen.getByText(/a From and a To dimension/)).toBeInTheDocument();
        expect(screen.getByText('Missing: To')).toBeInTheDocument();
    });

    it('shows what each dimension currently is, so a model switch is explicable', () => {
        render(
            <NotConfigured
                missing={['recipient']}
                conversationModel="fromTo"
                assigned={[
                    { label: 'Message ID', column: 'MsgId' },
                    { label: 'Conversation', column: 'ChatId' },
                ]}
            />
        );
        expect(
            screen.getByText('Assigned: Message ID = MsgId · Conversation = ChatId')
        ).toBeInTheDocument();
    });
});

describe('Loading', () => {
    it('says how many rows are read, which is not how many messages they make', () => {
        const { rerender } = render(<Loading loaded={2000} total={12000} />);
        expect(screen.getByText('Loading 2,000 of 12,000 rows…')).toBeInTheDocument();
        rerender(<Loading total={12000} />);
        expect(screen.getByText('Loading 0 of 12,000 rows…')).toBeInTheDocument();
    });

    it('counts nothing until it knows how many there are', () => {
        render(<Loading />);
        expect(screen.getByText('Loading conversation…')).toBeInTheDocument();
    });
});

describe('emptyStateMessage', () => {
    const conversation = (meta) => ({ messages: [], meta });

    it('prefers the app author’s calculation-condition message', () => {
        expect(
            emptyStateMessage(conversation({ phantomRows: 3, rowsLoaded: 3 }), 'Pick a chat')
        ).toBe('Pick a chat');
    });

    it('explains a cube whose every row was a phantom', () => {
        expect(emptyStateMessage(conversation({ phantomRows: 3, rowsLoaded: 3 }), null)).toMatch(
            /3 row\(s\), but none of them is a message/
        );
    });

    it('explains a cube whose phantom rows were skipped at its end, leaving nothing to read', () => {
        const meta = { phantomRows: 0, phantomRowsSkipped: 7000, rowsLoaded: 0 };
        expect(emptyStateMessage(conversation(meta), null)).toMatch(
            /7,000 row\(s\), but none of them is a message/
        );
    });

    it('counts the phantom rows read and skipped together', () => {
        const meta = { phantomRows: 2, phantomRowsSkipped: 5, rowsLoaded: 2 };
        expect(emptyStateMessage(conversation(meta), null)).toMatch(/7 row\(s\)/);
        // A message read among them is not an empty cube.
        expect(emptyStateMessage(conversation({ ...meta, rowsLoaded: 3 }), null)).toBeNull();
    });

    it('falls back to the default text otherwise', () => {
        expect(emptyStateMessage(conversation({ phantomRows: 0, rowsLoaded: 0 }), null)).toBeNull();
        expect(emptyStateMessage(undefined, null)).toBeNull();
    });
});
