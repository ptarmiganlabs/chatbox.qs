import { describe, it, expect } from 'vitest';
import { render } from '../../src/ui/chat-renderer';

describe('drawing the object', () => {
    it('has drawn a snapshot when it returns, for Sense to take its picture', () => {
        const element = document.createElement('div');
        const layout = { snapshotData: { chatbox: {} } };
        render(element, ({ text }) => text, { text: 'first', layout });
        expect(element.textContent).toBe('first');
        render(element, ({ text }) => text, { text: 'second', layout });
        expect(element.textContent).toBe('second');
    });
});
