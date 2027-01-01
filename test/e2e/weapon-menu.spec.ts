import {expect, test, type Page} from '@playwright/test';
import {openExample} from './scene';

/** State of the demo's weapon menu, and where the middle of each card is on the page. */
function readMenu(page: Page) {
    return page.evaluate(() => {
        const engine = window.WL! as any;
        const ui = engine.scene.findByName('WeaponMenu')[0].getComponent('weapon-menu');
        const wrappers: any[] = ui.ctx?.wrappers ?? [];
        const view = engine.scene
            .findByName('NonVrCamera', true)[0]
            .getComponent(engine.ViewComponent);
        const m = view.projectionMatrix;
        const bounds = engine.canvas.getBoundingClientRect();
        const toPage = (world: Float32Array) => {
            const [x, y, z] = view.object.transformPointInverseWorld(world);
            const clipX = m[0] * x + m[4] * y + m[8] * z + m[12];
            const clipY = m[1] * x + m[5] * y + m[9] * z + m[13];
            const clipW = m[3] * x + m[7] * y + m[11] * z + m[15];
            return {
                x: bounds.left + ((clipX / clipW + 1) * bounds.width) / 2,
                y: bounds.top + ((1 - clipY / clipW) * bounds.height) / 2,
            };
        };
        return {
            title: wrappers.find((w) => w.tag === 'text3d')?.props.text as string,
            labels: wrappers
                .filter((w) => w.tag === 'text3d')
                .map((w) => w.props.text as string),
            light: engine.scene.getComponents('light')[0].intensity as number,
            sliders: wrappers
                .filter((w) => w.slider)
                .map(({slider}) => toPage(slider.thumb.getPositionWorld())),
            weapons: wrappers
                .filter((w) => w.model)
                .map(({model}) => {
                    const meshes = (o: any): any[] => [
                        ...o.getComponents('mesh'),
                        ...o.children.flatMap(meshes),
                    ];
                    return {
                        name: model.source.name as string,
                        angle: model.angle as number,
                        scale: model.scale as number,
                        shown: meshes(model.copy).filter((c) => c.active).length,
                        shownInScene: meshes(model.source).filter((c) => c.active).length,
                        ...toPage(model.pivot.getPositionWorld()),
                    };
                }),
        };
    });
}

test('the weapon menu shows, turns and equips weapons from the Editor', async ({page}) => {
    test.skip(
        test.info().project.name !== 'worldspace',
        'Only the world-space demo has the weapon menu'
    );
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await openExample(page);
    await expect
        .poll(async () => (await readMenu(page)).weapons[0]?.scale)
        .toBeGreaterThan(0);

    const {title, weapons} = await readMenu(page);
    expect(title).toBe('Choose a weapon');
    expect(
        weapons.map(({name, shown, shownInScene}) => [name, shown, shownInScene])
    ).toEqual([
        ['Pistol', 4, 0],
        ['Rifle', 6, 0],
        ['Blaster', 5, 0],
    ]);

    const {x, y} = weapons[1];
    await page.mouse.move(x, y);
    await expect
        .poll(async () => Math.abs((await readMenu(page)).weapons[1].angle))
        .toBeGreaterThan(20);
    expect((await readMenu(page)).weapons[0].angle).toBe(0);

    await page.mouse.click(x, y);
    await expect.poll(async () => (await readMenu(page)).title).toBe('Equipped: Rifle');

    const {sliders, light} = await readMenu(page);
    await page.mouse.move(sliders[0].x, sliders[0].y);
    await page.mouse.down();
    await page.mouse.move(sliders[0].x + 60, sliders[0].y, {steps: 3});
    await expect
        .poll(async () => (await readMenu(page)).labels)
        .not.toContain('Turn speed: 120°/s');
    await page.mouse.up();

    await page.mouse.move(sliders[1].x, sliders[1].y);
    await page.mouse.down();
    await page.mouse.move(sliders[1].x - 40, sliders[1].y, {steps: 3});
    await expect.poll(async () => (await readMenu(page)).light).toBeLessThan(0.9 * light);
    await page.mouse.up();
    expect(errors).toEqual([]);
});
