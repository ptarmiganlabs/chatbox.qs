import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import BubbleBody from '../../src/ui/BubbleBody';
import { categoryStyles } from '../../src/highlight/category-styles';
import { createConversationHighlighter } from '../../src/highlight/conversation-highlights';
import { createDescriber } from '../../src/highlight/marks';
import { EXPORT_CSS } from '../../src/export/export-styles';
import styles from '../../src/ui/chat.module.css';
import { afterOf, applyCss, objectCss } from '../helpers/stylesheet';

const OPTIONS = { caseSensitive: false, wholeValues: true, flexibleWhitespace: true };

/** Highlight one markdown body the way the conversation highlighter does. */
function highlightsOf(body, rows) {
    const result = createConversationHighlighter().highlight({
        messages: [{ id: '1', key: '1', body, bodyFormat: 'markdown' }],
        rows,
        options: OPTIONS,
    });
    return result.byMessage[0];
}

/** Render a markdown body with its highlights. */
function renderBody(body, rows, extra = {}) {
    const highlights = highlightsOf(body, rows);
    return render(
        <BubbleBody
            body={body}
            format="markdown"
            highlights={highlights}
            drawn={highlights.spans.length}
            {...extra}
        />
    );
}

// What a body can be drawn on, with the class of its page and its stylesheet.
const PAGES = [
    ['the object', styles.root, objectCss()],
    ['an export', 'cx-page', EXPORT_CSS],
];

/** Render a markdown body on such a page, with a label at every place that has the value. */
function renderLabelled(page, css, body, value) {
    applyCss(css);
    return render(
        <div className={page} data-labels="true">
            <div className="cx-body">
                <BubbleBody
                    body={body}
                    format="markdown"
                    highlights={highlightsOf(body, [{ value, category: 'count' }])}
                    drawn={2}
                    describe={() => ({ label: 'Number of rows' })}
                />
            </div>
        </div>
    );
}

