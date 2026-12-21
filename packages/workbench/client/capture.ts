/**
 * Capture mode (`react-ui-workbench capture`): renders the packaged scene as it is,
 * then photographs every world-space UI root head-on with an orthographic camera, on a
 * transparent background, and posts the PNGs with their size to the server. The
 * Wonderland Editor plugin shows them as stand-ins where the UIs are placed.
 */
import {
    MeshComponent,
    ProjectionType,
    TextComponent,
    ViewComponent,
    type Object3D,
    type WonderlandEngine,
} from '@wonderlandengine/api';
import {
    getLayoutRect,
    getRoots,
    type DevtoolsRoot,
} from '@wonderlandengine/react-ui/devtools';

/** Pixels per layout unit, limited so the larger side is at most MAX_SIZE. */
const PIXELS_PER_UNIT = 2;
const MAX_SIZE = 2048;
const WORLD_SPACE = 0;

/** Progress, for debugging capture in a browser (`serve --capture true`). */
const state = ((window as any).__capture = {step: 'start', roots: 0});

/** Wait for `n` rendered frames of the scene (or give up after a second each). */
const frames = (engine: WonderlandEngine, n: number) =>
    new Promise<void>((ok, fail) => {
        let timer = 0;
        const step = () => {
            clearTimeout(timer);
            if (--n <= 0) return ok();
            wait();
        };
        const wait = () => {
            engine.scene.onPostRender.once(step);
            timer = window.setTimeout(() => {
                engine.scene.onPostRender.remove(step);
                fail(new Error('The scene stopped rendering'));
            }, 5000);
        };
        wait();
    });

function objectPath(o: Object3D): string {
    const names: string[] = [];
    for (let c: Object3D | null = o; c; c = c.parent) names.unshift(c.name);
    return names.join('/');
}

function isUnder(o: Object3D, ancestor: Object3D) {
    for (let c: Object3D | null = o; c; c = c.parent) if (c.equals(ancestor)) return true;
    return false;
}

function allObjects(engine: WonderlandEngine): Object3D[] {
    const out: Object3D[] = [];
    const visit = (o: Object3D) => {
        out.push(o);
        o.children.forEach(visit);
    };
    engine.scene.children.forEach(visit);
    return out;
}

/** Wait until no root has a pending layout pass, for a few frames in a row. */
async function settle(engine: WonderlandEngine) {
    let calm = 0;
    for (let i = 0; i < 300 && calm < 10; ++i) {
        await frames(engine, 1);
        calm = getRoots().some((r) => r.needsUpdate) ? 0 : calm + 1;
    }
    /* Images and fonts load asynchronously. */
    await new Promise((ok) => setTimeout(ok, 500));
    await frames(engine, 3);
}

interface Prepared {
    path: string;
    pixels: [number, number];
    size: [number, number];
    center: [number, number];
    restore: () => void;
}

/**
 * Point an orthographic camera at one root, hide everything else and size the canvas
 * to the UI. The caller screenshots the canvas, then calls `restore()`.
 */
