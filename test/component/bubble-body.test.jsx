import { useLayoutEffect } from 'react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { createPortal } from 'react-dom';
import BubbleBody, { InTabOrder } from '../../src/ui/BubbleBody';
import { EXPORT_CSS } from '../../src/export/export-styles';
import { pictureAddresses } from '../../src/highlight/markdown-projection';
import { keepScrollbarClear } from '../../src/ui/code-blocks';
import { applyCss, objectCss } from '../helpers/stylesheet';
import { layOutTables } from '../helpers/table-layout';

vi.mock('../../src/ui/code-blocks', { spy: true });

describe('BubbleBody plain text', () => {
    it('renders text as text', () => {
        render(<BubbleBody body="Morning — did the reload finish?" format="text" />);
        expect(screen.getByText('Morning — did the reload finish?')).toBeInTheDocument();
    });

    it('does NOT interpret markdown when the format is text', () => {
        // Qlik field values routinely contain * and _ as ordinary characters —
        // shell commands, file paths, snake_case identifiers.
        const raw = 'run *_test_* and check file_name_here';
        const { container } = render(<BubbleBody body={raw} format="text" />);
        expect(screen.getByText(raw)).toBeInTheDocument();
        expect(container.querySelector('em')).toBeNull();
        expect(container.querySelector('strong')).toBeNull();
    });

    it('does not interpret HTML either', () => {
        const evil = '<img src=x onerror="alert(1)">';
        const { container } = render(<BubbleBody body={evil} format="text" />);
        expect(screen.getByText(evil)).toBeInTheDocument();
        expect(container.querySelector('img')).toBeNull();
    });
});

