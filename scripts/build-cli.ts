// Empacota a CLI/MCP/API local em arquivos estáticos (static/cli): o site só entrega, quem executa é o PC do usuário.
//   ub.mjs         CLI + MCP + servidor local num arquivo só (Node 20+, Bun, Deno)
//   lib.mjs        módulo ES para navegador: import { callAction } from '…/cli/lib.mjs'
//   ub.tgz         o mesmo ub.mjs como pacote: npx -y https://…/cli/ub.tgz <ação>
//   manifest.json  versão, tamanho e SHA-256 de cada arquivo
import { chmod, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { API_VERSION } from '../src/lib/ai/actions.ts';
import { SITE_URL } from '../src/lib/seo/site.ts';

const root = join(import.meta.dir, '..'), dir = join(root, 'static/cli');
const origin = (process.env.PUBLIC_SITE_URL || SITE_URL).replace(/\/$/, '');
await rm(dir, { recursive: true, force: true });
await mkdir(dir, { recursive: true });

async function bundle(entry: string, target: 'node' | 'browser') {
	const r = await Bun.build({ entrypoints: [join(root, entry)], target, format: 'esm', minify: true, define: { __UB_ORIGIN__: JSON.stringify(origin) } });
	if (!r.success) throw new AggregateError(r.logs, 'build ' + entry);
	return (await r.outputs[0].text()).replace(/^#!.*\n/, '');
}

await Bun.write(join(dir, 'ub.mjs'), '#!/usr/bin/env node\n' + (await bundle('cli/ub.ts', 'node')));
await Bun.write(join(dir, 'lib.mjs'), await bundle('cli/lib.ts', 'browser'));

const tmp = await mkdtemp(join(tmpdir(), 'ub-'));
await Bun.write(join(tmp, 'package/ub.mjs'), Bun.file(join(dir, 'ub.mjs')));
await chmod(join(tmp, 'package/ub.mjs'), 0o755);
await Bun.write(join(tmp, 'package/package.json'), JSON.stringify({ name: 'gus-utilitybelt', version: API_VERSION, description: 'Gus Utility Belt: local CLI, MCP server and HTTP API', type: 'module', bin: { ub: 'ub.mjs' }, engines: { node: '>=20' }, homepage: origin }));
await Bun.$`tar -czf ${join(dir, 'ub.tgz')} -C ${tmp} package`;
await rm(tmp, { recursive: true });

const files: Record<string, { bytes: number; sha256: string }> = {};
for (const name of ['ub.mjs', 'lib.mjs', 'ub.tgz']) {
	const bytes = await Bun.file(join(dir, name)).arrayBuffer();
	files[name] = { bytes: bytes.byteLength, sha256: new Bun.CryptoHasher('sha256').update(bytes).digest('hex') };
}
await Bun.write(join(dir, 'manifest.json'), JSON.stringify({ name: 'gus-utilitybelt', version: API_VERSION, files }, null, 2));
console.log(Object.entries(files).map(([n, f]) => `static/cli/${n}  ${(f.bytes / 1024 / 1024).toFixed(2)} MB`).join('\n'));
