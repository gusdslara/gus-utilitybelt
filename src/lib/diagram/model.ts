export const shapes = ['topic', 'process', 'decision', 'terminal', 'input', 'database', 'note', 'class', 'actor', 'usecase', 'component', 'event', 'lifeline', 'image', 'group', 'technology'] as const;
export const relations = ['branch', 'arrow', 'dashed', 'both', 'inheritance', 'composition', 'aggregation'] as const;
export type Shape = typeof shapes[number];
export type Relation = typeof relations[number];
export const ports = ['top', 'right', 'bottom', 'left'] as const;
export const routings = ['orthogonal', 'curved', 'straight'] as const;
export type Port = typeof ports[number];
export type Routing = typeof routings[number];
export const maxDimension = 6400;
export type ResizeHandle = { x: -1 | 0 | 1; y: -1 | 0 | 1 };
export type Point = { x: number; y: number };

export type DiagramNode = {
	id: string;
	shape: Shape;
	title: string;
	body: string;
	color: string;
	x: number;
	y: number;
	width: number;
	height: number;
	image?: string;
	parent?: string;
	technology?: string;
};

export type DiagramEdge = {
	id: string;
	from: string;
	to: string;
	label: string;
	relation: Relation;
	fromPort?: Port;
	toPort?: Port;
	routing?: Routing;
	color?: string;
};

export type Diagram = {
	format: 'gus-diagram';
	version: 1;
	id: string;
	title: string;
	nodes: DiagramNode[];
	edges: DiagramEdge[];
};

export const imageData = /^data:image\/(?:png|jpeg|webp|gif|avif);base64,[a-z\d+/]+=*$/i;
export const coordinateLimit = 100_000;
const clampCoordinate = (n: number) => Math.max(-coordinateLimit, Math.min(coordinateLimit, n));
export const palette = ['#a78bfa', '#38bdf8', '#34d399', '#fbbf24', '#fb7185', '#94a3b8'];
export const dimensions: Record<Shape, [number, number]> = {
	topic: [168, 60], process: [166, 68], decision: [170, 112], terminal: [150, 54], input: [172, 68],
	database: [148, 88], note: [164, 98], class: [185, 120], actor: [124, 104], usecase: [168, 74],
	component: [166, 74], event: [104, 76], lifeline: [156, 320], image: [184, 144], group: [440, 280], technology: [178, 72]
};

export function makeNode(shape: Shape, title: string, x: number, y: number, extra: Partial<DiagramNode> = {}): DiagramNode {
	const [width, height] = dimensions[shape];
	return { id: crypto.randomUUID(), shape, title, x, y, width, height, body: '', color: palette[0], ...extra };
}

export function makeEdge(from: string, to: string, relation: Relation, label = ''): DiagramEdge {
	return { id: crypto.randomUUID(), from, to, relation, label };
}

export function makeDiagram(title: string, nodes: DiagramNode[] = [], edges: DiagramEdge[] = []): Diagram {
	return { format: 'gus-diagram', version: 1, id: crypto.randomUUID(), title, nodes, edges };
}

function record(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === 'object' && !Array.isArray(value);
}

const within = (value: unknown, min: number, max: number): value is number =>
	typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const str = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max;
const id = (value: unknown): value is string => typeof value === 'string' && /^[a-z\d_-]{1,100}$/i.test(value);

