/**
 * Hooks for development tools such as the React UI Workbench.
 *
 * They let a tool find the mounted UI roots, replace what a root renders (to preview a
 * component with mock data) and map layout boxes to world space. None of this is
 * needed at runtime; it costs nothing while no tool uses it.
 */
import type {ReactNode} from 'react';
import type {Object3D} from '@wonderlandengine/api';

/** The part of `ReactUiBase` and its layout tree that tools read. */
export interface DevtoolsRoot {
    readonly object: Object3D;
    readonly space: number;
    readonly scaling: number[];
    readonly width: number;
    readonly height: number;
    ctx: {root: DevtoolsNode | null} | null;
    needsUpdate: boolean;
    /** Render the root again, with the override if one is set. */
    rerender(): void;
}

/** A host node of the layout tree (a `NodeWrapper`). */
export interface DevtoolsNode {
    tag: string;
    props: Record<string, unknown>;
    parent: DevtoolsNode | null;
    children: DevtoolsNode[];
    object: Object3D | null;
    node: {
        getComputedLeft(): number;
        getComputedTop(): number;
        getComputedWidth(): number;
        getComputedHeight(): number;
    };
}

/** Replaces what a root renders; return `undefined` to keep its own `render()`. */
export type RenderOverride = (root: DevtoolsRoot) => ReactNode | undefined;

type RootListener = (root: DevtoolsRoot, event: 'mount' | 'unmount' | 'layout') => void;

const roots = new Set<DevtoolsRoot>();
const listeners = new Set<RootListener>();
let renderOverride: RenderOverride | null = null;

/** @hidden Called by `ReactUiBase`. */
export function _registerRoot(root: DevtoolsRoot) {
    roots.add(root);
    listeners.forEach((l) => l(root, 'mount'));
}

/** @hidden Called by `ReactUiBase`. */
export function _unregisterRoot(root: DevtoolsRoot) {
    if (!roots.delete(root)) return;
    listeners.forEach((l) => l(root, 'unmount'));
}

/** @hidden Called by `ReactUiBase` after each layout pass. */
export function _notifyLayout(root: DevtoolsRoot) {
    if (listeners.size === 0) return;
    listeners.forEach((l) => l(root, 'layout'));
}

/** @hidden Called by `ReactUiBase` to pick the element it renders. */
export function _renderElement(root: DevtoolsRoot, own: () => ReactNode): ReactNode {
    const element = renderOverride?.(root);
    return element === undefined ? own() : element;
}

/** Mounted UI roots, in mount order. */
export function getRoots(): DevtoolsRoot[] {
    return [...roots];
}

/**
 * Listen to roots mounting, unmounting and finishing a layout pass.
 *
 * @returns A function that removes the listener.
 */
export function subscribeRoots(listener: RootListener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/**
 * Replace what every root renders, and render the mounted roots again.
 *
 * Pass `null` to go back to each root's own `render()`.
 */
export function setRenderOverride(override: RenderOverride | null) {
    renderOverride = override;
    roots.forEach((r) => r.rerender());
}

/**
 * Layout box of a node relative to its root, in layout units.
 */
export function getLayoutRect(n: DevtoolsNode): {
    x: number;
    y: number;
    width: number;
    height: number;
} {
    let x = 0;
    let y = 0;
    for (let c: DevtoolsNode | null = n; c; c = c.parent) {
        x += c.node.getComputedLeft();
        y += c.node.getComputedTop();
    }
    return {x, y, width: n.node.getComputedWidth(), height: n.node.getComputedHeight()};
}

/**
 * Corners of a node's layout box in world space: top-left, top-right, bottom-right,
 * bottom-left.
 */
export function getWorldCorners(root: DevtoolsRoot, n: DevtoolsNode): Float32Array[] {
    const {x, y, width, height} = getLayoutRect(n);
    const [sx, sy] = root.scaling;
    const local = [
        [x, y],
        [x + width, y],
        [x + width, y + height],
        [x, y + height],
    ];
    /* transformPointWorld() applies rotation and translation only, so scale first. */
    const scale = root.object.getScalingWorld(new Float32Array(3));
    return local.map(([lx, ly]) => {
        const out = new Float32Array(3);
        /* Layout grows down, the scene grows up. */
        root.object.transformPointWorld(out, [lx * sx * scale[0], -ly * sy * scale[1], 0]);
        return out;
    });
}
