import {
    Component,
    Mesh,
    MeshAttribute,
    MeshComponent,
    MeshIndexType,
    WonderlandEngine,
} from '@wonderlandengine/api';
import {property} from '@wonderlandengine/api/decorators.js';

const AxisZ = [0, 0, 1];

export function roundedRectangle(
    engine: WonderlandEngine,
    width: number,
    height: number,
    roundness: number,
    resolution: number,
    corners: {tl: boolean; tr: boolean; br: boolean; bl: boolean} = {
        tl: true,
        tr: true,
        br: true,
        bl: true,
    },
    oldMesh?: Mesh | null
): Mesh {
    const vertexCount = 4 + 8 + 4 * (resolution - 1);

    let mesh = null;
    if (oldMesh && oldMesh.vertexCount == vertexCount) {
        mesh = oldMesh;
    }

    if (!mesh) {
        const indexData = new Uint16Array(3 * 4 * resolution + 5 * 6);
        /* Planes */
        // prettier-ignore
        indexData.set([
            /* Center plane */
            0, 2, 1, 2, 0, 3,
            /* Top plane */
            0, 1, 4, 1, 5, 4,
            /* Right plane */
            2, 6, 1, 6, 2, 7,
            /* Bottom plane */
            3, 8, 2, 8, 3, 9,
            /* Left plane */
            0, 10, 3, 10, 0, 11
        ]);

        let offset = 30;
        for (let c = 0; c < 4; ++c) {
            const start = 4 + ((2 * c + 7) % 8);
            const end = 4 + 2 * c;

            let last = start;
            for (let r = 1; r < resolution; ++r, offset += 3) {
                const next = 11 + c * (resolution - 1) + r;
                indexData.set([last, c, next], offset);
                last = next;
            }
            indexData.set([last, c, end], offset);
            offset += 3;
        }
        mesh = engine.meshes.create({
            indexData,
            vertexCount,
            indexType: MeshIndexType.UnsignedShort,
        });
    }

    const pos = mesh.attribute(MeshAttribute.Position)!;

    const w = width * 0.5;
    const h = height * 0.5;
    const iw = w - roundness;
    const ih = h - roundness;
    // prettier-ignore
    pos?.set(0, [
        /* 0 */
        -iw, ih, 0,
        /* 1 */
        iw, ih, 0,
        /* 2 */
        iw, -ih, 0,
        /* 3 */
        -iw, -ih, 0,
        /* 4 */
        -iw, h, 0,
        /* 5 */
        iw, h, 0,
        /* 6 */
        w, ih, 0,
        /* 7 */
        w, -ih, 0,
        /* 8 */
        iw, -h, 0,
        /* 9 */
        -iw, -h, 0,
        /* 10 */
        -w, -ih, 0,
        /* 11 */
        -w, ih, 0,
    ])

    const angleIncrement = Math.PI / 2 / resolution;
    const offset0 = 11;
    const offset1 = 11 + 1 * (resolution - 1);
    const offset2 = 11 + 2 * (resolution - 1);
    const offset3 = 11 + 3 * (resolution - 1);
    for (let i = 1; i < resolution; ++i) {
        const angle = angleIncrement * i;
        const x = Math.sin(angle) * roundness;
        const y = Math.cos(angle) * roundness;

        const r = roundness;
        if (corners.tl) {
            pos.set(offset0 + i, [-iw - y, ih + x, 0]);
        } else {
            pos.set(offset0 + i, [-iw - r, ih + r, 0]);
        }
        if (corners.tr) {
            pos.set(offset1 + i, [iw + x, ih + y, 0]);
        } else {
            pos.set(offset1 + i, [iw + r, ih + r, 0]);
        }
        if (corners.br) {
            pos.set(offset2 + i, [iw + y, -ih - x, 0]);
        } else {
            pos.set(offset2 + i, [iw + r, -ih - r, 0]);
        }
        if (corners.bl) {
            pos.set(offset3 + i, [-iw - x, -ih - y, 0]);
        } else {
            pos.set(offset3 + i, [-iw - r, -ih - r, 0]);
        }
    }

    const texCoords = mesh.attribute(MeshAttribute.TextureCoordinate);
    const tempPos = new Float32Array(3);
    const tempUV = new Float32Array(2);
    if (texCoords) {
        for (let i = 0; i < vertexCount; ++i) {
            pos.get(i, tempPos);
            tempUV[0] = (tempPos[0] + w) / width;
            tempUV[1] = (tempPos[1] + h) / height;
            texCoords.set(i, tempUV);
        }
    }

    const norm = mesh.attribute(MeshAttribute.Normal);
    if (norm) {
        for (let i = 0; i < vertexCount; ++i) {
            norm.set(i, AxisZ);
        }
    }

    mesh.update();
    return mesh;
}

