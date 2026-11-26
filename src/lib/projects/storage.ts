import { listLegacyDiagrams } from '#lib/diagram/storage.ts';

export type ProjectKind = 'diagram' | 'image' | 'motion';
export type ProjectFormat = 'gusmap' | 'gusimage' | 'gusmotion' | 'json';
export type Project = {
	id: string;
	kind: ProjectKind;
	format: ProjectFormat;
	title: string;
	details: string;
	payload: Blob;
	preview?: Blob;
	updated: number;
	favorite?: boolean;
	archived?: boolean;
	trashed?: boolean;
	deleted?: boolean;
	editorTitle?: string;
};

export type ProjectDraft = Pick<Project, 'id' | 'kind' | 'format' | 'title' | 'details' | 'payload' | 'preview'>;
const storeName = 'files';
const migrationKey = 'gus-projects.migrated-v1';
let connection: Promise<IDBDatabase> | undefined;
let migration: Promise<void> | undefined;
const listeners = new Set<() => void>();

function database() {
	connection ??= new Promise<IDBDatabase>((resolve, reject) => {
		const request = indexedDB.open('gus-local-projects', 1);
		request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: 'id' });
		request.onsuccess = () => {
			const db = request.result;
			db.onversionchange = () => { db.close(); connection = undefined; };
			resolve(db);
		};
		request.onerror = () => reject(request.error);
	}).catch((error) => { connection = undefined; throw error; });
	return connection;
}

async function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore, done: (value: T) => void) => void) {
	const db = await database();
	return new Promise<T>((resolve, reject) => {
		const tx = db.transaction(storeName, mode);
		let value: T;
		tx.oncomplete = () => resolve(value);
		tx.onabort = () => reject(tx.error ?? new Error('Operação cancelada'));
		run(tx.objectStore(storeName), (result) => { value = result; });
	});
}

const get = (id: string) => transaction<Project | undefined>('readonly', (store, done) => {
	const request = store.get(id);
	request.onsuccess = () => done(request.result);
});

function mutate(id: string, apply: (old?: Project) => Project | undefined) {
	return transaction<Project | undefined>('readwrite', (store, done) => {
		const request = store.get(id);
		request.onsuccess = () => {
			const entry = apply(request.result);
			if (entry) store.put(entry);
			done(entry);
		};
	});
}

export const jsonBlob = (data: unknown) => new Blob([JSON.stringify(data)], { type: 'application/json' });

async function migrate() {
	if (localStorage.getItem(migrationKey)) return;
	for (const { diagram, updated } of await listLegacyDiagrams()) {
		await mutate(diagram.id, (old) => old ?? {
			id: diagram.id, kind: 'diagram', format: 'gusmap', title: diagram.title,
			details: `${diagram.nodes.length} blocos · ${diagram.edges.length} conexões`, payload: jsonBlob(diagram), updated
		});
	}
	const raw = localStorage.getItem('ub_motion_scene');
	if (raw) {
		try {
			const { parseScene, serializeScene } = await import('#lib/motion/scene.ts');
			const scene = parseScene(raw);
			await mutate('legacy-motion', (old) => old ?? {
				id: 'legacy-motion', kind: 'motion', format: 'gusmotion', title: scene.name,
				details: `${scene.width} × ${scene.height} · ${(scene.frames / scene.fps).toFixed(1)} s`,
				payload: new Blob([serializeScene(scene)], { type: 'application/json' }), updated: Date.now()
			});
			if (!lastProject('motion')) markOpened('motion', 'legacy-motion');
		} catch (error) {
			if (!(error instanceof SyntaxError) && error instanceof DOMException) throw error;
		}
	}
	const legacyDiagram = localStorage.getItem('gus-diagrams.last');
	if (legacyDiagram && !lastProject('diagram')) markOpened('diagram', legacyDiagram);
	localStorage.setItem(migrationKey, '1');
}

export function initializeProjects() {
	migration ??= migrate().catch((error) => { migration = undefined; throw error; });
	return migration;
}

export function lastProject(kind: ProjectKind, format?: 'json') {
	try { return localStorage.getItem(`gus-projects.last.${format ?? kind}`); } catch { return null; }
}

export function markOpened(kind: ProjectKind, id: string, format?: 'json') {
	try { localStorage.setItem(`gus-projects.last.${format ?? kind}`, id); } catch { /* O projeto ainda fica no IndexedDB. */ }
}

export async function listProjects(kind?: ProjectKind) {
	await initializeProjects();
	const entries = await transaction<Project[]>('readonly', (store, done) => {
		const request = store.getAll();
		request.onsuccess = () => done(request.result);
	});
	return entries.filter((entry) => !entry.deleted && (!kind || entry.kind === kind)).sort((a, b) => b.updated - a.updated);
}

export async function getProject(id: string) {
	await initializeProjects();
	return get(id);
}

function changed() {
	for (const listener of listeners) listener();
}

export function observeProjects(listener: () => void) {
	listeners.add(listener);
	return () => { listeners.delete(listener); };
}

export async function saveProject(project: ProjectDraft) {
	await initializeProjects();
	const saved = await mutate(project.id, (old) => old?.trashed ? undefined : ({
		...old, ...project, preview: project.preview ?? old?.preview, updated: Date.now(),
		title: old?.editorTitle === project.title ? old.title : project.title,
		editorTitle: old?.editorTitle === project.title ? old.editorTitle : undefined
	}));
	if (!saved) throw new Error('Restaure o projeto da lixeira para voltar a salvar.');
	changed();
	return saved;
}

export async function addPreview(id: string, preview: Blob) {
	const added = await mutate(id, (old) => old && !old.preview && !old.trashed ? { ...old, preview } : undefined);
	if (added) changed();
}

export async function updateProject(id: string, changes: Pick<Partial<Project>, 'favorite' | 'archived' | 'trashed'>) {
	const updated = await mutate(id, (old) => old ? { ...old, ...changes } : undefined);
	changed();
	return updated;
}

export async function renameProject(id: string, title: string) {
	const updated = await mutate(id, (old) => old && !old.trashed ? { ...old, title, editorTitle: old.editorTitle ?? old.title } : undefined);
	if (!updated) throw new Error('O projeto não está disponível.');
	changed();
	return updated;
}

export async function duplicateProject(project: Project) {
	return saveProject({
		id: crypto.randomUUID(), title: `${project.title} — cópia`, kind: project.kind, format: project.format,
		details: project.details, payload: project.payload, preview: project.preview
	});
}

export async function removeProject(id: string) {
	await mutate(id, (old) => old?.trashed ? { ...old, deleted: true, title: '', details: '', payload: new Blob(), preview: undefined } : undefined);
	changed();
}

export function downloadProject(project: Project) {
	const url = URL.createObjectURL(project.payload);
	const name = project.title.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/, '') || 'projeto';
	Object.assign(document.createElement('a'), { href: url, download: `${name}.${project.format}` }).click();
	setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
