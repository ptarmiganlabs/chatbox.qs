import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
    WIDENED_TYPE,
    createWidened,
    ensureState,
    forgetStates,
    gateDimension,
    releaseWidened,
    repairStoredGate,
    stateAlreadyExists,
    stateExists,
    stateNameFor,
    widenedDefinition,
} from '../../src/qix/whole-conversations';
import { buildContextGate } from '../../src/qix/context-gate';
import { CONTEXT_GATE_CID, ROLES } from '../../src/qix/column-map';

const onField = (name, col) => ({
    col,
    kind: 'dim',
    cId: `d_${name}`,
    label: name,
    info: { qGroupFieldDefs: [name] },
});
const gateOf = () =>
    buildContextGate({
        [ROLES.MESSAGE_ID]: onField('MsgId', 0),
        [ROLES.AUTHOR]: onField('Author', 1),
        [ROLES.THREAD]: onField('ThreadId', 2),
    });

/**
 * An engine session, as measured on Qlik Sense May 2026.
 *
 * Holds its states across page loads, refuses a name it already has, and reads an object naming a
 * state it does not have in the default one, without complaint.
 *
 * @param {string[]} [held] - The states it already holds.
 * @returns {object} The app handle, with `states` beside it.
 */
const engineSession = (held = []) => {
    const states = new Set(held);
    let made = 0;
    return {
        states,
        addSessionAlternateState: vi.fn(async (name) => {
            if (states.has(name)) {
                throw Object.assign(new Error('Invalid parameters'), {
                    code: 8,
                    parameter: 'Used state name',
                });
            }
            states.add(name);
            return {};
        }),
        clearAll: vi.fn().mockResolvedValue(),
        createSessionObject: vi.fn(async (def) => ({
            id: `probe${(made += 1)}`,
            getLayout: async () => ({ readIn: states.has(def.qStateName) ? def.qStateName : '$' }),
        })),
        destroySessionObject: vi.fn().mockResolvedValue(true),
    };
};

describe('stateNameFor', () => {
    it('names one state per object, so two chatboxes never bound each other', () => {
        expect(stateNameFor('AbCdEf')).toBe('cqs_AbCdEf');
        expect(stateNameFor('a-b-c')).toBe('cqs_a_002db_002dc');
        expect(stateNameFor('')).toBe('cqs_object');
        expect(stateNameFor(undefined)).toBe('cqs_object');
    });

    it('leaves an id of letters and digits alone, as Qlik writes its own', () => {
        expect(stateNameFor('pPPNjm')).toBe('cqs_pPPNjm');
    });

    it('never gives two ids the same name, which stripping did', () => {
        // Stripping what a state name should not hold made "a-bc" and "ab-c" one state, and two
        // chatboxes on a sheet would then have bounded each other's cube.
        const ids = ['a-bc', 'ab-c', 'abc', 'a_bc', 'a_002dbc', 'a😀bc', 'a😁bc'];
        const names = ids.map(stateNameFor);
        expect(new Set(names).size).toBe(ids.length);
    });
});

