import { describe, it, expect } from 'vitest';
import { exportFileBase, partFileName, safeFileName } from '../../src/export/file-name';
import { createZip, crc32, dosDateTime } from '../../src/export/zip';
import {
    IMAGE_SCALE,
    fitFactor,
    planParts,
    slideSize,
    tallLimit,
} from '../../src/export/png-parts';
import { htmlFile } from '../../src/export/run-export';

const NOW = Date.UTC(2026, 10, 18, 12);

describe('naming an export', () => {
    it('names it after the object, the conversation exported alone, and the day', () => {
        const name = exportFileBase(
            { title: 'Support chats', heading: 'Order 1042', conversationLabel: 'Order 1042' },
            NOW
        );
        expect(name).toMatch(/^Support chats - Order 1042 - 2026-11-1[789]$/);
    });

    it('falls back to the heading, and never repeats a name', () => {
        expect(exportFileBase({ title: '', heading: 'T1', conversationLabel: 'T1' }, NOW)).toMatch(
            /^T1 - 2026-11-1\d$/
        );
        expect(exportFileBase({}, NOW)).toMatch(/^Conversation - 2026-11-1\d$/);
    });

    it('takes out what a file system refuses', () => {
        expect(safeFileName('a/b\\c:d*e?f"g<h>i|j')).toBe('a b c d e f g h i j');
        expect(safeFileName('  ..hidden.. ')).toBe('hidden');
        expect(safeFileName('tab\there\nand\u0000nul')).toBe('tab here and nul');
        expect(safeFileName('x'.repeat(300))).toHaveLength(120);
        expect(safeFileName(null)).toBe('');
    });

    it('numbers images so they sort in order', () => {
        expect(partFileName('Chat', 0, 3)).toBe('Chat - 01.png');
        expect(partFileName('Chat', 99, 120)).toBe('Chat - 100.png');
        expect(partFileName('Chat', 4, 120)).toBe('Chat - 005.png');
    });
});

/**
 * Read a zip back: each file's name, the bytes stored, and whether its checksum holds.
 *
 * @param {Uint8Array} zip - The archive.
 * @returns {Array<object>} The files, from the central directory.
 */
function readZip(zip) {
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    const end = zip.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    const count = view.getUint16(end + 10, true);
    let at = view.getUint32(end + 16, true);
    const files = [];
    const decoder = new TextDecoder();
    for (let index = 0; index < count; index++) {
        expect(view.getUint32(at, true)).toBe(0x02014b50);
        const flags = view.getUint16(at + 8, true);
        const crc = view.getUint32(at + 16, true);
        const size = view.getUint32(at + 20, true);
        const nameLength = view.getUint16(at + 28, true);
        const local = view.getUint32(at + 42, true);
        const name = decoder.decode(zip.subarray(at + 46, at + 46 + nameLength));
        expect(view.getUint32(local, true)).toBe(0x04034b50);
        const localName = view.getUint16(local + 26, true);
        const start = local + 30 + localName + view.getUint16(local + 28, true);
        const data = zip.subarray(start, start + size);
        files.push({ name, flags, data, crcHolds: crc32(data) === crc });
        at += 46 + nameLength;
    }
    return files;
}

describe('createZip', () => {
    it('computes the CRC-32 zip uses', () => {
        expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
        expect(crc32(new Uint8Array(0))).toBe(0);
    });

    it('stores each file whole, under its UTF-8 name, with a checksum that holds', () => {
        const files = [
            { name: 'Möte - 01.png', data: new Uint8Array([137, 80, 78, 71, 1, 2, 3]) },
            { name: 'Möte - 02.png', data: new Uint8Array([9, 8, 7]) },
        ];
        const read = readZip(createZip(files, { wallClock: NOW }));
        expect(read.map((file) => file.name)).toEqual(['Möte - 01.png', 'Möte - 02.png']);
        expect(read.every((file) => file.crcHolds)).toBe(true);
        expect(read.every((file) => (file.flags & 0x0800) !== 0)).toBe(true);
        expect([...read[1].data]).toEqual([9, 8, 7]);
    });

    it('dates the files as MS-DOS does', () => {
        const { time, date } = dosDateTime(Date.UTC(2026, 10, 18, 15, 42, 10));
        expect(date).toBe(((2026 - 1980) << 9) | (11 << 5) | 18);
        expect(time).toBe((15 << 11) | (42 << 5) | 5);
    });
});

