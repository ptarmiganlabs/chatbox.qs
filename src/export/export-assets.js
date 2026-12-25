/**
 * The fonts and pictures an export draws with.
 *
 * A PNG is drawn as an SVG image, and an image loads nothing from the network: a font or a picture it
 * shows has to be inside it, as a data URL. So the theme's font is found among the page's own
 * `@font-face` rules and fetched once, and each avatar is fetched and inlined; one that cannot be fetched — another
 * site that does not allow it, say — is drawn as the person's initials instead. The pictures in messages are fetched
 * too, and a box with its description stands for one that cannot be had. A PDF is printed from a frame that has none
 * of the page's fonts either, and gets the same rules with their addresses. Its pictures the browser loads itself.
 *
 * The HTML file holds its pictures as well: an address on the Qlik Sense server is worth nothing where it is opened.
 * It names the theme's font but carries none: a font file is not ours to hand out, and the reader's own system font
 * stands in.
 */

import { pictureAddresses } from '../highlight/markdown-projection';
import { SINGLE_WIDTH } from './export-styles';
import { IMAGE_SCALE } from './png-parts';

/** The most font files an export takes along. */
const MAX_FACES = 24;

/** The most font bytes an export takes along, all files together. */
const MAX_FONT_BYTES = 4000000;

/** The largest picture an export inlines. */
const MAX_AVATAR_BYTES = 1000000;

/** The most avatars an export fetches; the rest are initials. */
const MAX_AVATARS = 60;

/** How long a single fetch may take. */
const FETCH_MS = 5000;

/** How long the pictures in messages may take, all together. Each has to start within {@link FETCH_MS}. */
const PICTURES_MS = 30000;

/** How many of them are fetched at once. */
const PICTURES_AT_ONCE = 6;

/** The largest one that is fetched. */
const MAX_PICTURE_BYTES = 30000000;

/** The largest one that is taken along as it is, when it is wider than it can be drawn. */
const MAX_WHOLE_BYTES = 500000;

/** The most bytes of pictures in messages that an export takes along, all together. */
const MAX_PICTURES_BYTES = 200000000;

/** The most pixels an image has for the width of a picture in a message. */
const PICTURE_WIDTH = SINGLE_WIDTH * IMAGE_SCALE;

/** The most pixels a large picture is wide in an HTML file, whose reader can zoom in to read a screenshot. */
const DETAILED_WIDTH = 2560;

/** The most bytes of pictures in an HTML file for them to be that wide. More are made as small as for an image. */
const MAX_DETAILED_BYTES = 50000000;

/** The most bytes of avatars and pictures in an HTML file. Chrome writes no page over 536,870,888 (GOTCHAS 70). */
const MAX_FILE_BYTES = 400000000;

/** How many times as tall as it is wide a picture can be and still be read when it is made to fit a slide. */
const LONG = 3;

/** The tallest canvas that every browser draws on. */
const MAX_CANVAS = 16384;

/** What a `@font-face` descriptor may hold, for the ones copied as they are. */
const SAFE_DESCRIPTOR = /^[\w\s.,%+\-/]*$/;

/**
 * Read the families a CSS `font-family` names.
 *
 * @param {*} fontFamily - The value, e.g. "'QlikView Sans', 'Segoe UI', sans-serif".
 * @returns {Array<string>} The names, lower case and unquoted.
 */
