import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Guards on the stylesheet, which no component test can see: jsdom applies no CSS.
const css = readFileSync(resolve(process.cwd(), 'src/ui/chat.module.css'), 'utf8');

/** The declarations of the first rule whose selector list contains every given selector. */
function declarationsOf(...selectors) {
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g);
    for (const [, selectorList, body] of rules) {
        const listed = selectorList.split(',').map((s) => s.trim());
        if (selectors.every((selector) => listed.includes(selector))) return body;
    }
    return null;
}

describe('selectable message text', () => {
    it('switches text selection back on for bodies, detail quotes and names', () => {
        // The Qlik Sense client sets user-select: none on every element (textview.qs GOTCHAS 14).
        const body = declarationsOf(
            '.root .body',
            '.root .body *',
            '.root .detailQuote',
            '.root .detailQuote *',
            '.root .author',
            '.root .author *'
        );
        expect(body).not.toBeNull();
        expect(body).toMatch(/(^|;|\s)user-select:\s*text/);
        expect(body).toMatch(/-webkit-user-select:\s*text/);
    });
});

describe('kind chips in the stylesheet', () => {
    it('never lets a kind chip be selected or copied with the message text', () => {
        const chip = declarationsOf('.kindChip');
        expect(chip).not.toBeNull();
        expect(chip).toMatch(/(^|;|\s)user-select:\s*none/);
        expect(chip).toMatch(/-webkit-user-select:\s*none/);
    });

    it('cuts a long kind short instead of widening the bubble', () => {
        const chip = declarationsOf('.kindChip');
        expect(chip).toMatch(/max-width:\s*100%/);
        expect(chip).toMatch(/text-overflow:\s*ellipsis/);
        expect(declarationsOf('.kinds')).toMatch(/flex-wrap:\s*wrap/);
    });
});

describe('highlights in the stylesheet', () => {
    it('never lets a category label be selected or copied with the text', () => {
        const label = declarationsOf(".root[data-labels='true'] .mark[data-label]::after");
        expect(label).not.toBeNull();
        expect(label).toMatch(/content:\s*attr\(data-label\)/);
        expect(label).toMatch(/(^|;|\s)user-select:\s*none/);
    });

    it('repeats a highlight’s tint on every line of a value that wraps', () => {
        const mark = declarationsOf('.mark');
        expect(mark).toMatch(/(^|;|\s)box-decoration-break:\s*clone/);
        expect(mark).toMatch(/-webkit-box-decoration-break:\s*clone/);
    });

    it('keeps the bar from being squeezed to nothing by a long conversation', () => {
        expect(declarationsOf('.bar')).toMatch(/flex:\s*none/);
    });

    it('keeps the lane headers and the caption above the lanes from being squeezed too', () => {
        expect(declarationsOf('.laneHeader')).toMatch(/flex:\s*none/);
        expect(declarationsOf('.laneHead')).toMatch(/flex:\s*none/);
        expect(declarationsOf('.laneCaption')).toMatch(/flex:\s*none/);
    });

    it('uses no color-mix(), which the browser that renders exports may not know', () => {
        // Comments may name it; rules may not.
        expect(css.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/color-mix\(/);
    });
});

describe('the buttons in the bar and the lane headers', () => {
    it('are large enough to find and to hit', () => {
        // They were 14.8 by 14.1 px, and readers neither found them nor hit them.
        const px = (rule, property) =>
            Number(new RegExp(`(?:^|[;\\s])${property}:\\s*(\\d+)px`).exec(rule)?.[1]);
        const step = declarationsOf('.step');
        expect(px(step, 'width')).toBeGreaterThanOrEqual(24);
        expect(px(step, 'height')).toBeGreaterThanOrEqual(22);
        expect(px(declarationsOf('.lanePage'), 'min-width')).toBeGreaterThanOrEqual(24);
    });

    it('stay inside a narrow object, the groups shrinking before a button is cut off', () => {
        expect(declarationsOf('.actions')).toMatch(/min-width:\s*0/);
        expect(declarationsOf('.group')).toMatch(/max-width:\s*100%/);
        // With a counter of five digits, a box of 70 px pushed the next-match button past the edge.
        const least = /min-width:\s*(\d+)px/.exec(declarationsOf('.search'))?.[1];
        expect(Number(least)).toBeLessThanOrEqual(40);
    });

    it('show focus on the filled button in a colour that is not its own', () => {
        // The theme's focus colour is a blue of 1.2 to 1 against the fill.
        expect(declarationsOf('.lanePage:focus-visible')).toMatch(/outline:[^;]*#ffffff/);
        const disabled = declarationsOf(".lanePage[aria-disabled='true']:focus-visible");
        expect(disabled).toMatch(/outline-color:\s*var\(--cqs-focus/);
    });
});

describe('the stylesheet keeps the font family and the font size apart', () => {
    it('reads a different custom property for each on the root', () => {
        // GOTCHAS 38: one name for both made font-family invalid, and it was dropped without a word.
        const root = declarationsOf('.root');
        expect(root).not.toBeNull();
        expect(root).toMatch(/font-family:\s*var\(--cqs-font-family/);
        expect(root).toMatch(/font-size:\s*var\(--cqs-read-size,\s*var\(--cqs-font-size/);
        expect(root).not.toMatch(/var\(--cqs-font[,)]/);
    });

    it('lets the density classes own the size, and nothing else', () => {
        for (const density of ['.densityComfortable', '.densityCompact', '.densityUltra']) {
            const rule = declarationsOf(density);
            expect(rule, density).toMatch(/--cqs-font-size:\s*\d+px/);
            expect(rule, density).not.toMatch(/--cqs-font:/);
        }
    });
});

describe('lane headers in the stylesheet', () => {
    it('fit their lane whether they are buttons or not', () => {
        // A header that does not select is a div. Given width 100%, a div is content-box, and its padding
        // ran into the next lane, which is how every header in an image or PDF export looked; saying
        // border-box did not reach the export. A div fills its lane without a width, padding inside.
        const header = declarationsOf('.laneHeader');
        expect(header).not.toBeNull();
        expect(header).not.toMatch(/(^|;|\s)width:/);
        // A button sizes to its content, so it alone is given the width, as border-box.
        const button = declarationsOf('button.laneHeader');
        expect(button).not.toBeNull();
        expect(button).toMatch(/width:\s*100%/);
        expect(button).toMatch(/box-sizing:\s*border-box/);
    });
});
