// Composição em camadas (imagem, texto e formas) → SVG. Usa os mesmos geradores de SVG do editor de imagens.
import { blendToCss, effectsFilter, svgShape, svgText, type SvgCtx } from '../../image/io.ts';
import { BLEND_MODES, SHAPES, defaultEffects, hasEffects, type BlendMode, type Effects, type Paint, type ShapeKind } from '../../image/types.ts';
import { ActionError, type ActionContext } from '../schema.ts';
import { readSource, toBase64 } from '../files.ts';
import { decodeImage, encodePng } from './image.ts';

export type Layer = Record<string, unknown> & { type: 'image' | 'text' | 'shape' };

function reader(layer: Record<string, unknown>, at: string) {
	const bad = (k: string, want: string) => new ActionError(`${at}.${k} must be ${want}.`, 'invalid_input');
	return {
		num(k: string, d: number) {
			const v = layer[k] ?? d;
			if (typeof v !== 'number' || !Number.isFinite(v)) throw bad(k, 'a number');
			return v;
		},
		str(k: string, d?: string) {
			const v = layer[k] ?? d;
			if (typeof v !== 'string') throw bad(k, 'a string');
			return v;
		},
		pick<T extends string>(k: string, options: readonly T[], d: T) {
			const v = (layer[k] ?? d) as T;
			if (!options.includes(v)) throw bad(k, 'one of: ' + options.join(', '));
			return v;
		}
	};
}

const paint = (v: unknown, d: string): Paint => {
	if (v && typeof v === 'object') {
		const p = v as { kind?: string; stops?: unknown; angle?: number };
		if ((p.kind === 'linear' || p.kind === 'radial') && Array.isArray(p.stops) && p.stops.length > 1) return { kind: p.kind, stops: p.stops, angle: p.angle ?? 0 };
		throw new ActionError('Gradient fill must be { kind: "linear"|"radial", stops: [{offset, color}, …], angle }.', 'invalid_input');
	}
	const c = typeof v === 'string' ? v : d;
	return c === 'none' ? { kind: 'none' } : { kind: 'solid', color: c };
};

function effects(v: unknown): Effects {
	const base = defaultEffects(), given = (v ?? {}) as Record<string, object>;
	for (const k of Object.keys(given)) {
		if (!(k in base)) throw new ActionError(`Unknown effect "${k}". Valid: ${Object.keys(base).join(', ')}.`, 'invalid_input');
		Object.assign(base[k as keyof Effects], { on: true }, given[k]);
	}
	return base;
}

const KNOWN = {
	common: ['type', 'name', 'x', 'y', 'width', 'height', 'rotation', 'opacity', 'blend', 'effects'],
	image: ['src', 'fit'],
	text: ['text', 'font', 'size', 'weight', 'italic', 'align', 'lineHeight', 'letterSpacing', 'fill', 'stroke', 'strokeWidth'],
	shape: ['shape', 'fill', 'stroke', 'strokeWidth', 'radius', 'sides', 'inner', 'dash']
};

export async function composeSvg(width: number, height: number, background: string | undefined, layers: Layer[], ctx: ActionContext): Promise<string> {
	const c: SvgCtx = { defs: [], id: 0 };
	const body: string[] = [];
	for (const [i, l] of layers.entries()) {
		const at = `layers[${i}]`;
		if (!l || !['image', 'text', 'shape'].includes(l.type)) throw new ActionError(`${at}.type must be image, text or shape.`, 'invalid_input');
		const extra = Object.keys(l).filter((k) => !KNOWN.common.includes(k) && !KNOWN[l.type].includes(k));
		if (extra.length) throw new ActionError(`${at}: unknown ${extra.join(', ')}. Valid: ${[...KNOWN.common, ...KNOWN[l.type]].join(', ')}.`, 'invalid_input');
		const r = reader(l, at);
		const box = { x: r.num('x', 0), y: r.num('y', 0), rotation: r.num('rotation', 0) };
		let content: string;
		if (l.type === 'image') {
			const src = await readSource(r.str('src'), ctx);
			const { img } = await decodeImage(src.bytes, src.name);
			const given = { w: r.num('width', 0), h: r.num('height', 0) };
			const w = given.w || (given.h ? (given.h * img.width) / img.height : img.width);
			const h = given.h || (w * img.height) / img.width;
			const fit = { contain: 'xMidYMid meet', cover: 'xMidYMid slice', stretch: 'none' }[r.pick('fit', ['contain', 'cover', 'stretch'], 'contain')];
			const turn = box.rotation ? ` transform="rotate(${box.rotation} ${box.x + w / 2} ${box.y + h / 2})"` : '';
			content = `<image x="${box.x}" y="${box.y}" width="${w}" height="${h}" preserveAspectRatio="${fit}"${turn} href="data:image/png;base64,${toBase64(await encodePng(img))}"/>`;
		} else {
			const stroke = r.str('stroke', ''), strokeWidth = r.num('strokeWidth', stroke ? 4 : 0);
			if (l.type === 'text') {
				const text = r.str('text'), size = r.num('size', 48), lineHeight = r.num('lineHeight', 1.2);
				// Sem largura, x é a âncora do alinhamento: esquerda, centro ou direita do texto.
				const w = r.num('width', 0), h = r.num('height', text.split('\n').length * size * lineHeight);
				content = svgText(c, {
					...box, type: 'text', w, h, text, size, lineHeight, font: r.str('font', 'Inter'), weight: r.num('weight', 400), italic: l.italic === true,
					align: r.pick('align', ['left', 'center', 'right'], 'left'), letterSpacing: r.num('letterSpacing', 0), fill: paint(l.fill, '#000000'), stroke, strokeWidth
				});
			} else {
				const w = r.num('width', 100), h = r.num('height', 100);
				content = svgShape(c, {
					...box, type: 'shape', w, h, shape: r.pick<ShapeKind>('shape', SHAPES, 'rect'), fill: paint(l.fill, '#dd206b'), stroke, strokeWidth: strokeWidth || (['line', 'arrow'].includes(String(l.shape)) ? 4 : 0),
					radius: r.num('radius', 16), sides: r.num('sides', 5), inner: r.num('inner', 0.5), dash: l.dash === true
				});
			}
		}
		const opacity = r.num('opacity', 1);
		const css = blendToCss(r.pick<BlendMode>('blend', BLEND_MODES, 'source-over'));
		const fx = effects(l.effects);
		let attrs = opacity < 1 ? ` opacity="${opacity}"` : '';
		if (css) attrs += ` style="mix-blend-mode:${css}"`;
		if (hasEffects(fx)) {
			const id = 'fx' + i, m = 200;
			c.defs.push(effectsFilter(id, fx, { x: -m, y: -m, w: width + 2 * m, h: height + 2 * m }));
			attrs += ` filter="url(#${id})"`;
		}
		body.push(`<g${attrs}>${content}</g>`);
	}
	const bg = background ? svgShape(c, { type: 'shape', shape: 'rect', x: 0, y: 0, w: width, h: height, rotation: 0, fill: paint(background, ''), stroke: '', strokeWidth: 0, radius: 0, sides: 3, inner: 0, dash: false }) : '';
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="isolation:isolate"><defs>${c.defs.join('')}</defs>${bg}${body.join('')}</svg>`;
}
