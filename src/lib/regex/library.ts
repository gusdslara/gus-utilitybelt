type Inputs = { matches: readonly [string, ...string[]]; misses: readonly string[] };

function example(pattern: string, flags: string, replacement: string, { matches, misses }: Inputs, text = matches[0]) {
	return {
		pattern, flags, replacement, text,
		cases: [
			...matches.map((text) => ({ text, expected: true })),
			...misses.map((text) => ({ text, expected: false }))
		]
	};
}

// Match one message at a time so a reply inside a longer message cannot trigger an action.
function reply(pattern: string, replacement: string, inputs: Inputs, allowQuestion = false) {
	const punctuation = allowQuestion ? '[.!?]?' : '[.!]?';
	return example(String.raw`^\s*(?:${pattern})${punctuation}\s*$`, 'iu', replacement, inputs);
}

const yes = 'sim(?:,? (?:por favor|pode ser|pode confirmar|pode prosseguir))?|pode ser|confirmo|confirmado';
const no = 'n[ãa]o(?:,? (?:obrigad[oa]|por favor))?|negativo|n[ãa]o quero|n[ãa]o aceito';
const later = 'talvez|ainda n[ãa]o sei|vou pensar|mais tarde|agora n[ãa]o';

export const exampleCatalog = {
	messages: {
		yes: reply(yes, 'SIM', {
			matches: ['Sim!', '  SIM, por favor. ', 'Sim, pode prosseguir', 'confirmo'],
			misses: ['assim que der', 'não', 'sim?', 'sim, mas prefiro amanhã', 'sim\nmas não hoje']
		}),
		no: reply(no, 'NAO', {
			matches: ['Não, obrigado!', 'NAO', 'não quero', 'negativo.'],
			misses: ['ainda não sei', 'não só isso', 'não?', 'sim']
		}),
		later: reply(later, 'DEPOIS', {
			matches: ['Agora não.', 'Talvez', 'Vou pensar', 'Ainda nao sei'],
			misses: ['sim', 'não', 'talvez eu confirme amanhã']
		}),
		yesNo: reply(`(?<yes>${yes})|(?<no>${no})|(?<later>${later})`, 'SIM=$<yes> NAO=$<no> DEPOIS=$<later>', {
			matches: ['Sim, pode confirmar!', 'Não, obrigada.', 'Ainda não sei', 'Mais tarde'],
			misses: ['sim, mas não agora', 'assim', 'pode?', 'não acho']
		}),
		human: reply('atendente|falar com (?:uma? )?(?:atendente|pessoa)|(?:quero|preciso) falar com (?:uma? )?(?:atendente|pessoa)', 'ATENDENTE', {
			matches: ['Quero falar com uma pessoa.', 'Atendente!', 'Falar com um atendente'],
			misses: ['Não quero falar com atendente', 'O atendente já respondeu', 'atendimento']
		}, true),
		stop: reply('stop|sair|parar|(?:quero )?(?:cancelar (?:a )?inscri[çc][ãa]o|parar de receber mensagens)|n[ãa]o quero (?:mais )?receber mensagens', 'SAIR', {
			matches: ['STOP', 'Sair!', 'Não quero mais receber mensagens.', 'Cancelar inscrição'],
			misses: ['cancelar pedido', 'cancelar', 'como faço para sair?', 'não quero sair']
		}),
		menu: reply(String.raw`(?:op[çc][ãa]o\s+)?(?<option>[1-5])`, '$<option>', {
			matches: ['2', 'Opção 4', ' OPCAO 1 '],
			misses: ['12', '0', '6', '2 ou 3', 'opção 2?']
		}),
		ack: reply('ok(?:ay)?|entendi|certo|recebido|obrigad[oa]', 'RECEBIDO', {
			matches: ['OK!', 'Entendi.', 'Obrigada', 'Recebido'],
			misses: ['ok, mas tenho uma dúvida', 'não entendi', 'o arquivo foi recebido']
		}),
		help: reply('ajuda|socorro|preciso de ajuda|pode(?:m)? me ajudar|como funciona', 'AJUDA', {
			matches: ['Preciso de ajuda.', 'Pode me ajudar?', 'Como funciona?'],
			misses: ['obrigado pela ajuda', 'não preciso de ajuda', 'ajudante']
		}, true)
	},
	automation: {
		email: example(String.raw`^[^\s@]+@(?<domain>[^\s@]+\.[^\s@]+)$`, 'gim', '•••@$<domain>', {
			matches: ['dev@example.com', 'ops@example.org'], misses: ['invalid@']
		}, 'dev@example.com\nops@example.org\ninvalid@'),
		phone: example(String.raw`^\s*(?:\+55[ \t]?)?(?:\([1-9]\d\)|[1-9]\d)[ \t]?(?<number>9\d{4}-?\d{4}|[2-5]\d{3}-?\d{4})\s*$`, 'u', '$<number>', {
			matches: ['+55 (11) 91234-5678', '(65) 3456-7890', '11912345678'],
			misses: ['(01) 91234-5678', '(11) 1234', 'ligue 11912345678']
		}),
		cpf: example(String.raw`^(?:\d{3}\.\d{3}\.\d{3}-\d{2}|\d{11})$`, 'gm', '[CPF]', {
			matches: ['123.456.789-00', '12345678900'], misses: ['123.456', '123.456789-00']
		}, '123.456.789-00\n12345678900\n123.456'),
		ticket: example(String.raw`(?<![\p{L}\p{N}_-])(?:TKT|CHAMADO)-(?<id>\d{4,8})(?![\p{L}\p{N}_-])`, 'giu', '$<id>', {
			matches: ['Consulte TKT-1024.', 'Chamado-987654 está aberto.'],
			misses: ['ATKT-1024', 'TKT-1024X', 'TKT-123']
		}, 'Chamado-987654 está aberto.\nConsulte TKT-1024.\nATKT-9999'),
		order: example(String.raw`(?<![\p{L}\p{N}_])pedido[ \t]+(?:n[º°.]?[ \t]*)?#?(?<id>\d{4,10})(?![\p{L}\p{N}_])`, 'giu', '$<id>', {
			matches: ['Seu pedido #12345 foi enviado.', 'Pedido nº 987654'],
			misses: ['#12345', 'pedido 12', 'pedido #12345ABC']
		}, 'Seu pedido #12345 foi enviado.\nPedido nº 987654\nApenas #12345.'),
		brl: example(String.raw`R\$[ \t\u00A0]*(?<amount>(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2})(?!\d|[.,]\d)`, 'gu', '$<amount>', {
			matches: ['Total R$ 1.249,90', 'R$\u00a049,00.', 'R$1249,90'],
			misses: ['$ 49.00', 'R$ 12,345', 'R$ 20.00']
		}, 'Total R$ 1.249,90\nDesconto R$ 49,00\nUSD 20.00'),
		time: example(String.raw`\b(?<hour>[01]\d|2[0-3]):(?<minute>[0-5]\d)\b`, 'gu', '$<hour>h$<minute>', {
			matches: ['Reunião às 09:30.', '23:59'], misses: ['24:00', '09:70', '109:30']
		}, 'Reunião às 09:30.\nPrazo 23:59.\nInválido 24:00.'),
		hashtag: example(String.raw`(?<![\p{L}\p{N}_])#(?<tag>[\p{L}_][\p{L}\p{M}\p{N}_]*)`, 'gu', '$<tag>', {
			matches: ['Olá #automação', '#release_2'], misses: ['pedido #1234', 'item#colado']
		}, '#automação #release_2\nPedido #1234')
	},
	dev: {
		date: example(String.raw`(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})`, 'gu', '$<day>/$<month>/$<year>', {
			matches: ['2026-11-24', '2025-03-01'], misses: ['24/11/2026']
		}, '2026-11-24\n2025-03-01\n24/11/2026'),
		url: example(String.raw`^https?://[^\s/]+(?:/[^\s]*)?$`, 'gim', '[URL]', {
			matches: ['https://example.com/docs', 'http://example.org'], misses: ['ftp://example.com']
		}, 'https://example.com/docs\nhttp://example.org\nftp://example.com'),
		color: example(String.raw`^#(?:[0-9a-f]{3}|[0-9a-f]{6})$`, 'gim', '[HEX]', {
			matches: ['#dd206b', '#ABCDEF', '#7cf'], misses: ['#xyz']
		}, '#dd206b\n#7cf\n#ABCDEF\n#xyz'),
		words: example(String.raw`\p{L}+(?:-\p{L}+)*`, 'gu', '[$&]', {
			matches: ['café-com-leite', '日本語'], misses: ['123']
		}, 'ação · café-com-leite · 日本語 · 123'),
		uuid: example(String.raw`^[a-f0-9]{8}-[a-f0-9]{4}-(?<version>[47])[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$`, 'gim', '[UUID v$<version>]', {
			matches: ['550e8400-e29b-41d4-a716-446655440000', '0190abba-6e28-7c55-8ad1-629877f1ef20'],
			misses: ['550e8400-e29b-31d4-a716-446655440000', '550e8400-e29b-41d4-c716-446655440000']
		}, '550e8400-e29b-41d4-a716-446655440000\n0190abba-6e28-7c55-8ad1-629877f1ef20'),
		ipv4: example(String.raw`^(?:(?:25[0-5]|2[0-4]\d|1\d{2}|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d{2}|[1-9]?\d)$`, 'gm', '[IPv4]', {
			matches: ['192.0.2.10', '255.255.255.255', '0.0.0.0'],
			misses: ['256.0.0.1', '192.168.001.1', '2001:db8::1']
		}, '192.0.2.10\n255.255.255.255\n256.0.0.1'),
		slug: example(String.raw`^[a-z0-9]+(?:-[a-z0-9]+)*$`, 'gm', '[SLUG]', {
			matches: ['meu-projeto-2', 'release'], misses: ['Meu projeto', 'dois--hifens', '-prefixo']
		}, 'meu-projeto-2\nrelease\nMeu projeto'),
		version: example(String.raw`^v?(?<major>0|[1-9]\d*)\.(?<minor>0|[1-9]\d*)\.(?<patch>0|[1-9]\d*)$`, 'gm', '$<major>.$<minor>.$<patch>', {
			matches: ['v2.14.0', '0.1.3'], misses: ['v2.14', '02.14.0', '1.0.0-beta']
		}, 'v2.14.0\n0.1.3\n1.0.0-beta'),
		logs: example(String.raw`^(?<level>TRACE|DEBUG|INFO|WARN|ERROR|FATAL)[ \t]+(?<message>[^\r\n]+)$`, 'gm', '[$<level>] $<message>', {
			matches: ['INFO Server started', 'ERROR Request failed'],
			misses: ['Something is INFO here', 'ERROR']
		}, 'INFO Server started\nWARN Retrying job\nERROR Request failed\nOther line')
	}
};

