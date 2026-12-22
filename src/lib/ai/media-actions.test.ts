/// <reference types="bun" />
// Ações de mídia rodando sem navegador (mesmo motor da CLI, do MCP e da API local). Sem rede: os WASM vêm de node_modules.
import { beforeAll, describe, expect, test } from 'bun:test';
import { installRuntime } from '../../../cli/runtime.ts';
import { buildTable } from '../../../scripts/assets.ts';
import { ASSETS } from './assets.ts';
import { callAction } from './actions.ts';
import { decodeImage } from './media/image.ts';

type Result = Record<string, any>;
const call = async (name: string, input: unknown): Promise<Result> => {
	const r = await callAction(name, input);
	if (!r.ok) throw new Error(`${name}: ${r.error.message}`);
	return r.result as Result;
};
const fail = async (name: string, input: unknown) => {
	const r = await callAction(name, input);
	if (r.ok) throw new Error(name + ' deveria falhar');
	return r.error;
};
const bytes = (r: Result) => Uint8Array.from(atob(r.dataUrl.split(',')[1]), (c) => c.charCodeAt(0));
const pixels = async (r: Result) => (await decodeImage(bytes(r), 'x')).img;
const at = (img: { width: number; data: Uint8ClampedArray }, x: number, y: number) => [...img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)];
const near = (a: number[], b: number[], tol: number) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.slice(from, to));

// 80x40: metade esquerda vermelha, metade direita azul.
let sample = '';
beforeAll(async () => {
	installRuntime();
	sample = (await call('image_compose', { width: 80, height: 40, canvas: '#0000ff', layers: [{ type: 'shape', shape: 'rect', x: 0, y: 0, width: 40, height: 40, fill: '#ff0000' }] })).dataUrl;
});

test('tabela de assets confere com os pacotes instalados (senão: bun run assets)', async () => {
	expect(await buildTable()).toEqual(ASSETS);
});

