/**
 * Types for workbench story files (`*.ui.tsx`).
 *
 * A story file's default export describes the component; each named export is one
 * story: a set of mock data (`args`) and, optionally, how to render it.
 *
 * ```tsx
 * import type {Meta, Story} from '@wonderlandengine/react-ui-workbench';
 * import {DoorNote} from './door-note.js';
 *
 * export default {title: 'Door note', component: DoorNote} satisfies Meta<typeof DoorNote>;
 *
 * export const Locked: Story<typeof DoorNote> = {args: {text: 'Locked. Find the key.'}};
 * ```
 */
import type {ComponentProps, ComponentType, ReactNode} from 'react';
import type {DevtoolsRoot} from '@wonderlandengine/react-ui/devtools';

/** What a story's `render` and a decorator get besides the args. */
export interface StoryContext {
    /** The `ReactUiBase` component the story renders into, e.g. to read its properties. */
    root: DevtoolsRoot;
    /** Story id, `<file>:<export>`. */
    id: string;
}

/** Wraps a story, e.g. in providers that supply mock data. */
export type Decorator<Args = Record<string, unknown>> = (
    story: () => ReactNode,
    args: Args,
    context: StoryContext
) => ReactNode;

type ArgsOf<C> = C extends ComponentType<any> ? Partial<ComponentProps<C>> : C;

export interface Meta<C = Record<string, unknown>> {
    /** Name in the story list; defaults to the file name. */
    title?: string;
    /** Component rendered with the args when a story has no `render`. */
    component?: ComponentType<any>;
    /** Args shared by every story of the file. */
    args?: ArgsOf<C>;
    decorators?: Decorator<ArgsOf<C>>[];
    /**
     * `centered` (default) centers the story in the root; `fill` gives it the whole
     * root, e.g. for a screen-space HUD.
     */
    layout?: 'centered' | 'fill';
}

export interface StoryObject<C = Record<string, unknown>> {
    name?: string;
    args?: ArgsOf<C>;
    render?: (args: ArgsOf<C>, context: StoryContext) => ReactNode;
    decorators?: Decorator<ArgsOf<C>>[];
    layout?: 'centered' | 'fill';
}

/** A story: an object, or a function that renders the args. */
export type Story<C = Record<string, unknown>> =
    | StoryObject<C>
    | ((args: ArgsOf<C>, context: StoryContext) => ReactNode);
