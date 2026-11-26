<script lang="ts">
	import { categories, normalizeSearch, technologies, type Technology } from '#lib/diagram/catalog.ts';
	import TechIcon from './TechIcon.svelte';

	let { onpick }: { onpick: (tech: Technology) => void } = $props();
	let query = $state('');
	let category = $state('');
	const list = [...technologies.values()].sort((a, b) => a.name.localeCompare(b.name));
	const results = $derived.by(() => {
		const tokens = normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
		return list.filter((tech) => {
			const text = normalizeSearch([tech.name, tech.id, tech.search, tech.category].join(' '));
			return (!category || tech.category === category) && tokens.every((token) => text.includes(token));
		});
	});
	const recommended = $derived(!query.trim() && !category);
	const favorites = ['vps', 'vpc', 'public-subnet', 'private-subnet', 'gateway', 'waf', 'docker', 'kubernetes', 'nginx', 'cloudflare', 'postgresql', 'redis', 'react', 'nestjs', 'githubactions', 'grafana'];
</script>

<div class="filters">
	<label>Buscar tecnologia <input type="search" bind:value={query} placeholder="Ex. VPS, Postgres, Node.js" /></label>
	<label>Categoria <select bind:value={category}><option value="">Todas</option>{#each categories as item}<option value={item}>{item}</option>{/each}</select></label>
</div>
{#if recommended}
	<h3>Infraestrutura e tecnologias frequentes</h3>
	<div class="results">
		{#each favorites as key}
			{@const tech = technologies.get(key)!}
			<button onclick={() => onpick(tech)} title={tech.name}><TechIcon {tech} size={22} /><span>{tech.name}</span></button>
		{/each}
	</div>
{/if}
<h3>{recommended ? 'Catálogo' : 'Resultados'} <span>{results.length}</span></h3>
{#if !results.length}<p>Nenhuma tecnologia encontrada.</p>{/if}
<div class="results">
	{#each results as tech (tech.id)}
		<button onclick={() => onpick(tech)} title={tech.category}><TechIcon {tech} size={22} /><span>{tech.name}</span></button>
	{/each}
</div>

<style>
	.filters { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, .85fr); gap: 8px; }
	label { display: grid; gap: 4px; color: #bec8e0; font-size: .75rem; }
	input, select { min-width: 0; width: 100%; border: 1px solid #414961; border-radius: 7px; padding: 8px; color: #eef0fb; background: #171b29; }
	h3 { margin: 9px 0 2px; font-size: .76rem; color: #d8def0; }
	h3 span { margin-left: 6px; color: #b6a0fa; }
	.results { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 115px), 1fr)); gap: 6px; }
	button { min-width: 0; min-height: 58px; display: flex; align-items: center; text-align: left; gap: 7px; padding: 7px; background: #1b2031; border: 1px solid #353d55; border-radius: 8px; color: #edf1fc; font-size: .75rem; }
	button:hover { border-color: #a991fa; background: #2d2846; }
	button span { overflow-wrap: anywhere; }
	button :global(svg) { flex-shrink: 0; }
</style>
