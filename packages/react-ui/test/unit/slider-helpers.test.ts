import {describe, expect, it, vi} from 'vitest';
import {mock} from 'vitest-mock-extended';
import type {Object3D} from '@wonderlandengine/api';
import {
    endSliderDrag,
    moveSliderDrag,
    positionToValue,
    snapValue,
    startSliderDrag,
    stepSlider,
    valueToPosition,
    type SliderState,
} from '../../js/helpers/slider-helpers.js';
import type {SliderProps} from '../../js/renderer-types.js';
import type {Context, NodeWrapper} from '../../js/renderer.js';

describe('snapValue', () => {
    it('limits values to the range', () => {
        expect(snapValue(-1)).toBe(0);
        expect(snapValue(2)).toBe(1);
        expect(snapValue(0.123)).toBe(0.123);
        expect(snapValue(NaN, 2, 5)).toBe(2);
        expect(snapValue(3, 5, 5)).toBe(5);
    });

    it('rounds to steps from the minimum, without floating point noise', () => {
        expect(snapValue(0.31, 0, 1, 0.1)).toBe(0.3);
        expect(snapValue(6, 1, 10, 4)).toBe(5);
        /* The maximum can be reached even if it is not on a step. */
        expect(snapValue(10, 1, 10, 4)).toBe(9);
        expect(snapValue(10, 0, 10, 4)).toBe(10);
    });
});

describe('thumb position', () => {
    it('keeps the thumb inside the slider and can be inverted', () => {
        expect(valueToPosition(0, 0, 10, 220, 20)).toBe(10);
        expect(valueToPosition(10, 0, 10, 220, 20)).toBe(210);
        expect(positionToValue(110, 0, 10, 220, 20)).toBe(5);
    });

    it('does not divide by 0', () => {
        expect(valueToPosition(3, 3, 3, 220, 20)).toBe(10);
        expect(positionToValue(5, 2, 8, 20, 20)).toBe(2);
    });
});

/** A slider from 0 to 10 whose thumb moves from 10 to 210. */
function createSlider(props: SliderProps, value = 5) {
    const context = {
        comp: {scaling: [1, 1], needsUpdate: false},
        animatedNodes: new Set(),
    } as unknown as Context;
    const node = {
        props: {min: 0, max: 10, thumbSize: 20, ...props},
        dirty: false,
        node: {getComputedWidth: () => 220, getComputedHeight: () => 20},
        slider: {
            thumb: mock<Object3D>({isDestroyed: false}),
            fill: mock<Object3D>(),
            value,
            dragSource: null,
            hovered: false,
            hover: 0,
        } as unknown as SliderState,
    } as unknown as NodeWrapper;
    return {context, node, slider: node.slider!};
}

describe('dragging', () => {
    it('moves the thumb and reports each new value once', () => {
        const onChange = vi.fn();
        const onChangeEnd = vi.fn();
        const {context, node, slider} = createSlider({step: 1, onChange, onChangeEnd});
        startSliderDrag(node, 'a', 50, context);
        expect(onChange).toHaveBeenLastCalledWith(2);
        moveSliderDrag(node, 52, context);
        expect(onChange).toHaveBeenCalledOnce();
        moveSliderDrag(node, 9999, context);
        expect(onChange).toHaveBeenLastCalledWith(10);
        expect(slider.thumb.setPositionLocal).toHaveBeenLastCalledWith([
            210,
            -10,
            expect.any(Number),
        ]);

        endSliderDrag(node, 'a', context);
        expect(onChangeEnd).toHaveBeenCalledExactlyOnceWith(10);
        expect(node.dirty).toBe(false);
    });

    it('does not jump when the thumb is grabbed beside its center', () => {
        const onChange = vi.fn();
        const onChangeEnd = vi.fn();
        const {context, node, slider} = createSlider({onChange, onChangeEnd});
        startSliderDrag(node, 'a', 118, context);
        endSliderDrag(node, 'a', context);
        expect(onChange).not.toHaveBeenCalled();
        expect(onChangeEnd).not.toHaveBeenCalled();

        startSliderDrag(node, 'a', 118, context);
        moveSliderDrag(node, 138, context);
        expect(slider.value).toBeCloseTo(6);
    });

    it('belongs to the input source that started it', () => {
        const {context, node, slider} = createSlider({});
        startSliderDrag(node, 'a', 50, context);
        startSliderDrag(node, 'b', 200, context);
        endSliderDrag(node, 'b', context);
        expect(slider.dragSource).toBe('a');
        expect(slider.value).toBeCloseTo(2);
    });

    it('asks for a layout pass to return to a controlled value', () => {
        const {context, node} = createSlider({value: 5});
        startSliderDrag(node, 'a', 50, context);
        expect(context.comp.needsUpdate).toBe(false);
        endSliderDrag(node, 'a', context);
        expect(node.dirty).toBe(true);
        expect(context.comp.needsUpdate).toBe(true);
    });
});

describe('stepSlider', () => {
    it('grows the thumb while dragged and stops afterwards', () => {
        const {context, node, slider} = createSlider({thumbHoverScale: 1.5});
        startSliderDrag(node, 'a', 110, context);
        expect(stepSlider(node, 0.01)).toBe(true);
        expect(stepSlider(node, 1)).toBe(false);
        expect(slider.thumb.setScalingLocal).toHaveBeenLastCalledWith([1.5, 1.5, 1.5]);

        endSliderDrag(node, 'a', context);
        expect(stepSlider(node, 1)).toBe(false);
        expect(slider.thumb.setScalingLocal).toHaveBeenLastCalledWith([1, 1, 1]);
    });
});
