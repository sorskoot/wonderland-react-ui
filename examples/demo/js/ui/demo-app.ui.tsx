/* The demo's own panel, rendered with the scene's react-ui component as `comp`. */
import React from 'react';
import {App} from '../react-ui.js';

export default {title: 'Demo app', layout: 'fill'};

export const Default = {
    render: (_args: unknown, {root}: {root: any}) => <App comp={root} />,
};
