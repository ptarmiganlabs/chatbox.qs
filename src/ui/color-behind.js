/**
 * Read the colour that the page shows behind the object.
 *
 * Where a theme's background is see-through, the reader sees the page through the object: in Sense Classic
 * the sheet, which can have a colour of its own (GOTCHAS 64). Neither the theme nor nebula says which
 * colour that is. The page does.
 */
import { colorFromText, mixColors } from '../theme/color-parse';

/**
 * Read the colour behind an element: the nearest background that covers, with the see-through ones in front
 * of it laid over it.
 *
 * @param {Element} element - The element. Its own background is not part of the answer.
 * @returns {?import('../theme/color-parse').Rgba} The colour, which covers; null when an image or a gradient
 *     shows there, when a colour cannot be read, or when nothing covers.
 */
export function colorBehind(element) {
    const layers = [];
    for (let at = element.parentElement; at; at = at.parentElement) {
        const { backgroundColor, backgroundImage } = getComputedStyle(at);
        const color = colorFromText(backgroundColor);
        if (backgroundImage !== 'none' || color === null) return null;
        layers.push(color);
        if (color.a === 1) {
            return layers.reduceRight((under, over) => mixColors(under, over, over.a));
        }
    }
    return null;
}

/**
 * Watch for a change of the colour behind an element.
 *
 * Sense writes a sheet's colour into the style of elements around the objects, and tells the objects
 * nothing. Pointing and scrolling change no style there, so this is quiet until something does.
 *
 * @param {Element} element - The element, on its sheet.
 * @param {() => void} onChange - Called when the style or the class of anything around it has changed.
 * @returns {() => void} Stops watching.
 */
export function watchColorBehind(element, onChange) {
    const observer = new MutationObserver(onChange);
    for (let at = element.parentElement; at; at = at.parentElement) {
        observer.observe(at, { attributeFilter: ['class', 'style'] });
    }
    return () => observer.disconnect();
}
