<script lang="ts">
	import { untrack, onMount } from 'svelte';
	import { animate } from 'motion';
	import { replaceState } from '$app/navigation';
	import { categories, categoryLabel, toolTitle, toolDescription } from '#lib/tools/registry.ts';
	import { t } from '#lib/i18n/index.svelte.ts';
	import Dock from '#lib/components/Dock.svelte';
	import Editor from '#lib/components/Editor.svelte';
	import ToolView from '#lib/components/ToolView.svelte';
	import ClipboardView from '#lib/components/ClipboardView.svelte';
	import ApiConsole from '#lib/components/ApiConsole.svelte';
	import { clipboard } from '#lib/clipboard/history.svelte.ts';
	import { ui, type AppId } from '#lib/ai/ui.svelte.ts';
	import { PanelLeftOpen } from '@lucide/svelte';
	import type { Snippet } from 'svelte';
	import { abs } from '#lib/seo/site.ts';

	// Desktop do app (dock + janela). As rotas de SEO passam `imageView` (app Imagem renderizado no
	// servidor, para o conteúdo indexável sair no HTML) e `ownHead` (título/meta próprios).
	let { imageView, motionView, ownHead = false }: { imageView?: Snippet; motionView?: Snippet; ownHead?: boolean } = $props();

	let windowEl: HTMLElement | undefined = $state();
	let tabsEl: HTMLElement | undefined = $state();
	let urlReady = $state(false);

	const cat = $derived(categories.find((c) => c.id === ui.current) ?? null);
	const title = $derived(ui.current === 'editor' ? t('app.dock.editor') : ui.current === 'image' ? t('app.dock.image') : ui.current === 'motion' ? t('app.dock.motion') : ui.current === 'pdf' ? t('app.dock.pdf') : ui.current === 'clipboard' ? t('app.dock.clipboard') : ui.current === 'api' ? t('app.dock.api') : cat ? categoryLabel(cat.id) : '');

	// Ferramenta ativa da categoria: sempre uma aba selecionada (a primeira se nada vier da URL).
	const activeTool = $derived(cat ? (ui.openTool && cat.tools.includes(ui.openTool) ? ui.openTool : cat.tools[0]) : null);

	// Abas no topbar (padrão ARIA tabs): setas/Home/End trocam de ferramenta.
	function onTabKey(e: KeyboardEvent) {
		if (!cat || !activeTool) return;
		const i = cat.tools.indexOf(activeTool);
		const n = cat.tools.length;
		const next = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
		if (next < 0) return;
		e.preventDefault();
		ui.openTool = cat.tools[next];
		tabsEl?.querySelector<HTMLButtonElement>(`#tab-${cat.tools[next]}`)?.focus();
	}

	// Mantém a aba ativa visível quando a lista rola na horizontal (celular).
	$effect(() => {
		const id = activeTool;
		const el = tabsEl;
		if (!id || !el) return;
		untrack(() => el.querySelector<HTMLElement>(`#tab-${id}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
	});

	onMount(() => {
		// Link direto: /?app=dev&tool=uuid (ou só ?tool=uuid)
		ui.fromUrl(new URL(location.href));
		urlReady = true;
		clipboard.load();
		return clipboard.listen();
	});

	// Mantém a URL em sincronia: qualquer tela pode ser compartilhada ou aberta por uma IA.
	$effect(() => {
		const search = ui.toSearch();
		if (!urlReady) return;
		untrack(() => {
			if (location.search !== search) replaceState(location.pathname + search, {});
		});
	});

	// Dock: o item API e IA abre direto no modo automação (igual a ?app=api&automation=1).
	function selectApp(id: AppId) {
		ui.select(id);
		ui.automation = id === 'api';
	}

	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape' && ui.chromeless && !e.defaultPrevented) ui.automation = false;
	}

	// Etiqueta cada cópia com a ferramenta de onde veio.
	$effect(() => {
		const tool = cat?.tools.find((id) => id === ui.openTool);
		clipboard.source = tool ? toolTitle(tool) : title;
	});

	// Entrada suave da janela ao trocar de app (Motion, só transform/opacity).
	$effect(() => {
		void ui.current;
		const el = windowEl;
		if (!el) return;
		untrack(() => {
			const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
			if (reduce) return;
			animate(el, { opacity: [0.2, 1], transform: ['translateY(10px) scale(0.985)', 'translateY(0) scale(1)'] }, { duration: 0.38, ease: [0.2, 0.8, 0.2, 1] });
		});
	});
</script>

<svelte:head>
	{#if !ownHead}
		<title>{t('app.meta.title')}</title>
		<meta name="description" content={t('app.meta.description')} />
		<link rel="canonical" href={abs('/')} />
	{/if}
	<meta name="theme-color" content="#0b0d12" />
</svelte:head>

<svelte:window onkeydown={onKey} />

<main class="desktop" class:automation={ui.chromeless} aria-label="Gus Utility Belt">
	<div class="wallpaper" aria-hidden="true"></div>

	<section class="window" bind:this={windowEl} aria-label={title}>
		{#if cat}
			<header class="titlebar">
				<h1 id="win-title" class="title" title={t('app.toolsCount', { count: cat.tools.length })}>{title}</h1>
				<div class="tabs" role="tablist" aria-labelledby="win-title" bind:this={tabsEl}>
					{#each cat.tools as id (id)}
						{@const on = activeTool === id}
						<button class="tab" class:on role="tab" id={`tab-${id}`} data-tool={id} aria-selected={on} aria-controls={`panel-${id}`} tabindex={on ? 0 : -1} title={toolDescription(id)} onclick={() => (ui.openTool = id)} onkeydown={onTabKey}>
							{toolTitle(id)}
						</button>
					{/each}
				</div>
			</header>
		{/if}

		<div class="content">
			{#if ui.current === 'editor'}
				<Editor />
			{:else if ui.current === 'motion'}
				{#if motionView}
					{@render motionView()}
				{:else}
					{#await import('#lib/components/motion/MotionStudio.svelte') then m}
						<m.default />
					{/await}
				{/if}
			{:else if ui.current === 'pdf'}
				{#await import('#lib/components/pdf/PdfStudio.svelte') then m}
					<m.default />
				{/await}
			{:else if ui.current === 'image'}
				{#if imageView}
					{@render imageView()}
				{:else}
					<!-- Carregado sob demanda: o editor de imagens não pesa nos outros apps. -->
					{#await import('#lib/components/image/ImageEditor.svelte') then m}
						<m.default />
					{/await}
				{/if}
			{:else if ui.current === 'clipboard'}
				<ClipboardView />
			{:else if ui.current === 'api'}
				<ApiConsole />
			{:else if cat}
				{#key activeTool}
					<div class="panel" id={`panel-${activeTool}`} role="tabpanel" aria-labelledby={`tab-${activeTool}`}>
						<p class="desc">{toolDescription(activeTool!)}</p>
						<ToolView id={activeTool!} />
					</div>
				{/key}
			{/if}
		</div>
	</section>

	{#if ui.chromeless}
		<button class="exit-auto" onclick={() => (ui.automation = false)} data-ub="automation-exit" title={t('api.automationHint')}>
			<PanelLeftOpen size={16} aria-hidden="true" />
			<span>{t('api.automationExit')}</span>
			<kbd>Esc</kbd>
		</button>
	{:else}
		<Dock current={ui.current} onselect={selectApp} />
	{/if}
</main>

<style>
	.desktop { position: fixed; inset: 0; overflow: hidden; }
	.wallpaper {
		position: absolute; inset: 0;
		background:
			radial-gradient(900px 600px at 12% 8%, var(--wallpaper-1), transparent 60%),
			radial-gradient(800px 700px at 92% 20%, var(--wallpaper-2), transparent 60%),
			radial-gradient(1000px 800px at 50% 110%, var(--wallpaper-3), transparent 60%),
			var(--bg);
	}
	.window {
		position: absolute;
		left: 92px; right: 12px; top: 12px; bottom: 12px;
		display: flex; flex-direction: column;
		background: var(--surface);
		backdrop-filter: blur(28px) saturate(1.3);
		-webkit-backdrop-filter: blur(28px) saturate(1.3);
		border: 1px solid var(--border);
		border-radius: var(--radius-lg);
		box-shadow: var(--shadow-dock);
		overflow: hidden;
	}
	.titlebar {
		display: flex; align-items: center; gap: 16px; padding: 0 12px 0 20px; min-height: 52px;
		border-bottom: 1px solid var(--border);
		background: rgb(255 255 255 / 0.02);
	}
	.title { font-size: 1.05rem; font-weight: 650; letter-spacing: -0.01em; white-space: nowrap; flex-shrink: 0; }
	.tabs {
		flex: 1; min-width: 0; display: flex; align-items: center; gap: 2px; align-self: stretch;
		overflow-x: auto; scrollbar-width: none; overscroll-behavior-x: contain;
		mask-image: linear-gradient(90deg, #000 calc(100% - 24px), transparent);
	}
	.tabs::-webkit-scrollbar { display: none; }
	.tab {
		position: relative; flex-shrink: 0; height: 36px; padding: 0 12px; border: 0; border-radius: 9px;
		background: none; color: var(--text-2); font-size: 0.86rem; font-weight: 550; white-space: nowrap;
		transition: background 0.15s, color 0.15s;
	}
	.tab:hover { background: rgb(255 255 255 / 0.05); color: var(--text); }
	.tab:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
	.tab.on { color: var(--text); background: rgb(221 32 107 / 0.14); }
	.tab.on::after { content: ''; position: absolute; left: 12px; right: 12px; bottom: -8px; height: 2px; border-radius: 2px; background: var(--accent); }
	.content { flex: 1; min-height: 0; overflow: auto; }

	.panel { width: 100%; max-width: 1100px; margin: 0 auto; padding: var(--space-3) 20px 28px; animation: fade 0.22s var(--ease); }
	.panel .desc { margin: 0 0 var(--space-3); font-size: 0.86rem; color: var(--text-3); }
	@keyframes fade { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }

	@media (max-width: 720px) {
		.window { left: 6px; right: 6px; top: 6px; bottom: 76px; }
		.titlebar { flex-wrap: wrap; gap: 0; padding: 10px 0 0; }
		.title { padding: 0 16px 4px; }
		.tabs { flex-basis: 100%; padding: 0 8px 8px; }
		.tab { height: 44px; }
		.tab.on::after { bottom: 2px; }
		.panel { padding: var(--space-3) 14px 24px; }
	}
	/* Modo automação: sem dock, a janela ocupa a tela toda. */
	.desktop.automation .window { inset: 0; border: 0; border-radius: 0; box-shadow: none; }
	.exit-auto {
		position: fixed; right: 16px; bottom: 16px; z-index: 10;
		display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 12px 0 14px;
		border: 1px solid rgb(221 32 107 / 0.45); border-radius: 99px;
		background: var(--surface-solid); color: var(--text); font-size: 0.84rem; font-weight: 550;
		box-shadow: var(--shadow-dock);
		animation: fade 0.25s var(--ease);
		transition: background 0.15s, border-color 0.15s, transform 0.2s var(--ease);
	}
	.exit-auto:hover { border-color: var(--accent); transform: translateY(-1px); }
	.exit-auto:active { transform: none; }
	.exit-auto kbd { font-family: var(--mono); font-size: 0.7rem; color: var(--text-3); border: 1px solid var(--border); border-radius: 5px; padding: 1px 5px; }
	@media (max-width: 720px) { .exit-auto kbd { display: none; } }
	@media (prefers-reduced-motion: reduce) { .exit-auto, .panel { animation: none; transition: none; } }
</style>
