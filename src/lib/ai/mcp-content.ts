// Resultado de ação → conteúdo MCP. Usado pelo WebMCP (navegador) e pelo servidor MCP local.
import type { callAction } from './actions.ts';

export type CallResult = Awaited<ReturnType<typeof callAction>>;
type Content = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string };

/** Formatos que os clientes MCP conseguem mostrar; imagens viram conteúdo próprio e saem do texto. */
const IMAGE = /^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/;

export function toMcpContent(r: CallResult) {
	if (!r.ok) return { isError: true, content: [{ type: 'text', text: `Error (${r.error.code}): ${r.error.message}` }] as Content[] };
	const result = r.result as Record<string, unknown>;
	const m = typeof result.dataUrl === 'string' && result.dataUrl.match(IMAGE);
	const data = m ? { ...result, dataUrl: '(image attached)' } : result;
	const content: Content[] = [{ type: 'text', text: JSON.stringify(data, null, 2) }];
	if (m) content.push({ type: 'image', data: m[2], mimeType: m[1] });
	return { content, structuredContent: data };
}
