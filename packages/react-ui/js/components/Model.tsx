import {Object3D} from '@wonderlandengine/api';
import React, {forwardRef} from 'react';
import type {ModelProps} from '../renderer-types.js';

/**
 * Shows a 3D model from the scene in the UI, scaled to fit its `width` and `height`.
 *
 * The meshes of `props.model` are copied without its scripts and colliders, so one object
 * can be shown several times and may be hidden in the scene. Turning and hover effects are animated on the scene objects, without re-rendering or layout.
 *
 * @component
 * @example
 * ```tsx
 * <Button onClick={() => equip('blaster')} hovered={{}} active={{}}>
 *   <Model
 *     model={comp.blaster}
 *     width={160}
 *     height={100}
 *     rotation={[0, 90, 0]}
 *     hoverSpin={90}
 *     hoverScale={1.2}
 *   />
 *   <Text>Blaster</Text>
 * </Button>
 * ```
 *
 * @param {ModelProps} props - The model, its animations and layout properties
 * @param {React.Ref<Object3D>} ref - Forward ref to access the node's 3D object
 * @returns {React.ReactElement} A model element
 */
export const Model = forwardRef<Object3D, React.PropsWithChildren<ModelProps>>(
    (props, ref) => {
        return React.createElement('model', {...props, ref: ref}, props.children);
    }
);
Model.displayName = 'Model';
