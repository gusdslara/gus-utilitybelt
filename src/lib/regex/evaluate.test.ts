import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateRegex, limits, type Request } from './evaluate.ts';
import { explainRegex } from './explain.ts';
import { exampleCatalog, exampleGroups } from './library.ts';

function evaluate(input: Partial<Request>) {
	const result = evaluateRegex({ mode: 'test', pattern: 'a', flags: '', text: 'aaa', replacement: '', cases: [], ...input });
	assert.equal(result.kind, 'ready');
	return result;
}

test('respects global, sticky and Unicode empty matches', () => {
	assert.deepEqual(evaluate({}).matches.map((item) => item.index), [0]);
	assert.deepEqual(evaluate({ pattern: 'a', flags: 'gy', text: 'aa aa' }).matches.map((item) => item.index), [0, 1]);
	assert.deepEqual(evaluate({ pattern: '(?=.)', flags: 'gu', text: '😀a' }).matches.map((item) => item.index), [0, 2]);
});

test('preserves missing and empty groups and their capture indices', () => {
	const [match] = evaluate({ pattern: '(?<missing>a)?(?<empty>b*)c', text: 'c', flags: 'd' }).matches;
	assert.deepEqual(match.named, [['missing', undefined], ['empty', '']]);
	assert.deepEqual(match.indices, [undefined, [0, 0]]);
});

test('replacement tokens agree with native replace with and without flags', () => {
	const text = 'za abc zb';
	const templates = ['$& $1 $2 $3 $12 $02 $00 $0 $$', '$<second> $<missing> $<$&> $$&', "$`/$'/$&", ''];
	for (const pattern of ['(a)(?<second>b)?', '(a)(b)?', '(?=b)', 'b', 'z']) {
		for (const flags of ['', 'g', 'y', 'gy', 'dgu']) {
			for (const replacement of templates) {
				assert.equal(evaluate({ mode: 'replace', pattern, flags, text, replacement }).replaced,
					text.replace(new RegExp(pattern, flags), replacement), `/${pattern}/${flags} → ${replacement}`);
			}
		}
	}
});

test('large results are bounded and truncated replacements are never returned', () => {
	const limited = evaluate({ mode: 'replace', flags: 'g', text: 'a'.repeat(limits.matches + 1), replacement: 'x' });
	assert.equal(limited.matches.length, limits.matches);
	assert.equal(limited.limited, true);
	assert.equal(limited.replaced, null);
	const expanded = evaluate({ mode: 'replace', text: 'a'.repeat(limits.text), replacement: "$'".repeat(10) });
	assert.equal(expanded.limited, false);
	assert.equal(expanded.replaced, null);
});

test('every example matches its documented cases and the illustrative text', () => {
	for (const { key, entries } of exampleGroups) {
		for (const { id, value: { cases: examples, ...example } } of entries) {
			const cases = [...examples, examples[0]].map((item, id) => ({ ...item, id }));
			assert.deepEqual(evaluate({ ...example, mode: 'cases', cases }).cases, cases.map((item) => item.expected), `${key}/${id}`);
			assert.ok(evaluate({ ...example, mode: 'test' }).matches.length, `${key}/${id} sample text`);
			assert.equal(evaluate({ ...example, mode: 'replace' }).replaced,
				example.text.replace(new RegExp(example.pattern, example.flags), example.replacement), `${key}/${id} replacement`);
		}
	}
});

test('reply routing matches the full message and captures only one response category', () => {
	const { pattern, flags } = exampleCatalog.messages.yesNo;
	for (const [text, name] of [['Sim!', 'yes'], ['Não, obrigada.', 'no'], ['Ainda não sei', 'later']]) {
		const [match] = evaluate({ pattern, flags, text }).matches;
		assert.deepEqual(match.named.filter(([, value]) => value !== undefined).map(([name]) => name), [name]);
	}
	for (const text of ['sim?', 'disse sim', 'sim\nmas não hoje', 'não só isso', 'sim, mas não agora']) {
		assert.equal(evaluate({ pattern, flags, text }).matches.length, 0, text);
	}
});

test('explanation locates escaped and nested Unicode sets without consuming neighboring tokens', () => {
	const pattern = String.raw`(?<tag>[[a-z]--[x]]+)\k<tag>(?=\.)`;
	const tokens = explainRegex(pattern, 'v');
	assert.deepEqual(tokens.map(({ kind }) => kind), ['named', 'set', 'oneMore', 'close', 'backref', 'ahead', 'escaped', 'close']);
	assert.equal(tokens.map((token) => pattern.slice(token.start, token.end)).join(''), pattern);
	assert.deepEqual(explainRegex('abc{2}a😀+', 'u').map((token) => token.value), ['ab', 'c', '{2}', 'a', '😀', '+']);
});

test('invalid regex returns a diagnostic', () => {
	assert.equal(evaluateRegex({ mode: 'test', pattern: '[', text: '', flags: 'u', cases: [], replacement: '' }).kind, 'invalid');
});
