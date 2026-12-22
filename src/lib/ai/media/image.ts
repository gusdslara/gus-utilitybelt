// Motor de imagem das ações: decodifica, transforma e codifica RGBA puro com WASM/JS. Sem canvas nem DOM,
// então roda igual no navegador, no Node e no Bun.
import { encodeBmp, encodeIco, hasAlpha } from '../../image/io.ts';
import {
	MAXKB_MAX_ENCODES, MAXKB_MIN_Q, buildPdfBytes, icoSizesFor, outInfo, sniffBytes, type InKind, type OutId
} from '../../image/convert-pure.ts';
import { jpegInfo } from '../../pdf/writer.ts';
import { rotateRgba, type Rgba } from '../../scan/warp.ts';
import { ensureImageData, loadAsset, loadWasm } from '../assets.ts';
import { ActionError } from '../schema.ts';

export type { Rgba };
export const blank = (width: number, height: number): Rgba => ({ data: new Uint8ClampedArray(width * height * 4), width, height });
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const buffer = (b: Uint8Array) => b.slice().buffer as ArrayBuffer;
const plain = (d: { data: Uint8ClampedArray | Uint8Array; width: number; height: number }): Rgba => ({
	data: d.data instanceof Uint8ClampedArray ? d.data : new Uint8ClampedArray(d.data.buffer, d.data.byteOffset, d.data.length), width: d.width, height: d.height
});
const asImageData = (i: Rgba) => i as unknown as ImageData;

const MAX_PIXELS = 100_000_000;
function checkSize(w: number, h: number) {
	if (!(w > 0 && h > 0)) throw new ActionError('Invalid image size.');
	if (w * h > MAX_PIXELS) throw new ActionError(`Image too large: ${w}x${h} (limit: 100 megapixels).`, 'invalid_input');
}

// ===================================================================== SVG

let resvg: Promise<typeof import('@resvg/resvg-wasm')> | null = null;
export function loadResvg() {
	return (resvg ??= (async () => {
		const m = await import('@resvg/resvg-wasm');
		await m.initWasm(await loadWasm('resvg.wasm'));
		return m;
	})().catch((e) => {
		resvg = null;
		throw e;
	}));
}

export async function renderSvg(svg: string | Uint8Array, opts: { width?: number; scale?: number; fonts?: Uint8Array[] } = {}): Promise<Rgba> {
	const m = await loadResvg();
	const fonts = await Promise.all([loadAsset('inter-400.ttf'), loadAsset('inter-700.ttf'), loadAsset('mono-400.ttf')]);
	const r = new m.Resvg(svg, {
		font: { fontBuffers: [...(opts.fonts ?? []), ...fonts], defaultFontFamily: 'Inter', sansSerifFamily: 'Inter', serifFamily: 'Inter', monospaceFamily: 'JetBrains Mono' },
		fitTo: opts.width ? { mode: 'width', value: Math.round(opts.width) } : { mode: 'zoom', value: opts.scale ?? 1 }
	});
	try {
		const out = r.render();
		const { width, height } = out;
		const data = new Uint8ClampedArray(out.pixels);
		out.free();
		// O resvg entrega alfa pré-multiplicado; o resto do motor usa alfa simples.
		for (let i = 0; i < data.length; i += 4) {
			const a = data[i + 3];
			if (a && a < 255) for (let c = 0; c < 3; c++) data[i + c] = Math.round((data[i + c] * 255) / a);
		}
		return { data, width, height };
	} finally {
		r.free();
	}
}

// ===================================================================== decodificação

function orient(img: Rgba, o: number): Rgba {
	if (o === 2) return flip(img, 'horizontal');
	if (o === 3) return rotateRgba(img, 180);
	if (o === 4) return flip(img, 'vertical');
	if (o === 5) return flip(rotateRgba(img, 90), 'horizontal');
	if (o === 6) return rotateRgba(img, 90);
	if (o === 7) return flip(rotateRgba(img, 270), 'horizontal');
	if (o === 8) return rotateRgba(img, 270);
	return img;
}

