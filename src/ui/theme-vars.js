/**
 * Bridge the Qlik theme into CSS custom properties.
 *
 * `useTheme()` returns a JavaScript object, not CSS variables, so the values
 * are read once per render and written onto the extension root; the static
 * CSS module then consumes them. That keeps all styling in a real stylesheet
 * while still following the app theme.
 *
 * Note the API surface is narrower than some documentation suggests: there is
 * no `theme.validateColor` and no `isDark()`. Light/dark is derived here from
 * the relative luminance of the resolved background, made opaque.
 */
import { contrastRatio } from '../export/export-colors';
import { colorFromText, cssColor, mixColors, relativeLuminance } from '../theme/color-parse';
import { colorBehind } from './color-behind';

/** Fallbacks used when the theme resolves nothing. */
const DEFAULTS = {
    background: '#ffffff',
    text: '#404040',
    muted: '#6c6c6c',
    border: '#d9d9d9',
    bubble: '#f2f2f2',
};

/** What goes behind a see-through background: white under dark text, near-black under light text. */
const WHITE = Object.freeze({ r: 255, g: 255, b: 255, a: 1 });
const NEAR_BLACK = Object.freeze({ r: 30, g: 30, b: 30, a: 1 });

/** The luminance above which a text is too light to read on white: less than 3:1, WCAG's for large text. */
const LIGHT_TEXT = 0.3;

/** The contrast that the text, and the muted text, must have with a colour the page gives. */
const READABLE = 3;

/**
 * Read a style value from the theme, walking progressively broader fallbacks.
 *
 * `getStyle` searches upward from its base path, so how the path is split
 * determines how far the search reaches — hence several attempts.
 *
 * @param {object} [theme] - The stardust theme object.
 * @param {string} attribute - The attribute to resolve, e.g. 'backgroundColor'.
 * @returns {?string} The resolved value, or null.
 */
function resolveStyle(theme, attribute) {
    if (!theme?.getStyle) return null;
    const attempts = [
        ['object', 'chatboxQs', attribute],
        ['object', '', attribute],
        ['', '', attribute],
    ];
    for (const [base, path, attr] of attempts) {
        try {
            const value = theme.getStyle(base, path, attr);
            if (value) return value;
        } catch {
            // A theme that throws must not take the render down with it.
        }
    }
    return null;
}

/**
 * Compute relative luminance for a CSS colour, for light/dark detection.
 *
 * @param {*} color - A CSS colour text: hex, rgb(), hsl() or a name.
 * @returns {number} Luminance in 0..1; defaults to 1 (light) when unparseable.
 */
export function luminance(color) {
    const parsed = colorFromText(color);
    return parsed === null ? 1 : relativeLuminance(parsed);
}

/**
 * Read the theme's background.
 *
 * It can be see-through: Sense Classic's is `transparent`, and so is nebula's own (GOTCHAS 64).
 *
 * @param {object} [theme] - The stardust theme object.
 * @returns {{written: string, seeThrough: ?import('../theme/color-parse').Rgba}} The background as the theme
 *     writes it; and as a colour when it is see-through, wholly or in part, else null.
 */
function backgroundOf(theme) {
    const written = resolveStyle(theme, 'backgroundColor') || DEFAULTS.background;
    // `colorFromText` leaves this name out: for a participant's or a category's colour it is no answer.
    const none = String(written).trim().toLowerCase() === 'transparent';
    const color = none ? { ...WHITE, a: 0 } : colorFromText(written);
    return { written, seeThrough: color === null || color.a === 1 ? null : color };
}

/**
 * Whether the sheet shows through the object in this theme.
 *
 * @param {object} [theme] - The stardust theme object.
 * @returns {boolean} True when the theme's background is see-through, wholly or in part.
 */
export function isSeeThrough(theme) {
    return backgroundOf(theme).seeThrough !== null;
}

/**
 * Work out the theme's background as a colour that covers what is behind it.
 *
 * Nothing in a theme says what is behind an object it leaves see-through, but its text was chosen to be read
 * there. So white goes behind a dark text and near-black behind a light one, and a background that is only
 * partly see-through is laid over that.
 *
 * @param {object} [theme] - The stardust theme object.
 * @returns {string} The colour; the theme's own background, as it is written, when that covers or cannot be
 *     read as a colour.
 */
