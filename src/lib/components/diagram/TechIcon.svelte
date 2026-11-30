<script lang="ts">
	import type { Technology } from '#lib/diagram/catalog.ts';

	let { tech, x = 0, y = 0, size = 20 }: { tech: Technology; x?: number; y?: number; size?: number } = $props();
	const ink = $derived.by(() => {
		const color = tech.color.slice(1);
		const channels = [0, 2, 4].map((offset) => parseInt(color.slice(offset, offset + 2), 16));
		const useLight = channels[0] * .299 + channels[1] * .587 + channels[2] * .114 < 95;
		return useLight ? '#e7edf9' : tech.color;
	});
</script>

<svg {x} {y} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
	<path d={tech.path} fill={tech.stroke ? 'none' : ink} stroke={tech.stroke ? ink : 'none'} stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" />
</svg>
