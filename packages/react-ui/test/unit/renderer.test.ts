import {describe, it, expect, beforeEach, vi} from 'vitest';
import {createElement, useState} from 'react';
import {
    applyLayoutToSceneGraph,
    applyToYogaNode,
    Context,
    NodeWrapper,
    ReactComp,
    applyTextLayout,
    initializeRenderer,
    ReactUiBase,
    UISpace,
} from '../../js/renderer.js';
import {mock} from 'vitest-mock-extended';
import {Align, Config, Edge, FlexDirection, Node, PositionType, Yoga} from 'yoga-layout/load';
import {
    Alignment,
    Emitter,
    Object3D,
    Prefab,
    Scene,
    TextComponent,
    TextEffect,
    TextWrapMode,
    WonderlandEngine,
} from '@wonderlandengine/api';

function createRenderHost() {
    const owner = mock<ReactComp>();
    owner.engine = mock<WonderlandEngine>();
    owner.engine.scene = mock<Scene>();
    owner.engine.scene.addObject = vi.fn(() => mock<Object3D>({isDestroyed: false}));
    owner.object = mock<Object3D>();
    owner.scaling = [1, 1];
    let context!: Context;
    owner.setContext = vi.fn((next: Context) => (context = next));
    return {
        owner,
        get context() {
            return context;
        },
    };
}

describe('React reconciliation', () => {
    it('applies changed layout styles and restores defaults when styles are removed', async () => {
        const renderer = await initializeRenderer();
        const host = createRenderHost();
        const tree = (styled: boolean) =>
            createElement('container', {
                width: 100,
                ...(styled && {
                    padding: 20,
                    flexDirection: FlexDirection.Row,
                    alignSelf: Align.Center,
                }),
            });
        try {
            renderer.render(tree(false), host.owner);
            const root = host.context.root!;
            renderer.render(tree(true), host.owner);
            root.node.calculateLayout(100, 100);
            expect(host.context.root).toBe(root);
            expect(root.node.getComputedPadding(Edge.Left)).toBe(20);
            expect(root.node.getFlexDirection()).toBe(FlexDirection.Row);
            expect(root.node.getAlignSelf()).toBe(Align.Center);

            renderer.render(tree(false), host.owner);
            root.node.calculateLayout(100, 100);
            expect(root.node.getComputedPadding(Edge.Left)).toBe(0);
            expect(root.node.getFlexDirection()).toBe(FlexDirection.Column);
            expect(root.node.getAlignSelf()).toBe(Align.Auto);
        } finally {
            renderer.unmountRoot();
        }
    });

    it('moves keyed children without rebuilding scene objects or changing their state', async () => {
        const renderer = await initializeRenderer();
        const host = createRenderHost();
        const onRender = vi.fn();
        let nextHeight = 1;
        const Item = () => {
            const [height] = useState(() => nextHeight++);
            return createElement('container', {height});
        };
        const tree = (keys: string[]) =>
            createElement('container', {}, keys.map((key) => createElement(Item, {key})));
        try {
            renderer.render(tree(['a', 'b', 'c']), host.owner, onRender);
            const root = host.context.root!;
            const [a, b, c] = root.children;
            renderer.render(tree(['c', 'a', 'b']), host.owner, onRender);
            renderer.render(tree(['c', 'b', 'd', 'a']), host.owner, onRender);
            root.node.calculateLayout(100, 100);

            expect(root.children.map((child) => child.props.height)).toEqual([3, 2, 4, 1]);
            expect(root.children[0]).toBe(c);
            expect(root.children[1]).toBe(b);
            expect(root.children[3]).toBe(a);
            expect(root.node.getChildCount()).toBe(4);
            expect(
                Array.from({length: 4}, (_, i) => root.node.getChild(i).getComputedHeight())
            ).toEqual([3, 2, 4, 1]);
            expect(host.owner.engine.scene.addObject).toHaveBeenCalledTimes(5);
            expect(onRender).toHaveBeenCalledTimes(3);
        } finally {
            renderer.unmountRoot();
        }
    });

    it('clears a removed root, supports remounting and frees the config once on final teardown', async () => {
        const renderer = await initializeRenderer();
        const host = createRenderHost();
        const tree = createElement('container', {}, createElement('container'));
        renderer.render(tree, host.owner);
        const context = host.context;
        const freeConfig = vi.spyOn(context.config, 'free');
        const destroySceneObject = context.root!.object.destroy;

        renderer.render(null, host.owner);
        expect(context.root).toBeNull();
        expect(context.wrappers).toHaveLength(0);
        expect(destroySceneObject).toHaveBeenCalledOnce();
        expect(freeConfig).not.toHaveBeenCalled();

        renderer.render(tree, host.owner);
        expect(host.context).toBe(context);
        expect(context.wrappers).toHaveLength(2);
        renderer.unmountRoot();
        renderer.unmountRoot();
        expect(context.root).toBeNull();
        expect(context.wrappers).toHaveLength(0);
        expect(freeConfig).toHaveBeenCalledOnce();
        expect(renderer.rootContainer).toBeNull();
    });

    it('combines nested offsets when computing world-space collider bounds', async () => {
        const renderer = await initializeRenderer();
        const host = createRenderHost();
        const absolute = (left: number, top: number, width: number, height: number) => ({
            left,
            top,
            width,
            height,
            position: PositionType.Absolute,
        });
        try {
            renderer.render(
                createElement(
                    'container',
                    {width: 100, height: 100},
                    createElement(
                        'container',
                        absolute(80, 10, 20, 20),
                        createElement('container', absolute(10, -20, 30, 20))
                    )
                ),
                host.owner
            );
            host.context.root!.node.calculateLayout(100, 100);
            expect(host.context.computeUIBounds()).toEqual({
                minX: 0,
                maxX: 120,
                minY: -10,
                maxY: 100,
            });
        } finally {
            renderer.unmountRoot();
        }
    });
});

