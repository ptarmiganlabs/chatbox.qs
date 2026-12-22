import { describe, it, expect, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ExportDialog, { EXPORT_DEFAULTS, formatHint } from '../../src/ui/ExportDialog';
import { applyCss, objectCss } from '../helpers/stylesheet';

const LANES = [
    { label: 'Order 1042', count: 12 },
    { label: 'Order 1043', count: 4 },
    { label: 'Order 1044', count: 9 },
];

/** Open the dialog, with an export that resolves at once. */
function open(props = {}) {
    const onExport = vi.fn(async () => {});
    const onCancel = vi.fn();
    const utils = render(<ExportDialog onExport={onExport} onCancel={onCancel} {...props} />);
    return { ...utils, onExport, onCancel };
}

describe('ExportDialog, how much to export', () => {
    // The reader is partway down the first lane, at the top of the second, and past the end of the third.
    const COUNTS = [
        { all: 1214, fromPlace: 86 },
        { all: 4, fromPlace: 4 },
        { all: 9, fromPlace: 0 },
    ];
    const messages = () => screen.queryByRole('group', { name: 'Messages' });
    const radio = (name) => screen.getByRole('radio', { name });

    it('asks once the reader has scrolled, every message chosen and focused', async () => {
        const { onExport } = open({ lanes: null, counts: [COUNTS[0]] });
        expect(messages()).toBeInTheDocument();
        expect(radio('All 1,214')).toBeChecked();
        expect(radio('All 1,214')).toHaveFocus();
        expect(radio('From the first one on screen (86)')).not.toBeChecked();
        fireEvent.click(screen.getByRole('button', { name: 'Export' }));
        await waitFor(() => expect(onExport).toHaveBeenCalled());
        expect(onExport.mock.calls[0][0].range).toBe('all');
    });

    it('exports from the first one on screen when asked to', async () => {
        const { onExport } = open({ lanes: null, counts: [COUNTS[0]] });
        fireEvent.click(radio('From the first one on screen (86)'));
        fireEvent.click(screen.getByRole('button', { name: 'Export' }));
        await waitFor(() => expect(onExport).toHaveBeenCalled());
        expect(onExport.mock.calls[0][0].range).toBe('place');
    });

    it('does not ask at the top, where both would be the same export', () => {
        open({ lanes: null, counts: [COUNTS[1]] });
        expect(messages()).toBeNull();
        expect(radio('PDF')).toHaveFocus();
    });

    it('counts the conversations that would be exported', () => {
        open({ lanes: LANES, lane: 0, counts: COUNTS });
        expect(radio('All 1,214')).toBeInTheDocument();
        expect(radio('From the first one on screen (86)')).toBeInTheDocument();
        expect(radio(/This one: Order 1042/)).toHaveFocus();
        fireEvent.click(radio('All 3 shown, side by side'));
        expect(radio('All 1,227')).toBeInTheDocument();
        expect(radio('From the first one on screen in each (90)')).toBeInTheDocument();
    });

    it('exports everything of a lane it cannot ask about, whatever was chosen for them all', async () => {
        for (const lane of [1, 2]) {
            const { onExport, unmount } = open({ lanes: LANES, lane, counts: COUNTS });
            // Nothing above the reader in the one, and nothing below in the other.
            expect(messages()).toBeNull();
            fireEvent.click(radio('All 3 shown, side by side'));
            fireEvent.click(radio('From the first one on screen in each (90)'));
            fireEvent.click(radio(/This one/));
            expect(messages()).toBeNull();
            fireEvent.click(screen.getByRole('button', { name: 'Export' }));
            await waitFor(() => expect(onExport).toHaveBeenCalled());
            expect(onExport.mock.calls[0][0]).toMatchObject({ lane, range: 'all' });
            unmount();
        }
    });

    describe('once new messages leave nothing to choose between', () => {
        const partway = { lanes: null, counts: [COUNTS[0]] };
        const atTop = { lanes: null, counts: [COUNTS[1]] };
        /** Open the dialog partway, and hand back what gives it other messages. */
        const openPartway = (props = partway) => {
            const { rerender, onExport, onCancel } = open(props);
            const show = (next) =>
                rerender(<ExportDialog onExport={onExport} onCancel={onCancel} {...next} />);
            return { show, onCancel };
        };

        it('moves focus from the choice that went to the first one left, so Escape still closes it', () => {
            for (const name of ['All 1,214', 'From the first one on screen (86)']) {
                const { show, onCancel } = openPartway();
                radio(name).focus();
                show(atTop);
                expect(messages()).toBeNull();
                expect(radio('PDF')).toHaveFocus();
                fireEvent.keyDown(document.activeElement, { key: 'Escape' });
                expect(onCancel).toHaveBeenCalledTimes(1);
                cleanup();
            }
        });

        it('moves it to the conversations where there are several', () => {
            const { show } = openPartway({ lanes: LANES, lane: 0, counts: COUNTS });
            radio('From the first one on screen (86)').focus();
            show({
                lanes: LANES,
                lane: 0,
                counts: COUNTS.map(({ all }) => ({ all, fromPlace: all })),
            });
            expect(radio(/This one: Order 1042/)).toHaveFocus();
        });

        it('leaves focus where it is when it was not on that choice', () => {
            const { show } = openPartway();
            const cancel = screen.getByRole('button', { name: 'Cancel' });
            cancel.focus();
            show(atTop);
            expect(cancel).toHaveFocus();
        });

        it('takes no focus from the rest of the page', () => {
            const search = document.body.appendChild(document.createElement('input'));
            const { show } = openPartway();
            radio('From the first one on screen (86)').focus();
            search.focus();
            show(atTop);
            expect(search).toHaveFocus();
            search.blur();
            show(partway);
            show(atTop);
            expect(document.body).toHaveFocus();
            search.remove();
        });
    });
});

describe('ExportDialog', () => {
    // Found in Chrome: limited to the object's height without its padding, a dialog too tall for the object
    // stood out over its top and bottom, where the object cut it off.
    it('counts its padding in the limits that keep it inside a small object', () => {
        applyCss(objectCss());
        open({ lanes: LANES });
        const { boxSizing, maxHeight, overflow } = getComputedStyle(screen.getByRole('dialog'));
        expect({ boxSizing, maxHeight, overflow }).toEqual({
            boxSizing: 'border-box',
            maxHeight: '100%',
            overflow: 'auto',
        });
    });

    it('asks which conversation only with several side by side, the one right-clicked chosen', () => {
        open({ lanes: LANES, lane: 1 });
        expect(screen.getByRole('dialog', { name: 'Export conversation' })).toBeInTheDocument();
        const one = screen.getByRole('radio', { name: /This one: Order 1043/ });
        expect(one).toBeChecked();
        expect(one).toHaveFocus();
        expect(screen.getByRole('radio', { name: 'All 3 shown, side by side' })).not.toBeChecked();
    });

    it('offers all of them when the right-click was not in a lane', () => {
        open({ lanes: LANES, lane: null });
        expect(screen.queryByRole('radio', { name: /This one/ })).toBeNull();
        expect(screen.getByRole('radio', { name: 'All 3 shown, side by side' })).toBeChecked();
    });

    it('does not ask about conversations for one', () => {
        open({ lanes: null });
        expect(screen.queryByRole('group', { name: 'Conversations' })).toBeNull();
        expect(screen.getByRole('radio', { name: 'PDF' })).toBeChecked();
    });

    it('exports the lane chosen, or every lane, in the format chosen', async () => {
        const { onExport } = open({ lanes: LANES, lane: 2 });
        fireEvent.click(screen.getByRole('button', { name: 'Export' }));
        await waitFor(() => expect(onExport).toHaveBeenCalledTimes(1));
        expect(onExport.mock.calls[0][0]).toEqual({ ...EXPORT_DEFAULTS, lane: 2, range: 'all' });

        const second = open({ lanes: LANES, lane: 2 });
        fireEvent.click(screen.getAllByRole('radio', { name: 'All 3 shown, side by side' })[1]);
        fireEvent.click(screen.getAllByRole('radio', { name: 'HTML' })[1]);
        fireEvent.click(screen.getAllByRole('button', { name: 'Export' })[1]);
        await waitFor(() => expect(second.onExport).toHaveBeenCalledTimes(1));
        expect(second.onExport.mock.calls[0][0]).toMatchObject({ format: 'html', lane: null });
    });

    it('exports the one conversation on a board as itself', async () => {
        const { onExport } = open({ lanes: [LANES[0]], lane: 0 });
        fireEvent.click(screen.getByRole('button', { name: 'Export' }));
        await waitFor(() => expect(onExport).toHaveBeenCalled());
        expect(onExport.mock.calls[0][0].lane).toBe(0);
    });

    it('asks about the image only for a PNG', async () => {
        const { onExport } = open({ lanes: null });
        expect(screen.queryByRole('checkbox', { name: 'Transparent background' })).toBeNull();
        fireEvent.click(screen.getByRole('radio', { name: 'PNG' }));
        expect(screen.getByRole('radio', { name: 'Slide-sized, 16:9' })).toBeChecked();
        fireEvent.click(screen.getByRole('radio', { name: 'One tall image' }));
        fireEvent.click(screen.getByRole('checkbox', { name: 'Transparent background' }));
        fireEvent.click(
            screen.getByRole('checkbox', { name: 'Title with people, dates and counts' })
        );
        expect(screen.getByText(formatHint('png', 'tall'))).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Export' }));
        await waitFor(() => expect(onExport).toHaveBeenCalled());
        expect(onExport.mock.calls[0][0]).toEqual({
            format: 'png',
            shape: 'tall',
            transparent: true,
            title: false,
            lane: null,
            range: 'all',
        });
    });

    it('starts from the last choices', () => {
        open({
            lanes: null,
            initial: { format: 'png', shape: 'tall', transparent: true, title: false },
        });
        expect(screen.getByRole('radio', { name: 'PNG' })).toBeChecked();
        expect(screen.getByRole('radio', { name: 'One tall image' })).toBeChecked();
        expect(screen.getByRole('checkbox', { name: 'Transparent background' })).toBeChecked();
        expect(screen.getByRole('checkbox', { name: /Title/ })).not.toBeChecked();
    });

    it('says which image it is drawing, and takes no second export meanwhile', async () => {
        let finish;
        const onExport = vi.fn(
            (choice, progress) =>
                new Promise((resolve) => {
                    progress(2, 5);
                    finish = resolve;
                })
        );
        render(<ExportDialog lanes={null} onExport={onExport} onCancel={() => {}} />);
        fireEvent.click(screen.getByRole('button', { name: 'Export' }));
        expect(await screen.findByText('Drawing image 2 of 5…')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Export' })).toBeDisabled();
        fireEvent.click(screen.getByRole('button', { name: 'Export' }));
        expect(onExport).toHaveBeenCalledTimes(1);
        finish();
    });

    it('closes on Escape and on Cancel, and keeps its keys from the conversation', () => {
        const onRootKey = vi.fn();
        const onCancel = vi.fn();
        render(
            <div onKeyDown={onRootKey}>
                <ExportDialog lanes={null} onExport={async () => {}} onCancel={onCancel} />
            </div>
        );
        fireEvent.keyDown(screen.getByRole('radio', { name: 'PDF' }), { key: 'ArrowDown' });
        expect(onRootKey).not.toHaveBeenCalled();
        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
        expect(onCancel).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onCancel).toHaveBeenCalledTimes(2);
    });
});
