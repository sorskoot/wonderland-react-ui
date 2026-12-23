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
    /* Hits are tested against the flat layout, not the raised face, so in perspective
     * screen space the center of the label misses the button; aim a little lower. */
    await page.mouse.move(bounds.x + position!.x, bounds.y + position!.y + 18);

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
