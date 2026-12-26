import { describe, it, expect, vi } from 'vitest';
import {
    buildAttributeExpressions,
    formulaOf,
    isBagUnset,
    isInSync,
    syncAttributeExpressions,
} from '../../src/qix/sync-attrs';
import { ATTR_ORDER } from '../../src/ext/metadata-section';
import { messageIdSortCriteria, timeSortCriteria } from '../../src/qix/time-order';

/** A layout, which the roles are resolved from. */
const layout = (dims = [{ cId: 'd_msgid' }, { cId: 'd_author' }], chatbox = {}) => ({
    qHyperCube: { qDimensionInfo: dims, qMeasureInfo: [{ cId: 'm_text' }] },
    chatbox,
});

/**
 * A model whose properties hold the dimensions and, when given, the panel's bag. The bag is read
 * from the properties, so it goes here rather than on the layout.
 *
 * @param {object[]} dims - The qDimensions.
 * @param {object} [attrs] - The `chatbox.attrs` bag; left out, the object has none.
 * @returns {object} The model.
 */
const mkModel = (dims, attrs) => ({
    getProperties: vi.fn(async () => ({
        qHyperCubeDef: { qDimensions: dims },
        chatbox: attrs === undefined ? {} : { attrs },
    })),
    applyPatches: vi.fn(async () => {}),
    // Never used: the sync patches the paths it owns. One test pins that.
    setProperties: vi.fn(async () => {}),
});

/** The value the first write put at a property path, or undefined when it left that path alone. */
const patched = (model, qPath) => {
    const patch = model.applyPatches.mock.calls[0][0].find((p) => p.qPath === qPath);
    return patch && JSON.parse(patch.qValue);
};

/** The attribute expressions the first write put on the message-id dimension. */
const written = (model) => patched(model, '/qHyperCubeDef/qDimensions/0/qAttributeExpressions');

/** One slot's expression. */
const expressionOf = (expressions, id) => expressions.find((e) => e.id === id).qExpression;

/**
 * An attribute-expression array shaped the way GetProperties returns one: a slot left empty in the
 * panel has no `qExpression` key at all, because the engine leaves out a default-valued q-property.
 * Checked on the lab server, object AaesP of the Claude scratch app.
 */
const asEngineReturns = (attrs) =>
    ATTR_ORDER.map((id) =>
        attrs[id] ? { qExpression: attrs[id], qAttribute: true, id } : { qAttribute: true, id }
    );

describe('formulaOf', () => {
    it('reads a plain value as it was typed', () => {
        expect(formulaOf('Only(ThreadId)')).toBe('Only(ThreadId)');
        expect(formulaOf('')).toBe('');
    });

    it('reads the formula of a value typed with =, not its result', () => {
        // How Qlik Sense May 2026 stored `=Only(ThreadId)` typed into Badge text.
        expect(formulaOf({ qStringExpression: { qExpr: 'Only(ThreadId)' } })).toBe(
            'Only(ThreadId)'
        );
        // The short form the engine also takes.
        expect(formulaOf({ qStringExpression: '=Only(ThreadId)' })).toBe('=Only(ThreadId)');
    });

    it('is empty for anything else', () => {
        for (const value of [undefined, null, 42, {}, { qStringExpression: {} }]) {
            expect(formulaOf(value)).toBe('');
        }
    });
});

describe('buildAttributeExpressions', () => {
    it('emits nothing for a bag with nothing in it', () => {
        expect(buildAttributeExpressions({})).toEqual([]);
        expect(buildAttributeExpressions(undefined)).toEqual([]);
        expect(
            buildAttributeExpressions(Object.fromEntries(ATTR_ORDER.map((id) => [id, ''])))
        ).toEqual([]);
    });

    it('emits only the slots that hold an expression, in canonical order', () => {
        // An empty attribute expression is still evaluated and sent with every row: on the lab's
        // 12,000-message fixture the five empty slots were 60 of the 550 bytes a row took.
        const out = buildAttributeExpressions({ badge: 'Only(ThreadId)', ts: 'A', avatar: '   ' });
        expect(out.map((e) => e.id)).toEqual(['ts', 'badge']);
        expect(out.every((e) => e.qAttribute === true)).toBe(true);
    });

    it('carries configured expressions through', () => {
        const out = buildAttributeExpressions({
            ts: 'Num(Min(SentAt))',
            accent: { qStringExpression: { qExpr: 'Only(Color)' } },
        });
        expect(expressionOf(out, 'ts')).toBe('Num(Min(SentAt))');
        expect(expressionOf(out, 'accent')).toBe('Only(Color)');
    });
});

