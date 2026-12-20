/**
 * Write a JSX prop value back to the source file it came from.
 *
 * React's development build records where each element was created
 * (`fiber._debugSource`: file, line, column of the `<`). This finds that JSX element
 * with the TypeScript parser and replaces, adds or removes one attribute, keeping the
 * rest of the file byte for byte.
 */
import ts from 'typescript';

/**
 * @param {string} text Source text.
 * @param {string} fileName For the parser's language choice (.tsx/.jsx).
 * @param {{line: number, column: number, prop: string, value: unknown}} edit
 *     `line` is 1-based, `column` 1-based (React's convention; 0-based also matches).
 *     `value` `undefined` removes the attribute.
 * @returns {string} The edited text.
 */
export function setJsxProp(text, fileName, {line, column, prop, value}) {
    const kind = /\.jsx$/i.test(fileName) ? ts.ScriptKind.JSX : ts.ScriptKind.TSX;
    const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, kind);
    const element = findJsxElement(sf, line, column);
    if (!element) {
        throw new Error(`No JSX element at ${fileName}:${line}:${column}`);
    }
    if (!/^[A-Za-z_$][\w$-]*$/.test(prop)) {
        throw new Error(`Invalid prop name '${prop}'`);
    }

    const attr = element.attributes.properties.find(
        (a) => ts.isJsxAttribute(a) && a.name.getText(sf) === prop
    );

    if (value === undefined) {
        if (!attr) return text;
        /* Remove the attribute and the whitespace before it. */
        const start = attr.getFullStart();
        return text.slice(0, start) + text.slice(attr.getEnd());
    }

    const code = toJsxInitializer(value);
    if (attr) {
        if (attr.initializer) {
            const init = attr.initializer;
            if (!isLiteralInitializer(init)) {
                throw new Error(
                    `${prop} is computed in code (${init.getText(sf)}); edit it there`
                );
            }
            return text.slice(0, init.getStart(sf)) + code + text.slice(init.getEnd());
        }
        /* Boolean shorthand `<X disabled />` */
        return text.slice(0, attr.getEnd()) + '=' + code + text.slice(attr.getEnd());
    }

    /* Insert after the last attribute, or after the tag name (and type arguments). */
    const props = element.attributes.properties;
    const after = props.length
        ? props[props.length - 1].getEnd()
        : (element.typeArguments?.end ?? element.tagName.getEnd());
    return text.slice(0, after) + ` ${prop}=${code}` + text.slice(after);
}

function findJsxElement(sf, line, column) {
    const candidates = [];
    const visit = (node) => {
        if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
            const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf));
            if (pos.line + 1 === line) candidates.push({node, character: pos.character});
        }
        ts.forEachChild(node, visit);
    };
    visit(sf);
    /* React reports 1-based columns; tolerate 0-based ones too. */
    return (
        candidates.find((c) => c.character + 1 === column)?.node ??
        candidates.find((c) => c.character === column)?.node ??
        (candidates.length === 1 ? candidates[0].node : null)
    );
}

/** Whether an attribute's value is written as a literal, so replacing it loses nothing. */
function isLiteralInitializer(init) {
    if (ts.isStringLiteral(init)) return true;
    if (!ts.isJsxExpression(init) || !init.expression) return false;
    const isLiteral = (e) =>
        ts.isStringLiteral(e) ||
        ts.isNoSubstitutionTemplateLiteral(e) ||
        ts.isNumericLiteral(e) ||
        e.kind === ts.SyntaxKind.TrueKeyword ||
        e.kind === ts.SyntaxKind.FalseKeyword ||
        e.kind === ts.SyntaxKind.NullKeyword ||
        (ts.isPrefixUnaryExpression(e) && ts.isNumericLiteral(e.operand)) ||
        (ts.isArrayLiteralExpression(e) && e.elements.every(isLiteral)) ||
        (ts.isObjectLiteralExpression(e) &&
            e.properties.every(
                (p) => ts.isPropertyAssignment(p) && isLiteral(p.initializer)
            )) ||
        (ts.isAsExpression(e) && isLiteral(e.expression));
    return isLiteral(init.expression);
}

/** JSX attribute initializer for a JSON-like value. */
export function toJsxInitializer(value) {
    if (typeof value === 'string' && !/["\\\n{}<>]/.test(value)) {
        return JSON.stringify(value);
    }
    if (
        value === null ||
        ['string', 'number', 'boolean'].includes(typeof value) ||
        Array.isArray(value) ||
        typeof value === 'object'
    ) {
        if (typeof value === 'number' && !Number.isFinite(value)) {
            throw new Error(`Cannot write ${value} to source`);
        }
        return `{${JSON.stringify(value)}}`;
    }
    throw new Error(`Cannot write a ${typeof value} to source`);
}
