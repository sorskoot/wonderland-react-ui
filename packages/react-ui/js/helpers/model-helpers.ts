import {MeshAttribute, MeshComponent, Object3D} from '@wonderlandengine/api';
import {mat4, quat, vec3} from 'gl-matrix';
import type {ModelProps} from '../renderer-types.js';
import type {Context, NodeWrapper} from '../renderer.js';
import {stepPress} from './depth-helpers.js';

export const DEFAULT_HOVER_DURATION = 0.15;

/** Smallest scale used, since objects must not be scaled to 0. */
const MIN_SCALE = 1e-6;
/** Angle in degrees below which a model that turns back counts as being back. */
const REST_ANGLE = 0.05;

const UP = [0, 1, 0];
const tempQuat = quat.create();
const tempVec3 = vec3.create();

/** What a model occupies while it turns around the vertical axis through its center. */
export interface ModelBounds {
    center: [number, number, number];
    /** Largest horizontal distance of a vertex to the axis. */
    radius: number;
    halfHeight: number;
    /** Half of the size along x and z at angle 0. */
    halfWidth: number;
    halfDepth: number;
}

/** State of a `model` node, kept outside React so that animating it is cheap. */
export interface ModelState {
    /** The object that `copy` was made from. */
    source: Object3D;
    /** Turned, scaled and moved by the animations; its origin is the model's center. */
    pivot: Object3D;
    copy: Object3D;
    /** Local rotation of the source, which `rotation` is applied on top of. */
    sourceRotation: quat;
    rotationKey: string;
    bounds: ModelBounds;
    /** Center of the node and scale of `pivot` without hover effects. */
    position: [number, number];
    scale: number;
    /** Current angle around the vertical axis, in degrees from -180 to 180. */
    angle: number;
    hovered: boolean;
    /** Linear progress of the hover effects, from 0 to 1. */
    hover: number;
}

/** Bounds of points, given as consecutive x, y and z values. */
export function computeModelBounds(points: ArrayLike<number>): ModelBounds {
    if (points.length < 3) {
        return {center: [0, 0, 0], radius: 0, halfHeight: 0, halfWidth: 0, halfDepth: 0};
    }
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < points.length; ++i) {
        min[i % 3] = Math.min(min[i % 3], points[i]);
        max[i % 3] = Math.max(max[i % 3], points[i]);
    }
    const [x, y, z] = min.map((v, i) => (v + max[i]) / 2);
    let radius = 0;
    for (let i = 0; i < points.length; i += 3) {
        radius = Math.max(radius, Math.hypot(points[i] - x, points[i + 2] - z));
    }
    return {
        center: [x, y, z],
        radius,
        halfHeight: (max[1] - min[1]) / 2,
        halfWidth: (max[0] - min[0]) / 2,
        halfDepth: (max[2] - min[2]) / 2,
    };
}

/** Largest scale at which a model stays within a box at every angle. */
export function computeModelScale(
    {radius, halfHeight}: ModelBounds,
    width: number,
    height: number
): number {
    const scale = Math.min(
        radius > 0 ? width / 2 / radius : Infinity,
        halfHeight > 0 ? height / 2 / halfHeight : Infinity
    );
    return Number.isFinite(scale) ? scale : 0;
}

/** How far a model reaches from its axis towards the UI at an angle in degrees. */
export function computeModelReach(
    {radius, halfWidth, halfDepth}: ModelBounds,
    angle: number
): number {
    const a = (angle * Math.PI) / 180;
    const box = Math.abs(Math.sin(a)) * halfWidth + Math.abs(Math.cos(a)) * halfDepth;
    return Math.min(radius, box);
}

/**
 * Advance the angle of a model by one frame.
 *
 * @param angle - Current angle in degrees.
 * @param speed - Degrees per second; at 0, the model turns back to angle 0 the short way.
 * @param duration - Time scale for turning back, in seconds.
 * @returns The new angle, from -180 to 180.
 */
export function stepAngle(
    angle: number,
    speed: number,
    dt: number,
    duration = DEFAULT_HOVER_DURATION
): number {
    if (speed !== 0) {
        const next = (angle + speed * dt) % 360;
        return next > 180 ? next - 360 : next < -180 ? next + 360 : next;
    }
    const next = duration > 0 ? angle * Math.exp(-dt / duration) : 0;
    return Math.abs(next) < REST_ANGLE ? 0 : next;
}

