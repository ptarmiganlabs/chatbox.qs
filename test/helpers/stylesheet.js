/**
 * Apply a stylesheet of ours to the test document.
 *
 * jsdom lays nothing out, but it does answer `getComputedStyle` from the rules of a `<style>` element. So a
 * test can see whether a rule reaches the element it is for, which a guard that reads the CSS as text
 * cannot: a selector that no longer matches what is rendered still reads well.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { onTestFinished } from 'vitest';
import styles from '../../src/ui/chat.module.css';

/**
 * Apply a stylesheet for the rest of the running test.
 *
 * @param {string} css - The sheet.
 * @returns {void}
 */
export function applyCss(css) {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);
    onTestFinished(() => style.remove());
}

/**
 * Read the object's own stylesheet, with the class names its components are given under test.
 *
 * @returns {string} The sheet.
 */
export function objectCss() {
    const css = readFileSync(resolve(process.cwd(), 'src/ui/chat.module.css'), 'utf8');
    return css.replace(/\.([A-Za-z][\w-]*)/g, (_, name) => `.${styles[name]}`);
}

/**
 * Read what the stylesheets give an element's generated content, which jsdom does not work out.
 *
 * @param {Element} element - The element.
 * @returns {{[property: string]: string}} What reaches its `::after`, where a later rule wins.
 */
export function afterOf(element) {
    const reached = {};
    for (const { selectorText, style } of [...document.styleSheets].flatMap((s) => [
        ...s.cssRules,
    ])) {
        const reaches = (selectorText ?? '')
            .split(/,\s*/)
            .some((s) => s.endsWith('::after') && element.matches(s.slice(0, -'::after'.length)));
        if (reaches) for (const name of style) reached[name] = style.getPropertyValue(name);
    }
    return reached;
}
