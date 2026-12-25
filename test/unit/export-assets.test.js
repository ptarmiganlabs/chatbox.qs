import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import {
    avatarUrls,
    cssString,
    facesFromFiles,
    fontFaceCss,
    fontFamilies,
    inlineAvatars,
    inlinePictures,
    pictureUrls,
} from '../../src/export/export-assets';

const SENSE_FONTS = [
    'https://sense.example/resources/qmfe/frontend-assets/1.70.1/fonts/SourceSansPro-Regular.woff',
    'https://sense.example/resources/qmfe/frontend-assets/1.70.1/fonts/SourceSansPro-SemiBold.woff',
    'https://sense.example/resources/qmfe/frontend-assets/1.70.1/fonts/SourceSansPro-SemiBoldItalic.woff',
    'https://sense.example/resources/qmfe/frontend-assets/1.70.1/fonts/SourceCodePro-Regular.ttf',
    'https://sense.example/resources/qmfe/frontend-assets/1.70.1/fonts/qlikview-sans-bold.woff',
    'https://sense.example/resources/qmfe/frontend-assets/1.70.1/fonts/lui-icons.woff',
    'https://sense.example/resources/assets/app.js',
];

describe('finding the theme font', () => {
    it('reads the families a font-family names', () => {
        expect(fontFamilies('\'QlikView Sans\', "Segoe UI", sans-serif')).toEqual([
            'qlikview sans',
            'segoe ui',
            'sans-serif',
        ]);
        expect(fontFamilies(undefined)).toEqual([]);
    });

    it('finds the font files Sense loaded from script, with weight and style from their names', () => {
        const faces = facesFromFiles(SENSE_FONTS, ['source sans pro', 'sans-serif']);
        expect(faces.map((face) => [face.weight, face.style, face.sources[0].format])).toEqual([
            ['400', 'normal', 'woff'],
            ['600', 'normal', 'woff'],
            ['600', 'italic', 'woff'],
        ]);
        expect(faces.every((face) => face.family === 'source sans pro')).toBe(true);
    });

    it('tells semibold from bold, and a family from one that only starts like it', () => {
        expect(facesFromFiles(SENSE_FONTS, ['qlikview sans'])[0].weight).toBe('700');
        expect(facesFromFiles(SENSE_FONTS, ['source code pro'])[0].sources[0].format).toBe(
            'truetype'
        );
        expect(facesFromFiles(SENSE_FONTS, ['lui'])).toHaveLength(1);
        expect(facesFromFiles(SENSE_FONTS, ['ui'])).toHaveLength(0);
    });

    it('writes the faces as rules, by address or inlined', async () => {
        const [face] = facesFromFiles(SENSE_FONTS, ['source sans pro']);
        expect(await fontFaceCss([face])).toBe(
            `@font-face { font-family: "source sans pro"; src: url("${SENSE_FONTS[0]}") format("woff"); font-style: normal; font-weight: 400; }`
        );
        const fetchImpl = vi.fn(async () => ({
            ok: true,
            blob: async () => new Blob(['font'], { type: 'font/woff' }),
        }));
        const inlined = await fontFaceCss([face], { inline: true, fetchImpl });
        expect(inlined).toContain('url("data:font/woff;base64,');
        const refused = await fontFaceCss([face], {
            inline: true,
            fetchImpl: async () => ({ ok: false }),
        });
        expect(refused).toBe('');
    });

    it('quotes a CSS string so nothing can close it', () => {
        expect(cssString('a"b\\c')).toBe('"a\\22 b\\5c c"');
    });
});

describe('avatars', () => {
    const cell = (url, showAuthor = true) => ({
        showAuthor,
        message: { author: { avatarUrl: url } },
    });

    it('lists each picture shown once, only where the sender is shown', () => {
        const model = {
            avatars: true,
            rows: [
                { kind: 'day' },
                { kind: 'messages', cells: [cell('https://a/1.png'), null] },
                {
                    kind: 'messages',
                    cells: [cell('https://a/1.png'), cell('https://a/2.png', false)],
                },
            ],
        };
        expect(avatarUrls(model)).toEqual(['https://a/1.png']);
        expect(avatarUrls({ ...model, avatars: false })).toEqual([]);
    });

    it('inlines what can be fetched, and maps the rest to null', async () => {
        const fetchImpl = vi.fn(async (url) =>
            url.includes('ok')
                ? { ok: true, blob: async () => new Blob(['x'], { type: 'image/png' }) }
                : { ok: false }
        );
        const map = await inlineAvatars(['https://a/ok.png', 'https://a/no.png'], { fetchImpl });
        expect(map.get('https://a/ok.png')).toMatch(/^data:image\/png;base64,/);
        expect(map.get('https://a/no.png')).toBeNull();
    });

    it('takes no answer that is not a picture', async () => {
        const fetchImpl = async () => ({
            ok: true,
            blob: async () => new Blob(['<html>'], { type: 'text/html' }),
        });
        const map = await inlineAvatars(['https://a/login'], { fetchImpl });
        expect(map.get('https://a/login')).toBeNull();
    });
});

