import {expect, test, type Page} from '@playwright/test';
import {openScenario} from './scenario';
import type {DepthProbe} from './scenarios/depth';
import {readScene} from './scene';

declare global {
    interface Window {
        depthProbe: DepthProbe;
    }
}

test.beforeEach(({}, testInfo) => {
    test.fixme(
        testInfo.project.name === 'orthographic_worldspace',
        'Cursor rays are wrong for orthographic views (WonderlandEngine/components#77)'
    );
});

/** Height of the front face holding `label`, relative to its height at rest. */
function raisedHeight(page: Page, label: string) {
    return page.evaluate((text) => {
        const find = (objects: any[]): any => {
            for (const object of objects) {
                if (object.getComponent(window.WL!.TextComponent)?.text === text) {
                    return object;
                }
                const found = find(object.children);
                if (found) return found;
            }
        };
        const content = find(window.WL!.scene.children).parent;
        return content.getPositionLocal()[2] as number;
    }, label);
}

test('a press moves the front face without a React update, layout or mesh', async ({
    page,
}, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await openScenario(page, 'depth', 'Lit');

    /* The text is only attached to the front face by the first layout pass. */
    await expect.poll(() => raisedHeight(page, 'Lit')).toBeGreaterThan(0);
    const rest = await raisedHeight(page, 'Lit');
    const {position} = await readScene(page, 'Lit');
    const bounds = (await page.locator('#canvas').boundingBox())!;
    await page.mouse.move(bounds.x + position!.x, bounds.y + position!.y);

    await page.evaluate(() => {
        const w = window as any;
        const find = (objects: any[]): any =>
            objects.reduce(
                (ui, o) => ui ?? o.getComponent('react-ui') ?? find(o.children),
                null
            );
        const ui = find(window.WL!.scene.children);
        w.counts = {layouts: 0, meshes: 0, renders: w.depthProbe.renders};
        const updateLayout = ui.updateLayout.bind(ui);
        ui.updateLayout = () => {
            w.counts.layouts++;
            updateLayout();
        };
        const meshes = window.WL!.meshes as any;
        const create = meshes.create.bind(meshes);
        meshes.create = (...args: unknown[]) => {
            w.counts.meshes++;
            return create(...args);
        };
    });

    await page.mouse.down();
    await expect.poll(() => raisedHeight(page, 'Lit')).toBeCloseTo((rest * 8) / 30, 5);
    await testInfo.attach('pressed', {
        body: await page.screenshot(),
        contentType: 'image/png',
    });
    await page.mouse.up();
    await expect.poll(() => raisedHeight(page, 'Lit')).toBeCloseTo(rest, 5);

    const counts = await page.evaluate(() => {
        const w = window as any;
        return {...w.counts, renders: w.depthProbe.renders - w.counts.renders};
    });
    expect(counts).toEqual({layouts: 0, meshes: 0, renders: 0});
    expect(errors).toEqual([]);
});

test('a tap within one frame still plays the whole press', async ({page}) => {
    await openScenario(page, 'depth', 'Lit');
    await expect.poll(() => raisedHeight(page, 'Lit')).toBeGreaterThan(0);

    const presses = await page.evaluate(() => {
        const find = (objects: any[]): any =>
            objects.reduce(
                (ui, o) => ui ?? o.getComponent('react-ui') ?? find(o.children),
                null
            );
        const ui = find(window.WL!.scene.children);
        const button = ui.ctx.wrappers.find(
            (w: any) => w.props.pressDepth && !w.props.onDown
        );
        const at = {x: 0, y: 0, e: {}};
        for (let w = button; w; w = w.parent) {
            at.x += w.node.getComputedLeft();
            at.y += w.node.getComputedTop();
        }
        at.x += 50;
        at.y += 40;
        ui.onDown(at);
        ui.onUp(at);
        const values: number[] = [];
        for (let i = 0; i < 20; i++) {
            ui.update(0.016);
            values.push(button.press);
        }
        return values;
    });
    expect(Math.max(...presses)).toBe(1);
    expect(presses[presses.length - 1]).toBe(0);
});

