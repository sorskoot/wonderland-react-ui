import {describe, it, expect, beforeEach, vi} from 'vitest';
import {createElement} from 'react';
import {
    applyLayoutToSceneGraph,
    applyToYogaNode,
    Context,
    NodeWrapper,
    ReactComp,
    applyTextLayout,
    initializeRenderer,
    reconcilerInstance,
    ReactUiBase,
    UISpace,
} from '../../js/renderer.js';
import {COLLIDER_THICKNESS} from '../../js/constants.js';
import {mock, mockDeep} from 'vitest-mock-extended';
import {Config, Node, Wrap, Yoga} from 'yoga-layout/load';
import {
    Alignment,
    CollisionComponent,
    Material,
    Object3D,
    Scene,
    TextComponent,
    TextEffect,
    TextWrapMode,
    WonderlandEngine,
} from '@wonderlandengine/api';
import {CursorTarget} from '@wonderlandengine/components';
import {Text} from '../../js/components/Text.js';
import {MaterialContext, TextMaterial} from '../../js/components/component-types.js';
import type {TextProps} from '../../js/renderer-types.js';

function layoutNode(left: number, top: number, width: number, height: number) {
    return mock<NodeWrapper>({
        children: [],
        dirty: false,
        node: mock<Node>({
            hasNewLayout: () => false,
            getComputedLeft: () => left,
            getComputedTop: () => top,
            getComputedWidth: () => width,
            getComputedHeight: () => height,
        }),
    });
}

describe('Renderer', () => {
    let mockContext: Context;
    let mockNodeWrapper: NodeWrapper;
    beforeEach(() => {
        mockContext = mock<Context>();
        mockContext.comp = mock<ReactComp>();
        mockContext.comp.object = mock<Object3D>();
        mockContext.comp.engine = mock<WonderlandEngine>();
        mockContext.comp.engine.scene = mock<Scene>();
        mockContext.comp.engine.scene.addObject = (obj: Object3D) => obj;

        mockNodeWrapper = mock<NodeWrapper>();
        mockNodeWrapper.node = mock<Node>();
        mockNodeWrapper.object = mock<Object3D>();
        mockNodeWrapper.parent = null;
        mockNodeWrapper.children = [];
    });

    describe('applyLayoutToSceneGraph', () => {
        it('should apply layout to scene graph nodes', () => {
            applyLayoutToSceneGraph(mockNodeWrapper, mockContext);
        });
    });

    describe('applyToYogaNode', () => {
        it('should apply properties to yoga node', () => {
            const tag = 'container';
            const node = mockNodeWrapper.node;
            const props = {
                width: 100,
                height: 200,
            };

            applyToYogaNode(tag, node, props, mockNodeWrapper, mockContext);

            expect(mockNodeWrapper.props).toEqual(props);
        });

        it('should apply events to yoga node', () => {
            const tag = 'container';
            const node = mockNodeWrapper.node;
            const props = {
                onHover: () => console.log('hover'),
                onUnhover: () => console.log('unhover'),
                onDown: () => console.log('down'),
                onUp: () => console.log('up'),
            };

            applyToYogaNode(tag, node, props, mockNodeWrapper, mockContext);

            expect(mockNodeWrapper.props).toEqual(props);
        });
    });

    describe('applyTextLayout', () => {
        it('should apply text layout to yoga node', () => {
            const props = {
                text: 'Hello World',
                fontSize: 24,
                textAlign: 'center',
                textWrap: 'soft',
                textEffect: 'shadow',
                textEffectColor: '#ff0000',
                textEffectOffset: [0.1, -0.1],
            };
            mockNodeWrapper.props = props;
            const obj = mockNodeWrapper.object;

            const textComp = mock<TextComponent>();
            textComp.effectOffset = new Float32Array(2);
            obj.addComponent = vi.fn((_, x) => {
                textComp.text = x.text;
                textComp.alignment = x.alignment;
                textComp.verticalAlignment = x.verticalAlignment;
                textComp.wrapMode = x.wrapMode;
                textComp.material = x.material;
                return textComp;
            });

            applyTextLayout(mockNodeWrapper, obj, mockContext);

            expect(textComp.text).toBe(props.text);
            expect(textComp.alignment).toBe(Alignment.Center);
            expect(textComp.wrapMode).toBe(TextWrapMode.Soft);
            expect(textComp.effect).toBe(TextEffect.Shadow);
            expect(textComp.effectOffset).toEqual([0.1, -0.1]);
        });
    });

    it('updates and resets text effects on the same component', async () => {
        const renderer = await initializeRenderer();
        const engineOffset = Float32Array.of(0.125, -0.125);
        const textComp = mock<TextComponent>();
        textComp.effectOffset = engineOffset;
        const obj = mockNodeWrapper.object;
        obj.addComponent = vi.fn((_, props) => {
            Object.assign(textComp, props);
            obj.getComponent.mockReturnValue(textComp);
            return textComp;
        });

        const comp = mockContext.comp;
        comp.scaling = [0.01, 0.01];
        comp.engine.scene.addObject = vi.fn(() => obj);
        const material = mock<Material & TextMaterial>();
        const effectColors: number[][] = [];
        material.setEffectColor = vi.fn((color) => effectColors.push(Array.from(color)));
        const template = mock<Material & TextMaterial>({
            color: 0xffffffff,
            clone: () => material,
        });
        const tree = (props: TextProps) =>
            createElement(
                MaterialContext.Provider,
                {value: {textMaterial: template}},
                createElement(Text, {text: 'Hello', ...props})
            );

        renderer.render(
            tree({
                textEffect: 'shadow',
                textEffectColor: '#ff0000',
                textEffectOffset: [0.25, -0.25],
            }),
            comp
        );
        try {
            expect(effectColors).toEqual([[1, 0, 0, 1]]);

            reconcilerInstance.updateContainer(
                tree({
                    textEffect: 'outline',
                    textEffectColor: 0,
                    textEffectOffset: [0.5, 0],
                }),
                renderer.rootContainer,
                null
            );
            expect(effectColors).toEqual([[1, 0, 0, 1], [0, 0, 0, 0]]);
            expect(textComp.effect).toBe(TextEffect.Outline);
            expect(textComp.effectOffset).toEqual([0.5, 0]);

            reconcilerInstance.updateContainer(
                tree({}),
                renderer.rootContainer,
                null
            );
            expect(textComp.effect).toBe(TextEffect.None);
            expect(textComp.effectOffset).toEqual(engineOffset);
            expect(obj.addComponent).toHaveBeenCalledTimes(1);
        } finally {
            renderer.unmountRoot();
        }
    });
});

