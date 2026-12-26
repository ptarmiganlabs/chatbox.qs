/**
 * Widening a selection to the whole conversations it touches.
 *
 * Selecting a participant narrows the conversation to their own lines. Reading the whole exchange back
 * means evaluating the object's cube under a different selection, and the message body is the user's
 * own measure — `Only([MsgText])` — into which no set expression can be injected without parsing it.
 * An alternate state is the only thing that re-evaluates somebody else's expressions at once.
 *
 * So: a **session** alternate state, one per object, which is never persisted and never appears in the
 * app layout's `qStateNames`, so nothing is written to the app and the selection bar never shows it;
 * a **session object** holding a copy of the object's cube read in that state; and a calculated
 * dimension appended to the copy that the engine drops the out-of-scope rows by.
 *
 * The object's own cube is never touched. A soft patch of it looked session-only and was not: in edit
 * mode the property panel round-trips the effective properties into the stored ones, and the gate was
 * saved with the object (GOTCHAS 44). A patched cube also reads in the alternate state, so the
 * object's own selections went there instead of into the app.
 *
 * Nothing is ever selected in the state. A selection there pushes an undo step, so Sense's back button
 * would undo the object's own bookkeeping and the reader could never step past it (GOTCHAS 42).
 *
 * Every call here answers rather than throwing: an engine that refuses leaves the object showing the
 * strict conversation, which is wrong only in being narrower than asked for, and says so.
 */
import { CONTEXT_GATE_CID, gateDimensionExpression } from './context-gate';

/** The session object's type, visible in engine logs. */
export const WIDENED_TYPE = 'chatbox-widened';

/** The type of the session object that looks for a state, likewise. */
export const STATE_PROBE_TYPE = 'chatbox-state-probe';

/**
 * The session states already made in this browsing context.
 *
 * A session alternate state belongs to the engine session, which outlives the component that asked
 * for it: nebula remounts a supernova for reasons of its own, and the state is still there when it
 * does. Asking twice is refused — "Invalid parameters", parameter "Used state name", code 8 — and a
 * refused engine call reaches the reader as Qlik Sense's own error dialog, whether or not the
 * promise was caught. So the asking is remembered here, outside any component, and done once.
 *
 * The engine session outlives the page too, and a reload empties this set: what it does not name is
 * looked for in the engine before it is asked for ({@link stateExists}).
 */
const statesMade = new Set();

/**
 * The session states already emptied, which are the ones ready to be read in.
 *
 * Made and emptied are remembered apart because they fail apart. A state that was created and then
 * could not be emptied must not be created again — that provokes exactly the refusal, and the error
 * dialog, that {@link statesMade} exists to avoid — but it must be emptied again, because a state
 * still holding the reader's selections is worse than no state at all (GOTCHAS 54).
 */
const statesEmptied = new Set();

/**
 * The asks still under way, by state name.
 *
 * A second ask for the same state joins the first. Each would otherwise find no state and make one,
 * and the slower of the two would be refused.
 */
const statesPending = new Map();

/** What each widened cube was made from, as text: how it is told that the object has changed since. */
const madeFrom = new WeakMap();

/**
 * Tell whether a refusal means the state is already there.
 *
 * The engine does not say so in words a caller can rely on: there is no dedicated error code, the
 * message is the generic "Invalid parameters", and only the parameter names what went wrong.
 *
 * @param {object} [error] - The engine's error.
 * @returns {boolean} True when the name is taken, which is the outcome asked for.
 */
export function stateAlreadyExists(error) {
    const text = `${error?.parameter ?? ''} ${error?.message ?? ''}`;
    if (/already/i.test(text)) return true;
    return error?.code === 8 && /state name/i.test(text);
}