/** Corpo DIB (BMP sem os 14 bytes do arquivo). `icoMask`: altura dobrada com máscara AND no fim. */
function decodeDib(b: Uint8Array, at: number, pixelsAt: number | null, icoMask = false): Rgba {
	const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
	const hdr = v.getUint32(at, true);
	if (hdr < 40) throw new ActionError('Unsupported BMP header.');
	const w = v.getInt32(at + 4, true);
	const rawH = v.getInt32(at + 8, true);
	const h = Math.abs(rawH) / (icoMask ? 2 : 1);
	const bpp = v.getUint16(at + 14, true);
	const comp = v.getUint32(at + 16, true);
	if (![0, 3, 6].includes(comp) || ![1, 4, 8, 16, 24, 32].includes(bpp)) throw new ActionError('Unsupported BMP compression.');
	checkSize(w, h);
	const used = v.getUint32(at + 32, true) || (bpp <= 8 ? 1 << bpp : 0);
	const masks = comp ? [40, 44, 48].map((o) => v.getUint32(at + o, true)) : bpp === 16 ? [0x7c00, 0x3e0, 0x1f] : [0xff0000, 0xff00, 0xff];
	const alphaMask = comp && (hdr >= 56 || comp === 6) ? v.getUint32(at + 52, true) : bpp === 32 && icoMask ? 0xff000000 : 0;
	const pal = at + hdr + (hdr === 40 && comp ? (comp === 6 ? 16 : 12) : 0);
	const start = pixelsAt ?? pal + (bpp <= 8 ? used * 4 : 0);
	const stride = Math.ceil((w * bpp) / 32) * 4;
	if (start + stride * h > b.length) throw new ActionError('Truncated BMP.');
	const chan = (px: number, mask: number) => {
		if (!mask) return 0;
		const shift = 31 - Math.clz32(mask & -mask);
		return Math.round((((px & mask) >>> shift) * 255) / (mask >>> shift));
	};
	const out = blank(w, h);
	for (let y = 0; y < h; y++) {
		const row = start + (rawH < 0 ? y : h - 1 - y) * stride;
		for (let x = 0; x < w; x++) {
			const o = (y * w + x) * 4;
			if (bpp <= 8) {
				const idx = (b[row + ((x * bpp) >> 3)] >> (8 - bpp - ((x * bpp) & 7))) & ((1 << bpp) - 1);
				const p = pal + idx * 4;
				out.data.set([b[p + 2], b[p + 1], b[p], 255], o);
			} else if (bpp === 24) out.data.set([b[row + x * 3 + 2], b[row + x * 3 + 1], b[row + x * 3], 255], o);
			else {
				const px = bpp === 16 ? v.getUint16(row + x * 2, true) : v.getUint32(row + x * 4, true);
				out.data.set([chan(px, masks[0]), chan(px, masks[1]), chan(px, masks[2]), alphaMask ? chan(px, alphaMask) : 255], o);
			}
		}
	}
	if (icoMask && (bpp < 32 || !out.data.some((n, i) => i % 4 === 3 && n))) {
		const m0 = start + stride * h, ms = Math.ceil(w / 32) * 4;
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
			const bit = (b[m0 + (h - 1 - y) * ms + (x >> 3)] >> (7 - (x & 7))) & 1;
			out.data[(y * w + x) * 4 + 3] = bit ? 0 : 255;
		}
	}
	return out;
}

async function decodeIcoFile(b: Uint8Array): Promise<Rgba> {
	const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
	const n = v.getUint16(4, true);
	const list = Array.from({ length: n }, (_, i) => 6 + i * 16).map((p) => ({ w: b[p] || 256, bpp: v.getUint16(p + 6, true), size: v.getUint32(p + 8, true), at: v.getUint32(p + 12, true) }));
	const best = list.sort((x, y) => y.w - x.w || y.bpp - x.bpp)[0];
	if (!best) throw new ActionError('Empty ICO.');
	const body = b.subarray(best.at, best.at + best.size);
	return body[0] === 0x89 ? decodePng(body) : decodeDib(body, 0, null, true);
}

async function decodePng(b: Uint8Array): Promise<Rgba> {
	ensureImageData();
	const m = await import('@jsquash/png/decode.js');
	await m.init(await loadWasm('png.wasm'));
	return plain(await m.default(buffer(b)));
}

