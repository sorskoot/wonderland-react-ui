// @ts-check
/**
 * VS Code shell around the React UI Workbench.
 *
 * Starts the workbench server for the project (`react-ui-workbench serve`), shows it in a
 * webview panel beside the editor, adds a "Preview" CodeLens to every story in a
 * `*.ui.tsx` file, and opens source locations the workbench asks for ("open in editor",
 * click-to-source) in this window.
 */
const vscode = require('vscode');
const {spawn} = require('node:child_process');
const {existsSync} = require('node:fs');
const path = require('node:path');

/** @type {Map<string, {proc: import('node:child_process').ChildProcess, url: Promise<string>}>} */
const servers = new Map();
/** @type {vscode.WebviewPanel | undefined} */
let panel;
let panelRoot = '';
/** @type {vscode.OutputChannel} */
let output;

/** @param {vscode.ExtensionContext} context */
function activate(context) {
    output = vscode.window.createOutputChannel('React UI Workbench');
    context.subscriptions.push(
        output,
        vscode.commands.registerCommand('reactUiWorkbench.open', (storyId, file) =>
            open(storyId, file)
        ),
        vscode.commands.registerCommand('reactUiWorkbench.stop', stopAll),
        vscode.languages.registerCodeLensProvider(
            {pattern: '**/*.ui.{tsx,jsx,ts,js}'},
            {provideCodeLenses}
        )
    );
}

function deactivate() {
    stopAll();
}

/** Project root: nearest folder upwards with react-ui-workbench.json, else a .wlp. */
function findRoot(file) {
    let dir = file ? path.dirname(file) : undefined;
    while (dir) {
        if (existsSync(path.join(dir, 'react-ui-workbench.json'))) return dir;
        const parent = path.dirname(dir);
        if (parent === dir) break;
        dir = parent;
    }
    dir = file ? path.dirname(file) : undefined;
    while (dir) {
        try {
            if (
                require('node:fs')
                    .readdirSync(dir)
                    .some((f) => f.endsWith('.wlp'))
            )
                return dir;
        } catch {
            /* Unreadable directory. */
        }
        const parent = path.dirname(dir);
        if (parent === dir) break;
        dir = parent;
    }
    return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

/** The workbench CLI installed for the project. */
function findCli(root) {
    try {
        const pkg = require.resolve('@wonderlandengine/react-ui-workbench/package.json', {
            paths: [root],
        });
        return path.join(path.dirname(pkg), 'bin', 'react-ui-workbench.mjs');
    } catch {
        /* Not resolvable through exports, try node_modules directly. */
    }
    for (let dir = root; ; dir = path.dirname(dir)) {
        const p = path.join(
            dir,
            'node_modules',
            '@wonderlandengine',
            'react-ui-workbench',
            'bin',
            'react-ui-workbench.mjs'
        );
        if (existsSync(p)) return p;
        if (path.dirname(dir) === dir) return null;
    }
}

function ensureServer(root) {
    const running = servers.get(root);
    if (running && running.proc.exitCode === null) return running.url;

    const cli = findCli(root);
    if (!cli) {
        return Promise.reject(
            new Error(
                'The workbench is not installed. Run: npm i -D @wonderlandengine/react-ui-workbench'
            )
        );
    }
    const config = vscode.workspace.getConfiguration('reactUiWorkbench');
    const args = [cli, 'serve', '--root', root, '--port', '0', '--embedded', 'true'];
    if (config.get('deploy')) args.push('--deploy', String(config.get('deploy')));

    output.appendLine(`> ${config.get('nodePath')} ${args.join(' ')}`);
    const proc = spawn(String(config.get('nodePath') || 'node'), args, {cwd: root});
    const url = new Promise((ok, fail) => {
        let buffer = '';
        const onData = (/** @type {Buffer} */ d) => {
            const text = d.toString();
            output.append(text);
            buffer += text;
            const m = /\[workbench\] (http:\/\/\S+)/.exec(buffer);
            if (m) ok(m[1]);
        };
        proc.stdout.on('data', onData);
        proc.stderr.on('data', (d) => output.append(d.toString()));
        proc.on('exit', (code) => {
            servers.delete(root);
            fail(new Error(`Workbench exited with code ${code}. See the output panel.`));
        });
    });
    servers.set(root, {proc, url});
    return url;
}

function stopAll() {
    for (const {proc} of servers.values()) proc.kill();
    servers.clear();
}

/**
 * @param {string} [storyId] `<file relative to root>:<export>`
 * @param {string} [file] Absolute path of a file in the project.
 */
async function open(storyId, file) {
    file ??= vscode.window.activeTextEditor?.document.uri.fsPath;
    const root = findRoot(file);
    if (!root) {
        vscode.window.showErrorMessage(
            'Open a folder with a Wonderland Engine project first.'
        );
        return;
    }
    let url;
    try {
        url = await vscode.window.withProgress(
            {
                location: vscode.ProgressLocation.Window,
                title: 'Starting React UI Workbench',
            },
            () => ensureServer(root)
        );
    } catch (e) {
        output.show(true);
        vscode.window.showErrorMessage(String(/** @type {Error} */ (e).message));
        return;
    }
    const external = await vscode.env.asExternalUri(vscode.Uri.parse(url));
    const src = external.toString(true);

    if (panel && panelRoot === root) {
        panel.reveal(vscode.ViewColumn.Beside, true);
        if (storyId) panel.webview.postMessage({type: 'select-story', id: storyId});
        return;
    }
    panel?.dispose();
    panelRoot = root;
    panel = vscode.window.createWebviewPanel(
        'reactUiWorkbench',
        'React UI Workbench',
        {viewColumn: vscode.ViewColumn.Beside, preserveFocus: true},
        {enableScripts: true, retainContextWhenHidden: true}
    );
    panel.onDidDispose(() => (panel = undefined));
    panel.webview.html = html(src, storyId);
    panel.webview.onDidReceiveMessage(async (m) => {
        if (m?.type !== 'open-source') return;
        const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(m.file));
        const pos = new vscode.Position(Math.max(0, m.line - 1), Math.max(0, m.column - 1));
        await vscode.window.showTextDocument(doc, {
            viewColumn: vscode.ViewColumn.One,
            selection: new vscode.Range(pos, pos),
        });
    });
}

