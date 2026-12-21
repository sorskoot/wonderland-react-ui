/**
 * Workbench dev server.
 *
 * Serves a packaged Wonderland project (runtime, scene .bin, assets) and replaces its
 * JavaScript bundle with one built here: the project's entry point (so its components
 * register and its scene loads as usual) plus the workbench client, which renders the
 * stories into the project's `ReactUiBase` components and draws the inspector.
 */
import {createServer} from 'node:http';
import {createReadStream, existsSync, statSync} from 'node:fs';
import {mkdir, readdir, readFile, writeFile} from 'node:fs/promises';
import {dirname, extname, isAbsolute, join, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import * as esbuild from 'esbuild';
import {setJsxProp} from './source-edit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const clientDir = resolve(here, '..', 'client');

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json',
    '.map': 'application/json',
    '.wasm': 'application/wasm',
    '.bin': 'application/octet-stream',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.ktx2': 'image/ktx2',
    '.svg': 'image/svg+xml',
};

const STORY_FILE = /\.ui\.(tsx|jsx|ts|js)$/;

/**
 * @typedef {object} WorkbenchOptions
 * @property {string} root Project root (where package.json and the .wlp are).
 * @property {string} deploy Packaged project directory, containing index.html.
 * @property {string} entry The project's entry point (e.g. js/index.js).
 * @property {string[]} stories Directories searched for `*.ui.tsx` files.
 * @property {number} port
 * @property {string} host
 * @property {string} editorScheme URL scheme for "open in editor", e.g. vscode.
 * @property {boolean} [embedded] Running inside the VS Code extension.
 */