let psdReady = false;
async function agPsd() {
	const psd = await import('ag-psd');
	if (!psdReady) {
		ensureImageData();
		psd.initializeCanvas(() => { throw new Error('canvas unavailable'); }, (w, h) => asImageData({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) } as Rgba)); // o polyfill do jsquash tem outra assinatura
		psdReady = true;
	}
	return psd;
}

type Pixels = Uint8Array | Uint8ClampedArray | Uint16Array | Float32Array;
function to8(d: Pixels): Uint8ClampedArray {
	if (d instanceof Uint8ClampedArray) return d;
	if (d instanceof Uint8Array) return new Uint8ClampedArray(d.buffer, d.byteOffset, d.length);
	return Uint8ClampedArray.from(d, d instanceof Uint16Array ? (v) => v >> 8 : (v) => v * 255);
}

async function decodePsd(b: Uint8Array): Promise<Rgba> {
	const psd = (await agPsd()).readPsd(buffer(b), { useImageData: true, skipThumbnail: true });
	const comp = psd.imageData ? { data: to8(psd.imageData.data as Pixels), width: psd.width, height: psd.height } : null;
	if (comp && (hasAlpha(comp) || !psd.children?.length)) return comp;
	const out = blank(psd.width, psd.height);
	const walk = (layers: typeof psd.children, alpha: number) => {
		for (const l of layers ?? []) {
			if (l.hidden) continue;
			const a = alpha * (l.opacity ?? 1);
			if (l.children) walk(l.children, a);
			else if (l.imageData?.width) drawOver(out, { data: to8(l.imageData.data as Pixels), width: l.imageData.width, height: l.imageData.height }, l.left ?? 0, l.top ?? 0, a);
		}
	};
	walk(psd.children, 1);
	return comp && !hasAlpha(out) ? comp : out;
}

async function decodeHeic(b: Uint8Array): Promise<Rgba> {
	// @ts-ignore o pacote não publica tipos para o bundle ESM
	const mod = await import('libheif-js/libheif-wasm/libheif-bundle.mjs');
	const lib = await mod.default();
	const image = new lib.HeifDecoder().decode(b)[0];
	if (!image) throw new ActionError('Could not decode this HEIC file.');
	const out = blank(image.get_width(), image.get_height());
	await new Promise<void>((ok, fail) => image.display(out, (r: unknown) => (r ? ok() : fail(new ActionError('Could not decode this HEIC file.')))));
	image.free?.();
	return out;
}

export type Decoded = { img: Rgba; kind: InKind };

export async function decodeImage(bytes: Uint8Array, name = '', opts: { svgWidth?: number } = {}): Promise<Decoded> {
	const kind = sniffBytes(bytes.subarray(0, 4096), name);
	ensureImageData();
	const img = await decodeKind(kind, bytes, opts);
	checkSize(img.width, img.height);
	return { img, kind };
}

