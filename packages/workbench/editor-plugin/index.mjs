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
 * never show at runtime. With "Strip previews from packages" (on by default) the plugin
 * also removes them while the editor packages and puts them back afterwards, so they
 * stay out of the package.
 */
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {EditorPlugin, data, tools, ui, workspace} from '@wonderlandengine/editor-api';
import {runCapture} from './run-capture.mjs';

export const PREVIEW_NAME = 'react-ui-preview';
const OUT_DIR = join('cache', 'react-ui-previews');

export default class ReactUiPreviewPlugin extends EditorPlugin {
    constructor() {
        super();
        this.name = 'React UI Previews';
        this.status = 'Idle';
        this.busy = false;
        this.autoUpdate = false;
        this.stripOnPackage = true;
        /** Previews removed for the package in progress, to restore afterwards. */
        this.stripped = null;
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
        const strip = ui.checkbox('Strip previews from packages', this.stripOnPackage);
        if (strip !== null) this.stripOnPackage = strip;
    }

    prePackage() {
        if (this.stripOnPackage) {
            /* Keeps previews a failed package (no postPackage) left stripped. */
            this.stripped = [...(this.stripped ?? []), ...stripPreviews()];
        }
        return true;
    }

    postPackage() {
        this.restoreStripped();
        if (this.autoUpdate && !this.busy) {
            /* After this hook returns; the package is complete then. */
            setTimeout(() => this.refresh({skipPackage: true}), 0);
        }
        return true;
    }

    /** Puts back the previews `prePackage` removed. */
    restoreStripped() {
        if (!this.stripped) return;
        const lost = restorePreviews(this.stripped);
        this.stripped = null;
        if (lost) {
            console.warn(
                `[react-ui-previews] ${lost} preview(s) not restored: their UI object is gone`
            );
        }
    }

    async refresh({skipPackage = false} = {}) {
        this.busy = true;
        try {
            if (!skipPackage) {
                this.status = 'Packaging...';
                await editorJob(tools.packageProject(), 'Packaging');
            }
            this.status = 'Rendering the UIs...';
            const root = workspace.root;
            const failed = await runCapture(
                [
                    '--root',
                    root,
                    '--deploy',
                    workspace.deployPath,
                    '--entry',
                    applicationEntry(),
                    '--out',
                    OUT_DIR,
                ],
                {cwd: root}
            );
            this.status = 'Adding previews...';
            const added = await applyPreviews(root, OUT_DIR);
            this.status =
                `${added.length} preview(s) updated` +
                (failed ? `, ${failed} failed (see log)` : '');
        } catch (e) {
            console.error('[react-ui-previews]', e);
            this.status = `Failed: ${e?.message ?? String(e)}`;
        } finally {
            /* If packaging failed, postPackage did not run. */
            this.restoreStripped();
            this.busy = false;
        }
    }
}

/**
 * Awaits an editor job. The editor API rejects failed jobs with no value; this gives
 * them a message instead (the editor logs the details).
 */
async function editorJob(promise, what) {
    try {
        await promise;
    } catch (e) {
        throw e instanceof Error ? e : new Error(`${what} failed; see the log above`);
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

/** Removes every preview; returns what `restorePreviews` needs to recreate them. */
export function stripPreviews() {
    const snapshots = [];
    for (const id of objectIds()) {
        const o = data.objects[id];
        if (o?.name !== PREVIEW_NAME) continue;
        const mesh = o.components?.[0]?.mesh;
        snapshots.push({
            parent: o.parent,
            translation: [...o.translation],
            rotation: [...o.rotation],
            scaling: [...o.scaling],
            mesh: mesh?.mesh ?? null,
            material: mesh?.material ?? null,
        });
        delete data.objects[id];
    }
    return snapshots;
}

/** Recreates stripped previews; returns how many lost their UI object meanwhile. */
export function restorePreviews(snapshots) {
    let lost = 0;
    for (const s of snapshots) {
        if (!s.parent || !data.objects[s.parent]) {
            ++lost;
            continue;
        }
        const o = data.objects.add();
        o.name = PREVIEW_NAME;
        o.parent = s.parent;
        o.translation = s.translation;
        o.rotation = s.rotation;
        o.scaling = s.scaling;
        o.components[0].type = 'mesh';
        o.components[0].mesh.mesh = s.mesh;
        o.components[0].mesh.material = s.material;
    }
    return lost;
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

/** Forward slashes, no leading './', lower case on Windows: to compare project paths. */
function normalizePath(p) {
    const n = p.replace(/\\/g, '/').replace(/^\.\//, '');
    return process.platform === 'win32' ? n.toLowerCase() : n;
}

/** The image imported from `relPath` (project-relative), found by its file link. */
function imageFor(relPath) {
    const want = normalizePath(relPath);
    for (const id of Object.keys(data.images)) {
        const file = data.images[id]?.link?.file;
        if (file && normalizePath(file) === want) return id;
    }
    return null;
}

/**
 * The texture for the PNG at `relPath`, importing it if needed. `tools.loadFile` takes
 * a path relative to the project root (it prefixes the root to whatever it gets).
 */
async function textureFor(file, relPath) {
    const stem = file.replace(/\.png$/i, '');
    let image = imageFor(relPath);
    if (!image) {
        await editorJob(
            tools.loadFile(relPath.replace(/\\/g, '/')),
            `Importing ${relPath}`
        );
        image = imageFor(relPath) ?? findByName(data.images, stem);
        if (!image) throw new Error(`Imported ${relPath}, but found no image for it`);
    }
    for (const id of Object.keys(data.textures)) {
        if (data.textures[id]?.image === image) return id;
    }
    const texture = data.textures.add();
    texture.name = stem;
    texture.image = image;
    return texture.resourceKey;
}

/** Applies the capture in `dir` (relative to the project `root`) to the scene. */
export async function applyPreviews(root, dir) {
    const manifest = JSON.parse(await readFile(join(root, dir, 'manifest.json'), 'utf8'));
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
