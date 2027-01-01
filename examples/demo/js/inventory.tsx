import {Material, Object3D} from '@wonderlandengine/api';
import {property} from '@wonderlandengine/api/decorators.js';
import {Align, Justify, ReactUiBase, Wrap} from '@wonderlandengine/react-ui';
import {
    Column,
    MaterialContext,
    Model,
    Panel,
    Row,
    Slider,
    Text,
} from '@wonderlandengine/react-ui/components';
import React, {memo, useCallback, useEffect, useMemo, useState} from 'react';

const GRID_WIDTH = 660;
const GAP = 12;
/* Weapons point along -z in the scene; show them from the side. */
const SIDE_VIEW = [0, 90, 0] as const;

interface PhongMaterial {
    diffuseColor: number[];
    ambientColor: number[];
}

interface SlotProps {
    index: number;
    item: Object3D;
    size: number;
    material: Material;
    turning: boolean;
    onSelect: (index: number) => void;
}

/* Memoized, so that selecting an item only renders the two slots that change. */
const Slot = memo(({index, item, size, material, turning, onSelect}: SlotProps) => (
    <Panel
        width={size}
        height={size}
        rounding={14}
        material={material}
        sideMaterial={material}
        depth={10}
        pressDepth={7}
        bevel={4}
        alignItems={Align.Center}
        justifyContent={Justify.Center}
        onClick={() => onSelect(index)}
    >
        <Model
            model={item}
            width={0.8 * size}
            height={0.8 * size}
            rotation={SIDE_VIEW}
            spin={turning ? 60 : 0}
            hoverSpin={120}
            hoverScale={1.15}
            hoverDepth={15}
        />
    </Panel>
));

/** Frame times of the last second, measured by the component. */
const Stats = ({comp}: {comp: Inventory}) => {
    const [text, setText] = useState('');
    useEffect(() => {
        comp.onStats = ({fps, worst, ui}) =>
            setText(
                `${fps.toFixed()} fps, slowest ${worst.toFixed(1)} ms, UI ${ui.toFixed(2)} ms`
            );
        return () => {
            comp.onStats = null;
        };
    }, []);
    return <Text fontSize={18}>{text}</Text>;
};

const Grid = ({comp}: {comp: Inventory}) => {
    const items = useMemo(() => comp.items.children, []);
    const [slots, setSlots] = useState(24);
    const [selected, setSelected] = useState(0);
    const [turning, setTurning] = useState(false);
    const [slotMaterial, selectedMaterial] = useMemo(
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
    const select = useCallback((index: number) => setSelected(index), []);

    const columns = slots > 24 ? 8 : 6;
    const size = (GRID_WIDTH - (columns - 1) * GAP) / columns;
    const item = items[selected % items.length];
    return (
        <MaterialContext.Provider value={comp}>
            <Panel
                width={700}
                height={760}
                padding={20}
                rounding={30}
                resolution={8}
                backgroundColor="#141a2a"
            >
                <Column rowGap={GAP} width="100%" height="100%">
                    <Row width="100%" justifyContent={Justify.SpaceBetween}>
                        <Text fontSize={28}>Inventory</Text>
                        <Stats comp={comp} />
                    </Row>
                    <Row width="100%" gap={GAP} flexWrap={Wrap.Wrap}>
                        {Array.from({length: slots}, (_, i) => (
                            <Slot
                                key={i}
                                index={i}
                                item={items[i % items.length]}
                                size={size}
                                material={i === selected ? selectedMaterial : slotMaterial}
                                turning={turning}
                                onSelect={select}
                            />
                        ))}
                    </Row>
                    <Row width="100%" columnGap={30} flexGrow={1} alignItems={Align.Center}>
                        <Column width={180} alignItems={Align.Center} rowGap={6}>
                            <Model
                                model={item}
                                width={160}
                                height={110}
                                rotation={SIDE_VIEW}
                                spin={45}
                            />
                            <Text fontSize={24}>{item.name}</Text>
                        </Column>
                        <Column flexGrow={1} rowGap={10}>
                            <Text fontSize={20}>{`Slots: ${slots}`}</Text>
                            {/* Only adds or removes slots when released */}
                            <Slider
                                min={6}
                                max={48}
                                step={6}
                                defaultValue={slots}
                                thumbSize={32}
                                thumbDepth={10}
                                trackHeight={10}
                                onChangeEnd={setSlots}
                            />
                        </Column>
                        <Panel
                            width={130}
                            height={60}
                            rounding={16}
                            material={turning ? selectedMaterial : slotMaterial}
                            sideMaterial={turning ? selectedMaterial : slotMaterial}
                            depth={12}
                            pressDepth={8}
                            bevel={5}
                            justifyContent={Justify.Center}
                            onClick={() => setTurning(!turning)}
                        >
                            <Text fontSize={20} textAlign="center">
                                {turning ? 'Stop all' : 'Turn all'}
                            </Text>
                        </Panel>
                    </Row>
                </Column>
            </Panel>
        </MaterialContext.Provider>
    );
};

interface FrameStats {
    fps: number;
    /** Longest frame in milliseconds */
    worst: number;
    /** Average time per frame spent in this UI's update, in milliseconds */
    ui: number;
}

/**
 * Shows many objects from the scene as 3D models at once, and how long frames take.
 */
export class Inventory extends ReactUiBase {
    static TypeName = 'inventory';
    static InheritProperties = true;

    /** Phong material for the slots; its colors are replaced. */
    @property.material({required: true})
    litMaterial!: Material;

    /** Each child of this object is an item. */
    @property.object({required: true})
    items!: Object3D;

    /** Called about once per second. */
    onStats: ((stats: FrameStats) => void) | null = null;

    private _frames = 0;
    private _time = 0;
    private _worst = 0;
    private _uiTime = 0;

    override update(dt: number) {
        const start = performance.now();
        super.update(dt);
        this._uiTime += performance.now() - start;
        this._frames++;
        this._time += dt;
        this._worst = Math.max(this._worst, dt);
        if (this._time < 1) return;

        this.onStats?.({
            fps: this._frames / this._time,
            worst: 1000 * this._worst,
            ui: this._uiTime / this._frames,
        });
        this._frames = this._time = this._worst = this._uiTime = 0;
    }

    render() {
        return <Grid comp={this} />;
    }
}
