/// <reference lib="webworker" />
import { version } from '$app/env';

/**
 * Utility Belt instalável: a página inicial fica no aparelho e cada ferramenta aberta uma vez continua abrindo sem internet.
 * Nunca passa pelo cache: API, dados de quem está logado, downloads parciais e a checagem de versão.
 */
const sw = globalThis as unknown as ServiceWorkerGlobalScope;
const PREFIX = 'utilitybelt-';
const CACHE = PREFIX + version;
const HOME = sw.registration.scope;
const SHELL = HOME + '__shell';
const BYPASS = /^\/(cli|run)(\/|$)|\.(json|txt|xml)$/;
/** Baixados na instalação; os demais arquivos do build entram no cache quando são usados. */
const PRECACHE = [] as string[];

sw.addEventListener('install', (event) => {
	event.waitUntil(
		(async () => {
			const cache = await caches.open(CACHE);
			const page = await fetch(HOME, { cache: 'no-cache' });
			if (!page.ok) throw new Error('página inicial: ' + page.status);
			const html = await page.text();
			await cache.put(SHELL, new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } }));
			await cache.addAll([...new Set([...PRECACHE, ...assetsOf(html)])]);
		})()
	);
});

/** Scripts e estilos que a página inicial pede. */
function assetsOf(html: string): string[] {
	return [...html.matchAll(/["'(]([^"'()\s]*_app\/immutable\/[^"'()\s]+\.(?:js|css|woff2))["')]/g)].map((m) => new URL(m[1]!, HOME).href);
}

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			for (const key of await caches.keys()) if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
			await sw.clients.claim();
		})()
	);
});

sw.addEventListener('message', (event) => {
	if (event.data?.type === 'SKIP_WAITING') void sw.skipWaiting();
});

sw.addEventListener('fetch', (event) => {
	const { request } = event;
	const url = new URL(request.url);
	if (request.method !== 'GET' || url.origin !== sw.location.origin || BYPASS.test(url.pathname)) return;
	if (request.headers.has('range') || url.searchParams.has('_glv')) return;
	if (request.mode === 'navigate') event.respondWith(navigate(request));
	else if (url.pathname.includes('/_app/immutable/') || PRECACHE.includes(url.href)) event.respondWith(stored(request));
});

async function navigate(request: Request): Promise<Response> {
	const cache = await caches.open(CACHE);
	try {
		const page = await fetch(request);
		if (page.ok && !page.redirected) await cache.put(request, page.clone());
		return page;
	} catch {
		return (await cache.match(request, { ignoreSearch: true })) ?? (await cache.match(SHELL)) ?? Response.error();
	}
}

async function stored(request: Request): Promise<Response> {
	const cache = await caches.open(CACHE);
	const hit = await cache.match(request);
	if (hit) return hit;
	const fresh = await fetch(request);
	if (fresh.ok) await cache.put(request, fresh.clone());
	return fresh;
}
