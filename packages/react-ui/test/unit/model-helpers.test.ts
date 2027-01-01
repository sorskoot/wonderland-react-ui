import {describe, expect, it, vi} from 'vitest';
import {mock} from 'vitest-mock-extended';
import {MeshAttribute, MeshComponent, Object3D} from '@wonderlandengine/api';
import {
    applyModelLayout,
    computeModelBounds,
    computeModelReach,
    computeModelScale,
    findHoverNode,
    stepAngle,
    stepModel,
} from '../../js/helpers/model-helpers.js';
import type {ModelProps} from '../../js/renderer-types.js';
import type {Context, NodeWrapper} from '../../js/renderer.js';

describe('computeModelBounds', () => {
    it('measures the space a model needs to turn around its center', () => {
        /* 8 long, 2 high and 6 deep, away from the origin */
        const bounds = computeModelBounds([10, 0, 0, 18, 2, 6, 10, 0, 6, 18, 2, 0]);
        expect(bounds.center).toEqual([14, 1, 3]);
        expect(bounds.radius).toBe(5);
        expect(bounds.halfHeight).toBe(1);
        expect(bounds.halfDepth).toBe(3);
    });

    it('is empty without vertices', () => {
        expect(computeModelBounds([]).radius).toBe(0);
    });
});

describe('computeModelScale', () => {
    const bounds = computeModelBounds([-4, -1, -3, 4, 1, 3]);

    it('is limited by the width or the height', () => {
        expect(computeModelScale(bounds, 20, 100)).toBe(2);
        expect(computeModelScale(bounds, 100, 6)).toBe(3);
    });

    it('is 0 for an empty model or node', () => {
        expect(computeModelScale(computeModelBounds([]), 10, 10)).toBe(0);
        expect(computeModelScale(bounds, 0, 10)).toBe(0);
    });
});

describe('computeModelReach', () => {
    it('covers the side that faces the UI, up to the radius', () => {
        const bounds = computeModelBounds([-4, -1, -3, 4, 1, 3]);
        expect(computeModelReach(bounds, 0)).toBeCloseTo(3);
        expect(computeModelReach(bounds, -90)).toBeCloseTo(4);
        expect(computeModelReach(bounds, 180)).toBeCloseTo(3);
        expect(computeModelReach(bounds, 50)).toBeCloseTo(5, 1);
    });
});

describe('stepAngle', () => {
    it('turns at a constant speed and wraps around', () => {
        expect(stepAngle(0, 90, 0.5)).toBe(45);
        expect(stepAngle(170, 90, 0.5)).toBe(-145);
        expect(stepAngle(-170, -90, 0.5)).toBe(145);
    });

    it('turns back the short way and stops without a speed', () => {
        let angle = -145;
        for (let i = 0; i < 200; ++i) {
            const next = stepAngle(angle, 0, 0.016);
            expect(Math.abs(next)).toBeLessThanOrEqual(Math.abs(angle));
            angle = next;
        }
        expect(angle).toBe(0);
    });
});

/** A scene object that remembers its components. */
function createObject() {
    const meshes: object[] = [];
    const object = mock<Object3D>({isDestroyed: false, children: []});
    object.getComponents.mockImplementation(((type: unknown) =>
        type === MeshComponent ? meshes : []) as never);
    object.addComponent.mockImplementation(((_: unknown, params: object) =>
        meshes.push({active: true, ...params})) as never);
    for (const [getter, value] of [
        [object.getRotationLocal, [0, 0, 0, 1]],
        [object.getPositionLocal, [0, 0, 0]],
        [object.getScalingLocal, [1, 1, 1]],
    ] as const) {
        getter.mockImplementation(((out: number[]) => Object.assign(out, value)) as never);
    }
    return object;
}