/* Reading the vertices is slow for detailed models, and menus often show one repeatedly. */
const boundsCache = new WeakMap<Object3D, {key: string; bounds: ModelBounds}>();

/** Describe everything that the bounds of a copied model depend on. */
function describeModel(object: Object3D): string {
    const meshes = object
        .getComponents(MeshComponent)
        .map(({mesh}) => `${mesh?.index}/${mesh?.vertexCount}`);
    const transform = [
        ...object.getPositionLocal(vec3.create()),
        ...object.getRotationLocal(quat.create()),
        ...object.getScalingLocal(vec3.create()),
    ];
    return `${meshes}:${transform}(${object.children.map(describeModel)})`;
}

/** Bounds of `copy`, from the cache if they were computed for an equal copy of `source`. */
function getModelBounds(source: Object3D, copy: Object3D): ModelBounds {
    const key = describeModel(copy);
    const cached = boundsCache.get(source);
    if (cached?.key === key) return cached.bounds;
    const points: number[] = [];
    collectPoints(copy, null, points);
    const bounds = computeModelBounds(points);
    boundsCache.set(source, {key, bounds});
    return bounds;
}

/** Collect the vertices of all meshes below `object`, in the space of `object`'s parent. */
function collectPoints(object: Object3D, parent: mat4 | null, out: number[]) {
    const transform = mat4.fromRotationTranslationScale(
        mat4.create(),
        object.getRotationLocal(quat.create()),
        object.getPositionLocal(vec3.create()),
        object.getScalingLocal(vec3.create())
    );
    if (parent) mat4.multiply(transform, parent, transform);

    for (const component of object.getComponents(MeshComponent)) {
        const mesh = component.mesh;
        const positions = mesh?.attribute(MeshAttribute.Position);
        if (!mesh || !positions) continue;
        const count = mesh.vertexCount;
        const values = positions.get(0, new Float32Array(3 * count));
        for (let i = 0; i < count; ++i) {
            vec3.set(tempVec3, values[3 * i], values[3 * i + 1], values[3 * i + 2]);
            vec3.transformMat4(tempVec3, tempVec3, transform);
            out.push(tempVec3[0], tempVec3[1], tempVec3[2]);
        }
    }
    for (const child of object.children) collectPoints(child, transform, out);
}

/** Whether an object or anything below it has an active mesh. */
function hasActiveMesh(object: Object3D): boolean {
    return (
        object.getComponents(MeshComponent).some((mesh) => mesh.active) ||
        object.children.some(hasActiveMesh)
    );
}

/**
 * Copy the meshes of a scene object and its children.
 *
 * Object3D.clone() would also copy colliders, which catch the cursor's ray, and scripts,
 * which would run a weapon's game logic in the UI. It also loses the children when given a
 * parent (Wonderland Engine 1.6.1).
 */
function copyModel(
    source: Object3D,
    parent: Object3D,
    context: Context,
    /* Templates may be hidden in the scene by deactivating all their meshes. */
    includeInactive = !hasActiveMesh(source)
): Object3D {
    const copy = context.comp.engine.scene.addObject(parent) as Object3D;
    copy.name = source.name;
    copy.setPositionLocal(source.getPositionLocal(vec3.create()));
    copy.setRotationLocal(source.getRotationLocal(quat.create()));
    copy.setScalingLocal(source.getScalingLocal(vec3.create()));
    for (const {active, mesh, material} of source.getComponents(MeshComponent)) {
        if (active || includeInactive) copy.addComponent(MeshComponent, {mesh, material});
    }
    for (const child of source.children) {
        copyModel(child, copy, context, includeInactive);
    }
    return copy;
}

/** Remove the copy of a `model` node from the scene. */
export function destroyModel(n: NodeWrapper, context: Context) {
    if (n.model && !n.model.pivot.isDestroyed) n.model.pivot.destroy();
    n.model = null;
    context.animatedNodes.delete(n);
}

