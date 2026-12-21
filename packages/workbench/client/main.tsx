/**
 * Workbench client: renders the selected story into every `ReactUiBase` root of the
 * loaded scene and draws the story list, the args, the component tree and the
 * selected component's props and state.
 */
import React, {Component, createElement, type ReactNode} from 'react';
import type {ViewComponent} from '@wonderlandengine/api';
import {Align, Justify} from '@wonderlandengine/react-ui';
import {Container, MaterialContext} from '@wonderlandengine/react-ui/components';
import {
    getLayoutRect,
    getRoots,
    getWorldCorners,
    setRenderOverride,
    subscribeRoots,
    type DevtoolsNode,
    type DevtoolsRoot,
} from '@wonderlandengine/react-ui/devtools';
import {workbenchHook, type Fiber} from './hook.ts';
import {el, valueEditor, isEditable, clear, isFocusedIn} from './dom.ts';

interface StoryModule {
    file: string;
    module: Record<string, any>;
}

interface StoryEntry {
    id: string;
    file: string;
    title: string;
    name: string;
    meta: any;
    story: any;
}

interface Config {
    root: string;
    editorScheme: string;
    embedded: boolean;
}

/* ------------------------------------------------------------------ stories */

function startCase(s: string) {
    return s
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/[_-]+/g, ' ')
        .replace(/^./, (c) => c.toUpperCase());
}

function collectStories(modules: StoryModule[]): StoryEntry[] {
    const out: StoryEntry[] = [];
    for (const {file, module} of modules) {
        const meta = module.default ?? {};
        const title =
            meta.title ??
            startCase(
                file
                    .split('/')
                    .pop()!
                    .replace(/\.ui\.[jt]sx?$/, '')
            );
        for (const [key, story] of Object.entries(module)) {
            if (key === 'default' || key.startsWith('_')) continue;
            if (typeof story !== 'function' && (typeof story !== 'object' || !story))
                continue;
            out.push({
                id: `${file}:${key}`,
                file,
                title,
                name: (typeof story === 'object' && story.name) || startCase(key),
                meta,
                story,
            });
        }
    }
    return out;
}

function storyArgs(entry: StoryEntry): Record<string, unknown> {
    const story = typeof entry.story === 'object' ? entry.story : {};
    return {...(entry.meta.args ?? {}), ...(story.args ?? {})};
}

/* ------------------------------------------------------------ story render */

class StoryErrorBoundary extends Component<
    {children: ReactNode; onError: (e: Error) => void},
    {error: Error | null}
> {
    static __wbInternal = true;
    state = {error: null as Error | null};
    static getDerivedStateFromError(error: Error) {
        return {error};
    }
    componentDidCatch(error: Error) {
        this.props.onError(error);
    }
    render() {
        return this.state.error ? null : this.props.children;
    }
}

function StoryHost(props: {entry: StoryEntry; args: any; root: DevtoolsRoot}): ReactNode {
    const {entry, args, root} = props;
    const context = {root, id: entry.id};
    const story = typeof entry.story === 'object' ? entry.story : {};
    const render: (a: any, c: any) => ReactNode =
        typeof entry.story === 'function'
            ? entry.story
            : (story.render ??
              entry.meta.render ??
              ((a: any) =>
                  entry.meta.component ? createElement(entry.meta.component, a) : null));

    let node = () => render(args, context);
    for (const d of [...(story.decorators ?? []), ...(entry.meta.decorators ?? [])]) {
        const inner = node;
        node = () => d(inner, args, context);
    }
    return node();
}
(StoryHost as any).__wbInternal = true;

function Layout(props: {layout: string; children: ReactNode}) {
    if (props.layout === 'fill') return <>{props.children}</>;
    return (
        <Container
            width="100%"
            height="100%"
            justifyContent={Justify.Center}
            alignItems={Align.Center}
        >
            {props.children}
        </Container>
    );
}
(Layout as any).__wbInternal = true;
/* The Container that Layout renders is the workbench's, not the story's. */
(Layout as any).__wbHideRendered = true;

