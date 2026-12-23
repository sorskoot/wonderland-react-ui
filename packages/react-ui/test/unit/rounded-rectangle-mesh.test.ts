import {describe, expect, it, vi} from 'vitest';
import {MeshAttribute, WonderlandEngine} from '@wonderlandengine/api';
import {roundedRectangleSides} from '../../js/components/rounded-rectangle-mesh.js';

function build(borderSize: number, corners?: Parameters<typeof roundedRectangleSides>[6]) {
    const data: Record<number, number[][]> = {};
    let indices: number[] = [];
    const engine = {
        meshes: {
            create: vi.fn(({indexData, vertexCount}) => {
                indices = Array.from(indexData);
                return {
                    vertexCount,
                    attribute: (a: MeshAttribute) => {
                        const values = (data[a] ??= []);
                        return {set: (i: number, v: number[]) => (values[i] = v)};
                    },
                    update: vi.fn(),
                };
            }),
        },
    } as unknown as WonderlandEngine;
    roundedRectangleSides(engine, 100, 60, 10, 4, borderSize, corners);
    return {
        positions: data[MeshAttribute.Position],
        normals: data[MeshAttribute.Normal],
        indices,
    };
}

describe('roundedRectangleSides', () => {
    it('follows the outer edge of the border from z = 0 to z = 1', () => {
        const {positions} = build(5);
        expect(Math.max(...positions.map((p) => p[0]))).toBeCloseTo(55);
        expect(Math.min(...positions.map((p) => p[1]))).toBeCloseTo(-35);
        expect(new Set(positions.map((p) => p[2]))).toEqual(new Set([0, 1]));
    });

    it('winds every wall so that it faces along its normals', () => {
        for (const corners of [undefined, {tl: false, tr: true, br: false, bl: true}]) {
            const {positions, normals, indices} = build(0, corners);
            for (let i = 0; i < indices.length; i += 3) {
                const [a, b, c] = indices.slice(i, i + 3).map((v) => positions[v]);
                const u = b.map((v, k) => v - a[k]);
                const v = c.map((w, k) => w - a[k]);
                const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2]];
                /* Square corners collapse into zero-width walls. */
                if (Math.hypot(...face) < 1e-6) continue;
                const n = normals[indices[i]];
                expect(face[0] * n[0] + face[1] * n[1]).toBeGreaterThan(0);
            }
        }
    });

    it('puts square corners on the corner of the rectangle', () => {
        const {positions} = build(0, {tl: false, tr: false, br: false, bl: false});
        for (const [x, y] of positions) {
            expect(Math.abs(x)).toBeCloseTo(50);
            expect(Math.abs(y)).toBeCloseTo(30);
        }
    });
});
