<script lang="ts">
	import { untrack, onMount, tick } from 'svelte';
	import { animate } from 'motion';
	import { replaceState } from '$app/navigation';
	import { type ToolId, categories, categoryLabel, toolTitle, toolDescription } from '#lib/tools/registry.ts';
	import { t } from '#lib/i18n/index.svelte.ts';
	import ToolDirectory from './seo/ToolDirectory.svelte';
	import Dock from '#lib/components/Dock.svelte';
	import Editor from '#lib/components/Editor.svelte';
	import ToolView from '#lib/components/ToolView.svelte';
	import ClipboardView from '#lib/components/ClipboardView.svelte';
	import ApiConsole from '#lib/components/ApiConsole.svelte';
	import { projectsUi } from '#lib/projects/ui.svelte.ts';
	import { clipboard } from '#lib/clipboard/history.svelte.ts';
	import { ui, type AppId } from '#lib/ai/ui.svelte.ts';
	import { ArrowLeft, ArrowUpRight, LayoutGrid, PanelLeftOpen, KeyRound, Fingerprint, Hash, Braces, Regex, Binary, Clock, Timer, Link, FileText, Database, QrCode, Barcode, MessageCircle, Shield, IdCard } from '@lucide/svelte';
	import type { Snippet } from 'svelte';
	import { abs } from '#lib/seo/site.ts';

	// Desktop do app (dock + janela). As rotas de SEO passam `imageView` (app Imagem renderizado no
	// servidor, para o conteúdo indexável sair no HTML) e `ownHead` (título/meta próprios).
	let { imageView, motionView, introduction, landingTool, mindMap = false, ownHead = false }: { imageView?: Snippet; motionView?: Snippet; introduction?: Snippet; landingTool?: ToolId; mindMap?: boolean; ownHead?: boolean } = $props();

	let windowEl: HTMLElement | undefined = $state();
	let tabsEl: HTMLElement | undefined = $state();
	let contentEl: HTMLDivElement;
	let urlReady = $state(false);

	const cat = $derived(categories.find((c) => c.id === ui.current) ?? null);
	const title = $derived(ui.current === 'editor' ? t('app.dock.editor') : ui.current === 'image' ? t('app.dock.image') : ui.current === 'motion' ? t('app.dock.motion') : ui.current === 'diagram' ? t('app.dock.diagram') : ui.current === 'pdf' ? t('app.dock.pdf') : ui.current === 'clipboard' ? t('app.dock.clipboard') : ui.current === 'api' ? t('app.dock.api') : cat ? categoryLabel(cat.id) : '');

	let directoryDialog = $state<HTMLDialogElement>();
	const icons: Record<ToolId, typeof Hash> = {
		senhas: KeyRound, hmac: Fingerprint, hash: Hash, jwt: Braces, uuid: Fingerprint, regex: Regex,
		encode: Binary, timestamp: Clock, cron: Timer, 'url-query': Link, lorem: FileText,
		'fake-data': Database, qr: QrCode, barcode: Barcode, whatsapp: MessageCircle,
		'wa-hmac': Shield, wamid: MessageCircle, cep: Link, 'cpf-cnpj': IdCard
	};
	async function choose(tool: ToolId | null) {
		const previous = ui.openTool;
		ui.openTool = tool;
		await tick();
		contentEl.scrollTop = 0;
		document.getElementById(tool ? 'workspace-title' : 'btn-' + previous)?.focus();
	}

	const activeTool = $derived(cat?.tools.find(id => id === ui.openTool));

	// Abas no topbar (padrão ARIA tabs): setas/Home/End trocam de ferramenta.
	function onTabKey(e: KeyboardEvent) {
		if (!cat || !activeTool) return;
		const i = cat.tools.indexOf(activeTool);
		const n = cat.tools.length;
		const next = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
		if (next < 0) return;
		e.preventDefault();
		contentEl.scrollTop = 0;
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
		ui.select(id, categories.find(category => category.id === id)?.tools[0]);
		ui.automation = id === 'api';
	}

	function openDirectory() {
		if (!directoryDialog) return;
		if (!directoryDialog.open) directoryDialog.showModal();
		directoryDialog.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
	}

	function onDirectoryShortcut(e: KeyboardEvent) {
		if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return;
		e.preventDefault();
		e.stopPropagation();
		openDirectory();
	}

	function onKey(e: KeyboardEvent) {
		if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'o') {
			e.preventDefault();
			projectsUi.show();
			return;
		}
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
		<meta property="og:type" content="website" />
		<meta property="og:site_name" content="Gus Utility Belt" />
		<meta property="og:title" content="Gus Utility Belt" />
		<meta property="og:description" content={t('app.meta.description')} />
		<meta property="og:url" content={abs('/')} />
		<meta property="og:image" content={abs('/og-image.png')} />
		<meta property="og:image:width" content="1200" />
		<meta property="og:image:height" content="630" />
		<meta property="og:image:alt" content="Gus Utility Belt: espaço de trabalho para devs com ferramentas para código, texto e imagem." />
		<meta name="twitter:card" content="summary_large_image" />
		<meta name="twitter:title" content="Gus Utility Belt" />
		<meta name="twitter:description" content={t('app.meta.description')} />
		<meta name="twitter:image" content={abs('/og-image.png')} />
	{/if}
	<meta name="theme-color" content="#0b0d12" />
