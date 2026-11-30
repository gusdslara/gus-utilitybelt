import { canvasToBlob, ctx2d, makeCanvas } from '#lib/image/render.ts';
import { BLEND_MODES, SHAPES, defaultEffects, type Effects, type LayerInit, type OpenedDoc, type VectorData } from '#lib/image/types.ts';

const magic = 'GUSIMAGE1';
const headerSize = magic.length + 4;
type LayerSettings = Omit<LayerInit, 'canvas'>;
type LayerEntry = LayerSettings & { bytes: number };
type Manifest = { width: number; height: number; name: string; active: number; layers: LayerEntry[] };
type CapturedLayer = { settings: LayerSettings; image: Promise<Blob> | null };

export async function encodeImage(info: Omit<Manifest, 'layers'>, layers: CapturedLayer[]) {
	const images = await Promise.all(layers.map((layer) => layer.image));
	const manifest: Manifest = { ...info, layers: layers.map(({ settings }, i) => ({ ...settings, bytes: images[i]?.size ?? 0 })) };
	const body = new TextEncoder().encode(JSON.stringify(manifest));
	const header = new Uint8Array(headerSize);
	header.set(new TextEncoder().encode(magic));
	new DataView(header.buffer).setUint32(magic.length, body.byteLength);
	return new Blob([header, body, ...images.filter((image) => image !== null)], { type: 'application/octet-stream' });
}

export function encodeOpenedImage(doc: OpenedDoc) {
	return encodeImage({ name: doc.name, width: doc.width, height: doc.height, active: 0 }, doc.layers.map(({ canvas, ...settings }) => ({
		settings, image: settings.vector ? null : canvasToBlob(canvas)
	})));
}

export async function inspectImage(file: Blob) {
	const header = await file.slice(0, headerSize).arrayBuffer();
	if (new TextDecoder().decode(header.slice(0, magic.length)) !== magic || header.byteLength !== headerSize) throw new Error('Arquivo .gusimage inválido.');
	const length = new DataView(header).getUint32(magic.length);
	if (length > 8_000_000 || headerSize + length > file.size) throw new Error('Cabeçalho de imagem inválido.');
	const offset = headerSize + length;
	const manifest = JSON.parse(await file.slice(headerSize, offset).text()) as Manifest;
	const size = (value: number) => Number.isInteger(value) && value >= 1 && value <= 16384;
	if (!manifest || !size(manifest.width) || !size(manifest.height) || typeof manifest.name !== 'string'
		|| !Array.isArray(manifest.layers) || !manifest.layers.length
		|| manifest.layers.some((l) => !l || typeof l.name !== 'string' || !Number.isSafeInteger(l.bytes) || l.bytes < 0)
		|| manifest.layers.reduce((sum, l) => sum + l.bytes, offset) !== file.size) throw new Error('Projeto de imagem inválido.');
	return { manifest, offset };
}

function vectorSettings(value: VectorData | null | undefined) {
	if (!value) return null;
	const box = [value.x, value.y, value.w, value.h, value.rotation, value.strokeWidth];
	if (box.some((n) => !Number.isFinite(n)) || !value.fill || typeof value.stroke !== 'string') throw new Error('Camada vetorial inválida.');
	const paint = value.fill;
	if (paint.kind === 'solid' && typeof paint.color !== 'string') throw new Error('Preenchimento inválido.');
	if ((paint.kind === 'linear' || paint.kind === 'radial') && (!Array.isArray(paint.stops) || paint.stops.some((stop) =>
		!stop || typeof stop.color !== 'string' || !Number.isFinite(stop.offset)))) throw new Error('Gradiente inválido.');
	if (value.type === 'text' && typeof value.text === 'string' && typeof value.font === 'string' && Number.isFinite(value.size)) return value;
	if (value.type === 'shape' && SHAPES.includes(value.shape)) return value;
	throw new Error('Formato de camada vetorial inválido.');
}

function effectsSettings(value?: Effects): Effects {
	const safe = defaultEffects();
	for (const group of ['shadow', 'glow', 'outline', 'extrude'] as const) {
		const target = safe[group] as Record<string, string | boolean | number>;
		for (const key of Object.keys(target)) {
			const source = (value?.[group] as Record<string, unknown> | undefined)?.[key];
			if (typeof source === typeof target[key] && (typeof source !== 'number' || Number.isFinite(source))) {
				target[key] = source as string | boolean | number;
			}
		}
	}
	return safe;
}

export async function readImage(file: Blob): Promise<{ doc: OpenedDoc; active: number }> {
	const { manifest, offset } = await inspectImage(file);
	const { width, height, name, active } = manifest;
	const layers: LayerInit[] = [];
	let index = offset;
	for (const layer of manifest.layers) {
		const vector = vectorSettings(layer.vector);
		const canvas = makeCanvas(width, height);
		if (layer.bytes) {
			const image = await createImageBitmap(file.slice(index, index + layer.bytes, 'image/png'));
			try {
				if (image.width !== width || image.height !== height) throw new Error('Dimensões de camada inválidas.');
				ctx2d(canvas).drawImage(image, 0, 0);
			} finally { image.close(); }
		}
		index += layer.bytes;
		layers.push({
			canvas, name: layer.name, vector, effects: effectsSettings(layer.effects),
			opacity: Number.isFinite(layer.opacity) ? Math.max(0, Math.min(1, layer.opacity!)) : 1,
			blend: layer.blend && BLEND_MODES.includes(layer.blend) ? layer.blend : 'source-over',
			visible: layer.visible !== false, locked: layer.locked === true
		});
	}
	return { doc: { width, height, name, layers }, active };
}

export async function renameImage(file: Blob, name: string) {
	const { manifest, offset } = await inspectImage(file);
	const body = new TextEncoder().encode(JSON.stringify({ ...manifest, name }));
	const header = new Uint8Array(await file.slice(0, headerSize).arrayBuffer());
	new DataView(header.buffer).setUint32(magic.length, body.byteLength);
	return new Blob([header, body, file.slice(offset)], { type: file.type });
}
