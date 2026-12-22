// Gera src/lib/ai/assets.json: versão e SHA-256 dos binários usados pelas ações de mídia, a partir de node_modules.
// Rodar depois de atualizar algum desses pacotes: `bun run assets` (bun test acusa quando a tabela ficou para trás).
import { join } from 'node:path';

export const FILES = {
	'png.wasm': ['@jsquash/png', 'codec/pkg/squoosh_png_bg.wasm'],
	'jpeg-enc.wasm': ['@jsquash/jpeg', 'codec/enc/mozjpeg_enc.wasm'],
	'jpeg-dec.wasm': ['@jsquash/jpeg', 'codec/dec/mozjpeg_dec.wasm'],
	'webp-enc.wasm': ['@jsquash/webp', 'codec/enc/webp_enc_simd.wasm'],
	'webp-dec.wasm': ['@jsquash/webp', 'codec/dec/webp_dec.wasm'],
	'avif-enc.wasm': ['@jsquash/avif', 'codec/enc/avif_enc.wasm'],
	'avif-dec.wasm': ['@jsquash/avif', 'codec/dec/avif_dec.wasm'],
	'resvg.wasm': ['@resvg/resvg-wasm', 'index_bg.wasm'],
	'lottie.wasm': ['@lottiefiles/dotlottie-web', 'dist/dotlottie-player.wasm'],
	'h264.js': ['h264-mp4-encoder', 'embuild/dist/h264-mp4-encoder.web.js'],
	'onnx.wasm': ['onnxruntime-web', 'dist/ort-wasm-simd-threaded.wasm'],
	'inter-400.ttf': ['@expo-google-fonts/inter', '400Regular/Inter_400Regular.ttf'],
	'inter-700.ttf': ['@expo-google-fonts/inter', '700Bold/Inter_700Bold.ttf'],
	'mono-400.ttf': ['@expo-google-fonts/jetbrains-mono', '400Regular/JetBrainsMono_400Regular.ttf']
} as const;

export async function buildTable() {
	const root = join(import.meta.dir, '../node_modules');
	const table: Record<string, { package: string; version: string; file: string; sha256: string }> = {};
	for (const [name, [pkg, file]] of Object.entries(FILES)) {
		const { version } = await Bun.file(join(root, pkg, 'package.json')).json();
		const sha256 = new Bun.CryptoHasher('sha256').update(await Bun.file(join(root, pkg, file)).arrayBuffer()).digest('hex');
		table[name] = { package: pkg, version, file, sha256 };
	}
	return table;
}

if (import.meta.main) await Bun.write(join(import.meta.dir, '../src/lib/ai/assets.json'), JSON.stringify(await buildTable(), null, '\t') + '\n');