export function parseDiagram(value: unknown): Diagram {
	if (!record(value) || value.format !== 'gus-diagram' || value.version !== 1 || !id(value.id) ||
		!str(value.title, 200) || !Array.isArray(value.nodes) || !Array.isArray(value.edges)) throw new Error('Invalid .gusmap');
	const nodes: DiagramNode[] = [];
	const edges: DiagramEdge[] = [];
	const ids = new Set<string>();
	const edgeIds = new Set<string>();
	for (const n of value.nodes) {
		if (!record(n) || !id(n.id) || ids.has(n.id) || !shapes.includes(n.shape as Shape) ||
			!str(n.title, 1000) || !str(n.body, 8000) || typeof n.color !== 'string' || !/^#[\da-f]{6}$/i.test(n.color) ||
			!within(n.x, -coordinateLimit, coordinateLimit) || !within(n.y, -coordinateLimit, coordinateLimit) ||
			!within(n.width, 72, maxDimension) || !within(n.height, 44, maxDimension) ||
			(n.parent !== undefined && !id(n.parent)) || (n.technology !== undefined && !id(n.technology)) ||
			(n.shape === 'image' && (typeof n.image !== 'string' || !imageData.test(n.image)))) throw new Error('Invalid node');
		ids.add(n.id);
		nodes.push({
			id: n.id, shape: n.shape as Shape, title: n.title, body: n.body, color: n.color,
			x: n.x, y: n.y, width: n.width, height: n.height, ...(n.shape === 'image' ? { image: n.image as string } : {}),
			...(n.parent ? { parent: n.parent as string } : {}), ...(n.technology ? { technology: n.technology as string } : {})
		});
	}
	const nodeMap = new Map(nodes.map((node) => [node.id, node]));
	for (const node of nodes) {
		let parent = node.parent;
		const seen = new Set([node.id]);
		while (parent) {
			const group = nodeMap.get(parent);
			if (group?.shape !== 'group' || seen.has(parent)) throw new Error('Invalid group');
			seen.add(parent);
			parent = group.parent;
		}
	}
	for (const e of value.edges) {
		if (!record(e) || !id(e.id) || edgeIds.has(e.id) || !id(e.from) || !id(e.to) || !ids.has(e.from) || !ids.has(e.to) ||
			!relations.includes(e.relation as Relation) || !str(e.label, 400) ||
			(e.fromPort !== undefined && !ports.includes(e.fromPort as Port)) || (e.toPort !== undefined && !ports.includes(e.toPort as Port)) ||
			(e.routing !== undefined && !routings.includes(e.routing as Routing)) ||
			(e.color !== undefined && (typeof e.color !== 'string' || !/^#[\da-f]{6}$/i.test(e.color)))) throw new Error('Invalid connection');
		edgeIds.add(e.id);
		edges.push({
			id: e.id, from: e.from, to: e.to, relation: e.relation as Relation, label: e.label,
			...(e.fromPort ? { fromPort: e.fromPort as Port } : {}), ...(e.toPort ? { toPort: e.toPort as Port } : {}),
			...(e.routing ? { routing: e.routing as Routing } : {}), ...(e.color ? { color: e.color as string } : {})
		});
	}
	return { format: 'gus-diagram', version: 1, id: value.id, title: value.title, nodes, edges };
}

export function bounds(nodes: DiagramNode[], padding = 40) {
	if (!nodes.length) return { x: 0, y: 0, width: 800, height: 440 };
	let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
	for (const n of nodes) {
		left = Math.min(left, n.x - n.width / 2);
		top = Math.min(top, n.y - n.height / 2);
		right = Math.max(right, n.x + n.width / 2);
		bottom = Math.max(bottom, n.y + n.height / 2);
	}
	return { x: left - padding, y: top - padding, width: right - left + 2 * padding, height: bottom - top + 2 * padding };
}

export function arrange(diagram: Pick<Diagram, 'nodes' | 'edges'>) {
	if (diagram.nodes.length && diagram.nodes.every((node) => node.shape === 'lifeline')) {
		let x = 0;
		for (const node of diagram.nodes) {
			node.x = clampCoordinate(x + node.width / 2);
			node.y = node.height / 2;
			x += node.width + 100;
		}
		return;
	}
	const incoming = new Map(diagram.nodes.map((node) => [node.id, 0]));
	const outgoing = new Map<string, string[]>();
	for (const e of diagram.edges) {
		if (e.from === e.to) continue;
		incoming.set(e.to, (incoming.get(e.to) ?? 0) + 1);
		const list = outgoing.get(e.from) ?? [];
		list.push(e.to);
		outgoing.set(e.from, list);
	}
	const queue = diagram.nodes.filter((n) => !incoming.get(n.id)).map((n) => n.id);
	const ranks = new Map<string, number>();
	let cursor = 0;
	for (const root of [...queue, ...diagram.nodes.map((n) => n.id)]) {
		if (cursor === queue.length && !ranks.has(root)) queue.push(root);
		while (cursor < queue.length) {
			const current = queue[cursor++];
			const rank = ranks.get(current) ?? 0;
			ranks.set(current, rank);
			for (const next of outgoing.get(current) ?? []) {
				if (ranks.has(next)) continue;
				ranks.set(next, rank + 1);
				queue.push(next);
			}
		}
	}
	const columns = new Map<number, DiagramNode[]>();
	for (const n of diagram.nodes) {
		const rank = ranks.get(n.id) ?? 0;
		const list = columns.get(rank) ?? [];
		list.push(n);
		columns.set(rank, list);
	}
	let x = 0;
	for (const [, col] of [...columns].sort(([a], [b]) => a - b)) {
		const width = Math.max(...col.map((n) => n.width));
		let y = -(col.reduce((sum, n) => sum + n.height + 54, 0) - 54) / 2;
		for (const n of col) {
			n.x = clampCoordinate(x + width / 2);
			n.y = clampCoordinate(y + n.height / 2);
			y += n.height + 54;
		}
		x += width + 100;
	}
}

export function diagramText(diagram: Diagram) {
	const labels = new Map(diagram.nodes.map((node) => [node.id, node.title]));
	const nodes = diagram.nodes.map((n) => [
		n.parent ? `${labels.get(n.parent)} / ${n.title}` : n.title, n.body
	].filter(Boolean).join('\n  ')).join('\n');
	const edges = diagram.edges.map((e) => `${labels.get(e.from)} → ${labels.get(e.to)}${e.label ? ` (${e.label})` : ''}`).join('\n');
	return [diagram.title, nodes, edges].filter(Boolean).join('\n\n');
}

export function mermaid(diagram: Diagram) {
	const escape = (s: string) => s.replace(/[&"<>|#`]/g, (c) => `#${c.charCodeAt(0)};`).replace(/\r?\n/g, '<br/>');
	const ids = new Map(diagram.nodes.map((n, i) => [n.id, `n${i}`]));
	if (diagram.nodes.length && diagram.nodes.every((n) => n.shape === 'lifeline')) {
		const participants = diagram.nodes.map((n) => `  participant ${ids.get(n.id)} as ${escape(n.title.replace(/;/g, '；'))}`);
		const messages = diagram.edges.map((e) => `  ${ids.get(e.from)}${e.relation === 'dashed' ? '-->>' : '->>'}${ids.get(e.to)}: ${escape(e.label.replace(/;/g, '；'))}`);
		return ['sequenceDiagram', ...participants, ...messages, ''].join('\n');
	}
	const childMap = new Map<string | undefined, DiagramNode[]>();
	for (const node of diagram.nodes) {
		const key = ids.has(node.parent ?? '') ? node.parent : undefined;
		const group = childMap.get(key) ?? [];
		group.push(node);
		childMap.set(key, group);
	}
	function render(parent?: string, indent = '  '): string[] {
		return (childMap.get(parent) ?? []).flatMap((node) => {
			const id = ids.get(node.id);
			const title = escape([node.title, node.body].filter(Boolean).join('\n'));
			if (node.shape === 'group') return [`${indent}subgraph ${id}["${title}"]`, ...render(node.id, indent + '  '), `${indent}end`];
			const [left, right] = node.shape === 'decision' ? ['{', '}'] : ['terminal', 'usecase'].includes(node.shape) ? ['([', '])'] : ['[', ']'];
			return [`${indent}${id}${left}"${title}"${right}`];
		});
	}
	const edges = diagram.edges.map((e) => {
		const arrow = e.relation === 'branch' ? '---' : e.relation === 'both' ? '<-->' : e.relation === 'dashed' ? '-.->' : '-->';
		return `  ${ids.get(e.from)} ${arrow}${e.label ? `|"${escape(e.label)}"|` : ''} ${ids.get(e.to)}`;
	});
	return ['flowchart LR', ...render(), ...edges, ''].join('\n');
}

export function readOutline(text: string) {
	const entries = text.split(/\r?\n/).flatMap((line) => {
		const item = line.trim().replace(/^(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+)/, '');
		return item ? [{ item: item.slice(0, 1000), indent: line.match(/^\s*/)?.[0].replace(/\t/g, '    ').length ?? 0 }] : [];
	});
	const nodes: DiagramNode[] = [];
	const edges: DiagramEdge[] = [];
	const stack: { node: DiagramNode; indent: number }[] = [];
	for (const { item, indent } of entries) {
		const node = makeNode('topic', item, 0, 0, { color: palette[stack.length % palette.length] });
		while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
		const parent = stack.at(-1)?.node;
		if (parent) edges.push(makeEdge(parent.id, node.id, 'branch'));
		nodes.push(node);
		stack.push({ node, indent });
	}
	return { nodes, edges };
}