export type ExampleGroup = keyof typeof exampleCatalog;
type ExampleId = { [K in ExampleGroup]: keyof typeof exampleCatalog[K] }[ExampleGroup];
export const exampleGroups = (Object.keys(exampleCatalog) as ExampleGroup[]).map((key) => ({
	key,
	entries: Object.entries(exampleCatalog[key]).map(([id, value]) => ({ id: id as ExampleId, value, group: key }))
}));

export const defaultExample = exampleCatalog.dev.date;

export const reference = [
	['digit', '\\d'], ['word', '\\w'], ['space', '\\s'], ['property', '\\p{L}'],
	['any', '.'], ['set', '[a-z]'], ['negated', '[^0-9]'], ['start', '^'], ['end', '$'], ['boundary', '\\b'],
	['optional', '?'], ['zeroMore', '*'], ['oneMore', '+'], ['range', '{2,4}'], ['lazy', '+?'],
	['capture', '(…)'], ['named', '(?<name>…)'], ['noncapture', '(?:…)'], ['alternative', 'a|b'],
	['ahead', '(?=…)'], ['notAhead', '(?!…)'], ['behind', '(?<=…)'], ['notBehind', '(?<!…)'], ['backref', '\\1'],
	['escape', '\\.']
] as const;
export type ReferenceKey = (typeof reference)[number][0];