describe('imagem', () => {
	for (const format of ['png', 'jpeg', 'webp', 'avif', 'gif', 'bmp', 'ico', 'tiff', 'svg', 'psd'] as const)
		test(`converte para ${format} e lê de volta com as mesmas cores`, async () => {
			const r = await call('image_convert', { image: sample, format, quality: 1 });
			expect(await call('image_info', { image: r.dataUrl })).toMatchObject({ format });
			const img = await pixels(r);
			// O ICO encaixa a imagem num quadrado; os outros mantêm 80x40.
			if (format !== 'ico') expect([img.width, img.height]).toEqual([80, 40]);
			const y = img.height >> 1;
			expect(near(at(img, Math.round(img.width * 0.2), y), [255, 0, 0, 255], 12)).toBe(true);
			expect(near(at(img, Math.round(img.width * 0.8), y), [0, 0, 255, 255], 12)).toBe(true);
		});
	test('PDF, redimensionamento e limite de tamanho', async () => {
		expect(ascii(bytes(await call('image_convert', { image: sample, format: 'pdf' })), 0, 5)).toBe('%PDF-');
		expect(await call('image_convert', { image: sample, width: 20 })).toMatchObject({ width: 20, height: 10 });
		const big = (await call('image_filter', { image: (await call('image_convert', { image: sample, width: 400, upscale: true })).dataUrl, filter: 'add-noise' })).dataUrl;
		const free = await call('image_convert', { image: big, format: 'jpeg', quality: 0.95 }), limited = await call('image_convert', { image: big, format: 'jpeg', quality: 0.95, maxKB: 15 });
		expect(limited.bytes).toBeLessThanOrEqual(15 * 1024);
		expect(free.bytes).toBeGreaterThan(limited.bytes);
	});
	test('lote vira um ZIP sem nomes repetidos', async () => {
		const r = await call('image_convert_batch', { images: [sample, sample], format: 'webp' });
		expect(ascii(bytes(r), 0, 2)).toBe('PK');
		expect(new Set(r.files.map((f: Result) => f.name)).size).toBe(2);
	});
	test('uma data URL solta em "images" não é cortada na vírgula', async () => {
		expect((await call('image_convert_batch', { images: sample, format: 'png' })).files).toHaveLength(1);
	});
	test('operações na ordem pedida', async () => {
		const crop = await pixels(await call('image_edit', { image: sample, operations: [{ op: 'flip', axis: 'horizontal' }, { op: 'crop', x: 0, y: 0, width: 10, height: 20 }] }));
		expect([crop.width, crop.height, ...at(crop, 5, 5)]).toEqual([10, 20, 0, 0, 255, 255]);
		const turned = await pixels(await call('image_edit', { image: sample, operations: [{ op: 'rotate', degrees: 90 }] }));
		expect([turned.width, turned.height, ...at(turned, 20, 10)]).toEqual([40, 80, 255, 0, 0, 255]);
		const pad = await pixels(await call('image_edit', { image: sample, operations: [{ op: 'pad', size: 5 }] }));
		expect([pad.width, at(pad, 1, 1)[3]]).toEqual([90, 0]);
		expect((await call('image_edit', { image: (await call('image_edit', { image: sample, operations: [{ op: 'pad', size: 5 }] })).dataUrl, operations: [{ op: 'trim' }] })).width).toBe(80);
	});
	test('todo filtro roda com os valores padrão', async () => {
		const { filters } = await call('image_filters_list', {});
		expect(filters.length).toBeGreaterThan(20);
		for (const f of filters) expect((await call('image_filter', { image: sample, filter: f.id })).width).toBeGreaterThan(0);
	});
	test('varinha remove só a cor clicada', async () => {
		const r = await call('image_select', { image: sample, x: 5, y: 5 }), img = await pixels(r);
		expect(r.selected).toBeCloseTo(0.5, 1);
		expect([at(img, 5, 5)[3], at(img, 70, 5)[3]]).toEqual([0, 255]);
	});
	test('erros dizem como corrigir', async () => {
		expect((await fail('image_convert', { image: 'foto.png' })).message).toMatch(/file|local|URL/i);
		expect((await fail('image_filter', { image: sample, filter: 'nope' })).message).toContain('gaussian-blur');
		expect((await fail('image_edit', { image: sample, operations: [{ op: 'zoom' }] })).message).toContain('crop');
		expect((await fail('image_info', { image: 'data:text/plain;base64,b2k=' })).code).not.toBe('not_found');
	});
});

describe('PDF e scanner', () => {
	test('uma página por imagem', async () => {
		const r = await call('pdf_create', { images: [sample, sample, sample], title: 'Teste' });
		expect(r.pages).toBe(3);
		expect(new TextDecoder('latin1').decode(bytes(r)).match(/\/Type\s*\/Page\b/g)).toHaveLength(3);
	});
	test('acha e recorta a folha', async () => {
		const photo = (await call('image_compose', { width: 400, height: 500, canvas: '#202020', layers: [{ type: 'shape', shape: 'rect', x: 60, y: 50, width: 280, height: 400, fill: '#fafafa' }] })).dataUrl;
		const r = await call('document_scan', { image: photo });
		expect(near([r.corners[0].x, r.corners[0].y, r.corners[2].x, r.corners[2].y], [0.15, 0.1, 0.85, 0.9], 0.02)).toBe(true);
		expect(Math.abs(r.height / r.width - 400 / 280)).toBeLessThan(0.05);
	});
});

