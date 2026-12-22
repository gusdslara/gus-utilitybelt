// Entrada de ações vinda de URL: usada pela página /run e pelo servidor local (ub serve). Mesmas regras nos dois.
import { ActionError } from './schema.ts';

/** Parâmetros de rastreamento que navegadores e redes sociais colam nos links. */
const TRACKING = /^(utm_\w+|gclid|fbclid|msclkid|igshid)$/;

/**
 * `?param=valor` e/ou `?input={JSON}` → objeto de entrada (os parâmetros soltos têm prioridade).
 * Não valida nomes: quem rejeita parâmetro desconhecido é o schema da ação.
 */
export function inputFromQuery(q: URLSearchParams, reserved: string[] = ['action']): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	const raw = q.get('input');
	if (raw) {
		let parsed: unknown;
		try {
			parsed = JSON.parse(raw);
		} catch (e) {
			throw new ActionError(`"input" is not valid JSON: ${(e as Error).message}`, 'invalid_input');
		}
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new ActionError('"input" must be a JSON object.', 'invalid_input');
		Object.assign(out, parsed);
	}
	for (const [k, v] of q) if (k !== 'input' && !reserved.includes(k) && !TRACKING.test(k)) out[k] = v;
	return out;
}
