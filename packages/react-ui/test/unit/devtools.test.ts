import {afterEach, describe, expect, it, vi} from 'vitest';
import {
    _registerRoot,
    _renderElement,
    _unregisterRoot,
    getLayoutRect,
    getRoots,
    getWorldCorners,
    setRenderOverride,
    subscribeRoots,
    type DevtoolsNode,
    type DevtoolsRoot,
} from '../../js/devtools.js';

function node(
    left: number,
    top: number,
    width: number,
    height: number,
    parent: DevtoolsNode | null = null
): DevtoolsNode {
    const n: DevtoolsNode = {
        tag: 'container',
        props: {},
        parent,
        children: [],
        object: null,
        node: {
            getComputedLeft: () => left,
            getComputedTop: () => top,
            getComputedWidth: () => width,
            getComputedHeight: () => height,
        },
    };
    parent?.children.push(n);
    return n;
}

function root(scale = [1, 1, 1], position = [0, 0, 0]): DevtoolsRoot {
    return {
        object: {
            getScalingWorld: (out: Float32Array) => out.set(scale) ?? out,
            /* Translation only, like transformPointWorld() ignoring scale. */
            transformPointWorld: (out: Float32Array, p: number[]) => {
                out.set([p[0] + position[0], p[1] + position[1], p[2] + position[2]]);
                return out;
            },
        } as any,
        space: 0,
        scaling: [0.01, 0.01],
        width: 100,
        height: 100,
        ctx: null,
        needsUpdate: false,
        rerender: vi.fn(),
    };
}

afterEach(() => {
    setRenderOverride(null);
    getRoots().forEach(_unregisterRoot);
});

describe('devtools', () => {
    it('getLayoutRect sums the offsets of all ancestors', () => {
        const a = node(10, 20, 300, 400);
        const b = node(5, 7, 50, 60, a);
        const c = node(1, 2, 3, 4, b);
        expect(getLayoutRect(c)).toEqual({x: 16, y: 29, width: 3, height: 4});
    });

    it('getWorldCorners maps layout to world, y down to y up, with world scale', () => {
        const r = root([2, 2, 2], [1, 0, 0]);
        const n = node(0, 0, 100, 50);
        const corners = getWorldCorners(r, n).map((c) => [...c].map((v) => +v.toFixed(5)));
        /* 100 units × 0.01 scaling × 2 world scale = 2 */
        expect(corners).toEqual([
            [1, 0, 0],
            [3, 0, 0],
            [3, -1, 0],
            [1, -1, 0],
        ]);
    });

    it('tracks roots and notifies listeners', () => {
        const events: string[] = [];
        const off = subscribeRoots((_r, e) => events.push(e));
        const r = root();
        _registerRoot(r);
        expect(getRoots()).toEqual([r]);
        _unregisterRoot(r);
        _unregisterRoot(r);
        off();
        _registerRoot(r);
        expect(events).toEqual(['mount', 'unmount']);
    });

    it('a render override replaces the element and re-renders mounted roots', () => {
        const r = root();
        _registerRoot(r);
        const own = () => 'own';
        expect(_renderElement(r, own)).toBe('own');

        setRenderOverride(() => 'override');
        expect(r.rerender).toHaveBeenCalledTimes(1);
        expect(_renderElement(r, own)).toBe('override');

        /* undefined keeps the root's own render() */
        setRenderOverride(() => undefined);
        expect(_renderElement(r, own)).toBe('own');
    });
});
