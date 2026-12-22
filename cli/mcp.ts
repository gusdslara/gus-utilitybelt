#!/usr/bin/env bun
// Servidor MCP (stdio): expõe as ações do site para IAs no PC (Claude Desktop/Code, VS Code Copilot, Cursor, Gemini CLI…).
// Tudo roda localmente. Uso: `bun run mcp` no repositório ou `node ub.mjs mcp` com o arquivo baixado do site.
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { API_VERSION } from '../src/lib/ai/actions.ts';
import { createMcpServer, localActions } from './mcp-server.ts';
import { files, installRuntime } from './runtime.ts';

export async function startMcp() {
	installRuntime();
	// O stdout é o canal do protocolo: qualquer log de biblioteca vai para o stderr.
	console.log = console.info = console.debug = console.error;
	await createMcpServer({ files }).connect(new StdioServerTransport());
	console.error(`gus-utilitybelt MCP ${API_VERSION} pronto (stdio, ${localActions().length} ferramentas)`);
}

declare const __UB_ORIGIN__: string | undefined;
if (typeof __UB_ORIGIN__ === 'undefined' && import.meta.main) await startMcp();