describe('cutting an export into images', () => {
    const rows = (...heights) =>
        heights.map((height) =>
            typeof height === 'string'
                ? { kind: 'day', height: Number(height) }
                : { kind: 'messages', height }
        );

    it('fills each image with whole rows', () => {
        expect(planParts(rows(40, 40, 40, 40, 40), { first: 100, rest: 100 })).toEqual([
            { start: 0, end: 2 },
            { start: 2, end: 4 },
            { start: 4, end: 5 },
        ]);
    });

    it('leaves less room on the first image, for the title block', () => {
        expect(planParts(rows(40, 40, 40, 40), { first: 50, rest: 100 })).toEqual([
            { start: 0, end: 1 },
            { start: 1, end: 3 },
            { start: 3, end: 4 },
        ]);
    });

    it('carries a day heading over to the image its messages are on', () => {
        expect(planParts(rows(40, 40, '20', 40), { first: 100, rest: 100 })).toEqual([
            { start: 0, end: 2 },
            { start: 2, end: 4 },
        ]);
    });

    it('takes one more row onto a slide that may shrink a little to hold it', () => {
        const heights = rows(40, 40, 40, 30);
        expect(planParts(heights, { first: 140, rest: 140 })).toEqual([
            { start: 0, end: 3 },
            { start: 3, end: 4 },
        ]);
        expect(planParts(heights, { first: 140, rest: 140, shrink: 0.92 })).toEqual([
            { start: 0, end: 4 },
        ]);
    });

    it('puts a row too tall for any image on one of its own', () => {
        expect(planParts(rows(40, 500, 40), { first: 100, rest: 100 })).toEqual([
            { start: 0, end: 1 },
            { start: 1, end: 2 },
            { start: 2, end: 3 },
        ]);
    });

    it('keeps a day heading with a message that does not fit on one image with it', () => {
        expect(planParts(rows(90, '20', 90), { first: 100, rest: 100 })).toEqual([
            { start: 0, end: 1 },
            { start: 1, end: 3 },
        ]);
        // Under the title there is less room, so the title is left on its own.
        expect(planParts(rows('20', 70), { first: 60, rest: 100 })).toEqual([
            { start: 0, end: 0 },
            { start: 0, end: 2 },
        ]);
    });

    it('makes one image of what fits, and of nothing', () => {
        expect(planParts(rows(10, 10), { first: 100, rest: 100 })).toEqual([{ start: 0, end: 2 }]);
        expect(planParts([], { first: 100, rest: 100 })).toEqual([{ start: 0, end: 0 }]);
    });

    it('makes a slide 16:9, at least 1920 × 1080 when drawn', () => {
        expect(slideSize(580)).toEqual({ width: 960, height: 540 });
        const wide = slideSize(4 * 344 - 24);
        expect(wide.width).toBeGreaterThan(960);
        expect(wide.height / wide.width).toBeCloseTo(9 / 16, 2);
        expect(960 * IMAGE_SCALE).toBe(1920);
    });

    it('keeps a tall image within what a canvas can hold', () => {
        expect(tallLimit(676) * IMAGE_SCALE).toBeLessThanOrEqual(32000);
        const wide = 4000;
        expect(wide * IMAGE_SCALE * tallLimit(wide) * IMAGE_SCALE).toBeLessThanOrEqual(240000000);
    });

    it('shrinks a slide only when its content does not fit', () => {
        expect(fitFactor(400, 500)).toBe(1);
        expect(fitFactor(1000, 500)).toBe(0.5);
        expect(fitFactor(100000, 500)).toBe(0.25);
    });
});

