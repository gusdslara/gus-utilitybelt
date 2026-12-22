// Ações de imagem, PDF, diagrama, motion, CEP e apoio de regex/URL. Tudo roda na máquina de quem chama;
// o código pesado entra por import dinâmico e os WASM só são baixados no primeiro uso.
import { ActionError, define, obj, type Action, type ActionContext, type JsonSchema } from './schema.ts';
import { SOURCE_HELP, fileResult, outputProps, readSource, type OutputOptions } from './files.ts';
import type { OutId } from '../image/convert-pure.ts';

const FORMATS = ['png', 'jpeg', 'webp', 'avif', 'gif', 'bmp', 'ico', 'tiff', 'pdf', 'svg', 'psd'] as const;
const source = (what = 'Image'): JsonSchema => ({ type: 'string', description: `${what}: ${SOURCE_HELP}.` });
const INPUT_FORMATS = 'JPG, PNG, WebP, AVIF, GIF (first frame), BMP, ICO, SVG, HEIC, TIFF, PSD';
const encodeProps = {
	format: { type: 'string', enum: FORMATS, default: 'png', description: 'Output format.' },
	quality: { type: 'number', minimum: 0.05, maximum: 1, default: 0.85, description: 'Quality for lossy formats (jpeg, webp, avif, pdf).' },
	background: { type: 'string', default: '#ffffff', description: 'Hex color behind transparent areas in formats without alpha (jpeg, pdf).' },
	...outputProps
} satisfies Record<string, JsonSchema>;
type EncodeInput = { format: OutId; quality: number; background: string } & OutputOptions;

const engine = () => import('./media/image.ts');
type Rgba = import('./media/image.ts').Rgba;

async function open(src: string, ctx: ActionContext, opts?: { svgWidth?: number }) {
	const { bytes, name } = await readSource(src, ctx);
	return { ...(await (await engine()).decodeImage(bytes, name, opts)), name, size: bytes.length };
}
async function save(img: Rgba, o: EncodeInput, ctx: ActionContext, name: string, extra: object = {}, more: object = {}) {
	const m = await engine();
	const bytes = await m.encodeImage(img, o.format, { ...o, ...more, name });
	return fileResult(ctx, bytes, { name: (name.replace(/\.[^.]+$/, '') || 'image') + '.' + m.extOf(o.format), mime: m.mimeOf(o.format) }, o, { ...extra, format: o.format, width: img.width, height: img.height });
}

const RESIZE = {
	percent: { type: 'number', minimum: 0.1, maximum: 1000, description: 'Resize by percentage.' },
	width: { type: 'integer', minimum: 1, maximum: 16384, description: 'Target width in px. With only one side given, keeps the aspect ratio.' },
	height: { type: 'integer', minimum: 1, maximum: 16384, description: 'Target height in px.' },
	fit: { type: 'string', enum: ['inside', 'exact'], default: 'inside', description: 'With width and height: "inside" keeps the aspect ratio inside the box; "exact" stretches.' },
	upscale: { type: 'boolean', default: false, description: 'Allow enlarging with fit "inside".' }
} satisfies Record<string, JsonSchema>;
type ResizeInput = { percent?: number; width?: number; height?: number; fit: 'inside' | 'exact'; upscale: boolean };

async function applyResize(img: Rgba, r: ResizeInput) {
	const { targetSize } = await import('../image/convert-pure.ts');
	const [w, h] = [r.width ?? 0, r.height ?? 0];
	const t = targetSize(img.width, img.height, r.percent ? { mode: 'percent', value: r.percent } : !w && !h ? { mode: 'none' } : r.fit === 'exact' || !w || !h ? { mode: 'exact', width: w, height: h } : { mode: 'fit', width: w, height: h, upscale: r.upscale });
	return (await engine()).resize(img, t.width, t.height);
}

type ConvertInput = EncodeInput & ResizeInput & { maxKB?: number; icoSizes?: number[]; svgColors: number; pdfPage: 'image' | 'a4' | 'letter' };
const convertProps = {
	...encodeProps, ...RESIZE,
	maxKB: { type: 'number', minimum: 1, description: 'Target file size in KB (jpeg, webp, avif): lowers quality until it fits.' },
	icoSizes: { type: 'array', items: { type: 'integer', minimum: 1, maximum: 256 }, default: [16, 32, 48, 64, 128, 256], description: 'Sizes inside the .ico file.' },
	svgColors: { type: 'integer', minimum: 2, maximum: 64, default: 16, description: 'Palette size when tracing to SVG.' },
	pdfPage: { type: 'string', enum: ['image', 'a4', 'letter'], default: 'image', description: 'PDF page size.' }
} satisfies Record<string, JsonSchema>;

/** Validação dos objetos dentro de listas (o schema público só confere o primeiro nível). */
function record(v: unknown, at: string, keys: string[]): Record<string, unknown> {
	if (!v || typeof v !== 'object' || Array.isArray(v)) throw new ActionError(`${at} must be an object.`, 'invalid_input');
	const extra = Object.keys(v).filter((k) => !keys.includes(k));
	if (extra.length) throw new ActionError(`${at}: unknown ${extra.join(', ')}. Valid: ${keys.join(', ')}.`, 'invalid_input');
	return v as Record<string, unknown>;
}

async function filterParams(id: string, given: Record<string, unknown>) {
	const { filterById, FILTERS, defaultParams } = await import('../image/filters.ts');
	const def = filterById(id);
	if (!def) throw new ActionError(`Unknown filter "${id}". Valid: ${FILTERS.map((f) => f.id).join(', ')}.`, 'invalid_input');
	const out = defaultParams(def);
	for (const [k, v] of Object.entries(given)) {
		const p = def.params.find((x) => x.key === k);
		if (!p) throw new ActionError(`Filter ${id}: unknown param "${k}". Valid: ${def.params.map((x) => x.key).join(', ') || '(none)'}.`, 'invalid_input');
		const ok = p.type === 'range' ? typeof v === 'number' && v >= p.min && v <= p.max : p.type === 'bool' ? typeof v === 'boolean' : p.type === 'select' ? p.options.includes(v as string) : typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
		if (!ok) throw new ActionError(`Filter ${id}: invalid "${k}". Expected ${p.type === 'range' ? `${p.min}..${p.max}` : p.type === 'select' ? p.options.join('|') : p.type === 'bool' ? 'true|false' : '#rrggbb'}.`, 'invalid_input');
		out[k] = v as number | string | boolean;
	}
	return out;
}

