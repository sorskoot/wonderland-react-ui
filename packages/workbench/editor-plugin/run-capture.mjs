/**
 * Runs `react-ui-workbench capture` in a separate Node.js process.
 *
 * The Wonderland Editor runs plugins in its embedded Node.js (18.x), which Playwright
 * does not support, and on the editor's own thread, so in-process work freezes it.
 * The child process uses `REACT_UI_WORKBENCH_NODE` if set, else `node` from PATH.
 */
import {execFile, spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

const execFileAsync = promisify(execFile);
const CLI = fileURLToPath(new URL('../bin/react-ui-workbench.mjs', import.meta.url));
export const MIN_NODE_MAJOR = 20;

/** The Node.js executable for the capture; throws if missing or too old. */
export async function nodeExecutable(env = process.env) {
    const node = env.REACT_UI_WORKBENCH_NODE || 'node';
    let version;
    try {
        const {stdout} = await execFileAsync(node, ['--version'], {windowsHide: true});
        version = stdout.trim();
    } catch (e) {
        throw new Error(
            `Could not run '${node}' (${e.code ?? e.message}). Install Node.js ` +
                `${MIN_NODE_MAJOR}+ or set REACT_UI_WORKBENCH_NODE to its executable.`
        );
    }
    const major = Number(/^v(\d+)/.exec(version)?.[1]);
    if (!(major >= MIN_NODE_MAJOR)) {
        throw new Error(
            `'${node}' is Node.js ${version}; the capture needs ${MIN_NODE_MAJOR}+. ` +
                'Set REACT_UI_WORKBENCH_NODE to a newer executable.'
        );
    }
    return node;
}

/**
 * Runs the capture with `args` in `cwd`, forwarding its output to `log`.
 * Resolves to the number of UIs that failed; rejects if the process fails.
 */
export async function runCapture(args, {cwd, env = process.env, log = console} = {}) {
    const node = await nodeExecutable(env);
    return new Promise((resolve, reject) => {
        const child = spawn(node, [CLI, 'capture', ...args], {cwd, env, windowsHide: true});
        let failed = 0;
        let lastError = '';
        const forward = (stream, isError) => {
            let pending = '';
            stream.setEncoding('utf8');
            stream.on('data', (chunk) => {
                const lines = (pending + chunk).split(/\r?\n/);
                pending = lines.pop();
                for (const line of lines) {
                    if (!line) {
                        continue;
                    }
                    if (isError) {
                        log.error(`[react-ui-previews] ${line}`);
                        lastError = line;
                        if (line.startsWith('[capture] failed: ')) {
                            ++failed;
                        }
                    } else {
                        log.log(`[react-ui-previews] ${line}`);
                    }
                }
            });
        };
        forward(child.stdout, false);
        forward(child.stderr, true);
        child.on('error', reject);
        child.on('close', (code) => {
            if (code === 0) {
                resolve(failed);
            } else {
                reject(
                    new Error(
                        `Capture exited with code ${code}` +
                            (lastError ? `: ${lastError}` : '')
                    )
                );
            }
        });
    });
}
