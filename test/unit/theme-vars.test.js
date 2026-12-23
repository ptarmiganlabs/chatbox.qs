import { afterEach, describe, it, expect, vi } from 'vitest';
import { colorFromText } from '../../src/theme/color-parse';
import { isDarkTheme, luminance, themeVars } from '../../src/ui/theme-vars';

/** A stardust theme that resolves the given attributes on every style path. */
function theme(styles) {
    return { getStyle: vi.fn((_base, _path, attribute) => styles[attribute]) };
}

describe('luminance', () => {
    it('reads short and long hex colours', () => {
        expect(luminance('#fff')).toBeCloseTo(1);
        expect(luminance('#000000')).toBe(0);
        expect(luminance('#ffffff80')).toBeCloseTo(1);
    });

    it('reads rgb() and rgba() colours', () => {
        expect(luminance('rgb(0, 0, 0)')).toBe(0);
        expect(luminance('rgba(255,255,255,0.4)')).toBeCloseTo(1);
    });

    it('reads hsl() and named colours, which the old hex-and-rgb reader took for light', () => {
        expect(luminance('hsl(0, 0%, 12%)')).toBeLessThan(0.4);
        expect(luminance('black')).toBe(0);
        expect(luminance('White')).toBeCloseTo(1);
    });

    it('ranks a dark grey below a light grey', () => {
        expect(luminance('#323232')).toBeLessThan(0.4);
        expect(luminance('#f2f2f2')).toBeGreaterThan(0.4);
    });

    it('treats what it cannot read as light', () => {
        expect(luminance('transparent')).toBe(1);
        expect(luminance(undefined)).toBe(1);
        expect(luminance(42)).toBe(1);
    });
});

describe('isDarkTheme', () => {
    it("decides from the theme's resolved background", () => {
        expect(isDarkTheme(theme({ backgroundColor: '#1e1e1e' }))).toBe(true);
        expect(isDarkTheme(theme({ backgroundColor: '#ffffff' }))).toBe(false);
    });

    it('takes a theme without a background, or no theme at all, as light', () => {
        expect(isDarkTheme(theme({}))).toBe(false);
        expect(isDarkTheme(undefined)).toBe(false);
    });

    it('agrees with the custom properties, so highlights and bubbles never disagree', () => {
        const dark = theme({ backgroundColor: '#1e1e1e' });
        expect(isDarkTheme(dark)).toBe(true);
        expect(themeVars(dark)['--cqs-bubble-bg']).toBe('#2f3236');
        const light = theme({ backgroundColor: '#fafafa' });
        expect(isDarkTheme(light)).toBe(false);
        expect(themeVars(light)['--cqs-bubble-bg']).toBe('#f2f2f2');
    });
});

