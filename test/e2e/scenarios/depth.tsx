import {MeshComponent} from '@wonderlandengine/api';
import {Justify} from '@wonderlandengine/react-ui';
import {
    Button,
    Column,
    MaterialContext,
    Panel,
    Panel9Slice,
    Row,
    Text,
} from '@wonderlandengine/react-ui/components';
import React, {useContext, useMemo, useState} from 'react';
import type {ReactUi as WorldspaceUi} from '../../../examples/demo/js/react-ui';
import {scenario} from './host';

/** Lets the tests drive the per-frame alternatives to `pressDepth`. */
export interface DepthProbe {
    renders: number;
    setZ(value: number): void;
    setTop(value: number): void;
    setRows(value: number): void;
}

const probe = {renders: 0} as DepthProbe;
(window as unknown as {depthProbe: DepthProbe}).depthProbe = probe;

/** Animated the way it has to be done without `pressDepth`: one React update per frame. */
function ReactDriven() {
    const [z, setZ] = useState(0);
    const [top, setTop] = useState(0);
    probe.setZ = setZ;
    probe.setTop = setTop;
    return (
        <Panel height={40} width={160} z={z} top={top} padding={8} backgroundColor="#235">
            <Text fontSize={16}>React</Text>
        </Panel>
    );
}

function PressButton(props: {label: string} & Partial<React.ComponentProps<typeof Panel>>) {
    probe.renders++;
    const {label, ...rest} = props;
    return (
        <Panel
            width={200}
            height={80}
            rounding={20}
            resolution={8}
            depth={30}
            pressDepth={22}
            justifyContent={Justify.Center}
            {...rest}
        >
            <Text textAlign="center" fontSize={24}>
                {label}
            </Text>
        </Panel>
    );
}

export const ReactUi = scenario(function Depth() {
    const comp = useContext(MaterialContext) as unknown as WorldspaceUi;
    const [rows, setRows] = useState(0);
    probe.setRows = setRows;

    /* The floor is the demo's only lit object; reuse its Phong pipeline. */
    const lit = useMemo(() => {
        const floor = comp.engine.scene.findByName('FloorPlane')[0];
        const material = floor?.getComponent(MeshComponent)?.material;
        if (!material) return undefined;
        const make = (color: number[]) => {
            const clone = material.clone() as unknown as {
                diffuseColor: number[];
                ambientColor: number[];
            };
            clone.diffuseColor = color;
            clone.ambientColor = color.map((c, i) => (i < 3 ? c * 0.7 : 1));
            return clone as unknown as typeof material;
        };
        return {plate: make([0.12, 0.14, 0.2, 1]), button: make([0.8, 0.2, 0.25, 1])};
    }, []);
    const dark = useMemo(() => {
        const material = comp.panelMaterial.clone() as any;
        material.setColor([0.05, 0.2, 0.15, 1]);
        return material;
    }, []);

    const light = useMemo(() => {
        const material = comp.panelMaterial.clone() as any;
        material.setColor([0.4, 0.85, 0.7, 1]);
        return material;
    }, []);

    return (
        <Panel
            width={600}
            padding={40}
            rounding={40}
            resolution={8}
            depth={20}
            material={lit?.plate}
            sideMaterial={lit?.plate}
        >
            <Column rowGap={30} width="100%">
                <Row columnGap={40}>
                    <PressButton
                        label="Lit"
                        material={lit?.button}
                        sideMaterial={lit?.button}
                        bevel={10}
                    />
                    <PressButton
                        label="Flat"
                        backgroundColor="#2a8"
                        sideMaterial={dark}
                        bevel={8}
                        bevelSegments={1}
                        bevelMaterial={light}
                    />
                </Row>
                <Row columnGap={40}>
                    <Button
                        width={200}
                        height={80}
                        rounding={20}
                        backgroundColor="#46c"
                        borderSize={3}
                        borderColor="#024"
                        hovered={{backgroundColor: '#68e'}}
                        active={{backgroundColor: '#24a'}}
                        depth={30}
                        pressDepth={22}
                        justifyContent={Justify.Center}
                    >
                        <Text textAlign="center" fontSize={24}>
                            Button
                        </Text>
                    </Button>
                    <Panel9Slice
                        width={200}
                        height={80}
                        texture={comp.nineSliceTexture}
                        borderSize={20}
                        borderTextureSize={0.4}
                        depth={30}
                        pressDepth={22}
                        sideMaterial={dark}
                        bevel={6}
                        justifyContent={Justify.Center}
                    >
                        <Text textAlign="center" fontSize={24} color="#000">
                            Textured
                        </Text>
                    </Panel9Slice>
                </Row>
                <ReactDriven />
                {Array.from({length: rows}, (_, i) => (
                    <Panel key={i} height={4} width="100%" backgroundColor="#444">
                        <Text fontSize={3}>{`Row ${i}`}</Text>
                    </Panel>
                ))}
            </Column>
        </Panel>
    );
});