export function roundedRectangleOutline(
    engine: WonderlandEngine,
    width: number,
    height: number,
    roundness: number,
    resolution: number,
    borderSize: number,
    corners: {tl: boolean; tr: boolean; br: boolean; bl: boolean} = {
        tl: true,
        tr: true,
        br: true,
        bl: true,
    },
    oldMesh?: Mesh | null
): Mesh {
    const vertexCount = 2 * 4 * (resolution + 1);

    let mesh = null;
    if (oldMesh && oldMesh.vertexCount == vertexCount) {
        mesh = oldMesh;
    }

    if (!mesh) {
        const indexData = new Uint16Array(vertexCount * 3);
        const quads = vertexCount / 2;
        for (let q = 0; q < quads - 1; ++q) {
            const o = q * 6;
            indexData.set([q, q + 1, quads + q], o);
            indexData.set([quads + q, q + 1, quads + q + 1], o + 3);
        }

        /* Final loop closing quad */
        const o = quads * 6 - 6;
        indexData.set([quads - 1, 0, quads + quads - 1], o);
        indexData.set([quads + quads - 1, 0, quads], o + 3);

        mesh = engine.meshes.create({
            indexData,
            vertexCount,
            indexType: MeshIndexType.UnsignedShort,
        });
    }
    const pos = mesh.attribute(MeshAttribute.Position)!;

    const w = width * 0.5;
    const h = height * 0.5;
    const angleIncrement = Math.PI / 2 / resolution;
    for (let b = 0; b < 2; ++b) {
        const offset0 = b == 0 ? 0 : vertexCount / 2;
        const offset1 = offset0 + 1 * (resolution + 1);
        const offset2 = offset0 + 2 * (resolution + 1);
        const offset3 = offset0 + 3 * (resolution + 1);

        const bs = b * borderSize;
        const iw = w - roundness;
        const ih = h - roundness;

        for (let i = 0; i <= resolution; ++i) {
            const angle = angleIncrement * i;
            const x = Math.sin(angle) * (roundness + bs);
            const y = Math.cos(angle) * (roundness + bs);

            const r = roundness;
            if (corners.tl) {
                pos.set(offset0 + i, [-iw - y, ih + x, 0]);
            } else {
                pos.set(offset0 + i, [-iw - r, ih + r, 0]);
            }
            if (corners.tr) {
                pos.set(offset1 + i, [iw + x, ih + y, 0]);
            } else {
                pos.set(offset1 + i, [iw + r, ih + r, 0]);
            }
            if (corners.br) {
                pos.set(offset2 + i, [iw + y, -ih - x, 0]);
            } else {
                pos.set(offset2 + i, [iw + r, -ih - r, 0]);
            }
            if (corners.bl) {
                pos.set(offset3 + i, [-iw - x, -ih - y, 0]);
            } else {
                pos.set(offset3 + i, [-iw - r, -ih - r, 0]);
            }
        }
    }

    const texCoords = mesh.attribute(MeshAttribute.TextureCoordinate);
    const tempPos = new Float32Array(3);
    const tempUV = new Float32Array(2);
    if (texCoords) {
        for (let i = 0; i < vertexCount; ++i) {
            pos.get(i, tempPos);
            tempUV[0] = (tempPos[0] + w) / width;
            tempUV[1] = (tempPos[1] + h) / height;
            texCoords.set(i, tempUV);
        }
    }

    const norm = mesh.attribute(MeshAttribute.Normal);
    if (norm) {
        for (let i = 0; i < vertexCount; ++i) {
            norm.set(i, AxisZ);
        }
    }

    mesh.update();

    return mesh;
}

