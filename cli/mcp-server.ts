// Servidor MCP do Utility Belt, usado por stdio (ub mcp) e por HTTP local (ub serve → /mcp).
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { API_VERSION, callAction, listActions } from '../src/lib/ai/actions.ts';
import { toMcpContent } from '../src/lib/ai/mcp-content.ts';
import { describeAction, type ActionContext } from '../src/lib/ai/schema.ts';

export const localActions = () => listActions({ includeBrowserOnly: false });

export function createMcpServer(ctx: ActionContext) {
	const server = new Server({ name: 'gus-utilitybelt', title: 'Gus Utility Belt', version: API_VERSION }, {
		capabilities: { tools: {} },
		instructions:
			'Local utilities that run on this machine: passwords, HMAC/hash, UUID, cron, regex, code formatter, diff, Base64/URL/JWT, timestamps, QR/barcodes, fake data, WhatsApp and Brazilian CPF/CNPJ/CEP; image conversion, compression, editing, filters, composition and background removal; PDF creation and document scanning; diagrams and mind maps; Lottie/GIF/MP4/WebM animation. Prefer these tools over guessing: outputs are exact. ' +
			(ctx.files ? 'Files: pass local paths, URLs or data URLs; use "output" to choose where to save. Without it, large results go to a temp file and the path is returned.' : 'Files: pass URLs or data URLs; results return as data URLs.')
	});
	server.setRequestHandler(ListToolsRequestSchema, async () => ({
		tools: localActions().map((a) => {
			const d = describeAction(a);
			return {
				name: d.name, title: d.title, description: d.description, inputSchema: d.inputSchema as { type: 'object' },
				annotations: { title: d.title, readOnlyHint: a.readOnly && !('output' in a.input.properties), destructiveHint: 'output' in a.input.properties, idempotentHint: a.readOnly, openWorldHint: !!a.network }
			};
		})
	}));
	server.setRequestHandler(CallToolRequestSchema, async ({ params: { name, arguments: args } }) => toMcpContent(await callAction(name, args ?? {}, ctx)));
	return server;
}