/** Create, replace, fit and position the copy shown by a `model` node. */
export function applyModelLayout(n: NodeWrapper, parent: Object3D, context: Context) {
    const props = n.props as ModelProps;
    const source = props.model?.isDestroyed ? null : (props.model ?? null);
    if (n.model && (n.model.source !== source || n.model.pivot.isDestroyed)) {
        destroyModel(n, context);
    }
    if (!source) return;

    if (!n.model) {
        const pivot = context.comp.engine.scene.addObject(parent) as Object3D;
        pivot.name = 'model';
        const copy = copyModel(source, pivot, context);
        n.model = {
            source,
            pivot,
            copy,
            sourceRotation: source.getRotationLocal(quat.create()),
            rotationKey: '',
            bounds: computeModelBounds([]),
            position: [0, 0],
            scale: 0,
            angle: 0,
            hovered: false,
            hover: 0,
        };
    }
    const model = n.model;
    if (model.pivot.parent !== parent) model.pivot.parent = parent;

    const [rx, ry, rz] = props.rotation ?? [0, 0, 0];
    const rotationKey = `${rx},${ry},${rz}`;
    if (model.rotationKey !== rotationKey) {
        quat.fromEuler(tempQuat, rx, ry, rz);
        quat.multiply(tempQuat, tempQuat, model.sourceRotation);
        model.copy.setRotationLocal(tempQuat);
        model.copy.setPositionLocal([0, 0, 0]);
        model.bounds = getModelBounds(source, model.copy);
        const [x, y, z] = model.bounds.center;
        model.copy.setPositionLocal([-x, -y, -z]);
        model.rotationKey = rotationKey;
    }

    const width = (n.node.getComputedWidth() || 0) * context.comp.scaling[0];
    const height = (n.node.getComputedHeight() || 0) * context.comp.scaling[1];
    model.scale = computeModelScale(model.bounds, width, height) * (props.modelScale ?? 1);
    model.position = [0.5 * width, -0.5 * height];

    applyModelPose(n, context);
    /* The props may have started an animation; it stops by itself if not. */
    context.animatedNodes.add(n);
}

/** Write the current pose: three transform writes, without React or layout. */
function applyModelPose(n: NodeWrapper, context: Context) {
    const model = n.model!;
    const props = n.props as ModelProps;
    const eased = model.hover * model.hover * (3 - 2 * model.hover);
    const scale = Math.max(
        MIN_SCALE,
        model.scale * (1 + ((props.hoverScale ?? 1) - 1) * eased)
    );
    const [x, y] = model.position;
    /* Keep the model against the node, and move it forward only to turn without cutting
     * through it. Further away, it would appear beside the node when seen at an angle. */
    const reach = computeModelReach(model.bounds, model.angle) * scale;
    const lift = (props.hoverDepth ?? 0) * context.comp.scaling[0] * eased;
    model.pivot.setPositionLocal([x, y, reach + lift]);
    model.pivot.setScalingLocal([scale, scale, scale]);
    quat.setAxisAngle(tempQuat, UP, (model.angle * Math.PI) / 180);
    model.pivot.setRotationLocal(tempQuat);
}

/** Advance a model by one frame. Returns whether it keeps moving after it. */
export function stepModel(n: NodeWrapper, context: Context, dt: number): boolean {
    const model = n.model;
    if (!model || model.pivot.isDestroyed) return false;
    const props = n.props as ModelProps;

    const target = model.hovered ? 1 : 0;
    const previousHover = model.hover;
    model.hover = stepPress(
        model.hover,
        target,
        dt,
        props.hoverDuration ?? DEFAULT_HOVER_DURATION
    );

    const spin = props.spin ?? 0;
    const speed = model.hovered ? (props.hoverSpin ?? spin) : spin;
    const angle = stepAngle(model.angle, speed, dt, props.hoverDuration);
    const changed = angle !== model.angle || model.hover !== previousHover;
    model.angle = angle;
    if (changed) applyModelPose(n, context);
    return speed !== 0 || model.angle !== 0 || model.hover !== target;
}

const INTERACTIVE_PROPS = ['onClick', 'onHover', 'onUnhover', 'onDown', 'onUp'];

/**
 * The node whose hover state a model follows: the nearest one, starting with the model
 * itself, that handles pointer events. A model in a button reacts to the whole button.
 */
export function findHoverNode(n: NodeWrapper): NodeWrapper {
    for (let node: NodeWrapper | null = n; node; node = node.parent) {
        const {props} = node;
        if (INTERACTIVE_PROPS.some((name) => props[name]) || props.pressDepth > 0) {
            return node;
        }
    }
    return n;
}
