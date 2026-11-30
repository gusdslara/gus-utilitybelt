<script lang="ts">
	import { Workflow, Image, Clapperboard } from '@lucide/svelte';
	import type { Project } from '#lib/projects/storage.ts';

	let { project }: { project: Project } = $props();
	let src = $state('');
	const Icon = $derived(project.kind === 'diagram' ? Workflow : project.kind === 'image' ? Image : Clapperboard);

	$effect(() => {
		if (!project.preview) { src = ''; return; }
		const url = URL.createObjectURL(project.preview);
		src = url;
		return () => URL.revokeObjectURL(url);
	});
</script>

<div class="preview" class:diagram={project.kind === 'diagram'} class:image={project.kind === 'image'} class:motion={project.kind === 'motion'} aria-hidden="true">
	{#if src}<img {src} alt="" loading="lazy" />{:else}
		<span><Icon size={30} strokeWidth={1.6} /></span>
	{/if}
</div>

<style>
	.preview { aspect-ratio: 16 / 8; overflow: hidden; display: grid; place-items: center; background: #161a28; border-bottom: 1px solid #292f45; }
	.preview img { display: block; width: 100%; height: 100%; max-height: 100%; object-fit: contain; }
	.preview span { display: grid; place-items: center; width: 55px; height: 55px; border-radius: 16px; border: 1px solid currentColor; }
	.diagram { background: radial-gradient(circle at center, #59468922 1px, transparent 1px) 0 0 / 13px 13px, #17162a; color: #c8adff; }
	.image { background: repeating-conic-gradient(#222c3c 0% 25%, #1b2433 0% 50%) 0 0 / 20px 20px; color: #83d2f1; }
	.motion { background: linear-gradient(145deg, #322039, #1d1a30); color: #f9a8d4; }
</style>
