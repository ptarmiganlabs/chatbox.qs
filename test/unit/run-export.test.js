import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { runExport } from '../../src/export/run-export';
import { layOutTables } from '../helpers/table-layout';

const ada = { key: 'Ada', label: 'Ada', color: '#4477aa' };

const message = (id, body, extra = {}) => ({
    id,
    key: `k${id}`,
    body,
    bodyFormat: 'text',
    authorKey: 'Ada',
    author: ada,
    recipients: null,
    threadId: 'T1',
    threadElem: 1,
    ts: Date.UTC(2026, 8, 8, 9, Number(id)),
    tsText: `09:0${id}`,
    side: 'left',
    ...extra,
});

const VIEW = {
    conversation: {
        messages: [
            message('1', 'Hello <script>alert("x")</script> & welcome'),
            message('2', 'A [link](javascript:alert(1)) and **bold**', { bodyFormat: 'markdown' }),
        ],
        meta: { truncated: false },
        diagnostics: [],
    },
    board: null,
    settings: {},
    layout: { title: 'Support <chats>' },
    // As a theme with a see-through background gives them, Sense Classic for one (GOTCHAS 64).
    exportTheme: {
        '--cqs-bg': 'transparent',
        '--cqs-surface': 'rgba(255, 255, 255, 1)',
        '--cqs-font-family': "'QlikView Sans', sans-serif",
    },
};

/** Two messages with a table that is too wide for a message of 150 pixels, unless it is fitted to it. */
const TABLES = {
    ...VIEW,
    conversation: {
        ...VIEW.conversation,
        messages: ['1', '2'].map((id) =>
            message(
                id,
                '| Region | Rows | Before |\n|---|---|---|\n| North | 1,204,551 | 1,250,000 |',
                {
                    bodyFormat: 'markdown',
                }
            )
        ),
    },
};

/** A message with a picture that can be had and one that cannot, and one with the first again. */
const PICTURES = {
    ...VIEW,
    conversation: {
        ...VIEW.conversation,
        messages: [
            message('1', '![Sales](/sales.png) ![Costs](/costs.png)', { bodyFormat: 'markdown' }),
            message('2', '![Sales](/sales.png)', { bodyFormat: 'markdown' }),
        ],
    },
};

/** Has only the first of them, for whoever asks. */
const hasSales = async (url) => ({
    ok: url === '/sales.png',
    blob: async () => new Blob(['sales'], { type: 'image/png' }),
});

const SALES = `data:image/png;base64,${btoa('sales')}`;

/** Tell of each table in a page whether it was fitted to its message. */
const fitted = (page) =>
    [...page.querySelectorAll('.cx-body table')].map((table) => table.hasAttribute('data-tight'));

/**
 * Let the frame an export is drawn in answer what jsdom cannot.
 *
 * @param {function(Window): void} prepare - Gets the frame's window as soon as there is one.
 * @returns {void}
 */
function onFrame(prepare) {
    const open = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, 'appendChild').mockImplementation((node) => {
        open(node);
        if (node.contentWindow) prepare(node.contentWindow);
        return node;
    });
}