/** Move the desktop camera around the buttons, `yaw` and `pitch` degrees off center. */
function orbit(page: Page, yaw: number, pitch: number) {
    return page.evaluate(
        ([yawDegrees, pitchDegrees]) => {
            const engine = window.WL! as any;
            const find = (objects: any[]): any =>
                objects.reduce(
                    (ui, o) => ui ?? o.getComponent('react-ui') ?? find(o.children),
                    null
                );
            const ui = find(engine.scene.children);
            const camera = engine.scene.findByName('NonVrCamera', true)[0];
            camera.getComponent('mouse-look').active = false;
            const scale = ui.object.getScalingWorld()[0] * ui.scaling[0];
            const [a, b] = [yawDegrees, pitchDegrees].map((d) => (d * Math.PI) / 180);
            const distance = 2;
            /* The middle of the four buttons, in layout units */
            const [x, y] = [260 * scale, -135 * scale];
            const toWorld = (p: number[]) =>
                ui.object.transformPointWorld(new Float32Array(p));
            camera.setPositionWorld(
                toWorld([
                    x + distance * Math.sin(a) * Math.cos(b),
                    y + distance * Math.sin(b),
                    distance * Math.cos(a) * Math.cos(b),
                ])
            );
            camera.lookAt(toWorld([x, y, 0]), [0, 1, 0]);
        },
        [yaw, pitch]
    );
}

/** Canvas positions of points on each button that must (not) press it. */
function buttonPoints(page: Page) {
    return page.evaluate(() => {
        const engine = window.WL! as any;
        const find = (objects: any[]): any =>
            objects.reduce(
                (ui, o) => ui ?? o.getComponent('react-ui') ?? find(o.children),
                null
            );
        const ui = find(engine.scene.children);
        const view = engine.scene
            .findByName('NonVrCamera', true)[0]
            .getComponent(engine.ViewComponent);
        const m = view.projectionMatrix;
        const points: {label: string; hit: boolean; x: number; y: number}[] = [];
        for (const w of ui.ctx.wrappers.filter((n: any) => n.props.pressDepth)) {
            const mesh = w.content.findByNameDirect('mesh')[0];
            const s = mesh.getScalingWorld()[0] * ui.scaling[0];
            const [width, height] = [w.node.getComputedWidth(), w.node.getComputedHeight()];
            const add = (hit: boolean, fx: number, fy: number) => {
                /* The scene's own transform of the front face is the ground truth. */
                const p = mesh.transformPointWorld(
                    new Float32Array([fx * width * s, fy * height * s, 0])
                );
                const [x, y, z] = view.object.transformPointInverseWorld(p);
                const clipX = m[0] * x + m[4] * y + m[8] * z + m[12];
                const clipY = m[1] * x + m[5] * y + m[9] * z + m[13];
                const clipW = m[3] * x + m[7] * y + m[11] * z + m[15];
                const bounds = engine.canvas.getBoundingClientRect();
                const point = {
                    label: w.children[0].props.text,
                    hit,
                    x: bounds.left + ((clipX / clipW + 1) * bounds.width) / 2,
                    y: bounds.top + ((1 - clipY / clipW) * bounds.height) / 2,
                };
                const inView =
                    point.x > bounds.left + 2 &&
                    point.x < bounds.right - 2 &&
                    point.y > bounds.top + 2 &&
                    point.y < bounds.bottom - 2;
                if (inView) points.push(point);
            };
            for (const [fx, fy] of [
                [0, 0],
                [-0.48, 0],
                [0.48, 0],
                [0, 0.46],
                [0, -0.46],
            ]) {
                add(true, fx, fy);
            }
            /* Just past the edge that is farthest from the viewer, where no wall shows */
            const eye = mesh.transformPointInverseWorld(view.object.getPositionWorld());
            if (Math.abs(eye[0]) > width * s) add(false, eye[0] > 0 ? -0.53 : 0.53, 0);
            if (Math.abs(eye[1]) > height * s) add(false, 0, eye[1] > 0 ? -0.58 : 0.58);
        }
        return points;
    });
}

