import {afterEach, describe, expect, it, vi} from 'vitest';
import React, {createElement} from 'react';
import {
    MeshAttribute,
    TextComponent,
    type Material,
    type Mesh,
    type Object3D,
    type Prefab,
    type Scene,
    type Texture,
    type WonderlandEngine,
} from '@wonderlandengine/api';
import {mock} from 'vitest-mock-extended';
import {
    Button,
    Image,
    MaterialContext,
    Panel,
    Panel9Slice,
    ProgressBar,
    Text,
} from '../../js/components.js';
import {ReactComp, ReactUiBase, initializeRenderer} from '../../js/renderer.js';
import {buildRoundedRectangleMeshProps} from '../../js/helpers/mesh-helpers.js';
import {Display} from 'yoga-layout/load';
import {resetWarnings} from '../../js/components/warn.js';

function createSceneObject() {
    const components = new Map<unknown, any[]>();
    const children: any[] = [];
    let parent: any = null;
    const object: any = {
        isDestroyed: false,
        children,
        resetPositionRotation: vi.fn(),
        resetScaling: vi.fn(),
        setPositionLocal: vi.fn(),
        setScalingLocal: vi.fn(),
        destroy: vi.fn(),
        findByNameDirect: vi.fn((name: string) =>
            children.filter((child) => child.name === name)
        ),
        getComponent: vi.fn((type: unknown, index = 0) => components.get(type)?.[index]),
        addComponent: vi.fn((type: unknown, options: Record<string, any> = {}) => {
            const values = components.get(type) ?? [];
            const component =
                type === TextComponent
                    ? {
                          ...options,
                          getBoundingBox: vi.fn(() => new Float32Array(4)),
                          getBoundingBoxForText: vi.fn(() => new Float32Array(4)),
                      }
                    : {mesh: null, material: null, active: true};
            values.push(component);
            components.set(type, values);
            return component;
        }),
    };
    Object.defineProperty(object, 'parent', {
        get: () => parent,
        set: (value) => {
            if (parent) {
                const index = parent.children.indexOf(object);
                if (index >= 0) parent.children.splice(index, 1);
            }
            parent = value;
            if (parent && !parent.children.includes(object)) parent.children.push(object);
        },
    });
    return object as Object3D;
}

function createOwner() {
    const owner = mock<ReactComp>();
    const engine = mock<WonderlandEngine>();
    const scene = mock<Scene>();
    scene.addObject = vi.fn((parent?: Object3D) => {
        const object = createSceneObject();
        if (parent) object.parent = parent;
        return object;
    });
    engine.scene = scene;
    engine.meshes.create = vi.fn(({vertexCount}: {vertexCount: number}) => {
        const positions = {set: vi.fn(), get: vi.fn()};
        return {
            vertexCount,
            attribute: vi.fn((attribute: MeshAttribute) =>
                attribute === MeshAttribute.Position ? positions : undefined
            ),
            update: vi.fn(),
            destroy: vi.fn(),
        } as unknown as Mesh;
    });
    owner.engine = engine;
    owner.object = createSceneObject();
    owner.scaling = [1, 1];
    owner.needsUpdate = false;
    owner.renderCallback = vi.fn();
    owner.setContext = vi.fn();
    return owner;
}

function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return {promise, resolve, reject};
}

