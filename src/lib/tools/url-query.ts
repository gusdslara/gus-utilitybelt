export type QueryParameter = { key: string; value: string };

export function parseUrlQuery(source: string) {
	const original = source.trim();
	const hash = original.indexOf('#');
	const target = hash < 0 ? original : original.slice(0, hash);
	const fragment = hash < 0 ? '' : original.slice(hash);
	const question = target.indexOf('?');
	const bareQuery = /^[^/:?\s&=]*(?:=|&)/.test(target);
	const base = bareQuery ? '' : question < 0 ? target : target.slice(0, question);
	const query = bareQuery ? target : question < 0 ? '' : target.slice(question + 1);
	const parameters = Array.from(new URLSearchParams('?' + query), ([key, value]) => ({ key, value }));
	return { original, base, query, fragment, bareQuery, parameters };
}

export function buildUrlQuery(parsed: ReturnType<typeof parseUrlQuery>, parameters: QueryParameter[]): string {
	if (parameters.length === parsed.parameters.length &&
		parameters.every(({ key, value }, i) => key === parsed.parameters[i].key && value === parsed.parameters[i].value)) {
		return parsed.original;
	}
	const query = new URLSearchParams();
	for (const { key, value } of parameters) query.append(key, value);
	const serialized = query.toString();
	const prefix = serialized && !parsed.bareQuery ? '?' : '';
	return parsed.base + prefix + serialized + parsed.fragment;
}
