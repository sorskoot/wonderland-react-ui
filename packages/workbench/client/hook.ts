/**
 * A minimal `__REACT_DEVTOOLS_GLOBAL_HOOK__`, the interface React DevTools uses.
 *
 * react-reconciler hands the hook its internals when a root is created
 * (`injectIntoDevTools`) and reports every commit (`onCommitFiberRoot`). With those the
 * inspector walks the fiber tree and calls the reconciler's own `overrideProps` and
 * `overrideHookState`, exactly as React DevTools does. If the React DevTools extension
 * already installed a hook, it is wrapped, so both keep working.
 *
 * Imported first in the bundle, before React.
 */

export interface RendererInternals {
    rendererPackageName?: string;
    overrideProps?: (fiber: Fiber, path: (string | number)[], value: unknown) => void;
    overridePropsDeletePath?: (fiber: Fiber, path: (string | number)[]) => void;
    overrideHookState?: (
        fiber: Fiber,
        id: number,
        path: (string | number)[],
        value: unknown
    ) => void;
    scheduleUpdate?: (fiber: Fiber) => void;
}

export interface Fiber {
    tag: number;
    key: string | null;
    type: any;
    elementType: any;
    stateNode: any;
    return: Fiber | null;
    child: Fiber | null;
    sibling: Fiber | null;
    alternate: Fiber | null;
    memoizedProps: any;
    memoizedState: any;
    _debugSource?: {fileName: string; lineNumber: number; columnNumber?: number} | null;
    _debugOwner?: Fiber | null;
}

export interface FiberRoot {
    current: Fiber;
}

type CommitListener = (root: FiberRoot) => void;

export const workbenchHook = {
    renderer: null as RendererInternals | null,
    rendererId: -1,
    roots: new Set<FiberRoot>(),
    listeners: new Set<CommitListener>(),
};

const RENDERER_NAME = 'wonderlandengine/react-ui';

declare global {
    interface Window {
        __REACT_DEVTOOLS_GLOBAL_HOOK__?: any;
    }
}

let nextId = 1;
const existing = window.__REACT_DEVTOOLS_GLOBAL_HOOK__;

function onInject(internals: RendererInternals, id: number) {
    if (internals.rendererPackageName === RENDERER_NAME) {
        workbenchHook.renderer = internals;
        workbenchHook.rendererId = id;
    }
}

function onCommit(id: number, root: FiberRoot) {
    if (id !== workbenchHook.rendererId) return;
    workbenchHook.roots.add(root);
    workbenchHook.listeners.forEach((l) => l(root));
}

function onUnmount(id: number, fiber: Fiber) {
    if (id !== workbenchHook.rendererId) return;
    for (const root of workbenchHook.roots) {
        if (root.current === fiber || root.current.alternate === fiber) {
            workbenchHook.roots.delete(root);
        }
    }
}

if (existing && typeof existing.inject === 'function') {
    /* React DevTools is installed: keep it, listen alongside it. */
    const inject = existing.inject.bind(existing);
    existing.inject = (internals: RendererInternals) => {
        const id = inject(internals);
        onInject(internals, id);
        return id;
    };
    const commit = existing.onCommitFiberRoot?.bind(existing);
    existing.onCommitFiberRoot = (id: number, root: FiberRoot, ...rest: unknown[]) => {
        commit?.(id, root, ...rest);
        onCommit(id, root);
    };
    const unmount = existing.onCommitFiberUnmount?.bind(existing);
    existing.onCommitFiberUnmount = (id: number, fiber: Fiber) => {
        unmount?.(id, fiber);
        onUnmount(id, fiber);
    };
} else {
    window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
        supportsFiber: true,
        renderers: new Map(),
        inject(internals: RendererInternals) {
            const id = nextId++;
            this.renderers.set(id, internals);
            onInject(internals, id);
            return id;
        },
        onScheduleFiberRoot() {},
        onCommitFiberRoot(id: number, root: FiberRoot) {
            onCommit(id, root);
        },
        onCommitFiberUnmount(id: number, fiber: Fiber) {
            onUnmount(id, fiber);
        },
        onPostCommitFiberRoot() {},
        checkDCE() {},
    };
}