describe('gateDimension', () => {
    it('suppresses its nulls, which is what drops the rows that do not belong', () => {
        const dimension = gateDimension(gateOf());
        expect(dimension.qNullSuppression).toBe(true);
        expect(dimension.qDef.cId).toBe(CONTEXT_GATE_CID);
        expect(dimension.qDef.qFieldDefs[0]).toMatch(/^=Aggr\(/);
    });

    it('builds nothing for a gate that cannot be built', () => {
        expect(gateDimension(buildContextGate({}))).toBeNull();
    });
});

describe('ensureState', () => {
    beforeEach(() => {
        forgetStates();
    });

    it('creates the session state and answers its name', async () => {
        const app = {
            addSessionAlternateState: vi.fn().mockResolvedValue({}),
            clearAll: vi.fn().mockResolvedValue(),
        };
        expect(await ensureState({ app, objectId: 'xy' })).toBe('cqs_xy');
        expect(app.addSessionAlternateState).toHaveBeenCalledWith('cqs_xy');
    });

    it('takes a state that is already there as success: it outlives one render', async () => {
        const app = {
            addSessionAlternateState: vi.fn().mockRejectedValue(new Error('already exists')),
            clearAll: vi.fn().mockResolvedValue(),
        };
        expect(await ensureState({ app, objectId: 'xy' })).toBe('cqs_xy');
    });

    it('answers null when the engine refuses, and says so once', async () => {
        const warn = vi.fn();
        const app = {
            addSessionAlternateState: vi
                .fn()
                .mockRejectedValue(Object.assign(new Error('nope'), { code: 1 })),
        };
        expect(await ensureState({ app, objectId: 'xy', logger: { warn } })).toBeNull();
        expect(warn).toHaveBeenCalled();
    });
});

describe('widenedDefinition', () => {
    const cube = () => ({
        qStateName: '',
        qDimensions: [{ qDef: { cId: 'd_msgid' } }, { qDef: { cId: 'd_author' } }],
        qMeasures: [{ qDef: { cId: 'm_text' } }],
        qInitialDataFetch: [{ qTop: 0, qLeft: 0, qWidth: 10, qHeight: 100 }],
    });

    it('copies the cube into the state and appends the gate, leaving the object alone', () => {
        // The object's own cube is never touched: it stays in the default state, so a click still
        // selects through the object's selection mode and the selection reaches the app.
        const def = widenedDefinition({ cube: cube(), stateName: 'cqs_xy', gate: gateOf() });
        expect(def.qHyperCubeDef.qStateName).toBe('cqs_xy');
        expect(def.qHyperCubeDef.qDimensions.map((d) => d.qDef.cId)).toEqual([
            'd_msgid',
            'd_author',
            CONTEXT_GATE_CID,
        ]);
        // Everything else the object was reading with comes along.
        expect(def.qHyperCubeDef.qMeasures).toHaveLength(1);
        expect(def.qHyperCubeDef.qInitialDataFetch).toHaveLength(1);
    });

    it('drops a gate an earlier build left in the object, rather than gating twice', () => {
        const stale = cube();
        stale.qDimensions.push({ qDef: { cId: CONTEXT_GATE_CID, qFieldDefs: ['=Aggr(old)'] } });
        const def = widenedDefinition({ cube: stale, stateName: 'cqs_xy', gate: gateOf() });
        const gates = def.qHyperCubeDef.qDimensions.filter((d) => d.qDef.cId === CONTEXT_GATE_CID);
        expect(gates).toHaveLength(1);
        expect(gates[0].qDef.qFieldDefs[0]).not.toBe('=Aggr(old)');
    });

    it('leaves an object that already reads in an alternate state alone', () => {
        // Freeing a field is relative to the default state; widening relative to another one would
        // answer a question nobody asked.
        const own = { ...cube(), qStateName: 'Comparison' };
        expect(widenedDefinition({ cube: own, stateName: 'cqs_xy', gate: gateOf() })).toBeNull();
    });

    it('builds nothing without a state, a cube or a gate', () => {
        expect(widenedDefinition({ cube: cube(), stateName: null, gate: gateOf() })).toBeNull();
        expect(widenedDefinition({ cube: null, stateName: 'cqs_xy', gate: gateOf() })).toBeNull();
        expect(
            widenedDefinition({ cube: cube(), stateName: 'cqs_xy', gate: buildContextGate({}) })
        ).toBeNull();
    });
});

describe('createWidened and releaseWidened', () => {
    it('reads the effective cube, so the session sort order comes along', async () => {
        // The time order is a soft patch in an app nobody can edit; a copy of the stored cube would
        // show the messages in the message id's order instead.
        const model = {
            getEffectiveProperties: vi.fn().mockResolvedValue({
                qHyperCubeDef: { qDimensions: [{ qDef: { cId: 'd_msgid' } }], qMeasures: [] },
            }),
        };
        const app = { createSessionObject: vi.fn().mockResolvedValue({ id: 'w1' }) };
        const object = await createWidened({ app, model, stateName: 'cqs_xy', gate: gateOf() });
        expect(object).toEqual({ id: 'w1' });
        expect(model.getEffectiveProperties).toHaveBeenCalled();
    });

    it('answers null when the engine refuses, and says so', async () => {
        const warn = vi.fn();
        const model = { getEffectiveProperties: vi.fn().mockRejectedValue(new Error('no')) };
        const app = { createSessionObject: vi.fn() };
        expect(
            await createWidened({
                app,
                model,
                stateName: 'cqs_xy',
                gate: gateOf(),
                logger: { warn },
            })
        ).toBeNull();
        expect(warn).toHaveBeenCalled();
    });

    describe('when there is a widened cube already', () => {
        /** An object with a cube that a test may change, and an app that makes another cube each time. */
        const changing = () => {
            const cube = {
                qDimensions: [{ qDef: { cId: 'd_msgid', qFieldDefs: ['MsgId'] } }],
                qMeasures: [{ qDef: { cId: 'm_text', qDef: 'Only(Text)', qLabel: 'Message' } }],
            };
            let made = 0;
            const model = {
                getEffectiveProperties: vi.fn(async () => ({
                    qHyperCubeDef: structuredClone(cube),
                })),
            };
            const app = {
                createSessionObject: vi.fn(async () => ({ id: `w${(made += 1)}` })),
            };
            const logger = { warn: vi.fn() };
            const ask = (current, gate = gateOf()) =>
                createWidened({ app, model, stateName: 'cqs_xy', gate, current, logger });
            return { cube, model, app, logger, ask };
        };

        it('answers that one for as long as the object holds what it was made from', async () => {
            const { app, ask } = changing();
            const current = await ask(null);
            expect(await ask(current)).toBe(current);
            expect(await ask(current)).toBe(current);
            expect(app.createSessionObject).toHaveBeenCalledTimes(1);
        });

        it.each([
            [
                'the expression of a measure with a label',
                (cube) => (cube.qMeasures[0].qDef.qDef = 'Upper(Text)'),
            ],
            [
                'an attribute expression',
                (cube) => (cube.qDimensions[0].qAttributeExpressions = [{ qExpression: '=1' }]),
            ],
            [
                'the sort order',
                (cube) => (cube.qDimensions[0].qDef.qSortCriterias = [{ qSortByExpression: 1 }]),
            ],
        ])('makes another when %s has changed', async (_what, change) => {
            const { cube, ask } = changing();
            const current = await ask(null);
            change(cube);
            const next = await ask(current);
            expect(next).toEqual({ id: 'w2' });
            // And that one is what the object holds now.
            expect(await ask(next)).toBe(next);
        });

        it('makes another when the scope has changed', async () => {
            const { ask } = changing();
            const current = await ask(null);
            const byThread = buildContextGate({
                [ROLES.MESSAGE_ID]: onField('MsgId', 0),
                [ROLES.THREAD]: onField('Channel', 2),
            });
            expect(await ask(current, byThread)).toEqual({ id: 'w2' });
        });

        it('keeps that one when the object cannot be asked, and the state it reads in', async () => {
            forgetStates();
            const { model, app, logger, ask } = changing();
            Object.assign(app, {
                addSessionAlternateState: vi.fn().mockResolvedValue({}),
                clearAll: vi.fn().mockResolvedValue(),
            });
            await ensureState({ app, objectId: 'xy' });
            const current = await ask(null);
            model.getEffectiveProperties.mockRejectedValueOnce(new Error('Request aborted'));
            expect(await ask(current)).toBe(current);
            expect(logger.warn).toHaveBeenCalled();
            await ensureState({ app, objectId: 'xy' });
            expect(app.addSessionAlternateState).toHaveBeenCalledTimes(1);
        });
    });

    it('destroys the cube it made, and shrugs off one that was never made', async () => {
        const app = { destroySessionObject: vi.fn().mockResolvedValue(true) };
        await releaseWidened({ app, object: { id: 'w1' } });
        expect(app.destroySessionObject).toHaveBeenCalledWith('w1');
        await releaseWidened({ app, object: null });
        expect(app.destroySessionObject).toHaveBeenCalledTimes(1);
    });
});

describe('repairStoredGate', () => {
    it('takes a gate 0.6.0 saved with the object back out, and the state with it', async () => {
        const props = {
            qHyperCubeDef: {
                qStateName: 'cqs_pPPN',
                qDimensions: [
                    { qDef: { cId: 'd_msgid' } },
                    { qDef: { cId: 'd_author' } },
                    { qDef: { cId: CONTEXT_GATE_CID } },
                ],
            },
        };
        const model = {
            getProperties: vi.fn().mockResolvedValue(props),
            setProperties: vi.fn().mockResolvedValue(undefined),
        };
        expect(await repairStoredGate({ model })).toBe(true);
        const written = model.setProperties.mock.calls[0][0];
        expect(written.qHyperCubeDef.qDimensions.map((d) => d.qDef.cId)).toEqual([
            'd_msgid',
            'd_author',
        ]);
        expect(written.qHyperCubeDef.qStateName).toBe('');
    });

    it('writes nothing to an object that was never damaged', async () => {
        const model = {
            getProperties: vi.fn().mockResolvedValue({
                qHyperCubeDef: { qStateName: '', qDimensions: [{ qDef: { cId: 'd_msgid' } }] },
            }),
            setProperties: vi.fn(),
        };
        expect(await repairStoredGate({ model })).toBe(false);
        expect(model.setProperties).not.toHaveBeenCalled();
    });

    it('says when the engine refused, rather than throwing into the render', async () => {
        const warn = vi.fn();
        const model = { getProperties: vi.fn().mockRejectedValue(new Error('no')) };
        // Null, not false: false means there was nothing to repair, and is not worth asking again.
        expect(await repairStoredGate({ model, logger: { warn } })).toBeNull();
        expect(warn).toHaveBeenCalled();
    });

    it('answers null too when the repaired properties could not be written', async () => {
        const model = {
            getProperties: vi.fn().mockResolvedValue({
                qHyperCubeDef: {
                    qStateName: '',
                    qDimensions: [{ qDef: { cId: CONTEXT_GATE_CID } }],
                },
            }),
            setProperties: vi.fn().mockRejectedValue(new Error('read only')),
        };
        expect(await repairStoredGate({ model, logger: { warn: vi.fn() } })).toBeNull();
    });
});

describe('asking for the session state', () => {
    beforeEach(() => {
        forgetStates();
    });

    it('asks once per browsing context, however often a component remounts', async () => {
        // The state belongs to the engine session, which outlives the component: nebula remounts a
        // supernova for reasons of its own, and asking again is refused.
        const app = {
            addSessionAlternateState: vi.fn().mockResolvedValue({}),
            clearAll: vi.fn().mockResolvedValue(),
        };
        expect(await ensureState({ app, objectId: 'xy' })).toBe('cqs_xy');
        expect(await ensureState({ app, objectId: 'xy' })).toBe('cqs_xy');
        expect(app.addSessionAlternateState).toHaveBeenCalledTimes(1);
    });

    it('reads the engine’s "name is taken" for what it is', async () => {
        // Measured on Qlik Sense May 2026: no dedicated code, the generic message "Invalid
        // parameters", and only the parameter says what was wrong.
        const taken = Object.assign(new Error('Invalid parameters'), {
            code: 8,
            parameter: 'Used state name',
        });
        const app = {
            addSessionAlternateState: vi.fn().mockRejectedValue(taken),
            clearAll: vi.fn().mockResolvedValue(),
        };
        expect(await ensureState({ app, objectId: 'xy' })).toBe('cqs_xy');
        // And it is remembered, so the refusal is not provoked a second time.
        expect(await ensureState({ app, objectId: 'xy' })).toBe('cqs_xy');
        expect(app.addSessionAlternateState).toHaveBeenCalledTimes(1);
    });

    it('still gives up on a refusal that is not about the name', async () => {
        const warn = vi.fn();
        const app = {
            addSessionAlternateState: vi
                .fn()
                .mockRejectedValue(Object.assign(new Error('Access denied'), { code: 3 })),
        };
        expect(await ensureState({ app, objectId: 'xy', logger: { warn } })).toBeNull();
        expect(warn).toHaveBeenCalled();
    });
});

describe('stateAlreadyExists', () => {
    it('recognises the taken name in either phrasing', () => {
        expect(stateAlreadyExists({ code: 8, parameter: 'Used state name' })).toBe(true);
        expect(stateAlreadyExists({ message: 'State already exists' })).toBe(true);
    });

    it('does not mistake another refusal for it', () => {
        expect(stateAlreadyExists({ code: 3, message: 'Access denied' })).toBe(false);
        expect(stateAlreadyExists({ code: 8, parameter: 'Invalid handle' })).toBe(false);
        expect(stateAlreadyExists(null)).toBe(false);
    });
});

describe('the state is empty when it is used', () => {
    beforeEach(() => {
        forgetStates();
    });

    it('empties the state it just made, because a new one is born holding the selections', async () => {
        // Measured on Qlik Sense May 2026: AddSessionAlternateState copies the default state's
        // selections as they stand. The object widens when the reader asks, which is after they
        // have selected, so without this the widened cube is an exact copy of the strict one.
        const app = {
            addSessionAlternateState: vi.fn().mockResolvedValue({}),
            clearAll: vi.fn().mockResolvedValue(),
        };
        expect(await ensureState({ app, objectId: 'xy' })).toBe('cqs_xy');
        expect(app.clearAll).toHaveBeenCalledWith(true, 'cqs_xy');
    });

    it('empties a state another mount left behind, whose selections nobody knows', async () => {
        const app = {
            addSessionAlternateState: vi.fn().mockRejectedValue(
                Object.assign(new Error('Invalid parameters'), {
                    code: 8,
                    parameter: 'Used state name',
                })
            ),
            clearAll: vi.fn().mockResolvedValue(),
        };
        expect(await ensureState({ app, objectId: 'xy' })).toBe('cqs_xy');
        expect(app.clearAll).toHaveBeenCalledWith(true, 'cqs_xy');
    });

    it('gives up rather than widening against a state it could not empty', async () => {
        // A cube read in a state holding the reader's own selections is the strict conversation
        // wearing the widened one's clothes: the summary would claim context that is not there.
        const warn = vi.fn();
        const app = {
            addSessionAlternateState: vi.fn().mockResolvedValue({}),
            clearAll: vi.fn().mockRejectedValue(new Error('no')),
        };
        expect(await ensureState({ app, objectId: 'xy', logger: { warn } })).toBeNull();
        expect(warn).toHaveBeenCalled();
    });

    it('does not empty it again on a later ask in the same context', async () => {
        const app = {
            addSessionAlternateState: vi.fn().mockResolvedValue({}),
            clearAll: vi.fn().mockResolvedValue(),
        };
        await ensureState({ app, objectId: 'xy' });
        await ensureState({ app, objectId: 'xy' });
        expect(app.clearAll).toHaveBeenCalledTimes(1);
    });

    it('empties again what it could not empty, without asking for the state twice', async () => {
        // Made and emptied fail apart. Asking again for a state the engine already has provokes
        // the refusal — and Qlik Sense's own error dialog — that remembering the ask exists to
        // avoid; leaving it unemptied makes the strict conversation wear the widened one's clothes.
        const app = {
            addSessionAlternateState: vi.fn().mockResolvedValue({}),
            clearAll: vi.fn().mockRejectedValueOnce(new Error('no')).mockResolvedValue(),
        };
        expect(await ensureState({ app, objectId: 'xy', logger: { warn: vi.fn() } })).toBeNull();
        expect(await ensureState({ app, objectId: 'xy' })).toBe('cqs_xy');
        expect(app.addSessionAlternateState).toHaveBeenCalledTimes(1);
        expect(app.clearAll).toHaveBeenCalledTimes(2);
    });
});

describe('a state the engine no longer has', () => {
    beforeEach(() => {
        forgetStates();
    });

    it('is made again after the engine refuses the cube, so a replaced session recovers', async () => {
        // Session alternate states die with the session. A memo naming one the engine does not
        // have would leave the mode dead for the rest of the page's life, and a cube whose
        // qStateName names a state nobody made is accepted without complaint (GOTCHAS 52).
        const app = {
            addSessionAlternateState: vi.fn().mockResolvedValue({}),
            clearAll: vi.fn().mockResolvedValue(),
            createSessionObject: vi.fn().mockRejectedValue(new Error('no such state')),
        };
        const model = {
            getEffectiveProperties: vi
                .fn()
                .mockResolvedValue({ qHyperCubeDef: { qStateName: '' } }),
        };
        const stateName = await ensureState({ app, objectId: 'xy' });
        expect(
            await createWidened({
                app,
                model,
                stateName,
                gate: gateOf(),
                logger: { warn: vi.fn() },
            })
        ).toBeNull();

        await ensureState({ app, objectId: 'xy' });
        expect(app.addSessionAlternateState).toHaveBeenCalledTimes(2);
        expect(app.clearAll).toHaveBeenCalledTimes(2);
    });

    it('is left alone when the cube was refused by us rather than by the engine', async () => {
        // An object already reading in an alternate state is a decision of our own: the session
        // state is still there and still empty, and making it again would cost an undo step.
        const app = {
            addSessionAlternateState: vi.fn().mockResolvedValue({}),
            clearAll: vi.fn().mockResolvedValue(),
            createSessionObject: vi.fn(),
        };
        const model = {
            getEffectiveProperties: vi
                .fn()
                .mockResolvedValue({ qHyperCubeDef: { qStateName: 'Comparison' } }),
        };
        const stateName = await ensureState({ app, objectId: 'xy' });
        expect(await createWidened({ app, model, stateName, gate: gateOf() })).toBeNull();
        // The probe that looked for the state is all that was created.
        const types = app.createSessionObject.mock.calls.map(([def]) => def.qInfo.qType);
        expect(types).not.toContain(WIDENED_TYPE);

        await ensureState({ app, objectId: 'xy' });
        expect(app.addSessionAlternateState).toHaveBeenCalledTimes(1);
        expect(app.clearAll).toHaveBeenCalledTimes(1);
    });
});

describe('a state the engine still holds after the page was reloaded', () => {
    beforeEach(() => {
        forgetStates();
    });

    it('is found rather than asked for, because the refusal is an error dialog', async () => {
        const app = engineSession();
        expect(await ensureState({ app, objectId: 'xy' })).toBe('cqs_xy');
        expect(app.addSessionAlternateState).toHaveBeenCalledTimes(1);

        // A reload: the page remembers nothing, the engine session remembers the state.
        forgetStates();
        expect(await ensureState({ app, objectId: 'xy' })).toBe('cqs_xy');
        expect(app.addSessionAlternateState).toHaveBeenCalledTimes(1);
        // Whatever it holds by now is not known here, so it is emptied again (GOTCHAS 54).
        expect(app.clearAll).toHaveBeenCalledTimes(2);
    });

    it('is made when the engine does not have it, though another object has one', async () => {
        const app = engineSession(['cqs_other']);
        expect(await ensureState({ app, objectId: 'xy' })).toBe('cqs_xy');
        expect(app.addSessionAlternateState).toHaveBeenCalledWith('cqs_xy');
    });

    it('is looked for with an object that does not stay behind', async () => {
        const app = engineSession(['cqs_xy']);
        expect(await stateExists({ app, name: 'cqs_xy' })).toBe(true);
        expect(await stateExists({ app, name: 'cqs_zz' })).toBe(false);
        expect(app.createSessionObject.mock.calls[0][0]).toMatchObject({
            qStateName: 'cqs_xy',
            readIn: { qStringExpression: '=StateName()' },
        });
        expect(app.destroySessionObject.mock.calls).toEqual([['probe1'], ['probe2']]);
    });

    it('is asked for when the engine would not say, and the probe is still released', async () => {
        const app = engineSession();
        app.createSessionObject.mockResolvedValue({
            id: 'probe',
            getLayout: vi.fn().mockRejectedValue(new Error('aborted')),
        });
        const warn = vi.fn();
        expect(await ensureState({ app, objectId: 'xy', logger: { warn } })).toBe('cqs_xy');
        expect(app.addSessionAlternateState).toHaveBeenCalledTimes(1);
        expect(app.destroySessionObject).toHaveBeenCalledWith('probe');
        expect(warn).toHaveBeenCalled();
    });

    it('is made once when two asks overlap, where the second would have been refused', async () => {
        const app = engineSession();
        const names = await Promise.all([
            ensureState({ app, objectId: 'xy' }),
            ensureState({ app, objectId: 'xy' }),
        ]);
        expect(names).toEqual(['cqs_xy', 'cqs_xy']);
        expect(app.addSessionAlternateState).toHaveBeenCalledTimes(1);
        expect(app.clearAll).toHaveBeenCalledTimes(1);
    });
});
