import {Material, Object3D} from '@wonderlandengine/api';
import React, {forwardRef, useContext} from 'react';
import {DEFAULT_THUMB_SIZE} from '../helpers/slider-helpers.js';
import type {Color, SliderProps as HostSliderProps} from '../renderer-types.js';
import {parseColor} from '../utils.js';
import {FlatMaterial, MaterialContext} from './component-types.js';
import {useMaterialClone} from './use-material-clone.js';
import {warnMissingMaterial} from './warn.js';

export interface SliderProps extends HostSliderProps {
    /** Color of the track, without `trackMaterial` */
    trackColor?: Color;
    /** Color of the track up to the thumb, without `fillMaterial` */
    fillColor?: Color;
    /** Color of the thumb, without `thumbMaterial`; its walls are darker */
    thumbColor?: Color;
}

const tempColor = new Float32Array(4);

function useColor(given: Material | null | undefined, color: Color, brightness = 1) {
    const {panelMaterial} = useContext(MaterialContext);
    const clone = useMaterialClone(panelMaterial, !given);
    if (given || !clone) return given;
    parseColor(color, tempColor);
    for (let i = 0; i < 3; ++i) tempColor[i] *= brightness;
    (clone as unknown as FlatMaterial).setColor(tempColor);
    return clone;
}

/**
 * Lets the user choose a number by dragging a thumb along a track, or by pressing the track.
 *
 * Dragging moves the scene objects directly, without re-rendering or layout. With
 * `defaultValue`, the slider keeps its own value; what `onChange` does is then all that
 * happens. With `value`, set the new value in `onChange` or `onChangeEnd`, otherwise the
 * thumb goes back when it is released.
 *
 * @component
 * @example
 * ```tsx
 * <Slider
 *   width={300}
 *   defaultValue={0.5}
 *   onChange={(volume) => (audio.volume = volume)}
 * />
 * <Slider min={0} max={180} step={15} value={speed} onChange={setSpeed} />
 * ```
 *
 * @param {SliderProps} props - Range, value, appearance and layout properties
 * @param {React.Ref<Object3D>} ref - Forward ref to access the underlying 3D object
 * @returns {React.ReactElement} A slider element
 */
export const Slider = forwardRef<Object3D, SliderProps>((props, ref) => {
    const {trackColor, fillColor, thumbColor = '#fff', ...rest} = props;
    const trackMaterial = useColor(props.trackMaterial, trackColor ?? '#555');
    const fillMaterial = useColor(props.fillMaterial, fillColor ?? '#4a8cff');
    const thumbMaterial = useColor(props.thumbMaterial, thumbColor);
    /* A given material is used for the whole thumb, since it may be lit. */
    const sideMaterial = useColor(
        props.thumbSideMaterial ?? props.thumbMaterial,
        thumbColor,
        0.6
    );
    if (!thumbMaterial) warnMissingMaterial('Slider', 'panelMaterial');

    return React.createElement('slider', {
        width: '100%',
        height: props.thumbSize ?? DEFAULT_THUMB_SIZE,
        ...rest,
        trackMaterial,
        fillMaterial,
        thumbMaterial,
        thumbSideMaterial: sideMaterial,
        ref,
    });
});
Slider.displayName = 'Slider';