const imageActions: Action[] = [
	define<{ image: string }>({
		name: 'image_info', title: 'Informações da imagem', category: 'imagem', readOnly: true,
		description: `Read format, size in pixels, transparency and file size of an image. Accepts ${INPUT_FORMATS}.`,
		input: obj({ image: source() }, ['image']),
		async run({ image }, ctx) {
			const { hasAlpha } = await import('../image/io.ts');
			const { img, kind, size } = await open(image, ctx);
			return { format: kind, width: img.width, height: img.height, transparent: hasAlpha(img), bytes: size };
		}
	}),
	define<ConvertInput & { image: string }>({
		name: 'image_convert', title: 'Converter, comprimir e redimensionar imagem', category: 'imagem', readOnly: true,
		description: `Convert, compress and resize an image. Input: ${INPUT_FORMATS}. Output: ${FORMATS.join(', ')} (ico = multi-size favicon, svg = vector tracing). EXIF orientation is applied and metadata is removed.`,
		input: obj({ image: source(), ...convertProps }, ['image']),
		examples: [{ image: 'photo.png', format: 'webp', quality: 0.8, width: 1200, output: 'photo.webp' } as never],
		async run(o, ctx) {
			const { img, kind, name } = await open(o.image, ctx, { svgWidth: o.width });
			return save(await applyResize(img, o), o, ctx, name, { sourceFormat: kind, sourceWidth: img.width, sourceHeight: img.height }, o);
		}
	}),
	define<ConvertInput & { images: string[] }>({
		name: 'image_convert_batch', title: 'Converter várias imagens (ZIP)', category: 'imagem', readOnly: true,
		description: 'Convert, compress and resize many images with the same options. Returns one ZIP with all results.',
		input: obj({ images: { type: 'array', items: source(), description: 'List of images.' }, ...convertProps }, ['images']),
		async run(o, ctx) {
			if (!o.images.length) throw new ActionError('"images" is empty.', 'invalid_input');
			const m = await engine();
			const { dedupeName, zipSync } = await import('../image/convert-pure.ts');
			const taken = new Set<string>(), files: { name: string; data: Uint8Array }[] = [];
			for (const [i, src] of o.images.entries()) {
				const { img, name } = await open(src, ctx, { svgWidth: o.width });
				const base = name.replace(/\.[^.]+$/, '') || `image-${i + 1}`;
				files.push({ name: dedupeName(`${base}.${m.extOf(o.format)}`, taken), data: await m.encodeImage(await applyResize(img, o), o.format, { ...o, name: base }) });
			}
			return fileResult(ctx, zipSync(files), { name: 'images.zip', mime: 'application/zip' }, o, { files: files.map((f) => ({ name: f.name, bytes: f.data.length })) });
		}
	}),
	define<EncodeInput & { image: string; operations: unknown[] }>({
		name: 'image_edit', title: 'Recortar, girar e espelhar imagem', category: 'imagem', readOnly: true,
		description: 'Apply geometric operations in order. Each item of "operations" is one of: {op:"crop",x,y,width,height}, {op:"trim"} (removes empty borders), {op:"rotate",degrees}, {op:"flip",axis:"horizontal"|"vertical"}, {op:"resize",width,height}, {op:"pad",size,color} (color optional: transparent).',
		input: obj({ image: source(), operations: { type: 'array', items: { type: 'object' }, description: 'Operations applied in order.' }, ...encodeProps }, ['image', 'operations']),
		examples: [{ image: 'photo.png', operations: [{ op: 'crop', x: 10, y: 10, width: 200, height: 100 }, { op: 'rotate', degrees: 90 }] } as never],
		async run(o, ctx) {
			const m = await engine();
			const src = await open(o.image, ctx);
			let img = src.img;
			for (const [i, raw] of o.operations.entries()) {
				const at = `operations[${i}]`;
				const op = record(raw, at, ['op', 'x', 'y', 'width', 'height', 'degrees', 'axis', 'size', 'color']);
				const n = (k: string, d?: number) => {
					const v = op[k] ?? d;
					if (typeof v !== 'number' || !Number.isFinite(v)) throw new ActionError(`${at}.${k} must be a number.`, 'invalid_input');
					return k === 'degrees' ? v : Math.round(v);
				};
				if (op.op === 'crop') img = m.crop(img, n('x', 0), n('y', 0), n('width'), n('height'));
				else if (op.op === 'trim') {
					const b = m.contentBox(img);
					if (b) img = m.crop(img, b.x, b.y, b.width, b.height);
				} else if (op.op === 'rotate') img = m.rotate(img, n('degrees'));
				else if (op.op === 'flip') {
					if (op.axis !== 'horizontal' && op.axis !== 'vertical') throw new ActionError(`${at}.axis must be horizontal or vertical.`, 'invalid_input');
					img = m.flip(img, op.axis);
				} else if (op.op === 'resize') img = await applyResize(img, { width: op.width === undefined ? undefined : n('width'), height: op.height === undefined ? undefined : n('height'), fit: 'exact', upscale: true });
				else if (op.op === 'pad') {
					const s = n('size');
					img = m.crop(img, -s, -s, img.width + 2 * s, img.height + 2 * s);
					if (op.color) img = m.flatten(img, String(op.color));
				} else throw new ActionError(`${at}.op must be crop, trim, rotate, flip, resize or pad.`, 'invalid_input');
			}
			return save(img, o, ctx, src.name);
		}
	}),
	define({
		name: 'image_filters_list', title: 'Listar filtros de imagem', category: 'imagem', readOnly: true,
		description: 'List every image filter (adjustments, blur, sharpen, noise, stylize, distort, artistic) with its parameters, ranges and defaults, for use in image_filter.',
		input: obj({}),
		run: async () => ({ filters: (await import('../image/filters.ts')).FILTERS.map(({ id, group, params }) => ({ id, group, params })) })
	}),
	define<EncodeInput & { image: string; filter?: string; params: Record<string, unknown>; filters?: unknown[] }>({
		name: 'image_filter', title: 'Aplicar filtro na imagem', category: 'imagem', readOnly: true,
		description: 'Apply one filter ("filter" + "params") or several in order ("filters": [{filter, params}]). Omitted params use defaults. Call image_filters_list for ids and ranges.',
		input: obj({
			image: source(), filter: { type: 'string', description: 'Filter id, e.g. "gaussian-blur".' }, params: { type: 'object', default: {}, description: 'Filter parameters.' },
			filters: { type: 'array', items: { type: 'object' }, description: 'Several filters, applied in order.' }, ...encodeProps
		}, ['image']),
		examples: [{ image: 'photo.jpg', filter: 'gaussian-blur', params: { radius: 6 } } as never],
		async run(o, ctx) {
			const list = o.filters?.map((f, i) => record(f, `filters[${i}]`, ['filter', 'params'])) ?? (o.filter ? [{ filter: o.filter, params: o.params }] : []);
			if (!list.length) throw new ActionError('Provide "filter" or "filters".', 'invalid_input');
			const steps = [];
			for (const f of list) steps.push({ id: String(f.filter), params: await filterParams(String(f.filter), (f.params ?? {}) as Record<string, unknown>) });
			const { applyFilter } = await import('../image/filters-impl.ts');
			const src = await open(o.image, ctx);
			return save(steps.reduce((img, s) => applyFilter(s.id, img, s.params), src.img), o, ctx, src.name, { applied: steps });
		}
	}),
	define<EncodeInput & { width: number; height: number; canvas?: string; layers: unknown[] }>({
		name: 'image_compose', title: 'Montar imagem em camadas', category: 'imagem', readOnly: true,
		description: 'Create an image from layers (first = bottom). Common keys: x, y, width, height, rotation, opacity, blend, effects {shadow|glow|outline|extrude}. image: {type:"image",src,fit}. text: {type:"text",text,size,weight,fill,align,stroke,strokeWidth}; without width, x is the alignment anchor. shape: {type:"shape",shape:rect|roundrect|ellipse|line|arrow|triangle|polygon|star|heart|speech,fill,stroke,radius,sides}. fill accepts a color or {kind:"linear",angle,stops:[{offset,color}]}. format "svg" returns real vectors.',
		input: obj({
			width: { type: 'integer', minimum: 1, maximum: 8192, description: 'Canvas width.' }, height: { type: 'integer', minimum: 1, maximum: 8192, description: 'Canvas height.' },
			canvas: { type: 'string', description: 'Canvas color. Default: transparent.' }, layers: { type: 'array', items: { type: 'object' }, description: 'Layers, bottom to top.' }, ...encodeProps
		}, ['width', 'height', 'layers']),
		examples: [{ width: 1200, height: 630, canvas: '#101828', layers: [{ type: 'text', text: 'Hello', x: 600, y: 270, size: 96, weight: 700, align: 'center', fill: '#ffffff' }] } as never],
		async run(o, ctx) {
			const { composeSvg } = await import('./media/compose.ts');
			const svg = await composeSvg(o.width, o.height, o.canvas, o.layers as never, ctx);
			if (o.format === 'svg') return fileResult(ctx, new TextEncoder().encode(svg), { name: 'image.svg', mime: 'image/svg+xml' }, o, { format: 'svg', width: o.width, height: o.height });
			return save(await (await engine()).renderSvg(svg), o, ctx, 'image');
		}
	}),
	define<EncodeInput & { image: string; x: number; y: number; action: 'remove' | 'keep' | 'mask'; algorithm: string; metric: string; tolerance: number }>({
		name: 'image_select', title: 'Varinha mágica', category: 'imagem', readOnly: true,
		description: 'Magic wand: select the area with a color similar to pixel (x, y) and remove it (transparent), keep only it, or return a black/white mask. Good for plain backgrounds.',
		input: obj({
			image: source(), x: { type: 'integer', minimum: 0, description: 'Pixel x.' }, y: { type: 'integer', minimum: 0, description: 'Pixel y.' },
			action: { type: 'string', enum: ['remove', 'keep', 'mask'], default: 'remove', description: 'What to do with the selection.' },
			algorithm: { type: 'string', enum: ['flood', 'flood8', 'global', 'edge', 'cluster'], default: 'flood', description: 'flood = connected area; global = whole image; edge = stops at edges; cluster = color groups.' },
			metric: { type: 'string', enum: ['rgb', 'rgba', 'lab', 'hue', 'luma', 'max'], default: 'rgb', description: 'Color distance.' },
			tolerance: { type: 'number', minimum: 0, maximum: 100, default: 32, description: 'Color tolerance.' }, ...encodeProps
		}, ['image', 'x', 'y']),
		async run(o, ctx) {
			const m = await engine(), src = await open(o.image, ctx);
			if (o.x >= src.img.width || o.y >= src.img.height) throw new ActionError(`Point outside the image (${src.img.width}x${src.img.height}).`, 'invalid_input');
			const { wandSelect } = await import('../image/wand-impl.ts');
			const { defaultWand } = await import('../image/types.ts');
			const mask = wandSelect(src.img, o.x, o.y, { ...defaultWand(), algo: o.algorithm as never, metric: o.metric as never, tolerance: o.tolerance });
			return save(await cut(src.img, mask, o.action), o, ctx, src.name, { selected: coverage(mask) });
		}
	}),
	define<EncodeInput & { image: string; model: 'modnet' | 'rmbg'; action: 'remove' | 'keep' | 'mask' }>({
		name: 'image_remove_background', title: 'Remover fundo com IA local', category: 'imagem', readOnly: true, network: true,
		description: 'Remove the background with an AI model that runs on this machine. The model is downloaded from Hugging Face on first use, then cached. modnet (~26 MB) is best for people; rmbg (~44 MB) for any subject, but its license is non-commercial.',
		input: obj({
			image: source(), model: { type: 'string', enum: ['modnet', 'rmbg'], default: 'modnet', description: 'Model.' },
			action: { type: 'string', enum: ['keep', 'remove', 'mask'], default: 'keep', description: 'keep = keep the subject; remove = keep the background; mask = black/white mask.' }, ...encodeProps
		}, ['image']),
		async run(o, ctx) {
			const src = await open(o.image, ctx), mask = await (await import('./media/ml.ts')).matte(src.img, o.model);
			return save(await cut(src.img, mask, o.action), o, ctx, src.name, { model: o.model, selected: coverage(mask) });
		}
	}),
	define<EncodeInput & { image: string; points: unknown[]; action: 'remove' | 'keep' | 'mask' }>({
		name: 'image_smart_select', title: 'Seleção inteligente com IA local', category: 'imagem', readOnly: true, network: true,
		description: 'Select an object by points with a Segment Anything model that runs on this machine (~14 MB, downloaded on first use). points: [{x, y, label}] in pixels, label 1 = inside the object, 0 = outside.',
		input: obj({
			image: source(), points: { type: 'array', items: { type: 'object' }, description: 'At least one point.' },
			action: { type: 'string', enum: ['keep', 'remove', 'mask'], default: 'keep', description: 'What to do with the selected object.' }, ...encodeProps
		}, ['image', 'points']),
		async run(o, ctx) {
			const points = o.points.map((raw, i) => {
				const p = record(raw, `points[${i}]`, ['x', 'y', 'label']);
				if (typeof p.x !== 'number' || typeof p.y !== 'number' || ![undefined, 0, 1].includes(p.label as number)) throw new ActionError(`points[${i}] must be {x, y, label: 0|1}.`, 'invalid_input');
				return { x: p.x, y: p.y, label: (p.label ?? 1) as 0 | 1 };
			});
			if (!points.length) throw new ActionError('"points" is empty.', 'invalid_input');
			const src = await open(o.image, ctx), { alpha, score } = await (await import('./media/ml.ts')).segment(src.img, points);
			return save(await cut(src.img, alpha, o.action), o, ctx, src.name, { score: Math.round(score * 1000) / 1000, selected: coverage(alpha) });
		}
	})
];

