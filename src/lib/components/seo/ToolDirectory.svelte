<script lang="ts">
	import { Search, X, ArrowUpRight } from '@lucide/svelte';
	import { tick } from 'svelte';
	import { directory, utilities } from '#lib/seo/utilities.ts';
	import { categories, categoryLabel, toolTitle, toolDescription, type ToolId } from '#lib/tools/registry.ts';
	import { ui } from '#lib/ai/ui.svelte.ts';
	import { t } from '#lib/i18n/index.svelte.ts';

	let { dialog = $bindable() }: { dialog?: HTMLDialogElement } = $props();
	let query = $state('');
	const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
	const groups = $derived([
		...categories.map(category => ({
			title: categoryLabel(category.id),
			entries: category.tools.map(id => ({
				id: id as ToolId | undefined, title: toolTitle(id), description: toolDescription(id),
				href: '/' + utilities.find(item => item.tool === id)!.slug
			}))
		})),
		{ title: t('app.directory.apps'), entries: [
			{ id: undefined, title: t('app.dock.pdf'), description: '', href: '/?app=pdf' },
			...directory.filter(item => !('tool' in item)).map(item => ({
				id: undefined, title: item.title, description: '', href: '/' + item.slug
			}))
		] }
	].map(group => ({ ...group, entries: group.entries.filter(item =>
		normalize([group.title, item.title, item.description, item.href].join(' ')).includes(normalize(query.trim()))
	)})).filter(group => group.entries.length));

	async function openTool(event: MouseEvent, id?: ToolId) {
		if (!id || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
		event.preventDefault();
		dialog?.close();
		ui.openToolById(id);
		await tick();
		document.getElementById('workspace-title')?.focus();
	}
</script>

<dialog bind:this={dialog} aria-labelledby="directory-title" onkeydown={(event) => {
	event.stopPropagation();
	if (event.key === 'Escape' && !event.isComposing) {
		event.preventDefault();
		dialog?.close();
	}
}} onpaste={(event) => event.stopPropagation()} onclose={() => query = ''}>
	<div class="heading">
		<h2 id="directory-title">{t('app.directory.title')}</h2>
		<label class="search"><Search size={17} /><input type="search" bind:value={query} placeholder={t('common.search')} aria-label={t('common.search')} /></label>
		<button class="btn icon" aria-label={t('common.close')} onclick={() => dialog?.close()}><X size={18} /></button>
	</div>
	<nav class="ub-scroll" aria-label={t('app.directory.title')} data-sveltekit-reload>
		{#each groups as group}
			<section><h3>{group.title}</h3>
				<div class="links">
					{#each group.entries as entry}
						<a href={entry.href} onclick={(event) => openTool(event, entry.id)}>{entry.title}<ArrowUpRight size={14} /></a>
					{/each}
				</div>
			</section>
		{:else}<p role="status">{t('app.directory.empty')}</p>{/each}
	</nav>
</dialog>

<style>
	dialog { margin: auto; width: min(760px, calc(100% - 24px)); max-height: 85dvh; padding: 0; border: 1px solid var(--border); border-radius: var(--radius-lg); color: var(--text); background: var(--surface-solid); box-shadow: var(--shadow-dock); }
	dialog[open] { display: flex; flex-direction: column; }
	dialog::backdrop { background: rgb(0 0 0 / .65); backdrop-filter: blur(5px); }
	.heading { display: grid; grid-template-columns: 1fr auto; gap: 14px; padding: 19px; border-bottom: 1px solid var(--border); }
	h2, h3 { margin: 0; }
	h2 { font-size: 1.25rem; align-self: center; }
	.heading button { grid-area: 1 / 2; }
	.search { grid-column: 1 / -1; display: flex; align-items: center; gap: 9px; padding: 0 12px; background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--radius-sm); }
	.search:focus-within { border-color: var(--accent); }
	input { flex: 1; min-width: 0; padding: 10px 0; background: none; color: inherit; border: 0; outline: none; }
	nav { overflow: auto; padding: 16px 19px 22px; }
	section + section { margin-top: 20px; }
	h3 { font-size: .83rem; color: var(--text-2); margin-bottom: 7px; }
	.links { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); gap: 5px; }
	a { display: flex; align-items: center; justify-content: space-between; gap: 6px; color: inherit; padding: 10px; background: var(--surface-2); border-radius: 7px; text-decoration: none; font-size: .87rem; }
	a:hover, a:focus-visible { background: var(--surface-3); }
</style>
