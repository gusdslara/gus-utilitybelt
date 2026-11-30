import { parseDiagram, type Diagram } from './model.ts';

let connection: Promise<IDBDatabase> | undefined;
function database() {
	connection ??= new Promise<IDBDatabase>((resolve, reject) => {
		const request = indexedDB.open('gus-diagrams', 1);
		request.onupgradeneeded = () => request.result.createObjectStore('projects', { keyPath: 'id' });
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	}).catch((error) => {
		connection = undefined;
		throw error;
	});
	return connection;
}

async function transaction<T>(mode: IDBTransactionMode, perform: (store: IDBObjectStore) => IDBRequest<T>) {
	const db = await database();
	return new Promise<T>((resolve, reject) => {
		const tx = db.transaction('projects', mode);
		const request = perform(tx.objectStore('projects'));
		tx.oncomplete = () => resolve(request.result);
		tx.onabort = () => reject(tx.error);
	});
}

type LocalProject = { id: string; updated: number; diagram: Diagram };
export const listLegacyDiagrams = () => transaction<LocalProject[]>('readonly', (store) => store.getAll()).then((entries) =>
	entries.flatMap(({ diagram, updated }) => {
		try { return [{ diagram: parseDiagram(diagram), updated }]; }
		catch { return []; }
	}));