async function decodeKind(kind: InKind, bytes: Uint8Array, opts: { svgWidth?: number }): Promise<Rgba> {
	switch (kind) {
		case 'png': return decodePng(bytes);
		case 'jpeg': {
			const m = await import('@jsquash/jpeg/decode.js');
			await m.init(await loadWasm('jpeg-dec.wasm'));
			return orient(plain(await m.default(buffer(bytes), { preserveOrientation: false })), jpegInfo(bytes)?.orientation ?? 1);
		}
		case 'webp': {
			const m = await import('@jsquash/webp/decode.js');
			await m.init(await loadWasm('webp-dec.wasm'));
			return plain(await m.default(buffer(bytes)));
		}
		case 'avif': {
			const m = await import('@jsquash/avif/decode.js');
			await m.init(await loadWasm('avif-dec.wasm'));
			const r = await m.default(buffer(bytes));
			if (!r) throw new ActionError('Could not decode this AVIF file.');
			return plain(r as { data: Uint8ClampedArray; width: number; height: number });
		}
		case 'gif': {
			// @ts-ignore omggif não publica tipos
			const { GifReader } = await import('omggif');
			const r = new GifReader(bytes);
			const out = blank(r.width, r.height);
			r.decodeAndBlitFrameRGBA(0, out.data);
			return out;
		}
		case 'bmp': return decodeDib(bytes, 14, new DataView(bytes.buffer, bytes.byteOffset).getUint32(10, true));
		case 'ico': return decodeIcoFile(bytes);
		case 'tiff': {
			const mod = await import('utif2');
			const UTIF = (mod as unknown as { default?: typeof mod }).default ?? mod;
			const buf = buffer(bytes);
			const ifds = UTIF.decode(buf);
			const ifd = ifds.find((d) => (d as unknown as { t256?: number[] }).t256) ?? ifds[0];
			if (!ifd) throw new ActionError('TIFF without images.');
			UTIF.decodeImage(buf, ifd);
			return plain({ data: UTIF.toRGBA8(ifd), width: ifd.width as number, height: ifd.height as number });
		}
		case 'psd': return decodePsd(bytes);
		case 'heic': return decodeHeic(bytes);
		case 'svg': return renderSvg(bytes, opts.svgWidth ? { width: opts.svgWidth } : {});
		default: throw new ActionError('Unknown image format. Supported: JPG, PNG, WebP, AVIF, GIF, BMP, ICO, SVG, HEIC, TIFF, PSD.', 'invalid_input');
	}
}

// ===================================================================== geometria e composição

export function flip(img: Rgba, axis: 'horizontal' | 'vertical'): Rgba {
	const { width: w, height: h } = img;
	const src = new Uint32Array(img.data.slice().buffer), out = blank(w, h), dst = new Uint32Array(out.data.buffer);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) dst[y * w + x] = src[axis === 'horizontal' ? y * w + (w - 1 - x) : (h - 1 - y) * w + x];
	return out;
}

/** Recorta; áreas fora da imagem ficam transparentes. */
export function crop(img: Rgba, x: number, y: number, w: number, h: number): Rgba {
	checkSize(w, h);
	const out = blank(w, h);
	const x0 = Math.max(0, x), x1 = Math.min(img.width, x + w);
	for (let yy = Math.max(0, y); yy < Math.min(img.height, y + h) && x1 > x0; yy++) {
		out.data.set(img.data.subarray((yy * img.width + x0) * 4, (yy * img.width + x1) * 4), ((yy - y) * w + (x0 - x)) * 4);
	}
	return out;
}

/** Mescla `top` sobre `base` (no lugar) em (x, y). */
export function drawOver(base: Rgba, top: Rgba, x: number, y: number, opacity = 1) {
	for (let yy = Math.max(0, -y); yy < top.height && yy + y < base.height; yy++) {
		for (let xx = Math.max(0, -x); xx < top.width && xx + x < base.width; xx++) {
			const s = (yy * top.width + xx) * 4, d = ((yy + y) * base.width + xx + x) * 4;
			const a = (top.data[s + 3] / 255) * opacity;
			if (!a) continue;
			const b = base.data[d + 3] / 255, o = a + b * (1 - a);
			for (let c = 0; c < 3; c++) base.data[d + c] = (top.data[s + c] * a + base.data[d + c] * b * (1 - a)) / o;
			base.data[d + 3] = o * 255;
		}
	}
	return base;
}

export function parseHex(hex: string): [number, number, number] {
	const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
	if (!m) throw new ActionError(`Invalid color "${hex}". Use #rrggbb.`, 'invalid_input');
	const s = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
	return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)) as [number, number, number];
}

export function flatten(img: Rgba, background: string): Rgba {
	const [r, g, b] = parseHex(background);
	const out = { ...img, data: new Uint8ClampedArray(img.data) };
	for (let i = 0; i < out.data.length; i += 4) {
		const a = out.data[i + 3] / 255;
		if (a === 1) continue;
		out.data[i] = out.data[i] * a + r * (1 - a);
		out.data[i + 1] = out.data[i + 1] * a + g * (1 - a);
		out.data[i + 2] = out.data[i + 2] * a + b * (1 - a);
		out.data[i + 3] = 255;
	}
	return out;
}

