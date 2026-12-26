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
 * Read the outline the stylesheets give an element that has the focus, by the weight of their rules.
 *
 * jsdom does not work it out for a button or a link. A `:focus-visible` counts as `:focus` here, since jsdom only
 * guesses whether it was a key that moved the focus.
 *
 * @param {Element} element - The element.
 * @returns {string} The `outline` of the heaviest rule that reaches it, or of the last of several; '' for none.
 */
export function outlineOf(element) {
    let heaviest = 0;
    let outline = '';
    for (const { selectorText, style } of [...document.styleSheets].flatMap((s) => [
        ...s.cssRules,
    ])) {
        if (!style?.outline) continue;
        for (const written of selectorText.split(/,\s*/)) {
            const selector = written.replaceAll(':focus-visible', ':focus');
            // Every class, attribute and pseudo-class counts for one, and :not() for what is in it.
            const weight = selector.replaceAll(':not', '').match(/[.[:]/g)?.length ?? 0;
            if (weight < heaviest || !element.matches(selector)) continue;
            heaviest = weight;
            outline = style.outline;
        }
    }
    return outline;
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
