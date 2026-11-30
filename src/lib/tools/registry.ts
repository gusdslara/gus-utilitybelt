// Registro único de apps/ferramentas. A dock, as abas e o diretório leem daqui.
// Nomes e descrições ficam no i18n: app.categories.<id> e app.tools.<id>.{title,description}.
import { t } from '#lib/i18n/index.svelte.ts';

export type ToolId =
	| 'senhas' | 'hmac' | 'hash' | 'jwt'
	| 'uuid' | 'regex' | 'encode'
	| 'timestamp' | 'cron' | 'url-query'
	| 'fake-data' | 'lorem' | 'qr' | 'barcode'
	| 'whatsapp' | 'wa-hmac' | 'wamid'
	| 'cpf-cnpj' | 'cep';

export type CategoryId = 'editor' | 'seguranca' | 'dev' | 'sistema' | 'conteudo' | 'whatsapp' | 'documentos';
export type Category = { id: Exclude<CategoryId, 'editor'>; tools: ToolId[] };

export const categories: Category[] = [
	{ id: 'seguranca', tools: ['senhas', 'hmac', 'jwt', 'hash'] },
	{ id: 'dev', tools: ['regex', 'uuid', 'encode'] },
	{ id: 'sistema', tools: ['timestamp', 'cron', 'url-query'] },
	{ id: 'conteudo', tools: ['lorem', 'fake-data', 'cpf-cnpj', 'cep', 'qr', 'barcode'] },
	{ id: 'whatsapp', tools: ['whatsapp', 'wa-hmac', 'wamid'] }
];

export const categoryLabel = (id: Category['id']) => t(`app.categories.${id}`);
export const toolTitle = (id: ToolId) => t(`app.tools.${id}.title`);
export const toolDescription = (id: ToolId) => t(`app.tools.${id}.description`);
