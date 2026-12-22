// Motion das ações: monta cenas, edita Lottie e exporta vídeo/GIF/PNG sem navegador.
// Render: ThorVG em WASM (dotlottie-web). MP4: H.264 em WASM. WebM: cada quadro WebP com perda já é um keyframe VP8.
import { zipSync, type Zippable } from 'fflate';
import { muxWebm } from '../../motion/export.ts';
import { parseLottieFile, writeDotLottie } from '../../motion/lottie-tools.ts';
import { applyPreset, presetDef, presetDuration, TEMPLATES } from '../../motion/presets.ts';
import { newLayer, newScene, parseScene, prop } from '../../motion/scene.ts';
import { toLottie } from '../../motion/to-lottie.ts';
import type { LottieJSON, MotionLayer, PresetId, Scene, ShapeKind, TextAnimator, Vec2 } from '../../motion/types.ts';
import { loadAsset } from '../assets.ts';
import { readSource, toBase64 } from '../files.ts';
import { ActionError, type ActionContext } from '../schema.ts';
import { blank, decodeImage, encodeLossy, encodePng, flatten, type GifEnc, type Rgba } from './image.ts';

export async function readLottie(src: string | object, ctx: ActionContext): Promise<{ json: LottieJSON; name: string }> {
	const text = typeof src === 'string' ? src.trim() : JSON.stringify(src);
	const file = text.startsWith('{') ? { bytes: new TextEncoder().encode(text), name: '' } : await readSource(text, ctx);
	return parseLottieFile(new Blob([file.bytes as BlobPart]), file.name || undefined);
}

// ===================================================================== cenas

type LayerInput = Record<string, unknown> & { kind: string };
const LAYER_KEYS = ['kind', 'name', 'x', 'y', 'start', 'end', 'opacity', 'rotation', 'scale', 'animations', 'shape', 'width', 'height', 'radius', 'points', 'fill', 'stroke', 'strokeWidth',
	'text', 'size', 'color', 'font', 'weight', 'italic', 'align', 'animator', 'src'];

/** Camadas simples (posição, tamanho, cor + presets) → cena completa do Motion. */
export async function buildScene(input: { template?: string; scene?: unknown; layers?: unknown[]; width?: number; height?: number; fps?: number; seconds?: number; background?: string; name?: string }, ctx: ActionContext): Promise<Scene> {
	if (input.scene) return parseScene(input.scene);
	if (input.template) {
		const t = TEMPLATES.find((x) => x.id === input.template);
		if (!t) throw new ActionError(`Unknown template "${input.template}". Valid: ${TEMPLATES.map((x) => x.id).join(', ')}.`, 'invalid_input');
		return t.make();
	}
	if (!input.layers?.length) throw new ActionError('Provide "template", "scene" or "layers".', 'invalid_input');
	const fps = input.fps ?? 30;
	const scene = newScene({ name: input.name ?? 'animation', width: input.width ?? 1080, height: input.height ?? 1080, fps, frames: Math.max(1, Math.round((input.seconds ?? 3) * fps)), background: input.background ?? null });
	for (const [i, raw] of input.layers.entries()) {
		const l = raw as LayerInput, at = `layers[${i}]`;
		if (!l || typeof l !== 'object' || !['shape', 'text', 'image'].includes(l.kind)) throw new ActionError(`${at}.kind must be shape, text or image.`, 'invalid_input');
		const extra = Object.keys(l).filter((k) => !LAYER_KEYS.includes(k));
		if (extra.length) throw new ActionError(`${at}: unknown ${extra.join(', ')}. Valid: ${LAYER_KEYS.join(', ')}.`, 'invalid_input');
		scene.layers.push(await buildLayer(l, at, scene, ctx));
	}
	return scene;
}

