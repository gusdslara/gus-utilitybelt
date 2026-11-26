import { coordinateLimit, maxDimension, type DiagramEdge, type DiagramNode, type Point, type Port, type ResizeHandle } from './model.ts';

const vectors: Record<Port, Point> = {
	top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 }
};

export function portPoint(node: DiagramNode, port: Port): Point {
	const v = vectors[port];
	return { x: node.x + v.x * node.width / 2, y: node.y + v.y * node.height / 2 };
}

export function facing(from: Point, to: Point): Port {
	const dx = to.x - from.x, dy = to.y - from.y;
	return Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'top' : 'bottom');
}

function offsetPoint(p: Point, v: Point, distance: number) {
	return { x: p.x + v.x * distance, y: p.y + v.y * distance };
}

const svgPoint = (p: Point) => `${p.x} ${p.y}`;

export function connectionPath(a: Point, b: Point, from: Port, to: Port, routing: 'orthogonal' | 'curved' | 'straight', offset = 0) {
	const v = vectors[from], w = vectors[to];
	const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
	if (routing === 'straight') return { path: `M ${svgPoint(a)} L ${svgPoint(b)}`, x, y };
	if (routing === 'curved') {
		const distance = Math.max(30, Math.hypot(b.x - a.x, b.y - a.y) * .42);
		const first = offsetPoint(offsetPoint(a, v, distance), { x: Math.abs(v.y), y: Math.abs(v.x) }, offset);
		const last = offsetPoint(offsetPoint(b, w, distance), { x: Math.abs(w.y), y: Math.abs(w.x) }, offset);
		return { path: `M ${svgPoint(a)} C ${svgPoint(first)} ${svgPoint(last)} ${svgPoint(b)}`,
			x: (a.x + b.x + 3 * (first.x + last.x)) / 8, y: (a.y + b.y + 3 * (first.y + last.y)) / 8 };
	}
	const opposing = v.x ? v.x === -w.x : v.y === -w.y;
	const stub = opposing ? Math.min(22, Math.max(4, (v.x ? Math.abs(b.x - a.x) : Math.abs(b.y - a.y)) / 3)) : 22;
	const first = offsetPoint(a, v, stub), last = offsetPoint(b, w, stub);
	if (v.x && w.x) {
		const lane = v.x === w.x ? (v.x > 0 ? Math.max(first.x, last.x) + 20 : Math.min(first.x, last.x) - 20) + offset : x + offset;
		return { path: `M ${svgPoint(a)} L ${svgPoint(first)} H ${lane} V ${last.y} H ${last.x} L ${svgPoint(b)}`, x: lane, y };
	}
	if (v.y && w.y) {
		const lane = v.y === w.y ? (v.y > 0 ? Math.max(first.y, last.y) + 20 : Math.min(first.y, last.y) - 20) + offset : y + offset;
		return { path: `M ${svgPoint(a)} L ${svgPoint(first)} V ${lane} H ${last.x} V ${last.y} L ${svgPoint(b)}`, x, y: lane };
	}
	const elbow = v.x ? { x: last.x, y: first.y } : { x: first.x, y: last.y };
	return { path: `M ${svgPoint(a)} L ${svgPoint(first)} L ${svgPoint(elbow)} L ${svgPoint(last)} L ${svgPoint(b)}`, ...elbow };
}

export function edgeGeometry(edge: DiagramEdge, a: DiagramNode, b: DiagramNode, offset = 0) {
	if (a.id === b.id && (!edge.fromPort || !edge.toPort || edge.fromPort === edge.toPort)) {
		const x = a.x + a.width / 2, y = a.y - a.height / 2, loop = 54 + Math.abs(offset);
		return { path: `M ${x - 13} ${y} C ${x} ${y - loop} ${x + loop} ${y - loop} ${x} ${y + 17}`, x: x + 12, y: y - loop * .64 };
	}
	const from = edge.fromPort ?? facing(a, b);
	const to = edge.toPort ?? facing(b, a);
	return connectionPath(portPoint(a, from), portPoint(b, to), from, to,
		edge.routing ?? (edge.relation === 'branch' || offset ? 'curved' : 'orthogonal'), offset);
}