const coverage = (mask: Uint8ClampedArray) => Math.round((mask.reduce((a, b) => a + b, 0) / 255 / mask.length) * 1000) / 1000;
async function cut(img: Rgba, mask: Uint8ClampedArray, action: 'remove' | 'keep' | 'mask') {
	const m = await engine();
	return action === 'mask' ? m.maskImage(mask, img.width, img.height) : m.applyMask(img, mask, action === 'remove');
}

const SCAN_FILTER: JsonSchema = { type: 'string', enum: ['original', 'enhance', 'gray', 'bw'], default: 'original', description: 'original, enhance (clean colors), gray or bw (tiny files, good for text).' };
const ROTATION: JsonSchema = { type: 'integer', enum: [0, 90, 180, 270], default: 0, description: 'Clockwise rotation.' };
const THRESHOLD: JsonSchema = { type: 'integer', minimum: 0, maximum: 100, default: 50, description: 'Ink darkness for the bw filter.' };

const pdfActions: Action[] = [
	define<{ images: string[]; size: never; orientation: never; fit: never; margin: number; quality: never; filter: never; rotation: never; threshold: number; autoCrop: boolean; title?: string; author?: string } & OutputOptions>({
		name: 'pdf_create', title: 'Criar PDF de imagens', category: 'pdf', readOnly: true,
		description: `Create a PDF with one page per image (${INPUT_FORMATS}). Can detect and straighten photographed documents (autoCrop) and clean them (filter).`,
		input: obj({
			images: { type: 'array', items: source(), description: 'Pages in order.' },
			size: { type: 'string', enum: ['a4', 'letter', 'legal', 'a3', 'a5', 'fit'], default: 'a4', description: 'Page size; fit = follows the image.' },
			orientation: { type: 'string', enum: ['auto', 'portrait', 'landscape'], default: 'auto', description: 'Page orientation.' },
			fit: { type: 'string', enum: ['contain', 'cover', 'stretch'], default: 'contain', description: 'How the image fills the page.' },
			margin: { type: 'number', minimum: 0, maximum: 100, default: 0, description: 'Margin in mm.' },
			quality: { type: 'string', enum: ['original', 'high', 'balanced', 'small'], default: 'balanced', description: 'original embeds JPEGs untouched.' },
			filter: SCAN_FILTER, rotation: ROTATION, threshold: THRESHOLD,
			autoCrop: { type: 'boolean', default: false, description: 'Detect the document borders and fix the perspective.' },
			title: { type: 'string', description: 'PDF title.' }, author: { type: 'string', description: 'PDF author.' }, ...outputProps
		}, ['images']),
		async run(o, ctx) {
			if (!o.images.length) throw new ActionError('"images" is empty.', 'invalid_input');
			const { createPdf } = await import('./media/pdf.ts');
			const sources = [];
			for (const i of o.images) sources.push({ ...(await readSource(i, ctx)), params: { filter: o.filter, rotation: o.rotation, threshold: o.threshold }, autoCrop: o.autoCrop });
			const bytes = await createPdf(sources, { size: o.size, orientation: o.orientation, fit: o.fit, margin: o.margin, quality: o.quality }, { title: o.title, author: o.author });
			return fileResult(ctx, bytes, { name: 'document.pdf', mime: 'application/pdf' }, o, { pages: sources.length });
		}
	}),
	define<EncodeInput & { image: string; filter: never; rotation: never; threshold: number; corners?: unknown[]; crop: boolean }>({
		name: 'document_scan', title: 'Escanear documento', category: 'pdf', readOnly: true,
		description: 'Turn a photo of a document into a flat scan: detects the borders, fixes the perspective and applies a filter. Returns the detected corners (0..1). Pass "corners" to set them by hand (top-left, top-right, bottom-right, bottom-left).',
		input: obj({
			image: source('Photo'), filter: { ...SCAN_FILTER, default: 'enhance' }, rotation: ROTATION, threshold: THRESHOLD,
			crop: { type: 'boolean', default: true, description: 'Crop and straighten the document.' },
			corners: { type: 'array', items: { type: 'object' }, description: 'Four {x, y} from 0 to 1, clockwise from the top-left.' }, ...encodeProps
		}, ['image']),
		async run(o, ctx) {
			const { detect, processPage } = await import('./media/pdf.ts');
			const src = await open(o.image, ctx);
			let quad: import('../scan/geometry.ts').Quad | null = null, score: number | null = null;
			if (o.corners) {
				const pts = o.corners.map((c, i) => record(c, `corners[${i}]`, ['x', 'y']) as { x: number; y: number });
				if (pts.length !== 4 || pts.some((p) => !(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1))) throw new ActionError('"corners" needs four {x, y} from 0 to 1.', 'invalid_input');
				quad = pts as never;
			} else if (o.crop) {
				const d = detect(src.img);
				quad = d?.quad ?? null;
				score = d?.score ?? 0;
			}
			return save(processPage(src.img, { quad, rotation: o.rotation, filter: o.filter, threshold: o.threshold }), o, ctx, src.name, { corners: quad, score });
		}
	})
];