describe('cutting a message that is too long for one image', () => {
    /** A message with so much space above it, and 10 of bubble above its lines and below them. */
    const message = (count, { pad = 5, line = 20 } = {}) => ({
        pad,
        height: 10 + count * line + 10,
        gaps: Array.from({ length: count - 1 }, (_, index) => {
            const at = 10 + (index + 1) * line;
            return { from: at, to: at };
        }),
    });
    const day = { kind: 'day', height: 20 };
    const row = (...cells) => ({
        kind: 'messages',
        height: Math.max(...cells.map((cell) => (cell ? cell.pad + cell.height : 0))),
        cells,
    });
    const plan = (rows, room) =>
        planParts(rows, { shrink: 0.92, least: 0.5, ...room }, (index) => rows[index].cells);

    it('continues on the next image, between two of its lines', () => {
        const rows = [row(message(1)), row(message(24)), row(message(1))];
        expect(plan(rows, { first: 200, rest: 200 })).toEqual([
            { start: 0, end: 1 },
            { start: 1, end: 2, to: [190] },
            { start: 1, end: 2, from: [190], to: [370] },
            // What is left of it leaves room for the next message.
            { start: 1, end: 3, from: [370] },
        ]);
    });

    it('is kept whole when it can still be read on an image of its own', () => {
        const whole = [{ start: 0, end: 1 }];
        const room = { first: 200, rest: 200 };
        // 385 and 405 tall, where a slide at half its size holds 400.
        expect(plan([row(message(18))], room)).toEqual(whole);
        expect(plan([row(message(19))], room)).toHaveLength(3);
        // One tall image is never shrunk.
        expect(plan([row(message(8))], { ...room, shrink: 1, least: 1 })).toEqual(whole);
        expect(plan([row(message(9))], { ...room, shrink: 1, least: 1 })).toHaveLength(2);
    });

    it('starts under the title and its day, when its first lines fit there', () => {
        const rows = [day, row(message(24))];
        expect(plan(rows, { first: 100, rest: 200 })).toEqual([
            { start: 0, end: 2, to: [70] },
            { start: 1, end: 2, from: [70], to: [250] },
            { start: 1, end: 2, from: [250], to: [430] },
            { start: 1, end: 2, from: [430] },
        ]);
        expect(plan(rows, { first: 50, rest: 200 }).slice(0, 2)).toEqual([
            { start: 0, end: 0 },
            { start: 0, end: 2, to: [170] },
        ]);
    });

    it('leaves the title alone when it is whole on the next image', () => {
        expect(plan([day, row(message(17))], { first: 100, rest: 200 })).toEqual([
            { start: 0, end: 0 },
            { start: 0, end: 2 },
        ]);
    });

    it('is cut between its own lines when others are beside it', () => {
        const taller = message(10, { pad: 12, line: 30 });
        const rows = [row(message(24), null, taller), row(message(1), null, null)];
        expect(plan(rows, { first: 200, rest: 200 })).toEqual([
            { start: 0, end: 1, to: [190, null, 160] },
            { start: 0, end: 1, from: [190, null, 160], to: [370, null, null] },
            { start: 0, end: 2, from: [370, null, null] },
        ]);
    });

    it('is cut as low as the image reaches where there is nothing between two lines', () => {
        const paragraphs = { pad: 0, height: 500, gaps: [{ from: 150, to: 180 }] };
        const [first] = plan([row(paragraphs)], { first: 200, rest: 200 });
        expect(first.to).toEqual([180]);
        const [lower] = plan([row(paragraphs)], { first: 170, rest: 170 });
        expect(lower.to).toEqual([170]);
    });

    it('is cut on a whole pixel of the image', () => {
        const uneven = { pad: 0, height: 500, gaps: [{ from: 150.3, to: 150.8 }] };
        expect(plan([row(uneven)], { first: 200, rest: 200 })[0].to).toEqual([150.5]);
        const nowhere = { pad: 0, height: 500, gaps: [] };
        expect(plan([row(nowhere)], { first: 200.8, rest: 200.8 })[0].to).toEqual([200.5]);
    });

    it('is not cut in the same gap twice, which would leave a strip on an image of its own', () => {
        // A picture taller than an image, right under a line that ends between two pixels.
        const picture = { pad: 0, height: 500, gaps: [{ from: 150.7, to: 150.7 }] };
        expect(plan([row(picture)], { first: 200, rest: 200 }).map(({ to }) => to)).toEqual([
            [150.5],
            [350.5],
            undefined,
        ]);
    });

    it('is cut anywhere when it has no gap an image reaches, as in a tall picture', () => {
        const picture = { pad: 0, height: 500, gaps: [{ from: 450, to: 455 }] };
        expect(plan([row(picture)], { first: 200, rest: 200 })).toEqual([
            { start: 0, end: 1, to: [200] },
            { start: 0, end: 1, from: [200], to: [400] },
            { start: 0, end: 1, from: [400] },
        ]);
    });

    it('loses nothing, repeats nothing and overfills no image, whatever the conversation', () => {
        let state = 20261224;
        /** A made-up number from 0 up to a limit, the same in every run (a linear congruential generator). */
        const pick = (limit) => {
            state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
            return Math.floor((state / 2 ** 32) * limit);
        };
        for (let run = 0; run < 500; run++) {
            const lanes = 1 + pick(3);
            const rows = Array.from({ length: 1 + pick(9) }, () => {
                if (pick(4) === 0) return day;
                const long = pick(3) === 0 ? 90 : 6;
                const cells = Array.from({ length: lanes }, () =>
                    pick(4) === 0
                        ? null
                        : message(1 + pick(long), { pad: 3 + pick(10), line: 15 + pick(12) })
                );
                return row(...cells);
            });
            // The last row is never a day heading: there is always a message under one.
            rows.push(row(...Array.from({ length: lanes }, () => message(1 + pick(40)))));
            const rest = 150 + pick(400);
            const room = { first: rest - pick(200), rest };
            const slides = pick(2) === 0;
            const [shrink, least] = slides ? [0.92, 0.5] : [1, 1];
            const parts = plan(rows, { ...room, shrink, least });

            const shown = rows.map(({ cells }) => cells?.map(() => 0));
            let next = 0;
            parts.forEach((part, index) => {
                const { start, end, from, to } = part;
                const context = JSON.stringify({ run, index, part });
                // It starts where the last image ended: with the next row, or with the rest of the same one.
                expect(start, context).toBe(from ? next - 1 : next);
                expect(from, context).toEqual(parts[index - 1]?.to);
                next = end;
                let height = 0;
                for (let at = start; at < end; at++) {
                    const { kind, cells } = rows[at];
                    if (kind === 'day') {
                        height += 20;
                        expect(at, context).toBeLessThan(end - 1);
                        continue;
                    }
                    const tops = at === start && from ? from : cells.map((cell) => cell && 0);
                    const feet = at === end - 1 && to ? to : cells.map(() => null);
                    const drawn = cells.map((cell, lane) => {
                        if (!cell || tops[lane] === null) return 0;
                        const foot = feet[lane] ?? cell.height;
                        // Every cut is between two lines.
                        if (feet[lane] !== null)
                            expect(
                                cell.gaps.map((gap) => gap.to),
                                context
                            ).toContain(foot);
                        expect(tops[lane], context).toBe(shown[at][lane]);
                        shown[at][lane] = foot;
                        return cell.pad + foot - tops[lane];
                    });
                    height += Math.max(...drawn);
                }
                const full = index === 0 ? room.first : room.rest;
                const messages = rows.slice(start, end).filter(({ kind }) => kind !== 'day').length;
                if (from || to) expect(height, context).toBeLessThanOrEqual(full);
                else if (end > start)
                    expect(height, context).toBeLessThanOrEqual(
                        full / (messages > 1 ? shrink : least)
                    );
            });
            expect(next).toBe(rows.length);
            rows.forEach(({ cells }, at) =>
                expect(shown[at]).toEqual(cells?.map((cell) => cell?.height ?? 0))
            );
        }
    });
});

describe('htmlFile', () => {
    it('writes a whole document with the export sheet, escaping its title and language', () => {
        const file = htmlFile({
            lang: 'sv"><script>',
            title: '<b>Chat</b> & more',
            page: '<div class="cx-page"></div>',
        });
        expect(file.startsWith('<!DOCTYPE html>\n')).toBe(true);
        expect(file).toContain('<title>&lt;b&gt;Chat&lt;/b&gt; &amp; more</title>');
        expect(file).toContain('lang="sv&quot;&gt;&lt;script&gt;"');
        expect(file).toContain('<style>');
        expect(file).not.toMatch(/<script/i);
    });
});
