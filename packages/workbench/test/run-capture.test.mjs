import {describe, expect, it} from 'vitest';
import {nodeExecutable, runCapture} from '../editor-plugin/run-capture.mjs';

describe('nodeExecutable', () => {
    it('accepts the Node.js on PATH when it is new enough', async () => {
        await expect(
            nodeExecutable({...process.env, REACT_UI_WORKBENCH_NODE: ''})
        ).resolves.toBe('node');
    });

    it('uses REACT_UI_WORKBENCH_NODE and explains a missing executable', async () => {
        await expect(
            nodeExecutable({REACT_UI_WORKBENCH_NODE: process.execPath})
        ).resolves.toBe(process.execPath);
        await expect(
            nodeExecutable({REACT_UI_WORKBENCH_NODE: 'does-not-exist-node'})
        ).rejects.toThrow(/REACT_UI_WORKBENCH_NODE/);
    });
});

describe('runCapture', () => {
    it('rejects with the CLI error line when the capture fails', async () => {
        const lines = [];
        const log = {log: (l) => lines.push(l), error: (l) => lines.push(l)};
        await expect(
            runCapture(['--root', '.', '--deploy', 'no-such-deploy'], {
                env: {...process.env, REACT_UI_WORKBENCH_NODE: process.execPath},
                log,
            })
        ).rejects.toThrow(/\[capture\] error: No packaged project/);
        expect(lines.some((l) => l.startsWith('[react-ui-previews] '))).toBe(true);
    });
});
