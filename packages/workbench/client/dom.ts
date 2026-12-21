/** Small DOM helpers and value editors for the workbench inspector. */

type Child = Node | string | number | null | undefined | false;

export function el(
    tag: string,
    attrs: Record<string, any> = {},
    ...children: Child[]
): HTMLElement {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k.startsWith('on') && typeof v === 'function') {
            e.addEventListener(k.slice(2), v);
        } else if (k === 'class') {
            e.className = v;
        } else if (k === 'style') {
            e.setAttribute('style', v);
        } else if (k === 'value' || (k in e && typeof v !== 'string')) {
            (e as any)[k] = v;
        } else {
            e.setAttribute(k, v === true ? '' : String(v));
        }
    }
    for (const c of children) {
        if (c === null || c === undefined || c === false || c === '') continue;
        e.append(typeof c === 'number' ? String(c) : c);
    }
    return e;
}

export function clear(e: Element) {
    while (e.firstChild) e.firstChild.remove();
}

export function isFocusedIn(e: Element) {
    const a = document.activeElement;
    return !!a && a !== document.body && e.contains(a);
}

function isPlain(v: unknown): v is Record<string, unknown> | unknown[] {
    if (Array.isArray(v)) return true;
    if (!v || typeof v !== 'object') return false;
    const proto = Object.getPrototypeOf(v);
    return proto === Object.prototype || proto === null;
}

function isColorArray(v: unknown): v is Float32Array {
    return (
        v instanceof Float32Array &&
        (v.length === 3 || v.length === 4) &&
        [...v].every((x) => x >= 0 && x <= 1)
    );
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** Whether the inspector can edit a value (and write it as JSON). */
export function isEditable(v: unknown): boolean {
    if (['number', 'string', 'boolean'].includes(typeof v)) return true;
    if (isColorArray(v)) return true;
    if (isPlain(v)) {
        try {
            JSON.stringify(v);
            return true;
        } catch {
            return false;
        }
    }
    return false;
}

function toHex6(v: string | Float32Array): string {
    if (typeof v !== 'string') {
        const c = (x: number) =>
            Math.round(x * 255)
                .toString(16)
                .padStart(2, '0');
        return `#${c(v[0])}${c(v[1])}${c(v[2])}`;
    }
    let h = v.slice(1);
    if (h.length <= 4) h = [...h].map((c) => c + c).join('');
    return `#${h.slice(0, 6)}`;
}

function describe(v: unknown): string {
    if (v === null) return 'null';
    if (v === undefined) return 'undefined';
    if (typeof v === 'function') return `ƒ ${v.name || 'anonymous'}()`;
    if (typeof v === 'symbol') return v.toString();
    if (typeof v === 'object') {
        const name = (v as object).constructor?.name ?? 'Object';
        const extra =
            (v as any).name ??
            ((v as any).index !== undefined ? `#${(v as any).index}` : '');
        return extra ? `${name} ${extra}` : name;
    }
    return String(v);
}

/**
 * Editor for a value. Calls `onChange` with the new value; read-only when
 * `onChange` is `null` or the value is not editable.
 */
export function valueEditor(
    value: unknown,
    onChange: ((v: unknown) => void) | null
): HTMLElement {
    const ro = !onChange || !isEditable(value);
    if (ro) {
        return el('span', {class: 'wb-value ro', title: describe(value)}, describe(value));
    }
    const set = onChange!;

    if (typeof value === 'boolean') {
        return el('input', {
            type: 'checkbox',
            checked: value,
            onchange: (e: Event) => set((e.target as HTMLInputElement).checked),
        });
    }
    if (typeof value === 'number') {
        return el('input', {
            type: 'number',
            step: 'any',
            value: String(value),
            class: 'wb-value',
            oninput: (e: Event) => {
                const n = (e.target as HTMLInputElement).valueAsNumber;
                if (!Number.isNaN(n)) set(n);
            },
        });
    }
    if (typeof value === 'string') {
        if (HEX.test(value)) {
            const text = el('input', {
                value,
                class: 'wb-value',
                onchange: (e: Event) => set((e.target as HTMLInputElement).value),
            }) as HTMLInputElement;
            const picker = el('input', {
                type: 'color',
                value: toHex6(value),
                oninput: (e: Event) => {
                    /* Keep an alpha suffix if the value had one. */
                    const alpha =
                        value.length === 9
                            ? value.slice(7)
                            : value.length === 5
                              ? value[4].repeat(2)
                              : '';
                    const v = (e.target as HTMLInputElement).value + alpha;
                    text.value = v;
                    set(v);
                },
            });
            return el('span', {class: 'wb-color'}, picker, text);
        }
        if (value.length > 40 || value.includes('\n')) {
            return el('textarea', {
                class: 'wb-value',
                rows: 3,
                value,
                oninput: (e: Event) => set((e.target as HTMLTextAreaElement).value),
            });
        }
        return el('input', {
            class: 'wb-value',
            value,
            oninput: (e: Event) => set((e.target as HTMLInputElement).value),
        });
    }
    if (isColorArray(value)) {
        return el('input', {
            type: 'color',
            value: toHex6(value),
            oninput: (e: Event) => {
                const hex = (e.target as HTMLInputElement).value;
                const out = new Float32Array(value.length);
                for (let i = 0; i < 3; ++i)
                    out[i] = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
                if (value.length === 4) out[3] = value[3];
                set(out);
            },
        });
    }
    /* Plain objects and arrays: JSON, applied when valid. */
    const area = el('textarea', {
        class: 'wb-value wb-json',
        rows: Math.min(6, JSON.stringify(value, null, 1).split('\n').length),
        value: JSON.stringify(value),
        oninput: (e: Event) => {
            const t = e.target as HTMLTextAreaElement;
            try {
                set(JSON.parse(t.value));
                t.classList.remove('invalid');
            } catch {
                t.classList.add('invalid');
            }
        },
    });
    return area;
}