export function descendants(nodes: DiagramNode[], roots: ReadonlySet<string>) {
	const children = new Map<string, string[]>();
	for (const node of nodes) {
		if (!node.parent) continue;
		const list = children.get(node.parent) ?? [];
		list.push(node.id);
		children.set(node.parent, list);
	}
	const ids = new Set(roots);
	for (const id of ids) for (const child of children.get(id) ?? []) ids.add(child);
	return ids;
}

export function depthOrder(nodes: DiagramNode[]) {
	const byId = new Map(nodes.map((n) => [n.id, n]));
	const depth = (node: DiagramNode) => {
		let parent = node.parent, count = 0;
		while (parent && count < nodes.length) {
			count++;
			parent = byId.get(parent)?.parent;
		}
		return count;
	};
	return nodes.filter((n) => n.shape === 'group').sort((a, b) => depth(a) - depth(b));
}

export function containingGroup(nodes: DiagramNode[], item: DiagramNode, excluded = new Set<string>()) {
	return depthOrder(nodes).reverse().find((node) => node.id !== item.id && !excluded.has(node.id)
		&& item.x - item.width / 2 >= node.x - node.width / 2 + 5 && item.x + item.width / 2 <= node.x + node.width / 2 - 5
		&& item.y - item.height / 2 >= node.y - node.height / 2 + 34 && item.y + item.height / 2 <= node.y + node.height / 2 - 5);
}

export function resizeGeometry(node: DiagramNode, handle: ResizeHandle, delta: Point, children: DiagramNode[], grid: number, ratio: boolean) {
	const originalLeft = node.x - node.width / 2, originalRight = node.x + node.width / 2;
	const originalTop = node.y - node.height / 2, originalBottom = node.y + node.height / 2;
	const snap = (v: number) => grid ? Math.round(v / grid) * grid : v;
	const minWidth = node.shape === 'group' ? 148 : 72, minHeight = node.shape === 'group' ? 92 : 44;
	let dx = delta.x, dy = delta.y;
	if (ratio && handle.x && handle.y) {
		const fx = dx * handle.x / node.width, fy = dy * handle.y / node.height;
		const factor = Math.abs(fx) > Math.abs(fy) ? fx : fy;
		dx = factor * node.width * handle.x; dy = factor * node.height * handle.y;
	}
	let left = originalLeft, right = originalRight, top = originalTop, bottom = originalBottom;
	if (handle.x < 0) left = Math.max(originalRight - maxDimension, Math.min(snap(left + dx), right - minWidth));
	if (handle.x > 0) right = Math.min(originalLeft + maxDimension, Math.max(snap(right + dx), left + minWidth));
	if (handle.y < 0) top = Math.max(originalBottom - maxDimension, Math.min(snap(top + dy), bottom - minHeight));
	if (handle.y > 0) bottom = Math.min(originalTop + maxDimension, Math.max(snap(bottom + dy), top + minHeight));
	for (const child of children) {
		if (handle.x < 0) left = Math.min(left, Math.max(originalLeft, child.x - child.width / 2 - 8));
		if (handle.x > 0) right = Math.max(right, Math.min(originalRight, child.x + child.width / 2 + 8));
		if (handle.y < 0) top = Math.min(top, Math.max(originalTop, child.y - child.height / 2 - 40));
		if (handle.y > 0) bottom = Math.max(bottom, Math.min(originalBottom, child.y + child.height / 2 + 8));
	}
	const clamp = (v: number) => Math.max(-coordinateLimit, Math.min(coordinateLimit, v));
	return { x: clamp((left + right) / 2), y: clamp((top + bottom) / 2), width: right - left, height: bottom - top };
}
