import {expect, test} from '@playwright/test';
import {openScenario} from './scenario';
import {clickSceneLabel, readScene} from './scene';

test('changing branches updates text alignment (issue 22)', async ({page}) => {
    await openScenario(page, 'issue-22', 'A');
    expect((await readScene(page, 'A')).alignment).toBe('Left');

    await clickSceneLabel(page, 'Toggle');
    await expect.poll(async () => (await readScene(page)).labels).toContain('B');
    await expect.poll(async () => (await readScene(page, 'B')).alignment).toBe('Center');

    await clickSceneLabel(page, 'Toggle');
    await expect.poll(async () => (await readScene(page)).labels).toContain('A');
    await expect.poll(async () => (await readScene(page, 'A')).alignment).toBe('Left');

    await clickSceneLabel(page, 'Toggle');
    await expect.poll(async () => (await readScene(page, 'B')).alignment).toBe('Center');
});
