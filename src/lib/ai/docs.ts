// Documentos para máquinas gerados do catálogo: /tools.json e /llms.txt (prerenderizados no build).
import { listActions, CATEGORY_LABELS, API_VERSION } from './actions.ts';
import { describeAction, type Action, type JsonSchema } from './schema.ts';

/** `extra`: ações que só existem no navegador (app-actions.ts). Vêm de fora porque dependem de runes do Svelte, que não rodam na CLI. */
const all = (extra: Action[]): Action[] => [...listActions(), ...extra.filter((a) => !listActions().some((x) => x.name === a.name))];

export function toolsJson(origin = '', extra: Action[] = []) {
	return {
		name: 'gus-utilitybelt',
		version: API_VERSION,
		description: 'Utilities that run 100% on the caller\'s machine (browser, Node, Bun or Deno): passwords, HMAC/hash, UUID, cron, regex, code formatter, diff, Base64/URL/JWT, timestamps, QR Code, barcodes, fake data, WhatsApp, Brazilian CPF/CNPJ/CEP, image conversion/editing/background removal, PDF and document scanning, diagrams, Lottie/GIF/MP4 animation. The website is static: it never executes a tool.',
		interfaces: {
			local: `curl -fsSLO ${origin}/cli/ub.mjs && node ub.mjs <name> --param value`,
			npx: `npx -y ${origin}/cli/ub.tgz <name> --param value`,
			mcpStdio: 'node ub.mjs mcp',
			localHttp: 'node ub.mjs serve -> GET|POST http://127.0.0.1:7717/api/<name>, /openapi.json, /mcp',
			browserUrl: `${origin}/run?action=<name>&<param>=<value> (needs a browser with JavaScript; JSON in #ub-result)`,
			browserJs: 'window.utilitybelt.call(name, input) -> {ok, result|error}',
			browserModule: `import { callAction } from '${origin}/cli/lib.mjs'`,
			webmcp: 'navigator.modelContext tools (same names) registered on page load'
		},
		tools: all(extra).map(describeAction)
	};
}

function params(s: JsonSchema & { properties?: Record<string, JsonSchema> }, required: string[] = []) {
	const props = Object.entries(s.properties ?? {});
	if (!props.length) return '  (no parameters)';
	return props
		.map(([k, p]) => {
			const t = p.enum ? p.enum.map((e) => JSON.stringify(e)).join(' | ') : p.type;
			const d = p.default !== undefined ? ` = ${JSON.stringify(p.default)}` : '';
			return `  - ${k}${required.includes(k) ? ' (required)' : ''}: ${t}${d}${p.description ? ` — ${p.description}` : ''}`;
		})
		.join('\n');
}

