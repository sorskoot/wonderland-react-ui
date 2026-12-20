/**
 * Wonderland Editor plugin: React UI previews.
 *
 * Wonderland Editor does not run component code, so a React UI is invisible in the
 * scene view. This plugin captures every world-space UI of the packaged project
 * (`react-ui-workbench capture`, which renders the real UI with the real engine) and
 * adds a textured quad named `react-ui-preview` under each UI object, at the UI's
 * size and position, so it can be placed and scaled in the editor.
 *
 * `ReactUiBase` destroys `react-ui-preview` children when it starts, so the quads
 * never show at runtime. Their textures are still packaged while they exist: remove
 * the previews before a release build.
 */
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {EditorPlugin, data, tools, ui, workspace} from '@wonderlandengine/editor-api';

export const PREVIEW_NAME = 'react-ui-preview';
const OUT_DIR = join('cache', 'react-ui-previews');

export default class ReactUiPreviewPlugin extends EditorPlugin {
    constructor() {
        super();
        this.name = 'React UI Previews';
        this.status = 'Idle';
        this.busy = false;
        this.autoUpdate = false;
    }

    draw() {
        ui.text('Shows world-space React UIs in the scene view.');
        ui.text(`Status: ${this.status}`);
        ui.separator();
        if (this.busy) {
            ui.spinner();
            return;
        }
        if (ui.button('Update previews')) this.refresh();
        ui.sameLine();
        if (ui.button('Remove previews')) {
            const n = removePreviews();
            this.status = `Removed ${n} preview(s)`;
        }
        const auto = ui.checkbox('Update after packaging', this.autoUpdate);
        if (auto !== null) this.autoUpdate = auto;
    }

    postPackage() {
        if (this.autoUpdate && !this.busy) {
            /* After this hook returns; the package is complete then. */
            setTimeout(() => this.refresh({skipPackage: true}), 0);
        }
        return true;
    }

    async refresh({skipPackage = false} = {}) {
        this.busy = true;
        try {
            if (!skipPackage) {
                this.status = 'Packaging...';
                await tools.packageProject();
            }
            this.status = 'Rendering the UIs...';
            const {capture} = await import('../src/capture.mjs');
            const root = workspace.root;
            const result = await capture({
                root,
                deploy: workspace.deployPath,
                entry: applicationEntry(),
                stories: [],
                port: 0,
                host: '127.0.0.1',
                editorScheme: 'vscode',
                out: OUT_DIR,
            });
            this.status = 'Adding previews...';
            const added = await applyPreviews(join(root, OUT_DIR));
            this.status =
                `${added.length} preview(s) updated` +
                (result.errors.length ? `, ${result.errors.length} failed (see log)` : '');
        } catch (e) {
            console.error('[react-ui-previews]', e);
            this.status = `Failed: ${e.message ?? e}`;
        } finally {
            this.busy = false;
        }
    }
}

/** The project's application entry point, as the editor bundles it. */
function applicationEntry() {
    const entry = data.settings?.scripting?.application?.entryPoint;
    return entry && entry.length ? entry : 'js/index.js';
}

/** Object path as the runtime sees it: names from the scene root, joined by '/'. */
function objectPath(id) {
    const names = [];
    for (let o = data.objects[id]; o; o = o.parent ? data.objects[o.parent] : null) {
        names.unshift(o.name);
    }
    return names.join('/');
}

function objectIds() {
    return Object.keys(data.objects);
}

export function removePreviews() {
    let n = 0;
    for (const id of objectIds()) {
        if (data.objects[id]?.name === PREVIEW_NAME) {
            delete data.objects[id];
            ++n;
        }
    }
    return n;
}

function findByName(section, name) {
    for (const id of Object.keys(section)) {
        if (section[id]?.name === name) return id;
    }
    return null;
}

/** The plane primitive and the rotation that makes it face +Z, sized 1×1. */
function planeMesh() {
    const id = findByName(data.meshes, 'PrimitivePlane');
    if (!id) throw new Error('The project has no PrimitivePlane mesh');
    const b = new Float32Array(6);
    tools.computeMeshBounds(id, b);
    const size = [b[3] - b[0], b[4] - b[1], b[5] - b[2]];
    /* A plane in XY faces +Z already; one in XZ (facing +Y) turns 90° about X. */
    if (size[2] < 1e-6) {
        return {
            id,
            rotation: [0, 0, 0, 1],
            scaling: (w, h) => [w / size[0], h / size[1], 1],
        };
    }
    /* Scaling applies before the rotation, so the plane's depth axis takes the height. */
    return {
        id,
        rotation: [Math.SQRT1_2, 0, 0, Math.SQRT1_2],
        scaling: (w, h) => [w / size[0], 1, h / size[2]],
    };
}

/** The pipeline of the UI's textured panel material, else Flat Opaque Textured. */
function previewPipeline(uiObject) {
    for (const c of uiObject.components ?? []) {
        const props = c?.type ? c[c.type] : null;
        const mat = props?.panelMaterialTextured;
        if (mat && data.materials[mat]?.pipeline) return data.materials[mat].pipeline;
    }
    return findByName(data.pipelines, 'Flat Opaque Textured');
}

async function textureFor(file, path) {
    const stem = file.replace(/\.png$/i, '');
    let image = findByName(data.images, stem) ?? findByName(data.images, file);
    if (!image) {
        await tools.loadFile(path);
        image = findByName(data.images, stem) ?? findByName(data.images, file);
        if (!image) throw new Error(`Imported ${file}, but found no image for it`);
    }
    for (const id of Object.keys(data.textures)) {
        if (data.textures[id]?.image === image) return id;
    }
    const texture = data.textures.add();
    texture.name = stem;
    texture.image = image;
    return texture.resourceKey;
}

export async function applyPreviews(dir) {
    const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
    const byPath = new Map();
    for (const id of objectIds()) {
        if (data.objects[id]?.name !== PREVIEW_NAME) byPath.set(objectPath(id), id);
    }
    const plane = planeMesh();
    const added = [];

    for (const entry of manifest) {
        const uiId = byPath.get(entry.path);
        if (!uiId) {
            console.warn(
                `[react-ui-previews] No object at ${entry.path}; give UI objects unique names`
            );
            continue;
        }
        const texture = await textureFor(entry.file, join(dir, entry.file));

        /* One material per preview, named after the UI object. */
        const materialName = `${PREVIEW_NAME}:${entry.path}`;
        let materialId = findByName(data.materials, materialName);
        if (!materialId) {
            const m = data.materials.add();
            m.name = materialName;
            m.pipeline = previewPipeline(data.objects[uiId]);
            materialId = m.resourceKey;
        }
        const material = data.materials[materialId];
        if (material.Flat) {
            material.Flat.flatTexture = texture;
            material.Flat.color = [1, 1, 1, 1];
        }

        let previewId = objectIds().find(
            (id) =>
                data.objects[id]?.name === PREVIEW_NAME && data.objects[id].parent === uiId
        );
        const preview = previewId ? data.objects[previewId] : data.objects.add();
        if (!previewId) {
            preview.name = PREVIEW_NAME;
            preview.parent = uiId;
            preview.components[0].type = 'mesh';
            previewId = preview.resourceKey;
        }
        /* Slightly in front of the UI plane, like the UI's own first layer. */
        preview.translation = [entry.center[0], entry.center[1], 0.001];
        preview.rotation = plane.rotation;
        preview.scaling = plane.scaling(entry.size[0], entry.size[1]);
        const mesh = preview.components[0].mesh;
        mesh.mesh = plane.id;
        mesh.material = materialId;
        added.push(previewId);
    }
    return added;
}