/* -------------------------------------------------------------- fiber tree */

const FUNCTION = 0;
const CLASS = 1;
const HOST = 5;
const FORWARD_REF = 11;
const SIMPLE_MEMO = 15;
const COMPOSITE = new Set([FUNCTION, CLASS, FORWARD_REF, SIMPLE_MEMO]);

interface TreeItem {
    fiber: Fiber;
    name: string;
    depth: number;
    host: boolean;
}

function fiberName(f: Fiber): string {
    if (f.tag === HOST) return String(f.type);
    const t = f.type;
    if (!t) return '?';
    if (f.tag === FORWARD_REF)
        return t.displayName ?? t.render?.displayName ?? t.render?.name ?? 'ForwardRef';
    return t.displayName ?? t.name ?? 'Anonymous';
}

function isInternal(f: Fiber) {
    return !!(f.type && f.type.__wbInternal) || !!f._debugOwner?.type?.__wbHideRendered;
}

function isShown(f: Fiber) {
    return (COMPOSITE.has(f.tag) && !isInternal(f)) || f.tag === HOST;
}

/** First host fibers below (or at) a fiber. */
function hostFibers(f: Fiber): Fiber[] {
    if (f.tag === HOST) return [f];
    const out: Fiber[] = [];
    for (let c = f.child; c; c = c.sibling) out.push(...hostFibers(c));
    return out;
}

function sameFiber(a: Fiber | null, b: Fiber | null) {
    return !!a && !!b && (a === b || a.alternate === b);
}

/* ---------------------------------------------------------------- geometry */

function project(view: ViewComponent, p: Float32Array, cw: number, ch: number) {
    const v = new Float32Array(3);
    /* Applies the inverse rotation and translation only; views are rarely scaled. */
    view.object.transformPointInverseWorld(v, p);
    const s = view.object.getScalingWorld(new Float32Array(3));
    v[0] /= s[0];
    v[1] /= s[1];
    v[2] /= s[2];
    const m = view.projectionMatrix;
    const x = m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12];
    const y = m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13];
    const w = m[3] * v[0] + m[7] * v[1] + m[11] * v[2] + m[15];
    if (w <= 1e-6) return null;
    return [((x / w + 1) / 2) * cw, ((1 - y / w) / 2) * ch] as [number, number];
}

function inQuad(q: [number, number][], x: number, y: number) {
    let sign = 0;
    for (let i = 0; i < 4; ++i) {
        const [ax, ay] = q[i];
        const [bx, by] = q[(i + 1) % 4];
        const c = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
        if (c === 0) continue;
        const s = Math.sign(c);
        if (sign === 0) sign = s;
        else if (s !== sign) return false;
    }
    return true;
}

/* ------------------------------------------------------------------- state */

const VIEWPORTS: Record<string, [number, number] | null> = {
    Fill: null,
    '1920 × 1080': [1920, 1080],
    '1280 × 720': [1280, 720],
    '1024 × 768': [1024, 768],
    '800 × 600': [800, 600],
    '390 × 844': [390, 844],
};

const store = {
    get<T>(key: string, fallback: T): T {
        try {
            const v = sessionStorage.getItem(`wb:${key}`);
            return v === null ? fallback : JSON.parse(v);
        } catch {
            return fallback;
        }
    },
    set(key: string, value: unknown) {
        try {
            sessionStorage.setItem(`wb:${key}`, JSON.stringify(value));
        } catch {
            /* Not JSON-able: kept for this page only. */
        }
    },
};

