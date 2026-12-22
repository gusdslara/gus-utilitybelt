// Entrada e saída de arquivos das ações. No navegador só existem data URLs e URLs;
// na CLI/MCP local o contexto traz `files`, e aí caminhos do disco também valem.
import { ActionError, type ActionContext, type ObjectSchema } from './schema.ts';

export const SOURCE_HELP = 'data URL, http(s) URL (must allow CORS in the browser), base64, or a local file path (CLI / local MCP only)';

/** Parâmetros comuns das ações que geram arquivo. */
export const outputProps: ObjectSchema['properties'] = {
	output: { type: 'string', description: 'Local file path to save the result (CLI / local MCP only). Without it, small files return inline as dataUrl and larger ones are saved to a temp file whose path is returned.' },
	inline: { type: 'boolean', default: false, description: 'Always return the file inline as dataUrl, whatever its size.' }
};
export type OutputOptions = { output?: string; inline?: boolean };

const INLINE_MAX = 32 * 1024;
const FETCH_TIMEOUT = 60_000;

export function toBase64(bytes: Uint8Array): string {
	let s = '';
	for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
	const s = atob(b64.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/'));
	const out = new Uint8Array(s.length);
	for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
	return out;
}

const looksBase64 = (s: string) => s.length >= 64 && /^[\w+/=\s-]+$/.test(s);
const baseName = (p: string) => p.split(/[?#]/)[0].split(/[\\/]/).pop() ?? '';

export async function readSource(src: string, ctx: ActionContext): Promise<{ bytes: Uint8Array; name: string }> {
	const s = src.trim();
	const data = /^data:([^,]*),/i.exec(s.slice(0, 300));
	if (data) {
		const body = s.slice(data[0].length);
		return { bytes: /;base64$/i.test(data[1]) ? fromBase64(body) : new TextEncoder().encode(decodeURIComponent(body)), name: '' };
	}
	if (/^(https?|blob):/i.test(s)) {
		let r: Response;
		try {
			r = await fetch(s, { signal: AbortSignal.timeout(FETCH_TIMEOUT) });
		} catch (e) {
			throw new ActionError(`Could not fetch ${s}: ${(e as Error).message}${ctx.files ? '' : ' (in the browser the server must send CORS headers; otherwise pass a data URL)'}`);
		}
		if (!r.ok) throw new ActionError(`Could not fetch ${s}: HTTP ${r.status}`);
		return { bytes: new Uint8Array(await r.arrayBuffer()), name: baseName(s) };
	}
	if (ctx.files && s.length < 4096) {
		try {
			return { bytes: await ctx.files.read(s), name: baseName(s) };
		} catch (e) {
			if (!looksBase64(s)) throw new ActionError(`Could not read "${s}": ${(e as Error).message}`, 'invalid_input');
		}
	}
	if (looksBase64(s)) return { bytes: fromBase64(s), name: '' };
	throw new ActionError(`Unsupported source. Use a ${SOURCE_HELP}.`, 'invalid_input');
}

/** Entrega o arquivo: caminho no disco (quando há) ou data URL. */
export async function fileResult<T extends object>(ctx: ActionContext, bytes: Uint8Array, file: { name: string; mime: string }, opts: OutputOptions, extra: T) {
	const base = { ...extra, mimeType: file.mime, bytes: bytes.length };
	if (opts.output) {
		if (!ctx.files) throw new ActionError('"output" needs local file access (CLI, local MCP, or serve --allow-files). Remove it to get a dataUrl.', 'unavailable');
		return { ...base, path: await ctx.files.write(opts.output, bytes) };
	}
	if (ctx.files && !opts.inline && bytes.length > INLINE_MAX) return { ...base, path: await ctx.files.temp(file.name, bytes) };
	return { ...base, dataUrl: `data:${file.mime};base64,${toBase64(bytes)}` };
}
