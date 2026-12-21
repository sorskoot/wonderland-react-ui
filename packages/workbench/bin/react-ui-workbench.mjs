#!/usr/bin/env node
/**
 * react-ui-workbench [serve|capture] [options]
 *
 * Options override `react-ui-workbench.json` in the project root:
 *   --root <dir>       Project root (default: current directory)
 *   --deploy <dir>     Packaged project (default: deploy)
 *   --entry <file>     Project entry point (default: js/index.js)
 *   --stories <dir>    Directory searched for *.ui.tsx; repeatable (default: js)
 *   --port <n>         Port (default: 5180; 0 picks a free one)
 *   --host <name>      Interface (default: 127.0.0.1)
 *   --editor <scheme>  "Open in editor" URL scheme (default: vscode)
 *   --out <dir>        capture: where to write the PNGs (default: cache/react-ui-previews)
 */
import {existsSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {startWorkbench} from '../src/server.mjs';

const argv = process.argv.slice(2);
const command = argv[0] && !argv[0].startsWith('--') ? argv.shift() : 'serve';

const flags = {};
for (let i = 0; i < argv.length; ++i) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const [k, inline] = a.slice(2).split('=', 2);
    const v = inline ?? argv[++i];
    if (k === 'stories') (flags.stories ??= []).push(v);
    else flags[k] = v;
}

const root = resolve(flags.root ?? process.cwd());
const configFile = resolve(root, 'react-ui-workbench.json');
const config = existsSync(configFile) ? JSON.parse(readFileSync(configFile, 'utf8')) : {};

const options = {
    root,
    deploy: flags.deploy ?? process.env.WLE_DEPLOY_DIR ?? config.deploy ?? 'deploy',
    entry: flags.entry ?? config.entry ?? 'js/index.js',
    stories: flags.stories ?? config.stories ?? ['js'],
    port: Number(flags.port ?? config.port ?? 5180),
    host: flags.host ?? config.host ?? '127.0.0.1',
    editorScheme: flags.editor ?? config.editor ?? 'vscode',
    embedded: flags.embedded === 'true',
    /* serve --capture true: run capture mode in a browser of your choice, to debug it. */
    capture: flags.capture === 'true',
};

if (command === 'serve') {
    const wb = await startWorkbench(options);
    console.log(`[workbench] ${wb.url}`);
    const stop = async () => {
        await wb.close();
        process.exit(0);
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
} else if (command === 'capture') {
    const {capture} = await import('../src/capture.mjs');
    try {
        await capture({...options, port: 0, out: flags.out ?? config.captureOut});
    } catch (e) {
        /* One line: the editor plugin shows the last error line as its status. */
        console.error(`[capture] error: ${e?.message ?? e}`);
        process.exit(1);
    }
} else {
    console.error(`Unknown command '${command}'. Use 'serve' or 'capture'.`);
    process.exit(1);
}
