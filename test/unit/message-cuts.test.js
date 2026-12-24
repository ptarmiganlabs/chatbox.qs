import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cellsOf, gapsBetween } from '../../src/export/message-cuts';

/** The boxes of lines that are 20 tall and touch each other. */
const lines = (count, top = 0) =>
    Array.from({ length: count }, (_, index) => ({
        top: top + index * 20,
        bottom: top + index * 20 + 20,
    }));

/** Where gaps are: one number where two lines touch. */
const at = (gaps) => gaps.map(({ from, to }) => (from === to ? from : [from, to]));

describe('finding the gaps between the lines of a message', () => {
    it('finds one between any two lines, but leaves two lines together at either end', () => {
        expect(at(gapsBetween(lines(6)))).toEqual([40, 60, 80]);
        expect(at(gapsBetween(lines(4)))).toEqual([40]);
    });

    it('uses every gap of a message with too few lines for that', () => {
        expect(at(gapsBetween(lines(3)))).toEqual([20, 40]);
        expect(at(gapsBetween(lines(2)))).toEqual([20]);
        expect(gapsBetween(lines(1))).toEqual([]);
        expect(gapsBetween([])).toEqual([]);
    });

    it('finds the space between two paragraphs, and the blank lines between them', () => {
        const paragraphs = [...lines(2), ...lines(2, 46), ...lines(2, 146)];
        expect(at(gapsBetween(paragraphs))).toEqual([[40, 46], 66, [86, 146]]);
    });

    it('takes the pieces beside each other to be one line, in any order', () => {
        // A mark that is a little lower than the words around it, and a picture as tall as two lines.
        const mark = { top: 43, bottom: 61 };
        const picture = { top: 80, bottom: 120 };
        expect(at(gapsBetween([picture, ...lines(8), mark]))).toEqual([40, 60, 80, 120]);
    });
});

describe('measuring the messages of a row', () => {
    /** How many pixels of the frame a pixel of the export takes. */
    let zoom;

    /** Read boxes written as "top bottom, top bottom", or "top bottom width". */
    const boxes = (text) =>
        (text ? text.split(',') : []).map((box) => {
            const [top, bottom, width = 100] = box.trim().split(' ');
            return { top: top * zoom, bottom: bottom * zoom, width, height: (bottom - top) * zoom };
        });

    /** Write the boxes of a text in lines of 20, in a font that is so much shorter than its line. */
    const text = (count, top, less = 4) =>
        lines(count, top)
            .map((line) => `${line.top + less / 2} ${line.bottom - less / 2}`)
            .join();

    /**
     * Lay a row out: jsdom has no layout, so each element says where it is, and where the lines of its text are.
     * The message is 12 below the top of its cell, which is 100 down the page.
     */
    const row = (body) => {
        document.body.innerHTML = `<table><tr>
            <td><div class="cx-msg" data-box="88 600" style="height: 512px; padding-top: 12px">
                <div class="cx-author" data-lines="100 118">Ada</div>
                <div class="cx-body" style="line-height: 20px">${body}</div>
            </div></td>
            <td></td>
        </tr></table>`;
        return document.querySelector('tr');
    };

    beforeEach(() => {
        zoom = 1;
        Range.prototype.getClientRects = function getClientRects() {
            return boxes(this.startContainer.parentElement.dataset.lines);
        };
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function box() {
            return boxes(this.dataset.box)[0];
        });
    });
    afterEach(() => {
        delete Range.prototype.getClientRects;
        vi.restoreAllMocks();
        document.body.replaceChildren();
    });

    it('measures from the head of the message, and answers null where there is none', () => {
        const paragraph = `<p data-lines="${text(5, 120)}">Text</p>`;
        expect(cellsOf(row(paragraph))).toEqual([
            {
                pad: 12,
                height: 500,
                gaps: [
                    { from: 60, to: 60 },
                    { from: 80, to: 80 },
                ],
            },
            null,
        ]);
    });

    it('measures in the pixels of the export, whatever the frame is zoomed to', () => {
        const paragraph = `<p data-lines="${text(5, 120)}">Text</p>`;
        const plain = cellsOf(row(paragraph));
        zoom = 0.5;
        expect(cellsOf(row(paragraph))).toEqual(plain);
    });

    it('knows a line by its height, not by its font, which can reach into the lines around it', () => {
        const [cell] = cellsOf(row(`<p data-lines="${text(5, 120, -14)}">Text</p>`));
        expect(at(cell.gaps)).toEqual([60, 80]);
    });

    it('can cut in blank lines, which have a box with no width', () => {
        const [cell] = cellsOf(
            row(`<p data-lines="${text(2, 120)},162 178 0,${text(2, 180)}">T</p>`)
        );
        expect(at(cell.gaps)).toEqual([[60, 80]]);
    });

    it('never cuts through a picture', () => {
        const picture = '<img data-box="160 400">';
        const [cell] = cellsOf(
            row(
                `<p data-lines="${text(2, 120)}">T</p>${picture}<p data-lines="${text(2, 406)}">T</p>`
            )
        );
        expect(at(cell.gaps)).toEqual([60, [300, 306]]);
    });

    it('keeps the edge of a code block with the line next to it', () => {
        const [cell] = cellsOf(
            row(`<p data-lines="${text(2, 120)}">Text</p>
                <pre data-box="166 242" style="padding: 8px"><code data-lines="${text(3, 174)}">Code</code></pre>
                <p data-lines="${text(2, 248)}">Text</p>`)
        );
        // Above the block and below it, and between its three lines, but not between its edge and a line.
        expect(at(cell.gaps)).toEqual([[60, 66], 94, 114, [142, 148]]);
    });

    it('keeps the names of a table’s columns with its first row, and its borders with their cells', () => {
        const cell = (box, content) =>
            `<td data-box="${box}" style="padding: 3px" data-lines="${content}">Cell</td>`;
        const [{ gaps }] = cellsOf(
            row(`<p data-lines="${text(2, 120)}">Text</p>
                <table data-box="165.5 263.5">
                    <thead data-box="166 192"><tr>${cell('166 192', text(1, 169))}</tr></thead>
                    <tbody>
                        <tr>${cell('192 238', text(1, 195))}${cell('192 238', text(2, 195))}</tr>
                        <tr>${cell('238 263', text(1, 240))}</tr>
                    </tbody>
                </table>
                <p data-lines="${text(2, 270)}">Text</p>`)
        );
        expect(at(gaps)).toEqual([[60, 65.5], 115, 138, [163.5, 170]]);
    });

    it('keeps a heading with the line after it', () => {
        const [cell] = cellsOf(
            row(`<p data-lines="${text(2, 120)}">Text</p>
                <h2 data-box="166 184" data-lines="166 184" style="line-height: 18px; margin-bottom: 6px">Next</h2>
                <p data-lines="${text(4, 190)}">Text</p>`)
        );
        expect(at(cell.gaps)).toEqual([[60, 66], 110, 130]);
    });

    it('has nowhere to cut a message without text', () => {
        const element = row('');
        element.querySelector('.cx-body').remove();
        expect(cellsOf(element)[0]).toEqual({ pad: 12, height: 500, gaps: [] });
    });
});
