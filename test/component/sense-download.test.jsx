import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { __DO_NOT_USE__ as nebula } from '@nebula.js/stardust';
import supernova from '../../src/index';
import { deferred } from '../fakes/engine';

/**
 * What Sense photographs for its own downloads: a new drawing of the object from a snapshot of its layout, as soon as
 * the promise that nebula returned for it has settled.
 *
 * So the object is drawn by nebula itself here, with the calls that Sense's client makes. Where React stands in for
 * nebula (test/helpers/object-host.jsx) there is no such promise.
 */
const MESSAGES = ['Hello', 'Here it is: ![The invoice](https://example.com/invoice.png)'];
const ROWS = MESSAGES.map((text, i) => [
    { qText: String(i + 1), qNum: i + 1, qElemNumber: i },
    { qText: 'Ada', qElemNumber: 0, qState: 'O' },
    { qText: 'T1', qElemNumber: 0, qState: 'O' },
    { qText: text, qNum: 'NaN' },
    { qText: '1', qNum: 1 },
]);
const LAYOUT = {
    qInfo: { qId: 'obj' },
    qHyperCube: {
        qSize: { qcx: 5, qcy: ROWS.length },
        qDimensionInfo: [
            { cId: 'd_msgid', qGroupFieldDefs: ['MsgId'] },
            { cId: 'd_author', qGroupFieldDefs: ['Author'] },
            { cId: 'd_thread', qGroupFieldDefs: ['Thread'] },
        ],
        qMeasureInfo: [{ cId: 'm_text' }, { cId: 'm_dupcheck' }],
        qDataPages: [
            { qArea: { qTop: 0, qLeft: 0, qWidth: 5, qHeight: ROWS.length }, qMatrix: ROWS },
        ],
    },
    // Every row drawn: jsdom lays nothing out for the virtualizer to work from.
    chatbox: { virtualize: false, dateSeparators: false, bodyFormat: 'markdown' },
};
const copyOf = (layout) => JSON.parse(JSON.stringify(layout));

/** What a model can do on a sheet. */
const ON_SHEET = {
    getProperties: async () => ({}),
    getEffectiveProperties: async () => ({ qHyperCubeDef: { qDimensions: [] } }),
    getHyperCubeData: async (_path, [area]) => [{ qArea: area, qMatrix: ROWS }],
};

/** Draw the object. `finished` is nebula's promise. */
function draw(layout, model = {}) {
    const element = document.createElement('div');
    document.body.append(element);
    const galaxy = {
        flags: { isEnabled: () => false },
        translator: { language: () => 'en-US', get: (id) => id },
    };
    const { component } = nebula.generator(supernova, galaxy).create({
        app: {},
        // Without a session, nebula does not hand the object its model.
        model: { session: {}, getLayout: async () => layout, on() {}, once() {}, ...model },
        selections: { isActive: () => false, on() {}, removeListener() {} },
        explicitResize: true,
    });
    component.created();
    component.mounted(element);
    const theme = { name: () => 'test', getStyle: () => undefined, getColorPickerColor: () => '' };
    const finished = component.render({ layout, context: { theme }, options: {} });
    return { component, element, finished };
}

/** The object on a sheet, and the layout Sense then draws its download from. */
async function takeSnapshot() {
    const { component, finished } = draw(copyOf(LAYOUT), ON_SHEET);
    await finished;
    const copy = await component.setSnapshotData(copyOf(LAYOUT));
    component.willUnmount();
    document.body.replaceChildren();
    return copyOf(copy);
}

let loading;
let decode;
beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
        ...{ top: 0, left: 0, bottom: 600, right: 900, width: 900, height: 600 },
    });
    vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function rects() {
        return [this.getBoundingClientRect()];
    });
    // jsdom has no pictures. This one loads when the test says so.
    loading = deferred();
    decode = vi.fn(() => loading.promise);
    HTMLImageElement.prototype.decode = decode;
});
afterEach(() => {
    delete HTMLImageElement.prototype.decode;
    vi.restoreAllMocks();
    document.body.replaceChildren();
});

describe("Sense's own downloads", () => {
    it('are made once the pictures that can be seen are there', async () => {
        const snapshot = await takeSnapshot();
        const { element, finished } = draw(snapshot);
        const photograph = vi.fn();
        finished.then(photograph);

        await vi.waitFor(() => expect(decode).toHaveBeenCalled());
        expect(element).toHaveTextContent('Hello');
        expect(element.querySelector('img')).toHaveAttribute('alt', 'The invoice');
        // Long enough for nebula to draw the object several times over.
        await new Promise((resolve) => setTimeout(resolve, 200));
        expect(photograph).not.toHaveBeenCalled();

        loading.resolve();
        await finished;
        expect(photograph).toHaveBeenCalled();
    });

    it('are the only thing that waits: an object on a sheet does not', async () => {
        const { element, finished } = draw(copyOf(LAYOUT), ON_SHEET);
        await finished;
        await vi.waitFor(() => expect(element.querySelector('img')).not.toBeNull());
        expect(decode).not.toHaveBeenCalled();
    });
});
