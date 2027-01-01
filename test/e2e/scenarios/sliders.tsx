import {Column, Panel, Slider, Text} from '@wonderlandengine/react-ui/components';
import React, {useState} from 'react';
import {scenario} from './host';

export interface SliderProbe {
    renders: number;
    changes: number[];
    ends: number[];
}

const probe: SliderProbe = {renders: 0, changes: [], ends: []};
(window as unknown as {sliderProbe: SliderProbe}).sliderProbe = probe;

/** Keeps its own value, so dragging it involves no React at all. */
function Uncontrolled() {
    probe.renders++;
    return (
        <Slider
            defaultValue={0.25}
            thumbDepth={10}
            thumbBevel={3}
            onChange={(value) => probe.changes.push(value)}
            onChangeEnd={(value) => probe.ends.push(value)}
        />
    );
}

function Controlled() {
    const [speed, setSpeed] = useState(45);
    return (
        <>
            <Text fontSize={20}>{`Speed ${speed}`}</Text>
            <Slider
                min={0}
                max={180}
                step={15}
                value={speed}
                onChange={setSpeed}
                fillColor="#e84"
            />
        </>
    );
}

export const ReactUi = scenario(function Sliders() {
    return (
        <Panel
            width={500}
            height={400}
            padding={40}
            rounding={30}
            backgroundColor="#222a3a"
        >
            <Column rowGap={30} width="100%">
                <Text fontSize={28}>Settings</Text>
                <Uncontrolled />
                <Controlled />
                {/* Never accepts another value */}
                <Slider value={0.5} thumbRounding={4} trackHeight={16} />
            </Column>
        </Panel>
    );
});
