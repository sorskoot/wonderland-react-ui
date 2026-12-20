import {describe, expect, it} from 'vitest';
import {setJsxProp} from '../src/source-edit.mjs';

const src = `export function Note() {
    return (
        <Panel width={360} rounding={12} borderColor="#8a7a55">
            <Text fontSize={20} color={locked ? 'red' : 'black'} disabled>
                hi
            </Text>
        </Panel>
    );
}
`;

describe('setJsxProp', () => {
    it('replaces a numeric literal', () => {
        const out = setJsxProp(src, 'a.tsx', {
            line: 4,
            column: 13,
            prop: 'fontSize',
            value: 28,
        });
        expect(out).toContain('<Text fontSize={28} color=');
        expect(out.replace('{28}', '{20}')).toBe(src);
    });

    it('replaces a string literal', () => {
        const out = setJsxProp(src, 'a.tsx', {
            line: 3,
            column: 9,
            prop: 'borderColor',
            value: '#000',
        });
        expect(out).toContain('borderColor="#000"');
    });

    it('adds a missing prop after the last attribute', () => {
        const out = setJsxProp(src, 'a.tsx', {
            line: 3,
            column: 9,
            prop: 'padding',
            value: 24,
        });
        expect(out).toContain('borderColor="#8a7a55" padding={24}>');
    });

    it('removes a prop', () => {
        const out = setJsxProp(src, 'a.tsx', {
            line: 3,
            column: 9,
            prop: 'rounding',
            value: undefined,
        });
        expect(out).toContain('<Panel width={360} borderColor=');
    });

    it('gives a boolean shorthand a value', () => {
        const out = setJsxProp(src, 'a.tsx', {
            line: 4,
            column: 13,
            prop: 'disabled',
            value: false,
        });
        expect(out).toContain('disabled={false}>');
    });

    it('refuses to overwrite an expression', () => {
        expect(() =>
            setJsxProp(src, 'a.tsx', {line: 4, column: 13, prop: 'color', value: '#fff'})
        ).toThrow(/computed in code/);
    });

    it('refuses when no element is at the location', () => {
        expect(() =>
            setJsxProp(src, 'a.tsx', {line: 1, column: 1, prop: 'x', value: 1})
        ).toThrow(/No JSX element/);
    });

    it('accepts 0-based columns', () => {
        const out = setJsxProp(src, 'a.tsx', {
            line: 4,
            column: 12,
            prop: 'fontSize',
            value: 22,
        });
        expect(out).toContain('fontSize={22}');
    });
});
