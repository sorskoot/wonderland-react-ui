import {describe, it, expect} from 'vitest';
import {computeMeshChildTransforms} from '../../js/helpers/mesh-transform-helpers';

describe('mesh transform helpers', () => {
    it('returns center position and resetScaling for roundedRectangle', () => {
        const t = computeMeshChildTransforms(100, 50, 'roundedRectangle');
        expect(t.position).toEqual([50, -25, 0]);
        expect(t.resetScaling).toBe(true);
        expect(t.scaling).toBeUndefined();
    });

    it('returns center position and scaling for plane', () => {
        const t = computeMeshChildTransforms(200, 80, 'mesh');
        expect(t.position).toEqual([100, -40, 0]);
        expect(t.scaling).toEqual([100, 40, 100]);
    });
});