describe('isInSync', () => {
    it('detects a match and any drift', () => {
        const desired = buildAttributeExpressions({ ts: 'A', badge: 'B' });
        expect(isInSync(desired, desired)).toBe(true);
        expect(isInSync([], desired)).toBe(false);
        expect(isInSync(undefined, desired)).toBe(false);
        const reordered = [...desired].reverse();
        expect(isInSync(reordered, desired)).toBe(false);
    });

    it('takes a slot with no qExpression for the empty slot it is', () => {
        // Regression: GetProperties leaves out a q-property whose value is the default, so a slot
        // written empty comes back as `{ id, qAttribute: true }` while the write had `qExpression: ''`.
        // Compared raw, `undefined === ''` failed for every one of them, so the guard never held for a
        // real object and every layout change in edit mode wrote again.
        const wrote = [
            { id: 'ts', qExpression: 'A', qAttribute: true },
            { id: 'badge', qExpression: '', qAttribute: true },
        ];
        const readBack = [
            { id: 'ts', qExpression: 'A', qAttribute: true },
            { id: 'badge', qAttribute: true },
        ];
        expect(isInSync(readBack, wrote)).toBe(true);
    });

    it('takes a missing array for the empty one it is', () => {
        // The same engine rule for the whole array: a dimension written with no attribute expressions
        // can come back without the key. Read as drift, an object with no metadata would write on
        // every layout change in edit mode.
        expect(isInSync(undefined, buildAttributeExpressions({}))).toBe(true);
        expect(isInSync([], buildAttributeExpressions({}))).toBe(true);
    });

    it('takes the empty slots an earlier build wrote for drift, so they are written away once', () => {
        const attrs = { ts: 'Num(Min(FtSentAt))', tsText: "Only(Time(FtSentAt, 'hh:mm'))" };
        expect(isInSync(asEngineReturns(attrs), buildAttributeExpressions(attrs))).toBe(false);
    });

    it('still sees drift in a slot the engine left out', () => {
        expect(
            isInSync(
                asEngineReturns({ ts: 'A' }),
                buildAttributeExpressions({ ts: 'A', badge: 'B' })
            )
        ).toBe(false);
    });
});

describe('isBagUnset', () => {
    it('is unset when no field has held a value', () => {
        for (const attrs of [undefined, null, {}]) {
            expect(isBagUnset(attrs)).toBe(true);
        }
    });

    it('is set once a field has held a value, even after it was cleared', () => {
        // Clearing a field on Qlik Sense May 2026 left its key behind as ''.
        expect(isBagUnset({ badge: '' })).toBe(false);
        expect(isBagUnset({ badge: 'Only(ThreadId)' })).toBe(false);
        expect(isBagUnset({ badge: { qStringExpression: { qExpr: 'Only(ThreadId)' } } })).toBe(
            false
        );
    });
});