export function llmsTxt(origin = '', extra: Action[] = []) {
	const byCat = new Map<string, Action[]>();
	for (const a of all(extra)) byCat.set(a.category, [...(byCat.get(a.category) ?? []), a]);
	const sections = [...byCat.entries()]
		.map(([cat, list]) => `### ${CATEGORY_LABELS[cat as Action['category']]}\n\n` + list.map((a) => `#### ${a.name}${a.browserOnly ? ' (browser only)' : ''}${a.readOnly ? '' : ' (modifies data)'}\n${a.description}\n${params(a.input, a.input.required)}`).join('\n\n'))
		.join('\n\n');
	return `# Gus Utility Belt

> Utility kit that runs 100% on the caller's machine. Every tool is an action with a JSON Schema, usable by AI agents from a shell, over MCP, through a local HTTP API or in a browser.

IMPORTANT: this website is static. It only serves files and never executes a tool, so a plain HTTP request (curl, fetch, web_fetch) to /run returns a page WITHOUT the result. Pick one of the ways below.

## How an AI can use it

1. You can run commands (recommended; needs Node 20+, Bun or Deno; no install, no account):
   curl -fsSLO ${origin}/cli/ub.mjs
   node ub.mjs <name> --param value        e.g. node ub.mjs uuid_generate --version 7 --count 3
   node ub.mjs <name> '{"json":"input"}'   JSON output on stdout; exit code 1 on error
   node ub.mjs help <name>                 JSON Schema of one tool
   node ub.mjs image_convert photo.png --format webp --output photo.webp
   Without the download step: npx -y ${origin}/cli/ub.tgz <name> --param value
   SHA-256 of each file: ${origin}/cli/manifest.json
2. You are an MCP client (Claude Desktop/Code, VS Code, Cursor, Windsurf, Gemini CLI, Zed…):
   { "mcpServers": { "utilitybelt": { "command": "npx", "args": ["-y", "${origin}/cli/ub.tgz", "mcp"] } } }
   Or, with the downloaded file: { "command": "node", "args": ["/path/ub.mjs", "mcp"] }
3. You only make HTTP requests, on the same machine as the user: ask them to run \`node ub.mjs serve\`, then use
   GET http://127.0.0.1:7717/api/<name>?<param>=<value>  or  POST with a JSON body. Answer: { ok, result } or { ok: false, error: { code, message } }.
   OpenAPI: http://127.0.0.1:7717/openapi.json (same file at ${origin}/openapi.json). MCP over HTTP: http://127.0.0.1:7717/mcp
   Reading and writing local files needs: node ub.mjs serve --allow-files
4. You control a browser with JavaScript (Claude in Chrome, Comet, Atlas, Leo, Copilot, Playwright…):
   open ${origin}/run?action=<name>&<param>=<value> and read the JSON inside <pre id="ub-result" data-status="ok|error">.
   Lists, objects or long values: ${origin}/run?action=<name>&input=<URL-encoded JSON object>
   Example: ${origin}/run?action=uuid_generate&version=7&count=3
   Or run JavaScript: await window.utilitybelt.call('<name>', {...}); window.utilitybelt.list() returns every tool. Also registered as WebMCP tools in navigator.modelContext when supported.
   Console without the side menu: ${origin}/?app=api&automation=1
   Embedding page (iframe): postMessage({ type: 'utilitybelt:call', id, name, input }) → reply { type: 'utilitybelt:result', id, ok, result|error } (pure tools only).
5. You write a web page: import { callAction } from '${origin}/cli/lib.mjs'
6. You can only read URLs (no shell, no local network, no JavaScript): you cannot execute the tools. Give the user a /run link or a command from item 1.

Tools marked "(browser only)" control the open page (items 4 only). To show a tool on screen: ${origin}/?tool=qr

Files: image, PDF, diagram and animation tools take a data URL, an http(s) URL or, in items 1 and 2, a local path. In items 1 and 2 use "output" to choose where to save; otherwise results above 32 KB go to a temp file and "path" is returned.
First use of a media tool downloads its WebAssembly from the jsDelivr CDN and AI models from Hugging Face, straight to this machine, then caches them (\`node ub.mjs setup --models\` downloads everything for offline use).

Machine-readable catalog: ${origin}/tools.json
Input rules: unknown parameters are rejected; strings are coerced to numbers/booleans; defaults are applied; errors explain how to fix the call.

## Tools

${sections}
`;
}

/** OpenAPI 3.1 da API local (ub serve). `server`: endereço na máquina do usuário. */
export function openapiJson(server = 'http://127.0.0.1:7717') {
	const error = { description: 'Error', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } };
	return {
		openapi: '3.1.0',
		info: { title: 'Gus Utility Belt (local)', version: API_VERSION, description: 'Runs on the user\'s machine: start it with "node ub.mjs serve". There is no hosted version of this API.' },
		servers: [{ url: server, description: 'Local server' }],
		paths: Object.fromEntries(listActions({ includeBrowserOnly: false }).map((a) => [`/api/${a.name}`, {
			post: {
				operationId: a.name, summary: a.title, description: a.description, tags: [a.category],
				requestBody: { required: !!a.input.required?.length, content: { 'application/json': { schema: describeAction(a).inputSchema, ...(a.examples?.length ? { example: a.examples[0] } : {}) } } },
				responses: { 200: { description: 'Result', content: { 'application/json': { schema: { $ref: '#/components/schemas/Result' } } } }, 400: error, 422: error }
			}
		}])),
		components: {
			schemas: {
				Result: { type: 'object', required: ['ok', 'action', 'result'], properties: { ok: { const: true }, action: { type: 'string' }, result: { type: 'object' } } },
				Error: { type: 'object', required: ['ok', 'error'], properties: { ok: { const: false }, action: { type: 'string' }, error: { type: 'object', required: ['code', 'message'], properties: { code: { type: 'string' }, message: { type: 'string' } } } } }
			}
		}
	};
}
