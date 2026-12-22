// Runtime local (Node 20+, Bun, Deno): disco, cache de WASM/fontes/modelos e conferência de SHA-256.
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSETS, MODELS, assetUrl, setAssetLoader, type AssetName } from '../src/lib/ai/assets.ts';
import { SITE_URL } from '../src/lib/seo/site.ts';
import type { FileIO } from '../src/lib/ai/schema.ts';

/** Preenchido por scripts/build-cli.ts; rodando do repositório fica indefinido e os arquivos vêm de node_modules. */
declare const __UB_ORIGIN__: string | undefined;
const BUNDLED = typeof __UB_ORIGIN__ !== 'undefined';
export const ORIGIN = BUNDLED ? __UB_ORIGIN__! : SITE_URL;

const CACHE = process.env.UB_CACHE || join(process.env.XDG_CACHE_HOME || (process.platform === 'win32' && process.env.LOCALAPPDATA) || join(homedir(), '.cache'), 'utilitybelt');
const sha256 = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

async function cached(url: string, hash: string): Promise<Uint8Array> {
	const path = join(CACHE, hash);
	const hit = await readFile(path).catch(() => null);
	if (hit && sha256(hit) === hash) return new Uint8Array(hit);
	const r = await fetch(url).catch((e) => {
		throw new Error(`Could not download ${url}: ${(e as Error).message}`);
	});
	if (!r.ok) throw new Error(`Could not download ${url}: HTTP ${r.status}`);
	const bytes = new Uint8Array(await r.arrayBuffer());
	if (sha256(bytes) !== hash) throw new Error(`Checksum mismatch for ${url}.`);
	await mkdir(CACHE, { recursive: true });
	const temp = path + '.' + randomUUID();
	await writeFile(temp, bytes);
	await rename(temp, path);
	return bytes;
}

async function asset(name: AssetName) {
	const a = ASSETS[name];
	if (BUNDLED) return cached(assetUrl(name), a.sha256);
	return new Uint8Array(await readFile(fileURLToPath(new URL(`../node_modules/${a.package}/${a.file}`, import.meta.url))));
}

export function installRuntime() {
	setAssetLoader({ asset, model: (name) => cached(MODELS[name].url, MODELS[name].sha256) });
}

/** Baixa tudo para uso offline (`ub setup`; com --models, também os modelos de IA). */
export async function prefetch(models: boolean, log: (s: string) => void) {
	for (const n of Object.keys(ASSETS) as AssetName[]) log(`${n}  ${(await asset(n)).length} bytes`);
	if (models) for (const [n, m] of Object.entries(MODELS)) log(`${n}  ${(await cached(m.url, m.sha256)).length} bytes`);
	log('cache: ' + CACHE);
}

const local = (p: string) => (p.startsWith('file:') ? fileURLToPath(p) : resolve(p.replace(/^~(?=[/\\])/, homedir())));

export const files: FileIO = {
	read: async (p) => new Uint8Array(await readFile(local(p))),
	async write(p, bytes) {
		const path = local(p);
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, bytes);
		return path;
	},
	async temp(name, bytes) {
		const dir = join(tmpdir(), 'utilitybelt', randomUUID().slice(0, 8));
		await mkdir(dir, { recursive: true, mode: 0o700 });
		const path = join(dir, name.replace(/[\\/:*?"<>|]+/g, '-'));
		await writeFile(path, bytes);
		return path;
	}
};
