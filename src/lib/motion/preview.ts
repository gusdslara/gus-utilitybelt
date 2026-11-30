/** Guarda o quadro que o editor já tem desenhado, sem instanciar outro player. */
export function stagePreview(stage: HTMLElement | undefined, width: number, height: number, background: string | null) {
	const source = stage?.querySelector('.anim svg');
	if (!source || width < 1 || height < 1) return undefined;
	const svg = source.cloneNode(true) as SVGSVGElement;
	const scale = Math.min(1, 360 / Math.max(width, height));
	svg.setAttribute('width', String(Math.max(1, Math.round(width * scale))));
	svg.setAttribute('height', String(Math.max(1, Math.round(height * scale))));
	svg.removeAttribute('style');
	if (background) {
		const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
		rect.setAttribute('width', String(width));
		rect.setAttribute('height', String(height));
		rect.setAttribute('fill', background);
		svg.prepend(rect);
	}
	return new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' });
}