</svelte:head>

<svelte:window onkeydowncapture={onDirectoryShortcut} onkeydown={onKey} />

<main class="desktop" class:automation={ui.chromeless} aria-label="Gus Utility Belt">
	<div class="wallpaper" aria-hidden="true"></div>

	<section class="window" bind:this={windowEl} aria-label={title}>
		{#if !ui.chromeless}
			<header class="titlebar">
				<div class="tool-navigation">
					<div class="page-title">
						{#if cat && ui.openTool}
							<button class="btn icon back" onclick={() => choose(null)} aria-label={t('common.backTo', { name: title })} title={t('common.backTo', { name: title })}><ArrowLeft size={18} /></button>
							<h1 class="title" id="workspace-title" tabindex="-1">{toolTitle(ui.openTool)}</h1>
						{:else}<span class="title">{title}</span>{/if}
					</div>
					{#if cat && activeTool}
						<div class="tabs" role="tablist" aria-label={title} bind:this={tabsEl}>
							{#each cat.tools as id (id)}
								{@const on = activeTool === id}
								<button class="tab" class:on role="tab" id={`tab-${id}`} data-tool={id} aria-selected={on} aria-controls={`panel-${id}`} tabindex={on ? 0 : -1} title={toolDescription(id)} onclick={() => { ui.openTool = id; contentEl.scrollTop = 0; }} onkeydown={onTabKey}>
									{toolTitle(id)}
								</button>
							{/each}
						</div>
					{/if}
				</div>
				<button class="btn directory-button" aria-label={t('app.directory.title')} onclick={openDirectory} aria-keyshortcuts="Control+K Meta+K" aria-haspopup="dialog">
					<LayoutGrid size={16} /><span>{t('app.directory.title')}</span><kbd>Ctrl K</kbd>
				</button>
			</header>
		{/if}

		<div class="content ub-scroll" bind:this={contentEl}>
			{#if ui.current === ui.defaults.app && (!landingTool || ui.openTool === landingTool)}{@render introduction?.()}{/if}
			{#if ui.current === 'editor'}
				<Editor />
			{:else if ui.current === 'diagram'}
				{#await import('#lib/components/diagram/DiagramStudio.svelte') then m}
					<m.default {mindMap} />
				{/await}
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
				<div class="catalog">
					{#if activeTool}
						{@const id = activeTool}
						{#if !landingTool || id !== landingTool}
							<p class="summary">{toolDescription(id)}</p>
						{/if}
						{#key id}<div class="panel" data-tool={id} id={`panel-${id}`} role="tabpanel" aria-labelledby={`tab-${id}`}><ToolView {id} /></div>{/key}
					{:else}
						<h1>{categoryLabel(cat.id)}</h1>
						<p class="summary">{t('app.toolsCount', { count: cat.tools.length })}</p>
						<div class="choices">
							{#each cat.tools as id}
								{@const Icon = icons[id]}
								<button class="choice" id={'btn-' + id} data-tool={id} onclick={() => choose(id)}>
									<span class="tile-icon"><Icon size={20} /></span><ArrowUpRight class="arrow" size={17} />
									<strong>{toolTitle(id)}</strong><span class="desc">{toolDescription(id)}</span>
								</button>
							{/each}
						</div>
					{/if}
				</div>
			{/if}
		</div>
	</section>

	<ToolDirectory bind:dialog={directoryDialog} />
	{#if ui.chromeless}
		<button class="exit-auto" onclick={() => (ui.automation = false)} data-ub="automation-exit" title={t('api.automationHint')}>
			<PanelLeftOpen size={16} aria-hidden="true" />
			<span>{t('api.automationExit')}</span>
			<kbd>Esc</kbd>
		</button>
	{:else}
		<Dock current={ui.current} onselect={selectApp} />
	{/if}
	{#if projectsUi.visible}
		{#await import('#lib/components/projects/ProjectLibrary.svelte') then m}
			<m.default />
		{/await}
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
	.titlebar { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; flex-shrink: 0; gap: 8px 12px; padding: 8px 16px; border-bottom: 1px solid var(--border); background: rgb(255 255 255 / .02); }
	.page-title { display: flex; align-items: center; gap: 10px; min-width: 0; }
	.title { margin: 0; font-size: 1.05rem; font-weight: 650; letter-spacing: -.01em; }
	.tool-navigation { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; min-width: 0; }
	.page-title { max-width: 100%; margin-inline-end: 4px; }
	.title { overflow-wrap: anywhere; }
	.directory-button { align-self: start; }
	.directory-button kbd { font: .72rem var(--mono); color: var(--text-2); }
	.directory-button { font-size: .8rem; }
	.content { flex: 1; min-height: 0; overflow: auto; }
	.catalog { width: min(100%, 1120px); margin-inline: auto; padding: clamp(16px, 3vw, 42px); }
	.catalog h1 { margin: 0; font-size: clamp(1.4rem, 3vw, 2.2rem); letter-spacing: -.035em; line-height: 1.15; }
	.summary { margin: 8px 0 22px; color: var(--text-2); }
	.choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 225px), 1fr)); gap: 12px; }
	.choice { display: grid; grid-template-columns: 1fr auto; align-content: start; gap: 8px; text-align: left; color: var(--text); background: var(--surface-solid); border: 1px solid var(--border); border-radius: var(--radius); padding: 18px; }
	.choice:hover, .choice:focus-visible { border-color: var(--accent); background: var(--surface-2); }
	.tile-icon { display: inline-grid; place-items: center; width: 36px; height: 36px; border-radius: 10px; background: rgb(221 32 107 / .13); color: #ff98bf; margin-bottom: 6px; }
	.choice :global(.arrow), .desc { color: var(--text-2); }
	.choice strong, .desc { grid-column: 1 / -1; }
	.desc { font-size: .86rem; line-height: 1.45; }
	.panel { min-width: 0; }
	.tabs {
		flex: 1 1 12rem; min-width: 0; display: flex; align-items: center; gap: 2px; align-self: stretch;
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
	.tab.on::after { content: ''; position: absolute; left: 12px; right: 12px; bottom: 2px; height: 2px; border-radius: 2px; background: var(--accent); }
	@keyframes fade { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }

	@media (max-width: 720px) {
		.window { left: 6px; right: 6px; top: 6px; bottom: 76px; }
		.titlebar { padding-inline: 10px; }
		.directory-button kbd, .tool-navigation:has(.back) + .directory-button span { display: none; }
		.tabs { flex-basis: 100%; }
		.tab { height: 44px; }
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
