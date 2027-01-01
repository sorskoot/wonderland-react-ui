import {LightComponent, Material, Object3D} from '@wonderlandengine/api';
import {property} from '@wonderlandengine/api/decorators.js';
import {Align, Justify, ReactUiBase} from '@wonderlandengine/react-ui';
import {
    Column,
    MaterialContext,
    Model,
    Panel,
    Row,
    Slider,
    Text,
} from '@wonderlandengine/react-ui/components';
import React, {useMemo, useState} from 'react';

const thumb = {thumbSize: 32, thumbDepth: 10, trackHeight: 10};

interface PhongMaterial {
    diffuseColor: number[];
    ambientColor: number[];
}

const Menu = ({comp}: {comp: WeaponMenu}) => {
    const [equipped, setEquipped] = useState<string | null>(null);
    const [turnSpeed, setTurnSpeed] = useState(120);
    /* The lights and their intensities in the project */
    const lights = useMemo(
        () =>
            comp.scene
                .getComponents(LightComponent)
                .map((light) => ({light, intensity: light.intensity})),
        []
    );
    /* Light shades the walls and bevels, so they need no colors of their own. */
    const [card, selectedCard] = useMemo(
        () =>
            [
                [0.32, 0.4, 0.66],
                [0.45, 0.68, 1],
            ].map((color) => {
                const material = comp.litMaterial.clone() as unknown as PhongMaterial;
                material.diffuseColor = [...color, 1];
                material.ambientColor = [...color.map((c) => 0.7 * c), 1];
                return material as unknown as Material;
            }),
        []
    );

    const weapons: [string, Object3D][] = [
        ['Pistol', comp.pistol],
        ['Rifle', comp.rifle],
        ['Blaster', comp.blaster],
    ];
    return (
        <MaterialContext.Provider value={comp}>
            <Panel
                width={640}
                height={390}
                padding={20}
                rounding={30}
                resolution={8}
                backgroundColor="#141a2a"
            >
                <Column rowGap={16} width="100%">
                    <Text fontSize={28}>
                        {equipped ? `Equipped: ${equipped}` : 'Choose a weapon'}
                    </Text>
                    <Row width="100%" justifyContent={Justify.SpaceBetween}>
                        {weapons.map(([name, model]) => (
                            <Panel
                                key={name}
                                width={185}
                                height={200}
                                padding={10}
                                rounding={20}
                                resolution={8}
                                material={name === equipped ? selectedCard : card}
                                sideMaterial={name === equipped ? selectedCard : card}
                                depth={16}
                                pressDepth={10}
                                bevel={6}
                                alignItems={Align.Center}
                                justifyContent={Justify.SpaceBetween}
                                onClick={() => setEquipped(name)}
                            >
                                <Model
                                    model={model}
                                    width={150}
                                    height={130}
                                    rotation={[0, 90, 0]}
                                    hoverSpin={turnSpeed}
                                    hoverScale={1.15}
                                    hoverDepth={20}
                                />
                                <Text fontSize={24}>{name}</Text>
                            </Panel>
                        ))}
                    </Row>
                    <Row width="100%" justifyContent={Justify.SpaceBetween}>
                        {/* Updates React for each new value, to show it */}
                        <Column width={285} rowGap={6}>
                            <Text fontSize={20}>{`Turn speed: ${turnSpeed}°/s`}</Text>
                            <Slider
                                min={0}
                                max={360}
                                step={15}
                                value={turnSpeed}
                                onChange={setTurnSpeed}
                                {...thumb}
                            />
                        </Column>
                        {/* Keeps its own value and changes the lights without React */}
                        <Column width={285} rowGap={6}>
                            <Text fontSize={20}>Light</Text>
                            <Slider
                                max={2}
                                defaultValue={1}
                                onChange={(brightness) => {
                                    for (const {light, intensity} of lights) {
                                        light.intensity = brightness * intensity;
                                    }
                                }}
                                {...thumb}
                            />
                        </Column>
                    </Row>
                </Column>
            </Panel>
        </MaterialContext.Provider>
    );
};

/**
 * Shows objects from the scene as 3D models in the UI.
 */
export class WeaponMenu extends ReactUiBase {
    static TypeName = 'weapon-menu';
    static InheritProperties = true;

    /** Phong material for the cards; its colors are replaced. */
    @property.material({required: true})
    litMaterial!: Material;

    /* The weapons' meshes are deactivated, so that they only show up in the menu. */
    @property.object({required: true})
    pistol!: Object3D;

    @property.object({required: true})
    rifle!: Object3D;

    @property.object({required: true})
    blaster!: Object3D;

    render() {
        return <Menu comp={this} />;
    }
}
