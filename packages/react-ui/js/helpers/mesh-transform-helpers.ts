export type MeshTransform = {
    position: [number, number, number];
    scaling?: [number, number, number];
    resetScaling?: boolean;
};

/**
 * Compute the child object's position and optional scaling for meshes.
 * - For roundedRectangle and nineSlice we position the child at the center
 *   and reset scaling.
 * - For plain planes we position the child at the center and set scaling
 *   to half the width/height (planes use diameter 2 logic).
 * The node's own object already has its z offset, so the child stays at z = 0. Moving it
 * again would put it at the height of the node's children, or in front of them.
 */
export function computeMeshChildTransforms(
    sw: number,
    sh: number,
    tag: string
): MeshTransform {
    const centerX = 0.5 * sw;
    const centerY = -0.5 * sh;

    if (tag === 'roundedRectangle' || tag === 'nineSlice') {
        return {position: [centerX, centerY, 0], resetScaling: true};
    }

    // plane/other
    const sx = 0.5 * sw;
    const sy = 0.5 * sh;
    return {position: [centerX, centerY, 0], scaling: [sx, sy, sx]};
}
