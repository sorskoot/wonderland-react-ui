import {expect, test} from '@playwright/test';
import {openScenario} from './scenario';
import {clickSceneLabel, readScene} from './scene';

test('changing branches updates text alignment (issue 22)', async ({page}) => {
    await openScenario(page, 'issue-22', 'A');
    expect((await readScene(page, 'A')).alignment).toBe('Left');

    await clickSceneLabel(page, 'Toggle');
    await expect.poll(async () => (await readScene(page)).labels).toContain('B');
    await page.evaluate(
        () => new Promise((resolve) => window.WL!.scene.onPostRender.once(resolve))
    );
    const {alignment} = await readScene(page, 'B');
    expect(['Left', 'Center']).toContain(alignment);
    test.fail(true, 'https://github.com/WonderlandEngine/wonderland-react-ui/issues/22');
    expect(alignment).toBe('Center');
});
