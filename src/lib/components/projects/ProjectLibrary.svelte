<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { Archive, ArrowDownToLine, ChevronDown, Clapperboard, Copy, FolderOpen, Grid2X2, HardDrive,
		Image, List, MoreHorizontal, PenLine, Plus, RotateCcw, Search, Star, Trash2, Upload, Workflow, X } from '@lucide/svelte';
	import { projectsUi } from '#lib/projects/ui.svelte.ts';
	import { downloadProject, duplicateProject, listProjects, observeProjects, removeProject, renameProject, updateProject,
		type Project, type ProjectKind } from '#lib/projects/storage.ts';
	import { acceptProjects, importProject, portableProject } from '#lib/projects/files.ts';
	import ProjectPreview from './ProjectPreview.svelte';

	const kinds = [
		{ id: 'diagram', label: 'Mapas', singular: 'Mapa', icon: Workflow },
		{ id: 'image', label: 'Imagens', singular: 'Imagem', icon: Image },
		{ id: 'motion', label: 'Motion', singular: 'Motion', icon: Clapperboard }
	] as const;
	const sections = [
		{ id: 'recent', label: 'Meus projetos' }, { id: 'favorites', label: 'Favoritos' },
		{ id: 'archive', label: 'Arquivados' }, { id: 'trash', label: 'Lixeira' }
	] as const;
	type Section = typeof sections[number]['id'];
	let library: HTMLDialogElement;
	let fileInput: HTMLInputElement;
	let searchInput: HTMLInputElement;
	let entries = $state<Project[]>([]);
	let loading = $state(true);
	let error = $state('');
	let notice = $state('');
	let section = $state<Section>('recent');
	let query = $state('');
	let order = $state<'recent' | 'title' | 'old'>('recent');
	let view = $state<'grid' | 'list'>('grid');
	let createMenu = $state(false);
	let menu = $state<string | null>(null);
	let editing = $state<{ project: Project; title: string } | null>(null);
	let deleting = $state<Project | null>(null);
	let busy = $state(false);
	let generation = 0;
	let mounted = true;

	function typeLabel(kind: ProjectKind) {
		return kinds.find((item) => item.id === kind)?.singular ?? 'Projeto';
	}

	function inSection(project: Project, tab: Section) {
		switch (tab) {
			case 'recent': return !project.trashed && !project.archived;
			case 'favorites': return !!project.favorite && !project.trashed && !project.archived;
			case 'archive': return !!project.archived && !project.trashed;
			case 'trash': return !!project.trashed;
		}
	}

	const counts = $derived(Object.fromEntries(sections.map(({ id }) => [
		id, entries.filter((project) => (projectsUi.filter === 'all' || project.kind === projectsUi.filter) && inSection(project, id)).length
	])));
	const visible = $derived.by(() => {
		const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
		const tokens = normalize(query.trim()).split(/\s+/).filter(Boolean);
		return entries.filter((project) => inSection(project, section)
			&& (projectsUi.filter === 'all' || projectsUi.filter === project.kind)
			&& tokens.every((term) => normalize(`${project.title} ${project.details} ${typeLabel(project.kind)}`).includes(term)))
			.sort((a, b) => order === 'title' ? a.title.localeCompare(b.title, 'pt-BR') : order === 'old' ? a.updated - b.updated : b.updated - a.updated);
	});
	const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

	async function refresh() {
		const version = ++generation;
		try {
			const result = await listProjects();
			if (mounted && version === generation) { entries = result; error = ''; }
		} catch {
			if (mounted && version === generation) error = 'Não foi possível abrir a biblioteca neste navegador.';
		} finally {
			if (mounted && version === generation) loading = false;
		}
	}

	onMount(() => {
		library.showModal();
		try { view = localStorage.getItem('gus-projects.view') === 'list' ? 'list' : 'grid'; } catch { /* Mantém as miniaturas. */ }
		const unobserve = observeProjects(() => { void refresh(); });
		void refresh();
		return () => { mounted = false; unobserve(); };
	});

	function close() { projectsUi.visible = false; }
	function changeSection(id: Section) { section = id; menu = null; editing = null; deleting = null; }
	function changeKind(id: ProjectKind | 'all') { projectsUi.filter = id; menu = null; editing = null; deleting = null; }
	function switchView(next: typeof view) {
		view = next;
		try { localStorage.setItem('gus-projects.view', next); } catch { /* A visualização ainda muda nesta sessão. */ }
	}

	async function perform(action: () => Promise<unknown>, message: string) {
		if (busy) return;
		busy = true;
		notice = '';
		try {
			await action();
			notice = message;
		} catch (failure) { notice = failure instanceof Error && !(failure instanceof DOMException) ? failure.message : 'Não foi possível concluir a ação.'; }
		finally { busy = false; }
	}

	function newProject() {
		if (projectsUi.filter === 'all') createMenu = !createMenu;
		else projectsUi.navigate(projectsUi.filter);
	}

	async function openFiles(list: FileList | null) {
		if (!list?.length) return;
		const files = [...list];
		await perform(async () => {
			const imported: Project[] = [];
			for (const file of files) {
				try { imported.push(await importProject(file)); } catch { /* Segue com os demais arquivos. */ }
			}
			const failed = files.length - imported.length;
			if (!imported.length) throw new Error('Nenhum arquivo pôde ser importado. Verifique o formato.');
			section = 'recent';
			query = '';
			if (!imported.every((project) => project.kind === projectsUi.filter)) projectsUi.filter = 'all';
			if (failed) throw new Error(`${imported.length} importado(s). ${failed} arquivo(s) incompatível(is).`);
		}, files.length === 1 ? 'Projeto importado.' : 'Projetos importados.');
	}

	function beginRename(project: Project) {
		menu = null;
		editing = { project, title: project.title };
		void tick().then(() => document.getElementById('project-rename')?.focus());
	}

	async function applyRename() {
		const task = editing;
		const title = task?.title.trim();
		if (!task || !title) return;
		await perform(async () => { await renameProject(task.project.id, title); projectsUi.renamed = { id: task.project.id, title }; editing = null; }, 'Projeto renomeado.');
	}
