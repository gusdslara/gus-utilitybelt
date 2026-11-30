<script lang="ts">
	import { ports, type Diagram, type DiagramEdge, type DiagramNode, type Point, type Port, type ResizeHandle } from '#lib/diagram/model.ts';
	import { connectionPath, depthOrder, edgeGeometry, facing, portPoint } from '#lib/diagram/geometry.ts';
	import { technologies } from '#lib/diagram/catalog.ts';
	import TechIcon from './TechIcon.svelte';

	type ViewBox = { x: number; y: number; width: number; height: number };
	let { diagram, view, svg = $bindable(), selected, source, magnification, connecting, showHandles, onnode, onedge, onbackground, onresize, onport }: {
		diagram: Diagram; view: ViewBox; svg?: SVGSVGElement; selected: Set<string>; source: string | null;
		onnode: (event: PointerEvent | KeyboardEvent | MouseEvent, node: DiagramNode, edit?: boolean) => void;
		magnification: number; showHandles: boolean;
		connecting?: { node: DiagramNode; port: Port; end: Point };
		onedge: (edge: DiagramEdge) => void; onbackground: (event: PointerEvent) => void;
		onresize: (event: PointerEvent, node: DiagramNode, handle: ResizeHandle) => void;
		onport: (event: PointerEvent | KeyboardEvent, node: DiagramNode, port: Port) => void;
	} = $props();

	const frames = $derived(depthOrder(diagram.nodes));
	const active = $derived(selected.size === 1 ? diagram.nodes.find((n) => selected.has(n.id)) : undefined);
	const size = $derived(1 / magnification);
	const handles: { x: ResizeHandle['x']; y: ResizeHandle['y']; cursor: string; title: string }[] = [
		{ x: -1, y: -1, cursor: 'nwse-resize', title: 'superior esquerdo' },
		{ x: 0, y: -1, cursor: 'ns-resize', title: 'superior' },
		{ x: 1, y: -1, cursor: 'nesw-resize', title: 'superior direito' },
		{ x: 1, y: 0, cursor: 'ew-resize', title: 'direito' },
		{ x: 1, y: 1, cursor: 'nwse-resize', title: 'inferior direito' },
		{ x: 0, y: 1, cursor: 'ns-resize', title: 'inferior' },
		{ x: -1, y: 1, cursor: 'nesw-resize', title: 'inferior esquerdo' },
		{ x: -1, y: 0, cursor: 'ew-resize', title: 'esquerdo' }
	];
	const labels: Record<Port, string> = { top: 'superior', right: 'direita', bottom: 'inferior', left: 'esquerda' };

	const edges = $derived.by(() => {
		const nodes = new Map(diagram.nodes.map((n) => [n.id, n]));
		const pairs = new Map<string, DiagramEdge[]>();
		const messages = diagram.edges.filter((e) => nodes.get(e.from)?.shape === 'lifeline' && nodes.get(e.to)?.shape === 'lifeline');
		const messageOrder = new Map(messages.map((e, i) => [e.id, i]));
		for (const e of diagram.edges) {
			const key = [e.from, e.to].sort().join(':');
			const list = pairs.get(key) ?? [];
			list.push(e);
			pairs.set(key, list);
		}
		return [...pairs.values()].flatMap((group) => group.map((edge, i) => {
			const a = nodes.get(edge.from), b = nodes.get(edge.to);
			if (!a || !b) return null;
			const order = messageOrder.get(edge.id);
			if (order !== undefined) {
				const start = Math.max(a.y - a.height / 2, b.y - b.height / 2) + 44;
				const end = Math.max(start + 28, Math.min(a.y + a.height / 2, b.y + b.height / 2));
				const y = start + (end - start) * (order + 1) / (messages.length + 1);
				const path = a === b ? `M ${a.x} ${y - 12} h 42 v 12 H ${a.x}` : `M ${a.x} ${y} H ${b.x}`;
				return { edge, path, x: a === b ? a.x + 21 : (a.x + b.x) / 2, y: a === b ? y - 12 : y };
			}
			const offset = (i - (group.length - 1) / 2) * 32;
			return { edge, ...edgeGeometry(edge, a, b, offset) };
		})).filter((item) => item !== null);
	});

	function wrap(value: string, width: number, size: number, max: number) {
		const limit = Math.max(4, Math.floor(width / (size * .56)));
		const lines: string[] = [];
		for (const paragraph of value.split('\n')) {
			let row = '';
			for (const word of paragraph.split(/\s+/)) {
				if (row && row.length + 1 + word.length > limit) { lines.push(row); row = ''; }
				const letters = Array.from(word);
				while (letters.length > limit) lines.push(letters.splice(0, limit).join(''));
				row = [row, letters.join('')].filter(Boolean).join(' ');
				if (lines.length >= max) break;
			}
			lines.push(row);
			if (lines.length >= max) break;
		}
		if (lines.length > max || lines.join(' ').trim().length < value.replace(/\s+/g, ' ').trim().length) {
			lines[max - 1] = (lines[max - 1] ?? '').slice(0, limit - 1).trimEnd() + '…';
		}
		return lines.slice(0, max);
	}

	function activate(event: KeyboardEvent, run: () => void) {
		if (event.key !== 'Enter' && event.key !== ' ') return;
		event.preventDefault();
		event.stopPropagation();
		run();
	}