describe('diagramas', () => {
	const nodes = [{ id: 'a', title: 'Site & <App>' }, { id: 'b', title: 'Banco', icon: 'postgresql' }], edges = [{ from: 'a', to: 'b', label: 'SQL', color: '#ff0000' }];
	test('SVG escapado, com seta na cor da linha', async () => {
		const svg = new TextDecoder().decode(bytes(await call('diagram_create', { nodes, edges })));
		expect(svg).toContain('Site &amp; &lt;App&gt;');
		expect(svg).toContain('fill="#ff0000"');
		expect(svg).not.toContain('context-stroke');
	});
	test('PNG, PDF, Mermaid e ida e volta do .gusmap', async () => {
		expect(ascii(bytes(await call('diagram_create', { nodes, edges, format: 'png' })), 1, 4)).toBe('PNG');
		expect(ascii(bytes(await call('diagram_create', { nodes, edges, format: 'pdf' })), 0, 5)).toBe('%PDF-');
		const { diagram } = await call('diagram_create', { nodes, edges, format: 'gusmap' });
		expect(await call('diagram_create', { diagram, format: 'mermaid' })).toMatchObject({ nodes: 2, edges: 1 });
	});
	test('mapa mental por texto e todos os modelos', async () => {
		expect(await call('diagram_create', { outline: 'Raiz\n  A\n  B\n    C' })).toMatchObject({ nodes: 4, edges: 3 });
		for (const t of (await call('diagram_options', {})).templates) expect((await call('diagram_create', { template: t.name })).nodes, t.name).toBeGreaterThanOrEqual(/branco/i.test(t.name) ? 0 : 2);
	});
	test('conexão para bloco inexistente', async () => {
		expect((await fail('diagram_create', { nodes, edges: [{ from: 'a', to: 'z' }] })).message).toContain('z');
	});
});

describe('motion', () => {
	const scene = { width: 64, height: 48, seconds: 0.2, sceneFps: 10, canvas: '#000000', layers: [{ kind: 'shape', shape: 'rect', x: 32, y: 24, width: 64, height: 48, fill: '#ff0000' }] };
	const magic: Record<string, (b: Uint8Array) => boolean> = {
		lottie: (b) => ascii(b, 0, 2) === 'PK', gif: (b) => ascii(b, 0, 6) === 'GIF89a', mp4: (b) => ascii(b, 4, 8) === 'ftyp',
		webm: (b) => b[0] === 0x1a && b[1] === 0x45, 'png-sequence': (b) => ascii(b, 0, 2) === 'PK'
	};
	for (const [format, check] of Object.entries(magic)) test('exporta ' + format, async () => expect(check(bytes(await call('motion_create', { ...scene, format })))).toBe(true));
	test('quadro PNG e troca de cor no Lottie', async () => {
		expect(near(at(await pixels(await call('motion_create', { ...scene, format: 'png' })), 32, 24), [255, 0, 0, 255], 2)).toBe(true);
		const { lottie } = await call('motion_create', scene);
		expect((await call('lottie_info', { lottie })).colors.length).toBeGreaterThan(0);
		const blue = await call('lottie_edit', { lottie, edits: [{ op: 'color', from: '#ff0000', to: '#0000ff' }], format: 'png' });
		expect(near(at(await pixels(blue), 32, 24), [0, 0, 255, 255], 2)).toBe(true);
	});
	test('todos os modelos e presets', async () => {
		const { presets, templates } = await call('motion_options', {});
		for (const template of templates) expect((await call('motion_create', { template })).layers).toBeGreaterThan(0);
		for (const p of presets) {
			const kind = p.layerKinds.includes('shape') ? { kind: 'shape', shape: 'rect', width: 50, height: 50 } : { kind: 'text', text: 'Oi' };
			await call('motion_create', { width: 200, height: 100, seconds: 1, layers: [{ ...kind, animations: [p.id] }] });
		}
	}, 30_000);
});

describe('texto', () => {
	test('CEP, regex, URL e Markdown', async () => {
		expect((await call('cep_generate', { count: 3 })).ceps).toHaveLength(3);
		expect((await fail('cep_lookup', { cep: '123' })).message).toContain('8');
		expect((await call('regex_explain', { pattern: '(\\d+)' })).tokens.length).toBeGreaterThan(1);
		expect((await call('regex_explain', { pattern: '(' })).valid).toBe(false);
		expect((await call('regex_library', {})).groups.length).toBeGreaterThan(1);
		expect((await call('url_build', { url: 'https://example.com/?a=1&c=3', params: { b: ['x', 'y'], a: null } })).url).toBe('https://example.com/?c=3&b=x&b=y');
		expect((await call('markdown_render', { markdown: '**oi**' })).html).toContain('<strong>oi</strong>');
	});
});