describe('pictures in messages', () => {
    /** Write a picture as this page reads one: its size is all there is to it. */
    const picture = (size, { type = 'image/png', bytes = 10 } = {}) => ({
        ok: true,
        blob: async () => new Blob([size.padEnd(bytes)], { type }),
    });
    /** Read what a data URL of `picture` holds. */
    const read = (src) => {
        const [, type, data] = /^data:(.*?);base64,(.*)$/.exec(src);
        return `${type} ${atob(data).trim()}`;
    };

    let canvases;
    /** A page that loads such a picture, and draws one on a canvas: jsdom does neither. */
    const page = (written = (canvas) => `${canvas.width}x${canvas.height}`) => ({
        defaultView: {
            Image: class {
                set src(src) {
                    const [, width, height] = /(\d+)x(\d+)$/.exec(read(src)) ?? [];
                    Object.assign(this, { naturalWidth: +width, naturalHeight: +height });
                    queueMicrotask(() => (width ? this.onload() : this.onerror()));
                }
            },
        },
        createElement: () => {
            const canvas = {
                getContext: () => ({ drawImage: vi.fn() }),
                toBlob: (done, type) => done(new Blob([written(canvas)], { type })),
            };
            canvases.push(canvas);
            return canvas;
        },
    });

    beforeEach(() => {
        canvases = [];
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('lists each once, only from messages that show them', () => {
        const cell = (body, bodyFormat = 'markdown') => ({ message: { body, bodyFormat } });
        const rows = [
            { kind: 'day' },
            { kind: 'messages', cells: [cell('![a](/a.png) ![b](/b.png)'), null] },
            { kind: 'messages', cells: [cell('![b](/b.png)'), cell('![c](/c.png)', 'text')] },
            { kind: 'messages', cells: [cell(undefined)] },
        ];
        expect(pictureUrls({ rows })).toEqual(['/a.png', '/b.png']);
    });

    it('takes along what can be had, and maps the rest to null', async () => {
        const answers = {
            '/chart.png': picture('300x200'),
            '/screen.png': picture('400x1201'),
            '/sign-in.png': picture('<h1>Sign in</h1>', { type: 'text/html' }),
            '/gone.png': { ok: false },
        };
        const urls = [...Object.keys(answers), 'https://refused.example/a.png'];
        const fetchImpl = vi.fn(async (url) => {
            if (!answers[url]) throw new TypeError('Failed to fetch');
            return answers[url];
        });
        const map = await inlinePictures(urls, { fetchImpl, doc: page() });
        expect([...map.keys()]).toEqual(urls);
        const [chart, screen, ...missing] = map.values();
        expect([read(chart.src), chart.long]).toEqual(['image/png 300x200', false]);
        // More than three times as tall as wide: too narrow to read once it is made to fit a slide.
        expect([read(screen.src), screen.long]).toEqual(['image/png 400x1201', true]);
        expect(missing).toEqual([null, null, null]);
        expect(canvases).toEqual([]);
    });

    it('makes a large one as small as it is drawn, and leaves a photograph one', async () => {
        const large = { bytes: 600000 };
        const answers = {
            '/photo.jpg': picture('4000x3000', { ...large, type: 'image/jpeg' }),
            '/screen.webp': picture('2320x1160', { ...large, type: 'image/webp' }),
            // Wide or heavy, but not both: there is little to win.
            '/wide.png': picture('4000x3000', { bytes: 500000 }),
            '/heavy.png': picture('800x9000', large),
        };
        const fetchImpl = async (url) => answers[url];
        const map = await inlinePictures(Object.keys(answers), { fetchImpl, doc: page() });
        expect([...map.values()].map(({ src }) => read(src))).toEqual([
            'image/jpeg 1160x870',
            'image/png 1160x580',
            'image/png 4000x3000',
            'image/png 800x9000',
        ]);
    });

    it('keeps the large one when the small one is no smaller, or cannot be written', async () => {
        const urls = ['/drawing.png'];
        const fetchImpl = async () => picture('4000x3000', { bytes: 600000 });
        const kept = async (doc) =>
            read((await inlinePictures(urls, { fetchImpl, doc })).get(urls[0]).src);
        expect(await kept(page(() => 'x'.repeat(700000)))).toBe('image/png 4000x3000');
        const without = (canvas) => {
            const doc = page();
            const { createElement } = doc;
            doc.createElement = () => Object.assign(createElement(), canvas);
            return doc;
        };
        expect(await kept(without({ getContext: () => null }))).toBe('image/png 4000x3000');
        expect(await kept(without({ toBlob: (done) => done(null) }))).toBe('image/png 4000x3000');
    });

    // As Amazon S3 answers: what the browser kept from the sheet does not say that it may be copied (GOTCHAS 69).
    it('asks the site again when the browser refuses the answer it has kept', async () => {
        const fetchImpl = vi.fn(async (url, { cache }) => {
            if (cache !== 'reload') throw new TypeError('Failed to fetch');
            return picture('300x200');
        });
        const map = await inlinePictures(['https://a/1.png'], { fetchImpl, doc: page() });
        expect(read(map.get('https://a/1.png').src)).toBe('image/png 300x200');
        expect(fetchImpl.mock.calls.map(([, { cache }]) => cache)).toEqual(['default', 'reload']);
    });

    it('asks for an old http address over https where the browser does, on a page that is', async () => {
        const urls = ['http://a.example/http:/1.png', '/2.png'];
        const asked = async (protocol) => {
            vi.stubGlobal('location', { protocol });
            const fetchImpl = vi.fn(async () => picture('300x200'));
            const map = await inlinePictures(urls, { fetchImpl, doc: page() });
            // Known by the address in the message still.
            expect(urls.every((url) => map.get(url))).toBe(true);
            return fetchImpl.mock.calls.map(([url]) => url);
        };
        expect(await asked('https:')).toEqual(['https://a.example/http:/1.png', '/2.png']);
        expect(await asked('http:')).toEqual(urls);
    });

    it('asks for a few at a time, and gives up on a site that does not answer', async () => {
        vi.useFakeTimers();
        let open = 0;
        let most = 0;
        const fetchImpl = vi.fn(async (url, { signal }) => {
            signal.throwIfAborted();
            open += 1;
            most = Math.max(most, open);
            return new Promise((resolve, reject) => {
                signal.addEventListener('abort', () => {
                    open -= 1;
                    reject(new Error('aborted'));
                });
            });
        });
        const urls = Array.from({ length: 100 }, (_, index) => `/${index}.png`);
        const done = inlinePictures(urls, { fetchImpl, doc: page() });
        await vi.advanceTimersByTimeAsync(30000);
        const map = await done;
        expect(most).toBe(6);
        // Six every five seconds, for half a minute.
        const asked = new Set(fetchImpl.mock.calls.map(([url]) => url));
        expect(asked.size).toBe(36);
        expect([...map.values()]).toEqual(Array(100).fill(null));
    });

    it('takes along no more than a browser has the memory for', async () => {
        const urls = Array.from({ length: 100 }, (_, index) => `/${index}.png`);
        const fetchImpl = async () => picture('300x200', { bytes: 3000 });
        const map = await inlinePictures(urls, { fetchImpl, doc: page(), maxBytes: 100000 });
        // 4,022 characters each, and up to five more that were on their way when there was enough.
        const taken = [...map.values()].filter(Boolean).length;
        expect(taken).toBeGreaterThanOrEqual(25);
        expect(taken).toBeLessThanOrEqual(30);
    });

    it('gives a large one longer to arrive, once its site has answered', async () => {
        vi.useFakeTimers();
        const arrivesIn = async (ms) => {
            const fetchImpl = async (url, { signal }) => ({
                ok: true,
                blob: async () => {
                    await new Promise((resolve) => setTimeout(resolve, ms));
                    signal.throwIfAborted();
                    return picture('300x200').blob();
                },
            });
            const done = inlinePictures(['/large.png'], { fetchImpl, doc: page() });
            // A little longer: jsdom takes a timer of its own to read what arrived.
            await vi.advanceTimersByTimeAsync(ms + 100);
            return (await done).get('/large.png') !== null;
        };
        expect(await arrivesIn(20000)).toBe(true);
        expect(await arrivesIn(31000)).toBe(false);
    });
});