type DiagramInput = { diagram?: string | object; outline?: string; template?: string; nodes?: unknown[]; edges?: unknown[]; title?: string; format: 'svg' | 'png' | 'pdf' | 'gusmap' | 'mermaid' | 'text'; scale: number; background: string } & OutputOptions;

async function buildDiagram(o: DiagramInput, ctx: ActionContext) {
	const model = await import('../diagram/model.ts');
	if (o.diagram) {
		const text = typeof o.diagram === 'string' && !o.diagram.trim().startsWith('{') ? new TextDecoder().decode((await readSource(o.diagram, ctx)).bytes) : o.diagram;
		return model.parseDiagram(typeof text === 'string' ? JSON.parse(text) : text);
	}
	if (o.template) {
		const { templates } = await import('../diagram/templates.ts');
		const t = templates.find((x) => x.name === o.template);
		if (!t) throw new ActionError(`Unknown template "${o.template}". Call diagram_options to list them.`, 'invalid_input');
		return t.create();
	}
	const d = model.makeDiagram(o.title ?? 'Diagram');
	if (o.outline) Object.assign(d, model.readOutline(o.outline));
	else {
		if (!o.nodes?.length) throw new ActionError('Provide "outline", "nodes", "template" or "diagram".', 'invalid_input');
		const { technologies, diagramColor } = await import('../diagram/catalog.ts');
		const ids = new Map<string, import('../diagram/model.ts').DiagramNode>();
		let placed = true;
		for (const [i, raw] of o.nodes.entries()) {
			const at = `nodes[${i}]`, n = record(raw, at, ['id', 'title', 'body', 'shape', 'icon', 'color', 'x', 'y', 'width', 'height', 'group']);
			const id = String(n.id ?? n.title ?? i);
			if (ids.has(id)) throw new ActionError(`${at}: duplicate id "${id}".`, 'invalid_input');
			const tech = n.icon ? technologies.get(String(n.icon)) : undefined;
			if (n.icon && !tech) throw new ActionError(`${at}: unknown icon "${n.icon}". Search with diagram_options { search }.`, 'invalid_input');
			const shape = (n.shape ?? tech?.shape ?? 'process') as import('../diagram/model.ts').Shape;
			if (!model.shapes.includes(shape) || shape === 'image') throw new ActionError(`${at}.shape must be one of: ${model.shapes.filter((s) => s !== 'image').join(', ')}.`, 'invalid_input');
			if (typeof n.x !== 'number' || typeof n.y !== 'number') placed = false;
			const node = model.makeNode(shape, String(n.title ?? tech?.name ?? id), Number(n.x ?? 0), Number(n.y ?? 0), {
				body: String(n.body ?? ''), color: String(n.color ?? (tech ? diagramColor(tech) : model.palette[i % model.palette.length])),
				...(tech ? { technology: tech.id } : {}), ...(n.width ? { width: Number(n.width) } : {}), ...(n.height ? { height: Number(n.height) } : {})
			});
			ids.set(id, node);
			d.nodes.push(node);
		}
		const find = (v: unknown, at: string) => {
			const n = ids.get(String(v));
			if (!n) throw new ActionError(`${at}: unknown node "${v}".`, 'invalid_input');
			return n;
		};
		for (const [i, raw] of (o.edges ?? []).entries()) {
			const at = `edges[${i}]`, e = record(raw, at, ['from', 'to', 'label', 'relation', 'routing', 'color']);
			const relation = (e.relation ?? 'arrow') as import('../diagram/model.ts').Relation;
			if (!model.relations.includes(relation)) throw new ActionError(`${at}.relation must be one of: ${model.relations.join(', ')}.`, 'invalid_input');
			d.edges.push({ ...model.makeEdge(find(e.from, at).id, find(e.to, at).id, relation, String(e.label ?? '')), ...(e.routing ? { routing: e.routing as never } : {}), ...(e.color ? { color: String(e.color) } : {}) });
		}
		const grouped = o.nodes.some((n) => (n as { group?: unknown }).group !== undefined);
		if (!placed) {
			if (grouped) throw new ActionError('Diagrams with "group" need x and y on every node.', 'invalid_input');
			model.arrange(d);
		}
		for (const raw of o.nodes) {
			const n = raw as { id?: unknown; title?: unknown; group?: unknown };
			if (n.group !== undefined) find(n.id ?? n.title, 'nodes').parent = find(n.group, 'nodes.group').id;
		}
		return model.parseDiagram(d);
	}
	model.arrange(d);
	return d;
}

