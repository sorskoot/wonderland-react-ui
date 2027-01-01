import type {
    Align,
    Display,
    FlexDirection,
    Justify,
    Overflow,
    PositionType,
    Wrap,
} from './renderer.js';
import type {
    Component,
    Material,
    Mesh,
    Object3D,
    TextComponent,
    Texture,
    Font,
    ViewComponent,
    WonderlandEngine,
} from '@wonderlandengine/api';
import type {PropsWithChildren, ReactNode, RefAttributes} from 'react';

export type ValueType = number | 'auto' | `${number}%`;
export type ValueTypeNoAuto = number | `${number}%`;
export type Color = string | Float32Array | number;
export type Vec2 = [number, number];

export interface YogaNodeProps {
    height?: ValueType;
    width?: ValueType;

    alignContent?: Align;
    alignItems?: Align;
    alignSelf?: Align;
    justifyContent?: Justify;

    aspectRatio?: number;
    display?: Display;

    flex?: number;
    flexDirection?: FlexDirection;
    flexGrow?: number;
    flexBasis?: ValueType;
    flexShrink?: number;
    flexWrap?: Wrap;

    isReferenceBaseline?: boolean;

    gap?: number;
    columnGap?: number;
    rowGap?: number;

    border?: number;
    borderTop?: number;
    borderBottom?: number;
    borderLeft?: number;
    borderRight?: number;

    margin?: ValueType;
    marginTop?: ValueType;
    marginBottom?: ValueType;
    marginLeft?: ValueType;
    marginRight?: ValueType;

    maxHeight?: ValueTypeNoAuto;
    maxWidth?: ValueTypeNoAuto;

    minHeight?: ValueTypeNoAuto;
    minWidth?: ValueTypeNoAuto;

    overflow?: Overflow;

    padding?: ValueTypeNoAuto;
    paddingTop?: ValueTypeNoAuto;
    paddingBottom?: ValueTypeNoAuto;
    paddingLeft?: ValueTypeNoAuto;
    paddingRight?: ValueTypeNoAuto;

    /* Relative z value in scene units to add to the usual increment, to allow widgets to
     * render on top/behind other widgets. Moves the node with its children. */
    z?: number;

    /* Height of the front face above the base, in pixel-like units. The front face and all
     * children are raised; `roundedRectangle` and `nineSlice` also get side walls. */
    depth?: number;
    /* How far the front face moves towards the base while pressed, in pixel-like units
     * (at most `depth`). Animated on the scene objects, without a React update or layout. */
    pressDepth?: number;
    /* Duration of a full press or release in seconds, 0.08 by default */
    pressDuration?: number;
    /* Material for the side walls; defaults to the border material, then the material */
    sideMaterial?: Material | null;

    /* Size of the beveled edge between the front face and the walls of a `roundedRectangle`
     * or `nineSlice` with `depth`, in pixel-like units (at most `depth`) */
    bevel?: number;
    /* Smoothness of the bevel: 1 for a flat chamfer, more for a rounded edge; 4 by default */
    bevelSegments?: number;
    /* Material for the bevel; defaults to that of the edge of the front face, or for a
     * `nineSlice` to `sideMaterial`. Without lighting, it needs another color than the front
     * face to be visible. */
    bevelMaterial?: Material | null;

    top?: ValueTypeNoAuto;
    left?: ValueTypeNoAuto;
    right?: ValueTypeNoAuto;
    bottom?: ValueTypeNoAuto;
    position?: PositionType;

    onClick?: (e: {x: number; y: number; e: MouseEvent}) => void;
    onUp?: (e: {x: number; y: number; e: PointerEvent}) => void;
    onDown?: (e: {x: number; y: number; e: PointerEvent}) => void;
    onMove?: (e: {x: number; y: number; e: PointerEvent}) => void;
    onHover?: (e: {x: number; y: number; e: PointerEvent}) => void;
    onUnhover?: (e: {x: number; y: number; e: PointerEvent}) => void;
}

export interface TextProps extends YogaNodeProps {
    text?: string;
    fontSize?: number;
    material?: Material | null;
    textAlign?: 'left' | 'center' | 'right';
    textWrap?: 'none' | 'soft' | 'hard' | 'clip';
    /**
     * Text effect to apply.
     * For `outline`, you need to have the Outline option checked in Wonderland Editor.
     * For `shadow`, no special setup is required in Wonderland Editor.
     */
    textEffect?: 'none' | 'outline' | 'shadow';
    /** Color of the text effect */
    textEffectColor?: Color | null;
    /** Offset of the text effect */
    textEffectOffset?: Vec2 | null;
}

export interface RoundedRectangleProps extends YogaNodeProps {
    /* Material for the rounded rectangle mesh */
    material?: Material | null;
    /* Material for the rounded rectangle border */
    borderMaterial?: Material | null;
    /* Rounding in pixel-like units */
    rounding?: number;
    /* Rounding resolution */
    resolution?: number;
    /* Width of the border in pixel-like units; no border when 0 */
    borderSize?: number;
    roundTopLeft?: boolean;
    roundTopRight?: boolean;
    roundBottomLeft?: boolean;
    roundBottomRight?: boolean;
}