async function buildLayer(l: LayerInput, at: string, scene: Scene, ctx: ActionContext): Promise<MotionLayer> {
	const n = (k: string, d: number) => {
		const v = l[k] ?? d;
		if (typeof v !== 'number' || !Number.isFinite(v)) throw new ActionError(`${at}.${k} must be a number.`, 'invalid_input');
		return v;
	};
	const s = (k: string, d: string) => {
		const v = l[k] ?? d;
		if (typeof v !== 'string') throw new ActionError(`${at}.${k} must be a string.`, 'invalid_input');
		return v;
	};
	const frame = (seconds: number) => Math.round(seconds * scene.fps);
	const start = frame(n('start', 0));
	const common = { at: [n('x', scene.width / 2), n('y', scene.height / 2)] as Vec2, name: s('name', ''), start, end: Math.max(start + 1, l.end === undefined ? scene.frames : frame(n('end', 0))) };
	let layer: MotionLayer;
	if (l.kind === 'shape') {
		const shape = s('shape', 'rect') as ShapeKind;
		if (!['rect', 'ellipse', 'star', 'polygon'].includes(shape)) throw new ActionError(`${at}.shape must be rect, ellipse, star or polygon.`, 'invalid_input');
		layer = newLayer('shape', scene, { ...common, shapeKind: shape });
		layer.size = prop<Vec2>([n('width', 200), n('height', n('width', 200))]);
		layer.radius = prop(n('radius', 0));
		layer.points = n('points', layer.points);
		const fill = s('fill', '#dd206b');
		layer.fill.on = fill !== 'none';
		if (layer.fill.on) layer.fill.color = prop(fill);
		if (l.stroke) {
			layer.stroke.on = true;
			layer.stroke.color = prop(s('stroke', ''));
			layer.stroke.width = prop(n('strokeWidth', 6));
		}
	} else if (l.kind === 'text') {
		const size = n('size', 96);
		layer = newLayer('text', scene, {
			...common, text: s('text', ''), size, lineHeight: Math.round(size * 1.2), color: s('color', '#ffffff'), font: s('font', 'Inter'), weight: n('weight', 700), italic: l.italic === true,
			align: s('align', 'center') as 'left' | 'center' | 'right', animator: s('animator', 'none') as TextAnimator
		});
	} else {
		const src = await readSource(s('src', ''), ctx);
		const { img } = await decodeImage(src.bytes, src.name);
		const width = n('width', img.width);
		layer = newLayer('image', scene, { ...common, src: 'data:image/png;base64,' + toBase64(await encodePng(img)), width, height: n('height', (width * img.height) / img.width) });
	}
	layer.name ||= l.kind;
	layer.transform.opacity.value = n('opacity', 100);
	layer.transform.rotation.value = n('rotation', 0);
	layer.transform.scale.value = [n('scale', 100), n('scale', 100)];
	for (const raw of (l.animations as unknown[] | undefined) ?? []) {
		const a = (typeof raw === 'string' ? { preset: raw } : raw) as { preset: PresetId; at?: number; duration?: number };
		const def = presetDef(a?.preset);
		if (!def) throw new ActionError(`${at}.animations: unknown preset "${a?.preset}". Call motion_options to list them.`, 'invalid_input');
		if (!def.layerKinds.includes(layer.kind)) throw new ActionError(`Preset ${def.id} does not apply to ${layer.kind} layers.`, 'invalid_input');
		const duration = a.duration === undefined ? presetDuration(def.id, scene.fps) : frame(a.duration);
		const from = a.at === undefined ? (def.group === 'exit' ? layer.end - duration : layer.start) : frame(a.at);
		applyPreset(layer, def.id, from, duration, scene);
	}
	return layer;
}

export { toLottie, writeDotLottie };

// ===================================================================== render e exportação

type Player = import('@lottiefiles/dotlottie-web').DotLottie;
let playerModule: Promise<typeof import('@lottiefiles/dotlottie-web')> | null = null;
function loadPlayer() {
	return (playerModule ??= (async () => {
		const m = await import('@lottiefiles/dotlottie-web');
		m.DotLottie.setWasmUrl('data:application/wasm;base64,' + toBase64(await loadAsset('lottie.wasm')));
		return m;
	})().catch((e) => {
		playerModule = null;
		throw e;
	}));
}

const MAX_SIDE = 4096;

