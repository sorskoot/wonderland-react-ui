import {
    CollisionComponent,
    Material,
    MeshAttribute,
    MeshComponent,
    MeshIndexType,
    Object3D,
    WonderlandEngine,
} from '@wonderlandengine/api';
import {Align, Justify} from '@wonderlandengine/react-ui';
import {
    Column,
    MaterialContext,
    Model,
    Panel,
    Row,
    Text,
} from '@wonderlandengine/react-ui/components';
import React, {useContext, useMemo, useState} from 'react';
import type {ReactUi as WorldspaceUi} from '../../../examples/demo/js/react-ui';
import {scenario} from './host';

export interface WeaponProbe {
    renders: number;
    clicked: string[];
}

const probe: WeaponProbe = {renders: 0, clicked: []};
(window as unknown as {weaponProbe: WeaponProbe}).weaponProbe = probe;

type Vec3 = [number, number, number];
/** Center, size and color of one part; weapons point along -z, like in the Editor. */
type Part = [Vec3, Vec3, Vec3];

const STEEL: Vec3 = [0.35, 0.38, 0.42];
const DARK: Vec3 = [0.1, 0.11, 0.13];
const WOOD: Vec3 = [0.45, 0.24, 0.1];
const GLOW: Vec3 = [0.1, 0.8, 0.9];

const WEAPONS: Record<string, Part[]> = {
    Pistol: [
        [[0, 0.02, -0.06], [0.03, 0.04, 0.22], STEEL],
        [[0, -0.05, 0.03], [0.028, 0.11, 0.05], WOOD],
        [[0, -0.015, -0.025], [0.01, 0.03, 0.05], DARK],
        [[0, 0.045, -0.155], [0.006, 0.01, 0.01], DARK],
    ],
    Rifle: [
        [[0, 0, 0], [0.05, 0.08, 0.3], DARK],
        [[0, 0.01, -0.3], [0.025, 0.025, 0.34], STEEL],
        [[0, -0.02, -0.22], [0.045, 0.045, 0.18], WOOD],
        [[0, -0.03, 0.26], [0.04, 0.1, 0.24], WOOD],
        [[0, -0.1, -0.03], [0.03, 0.14, 0.06], STEEL],
        [[0, 0.07, -0.02], [0.03, 0.035, 0.16], STEEL],
    ],
    Blaster: [
        [[0, 0.02, -0.04], [0.08, 0.08, 0.2], STEEL],
        [[0, 0.02, -0.18], [0.05, 0.05, 0.1], GLOW],
        [[0, 0.02, -0.25], [0.07, 0.07, 0.04], DARK],
        [[0, 0.075, -0.03], [0.02, 0.03, 0.14], GLOW],
        [[0, -0.07, 0.03], [0.035, 0.12, 0.05], DARK],
    ],
};

function createBox(engine: WonderlandEngine, size: Vec3) {
    const mesh = engine.meshes.create({
        vertexCount: 24,
        indexType: MeshIndexType.UnsignedShort,
        indexData: Uint16Array.from({length: 36}, (_, i) => {
            return 4 * Math.floor(i / 6) + [0, 1, 2, 0, 2, 3][i % 6];
        }),
    });
    const positions = mesh.attribute(MeshAttribute.Position)!;
    const normals = mesh.attribute(MeshAttribute.Normal);
    const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
    ];
    for (let face = 0; face < 6; ++face) {
        const axis = face % 3;
        const sign = face < 3 ? 1 : -1;
        corners.forEach(([u, v], i) => {
            const p = [0, 0, 0];
            const n = [0, 0, 0];
            n[axis] = p[axis] = sign;
            p[(axis + 1) % 3] = u * sign;
            p[(axis + 2) % 3] = v;
            positions.set(
                4 * face + i,
                p.map((c, k) => (c * size[k]) / 2)
            );
            normals?.set(4 * face + i, n);
        });
    }
    mesh.update();
    return mesh;
}

/** Stands in for a weapon placed in the Editor, hidden by deactivating its meshes. */
function createTemplate(engine: WonderlandEngine, name: string, lit: Material) {
    const root = engine.scene.addObject() as Object3D;
    root.name = name;
    /* Somewhere in the scene, at a game's own scale */
    root.setPositionWorld([3, 1, -5]);
    root.addComponent(CollisionComponent, {group: 0xff});
    for (const [center, size, color] of WEAPONS[name]) {
        const part = engine.scene.addObject(root) as Object3D;
        part.setPositionLocal(center);
        const material = lit.clone() as unknown as Record<string, number[]>;
        material.diffuseColor = [...color, 1];
        material.ambientColor = [...color.map((c) => c * 0.8), 1];
        part.addComponent(MeshComponent, {
            mesh: createBox(engine, size),
            material: material as unknown as Material,
        }).active = false;
    }
    return root;
}

interface CardProps {
    name: string;
    model: Object3D;
    sideMaterial: Material;
    spin?: number;
}

function Card({name, model, sideMaterial, spin}: CardProps) {
    probe.renders++;
    return (
        <Panel
            width={180}
            height={200}
            rounding={20}
            resolution={8}
            backgroundColor="#2b3550"
            depth={12}
            sideMaterial={sideMaterial}
            pressDepth={8}
            padding={10}
            alignItems={Align.Center}
            justifyContent={Justify.SpaceBetween}
            onClick={() => probe.clicked.push(name)}
        >
            <Model
                model={model}
                width={160}
                height={130}
                rotation={[0, 90, 0]}
                spin={spin}
                hoverSpin={120}
                hoverScale={1.2}
                hoverDepth={20}
            />
            <Text fontSize={24}>{name}</Text>
        </Panel>
    );
}

export const ReactUi = scenario(function Weapons() {
    const comp = useContext(MaterialContext) as unknown as WorldspaceUi;
    const [templates] = useState(() => {
        /* The floor is the demo's only lit object; reuse its Phong pipeline. */
        const floor = comp.engine.scene.findByName('FloorPlane')[0];
        const lit = floor?.getComponent(MeshComponent)?.material ?? comp.panelMaterial;
        return Object.keys(WEAPONS).map((name) => createTemplate(comp.engine, name, lit));
    });
    const sideMaterial = useMemo(() => {
        const material = comp.panelMaterial.clone() as any;
        material.setColor([0.08, 0.1, 0.17, 1]);
        return material as Material;
    }, []);

    return (
        <Panel padding={20} rounding={30} resolution={8} backgroundColor="#141a2a">
            <Column rowGap={16}>
                <Text fontSize={28}>Choose a weapon</Text>
                <Row columnGap={20}>
                    {templates.map((model) => (
                        <Card
                            key={model.name}
                            name={model.name}
                            model={model}
                            sideMaterial={sideMaterial}
                            /* One that always turns */
                            spin={model.name === 'Blaster' ? 45 : undefined}
                        />
                    ))}
                </Row>
            </Column>
        </Panel>
    );
});