export interface MeshProps extends YogaNodeProps {
    material?: Material | null;
    mesh?: Mesh | null;
}

export interface NineSliceProps extends YogaNodeProps {
    material?: Material | null;
    texture?: Texture | null;
    borderSize?: number;
    borderTextureSize?: number;
}

/**
 * A 3D model in the UI: a copy of the meshes of a scene object, scaled to fit the node.
 * Its animations only change the transform of that copy, without a React update or layout.
 */
export interface ModelProps extends YogaNodeProps {
    /**
     * Object whose meshes to show, including those of its children, e.g. from a
     * `@property.object()`. It may be hidden in the scene by deactivating its meshes. Its
     * scripts and colliders are not copied; materials are shared. Skinned meshes are shown
     * without animation.
     */
    model?: Object3D | null;
    /** Rotation at rest as x, y and z angles in degrees, on top of the object's own. */
    rotation?: readonly [number, number, number];
    /** Size relative to the largest one that fits the node at every angle; 1 by default */
    modelScale?: number;
    /** Degrees per second to turn around the vertical axis. At 0, it turns back to rest. */
    spin?: number;
    /**
     * Like `spin`, while hovered; defaults to `spin`. All hover effects follow the nearest
     * node that handles pointer events, so a model in a button reacts to the whole button.
     */
    hoverSpin?: number;
    /** Size while hovered, relative to the normal size; 1 by default */
    hoverScale?: number;
    /** How far to move towards the viewer while hovered, in pixel-like units */
    hoverDepth?: number;
    /** Duration of the hover effects in seconds, 0.15 by default */
    hoverDuration?: number;
}

/**
 * A horizontal slider. Dragging it only changes transforms of its scene objects, without a
 * React update or layout. Its node needs a `height`; the thumb is centered in it.
 */
export interface SliderProps extends YogaNodeProps {
    /** Current value. Without it, the slider keeps its own value. */
    value?: number;
    /** Initial value without `value` */
    defaultValue?: number;
    /** 0 by default */
    min?: number;
    /** 1 by default */
    max?: number;
    /** Distance between the possible values, counted from `min`; any value by default */
    step?: number;
    /** Called with each new value while the thumb is dragged */
    onChange?: (value: number) => void;
    /** Called with the value when the thumb is released, if the drag changed it */
    onChangeEnd?: (value: number) => void;

    /** Height of the track in pixel-like units, 8 by default and at most `thumbSize` */
    trackHeight?: number;
    /** Width and height of the thumb in pixel-like units, 28 by default */
    thumbSize?: number;
    /** Rounding of the thumb in pixel-like units; a circle by default */
    thumbRounding?: number;
    /** Height of the thumb above the track in pixel-like units, flat by default */
    thumbDepth?: number;
    /** Size of the thumb's beveled edge in pixel-like units, at most `thumbDepth` */
    thumbBevel?: number;
    /** Size of the thumb while hovered or dragged, 1.15 by default */
    thumbHoverScale?: number;

    trackMaterial?: Material | null;
    /** Material of the track up to the thumb */
    fillMaterial?: Material | null;
    thumbMaterial?: Material | null;
    /** Material for the walls of the thumb; defaults to `thumbMaterial` */
    thumbSideMaterial?: Material | null;
    /** Material for the bevel of the thumb; defaults to `thumbMaterial` */
    thumbBevelMaterial?: Material | null;
}

export type ReactComp = Component & {
    needsUpdate: boolean;
    textMaterial: Material;
    scaling: number[];
    renderCallback: () => void;
    callbacks: Record<string, any>;

    setContext(c: any): void;
    updateLayout(): void;
    render(): ReactNode;
};

/**
 * The renderer's host elements and their props, for JSX: `<container>`, `<mesh>`,
 * `<roundedRectangle>`, `<nineSlice>`, `<model>`, `<slider>` and `<text3d>` (SVG already uses `text`). A
 * ref on a host element receives its `Object3D`.
 */
export interface HostElements {
    container: PropsWithChildren<YogaNodeProps> & RefAttributes<Object3D>;
    mesh: PropsWithChildren<MeshProps> & RefAttributes<Object3D>;
    roundedRectangle: PropsWithChildren<RoundedRectangleProps> & RefAttributes<Object3D>;
    nineSlice: PropsWithChildren<NineSliceProps> & RefAttributes<Object3D>;
    model: PropsWithChildren<ModelProps> & RefAttributes<Object3D>;
    slider: SliderProps & RefAttributes<Object3D>;
    text3d: TextProps & RefAttributes<Object3D>;
}

/* The automatic JSX runtime (`jsx: react-jsx`) reads React.JSX; the classic runtime and
 * @types/react before 18.2.8 read the global JSX namespace. */
declare module 'react' {
    namespace JSX {
        interface IntrinsicElements extends HostElements {}
    }
}

declare global {
    namespace JSX {
        interface IntrinsicElements extends HostElements {}
    }
}