/** Área com conteúdo (alfa > 0; em imagem opaca, o que difere da cor do canto). */
export function contentBox(img: Rgba, tolerance = 8) {
	const { data: d, width: w, height: h } = img, alpha = hasAlpha(img);
	let x0 = w, y0 = h, x1 = -1, y1 = -1;
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const i = (y * w + x) * 4;
		if (alpha ? d[i + 3] > 0 : Math.abs(d[i] - d[0]) > tolerance || Math.abs(d[i + 1] - d[1]) > tolerance || Math.abs(d[i + 2] - d[2]) > tolerance) {
			x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
		}
	}
	return x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

const lanczos = (x: number) => {
	if (x === 0) return 1;
	if (Math.abs(x) >= 3) return 0;
	const p = Math.PI * x;
	return (3 * Math.sin(p) * Math.sin(p / 3)) / (p * p);
};

function kernel(src: number, dst: number) {
	const ratio = src / dst, scale = Math.max(1, ratio), reach = 3 * scale;
	return Array.from({ length: dst }, (_, i) => {
		const c = (i + 0.5) * ratio - 0.5, from = Math.max(0, Math.ceil(c - reach)), to = Math.min(src - 1, Math.floor(c + reach));
		const w = Float32Array.from({ length: to - from + 1 }, (_, k) => lanczos((from + k - c) / scale));
		const sum = w.reduce((a, b) => a + b, 0) || 1;
		return { from, w: w.map((v) => v / sum) };
	});
}

/** Lanczos3 separável com alfa pré-multiplicado (sem halos nas bordas transparentes). */
export function resize(img: Rgba, w: number, h: number): Rgba {
	const { width: sw, height: sh, data } = img;
	if (sw === w && sh === h) return img;
	checkSize(w, h);
	const kx = kernel(sw, w), ky = kernel(sh, h), mid = new Float32Array(w * sh * 4);
	for (let y = 0; y < sh; y++) for (let x = 0; x < w; x++) {
		const { from, w: ws } = kx[x];
		let r = 0, g = 0, b = 0, a = 0;
		for (let k = 0, i = (y * sw + from) * 4; k < ws.length; k++, i += 4) {
			const al = data[i + 3] * ws[k];
			r += data[i] * al; g += data[i + 1] * al; b += data[i + 2] * al; a += al;
		}
		const o = (y * w + x) * 4;
		mid[o] = r; mid[o + 1] = g; mid[o + 2] = b; mid[o + 3] = a;
	}
	const out = blank(w, h);
	for (let y = 0; y < h; y++) {
		const { from, w: ws } = ky[y];
		for (let x = 0; x < w; x++) {
			let r = 0, g = 0, b = 0, a = 0;
			for (let k = 0, i = (from * w + x) * 4; k < ws.length; k++, i += w * 4) {
				r += mid[i] * ws[k]; g += mid[i + 1] * ws[k]; b += mid[i + 2] * ws[k]; a += mid[i + 3] * ws[k];
			}
			const o = (y * w + x) * 4;
			if (a > 0) {
				out.data[o] = r / a; out.data[o + 1] = g / a; out.data[o + 2] = b / a; out.data[o + 3] = a;
			}
		}
	}
	return out;
}

/** Giro livre (graus, sentido horário), aumentando a área para caber tudo. */
export function rotate(img: Rgba, degrees: number): Rgba {
	const deg = ((degrees % 360) + 360) % 360;
	if (deg % 90 === 0) return deg ? rotateRgba(img, deg as 90 | 180 | 270) : img;
	const t = (deg * Math.PI) / 180, cos = Math.cos(t), sin = Math.sin(t), { width: w, height: h, data } = img;
	const W = Math.ceil(Math.abs(w * cos) + Math.abs(h * sin)), H = Math.ceil(Math.abs(w * sin) + Math.abs(h * cos));
	checkSize(W, H);
	const out = blank(W, H);
	for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
		const dx = x + 0.5 - W / 2, dy = y + 0.5 - H / 2;
		const sx = dx * cos + dy * sin + w / 2 - 0.5, sy = -dx * sin + dy * cos + h / 2 - 0.5;
		const x0 = Math.floor(sx), y0 = Math.floor(sy);
		let r = 0, g = 0, b = 0, a = 0;
		for (const [px, py] of [[x0, y0], [x0 + 1, y0], [x0, y0 + 1], [x0 + 1, y0 + 1]]) {
			if (px < 0 || py < 0 || px >= w || py >= h) continue;
			const i = (py * w + px) * 4, k = (1 - Math.abs(sx - px)) * (1 - Math.abs(sy - py)) * data[i + 3];
			r += data[i] * k; g += data[i + 1] * k; b += data[i + 2] * k; a += k;
		}
		if (a > 0) out.data.set([r / a, g / a, b / a, a], (y * W + x) * 4);
	}
	return out;
}

