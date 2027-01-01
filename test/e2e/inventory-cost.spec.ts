import {expect, test} from '@playwright/test';
import {openScenario} from './scenario';

/* Measures the demo's inventory with the library's current source. Prints a table; only the
 * machine-independent counts are asserted. */
for (const vertices of [0, 20_000]) {
    const name = vertices ? `models of ${vertices} vertices` : `the demo's models`;
    test(`cost of an inventory with ${name}`, async ({page}, testInfo) => {
        test.skip(
            testInfo.project.name !== 'worldspace',
            'Only the world-space demo has the inventory'
        );
        await openScenario(page, 'sliders', 'Settings');
        await page.waitForFunction(() => {
            const ui = window
                .WL!.scene.findByName('Inventory')[0]
                ?.getComponent('inventory');
            return (ui as any)?.ctx?.wrappers.some((w: any) => w.model);
        });
        const result = await page.evaluate((vertexCount) => {
            const engine = window.WL! as any;
            const object = engine.scene.findByName('Inventory')[0];
            const ui = object.getComponent('inventory');
            const {wasm} = engine;
            const names = Object.keys(wasm).filter(
                (k) => k.startsWith('_wl_') && typeof wasm[k] === 'function'
            );
            const countCalls = (run: () => void) => {
                let calls = 0;
                const originals = names.map((k) => wasm[k]);
                names.forEach((k, n) => {
                    wasm[k] = (...args: unknown[]) => {
                        calls++;
                        return originals[n](...args);
                    };
                });
                run();
                names.forEach((k, n) => (wasm[k] = originals[n]));
                return calls;
            };
            const median = (values: number[]) =>
                values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

            const slider = () => ui.ctx.wrappers.find((w: any) => w.slider).props;
            const setSlots = (count: number) => {
                slider().onChangeEnd(count);
                ui.update(0);
            };
            const slots = () =>
                ui.ctx.wrappers.filter((w: any) => w.props.pressDepth === 7) as any[];

            if (vertexCount) {
                setSlots(6);
                for (const item of ui.items.children) {
                    const mesh = engine.meshes.create({vertexCount});
                    const positions = mesh.attribute(0);
                    for (let i = 0; i < vertexCount; i++) {
                        positions.set(i, [Math.sin(i), Math.cos(i), Math.sin(3 * i)]);
                    }
                    mesh.update();
                    item.children[0].getComponent('mesh').mesh = mesh;
                }
            }

            const resources = () => [engine.meshes.count, engine.materials.count];
            setSlots(24);
            setSlots(6);
            const before = resources();
            const add: number[] = [];
            const remove: number[] = [];
            for (let i = 0; i < 9; i++) {
                let start = performance.now();
                setSlots(24);
                add.push(performance.now() - start);
                start = performance.now();
                setSlots(6);
                remove.push(performance.now() - start);
            }
            const after = resources();
            setSlots(48);

            let i = 0;
            const select = () => {
                slots()[i++ % 48].props.onClick({});
                ui.update(0);
            };
            const selecting = Array.from({length: 40}, () => {
                const start = performance.now();
                select();
                return performance.now() - start;
            });

            const turnAll = ui.ctx.wrappers.find((w: any) => w.props.pressDepth === 8);
            turnAll.props.onClick({});
            ui.update(0);
            const frames = 2000;
            const time = () => {
                const start = performance.now();
                for (let k = 0; k < frames; k++) ui.update(0.0001);
                return (performance.now() - start) / frames;
            };
            time();
            return {
                'add 18 slots (ms)': median(add),
                'remove 18 slots (ms)': median(remove),
                'select, 48 slots (ms)': median(selecting),
                'turn 49 models, per frame (ms)': median(Array.from({length: 7}, time)),
                'engine calls per frame': countCalls(() => ui.update(0.0001)),
                'meshes and materials': {before, after},
                models: ui.ctx.wrappers.filter((w: any) => w.model).length,
            };
        }, vertices);
        console.log(JSON.stringify(result, null, 1));
        expect(result.models).toBe(49);
        /* Removed slots must not leave anything behind. */
        const {before, after} = result['meshes and materials'];
        expect(after).toEqual(before);
        expect(result['engine calls per frame']).toBeLessThanOrEqual(3 * 49);
    });
}