/** @param {WorkbenchOptions} options */
export async function startWorkbench(options) {
    const root = resolve(options.root);
    const deploy = resolve(root, options.deploy);
    const entry = resolve(root, options.entry);
    const storyDirs = options.stories.map((d) => resolve(root, d));

    if (!existsSync(join(deploy, 'index.html'))) {
        throw new Error(
            `No packaged project at ${deploy}. Package it in Wonderland Editor first.`
        );
    }
    if (!existsSync(entry)) throw new Error(`Entry point not found: ${entry}`);

    const deployHtml = await readFile(join(deploy, 'index.html'), 'utf8');
    const bundleName = /src="([^"?]+-bundle\.js)/.exec(deployHtml)?.[1];
    const importMap = /<script type="importmap">([\s\S]*?)<\/script>/.exec(deployHtml)?.[1];
    if (!importMap) throw new Error(`${deploy}/index.html has no import map`);

    const outdir = join(tmpdir(), `react-ui-workbench-${process.pid}`);
    await mkdir(outdir, {recursive: true});

    /* One React, one react-ui and one components package for the project and the
     * client: bare imports of these resolve as if imported by the project's entry. */
    const shared =
        /^(react|react-dom|react-reconciler|yoga-layout|gl-matrix|@wonderlandengine\/(react-ui|components))(\/.*)?$/;
    const entryDir = dirname(entry);
    if (!hasPackage(entryDir, '@wonderlandengine/react-ui')) {
        throw new Error(`@wonderlandengine/react-ui is not installed for ${entry}`);
    }
    const sharedPlugin = {
        name: 'react-ui-workbench-shared',
        setup(build) {
            build.onResolve({filter: shared}, async (args) => {
                if (args.pluginData?.workbenchShared) return undefined;
                const r = await build.resolve(args.path, {
                    kind: args.kind,
                    resolveDir: entryDir,
                    pluginData: {workbenchShared: true},
                });
                return r.errors.length
                    ? undefined
                    : {path: r.path, sideEffects: r.sideEffects};
            });
        },
    };

    const clients = new Set();
    let buildState = {ok: false, errors: [], version: 0};
    const broadcast = (event, data) => {
        for (const res of clients)
            res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const findStories = async () => {
        const files = [];
        const walk = async (dir) => {
            let entries;
            try {
                entries = await readdir(dir, {withFileTypes: true});
            } catch {
                return;
            }
            for (const e of entries) {
                if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
                const p = join(dir, e.name);
                if (e.isDirectory()) await walk(p);
                else if (STORY_FILE.test(e.name)) files.push(p);
            }
        };
        for (const d of storyDirs) await walk(d);
        return files.sort();
    };

    let storyFiles = await findStories();

    const workbenchPlugin = {
        name: 'react-ui-workbench',
        setup(build) {
            build.onResolve({filter: /^workbench:/}, (args) => ({
                path: args.path,
                namespace: 'workbench',
            }));
            build.onLoad({filter: /^workbench:entry$/, namespace: 'workbench'}, () => ({
                resolveDir: clientDir,
                loader: 'js',
                contents: [
                    `import './hook.ts';`,
                    `import ${JSON.stringify(entry)};`,
                    ...(options.capture
                        ? [`import {startCapture} from './capture.ts';`, `startCapture();`]
                        : [
                              `import {start} from './main.tsx';`,
                              `import stories from 'workbench:stories';`,
                              `start(stories, ${JSON.stringify({
                                  root,
                                  editorScheme: options.editorScheme,
                                  embedded: !!options.embedded,
                              })});`,
                          ]),
                ].join('\n'),
            }));
            build.onLoad(
                {filter: /^workbench:stories$/, namespace: 'workbench'},
                async () => {
                    storyFiles = await findStories();
                    const lines = storyFiles.map(
                        (f, i) => `import * as s${i} from ${JSON.stringify(f)};`
                    );
                    lines.push(
                        `export default [${storyFiles
                            .map(
                                (f, i) =>
                                    `{file: ${JSON.stringify(relative(root, f).split(sep).join('/'))}, module: s${i}}`
                            )
                            .join(',')}];`
                    );
                    return {
                        resolveDir: root,
                        loader: 'js',
                        contents: lines.join('\n'),
                        /* Rebuild when a story file is added or removed. */
                        watchDirs: storyDirs.filter((d) => existsSync(d)),
                    };
                }
            );
            build.onEnd((result) => {
                buildState = {
                    ok: result.errors.length === 0,
                    errors: result.errors.map((e) => esbuildMessage(e)),
                    version: buildState.version + 1,
                };
                if (buildState.ok) {
                    console.log(`[workbench] built (${storyFiles.length} story files)`);
                } else {
                    console.error(
                        '[workbench] build failed:\n' + buildState.errors.join('\n')
                    );
                }
                broadcast(buildState.ok ? 'reload' : 'error', buildState);
            });
        },
    };

    /* The project's tsconfig, but with the development JSX transform, which records
     * where each element is written (a "jsx" setting in tsconfig wins over esbuild's
     * own options). */
    const tsconfig = join(outdir, 'tsconfig.json');
    const projectTsconfig = join(root, 'tsconfig.json');
    await writeFile(
        tsconfig,
        JSON.stringify({
            ...(existsSync(projectTsconfig) ? {extends: projectTsconfig} : {}),
            compilerOptions: {
                jsx: 'react-jsxdev',
                ...(existsSync(projectTsconfig) ? {} : {experimentalDecorators: true}),
            },
        })
    );

    const ctx = await esbuild.context({
        tsconfig,
        entryPoints: {app: 'workbench:entry'},
        bundle: true,
        format: 'esm',
        target: 'es2022',
        outdir,
        sourcemap: 'linked',
        write: true,
        logLevel: 'silent',
        external: ['@wonderlandengine/api', '@wonderlandengine/api/*'],
        /* Development builds of React and react-reconciler: they record where each
         * element was written and let the inspector override props and state. */
        define: {'process.env.NODE_ENV': '"development"'},
        jsx: 'automatic',
        jsxDev: true,
        loader: {'.css': 'text'},
        plugins: [sharedPlugin, workbenchPlugin],
        absWorkingDir: root,
    });
    await ctx.rebuild().catch(() => {});
    await ctx.watch();

    const server = createServer(async (req, res) => {
        try {
            const url = new URL(req.url ?? '/', 'http://localhost');
            const path = decodeURIComponent(url.pathname);

            if (path === '/' || path === '/index.html') {
                return send(res, 200, MIME['.html'], await buildPage(importMap));
            }
            if (path === '/__wb/events') {
                res.writeHead(200, {
                    'content-type': 'text/event-stream',
                    'cache-control': 'no-cache',
                    connection: 'keep-alive',
                });
                res.write(`event: hello\ndata: ${JSON.stringify(buildState)}\n\n`);
                clients.add(res);
                req.on('close', () => clients.delete(res));
                return;
            }
            if (path === '/__wb/source' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req));
                const file = insideRoot(root, body.file);
                const text = await readFile(file, 'utf8');
                const edited = setJsxProp(text, file, body);
                if (edited !== text) await writeFile(file, edited);
                return send(
                    res,
                    200,
                    MIME['.json'],
                    JSON.stringify({changed: edited !== text})
                );
            }
            if (path.startsWith('/__wb/')) {
                return serveFile(res, safeJoin(outdir, path.slice('/__wb/'.length)));
            }
            if (bundleName && path === `/${bundleName}`) {
                /* The project's own bundle is never loaded: the page loads ours. */
                return send(res, 404, 'text/plain', 'Replaced by the workbench bundle');
            }
            return serveFile(res, safeJoin(deploy, path));
        } catch (e) {
            send(res, 500, 'text/plain', String(e?.stack ?? e));
        }
    });

    await new Promise((ok, fail) => {
        server.once('error', fail);
        server.listen(options.port, options.host, ok);
    });
    const address = server.address();
    const url = `http://${options.host === '0.0.0.0' ? 'localhost' : options.host}:${address.port}/`;

    return {
        url,
        async close() {
            for (const res of clients) res.end();
            server.close();
            await ctx.dispose();
        },
    };
}

