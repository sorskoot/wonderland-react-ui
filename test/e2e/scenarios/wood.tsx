import {
    LightComponent,
    LightType,
    type Material,
    type Texture,
} from '@wonderlandengine/api';
import {Align, Justify} from '@wonderlandengine/react-ui';
import {Column, MaterialContext, Panel, Text} from '@wonderlandengine/react-ui/components';
import React, {useContext, useEffect, useMemo} from 'react';
import type {ReactUi as WorldspaceUi} from '../../../examples/demo/js/react-ui';
import {scenario} from './host';

type Rgb = [number, number, number];

interface Wood {
    dark: Rgb;
    light: Rgb;
    seed: number;
}

interface Block {
    width: number;
    height: number;
    rounding: number;
    depth: number;
}

const PIXELS_PER_UNIT = 1.6;

const BACKGROUND: Block = {width: 600, height: 400, rounding: 24, depth: 24};
const PLATE: Block = {width: 340, height: 180, rounding: 28, depth: 18};
const BUTTON: Block = {width: 250, height: 90, rounding: 22, depth: 32};

const PINE: Wood = {dark: [150, 98, 52], light: [214, 164, 104], seed: 3};
const OAK: Wood = {dark: [128, 80, 42], light: [196, 142, 86], seed: 41};
const BLUE: Wood = {dark: [14, 52, 112], light: [52, 128, 214], seed: 77};

function hash(x: number, y: number, seed: number) {
    const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return s - Math.floor(s);
}

function noise(x: number, y: number, seed: number) {
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [x - ix, y - iy].map((f) => f * f * (3 - 2 * f));
    const top = hash(ix, iy, seed) * (1 - fx) + hash(ix + 1, iy, seed) * fx;
    const bottom = hash(ix, iy + 1, seed) * (1 - fx) + hash(ix + 1, iy + 1, seed) * fx;
    return top * (1 - fy) + bottom * fy;
}

/** Brightness of the grain at a point in layout units; it runs along x. */
function grain(x: number, y: number, seed: number) {
    const bend = noise(x / 170, y / 45, seed) * 5 + noise(x / 60, y / 20, seed) * 0.6;
    const rings = 0.5 + 0.5 * Math.sin((y / 17 + bend) * Math.PI);
    const fibers = noise(x / 28, y / 1.1, seed + 9);
    const pores = noise(x / 14, y / 0.8, seed + 5) > 0.86 ? 0.22 : 0;
    return 0.6 * rings + 0.4 * fibers - pores;
}

function paint(
    width: number,
    height: number,
    wood: Wood,
    shade: (x: number, y: number) => number
) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * PIXELS_PER_UNIT);
    canvas.height = Math.round(height * PIXELS_PER_UNIT);
    const context = canvas.getContext('2d')!;
    const image = context.createImageData(canvas.width, canvas.height);
    for (let py = 0, o = 0; py < canvas.height; ++py) {
        for (let px = 0; px < canvas.width; ++px, o += 4) {
            const x = (px + 0.5) / PIXELS_PER_UNIT;
            const y = (py + 0.5) / PIXELS_PER_UNIT;
            const g = grain(x, y, wood.seed);
            const s = shade(x, y);
            for (let c = 0; c < 3; ++c) {
                image.data[o + c] = (wood.dark[c] + (wood.light[c] - wood.dark[c]) * g) * s;
            }
            image.data[o + 3] = 255;
        }
    }
    context.putImageData(image, 0, 0);
    return canvas;
}

/** Signed distance to a centered rounded rectangle; negative inside. */
function distance(x: number, y: number, {width, height, rounding}: Block) {
    const dx = Math.abs(x) - width / 2 + rounding;
    const dy = Math.abs(y) - height / 2 + rounding;
    return (
        Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) +
        Math.min(Math.max(dx, dy), 0) -
        rounding
    );
}

/** Front face with slightly worn edges. The light and shadows come from the scene. */
function paintFace(block: Block, wood: Wood) {
    const edge = 3;
    return paint(block.width, block.height, wood, (x, y) => {
        const d = distance(x - block.width / 2, y - block.height / 2, block);
        return 1 + 0.15 * Math.min(Math.max(1 + d / edge, 0), 1);
    });
}

/** Walls: x runs clockwise around the outline, y from the front face to the base. */
function paintSides({width, height, rounding, depth}: Block, wood: Wood) {
    const perimeter = 2 * (width + height - 4 * rounding) + 2 * Math.PI * rounding;
    return paint(perimeter, depth, wood, () => 1);
}

function useWood(comp: WorldspaceUi, block: Block, wood: Wood) {
    return useMemo(() => {
        const make = (canvas: HTMLCanvasElement) => {
            const material = comp.litMaterialTextured!.clone() as unknown as Material & {
                diffuseTexture: Texture;
            };
            material.diffuseTexture = comp.engine.textures.create(canvas, {border: true});
            return material;
        };
        return {
            material: make(paintFace(block, wood)),
            sideMaterial: make(paintSides(block, wood)),
        };
    }, []);
}

/** A blue wooden button on a small plain wooden panel, on a plain wooden background. */
export const ReactUi = scenario(function WoodenButton() {
    const comp = useContext(MaterialContext) as unknown as WorldspaceUi;
    const background = useWood(comp, BACKGROUND, PINE);
    const plate = useWood(comp, PLATE, OAK);
    const button = useWood(comp, BUTTON, BLUE);
    const centered = {
        resolution: 10,
        justifyContent: Justify.Center,
        alignItems: Align.Center,
    };

    /* Start in front of the button, a little to the side so that its walls are visible. */
    useEffect(() => {
        const player = comp.engine.scene.findByName('Player')[0];
        if (!player) return;
        /* The middle of the background, in the space of the component's object. */
        const [x, y] = [0.44, -1.01];
        const toWorld = (p: number[]) =>
            comp.object.transformPointWorld(new Float32Array(3), p);
        const target = toWorld([x, y, 0]);
        const position = toWorld([x - 0.5, y, 0.95]);
        player.setPositionWorld(position);
        player.lookAt(target, [0, 1, 0]);

        /* One lamp above and to the left, so that the raised blocks cast shadows. */
        for (const name of ['Light', 'Light.000']) {
            for (const object of comp.engine.scene.findByName(name)) {
                object.getComponents(LightComponent).forEach((l) => (l.active = false));
            }
        }
        const lamp = comp.engine.scene.addObject();
        lamp.setPositionWorld(toWorld([x - 0.45, y + 0.6, 1.3]));
        /* A light added at runtime starts black and without any shadow bias. */
        lamp.addComponent(LightComponent, {
            lightType: LightType.Point,
            color: [0.85, 0.82, 0.76],
            intensity: 8,
            shadows: true,
            shadowRange: 10,
            shadowBias: 0.0012,
            shadowNormalBias: 0.001,
            shadowTexelSize: 1,
        });
    }, []);

    return (
        <Column width="100%" height="100%" justifyContent={Justify.Center}>
            <Panel {...BACKGROUND} {...background} {...centered}>
                <Panel {...PLATE} {...plate} {...centered}>
                    <Panel {...BUTTON} {...button} {...centered} pressDepth={24}>
                        <Text textAlign="center" fontSize={32} color="#fff">
                            Press me
                        </Text>
                    </Panel>
                </Panel>
            </Panel>
        </Column>
    );
});