test('buttons are hit where their raised faces are seen', async ({page}, testInfo) => {
    const inWorld = testInfo.project.name.startsWith('worldspace');
    await openScenario(page, 'depth', 'Lit');
    await expect.poll(() => raisedHeight(page, 'Lit')).toBeGreaterThan(0);

    const nextFrames = () =>
        page.evaluate(
            () =>
                new Promise<void>((resolve) => {
                    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
                })
        );
    const wrong: string[] = [];
    let checked = 0;
    let misses = 0;
    for (const [yaw, pitch] of inWorld
        ? [
              [0, 0],
              [55, 0],
              [-55, 0],
              [20, 45],
          ]
        : [[0, 0]]) {
        if (inWorld) await orbit(page, yaw, pitch);
        await nextFrames();
        /* Hits count at the height at rest, so let the previous presses finish. */
        await page.waitForFunction(() => {
            const find = (objects: any[]): any =>
                objects.reduce(
                    (ui, o) => ui ?? o.getComponent('react-ui') ?? find(o.children),
                    null
                );
            return find(window.WL!.scene.children).ctx.pressing.size === 0;
        });
        const points = await buttonPoints(page);
        /* Real mouse input takes most of a second per press under SwiftShader. */
        const pressedLabels = await page.evaluate((positions) => {
            const find = (objects: any[]): any =>
                objects.reduce(
                    (ui, o) => ui ?? o.getComponent('react-ui') ?? find(o.children),
                    null
                );
            const {wrappers} = find(window.WL!.scene.children).ctx;
            const send = (type: string, x: number, y: number) =>
                window.WL!.canvas.dispatchEvent(
                    new PointerEvent(type, {clientX: x, clientY: y, isPrimary: true})
                );
            return positions.map(({x, y}) => {
                send('pointermove', x, y);
                send('pointerdown', x, y);
                const pressed = wrappers.filter((w: any) => w.pressedBy.size);
                send('pointerup', x, y);
                return pressed.map((w: any) => w.children[0].props.text).join();
            });
        }, points);
        for (const [i, {label, hit}] of points.entries()) {
            const pressed = pressedLabels[i];
            checked++;
            if (!hit) misses++;
            if (hit ? pressed !== label : pressed === label) {
                wrong.push(
                    `yaw ${yaw} pitch ${pitch}: ${hit ? 'on' : 'beside'} ${label}, pressed "${pressed}"`
                );
            }
        }
    }
    expect(wrong).toEqual([]);
    /* Off-screen points are left out, so make sure that enough remain. */
    expect(checked).toBeGreaterThan(inWorld ? 60 : 8);
    if (inWorld) expect(misses).toBeGreaterThan(8);
});

test('children are in front of the mesh of their parent, with any z', async ({page}) => {
    await openScenario(page, 'depth', 'Lit');
    await expect.poll(() => raisedHeight(page, 'Lit')).toBeGreaterThan(0);

    const gaps = await page.evaluate(() => {
        const find = (objects: any[]): any =>
            objects.reduce(
                (ui, o) => ui ?? o.getComponent('react-ui') ?? find(o.children),
                null
            );
        const ui = find(window.WL!.scene.children);
        /* Height above the UI's base plane of what a node draws */
        const height = (w: any) => {
            const drawn = (w.content ?? w.object).findByNameDirect('mesh')[0] ?? w.object;
            return ui.object.transformPointInverseWorld(drawn.getPositionWorld())[2];
        };
        const result: Record<string, number> = {};
        for (const z of [0, 0.1, -0.0005]) {
            window.depthProbe.setZ(z);
            ui.update(0);
            const nested = ui.ctx.wrappers.filter((w: any) => w.parent);
            result[z] = Math.min(...nested.map((w: any) => height(w) - height(w.parent)));
        }
        return result;
    });
    for (const gap of Object.values(gaps)) expect(gap).toBeGreaterThan(1e-5);
});

test('the walls reach up to the bevel, also during a press', async ({page}) => {
    await openScenario(page, 'depth', 'Lit');
    await expect.poll(() => raisedHeight(page, 'Lit')).toBeGreaterThan(0);

    const gaps = await page.evaluate(() => {
        const find = (objects: any[]): any =>
            objects.reduce(
                (ui, o) => ui ?? o.getComponent('react-ui') ?? find(o.children),
                null
            );
        const {ctx} = find(window.WL!.scene.children);
        const beveled = ctx.wrappers.filter((w: any) => w.props.bevel);
        const result: {size: number; gap: number}[] = [];
        for (const w of beveled) {
            for (const press of [0, 0.5]) {
                w.press = press;
                w.pressPending = true;
                ctx.pressing.add(w);
                ctx.updatePresses(0);
                const front = w.content.getPositionLocal()[2];
                const walls = w.sides.getScalingLocal()[2];
                result.push({size: w.bevelSize, gap: front - w.bevelSize - walls});
            }
        }
        return result;
    });
    expect(gaps).toHaveLength(6);
    for (const {size, gap} of gaps) {
        expect(size).toBeGreaterThan(0);
        expect(gap).toBeCloseTo(0, 5);
    }
});