describe('Context', () => {
    describe('constructor', () => {
        it('should create a Context instance', () => {
            const mockComp = mock<ReactComp>();
            const mockYoga = mock<Yoga>();
            const mockConfig = mock<Config>();
            mockYoga.Config.create = vi.fn(() => mockConfig);
            const context = new Context(mockComp, mockYoga);
            expect(context).toBeInstanceOf(Context);
            expect(context.comp).toBe(mockComp);
            expect(mockYoga.Config.create).toHaveBeenCalled();
            expect(context.config).toBe(mockConfig);
        });
    });

    describe('computeUIBounds', () => {
        it('should compute UI bounds', () => {
            const mockComp = mock<ReactComp>();
            const mockYoga = mock<Yoga>();
            const mockConfig = mock<Config>();
            mockYoga.Config.create = vi.fn(() => mockConfig);
            const context = new Context(mockComp, mockYoga);
            context.root = mock<NodeWrapper>();
            context.root.children = [];
            context.root.node = mock<Node>();

            const minX = 10;
            const minY = 20;
            const width = 30;
            const height = 40;

            context.root.node.getComputedLeft = vi.fn(() => minX);
            context.root.node.getComputedTop = vi.fn(() => minY);
            context.root.node.getComputedWidth = vi.fn(() => width);
            context.root.node.getComputedHeight = vi.fn(() => height);

            const bounds = context.computeUIBounds();

            expect(bounds.minX).toEqual(minX);
            expect(bounds.maxX).toEqual(minX + width);
            expect(bounds.minY).toEqual(minY);
            expect(bounds.maxY).toEqual(minY + height);
        });

        it('should handle NaN with an error', () => {
            const mockComp = mock<ReactComp>();
            const mockYoga = mock<Yoga>();
            const mockConfig = mock<Config>();
            mockYoga.Config.create = vi.fn(() => mockConfig);
            const context = new Context(mockComp, mockYoga);
            context.root = mock<NodeWrapper>();
            context.root.children = [];
            context.root.node = mock<Node>();

            const minX = NaN;
            const minY = NaN;
            const width = NaN;
            const height = NaN;

            context.root.node.getComputedLeft = vi.fn(() => minX);
            context.root.node.getComputedTop = vi.fn(() => minY);
            context.root.node.getComputedWidth = vi.fn(() => width);
            context.root.node.getComputedHeight = vi.fn(() => height);

            expect(() => {
                context.computeUIBounds();
            }).toThrowError('Context.computeUIBounds: Invalid layout values detected');
        });

        it.each([
            [Infinity, 30],
            [Number.MAX_VALUE, Number.MAX_VALUE],
        ])('rejects invalid descendant geometry (left=%s, width=%s)', (left, width) => {
            const yoga = mock<Yoga>();
            yoga.Config.create = vi.fn(() => mock<Config>());
            const context = new Context(mock<ReactComp>(), yoga);
            context.root = layoutNode(0, 0, 100, 100);
            const child = layoutNode(left, 0, width, 15);
            child.tag = 'mesh';
            context.root.children.push(child);

            expect(() => context.computeUIBounds()).toThrow(
                'Invalid layout values detected for node tag="mesh"'
            );
        });
    });
});

