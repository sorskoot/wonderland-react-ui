import {createElement, StrictMode, type ReactElement} from 'react';
import {describe, expect, it, vi} from 'vitest';
import {mock} from 'vitest-mock-extended';
import type {Material, Object3D, Scene, WonderlandEngine} from '@wonderlandengine/api';
import {useMaterialClone} from '../../js/components/use-material-clone.js';
import {initializeRenderer, type ReactComp} from '../../js/renderer.js';

/** Like the engine's materials, whose class lists the parameters. */
class FakeMaterial {
    static Parameters = new Set(['color']);
    color = 'white';
    getColor = () => this.color;
    setColor = (color: string) => (this.color = color);
    clone = vi.fn(() => Object.assign(new FakeMaterial(), {color: this.color}));
}

async function createHost() {
    const owner = mock<ReactComp>();
    owner.engine = mock<WonderlandEngine>();
    owner.engine.scene = mock<Scene>();
    owner.engine.scene.addObject = vi.fn(() => mock<Object3D>({isDestroyed: false}));
    owner.object = mock<Object3D>();
    owner.scaling = [1, 1];
    const renderer = await initializeRenderer();
    return {
        render: (element: ReactElement | null) => renderer.render(element, owner),
        unmount: () => renderer.unmountRoot(),
    };
}

describe('useMaterialClone', () => {
    it('reuses the clones of unmounted components with their original parameters', async () => {
        const base = new FakeMaterial();
        const used: FakeMaterial[] = [];
        const User = ({color}: {color: string}) => {
            const clone = useMaterialClone(base as unknown as Material);
            const material = clone as unknown as FakeMaterial;
            used.push(material);
            expect(material.color).toBe('white');
            useMaterialClone(base as unknown as Material, false);
            return createElement('container', {onClick: () => material.setColor(color)});
        };
        const {render, unmount} = await createHost();
        try {
            render(createElement(User, {key: 1, color: 'red'}));
            used[0].setColor('red');
            render(null);
            render(createElement(User, {key: 2, color: 'blue'}));
            expect(used[1]).toBe(used[0]);
            expect(base.clone).toHaveBeenCalledOnce();
        } finally {
            unmount();
        }
    });

    it('gives mounted components different clones, also in strict mode', async () => {
        const base = new FakeMaterial();
        const materials = new Map<number, unknown>();
        const User = ({id}: {id: number}) => {
            materials.set(id, useMaterialClone(base as unknown as Material));
            return createElement('container');
        };
        const tree = (ids: number[]) =>
            createElement(
                StrictMode,
                null,
                createElement(
                    'container',
                    null,
                    ids.map((id) => createElement(User, {key: id, id}))
                )
            );
        const {render, unmount} = await createHost();
        try {
            render(tree([1, 2]));
            render(tree([1, 2, 3, 4]));
            expect(new Set(materials.values()).size).toBe(4);
        } finally {
            unmount();
        }
    });
});