export function fontFamilies(fontFamily) {
    if (typeof fontFamily !== 'string') return [];
    return fontFamily
        .split(',')
        .map((name) =>
            name
                .trim()
                .replace(/^(['"])(.*)\1$/, '$2')
                .trim()
                .toLowerCase()
        )
        .filter(Boolean);
}

/**
 * Write a CSS string.
 *
 * @param {string} text - The text.
 * @returns {string} The text quoted, with quotes, backslashes and line breaks escaped.
 */
export function cssString(text) {
    return `"${String(text).replace(/["\\\n\r]/g, (ch) => `\\${ch.charCodeAt(0).toString(16)} `)}"`;
}

/**
 * Report whether a rule is a `@font-face` rule, from whichever frame it came.
 *
 * @param {object} rule - A CSS rule.
 * @returns {boolean} True for a `@font-face` rule.
 */
function isFontFace(rule) {
    return rule?.type === 5 || rule?.constructor?.name === 'CSSFontFaceRule';
}

/**
 * Find the `@font-face` rules of some families among a document's stylesheets.
 *
 * @param {Document} doc - The document.
 * @param {Array<string>} families - The families, as {@link fontFamilies} reads them.
 * @returns {Array<object>} Each face: `family`, `style`, `weight`, `stretch`, `unicodeRange` and `sources`
 *     (absolute `url` and `format`), at most {@link MAX_FACES}.
 */
export function collectFontFaces(doc, families) {
    const wanted = new Set(families);
    const faces = [];
    /**
     * Walk a list of rules, into the rules grouped inside them and the sheets they import.
     *
     * @param {CSSRuleList} rules - The rules.
     * @param {string} base - The address their URLs are relative to.
     * @returns {void}
     */
    const walk = (rules, base) => {
        for (const rule of rules ?? []) {
            if (faces.length >= MAX_FACES) return;
            if (isFontFace(rule)) {
                const face = readFace(rule.style, base);
                if (face && wanted.has(face.family.toLowerCase())) faces.push(face);
            } else if (rule?.styleSheet) {
                walk(readRules(rule.styleSheet), rule.styleSheet.href || base);
            } else if (rule?.cssRules) {
                walk(rule.cssRules, base);
            }
        }
    };
    for (const sheet of doc?.styleSheets ?? []) {
        walk(readRules(sheet), sheet.href || doc.baseURI);
    }
    return faces;
}

/**
 * Read a stylesheet's rules, which another origin's sheet does not give.
 *
 * @param {CSSStyleSheet} sheet - The sheet.
 * @returns {?CSSRuleList} The rules, or null.
 */
function readRules(sheet) {
    try {
        return sheet.cssRules;
    } catch {
        return null;
    }
}

/**
 * Read one `@font-face` rule.
 *
 * @param {CSSStyleDeclaration} style - The rule's descriptors.
 * @param {string} base - The address its URLs are relative to.
 * @returns {?object} The face; null without a family or a source.
 */
function readFace(style, base) {
    const family = style
        ?.getPropertyValue('font-family')
        ?.trim()
        .replace(/^(['"])(.*)\1$/, '$2');
    if (!family) return null;
    const src = style.getPropertyValue('src') ?? '';
    const sources = [];
    for (const match of src.matchAll(
        /url\(\s*(['"]?)([^'")]+)\1\s*\)(?:\s*format\(\s*(['"]?)([\w-]+)\3\s*\))?/g
    )) {
        try {
            const url = new URL(match[2], base);
            if (url.protocol === 'https:' || url.protocol === 'http:' || url.protocol === 'data:') {
                sources.push({ url: url.href, format: match[4] ?? null });
            }
        } catch {
            // An address that does not resolve is not a source.
        }
    }
    if (sources.length === 0) return null;
    /**
     * Read a descriptor, when it holds nothing but what such a descriptor holds.
     *
     * @param {string} name - The descriptor.
     * @returns {?string} Its value, or null.
     */
    const descriptor = (name) => {
        const value = style.getPropertyValue(name)?.trim();
        return value && SAFE_DESCRIPTOR.test(value) ? value : null;
    };
    return {
        family,
        style: descriptor('font-style'),
        weight: descriptor('font-weight'),
        stretch: descriptor('font-stretch'),
        unicodeRange: descriptor('unicode-range'),
        sources,
    };
}

/** Weights a font file's name can say, most specific first: "semibold" before "bold". */
const WEIGHT_WORDS = [
    [/(extra|ultra)light/, '200'],
    [/(semi|demi)bold/, '600'],
    [/(extra|ultra)bold/, '800'],
    [/hairline|thin/, '100'],
    [/light/, '300'],
    [/medium/, '500'],
    [/black|heavy/, '900'],
    [/bold/, '700'],
];

/** The font file types a browser loads, and the format each is declared as. */
const FONT_FORMATS = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' };

/**
 * Find a family's font files among the files the page has loaded.
 *
 * Qlik Sense registers its theme fonts from script rather than from `@font-face` rules, so a stylesheet
 * names none of them; the files themselves are still among what the page has loaded, named after the
 * family and the weight, e.g. `SourceSansPro-SemiBold.woff`. A file is taken for a family when its name,
 * without spaces and punctuation, starts with the family's; its weight and style are read from the rest.
 *
 * @param {Array<string>} urls - The addresses the page has loaded.
 * @param {Array<string>} families - The families, as {@link fontFamilies} reads them.
 * @returns {Array<object>} A face for each file found, as {@link collectFontFaces} answers them.
 */
export function facesFromFiles(urls, families) {
    const wanted = families
        .map((family) => ({ family, compact: family.replace(/[^a-z0-9]/g, '') }))
        .filter((entry) => entry.compact.length >= 3);
    const faces = [];
    const seen = new Set();
    for (const url of urls) {
        const match = /\/([^/?#]+)\.(woff2|woff|ttf|otf)(?:[?#]|$)/i.exec(url);
        if (!match || seen.has(url)) continue;
        const name = match[1].toLowerCase().replace(/[^a-z0-9]/g, '');
        const entry = wanted.find((each) => name.startsWith(each.compact));
        if (!entry) continue;
        seen.add(url);
        const rest = name.slice(entry.compact.length);
        const weight = WEIGHT_WORDS.find(([pattern]) => pattern.test(rest))?.[1] ?? '400';
        faces.push({
            family: entry.family,
            style: /italic|oblique/.test(rest) ? 'italic' : 'normal',
            weight,
            stretch: null,
            unicodeRange: null,
            sources: [{ url, format: FONT_FORMATS[match[2].toLowerCase()] }],
        });
    }
    return faces;
}

/**
 * List what the page has loaded, from the browser's own record of it.
 *
 * @param {Document} doc - The page.
 * @returns {Array<string>} The addresses; none where the browser keeps no record.
 */
function loadedFiles(doc) {
    try {
        return (doc?.defaultView?.performance?.getEntriesByType?.('resource') ?? []).map(
            (entry) => entry.name
        );
    } catch {
        return [];
    }
}

/**
 * Find the faces of the theme's font, wherever the page declared them.
 *
 * @param {Document} doc - The page.
 * @param {Array<string>} families - The families, as {@link fontFamilies} reads them.
 * @returns {Array<object>} The faces: from `@font-face` rules where a family has them, and otherwise
 *     from the font files the page has loaded; at most {@link MAX_FACES}.
 */
export function themeFontFaces(doc, families) {
    const declared = collectFontFaces(doc, families);
    const covered = new Set(declared.map((face) => face.family.toLowerCase()));
    const rest = families.filter((family) => !covered.has(family));
    const found = rest.length ? facesFromFiles(loadedFiles(doc), rest) : [];
    return [...declared, ...found].slice(0, MAX_FACES);
}

/**
 * Pick the source a face is best taken from: woff2 when there is one.
 *
 * @param {object} face - The face.
 * @returns {object} The source.
 */
function bestSource(face) {
    return face.sources.find((source) => source.format === 'woff2') ?? face.sources[0];
}

/**
 * Write `@font-face` rules for some faces.
 *
 * @param {Array<object>} faces - From {@link collectFontFaces}.
 * @param {object} [options] - Options.
 * @param {boolean} [options.inline] - Whether to put each font in the rule as a data URL, for an image.
 * @param {Function} [options.fetchImpl] - Fetches a URL.
 * @returns {Promise<string>} The rules; a face that could not be fetched is left out.
 */
export async function fontFaceCss(faces, { inline = false, fetchImpl = globalThis.fetch } = {}) {
    const rules = [];
    let bytes = 0;
    for (const face of faces) {
        const source = bestSource(face);
        let url = source.url;
        if (inline && !url.startsWith('data:')) {
            const blob = await fetchBlob(url, { fetchImpl, maxBytes: MAX_FONT_BYTES - bytes });
            if (!blob) continue;
            bytes += blob.size;
            url = await blobToDataUrl(blob);
            if (!url) continue;
        }
        const lines = [
            `font-family: ${cssString(face.family)}`,
            `src: url(${cssString(url)})${source.format ? ` format(${cssString(source.format)})` : ''}`,
        ];
        if (face.style) lines.push(`font-style: ${face.style}`);
        if (face.weight) lines.push(`font-weight: ${face.weight}`);
        if (face.stretch) lines.push(`font-stretch: ${face.stretch}`);
        if (face.unicodeRange) lines.push(`unicode-range: ${face.unicodeRange}`);
        rules.push(`@font-face { ${lines.join('; ')}; }`);
    }
    return rules.join('\n');
}

/**
 * Give the address the browser loads a picture from.
 *
 * On a page that came over https, as those of Qlik Sense do, the browser asks for a picture with an `http:` address
 * over https instead. What a script asks for, it refuses.
 *
 * @param {string} url - The picture's address.
 * @returns {string} Where to fetch it.
 */
function addressLoaded(url) {
    return globalThis.location?.protocol === 'https:' ? url.replace(/^http:/i, 'https:') : url;
}

/**
 * Fetch a URL as a blob, within a time and a size.
 *
 * @param {string} url - The address.
 * @param {object} options - Options.
 * @param {Function} options.fetchImpl - Fetches a URL.
 * @param {number} options.maxBytes - The largest answer taken.
 * @param {?RegExp} [options.type] - The content type the answer must have.
 * @param {number} [options.until] - When all of it has to be there, in epoch milliseconds, for an answer that
 *     may take longer than {@link FETCH_MS} once it has started.
 * @returns {Promise<?Blob>} The answer; null when it failed, took too long, was too big or of another type.
 */
async function fetchBlob(url, { fetchImpl, maxBytes, type = null, until = null }) {
    if (typeof fetchImpl !== 'function' || maxBytes <= 0) return null;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let timer = setTimeout(() => controller?.abort(), FETCH_MS);
    /**
     * Ask for it.
     *
     * @param {string} cache - Whether an answer the browser has kept will do.
     * @returns {Promise<Response>} The answer.
     */
    const ask = (cache) =>
        fetchImpl(addressLoaded(url), {
            mode: 'cors',
            credentials: 'same-origin',
            referrerPolicy: 'no-referrer',
            signal: controller?.signal,
            cache,
        });
    try {
        // A picture that was on the sheet was asked for without saying that it would be copied. Some sites, Amazon
        // S3 for one, allow that only to who says so, and the browser refuses the answer it kept (GOTCHAS 69).
        const response = await ask('default').catch(() => ask('reload'));
        if (until !== null) {
            clearTimeout(timer);
            timer = setTimeout(() => controller?.abort(), until - Date.now());
        }
        if (!response?.ok) return null;
        const blob = await response.blob();
        if (blob.size > maxBytes) return null;
        if (type && !type.test(blob.type)) return null;
        return blob;
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Read a blob as a data URL.
 *
 * @param {Blob} blob - The blob.
 * @returns {Promise<?string>} The data URL, or null when it could not be read.
 */
export function blobToDataUrl(blob) {
    return new Promise((resolve) => {
        try {
            const reader = new FileReader();
            /**
             * Answer what was read.
             *
             * @returns {void}
             */
            reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
            /**
             * Answer that nothing could be read.
             *
             * @returns {void}
             */
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(blob);
        } catch {
            resolve(null);
        }
    });
}

/**
 * Count the avatars an export shows.
 *
 * @param {object} model - The export model.
 * @returns {Map<string, number>} How many times each is shown, by its URL.
 */
export function countAvatars(model) {
    const times = new Map();
    if (!model?.avatars) return times;
    for (const row of model.rows) {
        for (const cell of row.cells ?? []) {
            const url = cell?.showAuthor ? cell.message.author?.avatarUrl : null;
            if (url) times.set(url, (times.get(url) ?? 0) + 1);
        }
    }
    return times;
}

/**
 * Fetch avatars and inline them.
 *
 * @param {Array<string>} urls - The pictures.
 * @param {object} [options] - Options.
 * @param {Function} [options.fetchImpl] - Fetches a URL.
 * @returns {Promise<Map<string, ?string>>} Each URL's data URL, or null where it could not be had.
 */
export async function inlineAvatars(urls, { fetchImpl = globalThis.fetch } = {}) {
    const out = new Map();
    const fetched = urls.slice(0, MAX_AVATARS);
    const results = await Promise.all(
        fetched.map(async (url) => {
            if (url.startsWith('data:')) return url;
            const blob = await fetchBlob(url, {
                fetchImpl,
                maxBytes: MAX_AVATAR_BYTES,
                type: /^image\//,
            });
            return blob ? blobToDataUrl(blob) : null;
        })
    );
    fetched.forEach((url, index) => out.set(url, results[index]));
    for (const url of urls.slice(MAX_AVATARS)) out.set(url, null);
    return out;
}

/**
 * Count the pictures in an export's messages.
 *
 * @param {object} model - The export model.
 * @returns {Map<string, number>} How many times each is shown, by its address as its message gives it.
 */
export function countPictures(model) {
    const times = new Map();
    for (const row of model.rows) {
        for (const cell of row.cells ?? []) {
            if (cell?.message.bodyFormat !== 'markdown') continue;
            for (const url of pictureAddresses(cell.message.body ?? '')) {
                times.set(url, (times.get(url) ?? 0) + 1);
            }
        }
    }
    return times;
}

/**
 * Load a picture, to see that the browser can draw it.
 *
 * @param {string} src - The picture, as a data URL.
 * @param {Document} doc - The page.
 * @returns {Promise<?HTMLImageElement>} The picture; null when it is none, such as a page to sign in on.
 */
function loadPicture(src, doc) {
    return new Promise((resolve) => {
        const picture = new doc.defaultView.Image();
        /**
         * Answer the picture.
         *
         * @returns {void}
         */
        picture.onload = () => resolve(picture);
        /**
         * Answer that it is none.
         *
         * @returns {void}
         */
        picture.onerror = () => resolve(null);
        picture.src = src;
    });
}

/**
 * Make a picture smaller.
 *
 * @param {HTMLImageElement} picture - The picture, loaded.
 * @param {string} type - Its type. A photograph stays one: written as a PNG it would be larger than it was.
 * @param {number} width - How many pixels wide to make it.
 * @param {Document} doc - The page.
 * @returns {Promise<?string>} It as a data URL, or null when the browser did not write it.
 */
async function shrink(picture, type, width, doc) {
    const canvas = doc.createElement('canvas');
    canvas.width = width;
    canvas.height = Math.round((width * picture.naturalHeight) / picture.naturalWidth);
    if (canvas.height > MAX_CANVAS) return null;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.imageSmoothingQuality = 'high';
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => {
        canvas.toBlob(resolve, type === 'image/jpeg' ? type : 'image/png', 0.9);
    });
    return blob && blobToDataUrl(blob);
}

/**
 * Fetch the pictures in messages and inline them.
 *
 * A photograph from a phone has five times the pixels an image has room for, and a few of them on one image are
 * more than a browser draws in a reasonable time. So a large one is made smaller first.
 *
 * @param {Array<string>} urls - The pictures.
 * @param {object} [options] - Options.
 * @param {Function} [options.fetchImpl] - Fetches a URL.
 * @param {Document} [options.doc] - The page.
 * @param {number} [options.maxBytes] - The most bytes of them it takes along.
 * @param {number} [options.maxWidth] - The most pixels a large one stays wide.
 * @returns {Promise<Map<string, ?{src: string, long: boolean}>>} Each picture as a data URL, and whether it is too
 *     tall to be made to fit a slide; null where it could not be had.
 */
export async function inlinePictures(
    urls,
    {
        fetchImpl = globalThis.fetch,
        doc = globalThis.document,
        maxBytes = MAX_PICTURES_BYTES,
        maxWidth = PICTURE_WIDTH,
    } = {}
) {
    const out = new Map(urls.map((url) => [url, null]));
    const until = Date.now() + PICTURES_MS;
    let room = maxBytes;
    /**
     * Fetch one picture.
     *
     * @param {string} url - Its address.
     * @returns {Promise<?{src: string, long: boolean}>} The picture, or null.
     */
    const inline = async (url) => {
        const blob = await fetchBlob(url, { fetchImpl, maxBytes: MAX_PICTURE_BYTES, until });
        const whole = blob && (await blobToDataUrl(blob));
        const picture = whole && (await loadPicture(whole, doc));
        if (!picture) return null;
        const { naturalWidth: width, naturalHeight: height } = picture;
        const large = blob.size > MAX_WHOLE_BYTES && width > maxWidth;
        const small = large ? await shrink(picture, blob.type, maxWidth, doc) : null;
        return {
            src: small && small.length < whole.length ? small : whole,
            long: height > LONG * width,
        };
    };
    const waiting = [...urls];
    /**
     * Fetch one picture after the other, until there are none left or it has taken too long.
     *
     * @returns {Promise<void>} Resolves when there is nothing left to do.
     */
    const work = async () => {
        while (waiting.length && Date.now() < until && room > 0) {
            const url = waiting.shift();
            const picture = await inline(url).catch(() => null);
            room -= picture?.src.length ?? 0;
            out.set(url, picture);
        }
    };
    await Promise.all(Array.from({ length: PICTURES_AT_ONCE }, work));
    return out;
}

/**
 * Give the address of a picture that an HTML file can link to, wherever it is opened.
 *
 * @param {string} url - The picture's address, as its message gives it.
 * @param {Document} doc - The page.
 * @returns {?string} The whole address; null for one on the page's own server, which lets in only who is signed in.
 */
function addressElsewhere(url, doc) {
    try {
        const { protocol, host, href } = new URL(url, doc.baseURI);
        return /^https?:$/.test(protocol) && host !== new URL(doc.baseURI).host ? href : null;
    } catch {
        return null;
    }
}

/**
 * Get the avatars, and the pictures in messages, ready for an HTML file.
 *
 * The file holds them, so that they are there wherever it is opened. A picture that it cannot hold is linked to, when
 * it is on another site: the reader's own browser may well show it.
 *
 * @param {object} model - The export model.
 * @param {object} [options] - Options.
 * @param {Function} [options.fetchImpl] - Fetches a URL.
 * @param {Document} [options.doc] - The page.
 * @param {number} [options.maxBytes] - The most bytes of them the file holds.
 * @param {number} [options.maxDetailed] - The most bytes of pictures in messages for large ones to stay
 *     {@link DETAILED_WIDTH} wide.
 * @returns {Promise<{pictures: Map<string, ?{src: string, linked: boolean}>, avatars: Map<string, ?string>}>} Where
 *     each is loaded from, in the file or out of it; null for one that the file has to do without.
 */
export async function filePictures(
    model,
    {
        fetchImpl,
        doc = globalThis.document,
        maxBytes = MAX_FILE_BYTES,
        maxDetailed = MAX_DETAILED_BYTES,
    } = {}
) {
    const shown = countPictures(model);
    const urls = [...shown.keys()];
    const detailed = { maxBytes: maxDetailed, maxWidth: DETAILED_WIDTH };
    let held = await inlinePictures(urls, { fetchImpl, doc, ...detailed });
    /**
     * Tell how much of the file a picture takes up. It is in there once for every time it is shown.
     *
     * @param {?string} src - The picture, as a data URL.
     * @param {number} times - How many times it is shown.
     * @returns {number} Bytes; 0 for one that could not be had.
     */
    const bytesOf = (src, times) => (src?.length ?? 0) * times;
    const all = urls.reduce((sum, url) => sum + bytesOf(held.get(url)?.src, shown.get(url)), 0);
    if (all >= maxDetailed) {
        const smaller = await inlinePictures(urls, { fetchImpl, doc });
        held = new Map(urls.map((url) => [url, smaller.get(url) ?? held.get(url)]));
    }
    let room = maxBytes;
    /**
     * Give a picture its room in the file.
     *
     * @param {?string} src - The picture, as a data URL.
     * @param {number} times - How many times it is shown.
     * @returns {?string} The picture; null when it could not be had, or there is no room for it.
     */
    const hold = (src, times) => {
        const bytes = bytesOf(src, times);
        if (bytes === 0 || bytes > room) return null;
        room -= bytes;
        return src;
    };
    const pictures = new Map();
    for (const [url, times] of shown) {
        const src = hold(held.get(url)?.src, times);
        const address = src ? null : addressElsewhere(url, doc);
        pictures.set(url, src || address ? { src: src ?? address, linked: !src } : null);
    }
    // After what the messages say, since initials can stand in for a face.
    const faces = countAvatars(model);
    const avatars = await inlineAvatars([...faces.keys()], { fetchImpl });
    for (const [url, src] of avatars) avatars.set(url, hold(src, faces.get(url)));
    return { pictures, avatars };
}
