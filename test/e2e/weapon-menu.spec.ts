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
        return {
            title: wrappers.find((w) => w.tag === 'text3d')?.props.text as string,
            weapons: wrappers
                .filter((w) => w.model)
                .map(({model}) => {
                    const meshes = (o: any): any[] => [
                        ...o.getComponents('mesh'),
                        ...o.children.flatMap(meshes),
                    ];
                    const [x, y, z] = view.object.transformPointInverseWorld(
                        model.pivot.getPositionWorld()
                    );
                    const clipX = m[0] * x + m[4] * y + m[8] * z + m[12];
                    const clipY = m[1] * x + m[5] * y + m[9] * z + m[13];
                    const clipW = m[3] * x + m[7] * y + m[11] * z + m[15];
                    return {
                        name: model.source.name as string,
                        angle: model.angle as number,
                        scale: model.scale as number,
                        shown: meshes(model.copy).filter((c) => c.active).length,
                        shownInScene: meshes(model.source).filter((c) => c.active).length,
                        x: bounds.left + ((clipX / clipW + 1) * bounds.width) / 2,
                        y: bounds.top + ((1 - clipY / clipW) * bounds.height) / 2,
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
    expect(errors).toEqual([]);
});
