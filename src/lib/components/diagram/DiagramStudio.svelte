<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import {
		Workflow, FolderOpen, LayoutTemplate, Plus, GitFork, Link2, Undo2, Redo2, ClipboardPaste, Copy, ImagePlus,
		Download, ZoomIn, ZoomOut, Scan, Hand, MousePointer2, Trash2, AlignHorizontalDistributeCenter, ChevronDown, X, ListTree, PanelRight, FileDown, Boxes, Search, Map as MapIcon, ArrowLeftRight, SquareDashed, AlignStartVertical, AlignStartHorizontal, Keyboard
	} from '@lucide/svelte';
	import {
		arrange, bounds, coordinateLimit, diagramText, dimensions, imageData, makeEdge, makeNode, mermaid,
		palette, relations, shapes, readOutline, maxDimension, ports, routings,
		type Diagram, type DiagramEdge, type DiagramNode, type Point, type Port, type Relation, type ResizeHandle, type Routing, type Shape
	} from '#lib/diagram/model.ts';
	import { containingGroup, descendants, depthOrder, facing, resizeGeometry } from '#lib/diagram/geometry.ts';
	import { diagramColor, normalizeSearch, technologies, type Technology } from '#lib/diagram/catalog.ts';
	import Minimap from './Minimap.svelte';
	import TechPalette from './TechPalette.svelte';
	import { templates } from '#lib/diagram/templates.ts';
	import { addPreview, listProjects, lastProject, markOpened, saveProject, type Project } from '#lib/projects/storage.ts';
	import { diagramDraft, readDiagram } from '#lib/projects/diagram.ts';
	import { projectsUi } from '#lib/projects/ui.svelte.ts';
	import { canvasBlob, diagramImage, diagramPdf, download, exportSvg, rasterize, svgBlob } from '#lib/diagram/export.ts';
	import { blobDataUrl, clipboardTransfer, readTransfer, transferFromEvent, writeImageTransfer, writeTransfer } from '#lib/clipboard/media.ts';
	import { escapeHtml } from '#lib/fs/preview.ts';
	import Graph from './Graph.svelte';

	let { mindMap = false }: { mindMap?: boolean } = $props();
	const names: Record<Shape, string> = {
		topic: 'Tópico', process: 'Processo', decision: 'Decisão (IF)', terminal: 'Início / fim', input: 'Entrada / saída',
		database: 'Banco de dados', note: 'Nota', class: 'Classe / entidade', actor: 'Ator UML', usecase: 'Caso de uso',
		component: 'Componente', event: 'Evento', lifeline: 'Participante UML', image: 'Imagem', group: 'Contêiner', technology: 'Tecnologia'
	};
	const edgeNames: Record<Relation, string> = {
		branch: 'Ramo / associação', arrow: 'Seta', dashed: 'Dependência', both: 'Bidirecional',
		inheritance: 'Generalização', composition: 'Composição', aggregation: 'Agregação'
	};
	const portNames: Record<Port, string> = { top: 'Superior', right: 'Direita', bottom: 'Inferior', left: 'Esquerda' };
	const routeNames: Record<Routing, string> = { orthogonal: 'Ortogonal', curved: 'Curva', straight: 'Reta' };
	const panels = {
		templates: 'Novo a partir de modelo', outline: 'Criar tópicos por texto', export: 'Exportar diagrama',
		tech: 'Biblioteca de tecnologias', find: 'Localizar bloco', help: 'Atalhos do canvas'
	};
	const noSelection = new Set<string>();
	const grid = 20;
	const clamp = (value: number) => Math.max(-coordinateLimit, Math.min(coordinateLimit, value));
	let diagram = $state<Diagram>(templates[1].create());
	let past = $state.raw<Diagram[]>([]);
	let future = $state.raw<Diagram[]>([]);
	let selected = $state.raw(noSelection);
	let source = $state<string | null>(null);
	let linking = $state(false);
	let hand = $state(false);
	let snap = $state(false);
	let panel = $state<keyof typeof panels | null>(null);
	let techTarget = $state<string | null>(null);
	let search = $state('');
	let templateCategory = $state('');
	let showMap = $state(true);
	let space = $state(false);
	let sourcePort = $state<Port | undefined>();
	let connecting = $state<{ node: DiagramNode; port: Port; end: Point }>();
	let portPointer: { id: number; start: Point; moved: boolean } | undefined;
	const touches = new Map<number, Point>();
	let pinch: { distance: number; zoom: number; focus: Point } | undefined;
	let outline = $state('');
	let inspector = $state(true);
	let ready = $state(false);
	let saveVersion = 0;
	let loadVersion = 0;
	let status = $state('Abrindo projetos…');
	let imageInput: HTMLInputElement;
	let freshLabel = false;
	let labelInput: HTMLInputElement | undefined = $state();
	let svg: SVGSVGElement | undefined = $state();
	let viewport: HTMLElement;
	let viewSize = $state({ width: 800, height: 440 });
	let camera = $state({ x: 370, y: 230, zoom: 1 });
	let drag: {
		pointer: number; x: number; y: number; camera?: typeof camera; before?: Diagram; moved?: boolean;
		ids?: Set<string>; resize?: { id: string; handle: ResizeHandle };
	} | undefined;
	const node = $derived(selected.size === 1 ? diagram.nodes.find((n) => selected.has(n.id)) : undefined);
	const edge = $derived(selected.size === 1 ? diagram.edges.find((e) => selected.has(e.id)) : undefined);
	const groups = $derived(depthOrder(diagram.nodes));
	const selectedBlocks = $derived(diagram.nodes.filter((item) => selected.has(item.id)));
	const searchResults = $derived(diagram.nodes.filter((item) =>
		normalizeSearch([item.title, item.body, technologies.get(item.technology ?? '')?.name].join(' ')).includes(normalizeSearch(search.trim()))));
	const shownTemplates = $derived([...templates].sort((a, b) => Number(b.category === 'Engenharia de software') - Number(a.category === 'Engenharia de software'))
		.filter((item) => !templateCategory || item.category === templateCategory));
	const view = $derived({
		x: camera.x - viewSize.width / camera.zoom / 2, y: camera.y - viewSize.height / camera.zoom / 2,
		width: viewSize.width / camera.zoom, height: viewSize.height / camera.zoom
	});

	function persist() {
		const copy = $state.snapshot(diagram);
		markOpened('diagram', copy.id);
		projectsUi.current.diagram = copy.id;
		status = 'Salvando…';
		const version = ++saveVersion;
		void tick().then(() => {
			const preview = svg && diagram.id === copy.id && version === saveVersion
				? svgBlob(exportSvg(svg, copy)) : undefined;
			return saveProject(diagramDraft(copy, preview));
		}).then(
			() => { if (diagram.id === copy.id && saveVersion === version) status = 'Salvo neste navegador'; },
			() => { if (diagram.id === copy.id) status = 'Falha ao salvar. Baixe o projeto para guardar uma cópia.'; }
		);
	}

	async function loadProject(project: Project) {
		const version = ++loadVersion;
		const file = await readDiagram(project.payload);
		if (version !== loadVersion) return;
		open({ ...file, id: project.id, title: project.title });
	}

	onMount(() => {
		const ro = new ResizeObserver(() => {
			viewSize = { width: Math.max(1, viewport.clientWidth), height: Math.max(1, viewport.clientHeight) };
		});
		ro.observe(viewport);
		viewport.addEventListener('wheel', wheel, { passive: false });
		let mounted = true;
		void listProjects('diagram').then(async (list) => {
			if (!mounted || projectsUi.request?.kind === 'diagram' || ready) return;
			const projects = list.filter((p) => !p.trashed && !p.archived);
			const existing = projects.find((p) => p.id === lastProject('diagram')) ?? projects[0];
			if (mindMap) {
				// Save the new map on its first edit.
				status = 'Mapa mental pronto';
			} else if (existing) {
				const file = await readDiagram(existing.payload);
				if (!mounted || ready) return;
				open({ ...file, id: existing.id, title: existing.title });
			} else persist();
			ready = true;
			fit();
		}).catch(() => {
			if (!mounted || ready) return;
			ready = true;
			status = 'Armazenamento local indisponível. Use o download do projeto.';
		});
		return () => {
			mounted = false;
			loadVersion++;
			ro.disconnect();
			viewport?.removeEventListener('wheel', wheel);
		};
	});

	$effect(() => {
		const rename = projectsUi.renamed;
		untrack(() => { if (rename && rename.id === diagram.id) diagram.title = rename.title; });
	});

	$effect(() => {
		if (projectsUi.request?.kind !== 'diagram') return;
		untrack(() => {
			const request = projectsUi.take('diagram');
			ready = true;
			if (request?.project) void loadProject(request.project).catch(() => { status = 'Não foi possível abrir o diagrama.'; });
			else if (request) open(templates[0].create(), true);
		});
	});

	function open(project: Diagram, save = false) {
		loadVersion++;
		diagram = $state.snapshot(project);
		past = []; future = [];
		selected = noSelection; cancelLink(); panel = null;
		if (save) persist();
		else {
			markOpened('diagram', project.id);
			projectsUi.current.diagram = project.id;
			status = 'Salvo neste navegador';
			const id = project.id;
			void tick().then(() => {
				if (svg && diagram.id === id) return addPreview(id, svgBlob(exportSvg(svg, diagram)));
			}).catch(() => {});
		}
		fit();
	}

	function history(before: Diagram) {
		past = [...past.slice(-39), before];
		future = [];
		persist();
	}

	function change(edit: () => void) {
		const before = $state.snapshot(diagram);
		edit();
		history(before);
	}

	function step(back: boolean) {
		const stack = back ? past : future;
		const target = stack.at(-1);
		if (!target) return;
		const current = $state.snapshot(diagram);
		if (back) { past = past.slice(0, -1); future = [...future, current]; }
		else { future = future.slice(0, -1); past = [...past, current]; }
		diagram = target;
		selected = noSelection;
		cancelLink();
		persist();
	}

	function fit(nodes = diagram.nodes) {
		const frame = bounds(nodes, 72);
		camera = { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2, zoom: Math.min(1.5, viewSize.width / frame.width, viewSize.height / frame.height) };
	}

	function zoom(factor: number, px = viewSize.width / 2, py = viewSize.height / 2) {
		const zoom = Math.max(.003, Math.min(4, camera.zoom * factor));
		const dx = px - viewSize.width / 2, dy = py - viewSize.height / 2;
		camera = { x: camera.x + dx / camera.zoom - dx / zoom, y: camera.y + dy / camera.zoom - dy / zoom, zoom };
	}

	function wheel(e: WheelEvent) {
		e.preventDefault();
		const rect = viewport.getBoundingClientRect();
		if (e.ctrlKey || e.metaKey || e.altKey) zoom(Math.exp(-e.deltaY * .01), e.clientX - rect.left, e.clientY - rect.top);
		else {
			const scale = e.deltaMode === 1 ? 16 : 1;
			camera = {
				...camera, x: camera.x + (e.shiftKey ? e.deltaY : e.deltaX) * scale / camera.zoom,
				y: camera.y + (e.shiftKey ? 0 : e.deltaY) * scale / camera.zoom
			};
		}
	}

	function locate(item: DiagramNode) {
		selected = new Set([item.id]);
		inspector = true; panel = null;
		fit([item]);
	}

	function world(point: Point): Point {
		return { x: view.x + point.x / camera.zoom, y: view.y + point.y / camera.zoom };
	}

	function touchStart(e: PointerEvent) {
		if (e.pointerType !== 'touch' || (e.target as Element).closest('.viewtools, .mini')) return;
		touches.set(e.pointerId, point(e));
		if (touches.size !== 2) return;
		const [a, b] = [...touches.values()];
		const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
		pinch = { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), zoom: camera.zoom, focus: world(middle) };
		if (drag?.before && drag.moved) diagram = drag.before;
		drag = undefined;
		cancelLink();
		viewport.setPointerCapture(e.pointerId);
		e.stopPropagation();
	}

	function point(e: PointerEvent) {
		const rect = viewport.getBoundingClientRect();
		return { x: e.clientX - rect.left, y: e.clientY - rect.top };
	}

	function startDrag(e: PointerEvent, pan: boolean, resize?: NonNullable<typeof drag>['resize']) {
		if (drag || pinch) return;
		drag = { pointer: e.pointerId, ...point(e), resize,
			...(pan ? { camera: { ...camera } } : { before: $state.snapshot(diagram), ids: descendants(diagram.nodes, selected) }) };
		(e.currentTarget as Element).setPointerCapture(e.pointerId);
	}

	function onBackground(e: PointerEvent) {
		if (e.button !== 0 && e.button !== 1) return;
		if (linking) return;
		if (!hand && !space && !e.shiftKey && e.button === 0) selected = noSelection;
		startDrag(e, true);
	}

	function onNode(e: PointerEvent | KeyboardEvent | MouseEvent, target: DiagramNode, edit = false) {
		if (e instanceof PointerEvent && e.type === 'pointerdown' && (e.button === 1 || hand || space)) {
			if (e.button === 0 || e.button === 1) startDrag(e, true);
			return;
		}
		if (e instanceof PointerEvent && e.type === 'pointerdown' && e.button !== 0) return;
		if (linking) {
			if (!source) source = target.id;
			else commitLink(target);
			return;
		}
		if (e.shiftKey && !edit) {
			const next = new Set(selected);
			if (!next.delete(target.id)) next.add(target.id);
			selected = next;
		} else if (!selected.has(target.id) || edit) selected = new Set([target.id]);
		if (edit) { inspector = true; void tick().then(() => labelInput?.select()); }
		if (e instanceof PointerEvent && e.type === 'pointerdown' && selected.has(target.id)) startDrag(e, false);
	}

	function resize(e: PointerEvent, target: DiagramNode, handle: ResizeHandle) {
		if (e.button !== 0 || space || hand || linking) return;
		e.stopPropagation();
		e.preventDefault();
		startDrag(e, false, { id: target.id, handle });
	}

	function move(e: PointerEvent) {
		if (!drag && !portPointer && !touches.has(e.pointerId)) return;
		const p = point(e);
		if (touches.has(e.pointerId)) touches.set(e.pointerId, p);
		if (pinch) {
			const [a, b] = [...touches.values()];
			if (!a || !b) return;
			const zoom = Math.max(.003, Math.min(4, pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y) / pinch.distance));
			camera = { zoom, x: pinch.focus.x - ((a.x + b.x) / 2 - viewSize.width / 2) / zoom,
				y: pinch.focus.y - ((a.y + b.y) / 2 - viewSize.height / 2) / zoom };
			return;
		}
		if (portPointer?.id === e.pointerId && connecting) {
			portPointer.moved ||= Math.hypot(p.x - portPointer.start.x, p.y - portPointer.start.y) > 4;
			connecting.end = world(p);
			return;
		}
		if (!drag || drag.pointer !== e.pointerId) return;
		const dx = p.x - drag.x, dy = p.y - drag.y;
		if (!drag.moved && Math.hypot(dx, dy) < 4) return;
		drag.moved = true;
		if (drag.camera) {
			camera = { ...drag.camera, x: drag.camera.x - dx / camera.zoom, y: drag.camera.y - dy / camera.zoom };
		} else if (drag.before) {
			const original = new Map(drag.before.nodes.map((n) => [n.id, n]));
			const delta = { x: dx / camera.zoom, y: dy / camera.zoom };
			if (drag.resize) {
				const { id, handle } = drag.resize;
				const target = diagram.nodes.find((n) => n.id === id);
				const old = original.get(id);
				if (target && old) Object.assign(target, resizeGeometry(old, handle, delta,
					drag.before.nodes.filter((child) => child.parent === id), snap ? grid : 0, e.shiftKey));
				return;
			}
			if (snap) {
				const anchor = original.get(selected.values().next().value ?? '');
				if (anchor) {
					delta.x = Math.round((anchor.x + delta.x) / grid) * grid - anchor.x;
					delta.y = Math.round((anchor.y + delta.y) / grid) * grid - anchor.y;
				}
			}
			for (const n of diagram.nodes) {
				if (!drag.ids?.has(n.id)) continue;
				const old = original.get(n.id);
				if (!old) continue;
				n.x = clamp(old.x + delta.x);
				n.y = clamp(old.y + delta.y);
			}
		}
	}

	function finish(e: PointerEvent) {
		touches.delete(e.pointerId);
		if (pinch) { if (touches.size < 2) pinch = undefined; return; }
		if (portPointer?.id === e.pointerId) {
			const moved = portPointer.moved;
			portPointer = undefined;
			connecting = undefined;
			if (e.type === 'pointercancel') cancelLink();
			else if (moved) {
				const id = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-node]')?.getAttribute('data-node');
				const target = diagram.nodes.find((item) => item.id === id);
				if (target) commitLink(target, facing(target, world(point(e))));
				else cancelLink();
			}
			return;
		}
		if (!drag || drag.pointer !== e.pointerId) return;
		const previous = drag;
		drag = undefined;
		if (!previous.moved || !previous.before) return;
		if (e.type === 'pointercancel') { diagram = previous.before; return; }
		if (!previous.resize) {
			for (const item of selectedBlocks) {
				if (item.parent && previous.ids?.has(item.parent)) continue;
				item.parent = containingGroup(diagram.nodes, item, previous.ids)?.id;
			}
		}
		history(previous.before);
	}

	function cancelLink() {
		linking = false; source = null; sourcePort = undefined; connecting = undefined; portPointer = undefined;
	}

	function startLink() {
		if (linking) { cancelLink(); return; }
		linking = true;
		source = node?.id ?? null;
		sourcePort = undefined;
		hand = false;
	}

	function startPort(e: PointerEvent | KeyboardEvent, target: DiagramNode, port: Port) {
		if (e instanceof PointerEvent && e.button !== 0) return;
		e.stopPropagation();
		e.preventDefault();
		if (linking && source && source !== target.id) { commitLink(target, port); return; }
		source = target.id; sourcePort = port; linking = true; hand = false;
		if (!(e instanceof PointerEvent)) return;
		portPointer = { id: e.pointerId, start: point(e), moved: false };
		connecting = { node: target, port, end: world(point(e)) };
		(e.currentTarget as Element).setPointerCapture(e.pointerId);
	}

	function commitLink(to: DiagramNode, toPort?: Port) {
		const from = diagram.nodes.find((item) => item.id === source);
		if (!from) { cancelLink(); return; }
		const connection = makeEdge(from.id, to.id, from.shape === 'topic' && to.shape === 'topic' ? 'branch' : 'arrow');
		if (sourcePort) connection.fromPort = sourcePort;
		if (toPort) connection.toPort = toPort;
		change(() => { diagram.edges.push(connection); });
		selected = new Set([connection.id]); inspector = true;
		cancelLink();
	}

	function add(shape: Shape, child = false, text = '', src?: string, tech?: Technology) {
		const linked = child ? node : undefined;
		const frame = !linked && node?.shape === 'group' ? node : undefined;
		const siblings = linked ? diagram.edges.filter((e) => e.from === linked.id).length : 0;
		const [width, height] = dimensions[shape];
		let x = linked ? linked.x + linked.width / 2 + 160 : frame ? frame.x : camera.x;
		let y = linked ? linked.y + (siblings === 0 ? 0 : (siblings % 2 ? 1 : -1) * Math.ceil(siblings / 2) * 106)
			: frame ? frame.y - frame.height / 2 + 57 + height / 2 : camera.y;
		const isFree = (px: number, py: number) => !diagram.nodes.some((n) =>
			n.id !== frame?.id && (n.shape !== 'group' || n.parent === frame?.id)
			&& Math.abs(n.x - px) < (n.width + width) / 2 + 14 && Math.abs(n.y - py) < (n.height + height) / 2 + 10);
		if (frame) {
			const left = frame.x - frame.width / 2 + 17 + width / 2;
			const right = frame.x + frame.width / 2 - 17 - width / 2;
			const bottom = frame.y + frame.height / 2 - 12 - height / 2;
			let spot: Point | undefined;
			for (let py = y; py <= bottom && !spot; py += height + 16) {
				for (let px = left; px <= right && !spot; px += width + 20) if (isFree(px, py)) spot = { x: px, y: py };
			}
			if (spot) { x = spot.x; y = spot.y; }
			else { x = frame.x + frame.width / 2 + width / 2 + 40; y = frame.y; }
		}
		while (y < coordinateLimit && !isFree(x, y)) y += height + 24;
		const [title, ...body] = text.split(/\r?\n/);
		const item = makeNode(shape, (title || tech?.name || names[shape]).slice(0, 1000), clamp(x), clamp(y), {
			body: body.join('\n').slice(0, 8000), color: tech ? diagramColor(tech) : palette[diagram.nodes.length % palette.length],
			...(src ? { image: src } : {}), ...(tech ? { technology: tech.id } : {})
		});
		change(() => {
			diagram.nodes.push(item);
			item.parent = containingGroup(diagram.nodes, item)?.id;
			if (linked) diagram.edges.push(makeEdge(linked.id, item.id, linked.shape === 'topic' && shape === 'topic' ? 'branch' : 'arrow'));
		});
		selected = new Set([item.id]); inspector = true;
		if (Math.abs(item.x - camera.x) > view.width * .4 || Math.abs(item.y - camera.y) > view.height * .4) {
			camera = { ...camera, x: item.x, y: item.y };
		}
		if (!text && !src && !tech) void tick().then(() => {
			labelInput?.select();
			freshLabel = document.activeElement === labelInput;
		});
	}

	function pickTechnology(tech: Technology) {
		const target = diagram.nodes.find((n) => n.id === techTarget);
		if (target) {
			change(() => {
				target.technology = tech.id;
				target.color = diagramColor(tech);
				if (target.title === names[target.shape]) target.title = tech.name;
			});
		} else add(tech.shape, false, '', undefined, tech);
		panel = null; techTarget = null;
	}

	function technologyPanel(target: string | null = null) {
		if (panel === 'tech' && techTarget === target) panel = null;
		else { techTarget = target; panel = 'tech'; }
	}

	function resizeInput(current: DiagramNode, axis: 'width' | 'height', amount: number) {
		const minimum = axis === 'width' ? 72 : 44;
		const size = Math.max(minimum, Math.min(maxDimension, amount || minimum));
		if (current.shape !== 'group') { updateNode({ [axis]: size }); return; }
		const handle = axis === 'width' ? { x: 1, y: 0 } as const : { x: 0, y: 1 } as const;
		const delta = size - current[axis];
		updateNode(resizeGeometry(current, handle, { x: axis === 'width' ? delta : 0, y: axis === 'height' ? delta : 0 },
			diagram.nodes.filter((child) => child.parent === current.id), 0, false));
	}

	function wrapSelection() {
		const ids = descendants(diagram.nodes, selected);
		const roots = selectedBlocks.filter((item) => !item.parent || !ids.has(item.parent));
		if (!roots.length) return;
		const frame = bounds(diagram.nodes.filter((item) => ids.has(item.id)), 38);
		if (frame.width > maxDimension || frame.height + 22 > maxDimension) {
			status = 'A seleção é maior que o tamanho máximo de um contêiner.';
			return;
		}
		const group = makeNode('group', 'Novo contêiner', frame.x + frame.width / 2, frame.y + (frame.height - 22) / 2, {
			width: frame.width, height: frame.height + 22, color: palette[1]
		});
		change(() => {
			group.parent = containingGroup(diagram.nodes, group, ids)?.id;
			diagram.nodes.push(group);
			for (const root of roots) root.parent = group.id;
		});
		selected = new Set([group.id]);
		inspector = true;
		void tick().then(() => labelInput?.select());
	}

	function align(axis: 'x' | 'y') {
		const ids = descendants(diagram.nodes, selected);
		const roots = selectedBlocks.filter((item) => !item.parent || !ids.has(item.parent));
		if (roots.length < 2) return;
		const origin = roots[0][axis];
		change(() => {
			for (const root of roots) {
				const delta = origin - root[axis];
				const affected = descendants(diagram.nodes, new Set([root.id]));
				for (const item of diagram.nodes) if (affected.has(item.id)) item[axis] = clamp(item[axis] + delta);
				root.parent = containingGroup(diagram.nodes, root, affected)?.id;
			}
		});
	}

	function addDecisionBranches() {
		const origin = node;
		if (origin?.shape !== 'decision') return;
		const existing = new Set(diagram.edges.filter((e) => e.from === origin.id).map((e) => e.label.toLowerCase()));
		const branches = ['Sim', 'Não'].filter((label) => !existing.has(label.toLowerCase()));
		if (!branches.length) return;
		change(() => {
			for (const label of branches) {
				const x = clamp(origin.x + origin.width / 2 + 176);
				let y = origin.y + (label === 'Sim' ? -68 : 68);
				while (Math.abs(y) < coordinateLimit && diagram.nodes.some((n) => Math.abs(n.x - x) < n.width / 2 + 96 && Math.abs(n.y - y) < n.height / 2 + 46)) {
					y += label === 'Sim' ? -92 : 92;
				}
				const next = makeNode('process', label === 'Sim' ? 'Se verdadeiro' : 'Se falso', x, clamp(y), { color: label === 'Sim' ? palette[2] : palette[4] });
				diagram.nodes.push(next);
				diagram.edges.push(makeEdge(origin.id, next.id, 'arrow', label));
			}
		});
		fit();
	}

	function updateNode(value: Partial<DiagramNode>) {
		const current = node;
		if (!current || Object.entries(value).every(([key, val]) => current[key as keyof DiagramNode] === val)) return;
		change(() => {
			if (value.shape && value.shape !== 'group' && current.shape === 'group') {
				for (const child of diagram.nodes) if (child.parent === current.id) child.parent = current.parent;
			}
			Object.assign(current, value);
		});
	}

	function updateEdge(value: Partial<DiagramEdge>) {
		const current = edge;
		if (!current || Object.entries(value).every(([key, val]) => current[key as keyof DiagramEdge] === val)) return;
		change(() => Object.assign(current, value));
	}

	function deleteSelection() {
		if (!selected.size) return;
		change(() => {
			const byId = new Map(diagram.nodes.map((item) => [item.id, item]));
			for (const item of diagram.nodes) {
				while (item.parent && selected.has(item.parent)) item.parent = byId.get(item.parent)?.parent;
			}
			diagram.nodes = diagram.nodes.filter((n) => !selected.has(n.id));
			diagram.edges = diagram.edges.filter((e) => ![e.id, e.from, e.to].some((id) => selected.has(id)));
		});
		selected = noSelection; source = null;
	}

	function duplicate() {
		const ids = descendants(diagram.nodes, selected);
		const originals = diagram.nodes.filter((n) => ids.has(n.id));
		if (!originals.length) return;
		const idMap = new Map(originals.map((n) => [n.id, crypto.randomUUID()]));
		change(() => {
			diagram.nodes.push(...originals.map((n) => ({ ...n, id: idMap.get(n.id)!, parent: idMap.get(n.parent ?? '') ?? n.parent, x: clamp(n.x + 32), y: clamp(n.y + 32) })));
			const edges = diagram.edges.filter((e) => idMap.has(e.from) && idMap.has(e.to));
			diagram.edges.push(...edges.map((e) => ({ ...e, id: crypto.randomUUID(), from: idMap.get(e.from)!, to: idMap.get(e.to)! })));
		});
		selected = new Set([...selected].flatMap((id) => idMap.get(id) ?? []));
	}

	function importOutline() {
		const graph = readOutline(outline);
		if (!graph.nodes.length) return;
		arrange(graph);
		const frame = bounds(diagram.nodes, 24);
		const startX = diagram.nodes.length ? frame.x + frame.width + 80 : 0;
		for (const node of graph.nodes) {
			node.x = clamp(node.x + startX);
			node.y = clamp(node.y + camera.y);
		}
		change(() => {
			diagram.nodes.push(...graph.nodes);
			diagram.edges.push(...graph.edges);
		});
		outline = ''; panel = null;
		fit();
	}

	async function insertTransfer(transfer?: { image?: Blob; text?: string }) {
		try {
			if (transfer?.image) {
				const file = transfer.image;
				let data = await blobDataUrl(file);
				if (!imageData.test(data)) {
					const bmp = await createImageBitmap(file);
					const image = await rasterize(file, bmp.width, bmp.height);
					bmp.close();
					data = await blobDataUrl(await canvasBlob(image));
				}
				add('image', false, file instanceof File && file.name ? file.name : 'Imagem colada', data);
			} else if (transfer?.text) add('note', false, transfer.text);
			else status = 'A área de transferência está vazia.';
		} catch { status = 'Não foi possível abrir a imagem da área de transferência.'; }
	}

	function subgraph() {
		const ids = descendants(diagram.nodes, selected);
		const nodes = diagram.nodes.filter((n) => ids.has(n.id));
		if (!nodes.length) return diagram;
		return {
			...diagram, nodes: nodes.map((item) => ({ ...item, parent: ids.has(item.parent ?? '') ? item.parent : undefined })),
			edges: diagram.edges.filter((e) => ids.has(e.from) && ids.has(e.to))
		};
	}

	async function copy(format: 'text' | 'png' | 'svg' | 'mermaid') {
		try {
			const picked = subgraph();
			const text = edge ? (edge.label || [diagram.nodes.find((n) => n.id === edge.from)?.title,
				diagram.nodes.find((n) => n.id === edge.to)?.title].join(' → ')) : picked.nodes.length === 1 && picked.nodes.length !== diagram.nodes.length
				? [picked.nodes[0].title, picked.nodes[0].body].filter(Boolean).join('\n') : diagramText(picked);
			if (!svg) return;
			let copied: boolean;
			if (format === 'text' || format === 'mermaid') copied = await writeTransfer({ text: format === 'text' ? text : mermaid(picked) });
			else if (format === 'svg') copied = await writeTransfer({ text: exportSvg(svg, diagram) });
			else copied = await writeImageTransfer(diagramImage(svg, diagram).then((canvas) => canvasBlob(canvas)));
			status = copied ? 'Copiado para a área de transferência' : 'Copiado para a área de transferência do app';
		} catch { status = 'Falha ao copiar.'; }
	}

	async function exportFile(format: 'gusmap' | 'svg' | 'png' | 'pdf' | 'html' | 'mmd' | 'txt') {
		if (!svg) return;
		try {
			const { title } = diagram;
			const data = (body: string, type = 'text/plain') => new Blob([body], { type });
			let blob: Blob;
			switch (format) {
				case 'gusmap': blob = data(JSON.stringify($state.snapshot(diagram), null, 2), 'application/json'); break;
				case 'svg': blob = svgBlob(exportSvg(svg, diagram)); break;
				case 'html': blob = data(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><style>body{margin:0;background:#10131d}svg{display:block;width:100%;height:auto}</style>${exportSvg(svg, diagram)}</html>`, 'text/html'); break;
				case 'mmd': blob = data(mermaid(diagram)); break;
				case 'txt': blob = data(diagramText(diagram)); break;
				case 'png': blob = await canvasBlob(await diagramImage(svg, diagram)); break;
				case 'pdf': blob = await diagramPdf(await diagramImage(svg, diagram)); break;
			}
			download(blob, title, format);
			status = `Exportado em ${format.toUpperCase()}`;
		} catch { status = 'Falha na exportação.'; }
	}

	function field(e: Event) { return (e.currentTarget as HTMLInputElement).value; }
	function togglePanel(next: typeof panel) {
		panel = panel === next ? null : next;
		if (panel === 'find') { search = ''; void tick().then(() => document.getElementById('diagram-find')?.focus()); }
	}

	function key(e: KeyboardEvent) {
		if (!ready || e.defaultPrevented) return;
		const target = e.target as Element | null;
		if (e.key === 'Escape') { panel = null; cancelLink(); return; }
		if (freshLabel && target === labelInput && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z') {
			e.preventDefault();
			freshLabel = false;
			step(true);
			return;
		}
		if (target?.closest?.('input, textarea, select, [contenteditable]')) return;
		const mod = e.ctrlKey || e.metaKey;
		const k = e.key.toLowerCase();
		if (mod && k === 'f') { e.preventDefault(); togglePanel('find'); }
		else if (!mod && e.code === 'Space' && !target?.closest?.('button, [role=button]')) { e.preventDefault(); space = true; }
		else if (!mod && k === '0') { e.preventDefault(); fit(); }
		else if (!mod && k === '1') { e.preventDefault(); camera = { ...camera, zoom: 1 }; }
		else if (!mod && (k === '+' || k === '=' || k === '-')) { e.preventDefault(); zoom(k === '-' ? .8 : 1.25); }
		else if (mod && k === 'z') { e.preventDefault(); step(!e.shiftKey); }
		else if (mod && k === 'y') { e.preventDefault(); step(false); }
		else if (mod && k === 's') { e.preventDefault(); void exportFile('gusmap'); }
		else if (mod && k === 'c' && selected.size) { e.preventDefault(); void copy(e.shiftKey ? 'png' : 'text'); }
		else if (mod && k === 'd') { e.preventDefault(); duplicate(); }
		else if (mod && k === 'a') { e.preventDefault(); selected = new Set(diagram.nodes.map((n) => n.id)); }
		else if (['delete', 'backspace'].includes(k) && selected.size) { e.preventDefault(); deleteSelection(); }
		else if (k.startsWith('arrow') && selected.size) {
			e.preventDefault();
			const speed = e.shiftKey ? 20 : 4;
			const ids = descendants(diagram.nodes, selected);
			change(() => {
				for (const n of diagram.nodes.filter((n) => ids.has(n.id))) {
					n.x = clamp(n.x + (k === 'arrowright' ? speed : k === 'arrowleft' ? -speed : 0));
					n.y = clamp(n.y + (k === 'arrowdown' ? speed : k === 'arrowup' ? -speed : 0));
				}
			});
		}
	}

	function paste(e: ClipboardEvent) {
		if (!ready || (e.target as Element | null)?.closest?.('input, textarea, [contenteditable]')) return;
		const data = transferFromEvent(e) ?? clipboardTransfer();
		if (!data) return;
		e.preventDefault();
		void insertTransfer(data);
	}
</script>

<svelte:window onkeydown={key} onkeyup={(event) => { if (event.code === 'Space') space = false; }} onblur={() => (space = false)} onpaste={paste} onpointermove={move} onpointerup={finish} onpointercancel={finish} />
<input bind:this={imageInput} type="file" accept="image/*" hidden onchange={(e) => {
	const image = e.currentTarget.files?.[0];
	if (image) void insertTransfer({ image });
	e.currentTarget.value = '';
}} />

<div class="studio">
	<header class="top">
		<div class="identity"><span class="brand"><Workflow size={19} /></span><div><h1>Diagramas</h1><span>Mapas, fluxos e arquitetura</span></div></div>
		<label class="project"><span class="sr-only">Nome do projeto</span><input maxlength="200" value={diagram.title} disabled={!ready}
			onchange={(e) => { const title = field(e).trim() || 'Sem título'; if (title !== diagram.title) change(() => { diagram.title = title; }); }} /></label>
		<nav aria-label="Projetos e exportação">
			<button class="action" aria-label="Projetos" onclick={() => projectsUi.show('diagram')}><FolderOpen size={16} /><span>Projetos</span></button>
			<button class="action" aria-label="Modelos" aria-pressed={panel === 'templates'} disabled={!ready} onclick={() => togglePanel('templates')}><LayoutTemplate size={16} /><span>Modelos</span></button>
			<button class="action export" aria-label="Exportar" aria-pressed={panel === 'export'} disabled={!ready} onclick={() => togglePanel('export')}><Download size={16} /><span>Exportar</span><ChevronDown size={13} /></button>
		</nav>
	</header>

	<div class="toolbar" role="toolbar" aria-label="Ferramentas do diagrama">
		<button class="action add" disabled={!ready} onclick={() => add('topic')}><Plus size={17} /> Tópico</button>
		<button class="action" disabled={!ready} aria-label="Adicionar contêiner" title="Adicionar contêiner" onclick={() => add('group')}><SquareDashed size={17} /><span class="hide-compact">Contêiner</span></button>
		<button class="action" disabled={!ready} aria-label="Tecnologias" title="Biblioteca de tecnologias" aria-pressed={panel === 'tech'} onclick={() => technologyPanel()}><Boxes size={17} /><span class="hide-compact">Tecnologias</span></button>
		<button class="action" disabled={!node} onclick={() => add('topic', true)} title="Criar tópico ligado ao selecionado"><GitFork size={16} /> Ramo</button>
		<button class="action" aria-pressed={linking} disabled={!ready || !diagram.nodes.length} onclick={startLink}><Link2 size={16} /><span>Conectar</span></button>
		<button class="action icon" aria-label="Desfazer" title="Desfazer (Ctrl+Z)" disabled={!past.length} onclick={() => step(true)}><Undo2 size={16} /></button>
		<button class="action icon" aria-label="Refazer" title="Refazer (Ctrl+Y)" disabled={!future.length} onclick={() => step(false)}><Redo2 size={16} /></button>
		<span class="divider"></span>
		<button class="action icon" aria-label="Colar texto ou imagem" title="Colar texto ou imagem" disabled={!ready} onclick={async () => insertTransfer(await readTransfer())}><ClipboardPaste size={16} /></button>
		<button class="action icon" aria-label="Importar imagem" title="Importar imagem" disabled={!ready} onclick={() => imageInput.click()}><ImagePlus size={16} /></button>
		<button class="action icon" aria-label="Criar tópicos por texto" title="Criar tópicos por texto" aria-pressed={panel === 'outline'} disabled={!ready} onclick={() => togglePanel('outline')}><ListTree size={16} /></button>
		<button class="action icon" aria-label="Organizar automaticamente" title={groups.length ? 'Layout automático disponível em diagramas sem contêineres' : 'Organizar automaticamente'} disabled={!diagram.nodes.length || !!groups.length} onclick={() => { change(() => arrange(diagram)); fit(); }}><AlignHorizontalDistributeCenter size={16} /></button>
		<span class="grow"></span>
		<button class="action icon" aria-label="Atalhos do canvas" title="Atalhos do canvas" aria-pressed={panel === 'help'} onclick={() => togglePanel('help')}><Keyboard size={17} /></button>
		<button class="action icon" aria-label="Propriedades" title="Mostrar ou ocultar propriedades" aria-pressed={inspector} onclick={() => (inspector = !inspector)}><PanelRight size={17} /></button>
	</div>

	<div class="work" class:withInspector={inspector}>
		<section class="canvas" class:hand={hand || space} bind:this={viewport} aria-label="Canvas do diagrama"
			onpointerdowncapture={touchStart} style:--grid="{Math.max(14, 24 * camera.zoom)}px">
			<Graph bind:svg {diagram} {view} {selected} {source} {connecting} magnification={camera.zoom} showHandles={!hand && !space && ready}
				onnode={onNode} onbackground={onBackground} onresize={resize} onport={startPort}
				onedge={(line) => { if (!linking) { selected = new Set([line.id]); inspector = true; } }} />
			{#if ready && diagram.nodes.length === 0}
				<div class="empty"><Workflow size={32} /><strong>Comece seu diagrama</strong><div><button class="action add" onclick={() => add('topic')}>Adicionar tópico</button><button class="action" onclick={() => togglePanel('templates')}>Ver modelos</button></div></div>
			{/if}
			{#if linking}<div class="link-tip" role="status">{source ? 'Escolha o destino da conexão' : 'Escolha a origem da conexão'} <button class="action icon" aria-label="Cancelar conexão" onclick={startLink}><X size={15} /></button></div>{/if}
			<div class="viewtools" role="toolbar" aria-label="Visualização">
				<button class="action icon" aria-label={hand ? 'Selecionar' : 'Mover área'} title={hand ? 'Selecionar' : 'Mover área'} aria-pressed={hand} onclick={() => { hand = !hand; cancelLink(); }}>{#if hand}<Hand size={16} />{:else}<MousePointer2 size={16} />{/if}</button>
				<button class="action icon" aria-label="Diminuir zoom" title="Diminuir zoom" onclick={() => zoom(1 / 1.25)}><ZoomOut size={16} /></button>
				<button class="action zoom-value" aria-label="Voltar a 100% de zoom" title="Voltar a 100% de zoom" onclick={() => { camera = { ...camera, zoom: 1 }; }}>{(camera.zoom * 100).toFixed(0)}%</button>
				<button class="action icon" aria-label="Aumentar zoom" title="Aumentar zoom" onclick={() => zoom(1.25)}><ZoomIn size={16} /></button>
				<button class="action icon" aria-label="Enquadrar diagrama" title="Enquadrar diagrama" onclick={() => fit()}><Scan size={16} /></button>
				<button class="action icon" aria-label="Minimapa" title="Mostrar ou ocultar minimapa" aria-pressed={showMap} onclick={() => (showMap = !showMap)}><MapIcon size={16} /></button>
				<button class="action icon" aria-label="Localizar bloco" title="Localizar bloco (Ctrl+F)" aria-pressed={panel === 'find'} onclick={() => togglePanel('find')}><Search size={17} /></button>
			</div>
			{#if showMap && diagram.nodes.length}
				<div class="mini"><Minimap nodes={diagram.nodes} {view} navigate={(center) => { camera = { ...camera, ...center }; }} /></div>
			{/if}
		</section>

		{#if inspector}
			<aside class="inspector ub-scroll" aria-label="Propriedades e formas">
				{#if node}
					<h2>{node.shape === 'group' ? 'Contêiner' : 'Bloco'}
						<span class="inline-tools"><button class="action icon" aria-label="Duplicar bloco" title="Duplicar bloco" onclick={duplicate}><Copy size={15} /></button>
						<button class="action icon danger" aria-label="Excluir bloco" title="Excluir bloco" onclick={deleteSelection}><Trash2 size={15} /></button></span>
					</h2>
					<label>Título <input bind:this={labelInput} oninput={() => freshLabel = false} onblur={() => freshLabel = false} onpointerdown={() => freshLabel = false} maxlength="1000" value={node.title} onchange={(e) => updateNode({ title: field(e) })} /></label>
					<label>Forma <select value={node.shape} disabled={node.shape === 'image'} onchange={(e) => {
						const shape = field(e) as Shape; const [width, height] = dimensions[shape]; updateNode({ shape, width, height });
					}}>{#each shapes.filter((s) => s !== 'image' || node?.shape === 'image') as shape}<option value={shape}>{names[shape]}</option>{/each}</select></label>
					<label>Detalhes <textarea rows="3" maxlength="8000" value={node.body} onchange={(e) => updateNode({ body: field(e) })}></textarea></label>
					<div class="inline-tools">
						<button class="action" onclick={() => technologyPanel(node?.id)}><Boxes size={15} /> {node.technology ? 'Trocar ícone' : 'Escolher tecnologia'}</button>
						{#if node.technology}<button class="action icon" aria-label="Remover ícone" title="Remover ícone" onclick={() => updateNode({ technology: undefined })}><X size={15} /></button>{/if}
					</div>
					{#if groups.length}
						{@const excluded = descendants(diagram.nodes, new Set([node.id]))}
						<label>Pertence a <select value={node.parent ?? ''} onchange={(e) => updateNode({ parent: field(e) || undefined })}>
							<option value="">Canvas</option>
							{#each groups.filter((item) => !excluded.has(item.id)) as item (item.id)}<option value={item.id}>{item.title}</option>{/each}
						</select></label>
					{/if}
					{#if node.shape === 'group'}
						<button class="action" onclick={() => technologyPanel()}><Plus size={15} /> Inserir tecnologia</button>
					{/if}
					{#if node.shape === 'decision'}
						<button class="action" disabled={['sim', 'não'].every((label) => diagram.edges.some((e) => e.from === node?.id && e.label.toLowerCase() === label))}
							onclick={addDecisionBranches}><GitFork size={16} /> Criar saídas Sim / Não</button>
					{/if}
					<div class="sizing">
						<label>Largura <input type="number" min="72" max={maxDimension} value={Math.round(node.width)} onchange={(e) => { if (node) resizeInput(node, 'width', Number(field(e))); }} /></label>
						<label>Altura <input type="number" min="44" max={maxDimension} value={Math.round(node.height)} onchange={(e) => { if (node) resizeInput(node, 'height', Number(field(e))); }} /></label>
					</div>
					<div class="colors" aria-label="Cor do bloco">
						{#each palette as color}<button style:--swatch={color} aria-label={color} aria-pressed={node.color === color} onclick={() => updateNode({ color })}></button>{/each}
						<input type="color" aria-label="Cor personalizada" value={node.color} onchange={(e) => updateNode({ color: field(e) })} />
					</div>
				{:else if edge}
					<h2>Conexão
						<span class="inline-tools">
							<button class="action icon" aria-label="Inverter conexão" title="Inverter conexão" onclick={() => { if (edge) updateEdge({ from: edge.to, to: edge.from, fromPort: edge.toPort, toPort: edge.fromPort }); }}><ArrowLeftRight size={15} /></button>
							<button class="action icon danger" aria-label="Excluir conexão" title="Excluir conexão" onclick={deleteSelection}><Trash2 size={15} /></button>
						</span>
					</h2>
					<label>Rótulo <input maxlength="400" value={edge.label} placeholder="Ex. Sim, Não, 1..*" onchange={(e) => updateEdge({ label: field(e) })} /></label>
					<label>Relação <select value={edge.relation} onchange={(e) => updateEdge({ relation: field(e) as Relation })}>
						{#each relations as relation}<option value={relation}>{edgeNames[relation]}</option>{/each}
					</select></label>
					<label>Traçado <select value={edge.routing ?? ''} onchange={(e) => updateEdge({ routing: (field(e) || undefined) as Routing | undefined })}>
						<option value="">Automático</option>
						{#each routings as route}<option value={route}>{routeNames[route]}</option>{/each}
					</select></label>
					<div class="sizing">
						{#each ['fromPort', 'toPort'] as endpoint}
							<label>{endpoint === 'fromPort' ? 'Lado de saída' : 'Lado de entrada'}
								<select value={edge[endpoint as 'fromPort' | 'toPort'] ?? ''} onchange={(e) => updateEdge({ [endpoint]: field(e) || undefined })}>
									<option value="">Automático</option>
									{#each ports as port}<option value={port}>{portNames[port]}</option>{/each}
								</select>
							</label>
						{/each}
					</div>
					<label>Cor da ligação <input type="color" value={edge.color ?? '#9caac9'} onchange={(e) => updateEdge({ color: field(e) })} /></label>
					{#each ['from', 'to'] as endpoint}
						<label>{endpoint === 'from' ? 'Origem' : 'Destino'} <select value={edge[endpoint as 'from' | 'to']} onchange={(e) => updateEdge({ [endpoint]: field(e) })}>
							{#each diagram.nodes as item (item.id)}<option value={item.id}>{item.title}</option>{/each}
						</select></label>
					{/each}
				{:else if selected.size}
					<h2>{selected.size} blocos</h2>
					<button class="action" onclick={wrapSelection}><SquareDashed size={15} /> Agrupar em contêiner</button>
					<button class="action" onclick={() => align('y')}><AlignStartHorizontal size={15} /> Alinhar em linha</button>
					<button class="action" onclick={() => align('x')}><AlignStartVertical size={15} /> Alinhar em coluna</button>
					<button class="action" onclick={() => fit(selectedBlocks)}><Scan size={15} /> Enquadrar seleção</button>
					<button class="action" onclick={duplicate}><Copy size={15} /> Duplicar</button>
					<button class="action danger" onclick={deleteSelection}><Trash2 size={15} /> Excluir seleção</button>
				{:else}
					<h2>Adicionar bloco</h2>
					<div class="shapes">
						{#each shapes as shape}
							<button class="shape" disabled={!ready} onclick={() => shape === 'image' ? imageInput.click() : shape === 'technology' ? technologyPanel() : add(shape)}>
								<span class="glyph" data-shape={shape} aria-hidden="true">{shape === 'image' ? '▧' : shape === 'actor' ? '♙' : shape === 'class' ? '≡' : shape === 'component' ? '⊞' : ''}</span>{names[shape]}
							</button>
						{/each}
					</div>
				{/if}
				<label class="snap"><input type="checkbox" bind:checked={snap} /> Alinhar à grade</label>
			</aside>
		{/if}

		{#if panel}
			<section class="popover ub-scroll" class:wide={panel === 'tech' || panel === 'templates'} aria-label={panels[panel]}>
				<h2>{panels[panel]} <button class="action icon" aria-label="Fechar painel" onclick={() => (panel = null)}><X size={17} /></button></h2>
				{#if panel === 'templates'}
					<label>Categoria <select bind:value={templateCategory}><option value="">Todos os modelos</option><option>Engenharia de software</option><option>UML</option><option>Geral</option></select></label>
					<div class="template-grid">
						{#each shownTemplates as template (template.name)}
							<button class="template" onclick={() => open(template.create(), true)}>
								<LayoutTemplate size={18} /><span><strong>{template.name}</strong>{#if template.description}<small>{template.description}</small>{/if}</span>
							</button>
						{/each}
					</div>
				{:else if panel === 'tech'}
					<TechPalette onpick={pickTechnology} />
				{:else if panel === 'find'}
					<label>Pesquisar no diagrama <input id="diagram-find" type="search" bind:value={search} placeholder="Título, detalhes ou tecnologia"
						onkeydown={(event) => { if (event.key === 'Enter' && searchResults[0]) locate(searchResults[0]); }} /></label>
					{#each searchResults as item (item.id)}
						<button class="action" onclick={() => locate(item)}><Scan size={14} /> {item.title || names[item.shape]}</button>
					{:else}<span>Nenhum bloco encontrado.</span>{/each}
				{:else if panel === 'help'}
					<dl class="shortcuts">
						<dt>Mover canvas</dt><dd>Espaço + arrastar ou botão do meio</dd>
						<dt>Zoom</dt><dd>Ctrl + roda, pinça ou teclas + e −</dd>
						<dt>Enquadrar / zoom 100%</dt><dd>0 / 1</dd>
						<dt>Redimensionar mantendo proporção</dt><dd>Shift + arrastar um canto</dd>
						<dt>Conectar</dt><dd>Arrastar um ponto verde até outro bloco</dd>
						<dt>Selecionar vários</dt><dd>Shift + clique</dd>
						<dt>Localizar bloco</dt><dd>Ctrl + F</dd>
					</dl>
				{:else if panel === 'outline'}
					<label>Indente as linhas para criar níveis <textarea rows="7" bind:value={outline} placeholder={'Projeto\n  Objetivos\n  Entregas\n    Primeira versão'}></textarea></label>
					<button class="action add" disabled={!outline.trim()} onclick={importOutline}>Adicionar tópicos</button>
				{:else}
					<button class="action add" onclick={() => exportFile('gusmap')}><FileDown size={16} /> Projeto editável (.gusmap)</button>
					<div class="formats">
						{#each ['svg', 'png', 'pdf', 'html', 'mmd', 'txt'] as format}
							<button class="action" onclick={() => exportFile(format as 'svg' | 'png' | 'pdf' | 'html' | 'mmd' | 'txt')}>{format === 'mmd' ? 'Mermaid' : format.toUpperCase()}</button>
						{/each}
					</div>
					<button class="action" onclick={() => copy('text')}><Copy size={15} /> Copiar texto{selected.size ? ' da seleção' : ''}</button>
					<button class="action" onclick={() => copy('png')}><Copy size={15} /> Copiar diagrama como imagem</button>
					<button class="action" onclick={() => copy('svg')}><Copy size={15} /> Copiar código SVG</button>
					<button class="action" onclick={() => copy('mermaid')}><Copy size={15} /> Copiar código Mermaid</button>
				{/if}
			</section>
		{/if}
	</div>

	<footer><span>{diagram.nodes.length} {diagram.nodes.length === 1 ? 'bloco' : 'blocos'} · {diagram.edges.length} {diagram.edges.length === 1 ? 'conexão' : 'conexões'}</span><span role="status">{status}</span></footer>
</div>

<style>
	.studio { height: 100%; min-height: 0; display: flex; flex-direction: column; background: #141722; color: #eff1fb; font-size: .85rem; }
	.top, .toolbar, footer { display: flex; align-items: center; padding: 10px 14px; gap: 12px; border-bottom: 1px solid #2b3043; }
	.top { min-height: 63px; }
	.identity { display: flex; align-items: center; gap: 9px; flex-shrink: 0; }
	.identity h1 { font-size: .98rem; font-weight: 700; }
	.identity div span { font-size: .7rem; color: #a3acc3; }
	.brand { display: grid; place-items: center; border: 1px solid #5f4c95; border-radius: 10px; background: #392866; color: #e1d5ff; width: 36px; height: 36px; }
	.project { flex: 1; min-width: 0; max-width: 360px; margin: 0 auto; }
	nav, .toolbar { display: flex; align-items: center; gap: 5px; }
	nav { flex-shrink: 0; }
	.toolbar { padding: 6px 10px; min-height: 46px; overflow-x: auto; }
	.action { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 6px 9px; min-height: 31px; border: 1px solid transparent; border-radius: 7px; background: transparent; color: #cbd2e8; font-size: .8rem; white-space: nowrap; }
	.action:hover:not(:disabled), .action[aria-pressed='true'] { background: #282c44; border-color: #413a60; color: white; }
	.action:disabled { opacity: .42; }
	.action.icon { width: 32px; flex-shrink: 0; padding: 0; }
	.action.add { background: #382b5b; border-color: #5a4488; color: #efe3ff; }
	.action.export { background: #a991fa; color: #171128; font-weight: 700; }
	.action.export:hover { background: #c2aeff; color: #171128; }
	.action.danger { color: #fba0ac; }
	.divider { width: 1px; height: 20px; background: #353a50; flex: 0 0 1px; }
	.grow { flex: 1; }
	.work { position: relative; flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr); }
	.work.withInspector { grid-template-columns: minmax(0, 1fr) 238px; }
	.canvas { min-width: 0; min-height: 0; position: relative; touch-action: none; overflow: hidden; background: radial-gradient(circle, #33394e 1px, transparent 1px) 0 0 / var(--grid) var(--grid), #10131d; }
	.canvas.hand, .canvas.hand :global(.node) { cursor: grab; }
	.canvas:active { cursor: grabbing; }
	.inspector { display: flex; flex-direction: column; gap: 10px; min-height: 0; overflow: auto; border-left: 1px solid #2b3043; padding: 12px; }
	h2 { font-size: .86rem; display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 29px; }
	label { display: grid; gap: 4px; color: #bac1d7; font-size: .75rem; }
	input:not([type='checkbox']), textarea, select { min-width: 0; width: 100%; border: 1px solid #34384d; border-radius: 7px; padding: 7px 8px; background: #191d2b; font-size: .82rem; color: #eef0fb; }
	textarea { resize: vertical; }
	.sizing { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
	.colors { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
	.colors button { width: 22px; height: 22px; border: 2px solid #141722; border-radius: 50%; background: var(--swatch); }
	.colors button[aria-pressed='true'] { outline: 1px solid #dbe0ff; }
	.colors input[type='color'] { width: 25px; height: 25px; padding: 1px; }
	.snap { display: flex; align-items: center; gap: 5px; margin-top: auto; padding-top: 6px; }
	.snap input { accent-color: #a991fa; }
	.shapes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; }
	.shape { min-height: 47px; display: flex; align-items: center; gap: 5px; text-align: left; border: 1px solid #2d3247; border-radius: 7px; background: #1a1e2d; color: #d9e0f4; font-size: .71rem; padding: 5px; }
	.shape:hover { background: #292d44; border-color: #635487; }
	.glyph { width: 17px; height: 13px; border: 1px solid #b49afb; border-radius: 3px; flex: 0 0 17px; color: #c6b0ff; display: grid; place-items: center; line-height: 1; }
	.glyph[data-shape='decision'] { transform: rotate(45deg) scale(.68); border-radius: 1px; }
	.glyph[data-shape='terminal'], .glyph[data-shape='topic'], .glyph[data-shape='usecase'], .glyph[data-shape='event'] { border-radius: 50%; }
	.glyph[data-shape='input'] { transform: skew(-14deg); }
	.glyph[data-shape='actor'] { border: 0; font-size: 17px; }
	.viewtools, .link-tip { position: absolute; display: flex; align-items: center; gap: 2px; padding: 4px; border-radius: 10px; border: 1px solid #30374d; background: #151926; box-shadow: 0 4px 18px #0c0d14b0; }
	.viewtools { bottom: 10px; left: 10px; }
	.zoom-value { min-width: 42px; text-align: center; color: #dbe0f4; font-variant-numeric: tabular-nums; }
	.link-tip { top: 10px; left: 10px; padding-left: 10px; }
	.empty { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 12px; pointer-events: none; color: #c5b3fb; }
	.empty button { pointer-events: auto; }
	.popover { position: absolute; top: 8px; right: 8px; z-index: 2; width: min(340px, calc(100% - 16px)); max-height: calc(100% - 16px); overflow: auto; display: grid; gap: 5px; padding: 11px; border: 1px solid #404660; border-radius: 11px; background: #202437; box-shadow: 0 12px 40px #0a0b14d9; }
	.popover.wide { width: min(620px, calc(100% - 16px)); }
	.template-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 7px; }
	.template { text-align: left; display: flex; align-items: flex-start; gap: 8px; border: 1px solid #3b435e; padding: 9px;
		border-radius: 8px; background: #191e2f; color: #e8ecfb; }
	.template:hover { border-color: #a991fa; background: #2a2844; }
	.template :global(svg) { color: #b9a7ff; flex-shrink: 0; }
	.template strong, .template small { display: block; }
	.template small { margin-top: 4px; color: #aebad0; }
	.inline-tools { display: inline-flex; flex-wrap: wrap; gap: 3px; }
	.shortcuts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 0; }
	.shortcuts dd { margin: 0; color: #bcb4d3; }
	.mini { position: absolute; bottom: 10px; right: 10px; width: 146px; height: 100px; border: 1px solid #3b435c;
		border-radius: 8px; overflow: hidden; background: #161b29; box-shadow: 0 4px 18px #0c0d14b0; }
	.popover > .action { justify-content: flex-start; white-space: normal; text-align: left; }
	.formats { display: flex; flex-wrap: wrap; gap: 4px; }
	.formats .action { border-color: #3c4260; }
	footer { justify-content: space-between; border-bottom: 0; border-top: 1px solid #2b3043; gap: 8px; padding: 6px 10px; font-size: .7rem; color: #aab4cc; }
	footer span:last-child { text-align: right; }
	@media (max-width: 760px) {
		.top { gap: 5px; padding: 7px; min-height: 51px; }
		.identity div, nav button span, .hide-compact { display: none; }
		.mini { width: 100px; height: 64px; bottom: 55px; }
		nav { gap: 1px; }
		nav .action { padding-inline: 6px; }
		.work.withInspector { grid-template-columns: minmax(0, 1fr) 155px; }
		.inspector { padding: 7px; }
		.shapes { grid-template-columns: 1fr; }
		.shape { min-height: 31px; }
	}
	@media (max-width: 450px) {
		.work.withInspector { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(140px, 1fr) minmax(100px, 29%); }
		.inspector { border-left: 0; border-top: 1px solid #2b3043; }
		.shapes { grid-template-columns: repeat(3, minmax(0, 1fr)); }
	}
</style>
