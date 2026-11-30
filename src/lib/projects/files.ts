import { jsonBlob, saveProject, type Project, type ProjectDraft } from './storage.ts';

export const acceptProjects = '.gusmap,.gusimage,.gusmotion,.lottie,.json,.psd,.png,.jpg,.jpeg,.webp,.gif,.svg,.avif,.bmp,.ico';
const titleOf = (file: File) => file.name.replace(/\.[^.]+$/, '') || 'Sem título';
const sceneDetails = (scene: { width: number; height: number; frames: number; fps: number }) =>
	`${scene.width} × ${scene.height} · ${(scene.frames / scene.fps).toFixed(1)} s`;

export async function importProject(file: File) {
	const extension = file.name.split('.').at(-1)?.toLowerCase();
	const id = crypto.randomUUID();
	let draft: ProjectDraft;
	if (extension === 'gusmap') {
		const { diagramDraft, readDiagram } = await import('./diagram.ts');
		draft = diagramDraft({ ...await readDiagram(file), id, title: titleOf(file) });
	} else if (extension === 'gusmotion' || extension === 'json') {
		const raw = JSON.parse(await file.text());
		if (extension === 'gusmotion' || raw?.format === 'gus-motion') {
			const { parseScene, serializeScene, SCENE_FORMAT } = await import('#lib/motion/scene.ts');
			if (raw?.format !== SCENE_FORMAT || !Array.isArray(raw.scene?.layers)) throw new Error('Cena de Motion inválida.');
			const scene = { ...parseScene(raw), name: titleOf(file) };
			draft = { id, kind: 'motion', format: 'gusmotion', title: scene.name, details: sceneDetails(scene),
				payload: new Blob([serializeScene(scene)], { type: 'application/json' }) };
		} else {
			const { parseLottieFile, info } = await import('#lib/motion/lottie-tools.ts');
			const { json } = await parseLottieFile(file, file.name);
			const meta = info(json);
			draft = { id, kind: 'motion', format: 'json', title: titleOf(file), details: `Lottie · ${meta.width} × ${meta.height} · ${meta.duration.toFixed(1)} s`, payload: jsonBlob(json) };
		}
	} else if (extension === 'lottie') {
		const { parseLottieFile, info } = await import('#lib/motion/lottie-tools.ts');
		const { json } = await parseLottieFile(file, file.name);
		const meta = info(json);
		draft = { id, kind: 'motion', format: 'json', title: titleOf(file), details: `Lottie · ${meta.width} × ${meta.height} · ${meta.duration.toFixed(1)} s`, payload: jsonBlob(json) };
	} else {
		const { inspectImage, encodeOpenedImage } = await import('./image.ts');
		if (extension === 'gusimage') {
			const { manifest } = await inspectImage(file);
			draft = { id, kind: 'image', format: 'gusimage', title: titleOf(file), details: `${manifest.width} × ${manifest.height} · ${manifest.layers.length} camadas`, payload: file };
		} else {
			const { openImageFile } = await import('#lib/image/io.ts');
			const opened = await openImageFile(file, file.name);
			draft = { id, kind: 'image', format: 'gusimage', title: titleOf(file), details: `${opened.width} × ${opened.height} · ${opened.layers.length} camadas`, payload: await encodeOpenedImage(opened) };
		}
	}
	return saveProject(draft);
}

export async function portableProject(project: Project) {
	if (project.format === 'gusmap') {
		const { readDiagram } = await import('./diagram.ts');
		const diagram = { ...await readDiagram(project.payload), id: project.id, title: project.title };
		return { ...project, payload: jsonBlob(diagram) };
	}
	if (project.format === 'gusmotion') {
		const { parseScene, serializeScene } = await import('#lib/motion/scene.ts');
		const scene = { ...parseScene(await project.payload.text()), name: project.title };
		return { ...project, payload: new Blob([serializeScene(scene)], { type: 'application/json' }) };
	}
	if (project.format === 'gusimage') {
		const { renameImage } = await import('./image.ts');
		return { ...project, payload: await renameImage(project.payload, project.title) };
	}
	return project;
}
