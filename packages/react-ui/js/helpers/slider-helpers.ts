import {Material, Mesh, MeshComponent, Object3D} from '@wonderlandengine/api';
import {
    insetRectangle,
    roundedRectangle,
    roundedRectangleBevel,
    roundedRectangleSides,
} from '../components/rounded-rectangle-mesh.js';
import {Z_INC} from '../constants.js';
import type {SliderProps} from '../renderer-types.js';
import type {Context, NodeWrapper} from '../renderer.js';
import {computeBevelSize, stepPress} from './depth-helpers.js';
import type {MeshEntry} from './mesh-cache.js';
import {propsEqual} from './props-helpers.js';

export const DEFAULT_THUMB_SIZE = 28;
const DEFAULT_TRACK_HEIGHT = 8;
const DEFAULT_THUMB_HOVER_SCALE = 1.15;
const HOVER_DURATION = 0.1;
const RESOLUTION = 8;

const ROUND = {tl: true, tr: true, br: true, bl: true};

/** State of a `slider` node, kept outside React so that dragging it is cheap. */
export interface SliderState {
    track: Object3D;
    /** A circle at the left end of the filled part, which would be stretched otherwise. */
    fillStart: Object3D;
    /** Rest of the filled part, a unit square that is scaled to the value. */
    fill: Object3D;
    /** Moved to the value; `face` and `sides` are its children. */
    thumb: Object3D;
    face: Object3D;
    sides: Object3D;
    /** What the meshes were last built from. */
    meshProps: Record<string, unknown> | null;
    meshes: Record<string, MeshEntry>;
    value: number;
    /** The input source that drags the thumb, `null` when nothing does. */
    dragSource: unknown;
    /** Distance from the thumb's center to where it was grabbed, in pixel-like units. */
    grabOffset: number;
    /** Value when the drag started. */
    startValue: number;
    hovered: boolean;
    /** Linear progress of the hover effect, from 0 to 1. */
    hover: number;
}

/** Limit a value to the range of a slider and round it to the nearest step. */
export function snapValue(value: number, min = 0, max = 1, step = 0): number {
    if (!(max > min)) return min;
    const clamped = Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
    if (!(step > 0)) return clamped;
    const steps = Math.round((clamped - min) / step);
    /* The last step may be shorter. Cut off floating point noise, e.g. 3 * 0.1. */
    return Math.min(max, parseFloat((min + steps * step).toPrecision(12)));
}

/** Center of the thumb for a value, relative to the left of the slider. */
export function valueToPosition(
    value: number,
    min: number,
    max: number,
    width: number,
    thumbSize: number
): number {
    const t = max > min ? (value - min) / (max - min) : 0;
    return thumbSize / 2 + t * Math.max(0, width - thumbSize);
}

/** Value for a position of the thumb's center; the inverse of `valueToPosition()`. */
export function positionToValue(
    position: number,
    min: number,
    max: number,
    width: number,
    thumbSize: number
): number {
    const range = width - thumbSize;
    return range > 0 ? min + ((position - thumbSize / 2) / range) * (max - min) : min;
}

function getRange(n: NodeWrapper) {
    const props = n.props as SliderProps;
    return {
        min: props.min ?? 0,
        max: props.max ?? 1,
        step: props.step ?? 0,
        width: n.node.getComputedWidth() || 0,
        thumbSize: props.thumbSize ?? DEFAULT_THUMB_SIZE,
    };
}

function createState(n: NodeWrapper, parent: Object3D, context: Context): SliderState {
    const {scene} = context.comp.engine;
    const add = (name: string, to: Object3D) => {
        const object = scene.addObject(to) as Object3D;
        object.name = name;
        return object;
    };
    const thumb = add('thumb', parent);
    const state: SliderState = {
        track: add('track', parent),
        fillStart: add('fill-start', parent),
        fill: add('fill', parent),
        thumb,
        face: add('face', thumb),
        sides: add('sides', thumb),
        meshProps: null,
        meshes: {},
        value: (n.props as SliderProps).defaultValue ?? 0,
        dragSource: null,
        grabOffset: 0,
        startValue: 0,
        hovered: false,
        hover: 0,
    };
    for (const o of [state.track, state.fillStart, state.fill, state.sides, state.face]) {
        o.addComponent(MeshComponent, {});
    }
    /* The bevel */
    state.face.addComponent(MeshComponent, {});
    return state;
}

