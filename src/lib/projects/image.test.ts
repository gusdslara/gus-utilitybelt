import { expect, test } from 'bun:test';
import { encodeImage, inspectImage, renameImage } from './image.ts';

test('preserva a estrutura de camadas e os dados raster ao renomear um projeto', async () => {
	const pixels = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
	const image = await encodeImage({ name: 'Imagem original', width: 240, height: 320, active: 1 }, [
		{ settings: { name: 'Raster', opacity: .8, locked: true }, image: Promise.resolve(pixels) },
		{ settings: { name: 'Vetor', visible: false }, image: null }
	]);
	const renamed = await renameImage(image, 'Cópia para impressão');
	const { manifest, offset } = await inspectImage(renamed);
	expect(manifest.name).toBe('Cópia para impressão');
	expect(manifest.active).toBe(1);
	expect(manifest.layers).toEqual([{ name: 'Raster', opacity: .8, locked: true, bytes: 4 }, { name: 'Vetor', visible: false, bytes: 0 }]);
	expect(new Uint8Array(await renamed.slice(offset).arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71]));
	await expect(inspectImage(renamed.slice(0, renamed.size - 1))).rejects.toThrow('Projeto de imagem inválido.');
});
