import { parseDiagram, type Diagram } from '#lib/diagram/model.ts';
import { jsonBlob, type ProjectDraft } from './storage.ts';

export function diagramDraft(diagram: Diagram, preview?: Blob): ProjectDraft {
	return {
		id: diagram.id, kind: 'diagram', format: 'gusmap', title: diagram.title,
		details: `${diagram.nodes.length} blocos · ${diagram.edges.length} conexões`,
		payload: jsonBlob(diagram), preview
	};
}

export async function readDiagram(file: Blob) {
	return parseDiagram(JSON.parse(await file.text()));
}
