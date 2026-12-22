// Diagrama → SVG em texto, sem DOM (ações de IA, CLI e MCP). Espelha components/diagram/Graph.svelte:
// ao mudar o desenho dos blocos lá, mudar aqui também.
import { technologies, type Technology } from './catalog.ts';
import { depthOrder, edgeGeometry } from './geometry.ts';
import { bounds, type Diagram, type DiagramEdge, type DiagramNode } from './model.ts';

export const DIAGRAM_BACKGROUND = '#10131d';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function wrapText(value: string, width: number, size: number, max: number) {
	const limit = Math.max(4, Math.floor(width / (size * 0.56)));
	const lines: string[] = [];
	for (const paragraph of value.split('\n')) {
		let row = '';
		for (const word of paragraph.split(/\s+/)) {
			if (row && row.length + 1 + word.length > limit) {
				lines.push(row);
				row = '';
			}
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

function icon(tech: Technology, x: number, y: number, size: number) {
	const [r, g, b] = [1, 3, 5].map((i) => parseInt(tech.color.slice(i, i + 2), 16));
	const ink = r * 0.299 + g * 0.587 + b * 0.114 < 95 ? '#e7edf9' : tech.color;
	return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24"><path d="${tech.path}" fill="${tech.stroke ? 'none' : ink}" stroke="${tech.stroke ? ink : 'none'}" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

/** Posição de cada conexão (paralelas se afastam; mensagens de sequência descem em ordem). */
export function layoutEdges(diagram: Diagram): { edge: DiagramEdge; path: string; x: number; y: number }[] {
	const nodes = new Map(diagram.nodes.map((n) => [n.id, n]));
	const isMessage = (e: DiagramEdge) => nodes.get(e.from)?.shape === 'lifeline' && nodes.get(e.to)?.shape === 'lifeline';
	const messages = diagram.edges.filter(isMessage);
	const pairs = new Map<string, DiagramEdge[]>();
	for (const e of diagram.edges) {
		const key = [e.from, e.to].sort().join(':');
		pairs.set(key, [...(pairs.get(key) ?? []), e]);
	}
	return [...pairs.values()].flatMap((group) => group.flatMap((edge, i) => {
		const a = nodes.get(edge.from), b = nodes.get(edge.to);
		if (!a || !b) return [];
		if (isMessage(edge)) {
			const start = Math.max(a.y - a.height / 2, b.y - b.height / 2) + 44;
			const end = Math.max(start + 28, Math.min(a.y + a.height / 2, b.y + b.height / 2));
			const y = start + ((end - start) * (messages.indexOf(edge) + 1)) / (messages.length + 1);
			return a === b
				? [{ edge, path: `M ${a.x} ${y - 12} h 42 v 12 H ${a.x}`, x: a.x + 21, y: y - 12 }]
				: [{ edge, path: `M ${a.x} ${y} H ${b.x}`, x: (a.x + b.x) / 2, y }];
		}
		return [{ edge, ...edgeGeometry(edge, a, b, (i - (group.length - 1) / 2) * 32) }];
	}));
}

function edgeSvg({ edge, path, x, y }: ReturnType<typeof layoutEdges>[number]) {
	const r = edge.relation, color = edgeColor(edge);
	const end = r === 'inheritance' ? 'map-triangle' : ['arrow', 'both', 'dashed'].includes(r) ? 'map-arrow' : '';
	const start = r === 'both' ? 'map-arrow' : r === 'composition' ? 'map-diamond-filled' : r === 'aggregation' ? 'map-diamond' : '';
	const label = edge.label.length > 80 ? edge.label.slice(0, 79) + '…' : edge.label;
	return `<g><path d="${path}" fill="none" stroke="${esc(color)}" stroke-width="1.9"${r === 'dashed' ? ' stroke-dasharray="7 5"' : ''}${start ? ` marker-start="url(#${markerId(start, color)})"` : ''}${end ? ` marker-end="url(#${markerId(end, color)})"` : ''}/>` +
		(label ? `<text x="${x}" y="${y - 5}" fill="#e2e8fa" stroke="#10131d" stroke-width="5" paint-order="stroke" stroke-linejoin="round" text-anchor="middle" font-size="12">${esc(label)}</text>` : '') + '</g>';
}

function groupSvg(n: DiagramNode) {
	const x = n.x - n.width / 2, y = n.y - n.height / 2, tech = technologies.get(n.technology ?? '');
	return `<g><rect x="${x}" y="${y}" width="${n.width}" height="${n.height}" rx="11" fill="${n.color}" fill-opacity=".06" stroke="${n.color}" stroke-width="1.7" stroke-opacity=".76"/>` +
		`<rect x="${x}" y="${y}" width="${n.width}" height="35" rx="10" fill="${n.color}" fill-opacity=".16"/>` + (tech ? icon(tech, x + 10, y + 8, 18) : '') +
		`<text x="${x + (tech ? 36 : 12)}" y="${y + 22}" fill="#eef1fc" font-size="14" font-weight="700">${esc(wrapText(n.title, n.width * 0.53, 14, 1)[0])}</text>` +
		(n.width >= 360 && n.body ? `<text x="${x + n.width - 12}" y="${y + 22}" fill="#b9c5df" font-size="11" text-anchor="end">${esc(wrapText(n.body, n.width * 0.39, 11, 1)[0])}</text>` : '') + '</g>';
}

function shapeSvg(n: DiagramNode, w: number, h: number): string {
	switch (n.shape) {
		case 'decision': return `<path d="M 0 ${-h} L ${w} 0 L 0 ${h} L ${-w} 0 Z"/>`;
		case 'usecase': return `<ellipse rx="${w}" ry="${h}"/>`;
		case 'event': return `<ellipse rx="${w}" ry="${h}"/><ellipse rx="${w - 5}" ry="${h - 5}" fill="none"/>`;
		case 'input': return `<path d="M ${-w + 19} ${-h} H ${w} L ${w - 19} ${h} H ${-w} Z"/>`;
		case 'database': return `<path d="M ${-w} ${-h + 12} C ${-w} ${-h - 4} ${w} ${-h - 4} ${w} ${-h + 12} V ${h - 12} C ${w} ${h + 4} ${-w} ${h + 4} ${-w} ${h - 12} Z M ${-w} ${-h + 12} C ${-w} ${-h + 28} ${w} ${-h + 28} ${w} ${-h + 12}"/>`;
		case 'note': return `<path d="M ${-w} ${-h} H ${w - 18} L ${w} ${-h + 18} V ${h} H ${-w} Z M ${w - 18} ${-h} V ${-h + 18} H ${w}"/>`;
		// A linha de vida tracejada completa o cabeçalho.
		case 'lifeline': return `<path d="M 0 ${-h + 36} V ${h}" fill="none" stroke-dasharray="6 5"/><rect x="${-w}" y="${-h}" width="${n.width}" height="36" rx="7"/>`;
		case 'actor': return `<g transform="translate(0 ${-h + 4})"><circle cy="12" r="9"/><path d="M 0 21 V 46 M -17 30 H 17 M -15 64 L 0 46 L 15 64" fill="none" stroke-linecap="round"/></g>`;
	}
	const rx = n.shape === 'terminal' ? h : n.shape === 'topic' ? 16 : 8;
	return `<rect x="${-w}" y="${-h}" width="${n.width}" height="${n.height}" rx="${rx}"/>` +
		(n.shape === 'class' ? `<path d="M ${-w} ${-h + 36} H ${w}"/>` : '') +
		(n.shape === 'component' ? `<path d="M ${w - 24} ${-h + 8} h 15 v 16 h -15 Z M ${w - 28} ${-h + 11} h 9 v 4 h -9 Z M ${w - 28} ${-h + 18} h 9 v 4 h -9 Z"/>` : '');
}

function nodeSvg(n: DiagramNode) {
	const w = n.width / 2, h = n.height / 2, s = n.shape, tech = technologies.get(n.technology ?? '');
	const iconSize = tech && !['image', 'actor', 'lifeline'].includes(s) ? Math.max(0, Math.min(24, n.width / 5, n.height / 3)) : 0;
	const textX = iconSize ? iconSize / 2 + 4 : 0;
	const titleWidth = s === 'decision' ? n.width * 0.66 : n.width - 22 - (iconSize ? iconSize + 8 : 0);
	const title = wrapText(n.title, titleWidth, 14, ['class', 'image', 'decision', 'actor', 'lifeline'].includes(s) || (n.body && !tech) ? 1 : 2);
	const body = n.body ? wrapText(n.body, titleWidth, 11, Math.max(1, Math.floor((n.height - (s === 'decision' ? 76 : 42)) / 14))) : [];
	const titleY = s === 'class' || s === 'lifeline' ? -h + 24 : s === 'actor' || s === 'image' ? h - 10 : s === 'database' ? 4 - body.length * 7 : 5 - body.length * 7 - (title.length - 1) * 9;
	const isClass = s === 'class', bodyX = isClass ? -w + 10 + (iconSize ? iconSize + 8 : 0) : textX;
	return `<g transform="translate(${n.x} ${n.y})"><g fill="#1a2032" stroke="${n.color}" stroke-width="1.8">${shapeSvg(n, w, h)}</g>` +
		(s === 'image' && n.image ? `<image href="${n.image}" x="${-w + 8}" y="${-h + 7}" width="${n.width - 16}" height="${n.height - 29}" preserveAspectRatio="xMidYMid meet"/>` : '') +
		(tech && iconSize ? icon(tech, -w + 10, -iconSize / 2, iconSize) : '') +
		title.map((line, i) => `<text x="${textX}" y="${titleY + i * 18}" text-anchor="middle" font-size="14" font-weight="650" fill="#f2f4ff">${esc(line)}</text>`).join('') +
		(['image', 'actor', 'lifeline'].includes(s) ? '' : body.map((line, i) => `<text x="${bodyX}" y="${titleY + 19 + (title.length - 1) * 18 + i * 14}" text-anchor="${isClass ? 'start' : 'middle'}" font-size="11" fill="#b9c5df"${isClass ? ' font-family="monospace"' : ''}>${esc(line)}</text>`).join('')) + '</g>';
}

// Um marcador por cor: `context-stroke` só funciona em navegadores (o resvg pinta de preto).
const MARKERS: Record<string, (color: string) => string> = {
	'map-arrow': (c) => `markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto-start-reverse"><path d="M 0 0 L 8 4 L 0 8 Z" fill="${c}"/>`,
	'map-triangle': (c) => `markerWidth="12" markerHeight="12" refX="11" refY="6" orient="auto"><path d="M 1 1 L 11 6 L 1 11 Z" fill="#10131d" stroke="${c}"/>`,
	'map-diamond-filled': (c) => `markerWidth="13" markerHeight="9" refX="1" refY="4.5" orient="auto"><path d="M 1 4.5 L 6.5 1 L 12 4.5 L 6.5 8 Z" fill="${c}"/>`,
	'map-diamond': (c) => `markerWidth="13" markerHeight="9" refX="1" refY="4.5" orient="auto"><path d="M 1 4.5 L 6.5 1 L 12 4.5 L 6.5 8 Z" fill="#10131d" stroke="${c}"/>`
};
const edgeColor = (e: DiagramEdge) => e.color ?? (e.relation === 'branch' ? '#7468a4' : '#9caac9');
const markerId = (name: string, color: string) => `${name}-${color.replace(/[^\w]/g, '')}`;
function markers(edges: DiagramEdge[]) {
	return [...new Set(edges.map(edgeColor))].flatMap((c) => Object.entries(MARKERS).map(([name, draw]) => `<marker id="${markerId(name, c)}" ${draw(esc(c))}</marker>`)).join('');
}

export function renderDiagram(diagram: Diagram, background: string = DIAGRAM_BACKGROUND) {
	const { x, y, width, height } = bounds(diagram.nodes, 48);
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}" font-family="system-ui, sans-serif">` +
		`<title>${esc(diagram.title)}</title><defs>${markers(diagram.edges)}</defs><rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${background}"/>` +
		depthOrder(diagram.nodes).map(groupSvg).join('') + layoutEdges(diagram).map(edgeSvg).join('') +
		diagram.nodes.filter((n) => n.shape !== 'group').map(nodeSvg).join('') + '</svg>';
	return { svg, width, height };
}