const diagramActions: Action[] = [
	define<{ search?: string }>({
		name: 'diagram_options', title: 'Opções de diagrama', category: 'diagrama', readOnly: true,
		description: 'List shapes, relations and templates for diagram_create. With "search", also finds technology icons (AWS, Docker, PostgreSQL…) by name.',
		input: obj({ search: { type: 'string', description: 'Icon search text; "*" lists all.' } }),
		async run({ search }) {
			const [{ shapes, relations, routings }, { templates }, { technologies, normalizeSearch }] = await Promise.all([import('../diagram/model.ts'), import('../diagram/templates.ts'), import('../diagram/catalog.ts')]);
			const q = search && search !== '*' ? normalizeSearch(search) : '';
			return {
				shapes: shapes.filter((s) => s !== 'image'), relations, routings, templates: templates.map(({ name, category, description }) => ({ name, category, description })),
				...(search ? { icons: [...technologies.values()].filter((t) => normalizeSearch(`${t.id} ${t.name} ${t.category} ${t.search}`).includes(q)).map(({ id, name, category }) => ({ id, name, category })) } : {})
			};
		}
	}),
	define<DiagramInput>({
		name: 'diagram_create', title: 'Criar diagrama ou mapa mental', category: 'diagrama', readOnly: true,
		description: 'Create a diagram, flowchart, UML, architecture or mind map and export it. Source (one of): "outline" (indented text = mind map), "nodes" + "edges", "template" (name from diagram_options) or "diagram" (.gusmap JSON or file). Nodes: {id, title, body, shape, icon, color, x, y, group}; without x/y the layout is automatic. Edges: {from, to, label, relation}. gusmap opens in the visual editor.',
		input: obj({
			outline: { type: 'string', description: 'Indented list; each level becomes a branch.' }, nodes: { type: 'array', items: { type: 'object' }, description: 'Blocks.' }, edges: { type: 'array', items: { type: 'object' }, description: 'Connections.' },
			template: { type: 'string', description: 'Template name.' }, diagram: { type: 'string', contentMediaType: 'application/json', description: `Existing .gusmap: JSON text, or a ${SOURCE_HELP}.` }, title: { type: 'string', description: 'Diagram title.' },
			format: { type: 'string', enum: ['svg', 'png', 'pdf', 'gusmap', 'mermaid', 'text'], default: 'svg', description: 'Output format.' },
			scale: { type: 'number', minimum: 0.1, maximum: 4, default: 2, description: 'Pixel scale for png/pdf.' }, background: { type: 'string', default: '#10131d', description: 'Background color.' }, ...outputProps
		}),
		examples: [{ nodes: [{ id: 'web', title: 'Site' }, { id: 'db', title: 'Banco', icon: 'postgresql' }], edges: [{ from: 'web', to: 'db', label: 'SQL' }], format: 'png' } as never],
		async run(o, ctx) {
			const d = await buildDiagram(o, ctx);
			const model = await import('../diagram/model.ts');
			const extra = { format: o.format, nodes: d.nodes.length, edges: d.edges.length };
			const name = (d.title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'diagram') + '.';
			if (o.format === 'mermaid' || o.format === 'text') {
				const text = o.format === 'mermaid' ? model.mermaid(d) : model.diagramText(d);
				return o.output ? fileResult(ctx, new TextEncoder().encode(text), { name: name + 'txt', mime: 'text/plain' }, o, extra) : { ...extra, text };
			}
			if (o.format === 'gusmap') return o.output ? fileResult(ctx, new TextEncoder().encode(JSON.stringify(d)), { name: name + 'gusmap', mime: 'application/json' }, o, extra) : { ...extra, diagram: d };
			const { parseHex, renderSvg, encodeImage } = await engine();
			parseHex(o.background);
			const { svg, width, height } = (await import('../diagram/render.ts')).renderDiagram(d, o.background);
			if (o.format === 'svg') return fileResult(ctx, new TextEncoder().encode(svg), { name: name + 'svg', mime: 'image/svg+xml' }, o, { ...extra, width, height });
			const img = await renderSvg(svg, { scale: Math.min(o.scale, 8192 / Math.max(width, height)) });
			return fileResult(ctx, await encodeImage(img, o.format, { quality: 0.94 }), { name: name + o.format, mime: o.format === 'png' ? 'image/png' : 'application/pdf' }, o, { ...extra, width: img.width, height: img.height });
		}
	})
];

