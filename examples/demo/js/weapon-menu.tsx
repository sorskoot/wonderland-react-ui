import {Material, Object3D} from '@wonderlandengine/api';
import {property} from '@wonderlandengine/api/decorators.js';
import {Align, Justify, ReactUiBase} from '@wonderlandengine/react-ui';
import {
    Column,
    MaterialContext,
    Model,
    Panel,
    Row,
    Text,
} from '@wonderlandengine/react-ui/components';
import React, {useMemo, useState} from 'react';

const Menu = ({comp}: {comp: WeaponMenu}) => {
    const [equipped, setEquipped] = useState<string | null>(null);
    const sideMaterial = useMemo(() => {
        const material = comp.panelMaterial.clone()!;
        (material as unknown as {setColor(c: number[]): void}).setColor([
            0.08, 0.1, 0.17, 1,
        ]);
        return material as Material;
    }, []);

    const weapons: [string, Object3D][] = [
        ['Pistol', comp.pistol],
        ['Rifle', comp.rifle],
        ['Blaster', comp.blaster],
    ];
    return (
        <MaterialContext.Provider value={comp}>
            <Panel
                width={640}
                height={300}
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
                                backgroundColor={name === equipped ? '#4a5f9c' : '#2b3550'}
                                depth={12}
                                pressDepth={8}
                                sideMaterial={sideMaterial}
                                alignItems={Align.Center}
                                justifyContent={Justify.SpaceBetween}
                                onClick={() => setEquipped(name)}
                            >
                                <Model
                                    model={model}
                                    width={150}
                                    height={130}
                                    rotation={[0, 90, 0]}
                                    hoverSpin={120}
                                    hoverScale={1.15}
                                    hoverDepth={20}
                                />
                                <Text fontSize={24}>{name}</Text>
                            </Panel>
                        ))}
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
