import type { ReferenceKey } from './library.ts';

type TokenKind = ReferenceKey | 'literal' | 'close' | 'quantifier' | 'escaped' | 'modifier';
export type Token = { value: string; kind: TokenKind; start: number; end: number };

const symbols: Partial<Record<string, TokenKind>> = {
	'^': 'start', '$': 'end', '.': 'any', '|': 'alternative', ')': 'close', '(': 'capture'
};
const escapes: Partial<Record<string, TokenKind>> = { d: 'digit', w: 'word', s: 'space', b: 'boundary' };
const quantifierPattern = /^(?:[?*+]|\{\d+(?:,\d*)?\})\??/;
const groupKinds: Partial<Record<string, TokenKind>> = {
	'(?:': 'noncapture', '(?=': 'ahead', '(?!': 'notAhead', '(?<=': 'behind', '(?<!': 'notBehind'
};

export function explainRegex(pattern: string, flags: string): Token[] {
	const tokens: Token[] = [];
	const unicode = flags.includes('u') || flags.includes('v');
	for (let start = 0; start < pattern.length;) {
		const rest = pattern.slice(start);
		const char = rest[0];
		let value = char;
		let kind: TokenKind = 'literal';
		if (char === '\\') {
			const property = unicode ? rest.match(/^\\[pP]\{[^}]*\}/)?.[0] : undefined;
			value = property ?? rest.match(/^\\(?:k<[^>]+>|u[\da-fA-F]{4}|x[\da-fA-F]{2}|c[a-zA-Z]|.)/s)?.[0] ?? char;
			if (unicode) value = property ?? rest.match(/^\\u\{[\da-fA-F]+\}/)?.[0] ?? value;
			const escaped = value[1] ?? '';
			kind = property ? 'property' : /^\\(?:[1-9]|k<)/.test(value) ? 'backref'
				: (escapes[escaped] ?? 'escaped');
		} else if (char === '[') {
			let depth = 1;
			let end = start + 1;
			while (end < pattern.length && depth) {
				const next = pattern[end++];
				if (next === '\\') {
					if (flags.includes('v') && pattern.startsWith('q{', end)) {
						end += 2;
						while (end < pattern.length) {
							const quoted = pattern[end++];
							if (quoted === '\\' && end < pattern.length) end++;
							else if (quoted === '}') break;
						}
					} else if (end < pattern.length) end++;
				} else if (next === '[' && flags.includes('v')) depth++;
				else if (next === ']') depth--;
			}
			value = pattern.slice(start, end);
			kind = value.startsWith('[^') ? 'negated' : 'set';
		} else if (char === '(') {
			value = rest.match(/^\(\?(?:[:=!]|<[=!]|<[^>]+>|[ims]*(?:-[ims]+)?:)/)?.[0] ?? char;
			kind = groupKinds[value] ?? (value.startsWith('(?<') ? 'named' : value === '(' ? 'capture' : 'modifier');
		} else {
			const quantifier = rest.match(quantifierPattern)?.[0];
			if (quantifier) {
				value = quantifier;
				kind = value.length > 1 && value.endsWith('?') ? 'lazy'
					: value === '?' ? 'optional' : value === '*' ? 'zeroMore' : value === '+' ? 'oneMore' : 'quantifier';
			} else {
				kind = symbols[char] ?? 'literal';
				if (kind === 'literal') {
					value = rest.match(/^[^\\[().^$|?*+{]+/u)?.[0] ?? char;
					if (value.length > 1 && quantifierPattern.test(rest.slice(value.length))) {
						const atomLength = unicode && /[\uD800-\uDBFF][\uDC00-\uDFFF]$/.test(value) ? 2 : 1;
						if (value.length > atomLength) value = value.slice(0, -atomLength);
					}
				}
			}
		}
		const end = start + value.length;
		tokens.push({ value, kind, start, end });
		start = end;
	}
	return tokens;
}
