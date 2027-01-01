import type {Material} from '@wonderlandengine/api';
import {useLayoutEffect, useMemo} from 'react';

/* Wonderland Engine can't destroy materials, so clones of unmounted components are kept
 * here, by the material they were cloned from, for the next component that needs one. */
const unused = new WeakMap<Material, Set<Material>>();

type Accessors = Record<string, ((value?: unknown) => unknown) | undefined>;

/** Names of a material's parameters; `undefined` if it can't be reset. */
function getParameters(material: Material): Set<string> | undefined {
    return (material.constructor as unknown as {Parameters?: Set<string>}).Parameters;
}

/** Give a used clone the parameters that a new one would have. */
function resetClone(clone: Material, base: Material) {
    const [to, from] = [clone, base] as unknown as Accessors[];
    for (const name of getParameters(base) ?? []) {
        const suffix = name[0].toUpperCase() + name.slice(1);
        /* Fonts can't be set, so they can't have changed either. */
        to[`set${suffix}`]?.(from[`get${suffix}`]?.());
    }
}

function takeClone(base: Material): Material | null {
    const clones = unused.get(base);
    const [clone] = clones ?? [];
    if (!clone) return base.clone();
    clones!.delete(clone);
    resetClone(clone, base);
    return clone;
}

/**
 * A clone of `base` that belongs to the calling component until it is unmounted.
 *
 * @param needed - Whether the component uses the clone; without, none is made.
 */
export function useMaterialClone(
    base: Material | null | undefined,
    needed = true
): Material | null {
    const clone = useMemo(() => (needed && base ? takeClone(base) : null), [base, needed]);
    useLayoutEffect(() => {
        if (!clone || !base || !getParameters(base)) return;
        /* React's strict mode runs effects, their cleanup and the effects again. */
        unused.get(base)?.delete(clone);
        return () => {
            if (!unused.has(base)) unused.set(base, new Set());
            unused.get(base)!.add(clone);
        };
    }, [base, clone]);
    return clone;
}