describe('Screen input', () => {
    class ScreenUI extends ReactUiBase {
        render() {
            return null;
        }
    }

    it('stops pointer dispatch when a move handler destroys the UI', async () => {
        const host = createRenderHost();
        const ui = new ScreenUI(mock<Prefab>());
        const renderer = await initializeRenderer();
        ui.renderer = renderer;
        ui.init();
        const onHover = vi.fn();
        const childMove = vi.fn();
        const tree = createElement(
            'container',
            {width: 100, height: 100, onMove: () => ui.onDestroy(), onHover},
            createElement('container', {width: 100, height: 100, onMove: childMove})
        );
        try {
            renderer.render(tree, host.owner);
            host.context.root!.node.calculateLayout(100, 100);
            ui.setContext(host.context);

            expect(() =>
                ui.onMove({x: 10, y: 10, e: new PointerEvent('pointermove')})
            ).not.toThrow();
            expect(ui.ctx).toBeNull();
            expect(host.context.root).toBeNull();
            expect(childMove).not.toHaveBeenCalled();
            expect(onHover).not.toHaveBeenCalled();
        } finally {
            renderer.unmountRoot();
        }
    });

    it('handles offset-canvas pointer events only while active, including before a view is assigned', () => {
        const canvas = document.createElement('canvas');
        vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(
            new DOMRect(100, 50, 300, 200)
        );
        const removeListener = vi.spyOn(canvas, 'removeEventListener');
        const engine = mock<WonderlandEngine>({canvas, onResize: new Emitter()});
        const ui = new ScreenUI(mock<Prefab>({engine}));
        ui.space = UISpace.Screen;
        ui.dpr = 2;
        ui.init();
        const onClick = vi.spyOn(ui, 'onClick');
        const onMove = vi.spyOn(ui, 'onMove');
        const onDown = vi.spyOn(ui, 'onDown');
        const onUp = vi.spyOn(ui, 'onUp');
        const dispatch = (type: string, isPrimary = true) => {
            const event = new PointerEvent(type, {clientX: 115, clientY: 60, isPrimary});
            canvas.dispatchEvent(event);
            return event;
        };

        ui.onActivate();
        for (const [type, handler] of [
            ['click', onClick],
            ['pointermove', onMove],
            ['pointerdown', onDown],
            ['pointerup', onUp],
        ] as const) {
            const event = dispatch(type);
            expect(handler).toHaveBeenCalledWith({x: 30, y: 20, e: event});
        }
        dispatch('pointerdown', false);
        expect(onDown).toHaveBeenCalledOnce();

        ui.onDeactivate();
        expect(removeListener).toHaveBeenCalledWith('click', ui.callbacks.click, {capture: true});
        dispatch('click');
        expect(onClick).toHaveBeenCalledOnce();
        ui.onActivate();
        dispatch('click');
        expect(onClick).toHaveBeenCalledTimes(2);
        ui.onDeactivate();
    });
});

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
            obj.addComponent = vi.fn((_, x) => {
                textComp.text = x.text;
                textComp.alignment = x.alignment;
                textComp.effect = x.effect;
                textComp.effectOffset = x.effectOffset;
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

        it('updates and resets alignment on an existing text component', () => {
            const obj = mockNodeWrapper.object;
            const textComp = mock<TextComponent>();
            textComp.alignment = Alignment.Left;
            obj.getComponent = vi.fn(() => textComp);

            for (const [textAlign, alignment] of [
                ['center', Alignment.Center],
                ['right', Alignment.Right],
                [undefined, Alignment.Left],
            ] as const) {
                mockNodeWrapper.props = {textAlign};
                applyTextLayout(mockNodeWrapper, obj, mockContext);
                expect(textComp.alignment).toBe(alignment);
            }
            expect(obj.addComponent).not.toHaveBeenCalled();
        });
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
    });
});
