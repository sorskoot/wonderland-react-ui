import {expect, test} from '@playwright/test';
import {openScenario} from './scenario';

/* Compares the CPU cost per frame of animating a panel through React with a native press.
 * Prints a table; only the machine-independent counts are asserted. */
for (const rows of [0, 200]) {
    test(`cost per animated frame with ${rows} extra rows`, async ({page}, testInfo) => {
        test.skip(testInfo.project.name !== 'worldspace', 'One project is enough');
        await openScenario(page, 'depth', 'Lit');
        const result = await page.evaluate(async (rowCount) => {
            const engine = window.WL! as any;
            const find = (objects: any[]): any =>
                objects.reduce(
                    (ui, o) => ui ?? o.getComponent('react-ui') ?? find(o.children),
                    null
                );
            const ui = find(engine.scene.children);
            const probe = window.depthProbe;
            probe.setRows(rowCount);
            ui.update(0);

            const wrappers = ui.ctx.wrappers as any[];
            const native = wrappers.find((w) => w.props.pressDepth && !w.props.onDown);
            const button = wrappers.find((w) => w.props.pressDepth && w.props.onDown);

            let i = 0;
            const cases: Record<string, () => void> = {
                idle: () => ui.update(0),
                'native press': () => {
                    native.press = 0.5;
                    native.pressedBy.add('bench');
                    ui.ctx.pressing.add(native);
                    ui.update(0.001);
                },
                'React z': () => {
                    probe.setZ(0.001 * (1 + (i % 7)));
                    ui.update(0);
                },
                'React top': () => {
                    probe.setTop(1 + (i % 7));
                    ui.update(0);
                },
                'Button hover color (per change)': () => {
                    if (i % 2) button.props.onHover({});
                    else button.props.onUnhover({});
                    ui.update(0);
                },
            };

            const wasm = engine.wasm;
            const names = Object.keys(wasm).filter(
                (k) => k.startsWith('_wl_') && typeof wasm[k] === 'function'
            );
            const table: Record<string, {us: number; nativeCalls: number}> = {};
            for (const [name, run] of Object.entries(cases)) {
                for (i = 0; i < 200; i++) run();
                /* Timers are coarse, so size each batch to take about 20 ms. */
                let size = 50;
                const batch = () => {
                    const start = performance.now();
                    for (let k = 0; k < size; k++, i++) run();
                    return performance.now() - start;
                };
                while (batch() < 20 && size < 1e6) size *= 2;
                const samples = Array.from({length: 11}, () => batch() / size);
                samples.sort((a, b) => a - b);

                let calls = 0;
                const originals = names.map((k) => wasm[k]);
                names.forEach((k, n) => {
                    wasm[k] = (...args: unknown[]) => {
                        calls++;
                        return originals[n](...args);
                    };
                });
                for (let k = 0; k < 14; k++, i++) run();
                names.forEach((k, n) => (wasm[k] = originals[n]));
                table[name] = {us: 1000 * samples[5], nativeCalls: calls / 14};
            }
            native.pressedBy.clear();
            return {nodes: wrappers.length, table};
        }, rows);

        console.log(`${result.nodes} nodes\n${JSON.stringify(result.table, null, 1)}`);
        expect(result.table['idle'].nativeCalls).toBe(0);
        expect(result.table['native press'].nativeCalls).toBeLessThan(10);
        expect(result.table['React z'].nativeCalls).toBeGreaterThan(10);
    });
}