const MOTION_FORMATS = ['json', 'lottie', 'gif', 'mp4', 'webm', 'png', 'png-sequence'] as const;
type MotionOutput = { format: (typeof MOTION_FORMATS)[number]; scale: number; fps?: number; quality: number; canvas?: string; loop: boolean; time: number } & OutputOptions;
const motionProps = {
	format: { type: 'string', enum: MOTION_FORMATS, default: 'json', description: 'json/lottie = animation file; gif/mp4/webm = video; png = one frame at "time"; png-sequence = ZIP.' },
	scale: { type: 'number', minimum: 0.05, maximum: 4, default: 1, description: 'Output size multiplier.' },
	fps: { type: 'number', minimum: 1, maximum: 60, description: 'Output fps (default: the animation fps; GIF max 50).' },
	quality: { type: 'number', minimum: 0, maximum: 1, default: 0.8, description: 'Video/GIF quality.' },
	canvas: { type: 'string', description: 'Background hex color. Default: transparent (white in mp4/webm).' },
	loop: { type: 'boolean', default: true, description: 'Loop the GIF.' }, time: { type: 'number', minimum: 0, default: 0, description: 'Second of the frame when format is png.' }, ...outputProps
} satisfies Record<string, JsonSchema>;

async function exportMotion(json: import('../motion/types.ts').LottieJSON, name: string, o: MotionOutput, ctx: ActionContext, extra: object = {}) {
	const m = await import('./media/motion.ts');
	if (o.canvas) (await engine()).parseHex(o.canvas);
	const mime = m.MIMES[o.format], base = { ...extra, format: o.format };
	if (o.format === 'json' && !o.output) {
		const text = JSON.stringify(json);
		if (!ctx.files || text.length < 32_000) return { ...base, width: json.w, height: json.h, lottie: json };
	}
	if (o.format === 'json') return fileResult(ctx, new TextEncoder().encode(JSON.stringify(json)), { name: name + '.json', mime }, o, base);
	if (o.format === 'lottie') return fileResult(ctx, new Uint8Array(await (await m.writeDotLottie(json, name)).arrayBuffer()), { name: name + '.lottie', mime }, o, base);
	if (o.format === 'png') return fileResult(ctx, await m.exportFrame(json, o.time * json.fr, { scale: o.scale, background: o.canvas }), { name: name + '.png', mime }, o, base);
	const { bytes, ...meta } = await m.exportVideo(json, o.format, { ...o, background: o.canvas });
	return fileResult(ctx, bytes, { name: name + (o.format === 'png-sequence' ? '.zip' : '.' + o.format), mime }, o, { ...base, ...meta });
}