describe('BubbleBody markdown', () => {
    it('renders emphasis, lists and code', () => {
        const { container } = render(
            <BubbleBody body={'**bold** and `code`\n\n- one\n- two'} format="markdown" />
        );
        expect(container.querySelector('strong')).toBeTruthy();
        expect(container.querySelector('code')).toBeTruthy();
        expect(container.querySelectorAll('li')).toHaveLength(2);
    });

    it('renders GFM tables and strikethrough', () => {
        const { container } = render(
            <BubbleBody body={'| a | b |\n|---|---|\n| 1 | 2 |\n\n~~gone~~'} format="markdown" />
        );
        expect(container.querySelector('table')).toBeTruthy();
        expect(container.querySelector('del')).toBeTruthy();
    });

    describe('footnotes', () => {
        const NOTED = 'It doubled.[^1]\n\n[^1]: Measured on 12 December.';

        it('hides the heading nobody typed, and keeps it for screen readers', () => {
            // The markdown library writes it, in a class that only Qlik Sense's own stylesheet defines.
            applyCss(objectCss());
            render(<BubbleBody body={NOTED} format="markdown" />);
            expect(screen.getByRole('heading', { name: 'Footnotes' })).toHaveStyle({
                position: 'absolute',
                width: '1px',
                height: '1px',
                overflow: 'hidden',
            });
            expect(screen.getByText(/Measured on 12 December\./)).toBeInTheDocument();
        });

        it('leaves a heading the message wrote itself, whatever it says', () => {
            applyCss(objectCss());
            render(<BubbleBody body={`## Footnotes\n\n${NOTED}`} format="markdown" />);
            const [typed, generated] = screen.getAllByRole('heading', { name: 'Footnotes' });
            expect(typed).not.toHaveStyle({ position: 'absolute' });
            expect(generated).toHaveStyle({ position: 'absolute' });
        });
    });

    describe('a table', () => {
        const NARROW = `| Region | Rows |\n|---|---:|\n| North | 48 |`;
        const WIDE = `| Region | Rows | Before |\n|---|---:|---:|\n| North | 1,204,551 | 1,250,000 |`;
        /** A message in a list, as wide as the test's layout says. */
        const Message = ({ body }) => (
            <div data-row="0">
                <BubbleBody body={body} format="markdown" />
            </div>
        );
        const isFitted = (container) => container.querySelector('table').hasAttribute('data-tight');

        afterEach(() => {
            vi.restoreAllMocks();
            vi.unstubAllGlobals();
        });

        it('fits its message as soon as it is drawn, and again when the message changes', () => {
            layOutTables(150);
            const { container, rerender } = render(<Message body={WIDE} />);
            expect(isFitted(container)).toBe(true);
            rerender(<Message body={NARROW} />);
            expect(isFitted(container)).toBe(false);
            rerender(<Message body={WIDE} />);
            expect(isFitted(container)).toBe(true);
        });

        it('is fitted again when the list becomes wider, until the message goes', () => {
            const observers = new Set();
            vi.stubGlobal(
                'ResizeObserver',
                class {
                    constructor(tell) {
                        this.tell = tell;
                        observers.add(this);
                    }
                    observe() {}
                    disconnect() {
                        observers.delete(this);
                    }
                }
            );
            vi.stubGlobal('requestAnimationFrame', (run) => run());
            const page = layOutTables(150);
            const { container, unmount } = render(<Message body={WIDE} />);
            page.room = 400;
            observers.forEach((observer) => observer.tell());
            expect(isFitted(container)).toBe(false);
            unmount();
            expect(observers.size).toBe(0);
        });

        it('is fitted to a picture that loads at once, as one does that the browser has kept', () => {
            vi.stubGlobal('requestAnimationFrame', (run) => run());
            layOutTables(400);
            /** Lets the picture load in the step that draws it, which is over before the next effects. */
            function LoadAtOnce() {
                useLayoutEffect(() => {
                    const picture = document.querySelector('td img');
                    Object.defineProperty(picture, 'naturalWidth', { value: 16 });
                    picture.dispatchEvent(new Event('load'));
                }, []);
                return null;
            }
            const { container } = render(
                <>
                    <Message body={NARROW.replace('North', '![Up](/up.png) North')} />
                    <LoadAtOnce />
                </>
            );
            expect(container.querySelector('td img').style.minWidth).toBe('16px');
        });

        it('is left to an export, which draws in a frame of its own and fits all of them at once', () => {
            const frame = document.body.appendChild(document.createElement('iframe'));
            layOutTables(150, frame.contentWindow);
            render(createPortal(<Message body={WIDE} />, frame.contentDocument.body));
            expect(isFitted(frame.contentDocument)).toBe(false);
            frame.remove();
        });

        it('keeps its words whole, though the message’s own text may be split anywhere', () => {
            applyCss(objectCss());
            const { container } = render(<Message body={WIDE} />);
            const [cell] = container.querySelectorAll('td');
            expect(cell).toHaveStyle({
                overflowWrap: 'break-word',
                padding: '2px 6px',
                // A least width is the room for the text, without the space beside it.
                boxSizing: 'content-box',
            });
            container.querySelector('table').setAttribute('data-tight', '');
            // A fifth of the text's size at the sides, which is 16 pixels on this page.
            expect(cell).toHaveStyle({ padding: '1px 3.2px' });
            container.querySelector('table').setAttribute('data-tight', 'most');
            expect(cell).toHaveStyle({ padding: '1px 1.6px' });
        });

        it('has headings as large as its other text, also where the page has a size for headings', () => {
            // As the page has that Qlik Sense makes its own images and PDFs of an object from.
            applyCss('table th { font-size: 12px }');
            applyCss(objectCss());
            const { container } = render(<Message body={WIDE} />);
            container.querySelector('table').style.fontSize = '9px';
            for (const cell of container.querySelectorAll('th, td')) {
                expect(cell).toHaveStyle({ fontSize: '9px' });
            }
        });
    });

    describe('a code block', () => {
        const CODE = '```sql\nSELECT * FROM orders\n```';
        const LONGER = '```sql\nSELECT id, total FROM orders\n```';

        afterEach(() => vi.mocked(keepScrollbarClear).mockReset());

        it('has its scrollbar kept clear of the time below, and looked at again with other code', () => {
            const stop = vi.fn();
            vi.mocked(keepScrollbarClear).mockReturnValue(stop);
            const { container, rerender, unmount } = render(
                <BubbleBody body={CODE} format="markdown" />
            );
            const block = container.querySelector('pre');
            expect(block).toHaveTextContent('SELECT * FROM orders');
            const looked = () => vi.mocked(keepScrollbarClear).mock.calls.map(([node]) => node);
            expect(looked()).toEqual([block]);
            // It can be as large as before with a longer line in it, so its size would not tell.
            rerender(<BubbleBody body={LONGER} format="markdown" />);
            expect(stop).toHaveBeenCalledTimes(1);
            expect(looked()).toEqual([block, block]);
            unmount();
            expect(stop).toHaveBeenCalledTimes(2);
        });

        it.each([
            ['the message with the tab stop', true, '0'],
            ['any other message', false, '-1'],
            ['a place where nobody says, and the browser decides', undefined, null],
        ])('can have the focus while it scrolls, in %s', (_, value, tabIndex) => {
            const { container } = render(
                <InTabOrder value={value}>
                    <BubbleBody body={CODE} format="markdown" />
                </InTabOrder>
            );
            const block = container.querySelector('pre');
            const tell = vi.mocked(keepScrollbarClear).mock.lastCall[1];
            act(() => tell(true));
            expect(block.getAttribute('tabindex')).toBe(tabIndex);
            act(() => tell(false));
            expect(block).not.toHaveAttribute('tabindex');
        });

        it('is left alone in an export, which has no scrollbars', () => {
            const frame = document.body.appendChild(document.createElement('iframe'));
            render(
                createPortal(
                    <BubbleBody body={CODE} format="markdown" />,
                    frame.contentDocument.body
                )
            );
            expect(frame.contentDocument.querySelector('pre')).toBeTruthy();
            expect(keepScrollbarClear).not.toHaveBeenCalled();
            frame.remove();
        });

        it.each([
            ['the object', objectCss()],
            ['an export', EXPORT_CSS],
        ])('has one background, and all its lines start at the same place, in %s', (_, css) => {
            applyCss(css);
            const { container } = render(
                <div className="cx-body">
                    <BubbleBody body={`Run \`this\`:\n\n${CODE}`} format="markdown" />
                </div>
            );
            const [inText, inBlock] = container.querySelectorAll('code');
            const transparent = 'rgba(0, 0, 0, 0)';
            expect(getComputedStyle(inText).backgroundColor).not.toBe(transparent);
            expect(getComputedStyle(inBlock.parentElement).backgroundColor).not.toBe(transparent);
            expect(inBlock).toHaveStyle({ backgroundColor: transparent, padding: '0px' });
        });
    });

    describe('pictures', () => {
        it('are as wide as their message at the most', () => {
            applyCss(objectCss());
            const body = '![Leaf](/leaf.jpg)';
            const { container } = render(<BubbleBody body={body} format="markdown" />);
            expect(container.querySelector('img')).toHaveStyle({ maxWidth: '100%' });
        });

        it('are left to the browser, by the address they have in the message', () => {
            const body = '![Sales](/content/Default/sales.png "Last year")';
            const { container } = render(<BubbleBody body={body} format="markdown" />);
            const { attributes } = container.querySelector('img');
            expect([...attributes].map(({ name, value }) => `${name}: ${value}`).sort()).toEqual([
                'alt: Sales',
                'src: /content/Default/sales.png',
                'title: Last year',
            ]);
        });

        it.each([
            ['in a line: ![a](/a.png) and ![](b.png?x=1&amp;y=2 "title")', 2],
            ['![a][one], ![one][] and ![one]\n\n[one]: https://a.example/1.png', 3],
            ['![a](</with a space/é.png>) ![b](HTTP://a.example/b.png)', 2],
            ['| a |\n|---|\n| ![a](/a.png) |\n\n- one\n  - ![b](/b.png)\n\n> # ![c](/c.png)', 3],
            ['[![a](/a.png)](https://a.example) and a note[^1]\n\n[^1]: ![b](/b.png)', 2],
            ['**![a](/a.png)** ![a](/a.png)', 2],
            ['`![a](/a.png)`, \\![b](/b.png) and ! [c](/c.png)\n\n```\n![d](/d.png)\n```', 0],
            // What react-markdown leaves without an address has none for an export either.
            ['![a](data:image/png;base64,AAAA) ![b](javascript:alert(1)) ![c]()', 0],
            ['<img src="/a.png">', 0],
        ])('are found by an export where they are drawn: %j', (body, count) => {
            const { container } = render(<BubbleBody body={body} format="markdown" />);
            const drawn = [...container.querySelectorAll('img')].map((img) =>
                img.getAttribute('src')
            );
            expect(pictureAddresses(body)).toEqual(drawn.filter(Boolean));
            expect(pictureAddresses(body)).toHaveLength(count);
        });
    });

    describe('raw HTML is never parsed', () => {
        it('renders an HTML tag in markdown as literal text', () => {
            // No rehype-raw, so there is no HTML path at all — which is what
            // makes markdown safe here without shipping a sanitizer.
            const { container } = render(
                <BubbleBody body={'<img src=x onerror="alert(1)">'} format="markdown" />
            );
            expect(container.querySelector('img')).toBeNull();
            expect(container.textContent).toContain('<img');
        });

        it('does not execute a script tag', () => {
            const { container } = render(
                <BubbleBody body={'<script>alert(1)</script>'} format="markdown" />
            );
            expect(container.querySelector('script')).toBeNull();
        });
    });

    describe('links', () => {
        it('opens http(s) links safely in a new tab', () => {
            const { container } = render(
                <BubbleBody body="[docs](https://example.com/x)" format="markdown" />
            );
            const a = container.querySelector('a');
            expect(a).toHaveAttribute('href', 'https://example.com/x');
            expect(a).toHaveAttribute('rel', expect.stringContaining('noopener'));
            expect(a).toHaveAttribute('target', '_blank');
        });

        it.each([
            ['the message with the tab stop', true, null],
            ['any other message', false, '-1'],
            ['an exported page, where the browser decides', undefined, null],
        ])('are in the tab order or not, in %s', (_, value, tabIndex) => {
            const { container } = render(
                <InTabOrder value={value}>
                    <BubbleBody
                        body="[docs](https://example.com/x), [no address](javascript:void)"
                        format="markdown"
                    />
                </InTabOrder>
            );
            const [link, none] = container.querySelectorAll('a');
            expect(link.getAttribute('tabindex')).toBe(tabIndex);
            // It takes no focus. With a tabindex it would, and lose it again with the tabindex.
            expect(none).not.toHaveAttribute('tabindex');
        });

        it('STRIPS a javascript: link target', () => {
            // An extension runs on the hub's own origin inside the user's
            // authenticated session, so a navigable javascript: URL in message
            // data is a genuine session-stealing vector.
            const { container } = render(
                <BubbleBody body="[click](javascript:alert(1))" format="markdown" />
            );
            const a = container.querySelector('a');
            expect(a).toBeTruthy();
            expect(a.getAttribute('href')).toBeNull();
            expect(container.textContent).toContain('click');
        });

        it('strips other non-http schemes', () => {
            for (const url of ['vbscript:msgbox(1)', 'data:text/html,<script>1</script>']) {
                const { container } = render(<BubbleBody body={`[x](${url})`} format="markdown" />);
                expect(container.querySelector('a').getAttribute('href')).toBeNull();
            }
        });
    });
});