/**
 * Name the session state for an object.
 *
 * One per object, so two chatboxes on a sheet never bound each other's cube — which is why the id is
 * encoded rather than cleaned. Stripping what a state name should not hold made `a-bc` and `ab-c` the
 * same state. Here a letter or digit stands for itself and every other UTF-16 unit becomes `_` and its
 * four hex digits, `_` included, so no two ids can come out alike. Units, not characters: a character
 * outside the basic plane is two of them, and its first alone is shared by its neighbours. Qlik's own
 * ids are letters and digits, and come out unchanged.
 *
 * @param {string} objectId - The object's id.
 * @returns {string} The state name.
 */
export function stateNameFor(objectId) {
    const id = String(objectId ?? '');
    if (id === '') return 'cqs_object';
    let encoded = '';
    for (let at = 0; at < id.length; at += 1) {
        const unit = id[at];
        encoded += /[A-Za-z0-9]/.test(unit)
            ? unit
            : `_${id.charCodeAt(at).toString(16).padStart(4, '0')}`;
    }
    return `cqs_${encoded}`;
}

/**
 * Build the dimension that bounds a widened cube.
 *
 * @param {object} gate - From `buildContextGate`.
 * @returns {?object} The dimension to append, or null when the gate has a problem.
 */
export function gateDimension(gate) {
    const expression = gateDimensionExpression(gate);
    if (expression === '') return null;
    return {
        qDef: {
            cId: CONTEXT_GATE_CID,
            qFieldDefs: [expression],
            qFieldLabels: [''],
            qSortCriterias: [{ qSortByLoadOrder: 1 }],
        },
        // The whole point: a row the gate answers null for never leaves the engine.
        qNullSuppression: true,
        qIncludeElemValue: false,
    };
}

/**
 * Tell whether the engine session already holds a state, without provoking a refusal.
 *
 * The app layout does not list session states, and asking for one that is there is refused. But an
 * object that names a state nobody made is read in the default one, without complaint, and
 * `StateName()` inside it says which state it really was: `$` for the default, the name itself when
 * the state exists (GOTCHAS 52).
 *
 * @param {object} request - What to look for.
 * @param {object} request.app - The app handle.
 * @param {string} request.name - The state's name.
 * @param {object} [request.logger] - Where a refusal is reported.
 * @returns {Promise<boolean>} True when the state is there; false when it is not, or nobody can say.
 */
export async function stateExists({ app, name, logger }) {
    let probe = null;
    try {
        probe = await app.createSessionObject({
            qInfo: { qType: STATE_PROBE_TYPE },
            qStateName: name,
            readIn: { qStringExpression: '=StateName()' },
        });
        const layout = await probe.getLayout();
        return layout?.readIn === name;
    } catch (error) {
        // Not knowing is no reason to give up: the state is asked for, as if it were not there.
        logger?.warn?.('whole conversations: could not look for the session state:', error);
        return false;
    } finally {
        await releaseWidened({ app, object: probe, logger });
    }
}

/**
 * Make the object's session alternate state ready to be read in: there, and empty.
 *
 * Made once per engine session, emptied once per page load.
 *
 * @param {object} request - What to create it on.
 * @param {object} request.app - The app handle.
 * @param {string} request.objectId - The object's id.
 * @param {object} [request.logger] - Where a refusal is reported.
 * @returns {Promise<?string>} The state's name, or null when the engine refused.
 */
export function ensureState({ app, objectId, logger }) {
    const name = stateNameFor(objectId);
    if (!statesPending.has(name)) {
        const asking = prepareState({ app, name, logger }).finally(() => {
            // Only its own entry: the states may have been forgotten, and asked for again, since.
            if (statesPending.get(name) === asking) statesPending.delete(name);
        });
        statesPending.set(name, asking);
    }
    return statesPending.get(name);
}

/**
 * Do the work of {@link ensureState}, for one ask at a time.
 *
 * @param {object} request - What to create it on.
 * @param {object} request.app - The app handle.
 * @param {string} request.name - The state's name.
 * @param {object} [request.logger] - Where a refusal is reported.
 * @returns {Promise<?string>} The state's name, or null when the engine refused.
 */