describe('syncAttributeExpressions', () => {
    it('still writes onto the message-id dimension in the From → To model', async () => {
        const model = mkModel(
            [
                { qDef: { cId: 'd_msgid' } },
                { qDef: { cId: 'd_author' } },
                { qDef: { cId: 'd_recipient' } },
            ],
            { ts: 'Num(Min(SentAt))' }
        );
        const fromTo = layout([{ cId: 'd_msgid' }, { cId: 'd_author' }, { cId: 'd_recipient' }], {
            conversationModel: 'fromTo',
        });
        const wrote = await syncAttributeExpressions({ model, layout: fromTo, canEdit: true });
        expect(wrote).toBe(true);
        expect(written(model)).toEqual([
            { id: 'ts', qExpression: 'Num(Min(SentAt))', qAttribute: true },
        ]);
        // and nothing at all on the recipient dimension
        expect(
            patched(model, '/qHyperCubeDef/qDimensions/2/qAttributeExpressions')
        ).toBeUndefined();
    });

    it('writes the expressions onto the message-id dimension', async () => {
        const model = mkModel([{ qDef: { cId: 'd_msgid' } }, { qDef: { cId: 'd_author' } }], {
            ts: 'Num(Min(SentAt))',
        });
        const wrote = await syncAttributeExpressions({ model, layout: layout(), canEdit: true });
        expect(wrote).toBe(true);
        expect(expressionOf(written(model), 'ts')).toBe('Num(Min(SentAt))');
        // and NOT onto the author dimension
        expect(
            patched(model, '/qHyperCubeDef/qDimensions/1/qAttributeExpressions')
        ).toBeUndefined();
    });

    it('copies the formula of a value typed with =, not the result the layout holds', async () => {
        // Regression, seen on Qlik Sense May 2026: `=Only(ThreadId)` typed into Badge text was stored
        // as an expression, and the layout held its result for the whole object, '-'. Copied into
        // the cube, '-' gave every message nothing, so no badge showed and nothing said why.
        const model = mkModel([{ qDef: { cId: 'd_msgid' } }, { qDef: { cId: 'd_author' } }], {
            badge: { qStringExpression: { qExpr: 'Only(ThreadId)' } },
        });
        const wrote = await syncAttributeExpressions({
            model,
            layout: layout(undefined, { attrs: { badge: '-' } }),
            canEdit: true,
        });
        expect(wrote).toBe(true);
        expect(expressionOf(written(model), 'badge')).toBe('Only(ThreadId)');
    });

    it('does NOT write when already in sync — it must not loop', async () => {
        const dims = [
            {
                qDef: { cId: 'd_msgid', qSortCriterias: timeSortCriteria('A') },
                qAttributeExpressions: buildAttributeExpressions({ ts: 'A' }),
            },
        ];
        const model = mkModel(dims, { ts: 'A' });
        const wrote = await syncAttributeExpressions({
            model,
            layout: layout([{ cId: 'd_msgid' }]),
            canEdit: true,
        });
        expect(wrote).toBe(false);
        expect(model.applyPatches).not.toHaveBeenCalled();
    });

    it('does NOT write for the shape the engine returns — this is what looped', async () => {
        // Regression: on a real object the empty slots came back without a qExpression, the guard
        // never held, and the effect wrote on every layout change in edit mode. The engine answers a
        // write with a change notification, so that write brought the next layout, which brought the
        // next write — an endless loop, re-fetching the data each time round.
        const attrs = { ts: 'A' };
        // What an earlier build wrote, every slot, as GetProperties returns it.
        let held = asEngineReturns(attrs);
        const model = {
            getProperties: vi.fn(async () => ({
                qHyperCubeDef: {
                    qDimensions: [
                        {
                            qDef: { cId: 'd_msgid', qSortCriterias: timeSortCriteria('A') },
                            qAttributeExpressions: held,
                        },
                    ],
                },
                chatbox: { attrs },
            })),
            applyPatches: vi.fn(async (patches) => {
                // The engine keeps what was written, minus any q-property at its default.
                held = JSON.parse(patches[0].qValue).map(({ qExpression, ...rest }) =>
                    qExpression ? { ...rest, qExpression } : rest
                );
            }),
        };
        const sync = () =>
            syncAttributeExpressions({
                model,
                layout: layout([{ cId: 'd_msgid' }]),
                canEdit: true,
            });

        // The empty slots are written away once…
        expect(await sync()).toBe(true);
        expect(held).toEqual([{ id: 'ts', qExpression: 'A', qAttribute: true }]);
        // …and what the engine then holds is in sync, however many layouts follow.
        expect(await sync()).toBe(false);
        expect(await sync()).toBe(false);
        expect(model.applyPatches).toHaveBeenCalledTimes(1);
    });

    it('does NOT write for an object with no metadata whose array the engine left out', async () => {
        const model = mkModel([{ qDef: { cId: 'd_msgid' } }], {});
        const wrote = await syncAttributeExpressions({
            model,
            layout: layout([{ cId: 'd_msgid' }]),
            canEdit: true,
        });
        expect(wrote).toBe(false);
        expect(model.applyPatches).not.toHaveBeenCalled();
    });

    it('patches only the paths it owns, never the whole properties object', async () => {
        // The sync reads the properties, then writes. Sending that whole read back makes every render
        // in edit mode an authority on every property, and undoes a panel edit made in between.
        const model = mkModel([{ qDef: { cId: 'd_msgid' } }, { qDef: { cId: 'd_author' } }], {
            ts: 'Num(Min(SentAt))',
        });
        await syncAttributeExpressions({ model, layout: layout(), canEdit: true });
        expect(model.setProperties).not.toHaveBeenCalled();
        const [patches, softPatch] = model.applyPatches.mock.calls[0];
        // Saved with the object, like any other panel edit — not for this session only.
        expect(softPatch).toBe(false);
        expect(patches.map((p) => p.qPath)).toEqual([
            '/qHyperCubeDef/qDimensions/0/qAttributeExpressions',
            '/qHyperCubeDef/qDimensions/0/qDef/qSortCriterias',
        ]);
        expect(patches.every((p) => p.qOp === 'replace')).toBe(true);
    });

    it('never writes outside edit mode', async () => {
        const model = mkModel([{ qDef: { cId: 'd_msgid' } }], { ts: 'A' });
        expect(await syncAttributeExpressions({ model, layout: layout(), canEdit: false })).toBe(
            false
        );
        expect(model.getProperties).not.toHaveBeenCalled();
    });

    it('swallows a write failure rather than blanking the chart', async () => {
        const model = mkModel([{ qDef: { cId: 'd_msgid' } }], { ts: 'A' });
        model.applyPatches = vi.fn(async () => {
            throw new Error('Access denied');
        });
        await expect(
            syncAttributeExpressions({ model, layout: layout(), canEdit: true })
        ).resolves.toBe(false);
        expect(model.applyPatches).toHaveBeenCalled();
    });

    it('does nothing when there is no message-id dimension yet', async () => {
        const model = mkModel([], { ts: 'A' });
        expect(
            await syncAttributeExpressions({
                model,
                layout: { qHyperCube: { qDimensionInfo: [], qMeasureInfo: [] } },
                canEdit: true,
            })
        ).toBe(false);
    });
});