export async function openRenderer(json: LottieJSON, scale: number, background: string | null) {
	const width = Math.max(2, Math.round(json.w * scale)), height = Math.max(2, Math.round(json.h * scale));
	if (Math.max(width, height) > MAX_SIDE) throw new ActionError(`Output too large: ${width}x${height} (limit ${MAX_SIDE}px). Lower "scale".`, 'invalid_input');
	const { DotLottie } = await loadPlayer();
	for (const f of (json.fonts?.list ?? []) as { fName?: string; fFamily?: string; fStyle?: string }[]) {
		const bold = /bold|black|heavy|[6-9]00/i.test(`${f.fName} ${f.fStyle}`);
		const data = await loadAsset(bold ? 'inter-700.ttf' : 'inter-400.ttf');
		for (const n of new Set([f.fName, f.fFamily])) if (n) await DotLottie.registerFont(n, data);
	}
	const player: Player = new DotLottie({ canvas: { width, height }, data: JSON.stringify(json), autoplay: false, useFrameInterpolation: false, layout: { fit: 'fill', align: [0.5, 0.5] } });
	await new Promise<void>((ok, fail) => {
		const timer = setTimeout(() => fail(new ActionError('Timed out loading the animation.')), 30_000);
		const done = (f: () => void) => () => { clearTimeout(timer); f(); };
		player.addEventListener('load', done(ok));
		player.addEventListener('loadError', done(() => fail(new ActionError('Could not render this Lottie file.'))));
	});
	return {
		width, height,
		frame(at: number): Rgba {
			player.setFrame(Math.min(Math.max(0, at), Math.max(0, player.totalFrames - 0.01)));
			const img = player.buffer ? { width, height, data: new Uint8ClampedArray(player.buffer) } : blank(width, height);
			return background ? flatten(img, background) : img;
		},
		destroy: () => player.destroy()
	};
}
type Renderer = Awaited<ReturnType<typeof openRenderer>>;

export type VideoOptions = { scale: number; fps?: number; quality: number; background?: string; loop: boolean };
export type VideoFormat = 'gif' | 'mp4' | 'webm' | 'png-sequence';
export const MIMES = { json: 'application/json', lottie: 'application/zip', gif: 'image/gif', mp4: 'video/mp4', webm: 'video/webm', 'png-sequence': 'application/zip', png: 'image/png' } as const;
const MAX_FRAMES = 1800;

export async function exportFrame(json: LottieJSON, frame: number, o: Pick<VideoOptions, 'scale' | 'background'>): Promise<Uint8Array> {
	const r = await openRenderer(json, o.scale, o.background ?? null);
	try {
		return await encodePng(r.frame(frame));
	} finally {
		r.destroy();
	}
}

export async function exportVideo(json: LottieJSON, format: VideoFormat, o: VideoOptions) {
	const total = Math.max(1, json.op - json.ip), seconds = total / json.fr;
	const fps = Math.min(o.fps ?? json.fr, format === 'gif' ? 50 : 60);
	const count = Math.max(1, Math.round(seconds * fps));
	if (count > MAX_FRAMES) throw new ActionError(`Too many frames (${count}, limit ${MAX_FRAMES}). Lower "fps" or trim the animation.`, 'invalid_input');
	const video = format === 'mp4' || format === 'webm';
	const r = await openRenderer(json, o.scale, o.background ?? (video ? '#ffffff' : null));
	const at = (i: number) => r.frame((i * json.fr) / fps);
	try {
		const bytes = format === 'gif' ? await gif(r, at, count, fps, o) : format === 'mp4' ? await mp4(r, at, count, fps, o.quality) : format === 'webm' ? await webm(r, at, count, fps, o.quality) : await sequence(at, count);
		return { bytes, width: format === 'mp4' ? r.width & ~1 : r.width, height: format === 'mp4' ? r.height & ~1 : r.height, frames: count, fps, seconds };
	} finally {
		r.destroy();
	}
}

type FrameAt = (i: number) => Rgba;