describe('ReactUiBase world-space collider layout', () => {
    let ui: ReactUiBase;
    let colliderObject: Object3D;
    let extents: Float32Array;
    let worldScale: number[];

    beforeEach(() => {
        const object = mock<Object3D>();
        colliderObject = mock<Object3D>();
        extents = new Float32Array(3);
        worldScale = [2, 3, 1];
        const collision = new CollisionComponent(mock<Scene>());
        Object.defineProperty(collision, 'extents', {value: extents});
        const target = mockDeep<CursorTarget>();
        vi.mocked(colliderObject.getComponent).mockImplementation((type) =>
            type === CollisionComponent ? collision : target
        );
        vi.mocked(object.findByNameDirect).mockReturnValue([colliderObject]);
        vi.mocked(object.getScalingWorld).mockImplementation(
            (out = new Float32Array(3)) => {
                for (let i = 0; i < 3; i++) {
                    out[i] = worldScale[i];
                }
                return out;
            }
        );

        class TestUi extends ReactUiBase {
            override get object() {
                return object;
            }

            render() {
                return null;
            }
        }

        ui = new TestUi(mock<Scene>());
        ui.space = UISpace.World;
        ui.scaling = [0.25, 0.125];
        ui.viewportChanged = false;
        const yoga = mock<Yoga>();
        yoga.Config.create = vi.fn(() => mock<Config>());
        const context = new Context(ui, yoga);
        context.root = layoutNode(2, 4, 12, 16);
        ui.setContext(context);
        ui.onActivate();
        vi.mocked(colliderObject.setPositionLocal).mockClear();
    });

    it('sets the center in local units and the half-extents in world units', () => {
        ui.updateLayout();

        expect(colliderObject.setPositionLocal).toHaveBeenCalledWith([
            2,
            -1.5,
            COLLIDER_THICKNESS / 2,
        ]);
        expect(extents).toEqual(new Float32Array([3, 3, COLLIDER_THICKNESS / 2]));
    });

    it.each([
        ['an extent', 0.25, 3e38],
        ['the center', 3e38, 0.01],
    ])(
        'leaves the collider unchanged when %s overflows float32',
        (_, uiScaleX, worldScaleX) => {
            const previousExtents = extents.slice();
            ui.scaling[0] = uiScaleX;
            worldScale[0] = worldScaleX;

            expect(() => ui.updateLayout()).toThrow('Invalid collider geometry');
            expect(colliderObject.setPositionLocal).not.toHaveBeenCalled();
            expect(extents).toEqual(previousExtents);
        }
    );
});