describe('syncAttributeExpressions — time order', () => {
    /** The sort the first write saved on the message-id dimension. */
    const savedSort = (model) => patched(model, '/qHyperCubeDef/qDimensions/0/qDef/qSortCriterias');

    it('saves the sort by the timestamp with the expressions', async () => {
        // Regression: the message id only ever sorted numerically, so ids that do not rise with time
        // showed days out of order — Feb 3, Feb 5, Feb 3 — seen on a 0.4.0 server.
        const model = mkModel(
            [{ qDef: { cId: 'd_msgid', qSortCriterias: [{ qSortByNumeric: 1 }] } }],
            {
                ts: 'Num(Min(SentAt))',
            }
        );
        expect(await syncAttributeExpressions({ model, layout: layout(), canEdit: true })).toBe(
            true
        );
        expect(savedSort(model)).toEqual(timeSortCriteria('Num(Min(SentAt))'));
    });

    it('saves the sort when the expressions are already in sync', async () => {
        const model = mkModel(
            [
                {
                    qDef: { cId: 'd_msgid', qSortCriterias: [{ qSortByNumeric: 1 }] },
                    qAttributeExpressions: buildAttributeExpressions({ ts: 'A' }),
                },
            ],
            { ts: 'A' }
        );
        expect(
            await syncAttributeExpressions({
                model,
                layout: layout([{ cId: 'd_msgid' }]),
                canEdit: true,
            })
        ).toBe(true);
        expect(savedSort(model)).toEqual(timeSortCriteria('A'));
    });

    it('sorts by a timestamp set outside the panel, leaving its expressions as they are', async () => {
        const live = [
            { id: 'ts', qExpression: 'Num(Min(SentAt))', qAttribute: true },
            { id: 'badge', qExpression: 'Only(ThreadId)', qAttribute: true },
        ];
        const model = mkModel([{ qDef: { cId: 'd_msgid' }, qAttributeExpressions: live }]);
        expect(
            await syncAttributeExpressions({
                model,
                layout: layout([{ cId: 'd_msgid' }]),
                canEdit: true,
            })
        ).toBe(true);
        // Left alone means no patch for that path at all, so nothing can reach it.
        expect(written(model)).toBeUndefined();
        expect(savedSort(model)).toEqual(timeSortCriteria('Num(Min(SentAt))'));
    });

    it('leaves the sort as it is without a timestamp', async () => {
        const model = mkModel(
            [{ qDef: { cId: 'd_msgid', qSortCriterias: [{ qSortByNumeric: 1 }] } }],
            {
                badge: 'Only(ThreadId)',
            }
        );
        expect(await syncAttributeExpressions({ model, layout: layout(), canEdit: true })).toBe(
            true
        );
        // Left alone means no patch for that path at all: the numeric sort stands untouched.
        expect(savedSort(model)).toBeUndefined();
    });

    /** A message id as the engine returns it, sorted by an expression, with these attribute expressions. */
    const sortedBy = (expression, attrs = {}) => ({
        qDef: {
            cId: 'd_msgid',
            qSortCriterias: [{ ...timeSortCriteria(expression)[0], qSortByAscii: 0 }],
        },
        qAttributeExpressions: buildAttributeExpressions(attrs),
    });

    it('goes back to the order of the Message ID when the timestamp is cleared', async () => {
        // Regression, seen on Qlik Sense May 2026 (#89): the sort stayed, so the messages kept the order of an
        // expression that was in no setting any more.
        const model = mkModel([sortedBy('Num(Min(SentAt))', { ts: 'Num(Min(SentAt))' })], {
            ts: '',
        });
        expect(await syncAttributeExpressions({ model, layout: layout(), canEdit: true })).toBe(
            true
        );
        // The same sort as a new message id gets, and in the same write as the expression that goes.
        expect(model.applyPatches).toHaveBeenCalledTimes(1);
        expect(written(model)).toEqual([]);
        expect(savedSort(model)).toEqual(messageIdSortCriteria());
    });

    it.each([
        ['cleared', { ts: '', badge: 'Only(ThreadId)' }],
        ['holding only blanks', { ts: ' ', badge: 'Only(ThreadId)' }],
        [
            'holding an empty formula',
            { ts: { qStringExpression: { qExpr: '' } }, badge: 'Only(ThreadId)' },
        ],
    ])('takes away the sort an earlier build left behind, with the field %s', async (_, attrs) => {
        const model = mkModel([sortedBy('Num(Min(SentAt))', { badge: 'Only(ThreadId)' })], attrs);
        expect(await syncAttributeExpressions({ model, layout: layout(), canEdit: true })).toBe(
            true
        );
        expect(written(model)).toBeUndefined();
        expect(savedSort(model)).toEqual(messageIdSortCriteria());
    });

    it('takes the sort away with a timestamp from outside the panel that the panel’s fields replace', async () => {
        const model = mkModel([sortedBy('Num(Min(SentAt))', { ts: 'Num(Min(SentAt))' })], {
            badge: 'Only(ThreadId)',
        });
        await syncAttributeExpressions({ model, layout: layout(), canEdit: true });
        expect(written(model).map((entry) => entry.id)).toEqual(['badge']);
        expect(savedSort(model)).toEqual(messageIdSortCriteria());
    });

    it.each([
        ['no panel values', undefined],
        ['a panel whose timestamp was never filled in', { badge: 'Only(ThreadId)' }],
    ])('leaves a sort set outside the panel alone: %s', async (_, attrs) => {
        const model = mkModel([sortedBy('Min(Sequence)', { badge: 'Only(ThreadId)' })], attrs);
        expect(await syncAttributeExpressions({ model, layout: layout(), canEdit: true })).toBe(
            false
        );
        expect(model.applyPatches).not.toHaveBeenCalled();
    });

    it('sorts this session anew as well, where a sort of its own lies over the saved one', async () => {
        // Seen on the engine: a soft patch hides what is saved under it until the session ends, so the
        // messages stayed in the order of the timestamp that had just been cleared.
        const cleared = () =>
            mkModel([sortedBy('Num(Min(SentAt))', { ts: 'Num(Min(SentAt))' })], { ts: '' });
        const patched = { ...layout(), qHasSoftPatches: true };

        const model = cleared();
        await syncAttributeExpressions({ model, layout: patched, canEdit: true });
        expect(model.applyPatches.mock.calls.map(([, soft]) => soft)).toEqual([false, true]);
        const [[, sort], [again, ...others]] = model.applyPatches.mock.calls.map(([p]) => p);
        expect(again).toEqual(sort);
        expect(others).toEqual([]);

        // Not where nothing lies over it, nor where the sort stays as it was.
        const plain = cleared();
        await syncAttributeExpressions({ model: plain, layout: layout(), canEdit: true });
        expect(plain.applyPatches).toHaveBeenCalledTimes(1);
        const badge = mkModel([sortedBy('A', { ts: 'A' })], { ts: 'A', badge: 'Only(ThreadId)' });
        await syncAttributeExpressions({ model: badge, layout: patched, canEdit: true });
        expect(badge.applyPatches.mock.calls.map(([, soft]) => soft)).toEqual([false]);
    });

    it('writes nothing more once the sort is gone', async () => {
        // As the engine returns the criteria: every field of it, or only those that aren't the default.
        for (const sort of [[{ qSortByNumeric: 1, qSortByAscii: 0 }], [{ qSortByNumeric: 1 }]]) {
            const model = mkModel([{ qDef: { cId: 'd_msgid', qSortCriterias: sort } }], { ts: '' });
            expect(await syncAttributeExpressions({ model, layout: layout(), canEdit: true })).toBe(
                false
            );
        }
    });
});