interface Corners {
    tl: boolean;
    tr: boolean;
    br: boolean;
    bl: boolean;
}

interface OutlinePoint {
    x: number;
    y: number;
    /** Direction out of the rectangle */
    nx: number;
    ny: number;
}

/**
 * Points along the outer edge of the outline that `roundedRectangleOutline()` draws,
 * clockwise from the left of the top left corner. The first point is repeated at the end,
 * so texture coordinates can wrap around.
 */
function createOutlinePoints(
    width: number,
    height: number,
    roundness: number,
    resolution: number,
    borderSize: number,
    corners: Corners
): OutlinePoint[] {
    const iw = width * 0.5 - roundness;
    const ih = height * 0.5 - roundness;
    const radius = roundness + borderSize;
    /* Center, start direction and rounding of each corner, clockwise from the top left */
    const quarters = [
        {cx: -iw, cy: ih, start: Math.PI, round: corners.tl},
        {cx: iw, cy: ih, start: Math.PI / 2, round: corners.tr},
        {cx: iw, cy: -ih, start: 0, round: corners.br},
        {cx: -iw, cy: -ih, start: -Math.PI / 2, round: corners.bl},
    ];
    const points: OutlinePoint[] = [];
    for (const {cx, cy, start, round} of quarters) {
        for (let i = 0; i <= resolution; ++i) {
            const angle = start - (Math.PI / 2) * (i / resolution);
            const nx = Math.cos(angle);
            const ny = Math.sin(angle);
            const middle = start - Math.PI / 4;
            /* A square corner keeps the normals of both edges at one point. */
            const dx = round ? nx : Math.sign(Math.cos(middle));
            const dy = round ? ny : Math.sign(Math.sin(middle));
            /* Square corners of the outline ignore the border, see above. */
            const r = round ? radius : roundness;
            points.push({x: cx + dx * r, y: cy + dy * r, nx, ny});
        }
    }
    points.push(points[0]);
    return points;
}

/**
 * Walls of an extruded rounded rectangle, from z = 0 to z = 1, so that scaling the object
 * along z changes the depth without touching the mesh. The walls follow the outer edge of
 * the outline that `roundedRectangleOutline()` draws for the same `borderSize`.
 */
