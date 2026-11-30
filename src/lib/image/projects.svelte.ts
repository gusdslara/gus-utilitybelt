import { doc, type Layer } from './doc.svelte.ts';
import { editor } from './editor.svelte.ts';
import { canvasToBlob, ctx2d, makeCanvas } from './render.ts';
import { encodeImage, readImage } from '#lib/projects/image.ts';
import { markOpened, saveProject, type Project } from '#lib/projects/storage.ts';
import { projectsUi } from '#lib/projects/ui.svelte.ts';

const raster = new WeakMap<Layer, { rev: number; canvas: HTMLCanvasElement; blob: Promise<Blob> }>();
let timer: ReturnType<typeof setTimeout> | undefined;
let savedRevision = -1;
let saving: Promise<unknown> = Promise.resolve();
export const imageSave = $state({ status: '' });

function layerImage(layer: Layer) {
	const cached = raster.get(layer);
	if (cached && cached.rev === layer.rev && cached.canvas === layer.canvas) return cached.blob;
	const blob = canvasToBlob(layer.canvas);
	raster.set(layer, { rev: layer.rev, canvas: layer.canvas, blob });
	void blob.catch(() => raster.delete(layer));
	return blob;
}

export function saveImageNow() {
	clearTimeout(timer);
	const id = doc.projectId, rev = doc.contentRev;
	if (!id || !doc.width || savedRevision === rev) return saving;
	savedRevision = rev;
	const info = { name: doc.name, width: doc.width, height: doc.height, active: doc.layers.findIndex((l) => l.id === doc.activeId) };
	const layers = doc.layers.map((l) => ({
		settings: { name: l.name, visible: l.visible, opacity: l.opacity, blend: l.blend, locked: l.locked,
			vector: $state.snapshot(l.vector), effects: $state.snapshot(l.effects) },
		image: l.vector ? null : layerImage(l)
	}));
	const scale = Math.min(1, 340 / Math.max(info.width, info.height));
	const canvas = makeCanvas(Math.max(1, Math.round(info.width * scale)), Math.max(1, Math.round(info.height * scale)));
	const ctx = ctx2d(canvas);
	ctx.scale(scale, scale);
	doc.composite(ctx);
	const preview = canvasToBlob(canvas).catch(() => undefined);
	const payload = encodeImage(info, layers);
	void payload.catch(() => {});
	imageSave.status = 'Salvando…';
	saving = saving.catch(() => {}).then(async () => {
		await saveProject({ id, title: info.name, kind: 'image', format: 'gusimage',
			details: `${info.width} × ${info.height} · ${layers.length} camadas`, payload: await payload, preview: await preview });
		if (doc.projectId === id && doc.contentRev === rev) imageSave.status = 'Salvo neste navegador';
	}).catch(() => {
		if (savedRevision === rev) savedRevision = -1;
		if (doc.projectId === id) imageSave.status = 'Falha ao salvar o projeto.';
	});
	return saving;
}

export function queueImageSave() {
	if (!doc.projectId) return;
	markOpened('image', doc.projectId);
	projectsUi.current.image = doc.projectId;
	if (savedRevision === doc.contentRev) return;
	clearTimeout(timer);
	timer = setTimeout(saveImageNow, 500);
}

export async function openImageProject(project: Project, active = () => true) {
	const result = await readImage(project.payload);
	if (!active()) return;
	editor.commitFloating();
	editor.finishText();
	doc.load({ ...result.doc, name: project.title }, undefined, project.id);
	doc.activeId = doc.layers[result.active]?.id ?? doc.activeId;
	savedRevision = doc.contentRev;
	queueImageSave();
	imageSave.status = 'Salvo neste navegador';
	requestAnimationFrame(() => { editor.fit(); editor.invalidate(); });
}
