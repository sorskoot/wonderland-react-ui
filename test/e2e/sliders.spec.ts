import {expect, test, type Page} from '@playwright/test';
import {openScenario} from './scenario';
import type {SliderProbe} from './scenarios/sliders';
import {readScene} from './scene';

declare global {
    interface Window {
        sliderProbe: SliderProbe;
    }
}

test.beforeEach(({}, testInfo) => {
    test.fixme(
        testInfo.project.name === 'orthographic_worldspace',
        'Cursor rays are wrong for orthographic views (WonderlandEngine/components#77)'
    );
});

/** State of slider `index`, and page positions along it in steps of 1%. */
function readSlider(page: Page, index: number) {
    return page.evaluate((i) => {
        const engine = window.WL! as any;
        const find = (objects: any[]): any =>
            objects.reduce(
                (ui, o) => ui ?? o.getComponent('react-ui') ?? find(o.children),
                null
            );
        const ui = find(engine.scene.children);
        const w = ui.ctx?.wrappers.filter((n: any) => n.slider)[i];
        if (!w?.slider.meshProps?.width) return null;
        const view = engine.scene
            .findByName('NonVrCamera', true)[0]
            .getComponent(engine.ViewComponent);
        const m = view.projectionMatrix;
        const bounds = engine.canvas.getBoundingClientRect();
        const project = (world: Float32Array) => {
            const [x, y, z] = view.object.transformPointInverseWorld(world);
            const clipX = m[0] * x + m[4] * y + m[8] * z + m[12];
            const clipY = m[1] * x + m[5] * y + m[9] * z + m[13];
            const clipW = m[3] * x + m[7] * y + m[11] * z + m[15];
            return {
                x: bounds.left + ((clipX / clipW + 1) * bounds.width) / 2,
                y: bounds.top + ((1 - clipY / clipW) * bounds.height) / 2,
            };
        };
        const {track, thumb, value, hover, dragSource, meshProps} = w.slider;
        const s = track.getScalingWorld()[0];
        const half = (s * (meshProps.width - meshProps.size)) / 2;
        /* Not linear on the page because of the perspective */
        const points = Array.from({length: 101}, (_, k) => {
            const x = (k / 50 - 1) * half;
            return project(track.transformPointWorld(new Float32Array([x, 0, 0])));
        });
        return {
            points,
            thumb: project(thumb.getPositionWorld()),
            value: value as number,
            hover: hover as number,
            dragging: dragSource !== null,
        };
    }, index);
}

async function open(page: Page) {
    await openScenario(page, 'sliders', 'Settings');
    await expect
        .poll(async () => (await readSlider(page, 0))?.points[100].x ?? 0)
        .toBeGreaterThan(0);
    /* Wait for the first layout */
    await expect
        .poll(async () => {
            const s = (await readSlider(page, 0))!;
            return s.points[100].x - s.points[0].x;
        })
        .toBeGreaterThan(50);
    /* It would turn the view while a button is held. */
    await page.evaluate(() => {
        const camera = window.WL!.scene.findByName('NonVrCamera', true)[0];
        const mouseLook = camera.getComponent('mouse-look');
        if (mouseLook) mouseLook.active = false;
    });
}

type Slider = NonNullable<Awaited<ReturnType<typeof readSlider>>>;

function at(slider: Slider, t: number) {
    const {x, y} = slider.points[Math.round(100 * t)];
    return [x, y] as const;
}

test('dragging moves the thumb with the pointer, without React or layout', async ({
    page,
}, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await open(page);
    const slider = (await readSlider(page, 0))!;
    expect(slider.value).toBe(0.25);

    await page.evaluate(() => {
        const w = window as any;
        const find = (objects: any[]): any =>
            objects.reduce(
                (ui, o) => ui ?? o.getComponent('react-ui') ?? find(o.children),
                null
            );
        const ui = find(window.WL!.scene.children);
        w.counts = {layouts: 0, meshes: 0, renders: w.sliderProbe.renders};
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

    await page.mouse.move(slider.thumb.x, slider.thumb.y);
    await page.mouse.down();
    await expect.poll(async () => (await readSlider(page, 0))!.dragging).toBe(true);
    await page.mouse.move(...at(slider, 0.75), {steps: 4});
    await expect.poll(async () => (await readSlider(page, 0))!.value).toBeCloseTo(0.75, 1);
    await expect.poll(async () => (await readSlider(page, 0))!.hover).toBe(1);

    const dragged = (await readSlider(page, 0))!;
    expect(Math.abs(dragged.thumb.x - at(slider, 0.75)[0])).toBeLessThan(6);
    await testInfo.attach('dragged', {
        body: await page.screenshot(),
        contentType: 'image/png',
    });

    /* Far above the slider, but still on the panel */
    const [x, y] = at(slider, 0.5);
    await page.mouse.move(x, y - 25, {steps: 3});
    await expect.poll(async () => (await readSlider(page, 0))!.value).toBeCloseTo(0.5, 1);
    await page.mouse.up();
    await expect.poll(async () => (await readSlider(page, 0))!.dragging).toBe(false);

    /* Without a button, moving over it changes nothing */
    await page.mouse.move(...at(slider, 0.9));
    await expect.poll(async () => (await readSlider(page, 0))!.hover).toBe(1);
    const end = (await readSlider(page, 0))!.value;
    expect(end).toBeCloseTo(0.5, 1);

    const result = await page.evaluate(() => {
        const w = window as any;
        const {changes, ends, renders} = w.sliderProbe;
        return {...w.counts, renders: renders - w.counts.renders, changes, ends};
    });
    expect(result).toMatchObject({layouts: 0, meshes: 0, renders: 0, ends: [end]});
    expect(result.changes.length).toBeGreaterThan(1);
    expect(result.changes[result.changes.length - 1]).toBe(end);
    expect(errors).toEqual([]);
});

test('a controlled slider snaps to steps and updates React', async ({page}) => {
    await open(page);
    const slider = (await readSlider(page, 1))!;
    expect(slider.value).toBe(45);
    /* Press the track beside the thumb */
    await page.mouse.move(...at(slider, 0.68));
    await page.mouse.down();
    await expect.poll(async () => (await readScene(page)).labels).toContain('Speed 120');
    await page.mouse.up();
    await expect.poll(async () => (await readSlider(page, 1))!.dragging).toBe(false);
    expect((await readSlider(page, 1))!.value).toBe(120);
});

test('a slider returns to a value that React did not change', async ({page}) => {
    await open(page);
    const slider = (await readSlider(page, 2))!;
    await page.mouse.move(...at(slider, 0.9));
    await page.mouse.down();
    await expect.poll(async () => (await readSlider(page, 2))!.value).toBeCloseTo(0.9, 1);
    await page.mouse.up();
    await expect.poll(async () => (await readSlider(page, 2))!.value).toBe(0.5);
});
