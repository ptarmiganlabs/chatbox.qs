import { describe, it, expect } from 'vitest';
import {
    DEFAULT_ORDER,
    ORDERS,
    flipOrder,
    keepPick,
    pickOrder,
    readOrder,
    resolveOrder,
    withOrder,
} from '../../src/chat/order';
import definition from '../../src/object-properties';

describe('readOrder', () => {
    it('shows the oldest message first unless told otherwise: the newest at the bottom, as a chat reads', () => {
        expect(DEFAULT_ORDER).toBe(ORDERS.OLDEST);
        expect(definition.chatbox.order).toBe(ORDERS.OLDEST);
        expect(readOrder('oldest')).toBe('oldest');
        expect(readOrder(undefined)).toBe('oldest');
    });

    it('reads Newest first, and nothing else, as newest', () => {
        expect(readOrder('newest')).toBe('newest');
        for (const value of ['Newest', 'desc', 1, true, null, {}]) {
            expect(readOrder(value)).toBe('oldest');
        }
    });
});

describe('flipOrder', () => {
    it('goes to the other end', () => {
        expect(flipOrder('oldest')).toBe('newest');
        expect(flipOrder('newest')).toBe('oldest');
        expect(flipOrder(undefined)).toBe('newest');
    });
});

describe('resolveOrder', () => {
    it('follows the setting while the reader has picked nothing', () => {
        expect(resolveOrder('oldest', null)).toBe('oldest');
        expect(resolveOrder('newest', null)).toBe('newest');
        expect(resolveOrder(undefined, null)).toBe('oldest');
    });

    it("takes the reader's pick over the setting it was made over", () => {
        expect(resolveOrder('oldest', pickOrder('oldest', 'newest'))).toBe('newest');
        expect(resolveOrder('newest', pickOrder('newest', 'oldest'))).toBe('oldest');
        // An object saved before the setting existed reads as Oldest first, and so does the pick's record.
        expect(resolveOrder(undefined, pickOrder(undefined, 'newest'))).toBe('newest');
    });

    it('gives the pick up the moment the setting itself changes', () => {
        expect(resolveOrder('newest', pickOrder('oldest', 'oldest'))).toBe('newest');
        expect(resolveOrder('oldest', pickOrder('newest', 'newest'))).toBe('oldest');
    });
});

describe('keepPick', () => {
    it('keeps the very same pick while the setting is the one it was made over', () => {
        const picked = pickOrder('oldest', 'newest');
        expect(keepPick('oldest', picked)).toBe(picked);
        expect(keepPick(undefined, picked)).toBe(picked);
        expect(keepPick('oldest', null)).toBeNull();
    });

    it('lets it go for good: the setting changed back does not bring it back', () => {
        let picked = pickOrder('oldest', 'newest');
        for (const setting of ['newest', 'oldest']) picked = keepPick(setting, picked);
        expect(picked).toBeNull();
        expect(resolveOrder('oldest', picked)).toBe('oldest');
    });
});

describe('withOrder', () => {
    it('hands back the bag itself when it already says so', () => {
        const bag = { order: 'oldest', maxMessages: 10 };
        expect(withOrder(bag, 'oldest')).toBe(bag);
        const unsaved = { maxMessages: 10 };
        expect(withOrder(unsaved, 'oldest')).toBe(unsaved);
    });

    it('copies the bag with the order shown, leaving the stored one alone', () => {
        const bag = { order: 'oldest', maxMessages: 10 };
        const shown = withOrder(bag, 'newest');
        expect(shown).toEqual({ order: 'newest', maxMessages: 10 });
        expect(bag.order).toBe('oldest');
        expect(withOrder(undefined, 'newest')).toEqual({ order: 'newest' });
    });
});
