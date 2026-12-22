/// <reference types="bun" />
// O que o usuário baixa: ub.mjs em Node puro fora do repositório, MCP por stdio e por HTTP, e a API local com suas travas.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { request, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { listActions } from '../src/lib/ai/actions.ts';
import { startServer } from './serve.ts';

const root = join(import.meta.dir, '..'), names = listActions({ includeBrowserOnly: false }).map((a) => a.name);
let dir = '';
beforeAll(async () => {
	dir = await mkdtemp(join(tmpdir(), 'ub-test-'));
	await Bun.$`bun scripts/build-cli.ts && cp static/cli/ub.mjs ${dir}/ub.mjs`.cwd(root).quiet();
}, 60_000);
afterAll(() => rm(dir, { recursive: true, force: true }));

const ub = async (...args: string[]) => {
	const p = Bun.spawn(['node', 'ub.mjs', ...args], { cwd: dir, stdout: 'pipe', stderr: 'pipe', stdin: 'ignore' });
	const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
	return { code: await p.exited, out, err };
};

describe('ub.mjs em Node', () => {
	test('executa, imprime texto puro e sinaliza erro', async () => {
		expect(JSON.parse((await ub('uuid_generate', '--version', '7', '--count', '2')).out).uuids).toHaveLength(2);
		expect((await ub('cpf_validate', '529.982.247-25')).out).toContain('"valid": true');
		expect((await ub('base64', '--text', 'olá', '--raw')).out.trim()).toBe('b2zDoQ==');
		const bad = await ub('uuid_generate', '--foo', '1');
		expect([bad.code, bad.err.includes('foo')]).toEqual([1, true]);
	});
	test('grava o arquivo pedido em output', async () => {
		const r = await ub('diagram_create', '--outline', 'A\n  B', '--output', 'sub/mapa.svg');
		expect(JSON.parse(r.out).path).toBe(join(dir, 'sub/mapa.svg'));
		expect(await Bun.file(join(dir, 'sub/mapa.svg')).text()).toStartWith('<svg');
	});
	test('MCP por stdio lista e chama todas as ferramentas', async () => {
		const client = new Client({ name: 'teste', version: '1' });
		await client.connect(new StdioClientTransport({ command: 'node', args: [join(dir, 'ub.mjs'), 'mcp'], stderr: 'ignore' }));
		expect((await client.listTools()).tools.map((t) => t.name)).toEqual(names);
		expect((await client.callTool({ name: 'uuid_generate', arguments: { version: 7 } })).structuredContent).toMatchObject({ version: 7 });
		expect((await client.callTool({ name: 'uuid_generate', arguments: { version: 5 } })).isError).toBe(true);
		await client.close();
	});
});

describe('ub serve', () => {
	let server: Server, port = 0, base = '';
	beforeAll(async () => {
		server = await startServer({ port: 0 });
		port = (server.address() as { port: number }).port;
		base = `http://127.0.0.1:${port}`;
	});
	afterAll(() => void server.close());

	/** fetch não deixa trocar Host/Origin; http.request deixa. */
	const status = (headers: Record<string, string>) => new Promise<number>((ok, fail) => request({ port, host: '127.0.0.1', path: '/api/uuid_generate', headers }, (r) => (r.resume(), ok(r.statusCode!))).on('error', fail).end());

	test('GET, POST e códigos de erro', async () => {
		expect(await (await fetch(base + '/api/uuid_generate?version=7&count=3')).json()).toMatchObject({ ok: true, result: { version: 7 } });
		const post = (body: string) => fetch(base + '/api/hash_digest', { method: 'POST', body });
		expect(await (await post('{"text":"abc"}')).json()).toMatchObject({ ok: true });
		expect((await post('{ruim')).status).toBe(400);
		expect((await fetch(base + '/api/nao_existe')).status).toBe(404);
		expect((await fetch(base + '/api/uuid_generate?foo=1')).status).toBe(400);
		expect((await fetch(base + '/api/app_state')).status).toBe(404);
	});
	test('só atende a própria máquina: Host, Origin e Sec-Fetch-Site', async () => {
		expect((server.address() as { address: string }).address).toBe('127.0.0.1');
		expect(await status({})).toBe(200);
		expect(await status({ host: 'evil.example' })).toBe(403);
		expect(await status({ origin: 'https://evil.example' })).toBe(403);
		expect(await status({ 'sec-fetch-site': 'cross-site' })).toBe(403);
	});
	test('sem --allow-files não lê nem grava arquivos', async () => {
		const post = (name: string, body: unknown) => fetch(`${base}/api/${name}`, { method: 'POST', body: JSON.stringify(body) });
		expect((await post('image_info', { image: '/etc/hostname' })).ok).toBe(false);
		expect((await post('image_info', { image: 'file:///etc/hostname' })).ok).toBe(false);
		const target = join(dir, 'nao.svg');
		expect((await post('diagram_create', { outline: 'A', output: target })).ok).toBe(false);
		expect(await Bun.file(target).exists()).toBe(false);
	});
	test('OpenAPI cobre todas as ações', async () => {
		const spec = await (await fetch(base + '/openapi.json')).json();
		expect(Object.keys(spec.paths)).toEqual(names.map((n) => '/api/' + n));
		expect(spec.servers[0].url).toBe(base);
	});
	test('MCP por HTTP', async () => {
		const client = new Client({ name: 'teste', version: '1' });
		await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp')) as never);
		expect((await client.listTools()).tools).toHaveLength(names.length);
		const png = (await client.callTool({ name: 'qr_generate', arguments: { text: 'oi', format: 'png' } })).content as { type: string }[];
		expect(png.map((c) => c.type)).toEqual(['text', 'image']);
		await client.close();
	});
});