function setMaterial(object: Object3D, material?: Material | null, index = 0) {
    object.getComponent(MeshComponent, index)!.material = material;
}

/** Create the objects of a `slider` node, build their meshes and apply its `value`. */
export function applySliderLayout(n: NodeWrapper, parent: Object3D, context: Context) {
    /* Nodes are first applied without layout or props, such as `defaultValue`. */
    if (isNaN(n.node.getComputedWidth())) return;
    const props = n.props as SliderProps;
    if (!n.slider) n.slider = createState(n, parent, context);
    const slider = n.slider;
    for (const o of [slider.track, slider.fillStart, slider.fill, slider.thumb]) {
        if (o.parent !== parent) o.parent = parent;
    }

    setMaterial(slider.track, props.trackMaterial);
    setMaterial(slider.fillStart, props.fillMaterial);
    setMaterial(slider.fill, props.fillMaterial);
    setMaterial(slider.face, props.thumbMaterial);
    setMaterial(slider.face, props.thumbBevelMaterial ?? props.thumbMaterial, 1);
    setMaterial(slider.sides, props.thumbSideMaterial ?? props.thumbMaterial);

    const {width, thumbSize, min, max, step} = getRange(n);
    const scaling = context.comp.scaling[0];
    const size = thumbSize * scaling;
    /* The filled part must not stick out on the left of the thumb at the minimum. */
    const trackHeight =
        Math.min(props.trackHeight ?? DEFAULT_TRACK_HEIGHT, thumbSize) * scaling;
    const depth = Math.max(0, props.thumbDepth ?? 0);
    const meshProps = {
        width: Math.max(width * scaling, size),
        trackHeight,
        size,
        rounding: Math.min((props.thumbRounding ?? thumbSize / 2) * scaling, size / 2),
        bevel: computeBevelSize(props.thumbBevel, depth, size, size, scaling),
    };
    if (!propsEqual(slider.meshProps, meshProps)) buildMeshes(slider, meshProps, context);

    const height = (n.node.getComputedHeight() || 0) * context.comp.scaling[1];
    const y = -0.5 * height;
    slider.track.setPositionLocal([0.5 * meshProps.width, y, 0]);
    slider.fillStart.setPositionLocal([0.5 * size, y, Z_INC]);

    slider.face.setPositionLocal([0, 0, depth * scaling]);
    slider.sides.setScalingLocal([1, 1, Math.max(depth * scaling - meshProps.bevel, 1e-5)]);
    slider.sides.getComponent(MeshComponent)!.active = depth > 0;
    slider.face.getComponent(MeshComponent, 1)!.active = meshProps.bevel > 0;

    /* While dragging, the thumb stays at the pointer whatever `value` is. */
    if (slider.dragSource === null && props.value !== undefined) slider.value = props.value;
    slider.value = snapValue(slider.value, min, max, step);
    applySliderValue(n, context);
    applyThumbScale(n);
}

function buildMeshes(
    slider: SliderState,
    p: {
        width: number;
        trackHeight: number;
        size: number;
        rounding: number;
        bevel: number;
    },
    context: Context
) {
    const {engine} = context.comp;
    const update = (
        object: Object3D,
        type: string,
        params: Record<string, number>,
        create: (oldMesh: Mesh | null) => Mesh,
        index = 0
    ) => {
        const name = `${object.name}-${type}`;
        const entry = context.meshes.update(
            slider.meshes[name],
            `slider-${type}`,
            params,
            create
        );
        slider.meshes[name] = entry;
        object.getComponent(MeshComponent, index)!.mesh = entry.mesh;
    };
    const updateFront = (object: Object3D, w: number, h: number, r: number) => {
        /* Square corners need no more than one segment. */
        const resolution = r > 0 ? RESOLUTION : 1;
        update(object, 'front', {w, h, r}, (old) =>
            roundedRectangle(engine, w, h, r, resolution, ROUND, old)
        );
    };
    const {size, trackHeight, rounding, bevel} = p;
    /* The track ends below the thumb's center at both ends of the range. */
    updateFront(slider.track, p.width - size + trackHeight, trackHeight, trackHeight / 2);
    updateFront(slider.fillStart, trackHeight, trackHeight, trackHeight / 2);
    updateFront(slider.fill, 1, trackHeight, 0);

    const face = insetRectangle({sw: size, sh: size, rounding}, bevel);
    updateFront(slider.face, face.sw, face.sh, face.rounding);
    update(slider.sides, 'sides', {size, rounding}, (old) =>
        roundedRectangleSides(engine, size, size, rounding, RESOLUTION, 0, ROUND, old)
    );
    if (bevel > 0) {
        update(
            slider.face,
            'bevel',
            {size, rounding, bevel},
            (old) =>
                roundedRectangleBevel(
                    engine,
                    size,
                    size,
                    rounding,
                    RESOLUTION,
                    0,
                    ROUND,
                    bevel,
                    4,
                    old
                ),
            1
        );
    }
    slider.meshProps = p;
}

