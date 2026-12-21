/**
 * `react-ui-workbench capture`: photograph every world-space UI of the packaged scene.
 *
 * Opens the packaged project in a headless browser (the installed Edge or Chrome via
 * playwright-core, so nothing is downloaded), lets client/capture.ts render each UI
 * root alone with an orthographic camera, and writes
 *
 *     <out>/<object path>.png
 *     <out>/manifest.json   [{path, file, pixels, size, center}]
 *
 * `size` and `center` are in the UI object's local space, ready for the Wonderland
 * Editor plugin to place a textured quad as the object's child.
 */
import {mkdir, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {startWorkbench} from './server.mjs';

const CHANNELS = ['msedge', 'chrome', undefined];

export async function capture(options) {
    let playwright;
    try {
        playwright = await import('playwright-core');
    } catch {
        throw new Error('capture needs playwright-core: npm i -D playwright-core');
    }
    const out = resolve(options.root, options.out ?? join('cache', 'react-ui-previews'));

    const wb = await startWorkbench({...options, capture: true});

    let browser;
    try {
        browser = await launch(playwright.chromium);
        const page = await browser.newPage({viewport: {width: 1280, height: 800}});
        page.on('pageerror', (e) => console.error('[page]', e.message));
        await page.goto(wb.url);

        await page.waitForFunction(
            () => /^(ready|error)/.test(window.__capture?.step ?? ''),
            undefined,
            {timeout: 90_000}
        );
        const step = await page.evaluate(() => window.__capture.step);
        if (step !== 'ready') throw new Error(`Capture failed: ${step}`);

        await mkdir(out, {recursive: true});
        const paths = await page.evaluate(() => window.__captureApi.roots());
        const manifest = [];
        const errors = [];
        for (let i = 0; i < paths.length; ++i) {
            try {
                const meta = await page.evaluate((i) => window.__captureApi.prepare(i), i);
                if (!meta) continue;
                /* The canvas must fit the page to be screenshotted whole. */
                const [w, h] = meta.pixels;
                await page.setViewportSize({
                    width: Math.max(w, 320),
                    height: Math.max(h, 240),
                });
                await page.evaluate(
                    () =>
                        new Promise((ok) =>
                            requestAnimationFrame(() => requestAnimationFrame(ok))
                        )
                );
                const file = `${meta.path.replace(/[^\w.-]+/g, '_')}.png`;
                /* The composited canvas, on the page's transparent background. */
                await page
                    .locator('#canvas')
                    .screenshot({path: join(out, file), omitBackground: true});
                manifest.push({...meta, file});
            } catch (e) {
                errors.push(`${paths[i]}: ${e.message ?? e}`);
            }
        }
        await page.evaluate(() => window.__captureApi.restore());
        const alpha = await page.evaluate(() => window.__captureApi.alpha());
        await writeFile(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));

        for (const e of errors) console.error(`[capture] failed: ${e}`);
        if (!alpha) {
            console.warn(
                '[capture] The canvas has no alpha channel: previews get the clear color as background.'
            );
        }
        console.log(`[capture] ${manifest.length} UI preview(s) written to ${out}`);
        return {out, manifest, errors};
    } finally {
        await browser?.close();
        await wb.close();
    }
}

async function launch(chromium) {
    let last;
    for (const channel of CHANNELS) {
        try {
            return await chromium.launch({
                channel,
                headless: true,
                args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
            });
        } catch (e) {
            last = e;
        }
    }
    throw new Error(
        `No Chromium-based browser found for capture: ${last?.message ?? last}`
    );
}
