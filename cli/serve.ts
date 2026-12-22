// API HTTP na própria máquina (ub serve): GET/POST /api/<ação>, /openapi.json, /tools.json, /llms.txt e /mcp.
// Escuta só em 127.0.0.1. Páginas da web não conseguem chamar: Host, Origin e Sec-Fetch-Site são conferidos
// (evita CSRF e DNS rebinding). Ler e gravar arquivos exige --allow-files.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { callAction } from '../src/lib/ai/actions.ts';
import { llmsTxt, openapiJson, toolsJson } from '../src/lib/ai/docs.ts';
import { inputFromQuery } from '../src/lib/ai/query.ts';
import { ActionError, type ActionContext } from '../src/lib/ai/schema.ts';
import { createMcpServer, localActions } from './mcp-server.ts';
import { ORIGIN, files, installRuntime } from './runtime.ts';

export const DEFAULT_PORT = 7717;
const MAX_BODY = 100 * 1024 * 1024;
const STATUS: Record<string, number> = { not_found: 404, invalid_input: 400, unavailable: 403, failed: 422 };

class HttpError extends Error {
	constructor(readonly status: number, readonly code: string, message: string) {
		super(message);
	}
}

function guard(req: IncomingMessage, port: number) {
	if (![`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`].includes(req.headers.host ?? '')) throw new HttpError(403, 'forbidden', 'Invalid Host header.');
	const own = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];
	const site = req.headers['sec-fetch-site'];
	if ((req.headers.origin && !own.includes(req.headers.origin)) || (site && site !== 'same-origin' && site !== 'none')) throw new HttpError(403, 'forbidden', 'Requests from web pages are not allowed.');
}

async function readBody(req: IncomingMessage): Promise<unknown> {
	const chunks: Buffer[] = [];
	let size = 0;
	for await (const c of req) {
		size += (c as Buffer).length;
		if (size > MAX_BODY) throw new HttpError(413, 'too_large', 'Body larger than 100 MB.');
		chunks.push(c as Buffer);
	}
	const text = Buffer.concat(chunks).toString('utf8');
	if (!text.trim()) return {};
	try {
		return JSON.parse(text);
	} catch (e) {
		throw new HttpError(400, 'invalid_input', `Body is not valid JSON: ${(e as Error).message}`);
	}
}

export function startServer(opts: { port?: number; allowFiles?: boolean } = {}) {
	installRuntime();
	const ctx: ActionContext = opts.allowFiles ? { files } : {};
	const json = (res: ServerResponse, status: number, body: unknown) => res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(JSON.stringify(body, null, 2));

	const server = createServer(async (req, res) => {
		try {
			const port = (server.address() as { port: number }).port;
			guard(req, port);
			const base = `http://127.0.0.1:${port}`, url = new URL(req.url ?? '/', base), path = url.pathname.replace(/\/$/, '') || '/';
			if (path === '/mcp') {
				if (req.method !== 'POST') throw new HttpError(405, 'method_not_allowed', 'Use POST (stateless Streamable HTTP).');
				const mcp = createMcpServer(ctx), transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
				res.on('close', () => void Promise.allSettled([transport.close(), mcp.close()]));
				await mcp.connect(transport as never);
				return await transport.handleRequest(req, res, await readBody(req));
			}
			if (path.startsWith('/api/')) {
				if (req.method !== 'GET' && req.method !== 'POST') throw new HttpError(405, 'method_not_allowed', 'Use GET or POST.');
				const name = decodeURIComponent(path.slice(5));
				const input = req.method === 'GET' ? inputFromQuery(url.searchParams, []) : await readBody(req);
				const r = await callAction(name, input, ctx);
				return json(res, r.ok ? 200 : (STATUS[r.error.code] ?? 500), r);
			}
			if (req.method !== 'GET') throw new HttpError(405, 'method_not_allowed', 'Use GET.');
			if (path === '/openapi.json') return json(res, 200, openapiJson(base));
			if (path === '/tools.json') return json(res, 200, toolsJson(ORIGIN));
			if (path === '/llms.txt') return res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }).end(llmsTxt(ORIGIN));
			if (path === '/' || path === '/api') return json(res, 200, { name: 'gus-utilitybelt', call: `${base}/api/<action>`, openapi: `${base}/openapi.json`, mcp: `${base}/mcp`, files: !!opts.allowFiles, actions: localActions().map((a) => a.name) });
			throw new HttpError(404, 'not_found', `Nothing at ${path}. See /openapi.json.`);
		} catch (e) {
			if (res.headersSent) return void res.end();
			const code = e instanceof HttpError || e instanceof ActionError ? e.code : 'failed';
			json(res, e instanceof HttpError ? e.status : (STATUS[code] ?? 500), { ok: false, error: { code, message: (e as Error).message } });
		}
	});
	return new Promise<typeof server>((ok, fail) => {
		server.once('error', fail);
		server.listen(opts.port ?? DEFAULT_PORT, '127.0.0.1', () => ok(server));
	});
}
