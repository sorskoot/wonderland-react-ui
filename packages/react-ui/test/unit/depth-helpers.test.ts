import {describe, expect, it} from 'vitest';
import {computeRaisedHeight, stepPress} from '../../js/helpers/depth-helpers.js';

describe('computeRaisedHeight', () => {
    it('moves from depth to depth - pressDepth, scaled to scene units', () => {
        expect(computeRaisedHeight(30, 20, 0, 0.01)).toBeCloseTo(0.3);
        expect(computeRaisedHeight(30, 20, 0.5, 0.01)).toBeCloseTo(0.2);
        expect(computeRaisedHeight(30, 20, 1, 0.01)).toBeCloseTo(0.1);
    });

    it('never moves the front face below the base', () => {
        expect(computeRaisedHeight(10, 50, 1, 1)).toBe(0);
        expect(computeRaisedHeight(undefined, 50, 1, 1)).toBe(0);
    });
});

describe('stepPress', () => {
    it('reaches the target after the duration and does not overshoot', () => {
        expect(stepPress(0, 1, 0.05, 0.1)).toBeCloseTo(0.5);
        expect(stepPress(0.5, 1, 1, 0.1)).toBe(1);
        expect(stepPress(0.5, 0, 0.025, 0.1)).toBeCloseTo(0.25);
        expect(stepPress(0.1, 0, 1, 0.1)).toBe(0);
    });

    it('jumps to the target without a duration', () => {
        expect(stepPress(0, 1, 0, 0)).toBe(1);
    });
});
