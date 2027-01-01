import {expect, test, type Page} from '@playwright/test';
import {openExample} from './scene';

/** State of the demo's inventory, and page positions of its slots, slider and button. */
function readInventory(page: Page) {
    return page.evaluate(() => {
        const engine = window.WL! as any;
        const ui = engine.scene.findByName('Inventory')[0].getComponent('inventory');
        const wrappers: any[] = ui.ctx?.wrappers ?? [];
        const view = engine.scene
            .findByName('NonVrCamera', true)[0]
            .getComponent(engine.ViewComponent);
        const m = view.projectionMatrix;
        const bounds = engine.canvas.getBoundingClientRect();
        const toPage = (object: any) => {
            const [x, y, z] = view.object.transformPointInverseWorld(
                object.getPositionWorld()
            );
            const clipX = m[0] * x + m[4] * y + m[8] * z + m[12];
            const clipY = m[1] * x + m[5] * y + m[9] * z + m[13];
            const clipW = m[3] * x + m[7] * y + m[11] * z + m[15];
            return [
                bounds.left + ((clipX / clipW + 1) * bounds.width) / 2,
                bounds.top + ((1 - clipY / clipW) * bounds.height) / 2,
            ] as const;
        };
        const face = (w: any) => w.content.findByNameDirect('mesh')[0];
        const slots = wrappers.filter((w) => w.props.pressDepth === 7);
        const slider = wrappers.find((w) => w.slider)?.slider;
        const button = wrappers.find((w) => w.props.pressDepth === 8);
        return {
            labels: wrappers
                .filter((w) => w.tag === 'text3d')
                .map((w) => w.props.text as string),
            slots: slots.map((w) => ({
                name: w.children[0].model?.source.name as string,
                angle: w.children[0].model?.angle as number,
                at: w.content ? toPage(face(w)) : null,
            })),
            slider: slider && toPage(slider.thumb),
            button: button?.content && toPage(face(button)),
        };
    });
}

test('the inventory shows items from the Editor and reacts to input', async ({page}) => {
    test.skip(
        test.info().project.name !== 'worldspace',
        'Only the world-space demo has the inventory'
    );
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await openExample(page);
    await expect.poll(async () => (await readInventory(page)).slots[23]?.name).toBeTruthy();
    /* It is to the left of what the camera shows at first. */
    await page.evaluate(() => {
        const {scene} = window.WL!;
        const camera = scene.findByName('NonVrCamera', true)[0];
        const inventory = scene.findByName('Inventory')[0];
        const center = inventory.transformPointWorld(new Float32Array([0.875, -0.95, 0]));
        camera.lookAt(center, [0, 1, 0]);
    });

    const {slots, labels, button} = await readInventory(page);
    expect(new Set(slots.map(({name}) => name)).size).toBe(9);
    expect(labels).toContain(slots[0].name);
    expect(slots.every(({angle}) => angle === 0)).toBe(true);

    await page.mouse.click(...slots[3].at!);
    await expect
        .poll(async () => (await readInventory(page)).labels)
        .toContain(slots[3].name);

    await page.mouse.click(...button!);
    await expect
        .poll(async () => (await readInventory(page)).slots.every(({angle}) => angle !== 0))
        .toBe(true);

    const [x, y] = (await readInventory(page)).slider!;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 400, y, {steps: 4});
    await page.mouse.up();
    await expect.poll(async () => (await readInventory(page)).slots.length).toBe(48);

    await expect
        .poll(async () => (await readInventory(page)).labels.join())
        .toMatch(/\d+ fps, slowest [\d.]+ ms, UI [\d.]+ ms/);
    expect(errors).toEqual([]);
});