async function buildPage(importMap) {
    const css = await readFile(join(clientDir, 'workbench.css'), 'utf8');
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>React UI Workbench</title>
<meta name="viewport" content="width=device-width, initial-scale=1" />
<script type="importmap">${importMap}</script>
<style>${css}</style>
<script type="module" src="/__wb/app.js"></script>
</head>
<body>
<div id="wb">
  <aside id="wb-stories"><header>Stories</header><nav id="wb-story-list"></nav></aside>
  <main id="wb-main">
    <div id="wb-toolbar"></div>
    <div id="wb-stage-scroll"><div id="wb-stage">
      <canvas id="canvas" tabindex="0"></canvas>
      <canvas id="wb-overlay"></canvas>
    </div></div>
    <div id="wb-status"></div>
  </main>
  <aside id="wb-inspector"></aside>
</div>
</body>
</html>`;
}

function hasPackage(fromDir, name) {
    for (let d = fromDir; ; d = dirname(d)) {
        if (existsSync(join(d, 'node_modules', name, 'package.json'))) return true;
        if (dirname(d) === d) return false;
    }
}

function esbuildMessage(m) {
    const loc = m.location
        ? `${m.location.file}:${m.location.line}:${m.location.column}: `
        : '';
    return `${loc}${m.text}`;
}

function insideRoot(root, file) {
    const p = isAbsolute(file) ? resolve(file) : resolve(root, file);
    const rel = relative(root, p);
    if (rel.startsWith('..') || isAbsolute(rel)) {
        throw new Error(`Refusing to edit a file outside the project: ${file}`);
    }
    if (!/\.(tsx|jsx)$/.test(p)) throw new Error(`Not a JSX source file: ${file}`);
    return p;
}

function safeJoin(base, path) {
    const p = resolve(base, '.' + sep + path);
    const rel = relative(base, p);
    return rel.startsWith('..') || isAbsolute(rel) ? null : p;
}

function readBody(req) {
    return new Promise((ok, fail) => {
        let data = '';
        req.setEncoding('utf8');
        req.on('data', (c) => {
            data += c;
            if (data.length > 32 * 1024 * 1024) fail(new Error('Request too large'));
        });
        req.on('end', () => ok(data));
        req.on('error', fail);
    });
}

function send(res, status, type, body) {
    res.writeHead(status, {'content-type': type, 'cache-control': 'no-store'});
    res.end(body);
}

function serveFile(res, file) {
    if (!file || !existsSync(file) || !statSync(file).isFile()) {
        return send(res, 404, 'text/plain', 'Not found');
    }
    res.writeHead(200, {
        'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
        'cache-control': 'no-store',
    });
    createReadStream(file).pipe(res);
}