</script>

<svg xmlns="http://www.w3.org/2000/svg" bind:this={svg} viewBox="{view.x} {view.y} {view.width} {view.height}"
	width="100%" height="100%" font-family="system-ui, sans-serif" aria-label="Área de desenho" role="group">
	<defs>
		<marker id="map-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto-start-reverse"><path d="M 0 0 L 8 4 L 0 8 Z" fill="context-stroke" /></marker>
		<marker id="map-triangle" markerWidth="12" markerHeight="12" refX="11" refY="6" orient="auto"><path d="M 1 1 L 11 6 L 1 11 Z" fill="#10131d" stroke="context-stroke" /></marker>
		<marker id="map-diamond-filled" markerWidth="13" markerHeight="9" refX="1" refY="4.5" orient="auto"><path d="M 1 4.5 L 6.5 1 L 12 4.5 L 6.5 8 Z" fill="context-stroke" /></marker>
		<marker id="map-diamond" markerWidth="13" markerHeight="9" refX="1" refY="4.5" orient="auto"><path d="M 1 4.5 L 6.5 1 L 12 4.5 L 6.5 8 Z" fill="#10131d" stroke="context-stroke" /></marker>
	</defs>
	{#each diagram.nodes.filter((node) => node.shape === 'lifeline') as node (node.id)}
		<path d="M {node.x} {node.y - node.height / 2 + 35} V {node.y + node.height / 2}" stroke={node.color} stroke-width="1.5" stroke-dasharray="5 5" pointer-events="none" />
	{/each}
	<rect x={view.x} y={view.y} width={view.width} height={view.height} fill="transparent" data-ui role="presentation" onpointerdown={onbackground} />
	{#each frames as node (node.id)}
		{@const x = node.x - node.width / 2}
		{@const y = node.y - node.height / 2}
		{@const tech = technologies.get(node.technology ?? '')}
		<g class="node frame" data-node={node.id} role="button" tabindex="0" aria-label={node.title || 'Contêiner'}
			onpointerdown={(e) => onnode(e, node)} ondblclick={(e) => onnode(e, node, true)}
			onkeydown={(e) => activate(e, () => onnode(e, node, e.key === 'Enter'))}>
			<title>{[node.title, node.body].filter(Boolean).join('\n')}</title>
			<rect {x} {y} width={node.width} height={node.height} rx="11" fill={node.color} fill-opacity=".06"
				stroke={node.color} stroke-width="1.7" stroke-opacity=".76" pointer-events="none" />
			<rect data-ui {x} {y} width={node.width} height={node.height} rx="11" fill="none" stroke="transparent" stroke-width="12" />
			<rect {x} {y} width={node.width} height="35" rx="10" fill={node.color} fill-opacity=".16" />
			{#if tech}<TechIcon {tech} x={x + 10} y={y + 8} size={18} />{/if}
			<text x={x + (tech ? 36 : 12)} y={y + 22} fill="#eef1fc" font-size="14" font-weight="700">{wrap(node.title, node.width * .53, 14, 1)[0]}</text>
			{#if node.width >= 360 && node.body}
				<text x={x + node.width - 12} y={y + 22} fill="#b9c5df" font-size="11" text-anchor="end">{wrap(node.body, node.width * .39, 11, 1)[0]}</text>
			{/if}
		</g>
	{/each}
	{#each edges as { edge, path, x, y } (edge.id)}
		{@const markerEnd = edge.relation === 'inheritance' ? 'url(#map-triangle)' : ['arrow', 'both', 'dashed'].includes(edge.relation) ? 'url(#map-arrow)' : undefined}
		{@const markerStart = edge.relation === 'both' ? 'url(#map-arrow)' : edge.relation === 'composition' ? 'url(#map-diamond-filled)' : edge.relation === 'aggregation' ? 'url(#map-diamond)' : undefined}
		<g role="button" tabindex="0" aria-label={edge.label || 'Conexão'} class="connection"
			onclick={() => onedge(edge)} onkeydown={(e) => activate(e, () => onedge(edge))}>
			<path data-ui d={path} fill="none" stroke="transparent" stroke-width="20" />
			<path d={path} fill="none" stroke={edge.color ?? (edge.relation === 'branch' ? '#7468a4' : '#9caac9')} stroke-width="1.9"
				stroke-dasharray={edge.relation === 'dashed' ? '7 5' : undefined} marker-start={markerStart} marker-end={markerEnd} />
			{#if selected.has(edge.id)}<path data-ui d={path} fill="none" stroke="#d8bcff" stroke-width="3" />{/if}
			{#if edge.label}
				<text {x} y={y - 5} fill="#e2e8fa" stroke="#10131d" stroke-width="5" paint-order="stroke" stroke-linejoin="round"
					text-anchor="middle" font-size="12">{edge.label.length > 80 ? edge.label.slice(0, 79) + '…' : edge.label}</text>
			{/if}
		</g>
	{/each}
	{#each diagram.nodes.filter((node) => node.shape !== 'group') as node (node.id)}
		{@const w = node.width / 2}
		{@const h = node.height / 2}
		{@const tech = technologies.get(node.technology ?? '')}
		{@const iconSize = tech && !['image', 'actor', 'lifeline'].includes(node.shape) ? Math.max(0, Math.min(24, node.width / 5, node.height / 3)) : 0}
		{@const textX = iconSize ? iconSize / 2 + 4 : 0}
		{@const titleWidth = node.shape === 'decision' ? node.width * .66 : node.width - 22 - (iconSize ? iconSize + 8 : 0)}
		{@const title = wrap(node.title, titleWidth, 14, ['class', 'image', 'decision', 'actor', 'lifeline'].includes(node.shape) || (node.body && !tech) ? 1 : 2)}
		{@const body = node.body ? wrap(node.body, titleWidth, 11, Math.max(1, Math.floor((node.height - (node.shape === 'decision' ? 76 : 42)) / 14))) : []}
		{@const titleY = node.shape === 'class' || node.shape === 'lifeline' ? -h + 24 : node.shape === 'actor' || node.shape === 'image' ? h - 10 : node.shape === 'database' ? 4 - (body.length * 7) : 5 - (body.length * 7) - ((title.length - 1) * 9)}
		<g role="button" tabindex="0" aria-label={node.title || 'Bloco'} class="node" data-node={node.id}
			transform="translate({node.x} {node.y})" onpointerdown={(e) => onnode(e, node)}
			ondblclick={(e) => onnode(e, node, true)} onkeydown={(e) => activate(e, () => onnode(e, node, e.key === 'Enter'))}>
			<title>{[node.title, node.body].filter(Boolean).join('\n')}</title>
			<g fill="#1a2032" stroke={node.color} stroke-width="1.8">
				{#if node.shape === 'decision'}
					<path d="M 0 {-h} L {w} 0 L 0 {h} L {-w} 0 Z" />
				{:else if node.shape === 'usecase' || node.shape === 'event'}
					<ellipse rx={w} ry={h} />
					{#if node.shape === 'event'}<ellipse rx={w - 5} ry={h - 5} fill="none" />{/if}
				{:else if node.shape === 'input'}
					<path d="M {-w + 19} {-h} H {w} L {w - 19} {h} H {-w} Z" />
				{:else if node.shape === 'database'}
					<path d="M {-w} {-h + 12} C {-w} {-h - 4} {w} {-h - 4} {w} {-h + 12} V {h - 12} C {w} {h + 4} {-w} {h + 4} {-w} {h - 12} Z M {-w} {-h + 12} C {-w} {-h + 28} {w} {-h + 28} {w} {-h + 12}" />
				{:else if node.shape === 'note'}
					<path d="M {-w} {-h} H {w - 18} L {w} {-h + 18} V {h} H {-w} Z M {w - 18} {-h} V {-h + 18} H {w}" />
				{:else if node.shape === 'lifeline'}
					<rect x={-w} y={-h} width={node.width} height="36" rx="7" />
				{:else if node.shape === 'actor'}
					<rect x={-w} y={-h} width={node.width} height={node.height} fill="transparent" stroke="none" />
					<g transform="translate(0 {-h + 4})">
						<circle cy="12" r="9" />
						<path d="M 0 21 V 46 M -17 30 H 17 M -15 64 L 0 46 L 15 64" fill="none" stroke-linecap="round" />
					</g>
				{:else}
					<rect x={-w} y={-h} width={node.width} height={node.height} rx={node.shape === 'terminal' ? h : node.shape === 'topic' ? 16 : 8} />
					{#if node.shape === 'class'}<path d="M {-w} {-h + 36} H {w}" />{/if}
					{#if node.shape === 'component'}<path d="M {w - 24} {-h + 8} h 15 v 16 h -15 Z M {w - 28} {-h + 11} h 9 v 4 h -9 Z M {w - 28} {-h + 18} h 9 v 4 h -9 Z" />{/if}
				{/if}
			</g>
			{#if node.shape === 'image' && node.image}
				<image href={node.image} x={-w + 8} y={-h + 7} width={node.width - 16} height={node.height - 29} preserveAspectRatio="xMidYMid meet" />
			{/if}
			{#if tech && iconSize}<TechIcon {tech} x={-w + 10} y={-iconSize / 2} size={iconSize} />{/if}
			{#each title as line, i}
				<text x={textX} y={titleY + i * 18} text-anchor="middle" font-size="14" font-weight="650" fill="#f2f4ff">{line}</text>
			{/each}
			{#if !['image', 'actor', 'lifeline'].includes(node.shape)}
				{#each body as line, i}
					<text x={node.shape === 'class' ? -w + 10 + (iconSize ? iconSize + 8 : 0) : textX} y={titleY + 19 + (title.length - 1) * 18 + i * 14} text-anchor={node.shape === 'class' ? 'start' : 'middle'}
						font-size="11" fill="#b9c5df" font-family={node.shape === 'class' ? 'monospace' : undefined}>{line}</text>
				{/each}
			{/if}
			{#if selected.has(node.id) || source === node.id}
				<rect data-ui x={-w - 5} y={-h - 5} width={node.width + 10} height={node.height + 10} rx="10"
					fill="none" stroke={source === node.id ? '#5eead4' : '#d8bcff'} stroke-width="1.5" stroke-dasharray="4 4" pointer-events="none" />
			{/if}
		</g>
	{/each}
	{#if active && showHandles}
		{@const { x, y, width, height } = active}
		<g data-ui>
			{#if active.shape === 'group'}
				<rect x={x - width / 2} y={y - height / 2} {width} {height} rx="11" fill="none" stroke="#d8bcff" stroke-dasharray="4 4" pointer-events="none" />
			{/if}
			{#each handles as handle}
				{@const hx = x + handle.x * width / 2}
				{@const hy = y + handle.y * height / 2}
				<g role="presentation" data-resize={handle.title} style:cursor={handle.cursor} onpointerdown={(e) => onresize(e, active, handle)}>
					<title>Redimensionar · {handle.title}</title>
					<rect x={hx - size * 8} y={hy - size * 8} width={size * 16} height={size * 16} fill="transparent" />
					<rect x={hx - size * 4} y={hy - size * 4} width={size * 8} height={size * 8} rx={size} fill="#f1eaff" stroke="#5e4894" stroke-width={size} />
				</g>
			{/each}
			{#each ports as port}
				{@const point = portPoint(active, port)}
				{@const cx = point.x + (port === 'left' ? -15 : port === 'right' ? 15 : 0) * size}
				{@const cy = point.y + (port === 'top' ? -15 : port === 'bottom' ? 15 : 0) * size}
				<g role="button" tabindex="0" aria-label={'Conectar pelo lado ' + labels[port]} class="port"
					onpointerdown={(e) => onport(e, active, port)}
					onkeydown={(e) => activate(e, () => onport(e, active, port))}>
					<circle {cx} {cy} r={size * 9} fill="transparent" />
					<circle {cx} {cy} r={size * 4} fill="#5eead4" stroke="#10131d" stroke-width={size} />
				</g>
			{/each}
		</g>
	{/if}
	{#if connecting}
		{@const start = portPoint(connecting.node, connecting.port)}
		{@const preview = connectionPath(start, connecting.end, connecting.port, facing(connecting.end, start), 'curved')}
		<path data-ui d={preview.path} fill="none" stroke="#5eead4" stroke-width={size * 2} stroke-dasharray="{size * 6} {size * 4}" pointer-events="none" />
	{/if}
</svg>

<style>
	svg { display: block; user-select: none; }
	.node { cursor: grab; }
	.connection, .port { cursor: pointer; }
	.node:focus-visible, .connection:focus-visible { outline: 2px solid #d8bcff; outline-offset: 5px; }
</style>
