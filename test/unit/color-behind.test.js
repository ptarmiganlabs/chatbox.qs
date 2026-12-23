import { describe, it, expect, vi, afterEach } from 'vitest';
import { colorBehind, watchColorBehind } from '../../src/ui/color-behind';

/** Put an element inside one box per style, the first being the outermost. */
function inside(...styles) {
    let at = document.body;
    for (const style of styles) {
        const box = document.createElement('div');
        box.setAttribute('style', style);
        at.append(box);
        at = box;
    }
    const element = document.createElement('div');
    at.append(element);
    return element;
}
const rgb = (r, g, b) => ({ r, g, b, a: 1 });

afterEach(() => document.body.replaceChildren());

describe('the colour behind an element', () => {
    it('is the nearest background that covers, however far out', () => {
        expect(colorBehind(inside('background: #102030', 'background: #cfe3f7', '', ''))).toEqual(
            rgb(207, 227, 247)
        );
    });

    it('has the see-through backgrounds in front of it laid over it, the nearest last', () => {
        const element = inside(
            'background: #000',
            'background: rgba(255, 255, 255, 0.5)',
            'background: rgba(255, 0, 0, 0.5)'
        );
        const { r, g, b, a } = colorBehind(element);
        // Half white over black is 127.5 all round, and half red over that is 191.25, 63.75 and 63.75.
        expect([r, g, b].map(Math.round)).toEqual([191, 64, 64]);
        expect(a).toBe(1);
    });

    it("is never the element's own", () => {
        const element = inside('background: #cfe3f7');
        element.style.background = '#102030';
        expect(colorBehind(element)).toEqual(rgb(207, 227, 247));
    });

    it('is unknown where an image or a gradient shows', () => {
        expect(colorBehind(inside('background: #cfe3f7 url(sheet.png)', ''))).toBeNull();
        expect(
            colorBehind(
                inside('background: #cfe3f7', 'background-image: linear-gradient(red, blue)')
            )
        ).toBeNull();
        // Behind a colour that covers, no image shows.
        expect(colorBehind(inside('background: url(sheet.png)', 'background: #fff'))).toEqual(
            rgb(255, 255, 255)
        );
    });

    it('is unknown where nothing covers, and outside a page', () => {
        expect(colorBehind(inside('', 'background: #0000001a'))).toBeNull();
        expect(colorBehind(document.createElement('div'))).toBeNull();
    });
});

describe('watching the colour behind an element', () => {
    /** The outermost box, two boxes out from the element, and what is called when it changes. */
    function watched() {
        const element = inside('background: #ffffff', '', '');
        const onChange = vi.fn();
        const stop = watchColorBehind(element, onChange);
        return { element, onChange, stop, sheet: document.body.firstElementChild };
    }

    it('tells of a new style or class on anything around it, once for a change made in steps', async () => {
        const { onChange, sheet } = watched();
        // As Sense gives a sheet its colour: several writes, one after the other.
        sheet.style.backgroundColor = '';
        sheet.style.backgroundColor = '#cfe3f7';
        await Promise.resolve();
        expect(onChange).toHaveBeenCalledTimes(1);
        sheet.className = 'dark';
        await Promise.resolve();
        expect(onChange).toHaveBeenCalledTimes(2);
    });

    it('says nothing of the element itself, of what is beside it, or once it is stopped', async () => {
        const { element, onChange, sheet, stop } = watched();
        element.style.setProperty('--cqs-surface', '#cfe3f7');
        element.after(document.createElement('div'));
        element.nextSibling.style.backgroundColor = '#cfe3f7';
        await Promise.resolve();
        stop();
        sheet.style.backgroundColor = '#cfe3f7';
        await Promise.resolve();
        expect(onChange).not.toHaveBeenCalled();
    });
});