</script>

<dialog bind:this={library} aria-labelledby="project-library-title" onclose={close}
	oncancel={(e) => {
		if (editing || deleting || menu || createMenu) { e.preventDefault(); editing = null; deleting = null; menu = null; createMenu = false; }
	}}>
	<div class="library">
		<header>
			<div class="brand"><FolderOpen size={22} /></div>
			<div class="heading"><h1 id="project-library-title">Biblioteca de projetos</h1><span><HardDrive size={12} /> Salvos neste navegador</span></div>
			<button class="icon" aria-label="Fechar biblioteca" title="Fechar (Esc)" onclick={() => library.close()}><X size={22} /></button>
		</header>

		<div class="library-body">
			<nav class="sections" aria-label="Coleções">
				{#each sections as item}
					<button aria-current={section === item.id ? 'page' : undefined} onclick={() => changeSection(item.id)}>
						{#if item.id === 'recent'}<FolderOpen size={17} />{:else if item.id === 'favorites'}<Star size={17} />{:else if item.id === 'archive'}<Archive size={17} />{:else}<Trash2 size={17} />{/if}
						<span>{item.label}</span><small>{counts[item.id] ?? 0}</small>
					</button>
				{/each}
			</nav>

			<section class="main" aria-label={sections.find((item) => item.id === section)?.label}>
				<div class="toolbar">
					<label class="search"><Search size={17} /><span class="sr-only">Buscar projeto</span>
						<input type="search" bind:this={searchInput} bind:value={query} placeholder="Buscar por nome…" /></label>
					<div class="actions">
						<button class="control" disabled={busy} onclick={() => fileInput.click()}><Upload size={16} /><span>Importar</span></button>
						<div class="create-wrap">
							<button class="control primary" type="button" aria-expanded={projectsUi.filter === 'all' ? createMenu : undefined} onclick={newProject}>
								<Plus size={17} /><span>Novo projeto</span>{#if projectsUi.filter === 'all'}<ChevronDown size={13} />{/if}
							</button>
							{#if createMenu}
								<div class="create-menu">
									{#each kinds as item}<button type="button" onclick={() => projectsUi.navigate(item.id)}><item.icon size={16} /> {item.singular}</button>{/each}
								</div>
							{/if}
						</div>
					</div>
				</div>
				<input bind:this={fileInput} type="file" accept={acceptProjects} multiple hidden onchange={(e) => {
					const list = e.currentTarget.files;
					void openFiles(list);
					e.currentTarget.value = '';
				}} />

				<div class="filters">
					<div class="kinds" aria-label="Tipo de projeto">
						<button aria-pressed={projectsUi.filter === 'all'} onclick={() => changeKind('all')}>Todos</button>
						{#each kinds as item}<button aria-pressed={projectsUi.filter === item.id} onclick={() => changeKind(item.id)}><item.icon size={15} /> {item.label}</button>{/each}
					</div>
					<div class="sorting">
						<label><span class="sr-only">Ordenar projetos</span><select bind:value={order}><option value="recent">Mais recentes</option><option value="title">Nome A–Z</option><option value="old">Mais antigos</option></select></label>
						<button class="icon" aria-label="Visualização em grade" title="Grade" aria-pressed={view === 'grid'} onclick={() => switchView('grid')}><Grid2X2 size={16} /></button>
						<button class="icon" aria-label="Visualização em lista" title="Lista" aria-pressed={view === 'list'} onclick={() => switchView('list')}><List size={16} /></button>
					</div>
				</div>

				<div class="results ub-scroll">
					{#if loading}
						<div class="empty" role="status">Carregando seus projetos…</div>
					{:else if error}
						<div class="empty"><strong>{error}</strong><button class="control" onclick={refresh}><RotateCcw size={16} /> Tentar novamente</button></div>
					{:else if !visible.length}
						<div class="empty">
							<FolderOpen size={34} />
							<strong>{query ? 'Nenhum resultado' : 'Nenhum projeto nesta coleção'}</strong>
							{#if query}<button class="control" onclick={() => { query = ''; searchInput.focus(); }}>Limpar busca</button>
							{:else if section === 'recent'}<p>Crie um projeto ou importe um arquivo para adicioná-lo à sua biblioteca.</p><button class="control" onclick={() => fileInput.click()}><Upload size={16} /> Importar arquivo</button>{/if}
						</div>
					{:else}
						<div class="cards" class:list-mode={view === 'list'}>
							{#each visible as project (project.id)}
								<article class="card" class:active={projectsUi.current[project.kind] === project.id}>
									<button class="project-open" type="button" disabled={project.trashed} aria-label={`Abrir ${project.title}`} onclick={() => projectsUi.navigate(project.kind, project)}>
										<ProjectPreview {project} />
										<span class="metadata">
											<strong title={project.title}>{project.title || 'Sem título'}</strong>
											<small>{typeLabel(project.kind)}{project.details ? ' · ' + project.details : ''}</small>
											<small>{date.format(project.updated)}</small>
										</span>
									</button>
									<div class="card-actions">
										{#if projectsUi.current[project.kind] === project.id}<span class="active-label">Em edição</span>{/if}
										<span class="space"></span>
										{#if !project.trashed}
											<button class="icon favorite" aria-label={`Favoritar ${project.title}`} title={project.favorite ? 'Remover dos favoritos' : 'Favoritar'}
												aria-pressed={!!project.favorite} disabled={busy} onclick={() => perform(() => updateProject(project.id, { favorite: !project.favorite }), project.favorite ? 'Removido dos favoritos.' : 'Adicionado aos favoritos.')}><Star size={16} fill={project.favorite ? 'currentColor' : 'none'} /></button>
										{/if}
										<button class="icon" aria-expanded={menu === project.id} aria-label={`Ações de ${project.title}`} title="Ações do projeto" onclick={() => (menu = menu === project.id ? null : project.id)}><MoreHorizontal size={19} /></button>
									</div>
									{#if menu === project.id}
										<div class="card-menu" aria-label={`Gerenciar ${project.title}`}>
											{#if project.trashed}
												<button disabled={busy} onclick={() => { menu = null; void perform(() => updateProject(project.id, { trashed: false, archived: false }), 'Projeto restaurado.'); }}><RotateCcw size={15} /> Restaurar</button>
												<button class="danger" onclick={() => { menu = null; deleting = project; }}><Trash2 size={15} /> Excluir definitivamente</button>
											{:else}
												<button onclick={() => beginRename(project)}><PenLine size={15} /> Renomear</button>
												<button disabled={busy} onclick={() => { menu = null; void perform(() => duplicateProject(project), 'Cópia criada.'); }}><Copy size={15} /> Duplicar</button>
												<button disabled={busy} onclick={() => { menu = null; void perform(async () => downloadProject(await portableProject(project)), 'Download iniciado.'); }}><ArrowDownToLine size={15} /> Baixar projeto</button>
												<button disabled={busy} onclick={() => { menu = null; void perform(() => updateProject(project.id, { archived: !project.archived }), project.archived ? 'Projeto desarquivado.' : 'Projeto arquivado.'); }}><Archive size={15} /> {project.archived ? 'Desarquivar' : 'Arquivar'}</button>
												<button class="danger" disabled={busy} onclick={() => { menu = null; void perform(() => updateProject(project.id, { trashed: true }), 'Projeto movido para a lixeira.'); }}><Trash2 size={15} /> Mover para lixeira</button>
											{/if}
										</div>
									{/if}
								</article>
							{/each}
						</div>
					{/if}
				</div>
			</section>
		</div>

		<footer aria-live="polite"><span>{notice}</span><span>{visible.length} {visible.length === 1 ? 'projeto' : 'projetos'}</span></footer>
		{#if editing || deleting}
			<div class="action-scrim">
				{#if editing}
					<form class="confirmation" onsubmit={(e) => { e.preventDefault(); void applyRename(); }}>
						<h2>Renomear projeto</h2>
						<label for="project-rename">Nome do projeto</label>
						<input id="project-rename" maxlength="200" bind:value={editing.title} />
						<div><button class="control" type="button" onclick={() => (editing = null)}>Cancelar</button><button class="control primary" disabled={busy || !editing.title.trim()}>Salvar nome</button></div>
					</form>
				{:else if deleting}
					<div class="confirmation">
						<h2>Excluir definitivamente?</h2>
						<p>“{deleting.title}” será removido da biblioteca.</p>
						<div><button class="control" onclick={() => (deleting = null)}>Cancelar</button>
							<button class="control danger" disabled={busy} onclick={() => {
								const project = deleting;
								if (project) void perform(async () => { await removeProject(project.id); deleting = null; }, 'Projeto excluído.');
							}}>Excluir projeto</button></div>
					</div>
				{/if}
			</div>
		{/if}
	</div>
</dialog>

<style>
	dialog { width: min(1040px, calc(100% - 34px)); height: min(760px, calc(100% - 36px)); padding: 0; color: #f0f2fb; background: #151924;
		border: 1px solid #3a4058; border-radius: 17px; box-shadow: 0 32px 95px #05060ac2; }
	dialog::backdrop { background: #080912ba; backdrop-filter: blur(4px); }
	.library { height: 100%; display: flex; flex-direction: column; position: relative; }
	header { display: flex; align-items: center; gap: 12px; background: #1c2030; padding: 15px 18px; border-bottom: 1px solid #30354c; }
	.brand { display: grid; place-items: center; border-radius: 11px; width: 43px; height: 43px; color: #dfd0ff; background: #3a2b61; }
	.heading { flex: 1; min-width: 0; }
	h1 { font-size: 1.1rem; }
	.heading span { display: flex; align-items: center; gap: 5px; font-size: .75rem; color: #b9bfd7; margin-top: 2px; }
	.library-body { flex: 1; display: grid; grid-template-columns: 174px minmax(0,1fr); min-height: 0; }
	.sections { padding: 12px 8px; background: #191d2b; border-right: 1px solid #30354a; }
	.sections button, .kinds button, .card-menu button, .create-menu button { display: flex; align-items: center; gap: 7px; background: transparent; color: #dbe0f4; border: 1px solid transparent; border-radius: 8px; padding: 8px; min-width: 0; font-size: .82rem; }
	.sections button { width: 100%; margin-bottom: 3px; text-align: left; }
	.sections button small { margin-left: auto; color: #bbb1db; }
	.sections button:hover, .sections button[aria-current], .kinds button:hover, .kinds button[aria-pressed='true'] { background: #2f284b; border-color: #4e426f; }
	.main { min-height: 0; min-width: 0; display: flex; flex-direction: column; }
	.toolbar, .filters { display: flex; align-items: center; gap: 8px; padding: 10px 13px; }
	.filters { padding-top: 0; border-bottom: 1px solid #2b3044; justify-content: space-between; flex-wrap: wrap; }
	.search { display: flex; align-items: center; gap: 8px; color: #b8c1dd; border: 1px solid #383f57; border-radius: 8px; padding: 0 9px; min-width: 80px; flex: 1; background: #121522; }
	.search input { background: transparent; border: 0; width: 100%; min-width: 0; padding: 8px 0; color: #f0f1fb; outline: none; font-size: .85rem; }
	.search:focus-within { border-color: #ad93ff; }
	.actions, .kinds, .sorting, .card-actions { display: flex; align-items: center; gap: 4px; }
	.sorting select, .confirmation input { min-width: 0; color: #eae9fa; background: #1a1e2d; border: 1px solid #3a3f58; border-radius: 7px; padding: 6px; font-size: .77rem; }
	.control, .icon { display: inline-flex; align-items: center; justify-content: center; gap: 5px; border: 1px solid #3a405a; background: #222739;
		border-radius: 8px; color: #ecedfa; padding: 7px 9px; font-size: .8rem; white-space: nowrap; }
	.icon { width: 33px; height: 33px; padding: 0; background: transparent; border-color: transparent; flex-shrink: 0; }
	.control:hover, .icon:hover, .icon[aria-pressed='true'] { background: #30294c; border-color: #625185; }
	.control.primary { background: #aa93fb; color: #21163c; font-weight: 700; border-color: transparent; }
	.control.primary:hover { background: #c1aefd; }
	button:disabled { opacity: .55; cursor: default; }
	.create-wrap { position: relative; }
	.create-menu { display: grid; position: absolute; top: calc(100% + 5px); right: 0; z-index: 2; width: 154px; padding: 4px; border-radius: 8px; background: #272d41; border: 1px solid #4e5771; }
	.results { flex: 1; overflow: auto; padding: 12px; min-height: 0; }
	.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 190px), 1fr)); gap: 11px; align-items: start; }
	.card { position: relative; border: 1px solid #343a53; border-radius: 10px; background: #1c2131; min-width: 0; }
	.card.active { border-color: #8d75c6; }
	.project-open { width: 100%; display: block; padding: 0; text-align: left; color: inherit; border: 0; background: transparent; overflow: hidden; border-radius: 9px; }
	.project-open:not(:disabled):hover .metadata strong { color: #d4baff; }
	.metadata { display: grid; gap: 4px; padding: 9px 9px 6px; min-width: 0; }
	.metadata strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .87rem; }
	.metadata small { color: #b6bfd7; font-size: .7rem; }
	.card-actions { padding: 0 5px 4px 8px; }
	.active-label { color: #c7adff; font-size: .67rem; }
	.space { flex: 1; }
	.favorite[aria-pressed='true'] { color: #f8ce76; background: transparent; border-color: transparent; }
	.card-menu { display: grid; gap: 2px; padding: 4px; margin: 0 5px 5px; background: #252b40; border-radius: 7px; }
	.card-menu button:hover, .create-menu button:hover { background: #3b3454; }
	.danger { color: #ffacbb !important; }
	.cards.list-mode { grid-template-columns: 1fr; }
	.list-mode .card { display: grid; grid-template-columns: minmax(0,1fr) auto; }
	.list-mode .project-open { display: grid; grid-template-columns: 90px minmax(0,1fr); align-items: center; }
	.list-mode .project-open :global(.preview) { border-bottom: 0; height: 100%; aspect-ratio: auto; }
	.list-mode .project-open :global(.preview span) { scale: .68; }
	.list-mode .card-actions { padding: 4px 6px; }
	.list-mode .card-menu { grid-column: 1 / -1; display: flex; flex-wrap: wrap; }
	.empty { min-height: 250px; height: 100%; display: grid; align-content: center; justify-items: center; gap: 12px; text-align: center; color: #c4cce4; padding: 12px; }
	.empty strong { color: #eff1fb; }
	.empty p { max-width: 36ch; font-size: .86rem; }
	footer { display: flex; justify-content: space-between; gap: 8px; padding: 8px 13px; border-top: 1px solid #30354c; font-size: .75rem; color: #b8c0d9; }
	footer span:last-child { white-space: nowrap; }
	.action-scrim { position: absolute; inset: 0; display: grid; place-items: center; padding: 12px; background: #080b1494; z-index: 3; }
	.confirmation { width: min(365px,100%); display: grid; gap: 10px; background: #252a3e; padding: 15px; border: 1px solid #515978; border-radius: 12px; }
	.confirmation h2 { font-size: 1.02rem; }
	.confirmation label { font-size: .8rem; }
	.confirmation p { font-size: .85rem; overflow-wrap: anywhere; }
	.confirmation input { padding: 8px; }
	.confirmation div { display: flex; justify-content: flex-end; gap: 6px; }
	@media (max-width: 690px) {
		dialog { width: calc(100% - 14px); height: calc(100% - 18px); }
		.library-body { grid-template-columns: minmax(0,1fr); grid-template-rows: auto minmax(0,1fr); }
		.sections { display: flex; overflow: auto; padding: 6px; border-right: 0; border-bottom: 1px solid #30354a; }
		.sections button { flex: 1 0 auto; width: auto; margin: 0; padding: 5px 4px; gap: 4px; font-size: .74rem; justify-content: center; }
		.sections button :global(svg) { width: 14px; height: 14px; }
		.sections button small { display: none; }
		header { padding: 9px 12px; }
		.toolbar, .filters { padding-inline: 8px; }
		.results { padding: 8px; }
		.cards { grid-template-columns: repeat(auto-fill, minmax(min(100%, 145px), 1fr)); gap: 7px; }
		.list-mode .project-open { grid-template-columns: 60px minmax(0,1fr); }
		.list-mode .active-label { display: none; }
	}
	@media (max-width: 365px) { .actions .control span { display: none; } .sections button { font-size: .72rem; } }
</style>