const LOTTIE: JsonSchema = { type: 'string', contentMediaType: 'application/json', description: `Lottie .json or .lottie: JSON text, or a ${SOURCE_HELP}.` };

const motionActions: Action[] = [
	define({
		name: 'motion_options', title: 'Opções de animação', category: 'motion', readOnly: true,
		description: 'List animation presets (entrance, emphasis, exit, loop) and templates for motion_create.',
		input: obj({}),
		async run() {
			const { PRESETS, TEMPLATES } = await import('../motion/presets.ts');
			return { presets: PRESETS.map(({ id, group, layerKinds }) => ({ id, group, layerKinds })), templates: TEMPLATES.map((t) => t.id) };
		}
	}),
	define<MotionOutput & { template?: string; scene?: object; layers?: unknown[]; width: number; height: number; sceneFps: number; seconds: number; name: string; background?: string }>({
		name: 'motion_create', title: 'Criar animação', category: 'motion', readOnly: true,
		description: 'Create an animation from "layers" (first = top), a "template" or a full "scene", and export it as Lottie, GIF, MP4, WebM or PNG. Layers: {kind:"shape",shape:rect|ellipse|star|polygon,x,y,width,height,fill,stroke,radius}, {kind:"text",text,size,color,weight}, {kind:"image",src,width}. Every layer accepts start/end (seconds), opacity (0-100), rotation, scale (%) and animations: [{preset, at, duration}] in seconds. See motion_options.',
		input: obj({
			layers: { type: 'array', items: { type: 'object' }, description: 'Layers, top to bottom. x/y are the layer center.' }, template: { type: 'string', description: 'Template id.' }, scene: { type: 'object', description: 'Full gus-motion scene.' },
			width: { type: 'integer', minimum: 16, maximum: 4096, default: 1080, description: 'Scene width.' }, height: { type: 'integer', minimum: 16, maximum: 4096, default: 1080, description: 'Scene height.' },
			sceneFps: { type: 'number', minimum: 1, maximum: 60, default: 30, description: 'Scene fps.' }, seconds: { type: 'number', minimum: 0.1, maximum: 60, default: 3, description: 'Duration.' },
			background: { type: 'string', description: 'Scene background color saved in the animation.' }, name: { type: 'string', default: 'animation', description: 'Animation name.' }, ...motionProps
		}),
		examples: [{ width: 600, height: 300, seconds: 2, canvas: '#101828', format: 'gif', layers: [{ kind: 'text', text: 'Hello', size: 90, animations: ['popIn'] }] } as never],
		async run(o, ctx) {
			const m = await import('./media/motion.ts');
			const scene = await m.buildScene({ ...o, fps: o.sceneFps }, ctx);
			return exportMotion(m.toLottie(scene), o.name.replace(/[\\/:*?"<>|]+/g, '-'), { ...o, canvas: o.canvas ?? scene.background ?? undefined }, ctx, { seconds: scene.frames / scene.fps, layers: scene.layers.length });
		}
	}),
	define<{ lottie: string }>({
		name: 'lottie_info', title: 'Inspecionar Lottie', category: 'motion', readOnly: true,
		description: 'Inspect a Lottie/dotLottie file: size, fps, duration, layers, colors and texts (with the paths used by lottie_edit).',
		input: obj({ lottie: LOTTIE }, ['lottie']),
		async run({ lottie }, ctx) {
			const { json, name } = await (await import('./media/motion.ts')).readLottie(lottie, ctx);
			const t = await import('../motion/lottie-tools.ts');
			return { name, ...t.info(json), layerList: t.listLayers(json), colors: t.extractColors(json), textList: t.listTexts(json), warnings: t.validateLottie(json) };
		}
	}),
	define<MotionOutput & { lottie: string; edits: unknown[] }>({
		name: 'lottie_edit', title: 'Editar ou exportar Lottie', category: 'motion', readOnly: true,
		description: 'Edit a Lottie/dotLottie file and/or export it to Lottie, GIF, MP4, WebM or PNG. "edits" (optional, in order): {op:"color",from,to}, {op:"text",path,text}, {op:"hide",path}, {op:"show",path}, {op:"remove",path}, {op:"speed",factor}, {op:"fps",fps}, {op:"trim",from,to} (seconds), {op:"resize",width,height,mode:"scale"|"canvas"}. Paths come from lottie_info.',
		input: obj({ lottie: LOTTIE, edits: { type: 'array', items: { type: 'object' }, default: [], description: 'Edits applied in order.' }, ...motionProps }, ['lottie']),
		examples: [{ lottie: 'animation.json', edits: [{ op: 'color', from: '#ff0000', to: '#00aaff' }], format: 'gif', output: 'animation.gif' } as never],
		async run(o, ctx) {
			const file = await (await import('./media/motion.ts')).readLottie(o.lottie, ctx);
			const t = await import('../motion/lottie-tools.ts');
			let json = file.json;
			for (const [i, raw] of o.edits.entries()) {
				const at = `edits[${i}]`, e = record(raw, at, ['op', 'from', 'to', 'path', 'text', 'factor', 'fps', 'width', 'height', 'mode']);
				const need = <T extends 'string' | 'number'>(k: string, type: T) => {
					if (typeof e[k] !== type) throw new ActionError(`${at}.${k} must be a ${type}.`, 'invalid_input');
					return e[k] as T extends 'string' ? string : number;
				};
				switch (e.op) {
					case 'color': json = t.replaceColor(json, need('from', 'string'), need('to', 'string')); break;
					case 'text': json = t.setText(json, need('path', 'string'), need('text', 'string')); break;
					case 'hide':
					case 'show': json = t.setLayerHidden(json, need('path', 'string'), e.op === 'hide'); break;
					case 'remove': json = t.removeLayer(json, need('path', 'string')); break;
					case 'speed': json = t.setSpeed(json, need('factor', 'number')); break;
					case 'fps': json = t.setFps(json, need('fps', 'number')); break;
					case 'trim': json = t.trim(json, json.ip + need('from', 'number') * json.fr, json.ip + need('to', 'number') * json.fr); break;
					case 'resize': json = t.resize(json, need('width', 'number'), need('height', 'number'), e.mode === 'canvas' ? 'canvas' : 'scale'); break;
					default: throw new ActionError(`${at}.op must be color, text, hide, show, remove, speed, fps, trim or resize.`, 'invalid_input');
				}
			}
			return exportMotion(json, file.name, o, ctx);
		}
	})
];

const textActions: Action[] = [
	define<{ cep?: string; uf?: string; city?: string; street?: string }>({
		name: 'cep_lookup', title: 'Consultar CEP', category: 'conteudo', uiTool: 'cep', readOnly: true, network: true,
		description: 'Look up a Brazilian postal code (CEP), or find CEPs by address with uf + city + street (3+ letters each). This is the only text tool that uses an external service: the query goes from this machine straight to ViaCEP.',
		input: obj({ cep: { type: 'string', description: 'CEP, with or without the dash.' }, uf: { type: 'string', description: 'State, e.g. "SP".' }, city: { type: 'string', description: 'City.' }, street: { type: 'string', description: 'Street.' } }),
		examples: [{ cep: '01001-000' }],
		async run({ cep, uf, city, street }) {
			const { lookupCep, states } = await import('../tools/cep.ts');
			let parts: string[];
			if (cep) {
				parts = [cep.replace(/\D/g, '')];
				if (parts[0].length !== 8) throw new ActionError('"cep" must have 8 digits.', 'invalid_input');
			} else {
				parts = [uf?.toUpperCase() ?? '', city?.trim() ?? '', street?.trim() ?? ''];
				if (!states.includes(parts[0]) || parts[1].length < 3 || parts[2].length < 3) throw new ActionError('Provide "cep", or a valid "uf" plus "city" and "street" with 3+ letters.', 'invalid_input');
			}
			const results = await lookupCep(parts, AbortSignal.timeout(15_000));
			return { found: results.length > 0, count: results.length, results };
		}
	}),
	define<{ count: number }>({
		name: 'cep_generate', title: 'Gerar CEP', category: 'conteudo', uiTool: 'cep', readOnly: true,
		description: 'Return real Brazilian postal codes (CEP) picked from a local sample, for tests and forms.',
		input: obj({ count: { type: 'integer', minimum: 1, maximum: 100, default: 1, description: 'How many.' } }),
		async run({ count }) {
			const { generateCep } = await import('../tools/cep.ts');
			return { ceps: Array.from({ length: count }, generateCep) };
		}
	}),
	define<{ pattern: string; flags: string }>({
		name: 'regex_explain', title: 'Explicar regex', category: 'dev', uiTool: 'regex', readOnly: true,
		description: 'Break a JavaScript regular expression into tokens and name each one (digit, group, lookahead, quantifier…).',
		input: obj({ pattern: { type: 'string', description: 'Pattern without slashes.' }, flags: { type: 'string', default: '', description: 'Flags, e.g. "giu".' } }, ['pattern']),
		async run({ pattern, flags }) {
			try {
				new RegExp(pattern, flags);
			} catch (e) {
				return { valid: false, error: (e as Error).message };
			}
			return { valid: true, regex: `/${pattern}/${flags}`, tokens: (await import('../regex/explain.ts')).explainRegex(pattern, flags) };
		}
	}),
	define({
		name: 'regex_library', title: 'Biblioteca de regex', category: 'dev', uiTool: 'regex', readOnly: true,
		description: 'List ready-made regular expressions by group (messages, Brazilian documents, dev…) with matching and non-matching samples.',
		input: obj({}),
		async run() {
			const { exampleGroups } = await import('../regex/library.ts');
			return { groups: exampleGroups.map((g) => ({ group: g.key, examples: g.entries.map(({ id, value }) => ({ id, ...value })) })) };
		}
	}),
	define<{ url: string; params: Record<string, unknown> }>({
		name: 'url_build', title: 'Montar URL', category: 'dev', uiTool: 'url-query', readOnly: true,
		description: 'Set, replace or remove (null) query parameters of a URL, with correct encoding. Counterpart of url_parse.',
		input: obj({ url: { type: 'string', description: 'Base URL.' }, params: { type: 'object', description: 'Parameters; arrays repeat the key and null removes it.' } }, ['url', 'params']),
		examples: [{ url: 'https://example.com/?a=1', params: { b: 'x y', a: null } }],
		async run({ url, params }) {
			const { parseUrlQuery, buildUrlQuery } = await import('../tools/url-query.ts');
			const parsed = parseUrlQuery(url);
			const list = parsed.parameters.filter((p) => !(p.key in params));
			for (const [key, v] of Object.entries(params)) for (const value of Array.isArray(v) ? v : v === null ? [] : [v]) list.push({ key, value: String(value) });
			return { url: buildUrlQuery(parsed, list), parameters: list };
		}
	}),
	define<{ markdown: string }>({
		name: 'markdown_render', title: 'Markdown para HTML', category: 'editor', readOnly: true,
		description: 'Convert Markdown (GFM) to HTML. The HTML is not sanitized: clean it before showing untrusted content.',
		input: obj({ markdown: { type: 'string', description: 'Markdown text.' } }, ['markdown']),
		run: async ({ markdown }) => ({ html: await (await import('marked')).marked.parse(markdown, { gfm: true }) })
	})
];

export const mediaActions: Action[] = [...imageActions, ...pdfActions, ...diagramActions, ...motionActions, ...textActions];
