import { describe, expect, test } from 'bun:test';
import { architectureTemplates } from './architecture.ts';
import { containingGroup, descendants, edgeGeometry, resizeGeometry } from './geometry.ts';
import { makeDiagram, makeEdge, makeNode, mermaid, parseDiagram } from './model.ts';

describe('diagramas de arquitetura', () => {
	test('reabre projetos anteriores e os novos modelos no formato local', () => {
		const oldProject = makeDiagram('Mapa anterior', [makeNode('topic', 'Ideia central', 0, 0)]);
		const diagrams = [oldProject, ...architectureTemplates.map((template) => template.create())];
		for (const diagram of diagrams) {
			const saved = JSON.parse(JSON.stringify(diagram));
			expect(parseDiagram(saved)).toEqual(saved);
		}
	});

	test('preserva os níveis de infraestrutura e bloqueia referências circulares', () => {
		const diagram = architectureTemplates[0].create();
		const vps = diagram.nodes.find((node) => node.technology === 'vps')!;
		const api = diagram.nodes.find((node) => node.technology === 'nestjs')!;
		expect(containingGroup(diagram.nodes, api)?.id).toBe(api.parent);
		expect(descendants(diagram.nodes, new Set([vps.id])).has(api.id)).toBe(true);
		expect(mermaid(diagram)).toContain('subgraph n1["VPS · produção');
		vps.parent = api.parent;
		expect(() => parseDiagram(diagram)).toThrow('Invalid group');
	});

	test('mantém o canto fixo e protege o conteúdo durante o redimensionamento', () => {
		const group = makeNode('group', 'VPS', 250, 160, { width: 400, height: 240 });
		const child = makeNode('technology', 'API', 370, 205, { width: 100, height: 60, parent: group.id });
		const result = resizeGeometry(group, { x: 1, y: 1 }, { x: -250, y: -220 }, [child], 20, false);
		expect(result.x - result.width / 2).toBe(50);
		expect(result.y - result.height / 2).toBe(40);
		expect(result.x + result.width / 2).toBeGreaterThan(child.x + child.width / 2);
		expect(result.y + result.height / 2).toBeGreaterThan(child.y + child.height / 2);
	});

	test('conecta pelas portas escolhidas e respeita o traçado selecionado', () => {
		const from = makeNode('technology', 'Entrada', 100, 100, { width: 100, height: 60 });
		const to = makeNode('technology', 'Saída', 300, 240, { width: 100, height: 60 });
		const edge = { ...makeEdge(from.id, to.id, 'arrow'), fromPort: 'bottom', toPort: 'left', routing: 'straight' } as const;
		expect(edgeGeometry(edge, from, to).path).toBe('M 100 130 L 250 240');
		const restored = parseDiagram(makeDiagram('Ligações', [from, to], [edge]));
		expect(restored.edges[0]).toEqual(edge);
	});
});
