#!/usr/bin/env node
// CLI do Gus Utility Belt: as mesmas ações do site no terminal, no PC de quem usa. Saída JSON (pipe para jq).
// No repositório: `bun run ub …`. Fora dele: baixar /cli/ub.mjs do site e usar `node ub.mjs …` (Node 20+, Bun ou Deno).
//   ub                                lista as ações
//   ub help <ação>                    parâmetros (JSON Schema)
//   ub uuid_generate --version 7 --count 3
//   ub cpf_validate 529.982.247-25    posicional = parâmetro principal
//   ub hmac_sign '{"key":"s3cr3t","message":"oi"}'
//   ub image_convert foto.png --format webp --output foto.webp
//   echo 'select 1' | ub code_format --language sql --raw
//   ub code_format --code @arquivo.ts  (@ lê texto de arquivo; "-" lê do stdin)
//   --no-<flag> desliga booleanos; --raw imprime só o campo principal como texto
//   ub mcp | ub serve [--port N] [--allow-files] | ub setup [--models]
import { fstatSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { text } from 'node:stream/consumers';
import { API_VERSION, callAction, getAction, listActions } from '../src/lib/ai/actions.ts';
import { describeAction } from '../src/lib/ai/schema.ts';
import { files, installRuntime, prefetch } from './runtime.ts';

const argv = process.argv.slice(2);
const out = (v: unknown) => console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));
const MAIN = ['image', 'images', 'lottie', 'outline', 'markdown', 'cep', 'code', 'text', 'content', 'token', 'expression', 'value', 'uuid', 'password', 'pattern', 'phone'];
const RAW_KEYS = ['formatted', 'result', 'text', 'svg', 'dataUrl', 'url', 'header', 'wamid', 'signature', 'digest', 'patch', 'passwords', 'uuids', 'cpfs', 'cnpjs', 'ceps', 'html', 'path'];

/** Só lê o stdin quando há pipe/arquivo de verdade (evita travar em terminais e agentes sem TTY). */
function stdinPiped() {
	try {
		const st = fstatSync(0);
		return st.isFIFO() || st.isFile();
	} catch {
		return false;
	}
}

let stdinCache: string | null = null;
/** `optional`: sem dados em 300 ms, segue sem stdin (agentes costumam deixar o pipe aberto e vazio). */
async function readStdin(optional = false) {
	if (stdinCache !== null) return stdinCache;
	if (!stdinPiped()) return (stdinCache = '');
	if (optional) {
		const ready = await Promise.race([new Promise((r) => process.stdin.once('readable', () => r(true)).once('end', () => r(true))), new Promise((r) => setTimeout(() => r(false), 300))]);
		if (!ready) return (stdinCache = '');
	}
	return (stdinCache = (await text(process.stdin)).trim());
}

async function value(v: string) {
	if (v === '-') return readStdin();
	if (v.startsWith('@')) return readFile(v.slice(1), 'utf8');
	return v;
}

const name = argv[0];
installRuntime();
if (name === 'mcp') {
	await (await import('./mcp.ts')).startMcp();
	await new Promise((r) => process.stdin.once('close', r)); // vive até o cliente fechar o stdin
	process.exit(0);
}
if (name === 'serve') {
	const at = argv.indexOf('--port'), { startServer, DEFAULT_PORT } = await import('./serve.ts');
	const port = at > -1 ? Number(argv[at + 1]) : DEFAULT_PORT;
	const server = await startServer({ port, allowFiles: argv.includes('--allow-files') }).catch((e: Error) => {
		console.error(`erro: ${e.message}`);
		process.exit(1);
	});
	const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
	out(`Utility Belt local: ${url}/api/<ação>\nOpenAPI: ${url}/openapi.json\nMCP: ${url}/mcp`);
	await new Promise(() => {});
}
if (name === 'setup') {
	await prefetch(argv.includes('--models'), (s) => console.error(s));
	process.exit(0);
}
if (!name || name === '--help' || name === '-h' || name === 'list') {
	const rows = listActions({ includeBrowserOnly: false }).map((a) => `  ${a.name.padEnd(24)} ${a.title}`);
	out(`Gus Utility Belt CLI ${API_VERSION}\n\nUso: ub <ação> [valor] [--param valor …] ['{"json":"input"}'] [--raw]\n     ub help <ação>       parâmetros\n     ub mcp               servidor MCP (stdio)\n     ub serve [--port 7717] [--allow-files]   API HTTP local (/api/<ação>, /openapi.json, /mcp)\n     ub setup [--models]  baixa tudo para uso offline\n\nAções:\n${rows.join('\n')}`);
	process.exit(0);
}
if (name === 'help' || name === 'schema') {
	const a = argv[1] ? getAction(argv[1]) : null;
	if (argv[1] && !a) {
		console.error(`ação desconhecida: ${argv[1]}`);
		process.exit(1);
	}
	out(a ? describeAction(a) : listActions({ includeBrowserOnly: false }).map(describeAction));
	process.exit(0);
}

const action = getAction(name);
const input: Record<string, unknown> = {};
const positional: string[] = [];
let raw = false;

for (let i = 1; i < argv.length; i++) {
	const a = argv[i];
	if (a === '--raw') raw = true;
	else if (a.startsWith('--')) {
		const eq = a.indexOf('=');
		const key = (eq > -1 ? a.slice(2, eq) : a.slice(2)).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
		const prop = action?.input.properties[key];
		const negated = key.startsWith('no') && key.length > 2 ? key[2].toLowerCase() + key.slice(3) : '';
		if (!prop && negated && action?.input.properties[negated]?.type === 'boolean') {
			input[negated] = false; // --no-symbols
			continue;
		}
		const next = argv[i + 1];
		const v = eq > -1 ? a.slice(eq + 1) : prop?.type === 'boolean' && (next === undefined || next.startsWith('--')) ? 'true' : argv[++i];
		input[key] = await value(String(v ?? ''));
	} else if (a.trim().startsWith('{')) Object.assign(input, JSON.parse(a));
	else positional.push(a);
}

// Posicional ou stdin viram o parâmetro principal da ação.
const mainKey = action ? MAIN.find((k) => k in action.input.properties && !(k in input)) : undefined;
if (mainKey && positional.length) input[mainKey] = action?.input.properties[mainKey].type === 'array' ? positional : await value(positional.join(' '));
else if (mainKey && (action?.input.required?.includes(mainKey) || !Object.keys(input).length)) {
	const s = await readStdin(!action?.input.required?.includes(mainKey));
	if (s) {
		if (s.startsWith('{') && !['code', 'text', 'content', 'lottie', 'markdown', 'outline'].includes(mainKey)) Object.assign(input, JSON.parse(s));
		else input[mainKey] = s;
	}
}

const r = await callAction(name, input, { files });
if (!r.ok) {
	console.error(`erro (${r.error.code}): ${r.error.message}`);
	process.exit(1);
}
if (raw) {
	const res = r.result as Record<string, unknown>;
	const key = RAW_KEYS.find((k) => k in res);
	const v = key ? res[key] : res;
	out(Array.isArray(v) ? v.join('\n') : v);
} else out(r.result);
// Os módulos WASM deixam timers e workers abertos.
process.stdout.write('', () => process.exit(0));
