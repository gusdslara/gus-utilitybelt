// Scanner e PDF das ações: mesmas etapas do worker da tela (scan.worker.ts), sobre RGBA puro.
import { zlibSync } from 'fflate';
import { detectQuad } from '../../scan/detect.ts';
import { enhance, packBits, type ScanFilter } from '../../scan/enhance.ts';
import { dist, isFullQuad, outputSize, scaleQuad, type Quad, type Rotation } from '../../scan/geometry.ts';
import { rotateRgba, warpPerspective, type Rgba } from '../../scan/warp.ts';
import { QUALITY, layoutPage, targetPixels, type PdfSettings } from '../../pdf/layout.ts';
import { buildPdfParts, concatParts, jpegInfo, type PdfImage, type PdfInfo, type PdfPageSpec } from '../../pdf/writer.ts';
import { decodeImage, encodeLossy, flatten, resize } from './image.ts';

export type PageParams = { quad: Quad | null; rotation: Rotation; filter: ScanFilter; threshold: number };

const fit = (img: Rgba, side: number) => {
	const k = Math.min(1, side / Math.max(img.width, img.height));
	return resize(img, Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k)));
};

/** Bordas do documento em coordenadas 0..1 (ou null). */
export const detect = (img: Rgba) => detectQuad(flatten(fit(img, 640), '#ffffff'));

/** Recorte em perspectiva + filtro + giro. */
export function processPage(img: Rgba, p: PageParams, maxSide = Infinity, upscale = 1): Rgba {
	const { width: W, height: H } = img;
	let out: Rgba;
	if (p.quad && !isFullQuad(p.quad)) {
		const q = scaleQuad(p.quad, W, H);
		const size = outputSize(q, W, H, maxSide, true, upscale);
		const longest = Math.max(dist(q[0], q[1]), dist(q[3], q[2]), dist(q[0], q[3]), dist(q[1], q[2]));
		const s = Math.min(1, (1.3 * Math.max(size.w, size.h)) / longest);
		const sw = Math.max(1, Math.round(W * s)), sh = Math.max(1, Math.round(H * s));
		out = warpPerspective(flatten(resize(img, sw, sh), '#ffffff'), scaleQuad(q, sw / W, sh / H), size.w, size.h);
	} else {
		const k = Math.min(upscale, maxSide / Math.max(W, H));
		out = flatten(resize(img, Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k))), '#ffffff');
	}
	enhance(out, p.filter, { threshold: p.threshold });
	return rotateRgba(out, p.rotation);
}

function flate({ data, width, height }: Rgba): PdfImage {
	let gray = true;
	for (let i = 0; i < data.length && gray; i += 4) gray = data[i] === data[i + 1] && data[i] === data[i + 2];
	const colors = gray ? 1 : 3, raw = new Uint8Array(width * height * colors);
	for (let i = 0, j = 0; i < data.length; i += 4) for (let c = 0; c < colors; c++) raw[j++] = data[i + c];
	return { kind: 'flate', bytes: zlibSync(raw, { level: 6 }), width, height, bpc: 8, colors };
}

export type PdfSource = { bytes: Uint8Array; name: string; params: Omit<PageParams, 'quad'>; autoCrop: boolean };

async function pdfPage(src: PdfSource, settings: PdfSettings): Promise<PdfPageSpec> {
	const q = QUALITY[settings.quality];
	const { img } = await decodeImage(src.bytes, src.name);
	const found = src.autoCrop ? detect(img) : null;
	const p: PageParams = { ...src.params, quad: found?.quad ?? null };
	const info = jpegInfo(src.bytes);
	if (q.passthrough && !p.quad && !p.rotation && p.filter === 'original' && info && (info.components === 3 || info.components === 1) && info.orientation <= 1) {
		// JPEG sem edição entra como está: zero perda.
		return { ...layoutPage(info.width, info.height, settings), image: { kind: 'jpeg', bytes: src.bytes, width: info.width, height: info.height, gray: info.components === 1 } };
	}
	const nat = p.quad && !isFullQuad(p.quad) ? outputSize(scaleQuad(p.quad, img.width, img.height), img.width, img.height) : { w: img.width, h: img.height };
	const [nw, nh] = p.rotation % 180 ? [nat.h, nat.w] : [nat.w, nat.h];
	const { rect } = layoutPage(nw, nh, settings);
	const bw = p.filter === 'bw';
	const dpi = bw ? Math.max(300, isFinite(q.dpi) ? q.dpi : 300) : q.dpi;
	const target = targetPixels(nw, nh, rect, dpi);
	const out = bw
		? processPage(img, p, Math.min((Math.max(rect.w, rect.h) / 72) * dpi, 2 * Math.max(nw, nh)), 2)
		: processPage(img, p, Math.max(target.w, target.h));
	const image: PdfImage = bw
		? { kind: 'flate', bytes: zlibSync(packBits(out), { level: 9 }), width: out.width, height: out.height, bpc: 1, colors: 1 }
		: q.passthrough && !info
			? flate(out)
			: { kind: 'jpeg', bytes: await encodeLossy(out, 'jpeg', { quality: q.jpeg }), width: out.width, height: out.height };
	return { ...layoutPage(out.width, out.height, settings), image };
}

export async function createPdf(sources: PdfSource[], settings: PdfSettings, info: PdfInfo): Promise<Uint8Array> {
	const pages: PdfPageSpec[] = [];
	for (const s of sources) pages.push(await pdfPage(s, settings));
	return concatParts(buildPdfParts(pages, info));
}
