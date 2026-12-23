import {describe, expect, it} from 'vitest';
import {
    computeEntryHeight,
    computeRaySlope,
    STRAIGHT,
} from '../../js/helpers/hit-test-helpers.js';

const rect = {left: 100, top: 100, width: 50, height: 50};

describe('computeRaySlope', () => {
    it('points towards the pointer, with y down', () => {
        expect(computeRaySlope(1, 1, 2, [0.01, 0.01])).toEqual([0.5, -0.5]);
    });

    it('treats rays parallel to the UI as straight', () => {
        expect(computeRaySlope(1, 0, 0, [1, 1])).toBe(STRAIGHT);
        expect(computeRaySlope(1, 0, NaN, [1, 1])).toBe(STRAIGHT);
    });
});

describe('computeEntryHeight', () => {
    it('matches the plain rectangle for a flat node and a straight ray', () => {
        expect(computeEntryHeight(rect, 0, 0, 120, 120, STRAIGHT)).toBe(0);
        expect(computeEntryHeight(rect, 0, 0, 90, 120, STRAIGHT)).toBeNull();
        expect(computeEntryHeight(rect, 0, 0, 100, 150, STRAIGHT)).toBe(0);
    });

    it('tests a flat node at the height of its base', () => {
        expect(computeEntryHeight(rect, 20, 20, 90, 120, [1, 0])).toBe(20);
        expect(computeEntryHeight(rect, 20, 20, 140, 120, [1, 0])).toBeNull();
    });

    it('enters through the front face or a wall', () => {
        /* Passes over the left base edge, but the face is hit at x = 110 */
        expect(computeEntryHeight(rect, 0, 30, 80, 120, [1, 0])).toBe(30);
        /* Leaves the box at x = 150, 10 above the base */
        expect(computeEntryHeight(rect, 0, 30, 140, 120, [1, 0])).toBe(10);
        /* Passes in front of the box */
        expect(computeEntryHeight(rect, 0, 30, 151, 120, [1, 0])).toBeNull();
        expect(computeEntryHeight(rect, 0, 30, 60, 120, [1, 0])).toBeNull();
    });
});