describe('a background that is see-through', () => {
    // What two themes answer: Sense Classic (Qlik Sense May 2026), and nebula's own dark one.
    const senseClassic = theme({ backgroundColor: 'transparent', color: '#595959' });
    const nebulaDark = theme({ backgroundColor: 'transparent', color: '#fbfbfb' });

    it('is left to the object, and never given to what lies on top of messages', () => {
        const vars = themeVars(senseClassic);
        expect(vars['--cqs-bg']).toBe('transparent');
        expect(vars['--cqs-surface']).toBe('rgba(255, 255, 255, 1)');
    });

    it('is dark behind light text, and so is everything else that follows the theme', () => {
        const vars = themeVars(nebulaDark);
        expect(vars['--cqs-surface']).toBe('rgba(30, 30, 30, 1)');
        expect(isDarkTheme(nebulaDark)).toBe(true);
        expect(vars['--cqs-bubble-bg']).toBe('#2f3236');
        expect(vars['--cqs-muted']).toBe('#a8a8a8');
        expect(isDarkTheme(senseClassic)).toBe(false);
        expect(themeVars(senseClassic)['--cqs-bubble-bg']).toBe('#f2f2f2');
    });

    it('is laid over white or near-black when it is only partly see-through', () => {
        // A faint shadow over a light sheet was read as black, and a faint light over a dark one as white.
        const tinted = theme({ backgroundColor: 'rgba(0, 0, 0, 0.1)', color: '#404040' });
        expect(themeVars(tinted)['--cqs-surface']).toBe('rgba(230, 230, 230, 1)');
        expect(isDarkTheme(tinted)).toBe(false);
        const glass = theme({ backgroundColor: 'rgba(255, 255, 255, 0.1)', color: '#f0f0f0' });
        expect(themeVars(glass)['--cqs-surface']).toBe('rgba(53, 53, 53, 1)');
        expect(isDarkTheme(glass)).toBe(true);
    });

    it('covers however the theme writes it', () => {
        for (const backgroundColor of [
            'transparent',
            ' Transparent ',
            '#0000',
            '#ffffff00',
            '#1e1e1e80',
            'rgba(255, 255, 255, 0)',
            'rgb(0 0 0 / 50%)',
            'hsla(210, 40%, 30%, 0.3)',
            'ARGB(0, 255, 255, 255)',
        ]) {
            for (const color of ['#404040', '#f0f0f0', undefined]) {
                const surface = themeVars(theme({ backgroundColor, color }))['--cqs-surface'];
                expect(colorFromText(surface)?.a, `${backgroundColor} under ${color}`).toBe(1);
            }
        }
    });

    it('is white under a text it cannot judge, and under one that can be read on white', () => {
        for (const color of [undefined, 'var(--text)', 42, '#000000', '#595959', '#808080']) {
            const vars = themeVars(theme({ backgroundColor: 'transparent', color }));
            expect(vars['--cqs-surface'], String(color)).toBe('rgba(255, 255, 255, 1)');
        }
    });

    it('changes nothing for a theme whose background covers', () => {
        for (const backgroundColor of [
            '#FFFFFF',
            '#1e1e1e',
            'rgb(250, 246, 238)',
            'rgba(30, 30, 30, 1)',
            'midnightblue',
            // Not read as a colour here, but one the browser may know: passed on as it is.
            'oklch(30% 0.02 250)',
        ]) {
            const vars = themeVars(theme({ backgroundColor, color: '#f0f0f0' }));
            expect(vars['--cqs-surface']).toBe(backgroundColor);
            expect(vars['--cqs-bg']).toBe(backgroundColor);
        }
        expect(themeVars(undefined)['--cqs-surface']).toBe('#ffffff');
    });

    describe('on a sheet', () => {
        /** An element on a sheet with this background. */
        const on = (background) => {
            const sheet = document.createElement('div');
            sheet.style.background = background;
            document.body.append(sheet);
            return sheet.appendChild(document.createElement('div'));
        };
        const surface = (styles, background) =>
            themeVars(theme(styles), on(background))['--cqs-surface'];
        afterEach(() => document.body.replaceChildren());

        it('gives what covers messages the colour of the sheet, so that it does not stand out', () => {
            const classic = { backgroundColor: 'transparent', color: '#595959' };
            expect(surface(classic, '#ffffff')).toBe('rgba(255, 255, 255, 1)');
            expect(surface(classic, '#cfe3f7')).toBe('rgba(207, 227, 247, 1)');
            const night = { backgroundColor: 'transparent', color: '#fbfbfb' };
            expect(surface(night, '#0b2447')).toBe('rgba(11, 36, 71, 1)');
        });

        it('lays a background that is partly see-through over the sheet', () => {
            const tinted = { backgroundColor: 'rgba(0, 0, 0, 0.1)', color: '#404040' };
            expect(surface(tinted, '#cfe3f7')).toBe('rgba(186, 204, 222, 1)');
        });

        it('stays white or near-black where the sheet would make its text hard to read', () => {
            // The muted text is the faintest on a light sheet, and the text itself on a dark one.
            const classic = { backgroundColor: 'transparent', color: '#595959' };
            for (const sheet of ['#9db8d3', '#808080', '#0b2447', '#1e1e1e', '#000000']) {
                expect(surface(classic, sheet), sheet).toBe('rgba(255, 255, 255, 1)');
            }
            const night = { backgroundColor: 'transparent', color: '#fbfbfb' };
            expect(surface(night, '#cfe3f7')).toBe('rgba(30, 30, 30, 1)');
        });

        it('stays white or near-black over an image, which no one colour matches', () => {
            const classic = { backgroundColor: 'transparent', color: '#595959' };
            expect(surface(classic, '#cfe3f7 url(sheet.png)')).toBe('rgba(255, 255, 255, 1)');
        });

        it('changes nothing else, and nothing at all for a theme whose background covers', () => {
            const { '--cqs-surface': _, ...rest } = themeVars(senseClassic, on('#cfe3f7'));
            expect(themeVars(senseClassic)).toMatchObject(rest);
            const horizon = theme({ backgroundColor: '#FFFFFF', color: '#404040' });
            expect(themeVars(horizon, on('#cfe3f7'))).toEqual(themeVars(horizon));
        });
    });
});

describe('highlight colours', () => {
    it('defines the highlight, search and current colours for light and dark themes', () => {
        const light = themeVars(theme({ backgroundColor: '#ffffff' }));
        const dark = themeVars(theme({ backgroundColor: '#1e1e1e' }));
        for (const name of [
            '--cqs-highlight',
            '--cqs-highlight-line',
            '--cqs-find',
            '--cqs-current',
            '--cqs-ruler',
            '--cqs-selected',
            '--cqs-focus',
        ]) {
            expect(light[name], name).toBeTruthy();
            expect(dark[name], name).toBeTruthy();
        }
        expect(light['--cqs-current']).toBe('#262626');
        expect(dark['--cqs-current']).toBe('#f0f0f0');
    });
});

describe('the font family and the font size are separate properties', () => {
    it('names the family --cqs-font-family, and never --cqs-font', () => {
        // One name for both meant `font-family: 13px`, which is invalid at computed-value time, so
        // the themed family was silently dropped and the client's own was inherited (GOTCHAS 38).
        const vars = themeVars(theme({ fontFamily: 'Comic Sans MS' }));
        expect(vars['--cqs-font-family']).toBe('Comic Sans MS');
        expect(vars['--cqs-font']).toBeUndefined();
        expect(vars['--cqs-font-size']).toBeUndefined();
    });

    it('tints a pressed toolbar button away from the bar it sits in, on either theme', () => {
        const light = themeVars(theme({ backgroundColor: '#ffffff' }));
        const dark = themeVars(theme({ backgroundColor: '#1e1e1e' }));
        expect(light['--cqs-pressed']).toMatch(/rgba\(0, 0, 0/);
        expect(dark['--cqs-pressed']).toMatch(/rgba\(255, 255, 255/);
        expect(light['--cqs-groupbg']).toMatch(/rgba\(0, 0, 0/);
        expect(dark['--cqs-groupbg']).toMatch(/rgba\(255, 255, 255/);
    });
});