describe('syncAttributeExpressions — clobber guard', () => {
    const live = () => [
        { id: 'ts', qExpression: 'Num(Min(SentAt))', qAttribute: true },
        { id: 'accent', qExpression: 'Only(SpeakerColor)', qAttribute: true },
    ];

    it.each([
        ['no bag', undefined],
        ['an empty bag', {}],
    ])(
        'NEVER wipes working expressions when the panel was never filled in: %s',
        async (_, attrs) => {
            // Regression: an object configured outside the panel (set via the API, or imported) must not
            // be blanked just because chatbox.attrs has never been filled in.
            const model = mkModel(
                [
                    {
                        qDef: {
                            cId: 'd_msgid',
                            qSortCriterias: timeSortCriteria('Num(Min(SentAt))'),
                        },
                        qAttributeExpressions: live(),
                    },
                ],
                attrs
            );
            const wrote = await syncAttributeExpressions({
                model,
                layout: layout([{ cId: 'd_msgid' }]),
                canEdit: true,
            });
            expect(wrote).toBe(false);
            expect(model.applyPatches).not.toHaveBeenCalled();
        }
    );

    it('still writes when the panel bag has content', async () => {
        const model = mkModel(
            [
                {
                    qDef: { cId: 'd_msgid' },
                    qAttributeExpressions: [{ id: 'ts', qExpression: 'OLD' }],
                },
            ],
            { ts: 'NEW' }
        );
        const wrote = await syncAttributeExpressions({
            model,
            layout: layout([{ cId: 'd_msgid' }]),
            canEdit: true,
        });
        expect(wrote).toBe(true);
    });

    it('clears the expressions when the last field is cleared in the panel', async () => {
        // Regression, seen on Qlik Sense May 2026: clearing Badge text, the only field filled in, left
        // `badge: ''` in the bag. Taken for a panel never filled in, it kept the badge on every message.
        const cleared = Object.fromEntries(ATTR_ORDER.map((id) => [id, '']));
        const model = mkModel(
            [
                {
                    qDef: { cId: 'd_msgid' },
                    qAttributeExpressions: buildAttributeExpressions({ badge: 'Only(ThreadId)' }),
                },
            ],
            cleared
        );
        const wrote = await syncAttributeExpressions({
            model,
            layout: layout([{ cId: 'd_msgid' }]),
            canEdit: true,
        });
        expect(wrote).toBe(true);
        expect(written(model)).toEqual([]);
    });
});
