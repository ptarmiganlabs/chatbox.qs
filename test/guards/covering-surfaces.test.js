import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EXPORT_CSS } from '../../src/export/export-styles';

// A theme's background can be see-through: Sense Classic's is (GOTCHAS 64). jsdom draws nothing, so no
// component test can see a message show through; these read the stylesheets.
const css = readFileSync(resolve(process.cwd(), 'src/ui/chat.module.css'), 'utf8');

/** The rules of a stylesheet that take their background from a custom property. */
function backgroundsFrom(sheet, property) {
    const rules = sheet.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g);
    const background = new RegExp(`(^|[;\\s])background(-color)?:[^;]*var\\(${property}[,)]`);
    return [...rules].filter(([, , body]) => background.test(body)).map(([, list]) => list.trim());
}

describe('what lies on top of messages', () => {
    it('takes the colour that is never see-through', () => {
        expect(backgroundsFrom(css, '--cqs-surface').sort()).toEqual([
            '.detailHeader',
            '.detailOverlay',
            '.exportDialog',
            '.noticeText',
            '.separator',
        ]);
    });

    it('never takes the theme’s own background, which may be', () => {
        // These lie on the sheet, or on the bar. Something new goes in this list only if it does too: what
        // messages scroll under, or what opens over them, takes --cqs-surface.
        expect(backgroundsFrom(css, '--cqs-bg').sort()).toEqual([
            '.detailInline',
            '.detailPane',
            '.root',
            '.search',
            '.step',
        ]);
    });
});

describe('the page of an export', () => {
    it('has a background whatever the theme’s is, unless it was asked to have none', () => {
        expect(backgroundsFrom(EXPORT_CSS, '--cqs-surface')).toEqual(['.cx-page']);
        expect(backgroundsFrom(EXPORT_CSS, '--cqs-bg')).toEqual([]);
        expect(EXPORT_CSS).toMatch(
            /\.cx-page\[data-transparent='true'\]\s*\{\s*background:\s*transparent;/
        );
    });
});