async function prepareState({ app, name, logger }) {
    if (statesEmptied.has(name)) return name;
    if (!statesMade.has(name)) {
        if (!(await stateExists({ app, name, logger }))) {
            try {
                await app.addSessionAlternateState(name);
            } catch (error) {
                // The name being taken is the outcome asked for, however the engine phrases it. It
                // was looked for first, so this is another page on the same session getting there
                // in between, or an engine that would not say.
                if (!stateAlreadyExists(error)) {
                    logger?.warn?.(
                        'whole conversations: the engine refused a session state:',
                        error
                    );
                    return null;
                }
            }
        }
        // Remembered the moment the engine has it, before the emptying that may still fail: the
        // asking is what must not be repeated.
        statesMade.add(name);
    }
    // A new session alternate state is born holding the selections the default state has at that
    // moment — the whole point of the state is that it holds none. The object widens when the
    // reader asks, which is after they have selected, so without this the widened cube is an exact
    // copy of the strict one and the mode does nothing at all (GOTCHAS 54).
    //
    // Locked selections included: nothing is ever selected in this state, so no lock in it can be
    // the reader's, and one left behind would quietly keep its field narrowing.
    try {
        await app.clearAll(true, name);
    } catch (error) {
        logger?.warn?.('whole conversations: the session state could not be emptied:', error);
        return null;
    }
    statesEmptied.add(name);
    return name;
}

/**
 * Forget a state, so the next ask makes it again.
 *
 * For a state the engine no longer has: a session that was replaced took its session states with
 * it, and the memo would otherwise name one that is not there for the rest of the page's life.
 *
 * @param {?string} name - The state's name.
 * @returns {void}
 */
function forgetState(name) {
    if (!name) return;
    statesMade.delete(name);
    statesEmptied.delete(name);
}

/**
 * Forget which states were made, for tests that must start from nothing.
 *
 * @returns {void}
 */
export function forgetStates() {
    statesMade.clear();
    statesEmptied.clear();
    statesPending.clear();
}

/**
 * Build the definition of the widened cube.
 *
 * A copy of the cube the object stores, read in the alternate state, with the gate appended. The
 * object's own cube is not touched at all: it stays in the default state, so a click still selects
 * through the object's selection mode, the selection bar still shows what was selected, and nothing
 * the property panel writes back can carry any of this with it.
 *
 * @param {object} request - What to build it from.
 * @param {?object} request.cube - The object's stored `qHyperCubeDef`.
 * @param {?string} request.stateName - The session alternate state.
 * @param {object} request.gate - From `buildContextGate`.
 * @returns {?object} The session object's definition, or null when it cannot be built.
 */
export function widenedDefinition({ cube, stateName, gate }) {
    const dimension = gateDimension(gate);
    if (!cube || !dimension || !stateName) return null;
    // An object already read in an alternate state is left alone: the gate frees fields from the
    // default state, and widening relative to another one would answer a question nobody asked.
    if (typeof cube.qStateName === 'string' && cube.qStateName !== '') return null;
    return {
        qInfo: { qType: WIDENED_TYPE },
        qHyperCubeDef: {
            ...cube,
            qStateName: stateName,
            // Any gate an earlier build left in the object's own cube is dropped: one is enough,
            // and a stale one would gate against the wrong fields.
            qDimensions: [
                ...(cube.qDimensions ?? []).filter((d) => d?.qDef?.cId !== CONTEXT_GATE_CID),
                dimension,
            ],
        },
    };
}

/**
 * Create the widened cube beside the object, unless the one there is still what the object holds.
 *
 * A copy does not change when the object does: another measure, another dimension or a new badge would
 * not show until the copy was made again. No layout says that it was the properties that changed, and a
 * measure with a label looks the same in it whatever its expression, so the definitions are compared
 * (GOTCHAS 78).
 *
 * @param {object} request - What to create it from.
 * @param {object} request.app - The app handle.
 * @param {object} request.model - The object's model.
 * @param {?string} request.stateName - The session alternate state.
 * @param {object} request.gate - From `buildContextGate`.
 * @param {?object} [request.current] - The widened cube there is, if there is one.
 * @param {object} [request.logger] - Where a refusal is reported.
 * @returns {Promise<?object>} The session object: `current` where nothing has changed since it was made,
 *     and null when it could not be created.
 */
