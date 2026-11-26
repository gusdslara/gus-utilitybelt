import app from '../i18n/messages/app.ts';
import type { ToolId } from '../tools/registry.ts';

const slugs: Record<ToolId, string> = {
	senhas: 'gerador-de-senhas', hmac: 'gerador-hmac', uuid: 'gerador-uuid', cron: 'gerador-cron',
	jwt: 'decodificador-jwt', encode: 'encode-decode-universal', hash: 'gerador-de-hashes',
	timestamp: 'conversor-de-timestamp', 'url-query': 'parser-de-url',
	regex: 'testador-de-regex', lorem: 'gerador-lorem-ipsum', 'fake-data': 'gerador-de-dados-ficticios', qr: 'gerador-qr-code',
	barcode: 'gerador-de-codigo-de-barras', whatsapp: 'gerador-de-link-whatsapp',
	'wa-hmac': 'assinatura-webhook-whatsapp', wamid: 'decodificador-wamid', cep: 'consulta-cep', 'cpf-cnpj': 'gerador-de-cpf'
};

export type Utility = { slug: string; title: string; description: string; tool?: ToolId };
export const utilities: Utility[] = [
	{ slug: 'ferramentas-dev', title: 'Ferramentas para desenvolvedores', description: 'Teste expressões regulares, gere UUIDs e monte expressões cron. Escolha uma ferramenta para trabalhar direto no navegador.' },
	{ slug: 'mapa-mental-local', title: 'Mapa mental local', description: 'Organize ideias em tópicos, conecte os ramos e exporte o mapa mental. O editor guarda seus projetos no navegador.' },
	{ slug: 'editor-de-codigo-local', title: 'Editor de código local', description: 'Abra e edite arquivos de texto e código diretamente no navegador.' },
	{ slug: 'historico-da-area-de-transferencia', title: 'Histórico da área de transferência', description: 'Consulte os itens copiados no Gus Utility Belt e reutilize o conteúdo no navegador.' },
	{ slug: 'console-de-api', title: 'Console de API e IA', description: 'Explore as ações do Gus Utility Belt e execute ferramentas pela interface de automação.' },
	...Object.entries(app.pt.tools).map(([key, copy]) => {
		const tool = key as ToolId;
		return { ...copy, tool, slug: slugs[tool], ...(tool === 'cpf-cnpj' ? {
			title: 'Gerador de CPF e CNPJ', description: 'Gere CPFs e CNPJs para testes, com ou sem máscara, e valide os dígitos verificadores no navegador.'
		} : {}) };
	})
];
export const directory = [...utilities,
	{ slug: 'conversor-de-imagens', title: 'Conversor de imagens em massa' },
	{ slug: 'png-para-ico', title: 'Converter PNG para ICO' },
	{ slug: 'editor-de-imagens-online', title: 'Editor de imagens' },
	{ slug: 'visualizador-lottie', title: 'Visualizador Lottie' }
];
