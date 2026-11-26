<script lang="ts">
	import { bounds, type DiagramNode, type Point } from '#lib/diagram/model.ts';

	type Rect = Point & { width: number; height: number };
	let { nodes, view, navigate }: { nodes: DiagramNode[]; view: Rect; navigate: (point: Point) => void } = $props();
	let map: SVGSVGElement;
	const frame = $derived(bounds(nodes, 45));
	let dragging = false;

	function move(e: PointerEvent) {
		if (!dragging) return;
		const matrix = map.getScreenCTM();
		if (!matrix) return;
		const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
		navigate({ x: Math.max(frame.x, Math.min(frame.x + frame.width, point.x)), y: Math.max(frame.y, Math.min(frame.y + frame.height, point.y)) });
	}

	function start(e: PointerEvent) {
		if (e.button !== 0) return;
		dragging = true;
		map.setPointerCapture(e.pointerId);
		move(e);
	}

	function key(e: KeyboardEvent) {
		const stepX = frame.width / 10, stepY = frame.height / 10;
		const x = view.x + view.width / 2, y = view.y + view.height / 2;
		if (e.key === 'Home' || e.key === 'Enter') {
			e.preventDefault();
			navigate({ x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 });
		} else if (e.key.startsWith('Arrow')) {
			e.preventDefault();
			navigate({ x: x + (e.key === 'ArrowLeft' ? -stepX : e.key === 'ArrowRight' ? stepX : 0),
				y: y + (e.key === 'ArrowUp' ? -stepY : e.key === 'ArrowDown' ? stepY : 0) });
		}
	}
</script>

<svg bind:this={map} role="button" tabindex="0" aria-label="Minimapa do diagrama" viewBox="{frame.x} {frame.y} {frame.width} {frame.height}"
	onpointerdown={start} onpointermove={move} onlostpointercapture={() => (dragging = false)} onkeydown={key}>
	<title>Clique ou arraste para navegar</title>
	{#each nodes as n (n.id)}
		<rect x={n.x - n.width / 2} y={n.y - n.height / 2} width={n.width} height={n.height} rx="5" fill={n.color} opacity={n.shape === 'group' ? .17 : .8} />
	{/each}
	<rect x={view.x} y={view.y} width={view.width} height={view.height} fill="#9b7dff" fill-opacity=".18" stroke="#cbb8fd" stroke-width="1.2" vector-effect="non-scaling-stroke" />
</svg>

<style>
	svg { display: block; width: 100%; height: 100%; cursor: crosshair; touch-action: none; }
</style>