async function prepareRoot(
    engine: WonderlandEngine,
    root: DevtoolsRoot
): Promise<Prepared | null> {
    const canvas = engine.canvas as HTMLCanvasElement;
    const tree = root.ctx?.root;
    if (!tree) return null;
    const rect = getLayoutRect(tree);
    if (!(rect.width > 0 && rect.height > 0)) return null;

    /* Corners in world space, from the layout box and the root object's transform. */
    const [sx, sy] = root.scaling;
    const scale = root.object.getScalingWorld(new Float32Array(3));
    const corner = (x: number, y: number) => {
        const out = new Float32Array(3);
        root.object.transformPointWorld(out, [x * sx * scale[0], -y * sy * scale[1], 0]);
        return out;
    };
    const tl = corner(rect.x, rect.y);
    const tr = corner(rect.x + rect.width, rect.y);
    const bl = corner(rect.x, rect.y + rect.height);
    const sub = (a: Float32Array, b: Float32Array) => [
        a[0] - b[0],
        a[1] - b[1],
        a[2] - b[2],
    ];
    const len = (v: number[]) => Math.hypot(v[0], v[1], v[2]);
    const right = sub(tr, tl);
    const down = sub(bl, tl);
    const worldWidth = len(right);
    const worldHeight = len(down);
    /* Facing direction: the UI is drawn towards the root's +Z. */
    const n = [
        down[1] * right[2] - down[2] * right[1],
        down[2] * right[0] - down[0] * right[2],
        down[0] * right[1] - down[1] * right[0],
    ];
    const nl = len(n) || 1;
    const center = [0, 1, 2].map((i) => tl[i] + right[i] / 2 + down[i] / 2);
    const distance = Math.max(worldWidth, worldHeight);

    let w = rect.width * PIXELS_PER_UNIT;
    let h = rect.height * PIXELS_PER_UNIT;
    const fit = Math.min(1, MAX_SIZE / Math.max(w, h));
    w = Math.max(1, Math.round(w * fit));
    h = Math.max(1, Math.round(h * fit));

    /* Hide everything but this UI, and the sky; clear to transparent. */
    const hidden: (MeshComponent | TextComponent)[] = [];
    for (const o of allObjects(engine)) {
        if (isUnder(o, root.object)) continue;
        for (const c of [
            ...o.getComponents(MeshComponent),
            ...o.getComponents(TextComponent),
        ]) {
            if (!c.active) continue;
            c.active = false;
            hidden.push(c);
        }
    }
    const sky = engine.scene.skyMaterial;
    engine.scene.skyMaterial = null;
    engine.scene.clearColor = [0, 0, 0, 0];

    /* Borrow the active camera: adding a view component at runtime stops rendering. */
    const view = engine.scene.activeViews[0] as ViewComponent | undefined;
    if (!view) throw new Error('The scene has no active view');
    const camera = view.object;
    const saved = {
        position: camera.getPositionLocal(new Float32Array(3)),
        rotation: camera.getRotationLocal(new Float32Array(4)),
        projectionType: view.projectionType,
        extent: view.extent,
        near: view.near,
        far: view.far,
    };
    camera.setRotationWorld(root.object.getRotationWorld(new Float32Array(4)));
    camera.setPositionWorld(center.map((c, i) => c + (n[i] / nl) * distance));
    view.projectionType = ProjectionType.Orthographic;
    view.extent = worldWidth;
    view.near = distance * 0.01;
    view.far = distance * 3;

    const autoResize = engine.autoResizeCanvas;
    engine.autoResizeCanvas = false;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    engine.resize(w, h, 1);
    await frames(engine, 4);

    return {
        path: objectPath(root.object),
        pixels: [w, h],
        /* Size and center of the UI in the root object's local space (before its own
         * scaling), so the editor plugin can place a quad as the object's child. */
        size: [rect.width * sx, rect.height * sy],
        center: [(rect.x + rect.width / 2) * sx, -(rect.y + rect.height / 2) * sy],
        restore() {
            camera.setPositionLocal(saved.position);
            camera.setRotationLocal(saved.rotation);
            view.projectionType = saved.projectionType;
            view.extent = saved.extent;
            view.near = saved.near;
            view.far = saved.far;
            hidden.forEach((c) => (c.active = true));
            engine.scene.skyMaterial = sky;
            engine.autoResizeCanvas = autoResize;
            canvas.style.width = '';
            canvas.style.height = '';
        },
    };
}

/**
 * Capture API, driven by src/capture.mjs: `roots()` lists the world-space roots,
 * `prepare(i)` sets one up for a canvas screenshot, `restore()` undoes it.
 */
function exposeApi(engine: WonderlandEngine) {
    let prepared: Prepared | null = null;
    const worldRoots = () => getRoots().filter((r) => r.space === WORLD_SPACE);
    (window as any).__captureApi = {
        roots: () => worldRoots().map((r) => objectPath(r.object)),
        async prepare(i: number) {
            prepared?.restore();
            prepared = await prepareRoot(engine, worldRoots()[i]);
            if (!prepared) return null;
            const {restore, ...meta} = prepared;
            return meta;
        },
        restore() {
            prepared?.restore();
            prepared = null;
        },
        alpha: () => hasAlpha(engine),
    };
}

function hasAlpha(engine: WonderlandEngine) {
    const gl = (engine.canvas as HTMLCanvasElement).getContext('webgl2');
    return gl?.getContextAttributes()?.alpha ?? false;
}

/** Entry for capture mode: wait for the scene and its UI roots, then expose the API. */
export async function startCapture() {
    /* No inspector in capture mode: give the stage the whole page, on a transparent
     * background. */
    document.getElementById('wb')?.setAttribute('style', 'display:block');
    for (const id of [
        'wb-stories',
        'wb-inspector',
        'wb-toolbar',
        'wb-status',
        'wb-overlay',
    ]) {
        document.getElementById(id)?.remove();
    }
    document.getElementById('wb-stage')?.setAttribute('style', 'width:100vw;height:100vh');
    document.getElementById('wb-stage-scroll')?.setAttribute('style', 'background:none');
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';

    const deadline = performance.now() + 30_000;
    let engine: WonderlandEngine | undefined;
    while (performance.now() < deadline) {
        engine = (window as any).WL;
        if (engine && getRoots().length > 0) break;
        await new Promise((ok) => setTimeout(ok, 100));
    }
    if (!engine) {
        state.step = 'error: the engine did not start';
        return;
    }
    /* Headless (software WebGL), Wonderland shows its loading screen until the canvas
     * is resized once. */
    const canvas = engine.canvas as HTMLCanvasElement;
    engine.resize(canvas.clientWidth - 1, canvas.clientHeight, 1);
    await new Promise((ok) => setTimeout(ok, 50));
    engine.resize(canvas.clientWidth, canvas.clientHeight, 1);

    try {
        state.step = 'settle';
        await settle(engine);
        state.roots = getRoots().length;
        exposeApi(engine);
        state.step = 'ready';
    } catch (e) {
        state.step = `error: ${e}`;
    }
}