async function waitFor(predicate: () => boolean) {
    for (let attempt = 0; attempt < 20 && !predicate(); attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(predicate()).toBe(true);
}

describe('Component regressions', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('warns once when panels have no material, and not when one is available', async () => {
        const renderer = await initializeRenderer();
        const owner = createOwner();
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const material = {clone: vi.fn(() => ({setColor: vi.fn()}))};
        resetWarnings();
        try {
            renderer.render(
                createElement(
                    'container',
                    {},
                    createElement(Panel, {width: 10}),
                    createElement(Panel, {width: 20}),
                    createElement(Panel, {
                        width: 20,
                        material: material as unknown as Material,
                    }),
                    createElement(
                        MaterialContext.Provider,
                        {value: {panelMaterial: material as unknown as Material}},
                        createElement(Panel, {width: 30})
                    )
                ),
                owner
            );
            expect(warn).toHaveBeenCalledOnce();
            expect(warn.mock.calls[0][0]).toMatch(/^Panel has no material/);

            /* A border-only panel is visible, so it doesn't warn. */
            resetWarnings();
            renderer.render(
                createElement(Panel, {
                    width: 10,
                    borderSize: 2,
                    borderMaterial: material as unknown as Material,
                }),
                owner
            );
            expect(warn).toHaveBeenCalledOnce();

            renderer.render(createElement(Panel9Slice, {width: 10}), owner);
            expect(warn).toHaveBeenCalledTimes(2);
            expect(warn.mock.calls[1][0]).toMatch(/^Panel9Slice has no material/);
        } finally {
            renderer.unmountRoot();
            resetWarnings();
        }
    });

    it('keeps Image hooks stable when the source changes type and material', async () => {
        const renderer = await initializeRenderer();
        const owner = createOwner();
        const reactErrors = vi.spyOn(console, 'error').mockImplementation(() => {});
        const clone = {
            flatTexture: null,
            engine: {textures: {load: vi.fn(() => Promise.resolve({} as Texture))}},
        };
        const base = {clone: vi.fn(() => clone)};
        const material = {flatTexture: null, engine: {textures: {load: vi.fn()}}};
        const texture = {} as Texture;
        const tree = (src: string | Texture, explicit?: Material) =>
            createElement(
                MaterialContext.Provider,
                {value: {panelMaterialTextured: base as unknown as Material}},
                createElement(Image, {src, material: explicit, width: 40, height: 40})
            );

        try {
            renderer.render(tree('/first.png'), owner);
            renderer.render(tree(texture, material as unknown as Material), owner);
            await new Promise((resolve) => setTimeout(resolve, 0));

            expect(owner.renderCallback).toHaveBeenCalledTimes(2);
            expect(owner.setContext).toHaveBeenCalledOnce();
            expect(owner.setContext.mock.calls[0][0].root.props.material).toBe(material);
            expect(reactErrors).not.toHaveBeenCalled();
        } finally {
            renderer.unmountRoot();
        }
    });

    it('does not let a stale image load replace the latest texture', async () => {
        const renderer = await initializeRenderer();
        const owner = createOwner();
        const reactErrors = vi.spyOn(console, 'error').mockImplementation(() => {});
        const requests: Array<ReturnType<typeof deferred<Texture>>> = [];
        const material = {
            flatTexture: null as Texture | null,
            engine: {
                textures: {
                    load: vi.fn(() => {
                        const request = deferred<Texture>();
                        requests.push(request);
                        return request.promise;
                    }),
                },
            },
        };
        const tree = (src: string) =>
            createElement(
                MaterialContext.Provider,
                {value: {}},
                createElement(Image, {
                    src,
                    material: material as unknown as Material,
                    width: 40,
                    height: 40,
                })
            );

        try {
            renderer.render(tree('/slow.png'), owner);
            await waitFor(() => requests.length === 1);
            renderer.render(tree('/fast.png'), owner);
            await waitFor(() => requests.length === 2);

            const slow = {} as Texture;
            const fast = {} as Texture;
            requests[1].resolve(fast);
            await new Promise((resolve) => setTimeout(resolve, 0));
            requests[0].resolve(slow);
            await new Promise((resolve) => setTimeout(resolve, 0));

            expect(material.flatTexture).toBe(fast);
        } finally {
            renderer.unmountRoot();
        }
    });

    it('does not apply an image load after its component unmounts', async () => {
        const renderer = await initializeRenderer();
        const owner = createOwner();
        const request = deferred<Texture>();
        const material = {
            flatTexture: null as Texture | null,
            engine: {textures: {load: vi.fn(() => request.promise)}},
        };

        try {
            renderer.render(
                createElement(Image, {
                    src: '/pending.png',
                    material: material as unknown as Material,
                    width: 40,
                    height: 40,
                }),
                owner
            );
            await waitFor(() => material.engine.textures.load.mock.calls.length === 1);
            renderer.unmountRoot();
            request.resolve({} as Texture);
            await new Promise((resolve) => setTimeout(resolve, 0));

            expect(material.flatTexture).toBeNull();
        } finally {
            renderer.unmountRoot();
        }
    });

    it('reports image texture load failures', async () => {
        const renderer = await initializeRenderer();
        const owner = createOwner();
        const error = new Error('Texture unavailable');
        const material = {
            flatTexture: null,
            engine: {textures: {load: vi.fn(() => Promise.reject(error))}},
        };
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

        try {
            renderer.render(
                createElement(Image, {
                    src: '/missing.png',
                    material: material as unknown as Material,
                    width: 40,
                    height: 40,
                }),
                owner
            );
            await waitFor(() => consoleError.mock.calls.length === 1);

            expect(consoleError).toHaveBeenCalledWith(
                'Failed to load image texture "/missing.png".',
                error
            );
        } finally {
            renderer.unmountRoot();
        }
    });

    it('keeps Text hooks stable when switching between inherited and explicit materials', async () => {
        const renderer = await initializeRenderer();
        const owner = createOwner();
        const reactErrors = vi.spyOn(console, 'error').mockImplementation(() => {});
        const cloned = {
            color: '#ffffff',
            setColor: vi.fn(),
            setEffectColor: vi.fn(),
        };
        const base = {color: '#ffffff', clone: vi.fn(() => cloned)};
        const explicit = {
            color: '#ffffff',
            setColor: vi.fn(),
            setEffectColor: vi.fn(),
        };
        const tree = (material?: Material) =>
            createElement(
                MaterialContext.Provider,
                {value: {textMaterial: base as unknown as Material}},
                createElement(Text, {text: 'Label', color: '#ffffff', material})
            );

        try {
            renderer.render(tree(explicit as unknown as Material), owner);
            renderer.render(tree(), owner);
            await new Promise((resolve) => setTimeout(resolve, 0));

            expect(owner.renderCallback).toHaveBeenCalledTimes(2);
            expect(owner.setContext.mock.calls[0][0].root.props.material).toBe(cloned);
            expect(reactErrors).not.toHaveBeenCalled();
        } finally {
            renderer.unmountRoot();
        }
    });

    it('clears Button active state when released outside and composes user handlers', async () => {
        class ScreenUI extends ReactUiBase {
            render() {
                return null;
            }
        }

        const renderer = await initializeRenderer();
        const ui = new ScreenUI(mock<Prefab>());
        const owner = createOwner();
        const onDown = vi.fn();
        const onUp = vi.fn();
        const tree = createElement(
            MaterialContext.Provider,
            {value: {}},
            createElement(
                Button,
                {
                    width: 100,
                    height: 100,
                    backgroundColor: '#111111',
                    hovered: {},
                    active: {backgroundColor: '#ff0000'},
                    onDown,
                    onUp,
                },
                'Press'
            )
        );

        try {
            renderer.render(tree, owner);
            const context = owner.setContext.mock.calls[0][0];
            ui.setContext(context);
            context.root!.node.calculateLayout(100, 100);
            ui.onDown({x: 10, y: 10, e: new PointerEvent('pointerdown')});
            expect(context.root!.props.backgroundColor).toBe('#ff0000');
            expect(onDown).toHaveBeenCalledOnce();

            ui.onUp({x: 150, y: 150, e: new PointerEvent('pointerup')});

            expect(context.root!.props.backgroundColor).toBe('#111111');
            expect(onUp).toHaveBeenCalledOnce();
        } finally {
            renderer.unmountRoot();
        }
    });

    it.each([
        {width: 20, value: 0},
        {width: 20, value: 0.01},
        {width: 180, value: 0.01},
        {width: 180, value: 1},
    ])(
        'keeps a $value-progress fill within its $width-unit track',
        async ({width, value}) => {
            const renderer = await initializeRenderer();
            const owner = createOwner();
            const tree = createElement(
                MaterialContext.Provider,
                {value: {}},
                createElement(ProgressBar, {
                    width,
                    height: 10,
                    value,
                })
            );

            try {
                renderer.render(tree, owner);
                const context = owner.setContext.mock.calls[0][0];
                const fill = context.wrappers.find(
                    (wrapper) => wrapper.props.width === `${100 * value}%`
                )!;
                context.root.node.calculateLayout(width, 10);

                if (value === 0) {
                    expect(fill.props.display).toBe(Display.None);
                    expect(fill.node.getComputedWidth()).toBe(0);
                } else {
                    expect(fill.props.display).toBeUndefined();
                    if (width === 180) {
                        expect(fill.node.getComputedWidth()).toBeGreaterThan(0);
                    }
                    expect(fill.node.getComputedWidth()).toBeLessThanOrEqual(width);
                }
            } finally {
                renderer.unmountRoot();
            }
        }
    );

    it('clamps rounded corners to half the available width and height', () => {
        const props = buildRoundedRectangleMeshProps({rounding: 30}, 20, 10, [1, 1]);
        expect(props.rounding).toBe(5);
    });
});