/** Show the current value: two transform writes, without React, layout or meshes. */
function applySliderValue(n: NodeWrapper, context: Context) {
    const slider = n.slider!;
    const {min, max, width, thumbSize} = getRange(n);
    const scaling = context.comp.scaling[0];
    const x = valueToPosition(slider.value, min, max, width, thumbSize) * scaling;
    const y = -0.5 * (n.node.getComputedHeight() || 0) * context.comp.scaling[1];

    slider.thumb.setPositionLocal([x, y, 2 * Z_INC]);
    const start = (thumbSize * scaling) / 2;
    slider.fill.setPositionLocal([(start + x) / 2, y, Z_INC]);
    slider.fill.setScalingLocal([Math.max(x - start, 1e-6), 1, 1]);
}

function applyThumbScale(n: NodeWrapper) {
    const slider = n.slider!;
    const hoverScale = (n.props as SliderProps).thumbHoverScale;
    const eased = slider.hover * slider.hover * (3 - 2 * slider.hover);
    const scale = 1 + ((hoverScale ?? DEFAULT_THUMB_HOVER_SCALE) - 1) * eased;
    slider.thumb.setScalingLocal([scale, scale, scale]);
}

/** Advance the hover effect by one frame. Returns whether it continues after it. */
export function stepSlider(n: NodeWrapper, dt: number): boolean {
    const slider = n.slider;
    if (!slider || slider.thumb.isDestroyed) return false;
    const target = slider.hovered || slider.dragSource !== null ? 1 : 0;
    if (slider.hover === target) return false;
    slider.hover = stepPress(slider.hover, target, dt, HOVER_DURATION);
    applyThumbScale(n);
    return slider.hover !== target;
}

/** Change the value because of input and report it if it is another one. */
function inputValue(n: NodeWrapper, position: number, context: Context) {
    const slider = n.slider!;
    const {min, max, step, width, thumbSize} = getRange(n);
    const value = snapValue(
        positionToValue(position, min, max, width, thumbSize),
        min,
        max,
        step
    );
    if (value === slider.value) return;
    slider.value = value;
    applySliderValue(n, context);
    (n.props as SliderProps).onChange?.(value);
}

/**
 * Start to drag the thumb. Pressing beside it moves it there first.
 *
 * @param x - Position of the pointer relative to the left of the slider.
 */
export function startSliderDrag(
    n: NodeWrapper,
    source: unknown,
    x: number,
    context: Context
) {
    const slider = n.slider!;
    /* A second cursor can't take over the thumb. */
    if (slider.dragSource !== null) return;
    const {min, max, width, thumbSize} = getRange(n);
    const offset = x - valueToPosition(slider.value, min, max, width, thumbSize);
    slider.dragSource = source;
    slider.startValue = slider.value;
    slider.grabOffset = Math.abs(offset) <= thumbSize / 2 ? offset : 0;
    context.animatedNodes.add(n);
    inputValue(n, x - slider.grabOffset, context);
}

export function moveSliderDrag(n: NodeWrapper, x: number, context: Context) {
    inputValue(n, x - n.slider!.grabOffset, context);
}

/** End the drag of an input source, if it drags this slider. */
export function endSliderDrag(n: NodeWrapper, source: unknown, context: Context) {
    const slider = n.slider;
    if (!slider || slider.dragSource === null || slider.dragSource !== source) return;
    slider.dragSource = null;
    context.animatedNodes.add(n);
    const props = n.props as SliderProps;
    if (props.value !== undefined) {
        /* Go back to `value` in the next layout pass, unless React changes it until then. */
        n.dirty = true;
        context.comp.needsUpdate = true;
    }
    if (slider.value !== slider.startValue) props.onChangeEnd?.(slider.value);
}
