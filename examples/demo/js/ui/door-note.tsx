import React from 'react';
import {Justify} from '@wonderlandengine/react-ui';
import {Column, Panel, Text} from '@wonderlandengine/react-ui/components';

export interface DoorNoteProps {
    title: string;
    text: string;
    /** Locked notes get a red header. */
    locked?: boolean;
    paperColor?: string;
    width?: number;
}

/** A note pinned to a door: a title and a few lines of text. */
export function DoorNote(props: DoorNoteProps) {
    const {title, text, locked = false, paperColor = '#f3ead2', width = 360} = props;
    return (
        <Panel
            width={width}
            backgroundColor={paperColor}
            rounding={12}
            resolution={6}
            padding={24}
            borderSize={2}
            borderColor="#8a7a55"
        >
            <Column rowGap={14} justifyContent={Justify.FlexStart}>
                <Text fontSize={30} color={locked ? '#9b1c1c' : '#2b2b2b'}>
                    {title}
                </Text>
                <Text fontSize={20} color="#3b3b3b" textWrap="soft">
                    {text}
                </Text>
            </Column>
        </Panel>
    );
}