export function roundedRectangleSides(
    engine: WonderlandEngine,
    width: number,
    height: number,
    roundness: number,
    resolution: number,
    borderSize = 0,
    corners = {tl: true, tr: true, br: true, bl: true},
    oldMesh?: Mesh | null
): Mesh {
    const ring = 4 * (resolution + 1);
    /* The first column is repeated, so texture coordinates can wrap around. */
    const columns = ring + 1;
    const vertexCount = 2 * columns;

    let mesh = oldMesh && oldMesh.vertexCount === vertexCount ? oldMesh : null;
    if (!mesh) {
        const indexData = new Uint16Array(ring * 6);
        for (let i = 0; i < ring; ++i) {
            const [a, b] = [2 * i, 2 * (i + 1)];
            /* Clockwise around the outline, seen from the front; facing outwards. */
            indexData.set([a, a + 1, b, b, a + 1, b + 1], i * 6);
        }
        mesh = engine.meshes.create({
            indexData,
            vertexCount,
            indexType: MeshIndexType.UnsignedShort,
        });
    }

    const pos = mesh.attribute(MeshAttribute.Position)!;
    const norm = mesh.attribute(MeshAttribute.Normal);
    const texCoords = mesh.attribute(MeshAttribute.TextureCoordinate);

    const points = createOutlinePoints(
        width,
        height,
        roundness,
        resolution,
        borderSize,
        corners
    );

    const lengths = [0];
    for (let i = 1; i < columns; ++i) {
        const [a, b] = [points[i - 1], points[i]];
        lengths.push(lengths[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
    }
    const perimeter = lengths[columns - 1] || 1;
    points.forEach(({x, y, nx, ny}, i) => {
        for (let z = 0; z < 2; ++z) {
            pos.set(2 * i + z, [x, y, z]);
            norm?.set(2 * i + z, [nx, ny, 0]);
            texCoords?.set(2 * i + z, [lengths[i] / perimeter, z]);
        }
    });

    mesh.update();
    return mesh;
}

/** Shrink a rectangle by `inset` on every side, keeping its rounded corners parallel. */
export function insetRectangle<T extends {sw: number; sh: number; rounding?: number}>(
    props: T,
    inset: number
): T {
    if (inset === 0) return props;
    const result = {...props, sw: props.sw - 2 * inset, sh: props.sh - 2 * inset};
    if (props.rounding !== undefined) {
        result.rounding = Math.max(0, props.rounding - inset);
    }
    return result;
}

/**
 * Edge between the front face of an extruded rounded rectangle at z = 0 and its walls at
 * z = -bevel. It starts at the outer edge of the walls that `roundedRectangleSides()`
 * creates for the same parameters and ends at the front face inset by `bevel`.
 *
 * @param segments - 1 for a flat chamfer, more for a rounded edge.
 */
export function roundedRectangleBevel(
    engine: WonderlandEngine,
    width: number,
    height: number,
    roundness: number,
    resolution: number,
    borderSize: number,
    corners: Corners,
    bevel: number,
    segments: number,
    oldMesh?: Mesh | null
): Mesh {
    const inset = insetRectangle({sw: width, sh: height, rounding: roundness}, bevel);
    const outer = createOutlinePoints(
        width,
        height,
        roundness,
        resolution,
        borderSize,
        corners
    );
    const inner = createOutlinePoints(
        inset.sw,
        inset.sh,
        inset.rounding,
        resolution,
        borderSize,
        corners
    );
    const columns = outer.length;
    const rows = segments + 1;
    const vertexCount = columns * rows;

    /* The same number of vertices can be another number of columns and rows. */
    const indexCount = (columns - 1) * segments * 6;
    let mesh =
        oldMesh?.vertexCount === vertexCount && oldMesh.indexData?.length === indexCount
            ? oldMesh
            : null;
    if (!mesh) {
        const indexData = new Uint16Array(indexCount);
        let offset = 0;
        for (let i = 0; i < columns - 1; ++i) {
            for (let k = 0; k < segments; ++k, offset += 6) {
                const a = i * rows + k;
                const b = a + rows;
                indexData.set([a, a + 1, b, b, a + 1, b + 1], offset);
            }
        }
        mesh = engine.meshes.create({
            indexData,
            vertexCount,
            indexType: MeshIndexType.UnsignedShort,
        });
    }

    const pos = mesh.attribute(MeshAttribute.Position)!;
    const norm = mesh.attribute(MeshAttribute.Normal);
    const texCoords = mesh.attribute(MeshAttribute.TextureCoordinate);
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    for (let k = 0; k < rows; ++k) {
        const angle = (Math.PI / 2) * (k / segments);
        /* From 1 at the walls to 0 at the front face */
        const out = k === segments ? 0 : Math.cos(angle);
        const z = bevel * (Math.sin(angle) - 1);
        const [side, front] =
            segments === 1 ? [Math.SQRT1_2, Math.SQRT1_2] : [out, Math.sin(angle)];
        for (let i = 0; i < columns; ++i) {
            const [a, b] = [inner[i], outer[i]];
            const x = a.x + (b.x - a.x) * out;
            const y = a.y + (b.y - a.y) * out;
            const index = i * rows + k;
            pos.set(index, [x, y, z]);
            norm?.set(index, [b.nx * side, b.ny * side, front]);
            /* Continue the edge of a texture on the front face */
            texCoords?.set(index, [clamp(x / inset.sw + 0.5), clamp(y / inset.sh + 0.5)]);
        }
    }

    mesh.update();
    return mesh;
}

/**
 * rounded-rectangle-mesh
 */
export class RoundedRectangleMesh extends Component {
    static TypeName = 'rounded-rectangle-mesh';

    /* Properties that are configurable in the editor */

    @property.int(8)
    resolution = 8;

    @property.float(1.0)
    width = 1.0;

    @property.float(1.0)
    height = 1.0;

    @property.float(0.2)
    roundness = 0.2;

    start() {
        this.object.getComponent(MeshComponent)!.mesh = roundedRectangle(
            this.engine,
            this.width,
            this.height,
            this.roundness,
            this.resolution
        );
    }

    update(dt: number) {
        /* Called every frame. */
    }
}