describe('BubbleBody markdown with highlights', () => {
    it('marks a value across bold as one highlight in two pieces, labelled once', () => {
        const styles = categoryStyles({
            categories: { problem: null, list: [{ name: 'city', elemNumber: 0, color: null }] },
            palette: ['#4477aa', '#ee6677', '#228833', '#ccbb44'],
        });
        const { container } = renderBody(
            'We flew to **New** York',
            [{ value: 'New York', category: 'city' }],
            {
                describe: createDescriber({ styles }),
            }
        );
        const marks = [...container.querySelectorAll('mark')];
        expect(marks.map((m) => m.textContent)).toEqual(['New', ' York']);
        expect(marks.map((m) => m.getAttribute('data-h'))).toEqual(['0', '0']);
        expect(marks[0].hasAttribute('data-cut-end')).toBe(true);
        expect(marks[1].hasAttribute('data-cut-start')).toBe(true);
        expect(marks.map((m) => m.getAttribute('data-label'))).toEqual([null, 'city']);
        // The formatting stays: the first piece is still bold.
        expect(container.querySelector('strong mark')).toBe(marks[0]);
    });

    it.each(PAGES)(
        'lets a label in a table of %s go below its value, which stays on one line',
        (_, page, css) => {
            const body = 'It read 58,892 rows\n\n| Rows |\n|---|\n| 58,892 |';
            const { container } = renderLabelled(page, css, body, '58,892');
            const [inText, inTable] = [...container.querySelectorAll('mark')].map(afterOf);
            expect(container.querySelector('td')).toHaveStyle({ whiteSpace: 'nowrap' });
            expect(inTable).toMatchObject({ 'white-space': 'normal', 'margin-left': '2px' });
            // The space is where the line can end.
            expect(inTable.content).toMatch(/^(["']) \1 attr\(data-label\)$/);
            expect(inText).toMatchObject({ 'margin-left': '5px' });
            expect(inText).not.toHaveProperty('white-space');
        }
    );

    it.each(PAGES)(
        'has room for the box of a label in its cell in a tight table of %s',
        (_, page, css) => {
            const body = '| Rows | Users |\n|---|---|\n| 58,892 | 14 |';
            const { container } = renderLabelled(page, css, body, '58,892');
            const [mark, table] = ['mark', 'table'].map((name) => container.querySelector(name));
            const [marked, other] = container.querySelectorAll('td');
            expect(mark).toHaveStyle({ paddingLeft: '3px', paddingRight: '3px' });
            expect(marked).toHaveStyle({ padding: '2px 6px' });
            table.setAttribute('data-tight', 'most');
            expect(mark).toHaveStyle({ paddingLeft: '1px', paddingRight: '1px' });
            // The box takes 2 pixels on each side, and half of the cell's own line is there too.
            expect(marked).toHaveStyle({ padding: '1px 3px' });
            expect(other).not.toHaveStyle({ padding: '1px 3px' });
        }
    );

    it('leaves no gap in a tight table where a highlight goes on in bold', () => {
        const body = '| Carrier |\n|---|\n| **Nordic** Freight |';
        const { container } = renderLabelled(styles.root, objectCss(), body, 'Nordic Freight');
        container.querySelector('table').setAttribute('data-tight', '');
        const [bold, rest] = container.querySelectorAll('mark');
        expect(bold).toHaveStyle({ paddingLeft: '1px', paddingRight: '0px' });
        expect(rest).toHaveStyle({ paddingLeft: '0px', paddingRight: '1px' });
    });

    it('never marks a value across two paragraphs or list items', () => {
        const { container } = renderBody('- New\n- York', [{ value: 'New York', category: null }]);
        expect(container.querySelector('mark')).toBeNull();
    });

    it('marks values in links, code and tables, and flags the ones inside a link', () => {
        const body = 'Mail [reload](https://x.se) or run `reload`\n\n| a |\n|---|\n| reload |';
        const { container } = renderBody(body, [{ value: 'reload', category: null }]);
        const marks = [...container.querySelectorAll('mark')];
        expect(marks).toHaveLength(3);
        expect(marks[0].closest('a')).not.toBeNull();
        expect(marks[0].hasAttribute('data-link')).toBe(true);
        expect(marks[1].closest('code')).not.toBeNull();
        expect(marks[1].hasAttribute('data-link')).toBe(false);
        expect(marks[2].closest('td')).not.toBeNull();
    });

    it('keeps raw HTML text, marks and all, never markup', () => {
        const { container } = renderBody('a <b>reload</b> <img src=x onerror=alert(1)>', [
            { value: 'reload', category: null },
        ]);
        expect(container.querySelector('b')).toBeNull();
        expect(container.querySelector('img')).toBeNull();
        expect(container.querySelector('mark').textContent).toBe('reload');
        expect(container.textContent).toBe('a <b>reload</b> <img src=x onerror=alert(1)>');
    });

    it('renders the same DOM as before when there is nothing to mark', () => {
        const body = 'Some **bold** text and a [link](https://x.se)';
        const { container: before } = render(<BubbleBody body={body} format="markdown" />);
        const { container: none } = renderBody(body, [{ value: 'absent', category: null }]);
        expect(none.innerHTML).toBe(before.innerHTML);
    });

    it('draws nothing when the text it would mark is not the text the marks were found in', () => {
        const highlights = highlightsOf('reload now', [{ value: 'reload', category: null }]);
        const { container } = render(
            <BubbleBody
                body="something else entirely"
                format="markdown"
                highlights={highlights}
                drawn={highlights.spans.length}
            />
        );
        expect(container.querySelector('mark')).toBeNull();
    });

    it.each([
        ['plain words about a reload task', 2],
        ['**reload** the _task_, then `reload`', 3],
        ['- reload\n- task\n\n> reload', 3],
        ['| reload | task |\n|---|---|\n| task | reload |', 4],
        ['Note[^1] about reload\n\n[^1]: The task.', 2],
        ['![reload](https://i.png) task <b>reload</b>', 2],
    ])('draws exactly the highlights it counted in %j', (body, count) => {
        const rows = [
            { value: 'reload', category: null },
            { value: 'task', category: null },
        ];
        const highlights = highlightsOf(body, rows);
        expect(highlights.spans).toHaveLength(count);
        const { container } = renderBody(body, rows);
        const ordinals = new Set(
            [...container.querySelectorAll('mark')].map((m) => m.getAttribute('data-h'))
        );
        expect(ordinals.size).toBe(count);
    });
});