async function gif(r: Renderer, at: FrameAt, count: number, fps: number, o: VideoOptions) {
	// @ts-ignore gifenc não publica tipos
	const mod = await import('gifenc');
	const { GIFEncoder, quantize, applyPalette } = (mod.GIFEncoder ? mod : mod.default) as GifEnc;
	const transparent = !o.background;
	// Paleta global de quadros amostrados: as cores não "piscam" entre quadros.
	const samples = Math.min(count, 8), step = Math.max(1, Math.ceil((r.width * r.height * samples) / 600_000)) * 4;
	const pool: number[] = [];
	for (let s = 0; s < samples; s++) {
		const { data } = at(Math.floor((s * count) / samples));
		for (let p = 0; p < data.length; p += step) if (!transparent || data[p + 3] >= 128) pool.push(data[p], data[p + 1], data[p + 2], 255);
	}
	if (!pool.length) pool.push(0, 0, 0, 255);
	const colors = quantize(new Uint8Array(pool), Math.max(8, Math.round(32 + o.quality * 224)) - (transparent ? 1 : 0), { format: 'rgb565' });
	const palette = transparent ? [[0, 0, 0], ...colors] : colors;
	const enc = GIFEncoder();
	for (let i = 0; i < count; i++) {
		const { data } = at(i), index = applyPalette(data, colors, 'rgb565');
		if (transparent) for (let n = 0; n < index.length; n++) index[n] = data[n * 4 + 3] < 128 ? 0 : index[n] + 1;
		enc.writeFrame(index, r.width, r.height, {
			palette: i ? undefined : palette, delay: (Math.round(((i + 1) * 100) / fps) - Math.round((i * 100) / fps)) * 10,
			repeat: o.loop ? 0 : -1, transparent, transparentIndex: 0, dispose: transparent ? 2 : -1
		});
	}
	enc.finish();
	return enc.bytes();
}

/** O pacote só publica um script clássico (`var HME = …`), então ele é avaliado aqui em vez de importado. */
let h264: Promise<typeof import('h264-mp4-encoder')> | null = null;
const loadH264 = () => (h264 ??= loadAsset('h264.js').then((b) => new Function(new TextDecoder().decode(b) + '\n;return HME')()));

async function mp4(r: Renderer, at: FrameAt, count: number, fps: number, quality: number) {
	const enc = await (await loadH264()).createH264MP4Encoder();
	const w = r.width & ~1, h = r.height & ~1; // H.264 4:2:0 exige lados pares
	enc.width = w;
	enc.height = h;
	enc.frameRate = fps;
	enc.quantizationParameter = Math.round(42 - quality * 28);
	enc.initialize();
	for (let i = 0; i < count; i++) {
		const f = at(i);
		let { data } = f;
		if (w !== f.width || h !== f.height) {
			data = new Uint8ClampedArray(w * h * 4);
			for (let y = 0; y < h; y++) data.set(f.data.subarray(y * f.width * 4, (y * f.width + w) * 4), y * w * 4);
		}
		enc.addFrameRgba(data as unknown as Uint8Array);
	}
	enc.finalize();
	const out = enc.FS.readFile(enc.outputFilename).slice();
	enc.delete();
	return out;
}

function vp8Payload(webp: Uint8Array): Uint8Array {
	const v = new DataView(webp.buffer, webp.byteOffset, webp.byteLength);
	for (let p = 12; p + 8 <= webp.length;) {
		const id = String.fromCharCode(...webp.subarray(p, p + 4)), size = v.getUint32(p + 4, true);
		if (id === 'VP8 ') return webp.slice(p + 8, p + 8 + size);
		p += 8 + size + (size & 1);
	}
	throw new ActionError('Could not encode the video frame.');
}

async function webm(r: Renderer, at: FrameAt, count: number, fps: number, quality: number) {
	const dur = 1000 / fps, chunks = [];
	for (let i = 0; i < count; i++) chunks.push({ data: vp8Payload(await encodeLossy(at(i), 'webp', { quality: Math.min(0.95, quality) })), key: true, ts: i * dur, dur });
	return muxWebm(chunks, { width: r.width, height: r.height, codecId: 'V_VP8', alpha: false, durationMs: count * dur });
}

async function sequence(at: FrameAt, count: number) {
	const zip: Zippable = {}, pad = String(count).length;
	for (let i = 0; i < count; i++) zip[`frame-${String(i + 1).padStart(pad, '0')}.png`] = [await encodePng(at(i)), { level: 0 }];
	return zipSync(zip);
}
