export const DEFAULT_PRESS_DURATION = 0.08;

/**
 * Height of a raised front face above its base, in scene units.
 *
 * @param depth - Height at rest, in pixel-like units.
 * @param pressDepth - Travel of a full press, in pixel-like units; limited to `depth`.
 * @param press - Linear press progress from 0 to 1; eased here.
 * @param scaling - Scene units per pixel-like unit.
 */
export function computeRaisedHeight(
    depth = 0,
    pressDepth = 0,
    press: number,
    scaling: number
): number {
    const eased = press * press * (3 - 2 * press);
    const travel = Math.max(0, Math.min(pressDepth, depth));
    return (depth - travel * eased) * scaling;
}

/**
 * Size of a beveled edge in scene units: at most as high as the walls, and small enough to
 * leave some of the front face.
 */
export function computeBevelSize(
    bevel = 0,
    depth = 0,
    width: number,
    height: number,
    scaling: number
): number {
    const size = Math.min(bevel * scaling, depth * scaling, 0.45 * width, 0.45 * height);
    return size > 0 ? size : 0;
}

/** Move `press` linearly towards `target`, taking `duration` seconds for a full press. */
export function stepPress(
    press: number,
    target: 0 | 1,
    dt: number,
    duration = DEFAULT_PRESS_DURATION
): number {
    if (duration <= 0) return target;
    const step = dt / duration;
    return target > press ? Math.min(target, press + step) : Math.max(target, press - step);
}
