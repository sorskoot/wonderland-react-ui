import {expect, test, type Page} from '@playwright/test';
import {openScenario} from './scenario';
import type {WeaponProbe} from './scenarios/weapons';
import {clickSceneLabel, readScene} from './scene';

declare global {
    interface Window {
        weaponProbe: WeaponProbe;
    }
}

test.beforeEach(({}, testInfo) => {
    test.fixme(
        testInfo.project.name === 'orthographic_worldspace',
        'Cursor rays are wrong for orthographic views (WonderlandEngine/components#77)'
    );
});

/** State of every model, with its size and position measured in the scene. */
function readModels(page: Page) {
    return page.evaluate(() => {
        const engine = window.WL! as any;
        const find = (objects: any[]): any =>
            objects.reduce(
                (ui, o) => ui ?? o.getComponent('react-ui') ?? find(o.children),
                null
            );
        const ui = find(engine.scene.children);
        return ui.ctx.wrappers
            .filter((w: any) => w.model)
            .map((w: any) => {
                const {pivot, copy, source, angle, hover} = w.model;
                const parts = copy.children.map((c: any) => c.getComponent('mesh'));
                /* Farthest extent of the parts' centers from the middle of the node */
                const s = pivot.getScalingLocal()[0];
                const box = [w.node.getComputedWidth(), w.node.getComputedHeight()];
                const sphere = parts.map((m: any) => {
                    const p = pivot.transformPointInverseWorld(m.object.getPositionWorld());
                    return Math.hypot(p[0], p[2]) / ui.object.getScalingWorld()[0];
                });
                return {
                    name: source.name,
                    angle,
                    hover,
                    scale: s / ui.scaling[0],
                    reach: Math.max(...sphere) / ui.scaling[0],
                    box,
                    visible: parts.every((m: any) => m.active),
                    templateVisible: source.children.some(
                        (c: any) => c.getComponent('mesh').active
                    ),
                    collider: Boolean(copy.getComponent('collision')),
                    templateCollider: source.getComponent('collision').active,
                };
            });
    });
}

test('models fit their cards and turn on hover without React or layout', async ({
    page,
}, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await openScenario(page, 'weapons', 'Rifle');
    await expect.poll(async () => (await readModels(page))[0]?.scale).toBeGreaterThan(1);

    const rest = await readModels(page);
    expect(rest.map((m: any) => m.name)).toEqual(['Pistol', 'Rifle', 'Blaster']);
    for (const model of rest) {
        expect(model).toMatchObject({
            visible: true,
            templateVisible: false,
            collider: false,
            templateCollider: true,
        });
        expect(model.reach).toBeGreaterThan(0);
        expect(model.reach).toBeLessThan(model.box[0] / 2);
    }
    /* Only the blaster turns by itself */
    expect(rest[0].angle).toBe(0);
    expect(rest[1].angle).toBe(0);
    await expect
        .poll(async () => (await readModels(page))[2].angle)
        .not.toBe(rest[2].angle);

    await page.evaluate(() => {
        const w = window as any;
        const find = (objects: any[]): any =>
            objects.reduce(
                (ui, o) => ui ?? o.getComponent('react-ui') ?? find(o.children),
                null
            );
        const ui = find(window.WL!.scene.children);
        w.counts = {layouts: 0, renders: w.weaponProbe.renders};
        const updateLayout = ui.updateLayout.bind(ui);
        ui.updateLayout = () => {
            w.counts.layouts++;
            updateLayout();
        };
    });

    /* Hovering the label is enough: the model follows the whole card. */
    const {position} = await readScene(page, 'Rifle');
    const canvas = (await page.locator('#canvas').boundingBox())!;
    await page.mouse.move(canvas.x + position!.x, canvas.y + position!.y);
    await expect.poll(async () => (await readModels(page))[1].hover).toBe(1);
    await expect
        .poll(async () => Math.abs((await readModels(page))[1].angle))
        .toBeGreaterThan(20);
    const hovered = await readModels(page);
    expect(hovered[1].scale / rest[1].scale).toBeCloseTo(1.2, 3);
    expect(hovered[0]).toMatchObject({angle: 0, hover: 0});
    await testInfo.attach('hovered', {
        body: await page.screenshot(),
        contentType: 'image/png',
    });

    await page.mouse.move(canvas.x + 3, canvas.y + canvas.height - 3);
    await expect
        .poll(async () => (await readModels(page))[1])
        .toMatchObject({
            angle: 0,
            hover: 0,
        });
    const counts = await page.evaluate(() => {
        const w = window as any;
        return {
            layouts: w.counts.layouts,
            renders: w.weaponProbe.renders - w.counts.renders,
        };
    });
    expect(counts).toEqual({layouts: 0, renders: 0});
    expect(errors).toEqual([]);
});

test('cards with a model can be clicked', async ({page}) => {
    await openScenario(page, 'weapons', 'Rifle');
    await expect.poll(async () => (await readModels(page))[0]?.scale).toBeGreaterThan(1);
    await clickSceneLabel(page, 'Pistol');
    await expect
        .poll(() => page.evaluate(() => window.weaponProbe.clicked))
        .toEqual(['Pistol']);
});

test('turning models costs a few transform writes per frame', async ({page}, testInfo) => {
    test.skip(testInfo.project.name !== 'worldspace', 'One project is enough');
    await openScenario(page, 'weapons', 'Rifle');
    await expect.poll(async () => (await readModels(page))[0]?.scale).toBeGreaterThan(1);
    const result = await page.evaluate(() => {
        const engine = window.WL! as any;
        const find = (objects: any[]): any =>
            objects.reduce(
                (ui, o) => ui ?? o.getComponent('react-ui') ?? find(o.children),
                null
            );
        const ui = find(engine.scene.children);
        const models = ui.ctx.wrappers.filter((w: any) => w.model);
        for (const w of models) {
            w.model.hovered = true;
            ui.ctx.animatedModels.add(w);
        }
        /* Finish the hover effect, so that only the turning is left. */
        ui.update(1);

        const run = (count: number) => {
            const start = performance.now();
            for (let i = 0; i < count; i++) ui.update(0.011);
            return (1000 * (performance.now() - start)) / count;
        };
        run(20_000);
        const samples = Array.from({length: 11}, () => run(20_000)).sort((a, b) => a - b);

        const {wasm} = engine;
        let calls = 0;
        const names = Object.keys(wasm).filter(
            (k) => k.startsWith('_wl_') && typeof wasm[k] === 'function'
        );
        const originals = names.map((k) => wasm[k]);
        names.forEach((k, n) => {
            wasm[k] = (...args: unknown[]) => {
                calls++;
                return originals[n](...args);
            };
        });
        ui.update(0.011);
        names.forEach((k, n) => (wasm[k] = originals[n]));
        return {us: samples[5], calls, models: models.length};
    });
    console.log(`${result.models} turning models: ${JSON.stringify(result)}`);
    expect(result.calls).toBeLessThanOrEqual(3 * result.models);
});