/** Multiplica o alfa por uma máscara (0..255). */
export function applyMask(img: Rgba, mask: Uint8ClampedArray, invert = false): Rgba {
	const out = { ...img, data: new Uint8ClampedArray(img.data) };
	for (let i = 0; i < mask.length; i++) out.data[i * 4 + 3] = (out.data[i * 4 + 3] * (invert ? 255 - mask[i] : mask[i])) / 255;
	return out;
}

export function maskImage(mask: Uint8ClampedArray, width: number, height: number): Rgba {
	const out = blank(width, height);
	for (let i = 0; i < mask.length; i++) out.data.set([mask[i], mask[i], mask[i], 255], i * 4);
	return out;
}

// ===================================================================== codificação

export async function encodePng(img: Rgba): Promise<Uint8Array> {
	const m = await import('@jsquash/png/encode.js');
	await m.init(await loadWasm('png.wasm'));
	// O codificador lê `data.buffer` inteiro: garante que o buffer tem só esta imagem.
	const own = img.data.byteLength === img.data.buffer.byteLength ? img : { ...img, data: img.data.slice() };
	return new Uint8Array(await m.default(asImageData(own)));
}

type Lossy = 'jpeg' | 'webp' | 'avif';
async function lossy(fmt: Lossy): Promise<(img: Rgba, q: number) => Promise<Uint8Array>> {
	if (fmt === 'jpeg') {
		const m = await import('@jsquash/jpeg/encode.js');
		await m.init(await loadWasm('jpeg-enc.wasm'));
		return async (i, quality) => new Uint8Array(await m.default(asImageData(i), { quality }));
	}
	if (fmt === 'webp') {
		const m = await import('@jsquash/webp/encode.js');
		await m.init(await loadWasm('webp-enc.wasm'));
		return async (i, quality) => new Uint8Array(await m.default(asImageData(i), { quality }));
	}
	const m = await import('@jsquash/avif/encode.js');
	await m.init(await loadWasm('avif-enc.wasm'));
	return async (i, quality) => new Uint8Array(await m.default(asImageData(i), { quality, speed: 7 }));
}

export type EncodeOptions = { quality?: number; maxKB?: number; background?: string; svgColors?: number; icoSizes?: number[]; pdfPage?: 'image' | 'a4' | 'letter'; name?: string };

export async function encodeLossy(img: Rgba, fmt: Lossy, o: EncodeOptions): Promise<Uint8Array> {
	const enc = await lossy(fmt), max = clamp(o.quality ?? 0.85, MAXKB_MIN_Q, 1);
	const at = (q: number) => enc(img, Math.round(q * 100));
	const first = await at(max), limit = (o.maxKB ?? 0) * 1024;
	if (!limit || first.length <= limit) return first;
	let lo = MAXKB_MIN_Q, hi = max, best = await at(lo);
	if (best.length > limit) return best;
	for (let i = 2; i < MAXKB_MAX_ENCODES && hi - lo > 0.01; i++) {
		const mid = (lo + hi) / 2, b = await at(mid);
		if (b.length <= limit) {
			best = b;
			lo = mid;
		} else hi = mid;
	}
	return best;
}

export type GifEnc = {
	GIFEncoder(): { writeFrame(i: Uint8Array, w: number, h: number, o?: Record<string, unknown>): void; finish(): void; bytes(): Uint8Array };
	quantize(d: Uint8Array | Uint8ClampedArray, max: number, o?: Record<string, unknown>): number[][];
	applyPalette(d: Uint8Array | Uint8ClampedArray, p: number[][], f?: string): Uint8Array;
};

