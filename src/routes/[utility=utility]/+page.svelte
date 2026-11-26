<script lang="ts">
	import { untrack } from 'svelte';
	import Desktop from '#lib/components/Desktop.svelte';
	import { ui, type AppId } from '#lib/ai/ui.svelte.ts';
	import { i18n } from '#lib/i18n/index.svelte.ts';
	import { abs, SITE_NAME } from '#lib/seo/site.ts';
	import { serializeJsonLd } from '#lib/seo/jsonld.ts';
	let { data } = $props();
	const entry = $derived(data.entry);
	const url = $derived(abs('/' + entry.slug));
	const apps: Record<string, AppId> = {
		'mapa-mental-local': 'diagram', 'editor-de-codigo-local': 'editor',
		'historico-da-area-de-transferencia': 'clipboard', 'console-de-api': 'api', 'ferramentas-dev': 'dev'
	};
	untrack(() => {
		i18n.pin('pt');
		if (entry.tool) ui.openToolById(entry.tool);
		else ui.select(apps[entry.slug]);
		ui.defaults = { app: ui.current, tool: ui.openTool, imageMode: 'edit', convertTo: null, motionMode: 'create' };
	});
</script>

<svelte:head>
	<title>{entry.title} | {SITE_NAME}</title>
	<meta name="description" content={entry.description} />
	<link rel="canonical" href={url} />
	<meta property="og:title" content={entry.title} />
	<meta property="og:description" content={entry.description} />
	<meta property="og:url" content={url} />
	{@html '<script type="application/ld+json">' + serializeJsonLd({ '@context': 'https://schema.org', '@type': entry.slug === 'ferramentas-dev' ? 'CollectionPage' : 'WebApplication', name: entry.title, description: entry.description, url, inLanguage: 'pt-BR', isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: abs('/') } }) + '</script>'}
</svelte:head>
<Desktop ownHead landingTool={entry.tool} mindMap={entry.slug === 'mapa-mental-local'}>
	{#snippet introduction()}
		<header data-sveltekit-reload><a href="/">{SITE_NAME}</a><h1>{entry.title}</h1><p>{entry.description}</p>
		</header>
	{/snippet}
</Desktop>
<style>
	header { padding: 1rem; }
	header a { color: inherit; }
</style>
