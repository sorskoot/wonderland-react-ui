/**
 * How far a pointer's ray moves over the UI per unit of height above it, towards the
 * pointer: at height `h` the ray is at `(x + h * slope[0], y + h * slope[1])`, where
 * `(x, y)` is where it meets the base plane. All values are in pixel-like units.
 */
export type RaySlope = readonly [number, number];

/** The slope of a pointer looking straight at the UI. */
export const STRAIGHT: RaySlope = [0, 0];

/**
 * Slope of a ray from the direction towards its origin, in the UI's local space (y up).
 * Rays parallel to the UI have no usable slope and are treated as straight.
 */
export function computeRaySlope(
    x: number,
    y: number,
    z: number,
    scaling: ArrayLike<number>
): RaySlope {
    if (!(Math.abs(z) > 1e-6)) return STRAIGHT;
    /* Heights scale with scaling[0], see computeRaisedHeight() */
    return [x / z, (-y * scaling[0]) / (z * scaling[1])];
}

/**
 * Intersect a pointer's ray with a box: a node's rectangle from the height of its base to
 * the height of its front face. A flat node has the same height for both.
 *
 * @returns The height at which the ray enters the box, or `null` if it misses.
 */
export function computeEntryHeight(
    rect: {left: number; top: number; width: number; height: number},
    base: number,
    front: number,
    x: number,
    y: number,
    slope: RaySlope
): number | null {
    let low = base;
    let high = front;
    const axes = [
        [x, slope[0], rect.left, rect.left + rect.width],
        [y, slope[1], rect.top, rect.top + rect.height],
    ];
    for (const [start, step, min, max] of axes) {
        if (step === 0 || base === front) {
            const position = start + step * base;
            if (position < min || position > max) return null;
        } else {
            const a = (min - start) / step;
            const b = (max - start) / step;
            low = Math.max(low, Math.min(a, b));
            high = Math.min(high, Math.max(a, b));
        }
    }
    return low > high ? null : high;
}
