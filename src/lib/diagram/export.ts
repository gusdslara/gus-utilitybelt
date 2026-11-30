import { buildPdfParts } from '#lib/image/convert-pure.ts';
import { bounds, type Diagram } from './model.ts';

const svgNamespace = 'http://www.w3.org/2000/svg';

export function exportSvg(source: SVGSVGElement, diagram: Diagram, background = '#10131d') {
	const { x, y, width, height } = bounds(diagram.nodes, 112);
	const svg = source.cloneNode(true) as SVGSVGElement;
	svg.querySelectorAll('[data-ui]').forEach((element) => element.remove());
	svg.querySelectorAll('[tabindex], [role], [aria-label], [class]').forEach((element) => {
		for (const attr of ['tabindex', 'role', 'aria-label', 'class']) element.removeAttribute(attr);
	});
	for (const [attr, value] of Object.entries({ width, height, viewBox: `${x} ${y} ${width} ${height}` })) svg.setAttribute(attr, String(value));
	const bg = document.createElementNS(svgNamespace, 'rect');
	for (const [attr, value] of Object.entries({ x, y, width, height, fill: background })) bg.setAttribute(attr, String(value));
	svg.prepend(bg);
	return new XMLSerializer().serializeToString(svg);
}

export const svgBlob = (svg: string) => new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });

export async function rasterize(source: Blob, width: number, height: number, scale = 2) {
	const image = new Image();
	const url = URL.createObjectURL(source);
	try {
		image.src = url;
		await image.decode();
		const canvas = document.createElement('canvas');
		const ratio = Math.min(scale, 4096 / Math.max(width, height));
		canvas.width = Math.max(1, Math.round(width * ratio));
		canvas.height = Math.max(1, Math.round(height * ratio));
		const ctx = canvas.getContext('2d');
		if (!ctx) throw new Error('Canvas unavailable');
		ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
		return canvas;
	} finally {
		URL.revokeObjectURL(url);
	}
}

export function canvasBlob(canvas: HTMLCanvasElement, type = 'image/png') {
	return new Promise<Blob>((resolve, reject) => {
		canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Image encoding failed')), type, .94);
	});
}

export async function diagramImage(source: SVGSVGElement, diagram: Diagram) {
	const { width, height } = bounds(diagram.nodes, 112);
	return rasterize(svgBlob(exportSvg(source, diagram)), width, height);
}

export async function diagramPdf(canvas: HTMLCanvasElement) {
	const blob = await canvasBlob(canvas, 'image/jpeg');
	const jpeg = new Uint8Array(await blob.arrayBuffer());
	const parts = buildPdfParts([{ jpeg, width: canvas.width, height: canvas.height }], 'image');
	return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}

export function download(blob: Blob, title: string, extension: string) {
	const name = title.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/, '') || 'diagrama';
	const url = URL.createObjectURL(blob);
	Object.assign(document.createElement('a'), { href: url, download: `${name}.${extension}` }).click();
	setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
