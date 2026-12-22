// WASM, fontes e modelos usados pelas ações de mídia, carregados sob demanda na máquina de quem usa.
// Navegador: jsDelivr com integridade conferida. Node/Bun: cli/runtime.ts troca o carregador (cache em disco + SHA-256).
// Nada aqui processa dados num servidor.

import table from './assets.json' with { type: 'json' };

/** nome → arquivo de pacote npm, com versão e SHA-256 fixos. Gerado por `bun run assets` (scripts/assets.ts). */
export const ASSETS = table;
export type AssetName = keyof typeof table;
/** CDN público do npm: os binários pesados não passam pelo nosso servidor. */
export const assetUrl = (name: AssetName) => `https://cdn.jsdelivr.net/npm/${ASSETS[name].package}@${ASSETS[name].version}/${ASSETS[name].file}`;

/** Modelos de IA: vêm direto do Hugging Face para o cliente (nunca pelo nosso servidor). Commit e SHA-256 fixos. */
const HF = 'https://huggingface.co/';
const SAM = HF + 'Xenova/slimsam-77-uniform/resolve/5850ab45f587c112167512ffef949107115e26a0/onnx/';
export const MODELS = {
	modnet: { url: HF + 'Xenova/modnet/resolve/fa2fa546052fba4c08921230a26cc69a333fca12/onnx/model.onnx', sha256: '07c308cf0fc7e6e8b2065a12ed7fc07e1de8febb7dc7839d7b7f15dd66584df9' },
	rmbg: { url: HF + 'briaai/RMBG-1.4/resolve/da1d078376e6691105a5530a374a010627fc60b5/onnx/model_quantized.onnx', sha256: 'a6648479275dfd0ede0f3a8abc20aa5c437b394681b05e5af6d268250aaf40f3' },
	'sam-encoder': { url: SAM + 'vision_encoder_quantized.onnx', sha256: 'cce23c7b2e5d4f330932738fb67ba518e04b0d99ccdd1cccd22a7da4e01f2971' },
	'sam-decoder': { url: SAM + 'prompt_encoder_mask_decoder_quantized.onnx', sha256: 'cb90b279f549d2cab7fd6e20c38522438c65d84bdcca3d2a764cff7d857fdce2' }
} as const;
export type ModelName = keyof typeof MODELS;

export type AssetLoader = { asset(name: AssetName): Promise<Uint8Array>; model(name: ModelName): Promise<Uint8Array> };

async function download(url: string, sha256: string) {
	const integrity = 'sha256-' + btoa(String.fromCharCode(...sha256.match(/../g)!.map((h) => parseInt(h, 16))));
	const r = await fetch(url, { integrity });
	if (!r.ok) throw new Error(`Download failed (HTTP ${r.status}): ${url}`);
	return r;
}

/** Carregador padrão (navegador): cache HTTP para os binários e Cache Storage para os modelos. */
const webLoader: AssetLoader = {
	asset: async (name) => new Uint8Array(await (await download(assetUrl(name), ASSETS[name].sha256)).arrayBuffer()),
	async model(name) {
		const { url, sha256 } = MODELS[name];
		const cache = typeof caches === 'undefined' ? null : await caches.open('utilitybelt-models').catch(() => null);
		const hit = await cache?.match(url);
		const res = hit ?? (await download(url, sha256));
		if (!hit) await cache?.put(url, res.clone()).catch(() => {});
		return new Uint8Array(await res.arrayBuffer());
	}
};

let loader: AssetLoader = webLoader;
export function setAssetLoader(l: AssetLoader) {
	loader = l;
}

function memo<K, V>(load: (k: K) => Promise<V>) {
	const cache = new Map<K, Promise<V>>();
	return (k: K) => {
		let p = cache.get(k);
		if (!p) {
			p = load(k);
			cache.set(k, p);
			p.catch(() => cache.delete(k));
		}
		return p;
	};
}

export const loadAsset = memo((name: AssetName) => loader.asset(name));
export const loadModel = (name: ModelName) => loader.model(name);
export const loadWasm = memo(async (name: AssetName) => WebAssembly.compile((await loadAsset(name)) as BufferSource));

/** Os codecs WASM devolvem ImageData, que não existe fora do navegador. */
export function ensureImageData() {
	if (typeof ImageData !== 'undefined') return;
	class ImageDataShim {
		data: Uint8ClampedArray;
		width: number;
		height: number;
		colorSpace = 'srgb';
		constructor(a: Uint8ClampedArray | number, b: number, c?: number) {
			if (typeof a === 'number') {
				this.width = a;
				this.height = b;
				this.data = new Uint8ClampedArray(a * b * 4);
			} else {
				this.data = a;
				this.width = b;
				this.height = c ?? a.length / 4 / b;
			}
		}
	}
	(globalThis as { ImageData?: unknown }).ImageData = ImageDataShim;
}
