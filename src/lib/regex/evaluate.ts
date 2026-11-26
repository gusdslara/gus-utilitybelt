export const limits = { pattern: 8000, text: 100000, replacement: 4000, output: 300000, matches: 500, cases: 30 };
export const flagOptions = ['d', 'g', 'i', 'm', 's', 'u', 'v', 'y'] as const;
export type RegexFlag = (typeof flagOptions)[number];
export type RegexMode = 'test' | 'replace' | 'cases';
export type TestCase = { id: number; text: string; expected: boolean };
export type Request = { mode: RegexMode; pattern: string; flags: string; text: string; replacement: string; cases: TestCase[] };
export type Range = [number, number];
export type Match = {
	index: number; value: string; captures: (string | undefined)[];
	named: [string, string | undefined][]; indices?: (Range | undefined)[]; namedIndices?: Record<string, Range | undefined>;
};
export type Result =
	| { kind: 'invalid'; message: string }
	| { kind: 'ready'; literal: string; matches: Match[]; limited: boolean; replaced: string | null; cases: boolean[] };

function replacementText(source: string, template: string, match: RegExpExecArray, budget: number) {
	// Apply ECMAScript replacement tokens to an already computed match.
	let remaining = budget;
	const tokens = match.groups ? /\$(?:[$&`']|\d{1,2}|<[^>]*>)/g : /\$(?:[$&`']|\d{1,2})/g;
	const value = template.replace(tokens, (token: string) => {
		let part = token;
		switch (token) {
			case '$$': part = '$'; break;
			case '$&': part = match[0]; break;
			case '$`': part = source.slice(0, match.index); break;
			case "$'": part = source.slice(match.index + match[0].length); break;
			default: {
				const key = token.slice(1);
				if (key.startsWith('<') && match.groups) part = match.groups[key.slice(1, -1)] ?? '';
				else if (/^\d/.test(key)) {
					const group = Number(key);
					const first = Number(key[0]);
					if (group > 0 && group < match.length) part = match[group] ?? '';
					else if (key.length === 2 && first > 0 && first < match.length) part = (match[first] ?? '') + key[1];
				}
			}
		}
		remaining -= part.length;
		if (remaining < 0) throw outputLimit;
		return part;
	});
	if (value.length > budget) throw outputLimit;
	return value;
}

const outputLimit = Symbol('outputLimit');

export function evaluateRegex(request: Request): Result {
	const { pattern, flags, text, mode, replacement, cases } = request;
	let re: RegExp;
	try {
		re = new RegExp(pattern, flags);
	} catch (error) {
		return { kind: 'invalid', message: (error as Error).message };
	}
	const result: Extract<Result, { kind: 'ready' }> = {
		kind: 'ready', literal: `/${re.source}/${re.flags}`, matches: [], limited: false, replaced: null, cases: []
	};
	if (mode === 'cases') {
		result.cases = cases.map((item) => {
			re.lastIndex = 0;
			return re.test(item.text);
		});
		return result;
	}

	// matchAll advances empty matches by one code point in Unicode modes.
	const matches = re.global ? text.matchAll(re) : [re.exec(text)];
	let captureBudget = 500000;
	let preview: string | null = mode === 'replace' ? '' : null;
	let end = 0;
	for (const match of matches) {
		if (!match) continue;
		const named = Object.entries(match.groups ?? {});
		const captures = match.slice(1);
		captureBudget -= match[0].length + captures.reduce((n, value) => n + (value?.length ?? 0) + 1, 0);
		captureBudget -= named.reduce((n, [name, value]) => n + name.length + (value?.length ?? 0), 0);
		if (result.matches.length >= limits.matches || captureBudget < 0) {
			result.limited = true;
			return result;
		}
		result.matches.push({ index: match.index, value: match[0], captures, named, indices: match.indices?.slice(1), namedIndices: match.indices?.groups });
		if (preview !== null) {
			try {
				preview += text.slice(end, match.index);
				preview += replacementText(text, replacement, match, limits.output - preview.length);
			} catch (error) {
				if (error !== outputLimit) throw error;
				preview = null;
			}
		}
		end = match.index + match[0].length;
	}
	if (preview !== null && preview.length + text.length - end <= limits.output) {
		result.replaced = preview + text.slice(end);
	}
	return result;
}