/** The webview hosts the workbench page in an iframe and relays messages both ways. */
function html(src, storyId) {
    const origin = new URL(src).origin;
    const frameSrc = storyId ? `${src}#${encodeURIComponent(storyId)}` : src;
    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy"
  content="default-src 'none'; frame-src ${origin}; script-src 'unsafe-inline'; style-src 'unsafe-inline';">
<style>html,body,iframe{margin:0;padding:0;border:0;width:100%;height:100%;overflow:hidden;background:#1e1f22}</style>
</head>
<body>
<iframe id="wb" src="${frameSrc}" allow="cross-origin-isolated; clipboard-write"></iframe>
<script>
const vscode = acquireVsCodeApi();
const frame = document.getElementById('wb');
window.addEventListener('message', (e) => {
    if (e.source === frame.contentWindow) {
        vscode.postMessage(e.data);
    } else if (e.data && e.data.type === 'select-story') {
        frame.contentWindow.postMessage(e.data, ${JSON.stringify(origin)});
    }
});
</script>
</body>
</html>`;
}

/** "Preview" above every exported story of a story file. */
function provideCodeLenses(/** @type {vscode.TextDocument} */ doc) {
    const root = findRoot(doc.uri.fsPath);
    if (!root) return [];
    const rel = path.relative(root, doc.uri.fsPath).split(path.sep).join('/');
    const lenses = [];
    const re = /^export\s+(?:const|function|let)\s+([A-Za-z_$][\w$]*)/gm;
    const text = doc.getText();
    let m;
    while ((m = re.exec(text))) {
        const pos = doc.positionAt(m.index);
        lenses.push(
            new vscode.CodeLens(new vscode.Range(pos, pos), {
                title: '▶ Preview in Wonderland',
                command: 'reactUiWorkbench.open',
                arguments: [`${rel}:${m[1]}`, doc.uri.fsPath],
            })
        );
    }
    return lenses;
}

module.exports = {activate, deactivate};
