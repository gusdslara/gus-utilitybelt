import { ui } from '#lib/ai/ui.svelte.ts';
import type { Project, ProjectKind } from './storage.ts';

type Request = { kind: ProjectKind; project?: Project };
class ProjectsUi {
	visible = $state(false);
	filter = $state<ProjectKind | 'all'>('all');
	request = $state.raw<Request>();
	renamed = $state.raw<{ id: string; title: string }>();
	current = $state<Partial<Record<ProjectKind, string>>>({});

	show(kind: ProjectKind | 'all' = 'all') {
		this.filter = kind;
		this.visible = true;
	}

	navigate(kind: ProjectKind, project?: Project) {
		this.visible = false;
		if (project && ui.current === kind && this.current[kind] === project.id
			&& (kind !== 'motion' || ui.motionMode === (project.format === 'json' ? 'view' : 'create'))
			&& (kind !== 'image' || ui.imageMode === 'edit')) return;
		this.request = { kind, project };
		if (kind === 'motion') ui.motionMode = project?.format === 'json' ? 'view' : 'create';
		if (kind === 'image') ui.imageMode = 'edit';
		ui.automation = false;
		ui.select(kind);
	}

	take(kind: ProjectKind) {
		const request = this.request;
		if (request?.kind !== kind) return undefined;
		this.request = undefined;
		return request;
	}
}

export const projectsUi = new ProjectsUi();