/** Catch what is saved: the file's name and its content. */
function catchSaves() {
    const saved = [];
    const blobs = new Map();
    let counter = 0;
    URL.createObjectURL = vi.fn((blob) => {
        const url = `blob:test/${++counter}`;
        blobs.set(url, blob);
        return url;
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() {
        saved.push({ name: this.download, blob: blobs.get(this.href) });
    });
    return saved;
}

const RealImage = document.defaultView.Image;

describe('runExport as HTML', () => {
    let saved;
    beforeEach(() => {
        saved = catchSaves();
        // Nothing is fetched: the messages have no pictures and the page has no fonts.
        globalThis.fetch = vi.fn(async () => ({ ok: false }));
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('saves one file that holds every message, its text escaped and no script', async () => {
        const notice = await runExport({
            view: VIEW,
            choice: { format: 'html', lane: null, title: true },
            now: Date.UTC(2026, 10, 18, 12),
        });
        expect(notice).toEqual({ level: 'info', text: 'Saved 2 messages as HTML' });
        expect(saved).toHaveLength(1);
        expect(saved[0].name).toMatch(/^Support chats - 2026-11-1\d\.html$/);
        const html = await saved[0].blob.text();
        expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
        expect(html).toContain('Hello &lt;script&gt;alert("x")&lt;/script&gt; &amp; welcome');
        expect(html).not.toMatch(/<script/i);
        expect(html).not.toContain('javascript:');
        expect(html).toContain('<strong>bold</strong>');
        expect(html).toContain('<title>T1</title>');
        // The frame it was drawn in is gone.
        expect(document.querySelectorAll('iframe')).toHaveLength(0);
    });

    it("starts at the reader's place only when the choice says so", async () => {
        const place = { messages: VIEW.conversation.messages, starts: [1] };
        const run = (range) =>
            runExport({ view: VIEW, choice: { format: 'html', lane: null, range }, place });
        expect((await run('place')).text).toBe('Saved 1 message as HTML');
        const part = await saved[0].blob.text();
        expect(part).not.toContain('Hello');
        expect(part).toContain('Starts partway: 1 older message was left out.');
        expect((await run('all')).text).toBe('Saved 2 messages as HTML');
        expect(await saved[1].blob.text()).not.toContain('Starts partway');
    });

    it('fits the tables in messages, laid out as the file will be', async () => {
        let frame;
        onFrame((win) => {
            frame = win.document;
            layOutTables(150, win);
        });
        await runExport({ view: TABLES, choice: { format: 'html', lane: null } });
        const file = await saved[0].blob.text();
        expect(fitted(new DOMParser().parseFromString(file, 'text/html'))).toEqual([true, true]);
        expect(frame.compatMode).toBe('CSS1Compat');
        // The screen's own scale is undone while the tables are measured, and is no business of the file's.
        expect(file).not.toContain('zoom: 1');
    });

    describe('with pictures in its messages', () => {
        beforeEach(() => {
            globalThis.fetch = vi.fn(hasSales);
            document.defaultView.Image = class {
                /** Loads whatever it is given. */
                set src(url) {
                    queueMicrotask(() => this.onload());
                }
            };
        });
        afterEach(() => {
            document.defaultView.Image = RealImage;
        });
        /** Export some messages, and read the file. */
        const read = async (...bodies) => {
            const messages = bodies.map((body, index) =>
                message(String(index + 1), body, { bodyFormat: 'markdown' })
            );
            const view = { ...VIEW, conversation: { ...VIEW.conversation, messages } };
            const { text } = await runExport({ view, choice: { format: 'html', lane: null } });
            const file = await saved.at(-1).blob.text();
            return { text, page: new DOMParser().parseFromString(file, 'text/html') };
        };

        it('holds them, wherever it is opened, and says how many it does not', async () => {
            const notice = await runExport({ view: PICTURES, choice: { format: 'html' } });
            expect(notice.text).toBe('Saved 2 messages as HTML. 1 picture could not be included.');
            const elsewhere = '![Rent](//a.example/rent.png "Last year")';
            const { text, page } = await read('![Sales](/sales.png)', elsewhere);
            expect(text).toBe('Saved 2 messages as HTML. 1 picture is linked, not included.');
            const drawn = [...page.querySelectorAll('.cx-body img')];
            expect(drawn.map((each) => each.getAttribute('src'))).toEqual([
                SALES,
                'http://a.example/rent.png',
            ]);
            const others = [1, 2].map((id) => `![x](//a.example/${id}.png) ![x](/${id}.png)`);
            expect((await read('![Sales](/sales.png)', ...others)).text).toBe(
                'Saved 3 messages as HTML. 2 pictures are linked, not included.' +
                    ' 2 pictures could not be included.'
            );
            expect((await read('![Sales](/sales.png)')).text).toBe('Saved 1 message as HTML');
        });

        it('waits for one in a table, which makes its column wider, and for no other', async () => {
            let wait;
            onFrame((win) => {
                const page = layOutTables(1000, win);
                Object.defineProperty(win.HTMLImageElement.prototype, 'complete', { value: false });
                // As if the table was too wide for its message with the picture in it.
                wait = vi.fn(async () => (page.room = 150));
                win.HTMLImageElement.prototype.decode = wait;
            });
            const table = TABLES.conversation.messages[0].body;
            const inTable = await read(table.replace('North', '![Sales](/sales.png) North'));
            expect(wait).toHaveBeenCalledTimes(1);
            expect(fitted(inTable.page)).toEqual([true]);
            await read(`![Sales](/sales.png)\n\n${table}`);
            expect(wait).not.toHaveBeenCalled();
        });
    });

    it('saves no empty file, which is what Chrome writes when it is too long', async () => {
        vi.spyOn(XMLSerializer.prototype, 'serializeToString').mockReturnValue('');
        const notice = await runExport({ view: VIEW, choice: { format: 'html' } });
        expect(notice).toEqual({
            level: 'error',
            text: 'The export did not work: the conversation is too long for one file',
        });
        expect(saved).toHaveLength(0);
    });

    it('answers null with nothing to export, and saves nothing', async () => {
        const empty = { ...VIEW, conversation: { ...VIEW.conversation, messages: [] } };
        expect(await runExport({ view: empty, choice: { format: 'html' } })).toBeNull();
        expect(saved).toHaveLength(0);
    });

    it('says so when the export fails, and never throws', async () => {
        URL.createObjectURL = vi.fn(() => {
            throw new Error('no object URLs here');
        });
        const notice = await runExport({ view: VIEW, choice: { format: 'html' } });
        expect(notice).toEqual({
            level: 'error',
            text: 'The export did not work: no object URLs here',
        });
        expect(document.querySelectorAll('iframe')).toHaveLength(0);
    });
});

describe('runExport as PDF', () => {
    beforeEach(() => {
        globalThis.fetch = vi.fn(async () => ({ ok: false }));
    });
    afterEach(() => {
        vi.restoreAllMocks();
        document.querySelectorAll('iframe').forEach((frame) => frame.remove());
    });

    it('prints on paper of a colour, whatever the theme’s background is', async () => {
        // jsdom cannot print: stand in for the frame's window, which is all this needs of it.
        const print = vi.fn();
        onFrame((win) => Object.assign(win, { print, focus: vi.fn() }));
        const notice = await runExport({ view: VIEW, choice: { format: 'pdf', lane: null } });
        expect(notice).toEqual({ level: 'info', text: 'Opened the print dialog for 2 messages' });
        expect(print).toHaveBeenCalledTimes(1);
        const paper = document.querySelector('iframe').contentDocument;
        expect(paper.documentElement.style.getPropertyValue('--cx-page-bg')).toBe(
            'rgba(255, 255, 255, 1)'
        );
        // Laid out as it always was, not as an image is: its text would come out smaller (GOTCHAS 65).
        expect(paper.compatMode).toBe('BackCompat');
        expect(paper.documentElement.style.zoom || '').toBe('');
    });

    it('fits the tables in messages before it prints', async () => {
        let printed;
        onFrame((win) => {
            layOutTables(150, win);
            Object.assign(win, { focus: vi.fn(), print: () => (printed = fitted(win.document)) });
        });
        await runExport({ view: TABLES, choice: { format: 'pdf', lane: null } });
        expect(printed).toEqual([true, true]);
    });
});

describe('runExport as PNG', () => {
    /** What the frame's layout answers, as jsdom has none: a height for each kind of element. */
    const HEIGHTS = {
        'cx-page': '412.25px',
        'cx-title': '50.3906px',
        'cx-day-label': '16.5px',
        'cx-msg': '87.3906px',
        'cx-footer': '18px',
    };
    let drawImage;

    /**
     * Export a conversation as images, and catch each as it is drawn.
     *
     * @param {object} [options] - What, how, and on what screen.
     * @param {object} [options.view] - The conversation.
     * @param {string} [options.shape] - 'tall' or 'slides'.
     * @param {object} [options.heights] - Heights that differ from HEIGHTS, or functions that answer one for
     *     an element.
     * @param {number} [options.lines] - How many lines each message has, 21 tall, the first 13 below its head.
     * @param {string} [options.vendor] - The browser's `navigator.vendor`.
     * @param {number} [options.ratio] - Its `devicePixelRatio`.
     * @param {number} [options.room] - How wide a table in a message can be.
     * @param {function(Window): void} [options.prepare] - What else to do to the frame's window.
     * @returns {Promise<{notice: object, drawn: Array<{frame: object, svg: Document}>}>} The notice, and for
     *     each image how the frame it was measured in is laid out, and what is drawn.
     */
    async function draw({
        view = VIEW,
        shape = 'tall',
        heights = {},
        lines = 0,
        vendor = 'Google Inc.',
        ratio = 1,
        room = 1000,
        prepare = () => {},
    } = {}) {
        const answers = { ...HEIGHTS, ...heights };
        const drawn = [];
        onFrame((win) => {
            prepare(win);
            layOutTables(room, win);
            win.devicePixelRatio = ratio;
            Object.defineProperty(win.navigator, 'vendor', { value: vendor });
            win.getComputedStyle = (element) => {
                const answer = answers[element.classList[0]] ?? '';
                return { height: typeof answer === 'function' ? answer(element) : answer };
            };
            // A box is in the pixels of the frame, which is zoomed to undo the screen's own scale.
            const box = (top, height) => ({
                top: (100 + top) / ratio,
                bottom: (100 + top + height) / ratio,
                height: height / ratio,
                width: 300,
            });
            win.Element.prototype.getBoundingClientRect = () =>
                box(0, parseFloat(answers['cx-msg']));
            win.Range.prototype.getClientRects = () =>
                Array.from({ length: lines }, (_, line) => box(13 + line * 21, 21));
        });
        document.defaultView.Image = class {
            /** Takes a picture, or the SVG, as an image does when it is given its address. */
            set src(url) {
                queueMicrotask(() => this.onload());
                if (url.startsWith('data:image/png')) return;
                const { compatMode, documentElement } =
                    document.querySelector('iframe').contentDocument;
                const markup = decodeURIComponent(url.slice(url.indexOf(',') + 1));
                drawn.push({
                    frame: { compatMode, zoom: documentElement.style.zoom || '' },
                    svg: new DOMParser().parseFromString(markup, 'image/svg+xml'),
                });
            }
        };
        const choice = { format: 'png', shape, lane: null, title: true };
        return { notice: await runExport({ view, choice }), drawn };
    }

    /** Stand in for the canvas and for what saves a file: jsdom has neither. */
    function mockCanvas() {
        catchSaves();
        globalThis.fetch = vi.fn(hasSales);
        const canvas = document.defaultView.HTMLCanvasElement.prototype;
        drawImage = vi.fn();
        vi.spyOn(canvas, 'getContext').mockReturnValue({ drawImage });
        vi.spyOn(canvas, 'toBlob').mockImplementation((done) => done(new Blob(['png'])));
    }

    beforeEach(mockCanvas);
    afterEach(() => {
        vi.restoreAllMocks();
        document.defaultView.Image = RealImage;
    });

    it('measures in a frame laid out as an image is, whatever the screen', async () => {
        const { notice, drawn } = await draw({ ratio: 1.25 });
        expect(notice).toEqual({ level: 'info', text: 'Saved 2 messages as an image' });
        expect(drawn.map(({ frame }) => frame)).toEqual([
            { compatMode: 'CSS1Compat', zoom: '0.8' },
        ]);
    });

    it('does not zoom the frame in Safari, where the screen changes no layout', async () => {
        const { drawn } = await draw({ vendor: 'Apple Computer, Inc.', ratio: 2 });
        expect(drawn.map(({ frame }) => frame)).toEqual([{ compatMode: 'CSS1Compat', zoom: '' }]);
    });

    it('lets nothing be taller than it was measured, so no message is pushed off the end', async () => {
        const [{ svg }] = (await draw()).drawn;
        /** Reads the most height the image gives to each element of a class. */
        const most = (name) =>
            [...svg.querySelectorAll(`.${name}`)].map((element) => element.style.maxHeight);
        // Half a 64th of a pixel more than was read, which the browser rounds back to what it measured.
        expect(most('cx-title')).toEqual(['50.3984125px']);
        expect(most('cx-day-label')).toEqual(['16.5078125px']);
        expect(most('cx-msg')).toEqual(['87.3984125px', '87.3984125px']);
        expect(most('cx-footer')).toEqual(['18.0078125px']);
        // The page covers the whole image, whose height is a whole number of pixels.
        expect(svg.querySelector('foreignObject').getAttribute('height')).toBe('413');
        expect(svg.querySelector('.cx-page').style.minHeight).toBe('413px');
    });

    it('is enlarged by the canvas, since Safari leaves an SVG’s own scale out for every bubble', async () => {
        const [{ svg }] = (await draw()).drawn;
        const { width, height, viewBox } = svg.documentElement.attributes;
        expect([width.value, height.value, viewBox.value]).toEqual(['676', '413', '0 0 676 413']);
        expect(drawImage.mock.calls.map(([, ...box]) => box)).toEqual([[0, 0, 1352, 826]]);
    });

    it('waits for every picture in it, since Safari would leave a large one out', async () => {
        const face = 'data:image/png;base64,iVBORw0KGgo=';
        const messages = [
            message('1', 'Hello', { author: { ...ada, avatarUrl: face } }),
            message('2', `![Sales](/sales.png)`, { bodyFormat: 'markdown' }),
        ];
        const view = { ...VIEW, conversation: { ...VIEW.conversation, messages } };
        const [{ svg }] = (await draw({ view })).drawn;
        const pictures = [...svg.querySelectorAll('img')];
        expect(pictures.map((each) => each.getAttribute('decoding'))).toEqual(['sync', 'sync']);
    });

    describe('with pictures in its messages', () => {
        it('carries them inside it, and says how many it is without', async () => {
            const { notice, drawn } = await draw({ view: PICTURES });
            expect(notice).toEqual({
                level: 'info',
                text: 'Saved 2 messages as an image. 1 picture could not be included.',
            });
            const [{ svg }] = drawn;
            const pictures = [...svg.querySelectorAll('.cx-body img')];
            expect(pictures.map((each) => each.getAttribute('src'))).toEqual([SALES, SALES]);
            expect(svg.querySelector('[data-no-picture]').textContent).toBe('Picture: Costs');
            expect(globalThis.fetch.mock.calls.map(([url]) => url)).toEqual([
                '/sales.png',
                '/costs.png',
            ]);
            vi.restoreAllMocks();
            mockCanvas();
            const heights = { 'cx-row': '9000px' };
            expect((await draw({ view: PICTURES, heights })).notice.text).toBe(
                'Saved 2 messages as 2 images in a zip. 1 picture could not be included.'
            );
        });

        // A picture has no size until it has loaded, and it loads anew in every image it is drawn in.
        it('measures each image when its pictures are there', async () => {
            const loaded = new WeakMap();
            const here = (picture) => loaded.get(picture) === picture.src;
            const prepare = ({ HTMLImageElement }) => {
                Object.defineProperty(HTMLImageElement.prototype, 'complete', {
                    get() {
                        return here(this);
                    },
                });
                HTMLImageElement.prototype.decode = async function decode() {
                    await new Promise((resolve) => setTimeout(resolve));
                    loaded.set(this, this.src);
                };
            };
            const tall = (low, high) => (element) =>
                [...element.querySelectorAll('.cx-body img')].every(here) ? high : low;
            const messages = [
                PICTURES.conversation.messages[1],
                message('2', '![Costs](/sales.png?2)', { bodyFormat: 'markdown' }),
            ];
            globalThis.fetch = vi.fn(async (url) => ({
                ok: true,
                blob: async () => new Blob([url], { type: 'image/png' }),
            }));
            const view = { ...VIEW, conversation: { ...VIEW.conversation, messages } };
            const heights = { 'cx-row': tall('40px', '9000px'), 'cx-msg': tall('40px', '8990px') };
            const { drawn } = await draw({ view, heights, prepare });
            const measured = drawn.map(({ svg }) =>
                parseInt(svg.querySelector('.cx-msg').style.maxHeight, 10)
            );
            expect(measured).toEqual([8990, 8990]);
        });
    });

    // An element's box is given in the pixels of the zoomed frame, which are not the image's.
    it('cuts a conversation into images by its own pixels, not by those of the screen', async () => {
        const { notice, drawn } = await draw({ heights: { 'cx-row': '9000px' } });
        expect(notice.text).toBe('Saved 2 messages as 2 images in a zip');
        expect(drawn.map(({ svg }) => svg.querySelectorAll('.cx-msg').length)).toEqual([1, 1]);
    });

    describe('with tables in its messages', () => {
        /** Rows as tall as a table makes them: far lower once it fits its message. */
        const row = (low, high) => (element) =>
            element.querySelector('[data-tight]') ? low : high;

        it('fits them before it measures how much an image can hold', async () => {
            const heights = { 'cx-row': row('400px', '9000px') };
            const { notice, drawn } = await draw({ view: TABLES, heights, room: 150 });
            expect(notice.text).toBe('Saved 2 messages as an image');
            expect(drawn.map(({ svg }) => fitted(svg))).toEqual([[true, true]]);
        });

        it('fits them on every image, a slide that shrinks included', async () => {
            const tall = { 'cx-row': '9000px' };
            const images = (await draw({ view: TABLES, heights: tall, room: 150 })).drawn;
            expect(images.map(({ svg }) => fitted(svg))).toEqual([[true], [true]]);
            vi.restoreAllMocks();
            mockCanvas();
            const heights = { 'cx-sheet': '908px' };
            const [{ svg }] = (await draw({ view: TABLES, shape: 'slides', heights, room: 150 }))
                .drawn;
            expect(svg.querySelector('.cx-sheet').getAttribute('style')).toMatch(/zoom: 0\.5;/);
            expect(fitted(svg)).toEqual([true, true]);
        });
    });

    describe('with a message too long for one image', () => {
        const messages = [message('1', 'A long story')];
        const view = { ...VIEW, conversation: { ...VIEW.conversation, messages } };
        /** Tells what is seen of the message on each image: from where, and how much. */
        const windows = (drawn) =>
            drawn.map(({ svg }) => {
                const part = svg.querySelector('.cx-part');
                return part && [part.firstElementChild.style.marginTop, part.style.height];
            });

        it('continues on the next slide between two lines, at full size, whatever the screen', async () => {
            const heights = {
                'cx-day': '38.5px',
                'cx-row': '2000px',
                'cx-msg': '2000px',
                'cx-sheet': '908px',
            };
            for (const ratio of [1, 1.25, 2]) {
                const slides = { view, shape: 'slides', heights, lines: 93, ratio };
                const { notice, drawn } = await draw(slides);
                expect(notice.text).toBe('Saved 1 message as 5 images in a zip');
                // The first slide has 343 pixels for it under the title and the day, the others 454.
                expect(windows(drawn)).toEqual([
                    ['0px', '328px'],
                    ['-328px', '441px'],
                    ['-769px', '441px'],
                    ['-1210px', '441px'],
                    ['-1651px', ''],
                ]);
                expect(drawn.map(({ svg }) => svg.querySelectorAll('.cx-day').length)).toEqual([
                    1, 0, 0, 0, 0,
                ]);
                drawn.forEach(({ svg }) =>
                    expect(svg.querySelector('.cx-sheet').getAttribute('style')).not.toMatch(/zoom/)
                );
                vi.restoreAllMocks();
                mockCanvas();
            }
        });

        it('is kept whole on a slide that holds it at half its size or more', async () => {
            const heights = { 'cx-row': '760px', 'cx-msg': '760px', 'cx-sheet': '832px' };
            const { notice, drawn } = await draw({ view, shape: 'slides', heights, lines: 34 });
            expect(notice.text).toBe('Saved 1 message as an image');
            expect(windows(drawn)).toEqual([null]);
            expect(drawn[0].svg.querySelector('.cx-sheet').getAttribute('style')).toMatch(
                /zoom: 0\.545;/
            );
        });

        it('continues on the next tall image only where a canvas ends', async () => {
            const tall = (height, lines) =>
                draw({
                    view,
                    heights: { 'cx-row': `${height}px`, 'cx-msg': `${height}px` },
                    lines,
                });
            expect(windows((await tall(15000, 713)).drawn)).toEqual([null]);
            vi.restoreAllMocks();
            mockCanvas();
            // 16,000 pixels, less the padding, the footer, the title and the day.
            const { notice, drawn } = await tall(20000, 951);
            expect(notice.text).toBe('Saved 1 message as 2 images in a zip');
            const [[, first], [from, rest]] = windows(drawn);
            expect(from).toBe(`-${first}`);
            expect(rest).toBe('');
            expect((parseFloat(first) - 13) % 21).toBe(0);
            expect(parseFloat(first)).toBeGreaterThan(15800);
        });
    });

    it('shrinks a slide by its own pixels too', async () => {
        const { drawn } = await draw({ shape: 'slides', heights: { 'cx-sheet': '908px' } });
        // The slide has 454 of its 540 pixels for the conversation: the rest is padding and the footer.
        expect(drawn[0].svg.querySelector('.cx-sheet').getAttribute('style')).toMatch(
            /zoom: 0\.5;/
        );
    });
});
