import {existsSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {defineConfig} from '@playwright/test';

const deployDir = resolve(
    process.env.WLE_DEPLOY_DIR ?? join('examples', 'demo', 'deploy', 'worldspace')
);
const baseURL = 'http://127.0.0.1:4173';

if (!existsSync(join(deployDir, 'index.html'))) {
    throw new Error(`No packaged Wonderland example at ${deployDir}. See the README.`);
}

export default defineConfig({
    testDir: './test/e2e',
    // The canvas is rendered by SwiftShader, so one baseline is shared by every OS.
    snapshotPathTemplate: '{testDir}/__screenshots__/{testFilePath}/{arg}{ext}',
    expect: {
        toHaveScreenshot: {maxDiffPixels: 100},
    },
    use: {
        baseURL,
        viewport: {width: 1280, height: 900},
        trace: 'retain-on-failure',
        launchOptions: {args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']},
    },
    webServer: {
        command: 'http-server . -a 127.0.0.1 -p 4173 -c-1',
        cwd: deployDir,
        url: baseURL,
    },
});
