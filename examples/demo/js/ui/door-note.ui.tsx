/* Workbench stories: each export renders DoorNote with mock data. */
import {DoorNote} from './door-note.js';

export default {title: 'Door note', component: DoorNote};

export const Locked = {
    args: {
        title: 'Locked',
        text: 'The key is somewhere in the library. Look behind the books.',
        locked: true,
    },
};

export const Open = {
    args: {title: 'Storage', text: 'Spare batteries and rope.', locked: false},
};

export const LongText = {
    args: {
        title: 'Warning',
        text: 'Do not open this door after dark. The lights in the hallway stop working at night and the floor is slippery.',
        locked: true,
        width: 300,
    },
};
