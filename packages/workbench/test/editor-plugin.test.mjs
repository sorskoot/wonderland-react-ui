import {beforeEach, describe, expect, it, vi} from 'vitest';

/* A minimal stand-in for the editor's data: sections with add(), and components that
 * appear when an index is first used, like the editor's. */
const data = {objects: {}};
let nextKey = 1;

function components() {
    const list = [];
    return new Proxy(list, {
        get(target, key) {
            if (typeof key === 'string' && /^\d+$/.test(key) && !(key in target)) {
                target[key] = {type: null, mesh: {mesh: null, material: null}};
            }
            return target[key];
        },
    });
}

function addObject(props = {}) {
    const key = String(nextKey++);
    const o = {
        name: 'object',
        parent: null,
        translation: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        scaling: [1, 1, 1],
        components: components(),
        resourceKey: key,
        ...props,
    };
    data.objects[key] = o;
    return o;
}
Object.defineProperty(data.objects, 'add', {value: () => addObject()});

vi.mock('@wonderlandengine/editor-api', () => ({
    EditorPlugin: class {},
    data,
    tools: {},
    ui: {},
    workspace: {},
}));

const {
    default: Plugin,
    stripPreviews,
    restorePreviews,
} = await import('../editor-plugin/index.mjs');

function previews() {
    return Object.values(data.objects).filter((o) => o.name === 'react-ui-preview');
}

describe('preview stripping', () => {
    let ui;
    beforeEach(() => {
        for (const k of Object.keys(data.objects)) delete data.objects[k];
        ui = addObject({name: 'Door note'});
        const p = addObject({
            name: 'react-ui-preview',
            parent: ui.resourceKey,
            translation: [1, -2, 0.001],
            scaling: [3, 4, 1],
        });
        p.components[0].type = 'mesh';
        p.components[0].mesh.mesh = 'plane';
        p.components[0].mesh.material = 'mat';
    });

    it('removes previews and recreates them as they were', () => {
        const snapshots = stripPreviews();
        expect(previews()).toHaveLength(0);
        expect(data.objects[ui.resourceKey]).toBeDefined();

        expect(restorePreviews(snapshots)).toBe(0);
        const [p] = previews();
        expect(p.parent).toBe(ui.resourceKey);
        expect(p.translation).toEqual([1, -2, 0.001]);
        expect(p.scaling).toEqual([3, 4, 1]);
        expect(p.components[0].type).toBe('mesh');
        expect(p.components[0].mesh).toEqual({mesh: 'plane', material: 'mat'});
    });

    it('skips previews whose UI object was deleted meanwhile', () => {
        const snapshots = stripPreviews();
        delete data.objects[ui.resourceKey];
        expect(restorePreviews(snapshots)).toBe(1);
        expect(previews()).toHaveLength(0);
    });

    it('strips in prePackage and restores in postPackage', () => {
        const plugin = new Plugin();
        expect(plugin.prePackage()).toBe(true);
        expect(previews()).toHaveLength(0);
        expect(plugin.postPackage()).toBe(true);
        expect(previews()).toHaveLength(1);
        expect(plugin.stripped).toBeNull();
    });

    it('leaves previews in place with stripping turned off', () => {
        const plugin = new Plugin();
        plugin.stripOnPackage = false;
        plugin.prePackage();
        expect(previews()).toHaveLength(1);
        plugin.postPackage();
        expect(previews()).toHaveLength(1);
    });
});
