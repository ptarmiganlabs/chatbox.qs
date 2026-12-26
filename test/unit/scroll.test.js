import { describe, it, expect } from 'vitest';
import { isPartlyInView, keepInView } from '../../src/ui/scroll';

/** A list of rows in a view 300 px high, 40 px down the page, scrolled so far. */
function listOf(heights, scrollTop) {
    const list = document.createElement('div');
    Object.defineProperty(list, 'clientHeight', { value: 300 });
    list.getBoundingClientRect = () => ({ top: 40, bottom: 340 });
    list.scrollTop = scrollTop;
    let end = 0;
    const rows = heights.map((height) => {
        const start = end;
        end += height;
        const row = document.createElement('div');
        row.getBoundingClientRect = () => ({
            top: 40 + start - list.scrollTop,
            bottom: 40 + start + height - list.scrollTop,
        });
        return row;
    });
    return { list, rows };
}

const TEN = Array.from({ length: 10 }, () => 100);

describe('keepInView', () => {
    it.each([
        ['shows a row below the view at its bottom', 0, 3, 100],
        ['shows a row that is cut at the bottom whole', 50, 3, 100],
        ['shows a row above the view at its top', 500, 2, 200],
        ['shows a row that is cut at the top whole', 250, 2, 200],
        ['leaves a list that shows the row alone', 150, 3, 150],
    ])('%s', (_, from, row, to) => {
        const { list, rows } = listOf(TEN, from);
        keepInView(list, rows[row]);
        expect(list.scrollTop).toBe(to);
    });

    it('shows the start of a row that is higher than the view', () => {
        const { list, rows } = listOf([100, 100, 800, 100], 0);
        keepInView(list, rows[2]);
        expect(list.scrollTop).toBe(200);
    });
});

describe('isPartlyInView', () => {
    it('is true for a row of which any is in view', () => {
        const { list, rows } = listOf(TEN, 150);
        expect(rows.map((row) => isPartlyInView(list, row))).toEqual([
            false,
            ...[true, true, true, true],
            ...[false, false, false, false, false],
        ]);
    });
});
