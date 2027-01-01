import {describe, expect, it, vi} from 'vitest';
import {MeshAttribute, WonderlandEngine} from '@wonderlandengine/api';
import {
    insetRectangle,
    roundedRectangleBevel,
    roundedRectangleSides,
} from '../../js/components/rounded-rectangle-mesh.js';

/** Run a mesh function and collect what it writes. */
function collect(create: (engine: WonderlandEngine) => void) {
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
    create(engine);
    return {
        positions: data[MeshAttribute.Position],
        normals: data[MeshAttribute.Normal],
        indices,
    };
}

type Corners = Parameters<typeof roundedRectangleBevel>[6];
const ROUND: Corners = {tl: true, tr: true, br: true, bl: true};
const MIXED: Corners = {tl: false, tr: true, br: false, bl: true};

function build(borderSize: number, corners?: Corners) {
    return collect((engine) =>
        roundedRectangleSides(engine, 100, 60, 10, 4, borderSize, corners)
    );
}

describe('roundedRectangleBevel', () => {
    const buildBevel = (segments: number, corners = ROUND, rounding = 10, border = 0) =>
        collect((engine) =>
            roundedRectangleBevel(
                engine,
                100,
                60,
                rounding,
                4,
                border,
                corners,
                6,
                segments
            )
        );

    it('connects the walls to the inset front face', () => {
        for (const border of [0, 5]) {
            const {positions} = buildBevel(3, ROUND, 10, border);
            const extent = (z: number) => {
                const row = positions.filter((p) => Math.abs(p[2] - z) < 1e-9);
                return [0, 1].map((k) => Math.max(...row.map((p) => p[k])));
            };
            expect(extent(-6)[0]).toBeCloseTo(50 + border);
            expect(extent(-6)[1]).toBeCloseTo(30 + border);
            expect(extent(0)[0]).toBeCloseTo(44 + border);
            expect(extent(0)[1]).toBeCloseTo(24 + border);
        }
    });

    it('faces along its normals, for chamfers and rounded edges', () => {
        for (const segments of [1, 4]) {
            for (const corners of [ROUND, MIXED]) {
                /* Also with corners that are sharper than the bevel */
                for (const rounding of [10, 2, 0]) {
                    const {positions, normals, indices} = buildBevel(
                        segments,
                        corners,
                        rounding
                    );
                    for (let i = 0; i < indices.length; i += 3) {
                        const [a, b, c] = indices.slice(i, i + 3).map((v) => positions[v]);
                        const u = b.map((v, k) => v - a[k]);
                        const v = c.map((w, k) => w - a[k]);
                        const face = [
                            u[1] * v[2] - u[2] * v[1],
                            u[2] * v[0] - u[0] * v[2],
                            u[0] * v[1] - u[1] * v[0],
                        ];
                        if (Math.hypot(...face) < 1e-6) continue;
                        const n = normals[indices[i]];
                        expect(Math.hypot(...n)).toBeCloseTo(1);
                        expect(
                            face[0] * n[0] + face[1] * n[1] + face[2] * n[2]
                        ).toBeGreaterThan(0);
                    }
                }
            }
        }
    });
});

describe('insetRectangle', () => {
    it('keeps rounded corners parallel and does not invert sharp ones', () => {
        expect(insetRectangle({sw: 100, sh: 60, rounding: 10}, 6)).toEqual({
            sw: 88,
            sh: 48,
            rounding: 4,
        });
        expect(insetRectangle({sw: 100, sh: 60, rounding: 2}, 6).rounding).toBe(0);
        expect(insetRectangle({sw: 100, sh: 60}, 6)).toEqual({sw: 88, sh: 48});
    });
});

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