/** A scene object with a box from -1 to 1 for each entry of `active`. */
function createTemplate(...active: boolean[]) {
    const object = createObject();
    const attribute = (type: MeshAttribute) =>
        type === MeshAttribute.Position
            ? {get: () => new Float32Array([-1, -1, -1, 1, 1, 1])}
            : null;
    for (const a of active) {
        object.addComponent(MeshComponent, {
            active: a,
            mesh: {vertexCount: 2, attribute},
        } as never);
    }
    return object;
}

function createNode(props: ModelProps) {
    const context = {
        comp: {scaling: [1, 1], engine: {scene: {addObject: vi.fn(createObject)}}},
        animatedModels: new Set(),
    } as unknown as Context;
    const node = {
        props,
        model: null,
        parent: null,
        node: {getComputedWidth: () => 100, getComputedHeight: () => 100},
    } as unknown as NodeWrapper;
    return {context, node};
}

describe('applyModelLayout', () => {
    it('shows a fitted copy of the meshes and keeps it on later passes', () => {
        const {context, node} = createNode({model: createTemplate(true)});
        const parent = mock<Object3D>();
        applyModelLayout(node, parent, context);
        const {copy} = node.model!;
        applyModelLayout(node, parent, context);

        expect(node.model!.copy).toBe(copy);
        expect(copy.getComponents(MeshComponent)).toHaveLength(1);
        expect(node.model!.scale).toBeCloseTo(50 / Math.SQRT2);
    });

    it('leaves out inactive meshes unless the whole template is hidden', () => {
        for (const [active, copied] of [
            [[true, false], 1],
            [[false, false], 2],
        ] as const) {
            const {context, node} = createNode({model: createTemplate(...active)});
            applyModelLayout(node, mock<Object3D>(), context);
            expect(node.model!.copy.getComponents(MeshComponent)).toHaveLength(copied);
        }
    });

    it('replaces the copy when the model changes and removes it without one', () => {
        const second = createTemplate(true);
        const {context, node} = createNode({model: createTemplate(true)});
        const parent = mock<Object3D>();
        applyModelLayout(node, parent, context);
        const {pivot} = node.model!;

        node.props = {model: second};
        applyModelLayout(node, parent, context);
        expect(pivot.destroy).toHaveBeenCalledOnce();
        expect(node.model!.source).toBe(second);

        node.props = {};
        applyModelLayout(node, parent, context);
        expect(node.model).toBeNull();
    });
});

describe('stepModel', () => {
    it('spins while hovered, then returns to rest and stops', () => {
        const {context, node} = createNode({
            model: createTemplate(true),
            hoverSpin: 90,
            hoverScale: 2,
        });
        applyModelLayout(node, mock<Object3D>(), context);
        const model = node.model!;
        expect(stepModel(node, context, 0.1)).toBe(false);

        model.hovered = true;
        expect(stepModel(node, context, 1)).toBe(true);
        expect(model.angle).toBe(90);
        expect(model.pivot.setScalingLocal).toHaveBeenLastCalledWith(
            Array(3).fill(2 * model.scale)
        );

        model.hovered = false;
        let frames = 0;
        while (stepModel(node, context, 0.016)) ++frames;
        expect(frames).toBeLessThan(120);
        expect(model.angle).toBe(0);
        expect(model.pivot.setScalingLocal).toHaveBeenLastCalledWith(
            Array(3).fill(model.scale)
        );
    });
});

describe('findHoverNode', () => {
    it('finds the nearest node that handles pointer events', () => {
        const wrapper = (props: object, parent: unknown = null) =>
            ({props, parent}) as NodeWrapper;
        const button = wrapper({onClick: () => {}}, wrapper({onMove: () => {}}));
        const model = wrapper({}, wrapper({}, button));
        expect(findHoverNode(model)).toBe(button);

        const ownHandler = wrapper({onHover: () => {}}, button);
        expect(findHoverNode(ownHandler)).toBe(ownHandler);

        const alone = wrapper({}, wrapper({}));
        expect(findHoverNode(alone)).toBe(alone);
    });
});