function opaqueBackground(theme) {
    const { written, seeThrough } = backgroundOf(theme);
    if (seeThrough === null) return written;
    const text = colorFromText(resolveStyle(theme, 'color'));
    const behind = text !== null && relativeLuminance(text) > LIGHT_TEXT ? NEAR_BLACK : WHITE;
    return cssColor(mixColors(behind, seeThrough, seeThrough.a));
}

/**
 * Work out the colour a reader sees through the object, where the theme leaves it see-through.
 *
 * What covers messages takes this colour, and so does not stand out from the sheet around it. Not where the
 * text would be hard to read on it: a sheet can be dark under a theme whose text is dark too.
 *
 * @param {object} theme - The stardust theme object.
 * @param {Element} element - The object's element, on its sheet.
 * @param {Array<string>} texts - The colours of the text. Which is the faintest depends on the sheet: the
 *     muted one on a light sheet, and a dark text itself on a dark sheet.
 * @returns {?string} The colour, which covers; null when the theme's background does, when the page does not
 *     say, or when a text could not be read there.
 */
function colorSeenThrough(theme, element, texts) {
    const { seeThrough } = backgroundOf(theme);
    const behind = seeThrough === null ? null : colorBehind(element);
    if (behind === null) return null;
    const seen = mixColors(behind, seeThrough, seeThrough.a);
    const readable = texts
        .map((text) => colorFromText(text))
        .every((text) => text === null || contrastRatio(text, seen) >= READABLE);
    return readable ? cssColor(seen) : null;
}

/**
 * Decide whether the theme puts objects on a dark background.
 *
 * The one place the light/dark threshold lives: the custom properties below and the highlight
 * colours both follow it.
 *
 * @param {object} [theme] - The stardust theme object.
 * @returns {boolean} True when the resolved background, made opaque, is dark.
 */
export function isDarkTheme(theme) {
    return luminance(opaqueBackground(theme)) < 0.4;
}

/**
 * Build the CSS custom properties for the current theme.
 *
 * @param {object} [theme] - The stardust theme object.
 * @param {?Element} [element] - The object's element, when they are for the object on its sheet. An export
 *     lies on no sheet, and gives none.
 * @returns {object} A style object of CSS custom properties.
 */
export function themeVars(theme, element = null) {
    const isDark = isDarkTheme(theme);
    const muted = isDark ? '#a8a8a8' : DEFAULTS.muted;

    const text = resolveStyle(theme, 'color') || (isDark ? '#f0f0f0' : DEFAULTS.text);
    const fontFamily =
        resolveStyle(theme, 'fontFamily') ||
        "'QlikView Sans', 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif";

    return {
        // The object's own background, see-through when the theme's is.
        '--cqs-bg': backgroundOf(theme).written,
        // For what lies on top of messages, and for the page of an export: never see-through.
        '--cqs-surface':
            (element && colorSeenThrough(theme, element, [text, muted])) ?? opaqueBackground(theme),
        '--cqs-text': text,
        '--cqs-muted': muted,
        '--cqs-border': isDark ? '#4a4a4a' : DEFAULTS.border,
        '--cqs-bubble-bg': isDark ? '#2f3236' : DEFAULTS.bubble,
        '--cqs-bubble-own-bg': isDark ? '#26414f' : '#e3f1fb',
        '--cqs-font-family': fontFamily,
        '--cqs-radius': '10px',
        // Highlights, search matches and the bar above the conversation (from textview.qs).
        '--cqs-highlight': isDark ? 'rgba(255, 196, 0, 0.28)' : 'rgba(255, 196, 0, 0.35)',
        '--cqs-highlight-line': isDark ? '#e0b000' : '#b58900',
        '--cqs-find': isDark ? 'rgba(255, 160, 60, 0.45)' : 'rgba(255, 140, 0, 0.45)',
        '--cqs-find-line': isDark ? '#ffa64d' : '#c26a00',
        '--cqs-current': isDark ? '#f0f0f0' : '#262626',
        '--cqs-ruler': isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)',
        '--cqs-selected': '#009845',
        '--cqs-focus': isDark ? '#8cc4e6' : '#3f8ab3',
        // A pressed toolbar button, and the tint behind a group of them. Both darken a light
        // theme and lighten a dark one: one literal would make a pressed button on a dark theme
        // darker than the bar it sits in, which reads as unpressed (textview.qs).
        '--cqs-pressed': isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(0, 0, 0, 0.08)',
        '--cqs-groupbg': isDark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(0, 0, 0, 0.055)',
    };
}

export default themeVars;
