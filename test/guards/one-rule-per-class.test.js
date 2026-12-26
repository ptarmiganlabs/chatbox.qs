import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * A CSS module gives a class one name wherever it is used, so a rule written for a class that has one already
 * reaches the elements of both. The line of small print under a message and the summary in the bar were both
 * `.meta`: the bar's two lines stood in one row, in small print, and nothing said so.
 */
const css = readFileSync(resolve(process.cwd(), 'src/ui/chat.module.css'), 'utf8');

/** The classes that have a rule to themselves, once for each such rule. Rules inside an at-rule are left out. */
function classesWithARule(sheet) {
    const plain = sheet
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/@[^{}]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
    return [...plain.matchAll(/([^{}]+)\{[^{}]*\}/g)]
        .map(([, selector]) => selector.trim())
        .filter((selector) => /^\.[\w-]+$/.test(selector));
}

describe('the object’s stylesheet', () => {
    it('gives no class two rules of its own', () => {
        const classes = classesWithARule(css);
        expect(classes.length).toBeGreaterThan(50);
        expect(classes.filter((name, i) => classes.indexOf(name) !== i)).toEqual([]);
    });
});