export async function createWidened({ app, model, stateName, gate, current = null, logger }) {
    try {
        // Effective, not stored: the time order is a soft patch in an app nobody can edit, and a
        // copy made from the stored cube would show the messages in the message id's order.
        const props = await model.getEffectiveProperties().catch((error) => {
            if (!current) throw error;
            logger?.warn?.(
                'whole conversations: could not look whether the object has changed:',
                error
            );
        });
        // Not knowing is no reason to let go of the cube there is.
        if (!props) return current;
        const definition = widenedDefinition({ cube: props.qHyperCubeDef, stateName, gate });
        // A decision of our own, not a refusal: the state is still there and still empty.
        if (!definition) return null;
        const text = JSON.stringify(definition);
        if (current && madeFrom.get(current) === text) return current;
        const object = await app.createSessionObject(definition);
        madeFrom.set(object, text);
        return object;
    } catch (error) {
        // The engine refused, so what it holds is no longer what the memo says it holds — the
        // likeliest reason being a session that was replaced, taking its session states with it.
        // Asked for again, the state is made and emptied again; that costs one extra pair of calls
        // on a path that has already failed, and is the only way back from a dead session.
        forgetState(stateName);
        logger?.warn?.('whole conversations: the widened cube could not be created:', error);
        return null;
    }
}

/**
 * Read what a widened cube holds now.
 *
 * Qlik's client answers with one and the same layout object for as long as the cube lives, and brings
 * that object up to date. The rows on the screen are told from the rows wanted by the layout they were
 * read for, and that would then never differ, so every answer becomes an object of its own (GOTCHAS 77).
 *
 * @param {object} object - The session object.
 * @returns {Promise<?object>} Its layout, or null when the engine gave none.
 */
export async function readWidened(object) {
    try {
        return { ...(await object.getLayout()) };
    } catch {
        return null;
    }
}

/**
 * Destroy a session object made here: a widened cube, or the probe that looked for a state.
 *
 * @param {object} request - What to release.
 * @param {object} request.app - The app handle.
 * @param {?object} request.object - The session object, or null.
 * @param {object} [request.logger] - Where a refusal is reported.
 * @returns {Promise<void>} Resolves once it is gone, whether or not the engine obliged.
 */
export async function releaseWidened({ app, object, logger }) {
    if (!object) return;
    try {
        await app.destroySessionObject(object.id);
    } catch (error) {
        logger?.warn?.('whole conversations: a session object could not be released:', error);
    }
}

/**
 * Take a gate out of an object's stored properties.
 *
 * Version 0.6.0 patched the cube while the sheet was being edited, and the property panel saved the
 * patch with the object: a dimension nobody added, which the positional role fallback then handed to
 * whichever role was missing. An object that carries one is repaired the next time it is edited,
 * which is the only time its properties may be written at all.
 *
 * @param {object} request - What to repair.
 * @param {object} request.model - The object's model.
 * @param {object} [request.logger] - Where a refusal is reported.
 * @returns {Promise<?boolean>} True when something was repaired, false when there was nothing to
 *     repair, and null when the properties could not be read or written — which is worth trying
 *     again, where the other two are not.
 */
export async function repairStoredGate({ model, logger }) {
    try {
        const props = await model.getProperties();
        const cube = props?.qHyperCubeDef;
        const dimensions = cube?.qDimensions ?? [];
        const kept = dimensions.filter((d) => d?.qDef?.cId !== CONTEXT_GATE_CID);
        const state = cube?.qStateName ?? '';
        if (kept.length === dimensions.length && state === '') return false;
        cube.qDimensions = kept;
        cube.qStateName = '';
        await model.setProperties(props);
        return true;
    } catch (error) {
        logger?.warn?.('whole conversations: could not repair the stored cube:', error);
        return null;
    }
}