export function start(modules: StoryModule[], config: Config) {
    const stories = collectStories(modules);
    const $ = (id: string) => document.getElementById(id)!;
    const canvas = $('canvas') as HTMLCanvasElement;
    const overlay = $('wb-overlay') as HTMLCanvasElement;
    const stage = $('wb-stage');
    const status = $('wb-status');
    const inspector = $('wb-inspector');

    let current: StoryEntry | null =
        stories.find((s) => s.id === decodeURIComponent(location.hash.slice(1))) ??
        stories[0] ??
        null;
    let argOverrides: Record<string, unknown> = {};
    let args: Record<string, unknown> = {};
    let selected: Fiber | null = null;
    let hovered: Fiber | null = null;
    let picking = false;
    let showBounds = store.get('bounds', false);
    let showHost = store.get('host', false);
    let tree: TreeItem[] = [];
    const hostToFiber = new Map<DevtoolsNode, Fiber>();
    let storyError: string | null = null;
    let buildError: string | null = null;
    let restoreSelection: string | null = store.get('selection', null);

    /* --------------------------------------------------------- rendering */

    const loadArgs = () => {
        argOverrides = current ? store.get(`args:${current.id}`, {}) : {};
        args = current ? {...storyArgs(current), ...argOverrides} : {};
    };

    const renderStory = () => {
        storyError = null;
        updateStatus();
        if (!current) {
            setRenderOverride(null);
            return;
        }
        const entry = current;
        const layout = entry.story.layout ?? entry.meta.layout ?? 'centered';
        setRenderOverride((root) => (
            <MaterialContext.Provider value={root as any}>
                <StoryErrorBoundary
                    key={entry.id}
                    onError={(e) => {
                        storyError = `${e.name}: ${e.message}`;
                        updateStatus();
                    }}
                >
                    <Layout layout={layout}>
                        <StoryHost entry={entry} args={args} root={root} />
                    </Layout>
                </StoryErrorBoundary>
            </MaterialContext.Provider>
        ));
    };

    const selectStory = (entry: StoryEntry) => {
        if (entry !== current) restoreSelection = null;
        current = entry;
        history.replaceState(null, '', `#${encodeURIComponent(entry.id)}`);
        selected = null;
        loadArgs();
        renderStory();
        drawStoryList();
        drawInspector();
    };

    const setArg = (key: string, value: unknown) => {
        if (!current) return;
        args = {...args, [key]: value};
        argOverrides = {...argOverrides, [key]: value};
        store.set(`args:${current.id}`, argOverrides);
        renderStory();
    };

    /* ------------------------------------------------------- story list */

    const drawStoryList = () => {
        const list = $('wb-story-list');
        clear(list);
        if (stories.length === 0) {
            list.append(
                el(
                    'p',
                    {class: 'wb-empty'},
                    'No stories. Add a ',
                    el('code', {}, '*.ui.tsx'),
                    ' file.'
                )
            );
        }
        let lastTitle = '';
        for (const s of stories) {
            if (s.title !== lastTitle) {
                list.append(el('div', {class: 'wb-group'}, s.title));
                lastTitle = s.title;
            }
            list.append(
                el(
                    'button',
                    {
                        class: 'wb-story' + (s === current ? ' active' : ''),
                        title: s.file,
                        onclick: () => selectStory(s),
                    },
                    s.name
                )
            );
        }
    };

    /* ----------------------------------------------------------- toolbar */

    const drawToolbar = () => {
        const bar = $('wb-toolbar');
        clear(bar);
        const viewport = store.get('viewport', 'Fill');
        applyViewport(viewport);
        const select = el(
            'select',
            {
                title: 'Canvas size',
                onchange: (e: Event) => {
                    const v = (e.target as HTMLSelectElement).value;
                    store.set('viewport', v);
                    applyViewport(v);
                },
            },
            ...Object.keys(VIEWPORTS).map((k) =>
                el('option', {value: k, selected: k === viewport}, k)
            )
        );
        const toggle = (
            label: string,
            on: boolean,
            title: string,
            set: (v: boolean) => void
        ) =>
            el(
                'button',
                {
                    class: 'wb-toggle' + (on ? ' on' : ''),
                    title,
                    onclick: () => {
                        set(!on);
                        drawToolbar();
                    },
                },
                label
            );
        bar.append(
            select,
            toggle('Pick', picking, 'Pick a component on the canvas (I)', (v) =>
                setPicking(v)
            ),
            toggle('Bounds', showBounds, 'Outline every layout box', (v) => {
                showBounds = v;
                store.set('bounds', v);
            }),
            toggle('Host nodes', showHost, 'Show host nodes in the tree', (v) => {
                showHost = v;
                store.set('host', v);
                drawTree();
            }),
            el(
                'button',
                {
                    title: 'Render the story again from its args, dropping prop overrides',
                    onclick: () => {
                        setRenderOverride(null);
                        renderStory();
                    },
                },
                'Remount'
            ),
            el('button', {title: 'Save the canvas as PNG', onclick: snapshot}, 'Snapshot')
        );
    };

    const applyViewport = (name: string) => {
        const size = VIEWPORTS[name] ?? null;
        stage.style.width = size ? `${size[0]}px` : '100%';
        stage.style.height = size ? `${size[1]}px` : '100%';
        stage.classList.toggle('fixed', !!size);
    };

    const setPicking = (v: boolean) => {
        picking = v;
        overlay.style.pointerEvents = v ? 'auto' : 'none';
        overlay.style.cursor = v ? 'crosshair' : '';
        if (!v) hovered = null;
    };

    const snapshot = () => {
        const engine = getRoots()[0]?.object.engine;
        if (!engine) return;
        engine.scene.onPostRender.once(() => {
            const a = document.createElement('a');
            a.download = `${(current?.id ?? 'ui').replace(/[^\w-]+/g, '_')}.png`;
            a.href = canvas.toDataURL('image/png');
            a.click();
        });
    };

    /* -------------------------------------------------------------- tree */

    const rebuildTree = () => {
        tree = [];
        hostToFiber.clear();
        const walk = (f: Fiber | null, depth: number) => {
            for (; f; f = f.sibling) {
                if (f.tag === HOST) hostToFiber.set(f.stateNode, f);
                const shown = isShown(f) && (showHost || f.tag !== HOST);
                if (shown)
                    tree.push({fiber: f, name: fiberName(f), depth, host: f.tag === HOST});
                walk(f.child, shown ? depth + 1 : depth);
            }
        };
        for (const root of workbenchHook.roots) walk(root.current.child, 0);

        const match = (f: Fiber | null) =>
            f ? (tree.find((t) => sameFiber(t.fiber, f))?.fiber ?? findAny(f)) : null;
        selected = match(selected);
        hovered = match(hovered);
        if (!selected && restoreSelection) {
            const s = (t: TreeItem) => t.fiber._debugSource;
            selected =
                tree.find(
                    (t) =>
                        s(t) &&
                        `${s(t)!.fileName}:${s(t)!.lineNumber}:${s(t)!.columnNumber}` ===
                            restoreSelection
                )?.fiber ?? null;
            if (selected) restoreSelection = null;
        }
    };

    /* A selected host fiber is not in the tree while host nodes are hidden. */
    const findAny = (f: Fiber): Fiber | null => {
        for (const fiber of hostToFiber.values()) if (sameFiber(fiber, f)) return fiber;
        return null;
    };

    const drawTree = () => {
        rebuildTree();
        const box = document.getElementById('wb-tree');
        if (!box) return;
        clear(box);
        for (const item of tree) {
            const row = el(
                'div',
                {
                    class:
                        'wb-node' +
                        (item.host ? ' host' : '') +
                        (sameFiber(item.fiber, selected) ? ' selected' : ''),
                    style: `padding-left:${8 + item.depth * 12}px`,
                    onclick: () => select(item.fiber),
                    onmouseenter: () => (hovered = item.fiber),
                    onmouseleave: () => (hovered = null),
                },
                item.host ? item.name : `<${item.name}>`,
                item.fiber.key !== null
                    ? el('span', {class: 'wb-key'}, ` key=${item.fiber.key}`)
                    : ''
            );
            box.append(row);
            if (sameFiber(item.fiber, selected)) row.scrollIntoView({block: 'nearest'});
        }
    };

    const select = (f: Fiber | null) => {
        selected = f;
        /* Remember the element by where it is written, to select it again after a
         * rebuild reloads the page. */
        const s = f?._debugSource;
        store.set(
            'selection',
            s ? `${s.fileName}:${s.lineNumber}:${s.columnNumber}` : null
        );
        drawTree();
        drawSelection();
    };

    /* ------------------------------------------------------- inspector */

    const drawInspector = () => {
        clear(inspector);
        inspector.append(
            el(
                'section',
                {id: 'wb-args-section'},
                el('header', {}, 'Args'),
                el('div', {id: 'wb-args'})
            ),
            el(
                'section',
                {id: 'wb-tree-section'},
                el('header', {}, 'Components'),
                el('div', {id: 'wb-tree'})
            ),
            el('section', {id: 'wb-sel-section'}, el('div', {id: 'wb-selection'}))
        );
        drawArgs();
        drawTree();
        drawSelection();
    };

    const drawArgs = () => {
        const box = $('wb-args');
        if (isFocusedIn(box)) return;
        clear(box);
        if (!current) return;
        const keys = Object.keys(args);
        if (keys.length === 0) {
            box.append(el('p', {class: 'wb-empty'}, 'This story has no args.'));
            return;
        }
        for (const key of keys) {
            box.append(
                el(
                    'label',
                    {class: 'wb-field' + (key in argOverrides ? ' changed' : '')},
                    el('span', {class: 'wb-name'}, key),
                    valueEditor(args[key], (v) => setArg(key, v))
                )
            );
        }
        if (Object.keys(argOverrides).length) {
            box.append(
                el(
                    'button',
                    {
                        class: 'wb-link',
                        onclick: () => {
                            store.set(`args:${current!.id}`, {});
                            loadArgs();
                            renderStory();
                            drawArgs();
                        },
                    },
                    'Reset args'
                )
            );
        }
    };

    let drawnSelection: Fiber | null = null;
    const drawSelection = () => {
        const box = $('wb-selection');
        const f = selected;
        /* Don't rebuild the field being typed in; it would lose focus. */
        if (sameFiber(f, drawnSelection) && isFocusedIn(box)) return;
        drawnSelection = f;
        clear(box);
        if (!f) {
            box.append(
                el(
                    'p',
                    {class: 'wb-empty'},
                    'Select a component in the tree, or use Pick on the canvas.'
                )
            );
            return;
        }
        const renderer = workbenchHook.renderer;
        const source = f._debugSource;
        const header = el('header', {}, f.tag === HOST ? f.type : `<${fiberName(f)}>`);
        box.append(header);

        if (source) {
            const file = source.fileName.replace(/\\/g, '/');
            box.append(
                el(
                    'a',
                    {
                        class: 'wb-source',
                        href: '#',
                        title: 'Open in editor',
                        onclick: (e: Event) => {
                            e.preventDefault();
                            openSource(file, source.lineNumber, source.columnNumber ?? 1);
                        },
                    },
                    `${file}:${source.lineNumber}`
                )
            );
        }

        const hosts = hostFibers(f);
        const root = getRoots().find((r) => hosts[0] && isUnder(hosts[0].stateNode, r));
        if (hosts[0]) {
            const r = getLayoutRect(hosts[0].stateNode);
            const n = (v: number) => Math.round(v * 10) / 10;
            box.append(
                el(
                    'div',
                    {class: 'wb-layout'},
                    `x ${n(r.x)}  y ${n(r.y)}  w ${n(r.width)}  h ${n(r.height)}`,
                    root
                        ? el(
                              'span',
                              {class: 'wb-dim'},
                              `  (root ${n(root.width)} × ${n(root.height)})`
                          )
                        : ''
                )
            );
        }

        /* Props */
        box.append(el('div', {class: 'wb-sub'}, 'Props'));
        const props = f.memoizedProps ?? {};
        for (const [key, value] of Object.entries(props)) {
            if (key === 'children' && typeof value !== 'string') continue;
            const editable = !!renderer?.overrideProps && isEditable(value);
            const canWrite =
                !!source &&
                key !== 'children' &&
                isEditable(value) &&
                typeof value !== 'object';
            box.append(
                el(
                    'label',
                    {class: 'wb-field'},
                    el('span', {class: 'wb-name'}, key),
                    valueEditor(
                        value,
                        editable ? (v) => renderer!.overrideProps!(live(f), [key], v) : null
                    ),
                    canWrite
                        ? el(
                              'button',
                              {
                                  class: 'wb-write',
                                  title: `Write the current value of ${key} to ${source!.fileName}`,
                                  onclick: (e: Event) => {
                                      e.preventDefault();
                                      writeProp(f, key);
                                  },
                              },
                              '⤓'
                          )
                        : ''
                )
            );
        }
        if (source) {
            box.append(newPropRow(f));
        }

        /* State hooks (useState / useReducer) */
        const hooks: {index: number; value: unknown}[] = [];
        if (f.tag !== HOST && f.tag !== CLASS) {
            let h = f.memoizedState;
            for (let i = 0; h; h = h.next, ++i) {
                if (h.queue && 'lastRenderedState' in h.queue) {
                    hooks.push({index: i, value: h.memoizedState});
                }
            }
        }
        if (hooks.length) {
            box.append(el('div', {class: 'wb-sub'}, 'State'));
            hooks.forEach(({index, value}, n) =>
                box.append(
                    el(
                        'label',
                        {class: 'wb-field'},
                        el('span', {class: 'wb-name'}, `state ${n}`),
                        valueEditor(
                            value,
                            renderer?.overrideHookState && isEditable(value)
                                ? (v) => renderer.overrideHookState!(live(f), index, [], v)
                                : null
                        )
                    )
                )
            );
        }
        if (!renderer?.overrideProps) {
            box.append(
                el(
                    'p',
                    {class: 'wb-empty'},
                    'Editing needs the development build of react-reconciler.'
                )
            );
        }
    };

    const newPropRow = (f: Fiber) => {
        const name = el('input', {
            placeholder: 'prop',
            class: 'wb-new-name',
        }) as HTMLInputElement;
        const value = el('input', {
            placeholder: 'value (JSON)',
            class: 'wb-new-value',
        }) as HTMLInputElement;
        return el(
            'form',
            {
                class: 'wb-field wb-new',
                onsubmit: (e: Event) => {
                    e.preventDefault();
                    let v: unknown = value.value;
                    try {
                        v = JSON.parse(value.value);
                    } catch {
                        /* A plain string. */
                    }
                    if (!name.value) return;
                    workbenchHook.renderer?.overrideProps?.(live(f), [name.value], v);
                },
            },
            name,
            value,
            el('button', {type: 'submit', title: 'Set prop (not written to source)'}, '+')
        );
    };

    const isUnder = (n: DevtoolsNode, root: DevtoolsRoot) => {
        let top = n;
        while (top.parent) top = top.parent;
        return root.ctx?.root === top;
    };

    /* Editors keep the fiber they were drawn for; after a commit React may have
     * swapped it for its alternate. The selection always tracks the current one. */
    const live = (f: Fiber) => (sameFiber(selected, f) ? selected! : f);

    const writeProp = async (drawn: Fiber, key: string) => {
        const f = live(drawn);
        const source = f._debugSource!;
        const res = await fetch('/__wb/source', {
            method: 'POST',
            body: JSON.stringify({
                file: source.fileName,
                line: source.lineNumber,
                column: source.columnNumber ?? 1,
                prop: key,
                value: f.memoizedProps[key],
            }),
        });
        if (!res.ok) {
            storyError = await res.text();
            updateStatus();
        }
        /* The file watcher rebuilds and reloads the page. */
    };

    const openSource = (file: string, line: number, column: number) => {
        const abs = /^([a-zA-Z]:)?\//.test(file)
            ? file
            : `${config.root.replace(/\\/g, '/')}/${file}`;
        if (config.embedded) {
            window.parent.postMessage({type: 'open-source', file: abs, line, column}, '*');
            return;
        }
        window.location.href = `${config.editorScheme}://file/${abs}:${line}:${column}`;
    };

    /* ----------------------------------------------------------- overlay */

    const pickAt = (x: number, y: number): Fiber | null => {
        let hit: DevtoolsNode | null = null;
        forEachBox((n, quad) => {
            if (inQuad(quad, x, y)) hit = n;
        });
        if (!hit) return null;
        let f: Fiber | null = hostToFiber.get(hit) ?? null;
        /* Prefer the nearest element written in the project's own code. */
        for (let c = f; c; c = c.return) {
            if (COMPOSITE.has(c.tag) && !isInternal(c) && c._debugSource) return c;
        }
        return f;
    };

    const forEachBox = (
        cb: (n: DevtoolsNode, quad: [number, number][], root: DevtoolsRoot) => void
    ) => {
        const cw = canvas.clientWidth;
        const ch = canvas.clientHeight;
        for (const root of getRoots()) {
            const view = root.object.engine.scene.activeViews[0];
            if (!view || !root.ctx?.root) continue;
            const visit = (n: DevtoolsNode) => {
                const quad = getWorldCorners(root, n).map((p) => project(view, p, cw, ch));
                if (quad.every(Boolean)) cb(n, quad as [number, number][], root);
                n.children.forEach(visit);
            };
            visit(root.ctx.root);
        }
    };

    const quadsOf = (f: Fiber) => {
        const cw = canvas.clientWidth;
        const ch = canvas.clientHeight;
        const out: [number, number][][] = [];
        for (const h of hostFibers(f)) {
            const root = getRoots().find((r) => isUnder(h.stateNode, r));
            const view = root?.object.engine.scene.activeViews[0];
            if (!root || !view) continue;
            const quad = getWorldCorners(root, h.stateNode).map((p) =>
                project(view, p, cw, ch)
            );
            if (quad.every(Boolean)) out.push(quad as [number, number][]);
        }
        return out;
    };

    const drawOverlay = () => {
        const dpr = window.devicePixelRatio || 1;
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        if (
            overlay.width !== Math.round(w * dpr) ||
            overlay.height !== Math.round(h * dpr)
        ) {
            overlay.width = Math.round(w * dpr);
            overlay.height = Math.round(h * dpr);
        }
        const g = overlay.getContext('2d')!;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, w, h);

        const path = (q: [number, number][]) => {
            g.beginPath();
            q.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
            g.closePath();
        };

        if (showBounds) {
            g.strokeStyle = 'rgba(0, 200, 255, 0.45)';
            g.lineWidth = 1;
            forEachBox((_n, q) => {
                path(q);
                g.stroke();
            });
        }
        const mark = (f: Fiber | null, stroke: string, fill: string) => {
            if (!f) return;
            const quads = quadsOf(f);
            for (const q of quads) {
                path(q);
                g.fillStyle = fill;
                g.fill();
                g.strokeStyle = stroke;
                g.lineWidth = 2;
                g.stroke();
            }
            const first = quads[0];
            const r = hostFibers(f)[0] && getLayoutRect(hostFibers(f)[0].stateNode);
            if (first && r) {
                const label = `${fiberName(f)}  ${Math.round(r.width)} × ${Math.round(r.height)}`;
                g.font = '12px system-ui, sans-serif';
                const tw = g.measureText(label).width + 8;
                const x = Math.min(...first.map((p) => p[0]));
                const y = Math.max(0, Math.min(...first.map((p) => p[1])) - 18);
                g.fillStyle = stroke;
                g.fillRect(x, y, tw, 18);
                g.fillStyle = '#fff';
                g.fillText(label, x + 4, y + 13);
            }
        };
        mark(selected, '#1a73e8', 'rgba(26, 115, 232, 0.18)');
        if (!sameFiber(hovered, selected))
            mark(hovered, '#e8710a', 'rgba(232, 113, 10, 0.15)');

        requestAnimationFrame(drawOverlay);
    };

    overlay.addEventListener('mousemove', (e) => {
        if (!picking) return;
        const r = overlay.getBoundingClientRect();
        hovered = pickAt(e.clientX - r.left, e.clientY - r.top);
    });
    overlay.addEventListener('click', (e) => {
        if (!picking) return;
        const r = overlay.getBoundingClientRect();
        const f = pickAt(e.clientX - r.left, e.clientY - r.top);
        setPicking(false);
        drawToolbar();
        select(f);
    });
    window.addEventListener('keydown', (e) => {
        if ((e.target as HTMLElement)?.closest?.('input,textarea,select')) return;
        if (e.key === 'i' || e.key === 'I') {
            setPicking(!picking);
            drawToolbar();
        } else if (e.key === 'Escape' && picking) {
            setPicking(false);
            drawToolbar();
        }
    });

    /* ------------------------------------------------------------ status */

    const updateStatus = () => {
        const msg = buildError ?? storyError;
        status.textContent = msg ?? '';
        status.classList.toggle('error', !!msg);
    };

    window.addEventListener('error', (e) => {
        storyError = String(e.message);
        updateStatus();
    });

    /* Rebuilds reload the page; the story and its args come back from the hash and
     * session storage. */
    const events = new EventSource('/__wb/events');
    let version = -1;
    events.addEventListener('hello', (e) => {
        const s = JSON.parse((e as MessageEvent).data);
        version = s.version;
        buildError = s.ok ? null : s.errors.join('\n');
        updateStatus();
    });
    events.addEventListener('reload', (e) => {
        const s = JSON.parse((e as MessageEvent).data);
        if (s.version !== version) location.reload();
    });
    events.addEventListener('error', (e) => {
        const data = (e as MessageEvent).data;
        if (!data) return;
        buildError = JSON.parse(data).errors.join('\n');
        updateStatus();
    });

    /* Redraw the tree after commits, at most once per frame. */
    let treeQueued = false;
    workbenchHook.listeners.add(() => {
        if (treeQueued) return;
        treeQueued = true;
        requestAnimationFrame(() => {
            treeQueued = false;
            drawTree();
            drawSelection();
        });
    });
    subscribeRoots((_root, event) => {
        if (event === 'mount') drawTree();
    });

    /* Another story chosen from outside: the URL hash, or a message from the VS Code
     * extension that embeds this page. */
    const selectById = (id: string) => {
        const s = stories.find((x) => x.id === id);
        if (s && s !== current) selectStory(s);
    };
    window.addEventListener('hashchange', () =>
        selectById(decodeURIComponent(location.hash.slice(1)))
    );
    window.addEventListener('message', (e) => {
        if (e.data?.type === 'select-story') selectById(String(e.data.id));
    });

    /* The engine resizes its canvas with the window, not with its container: follow
     * the stage, e.g. when a canvas size is picked. */
    new ResizeObserver(() => {
        const engine = (window as any).WL as {resize(w: number, h: number): void} | undefined;
        if (canvas.clientWidth > 0 && canvas.clientHeight > 0) {
            engine?.resize(canvas.clientWidth, canvas.clientHeight);
        }
    }).observe(stage);

    loadArgs();
    renderStory();
    drawStoryList();
    drawToolbar();
    drawInspector();
    updateStatus();
    requestAnimationFrame(drawOverlay);

    /* For tests and the VS Code extension. */
    (window as any).__workbench = {
        stories,
        select: (id: string) => {
            const s = stories.find((x) => x.id === id);
            if (s) selectStory(s);
        },
        pickAt,
        selectFiber: select,
        get selected() {
            return selected;
        },
        get tree() {
            return tree;
        },
    };
}