async function encodeGif(img: Rgba): Promise<Uint8Array> {
	// @ts-ignore gifenc não publica tipos
	const mod = await import('gifenc');
	const { GIFEncoder, quantize, applyPalette } = (mod.GIFEncoder ? mod : mod.default) as GifEnc;
	const alpha = hasAlpha(img), format = alpha ? 'rgba4444' : 'rgb565';
	const palette = quantize(img.data, 256, alpha ? { format, oneBitAlpha: true } : { format });
	const ti = alpha ? palette.findIndex((p) => p[3] === 0) : -1;
	const gif = GIFEncoder();
	gif.writeFrame(applyPalette(img.data, palette, format), img.width, img.height, { palette, transparent: ti >= 0, transparentIndex: Math.max(0, ti), repeat: -1 });
	gif.finish();
	return gif.bytes();
}

type Tracer = { imagedataToSVG(i: Rgba, o: Record<string, unknown>): string };
async function traceSvg(img: Rgba, colors: number): Promise<Uint8Array> {
	// @ts-ignore imagetracerjs não publica tipos
	const mod = await import('imagetracerjs');
	const tracer = ((mod as { default?: Tracer }).default ?? mod) as Tracer;
	const k = Math.min(1, 1500 / Math.max(img.width, img.height));
	const small = k < 1 ? resize(img, Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k))) : img;
	const svg = tracer.imagedataToSVG(small, {
		numberofcolors: clamp(Math.round(colors), 2, 64), colorsampling: 2, colorquantcycles: 3, ltres: 1, qtres: 1, pathomit: 8,
		rightangleenhance: true, linefilter: false, blurradius: 0, strokewidth: 1, roundcoords: 1, viewbox: true, desc: false, scale: 1
	});
	return new TextEncoder().encode(svg
		.replace(/<path [^>]*opacity="0" [^>]*\/>/g, '')
		.replace(/^<svg viewBox="[^"]*" [^>]*>/, `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${img.width}" height="${img.height}" viewBox="0 0 ${small.width} ${small.height}">`));
}

export async function encodeImage(img: Rgba, fmt: OutId, o: EncodeOptions = {}): Promise<Uint8Array> {
	const bg = o.background ?? '#ffffff';
	switch (fmt) {
		case 'png': return encodePng(img);
		case 'jpeg': return encodeLossy(flatten(img, bg), 'jpeg', o);
		case 'webp':
		case 'avif': return encodeLossy(img, fmt, o);
		case 'pdf': return buildPdfBytes([{ jpeg: await encodeLossy(flatten(img, bg), 'jpeg', o), width: img.width, height: img.height }], o.pdfPage ?? 'image');
		case 'bmp': return encodeBmp(img, hasAlpha(img));
		case 'gif': return encodeGif(img);
		case 'ico': {
			const entries = [];
			for (const s of icoSizesFor(o.icoSizes ?? [], img.width, img.height)) {
				const k = s / Math.max(img.width, img.height), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
				const square = drawOver(blank(s, s), resize(img, w, h), Math.floor((s - w) / 2), Math.floor((s - h) / 2));
				entries.push({ width: s, height: s, png: await encodePng(square) });
			}
			return encodeIco(entries);
		}
		case 'tiff': {
			const mod = await import('utif2');
			const UTIF = (mod as unknown as { default?: typeof mod }).default ?? mod;
			return new Uint8Array(UTIF.encodeImage(new Uint8Array(img.data), img.width, img.height));
		}
		case 'psd': {
			const imageData = asImageData(img), { width, height } = img;
			const name = (o.name?.replace(/\.[^.]+$/, '') || 'Layer 1').slice(0, 250);
			return new Uint8Array((await agPsd()).writePsd({ width, height, imageData, children: [{ name, top: 0, left: 0, right: width, bottom: height, imageData }] }, { noBackground: true }));
		}
		case 'svg': return traceSvg(img, o.svgColors ?? 16);
	}
}

export const mimeOf = (fmt: OutId) => outInfo(fmt).mime;
export const extOf = (fmt: OutId) => outInfo(fmt).ext;
