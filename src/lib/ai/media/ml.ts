// IA local das ações: recorte de fundo (MODNet / RMBG) e seleção por pontos (SlimSAM), direto no ONNX Runtime (WASM).
// O editor na tela usa transformers.js num worker com WebGPU; aqui a mesma rede roda sem DOM, também no Node.
import { resizeAlpha } from '../../image/ml.ts';
import { loadAsset, loadModel, type ModelName } from '../assets.ts';
import { flatten, resize, type Rgba } from './image.ts';

type Ort = typeof import('onnxruntime-web/wasm');
type Session = import('onnxruntime-web/wasm').InferenceSession;
type Tensor = import('onnxruntime-web/wasm').Tensor;

let ort: Promise<Ort> | null = null;
function runtime() {
	return (ort ??= (async () => {
		const m = await import('onnxruntime-web/wasm');
		m.env.logLevel = 'error';
		m.env.wasm.numThreads = 1;
		m.env.wasm.wasmBinary = (await loadAsset('onnx.wasm')).slice().buffer as ArrayBuffer;
		return m;
	})().catch((e) => {
		ort = null;
		throw e;
	}));
}

const sessions = new Map<ModelName, Promise<Session>>();
function session(name: ModelName) {
	let s = sessions.get(name);
	if (!s) {
		s = Promise.all([runtime(), loadModel(name)]).then(([o, bytes]) => o.InferenceSession.create(bytes, { executionProviders: ['wasm'] }));
		sessions.set(name, s);
		s.catch(() => sessions.delete(name));
	}
	return s;
}

/** RGBA → tensor NCHW normalizado; `pad`: lado do quadrado (sobra em zero). */
function planar(img: Rgba, mean: number[], std: number[], W = img.width, H = img.height) {
	const out = new Float32Array(3 * W * H);
	for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) for (let c = 0; c < 3; c++) {
		out[c * W * H + y * W + x] = (img.data[(y * img.width + x) * 4 + c] / 255 - mean[c]) / std[c];
	}
	return out;
}

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

/** Alfa (0..255, no tamanho da imagem) do sujeito principal. */
export async function matte(img: Rgba, model: 'modnet' | 'rmbg'): Promise<Uint8ClampedArray> {
	const [o, s] = [await runtime(), await session(model)];
	const rgb = flatten(img, '#ffffff');
	let w = 1024, h = 1024;
	if (model === 'modnet') {
		// Lado menor em 512, múltiplos de 32 (o que a rede aceita).
		const k = 512 / Math.min(img.width, img.height);
		const fit = (v: number) => Math.min(2048, Math.max(32, Math.round((v * k) / 32) * 32));
		w = fit(img.width);
		h = fit(img.height);
	}
	const half = [0.5, 0.5, 0.5];
	const input = new o.Tensor('float32', planar(resize(rgb, w, h), half, model === 'modnet' ? half : [1, 1, 1]), [1, 3, h, w]);
	const t = (await s.run({ [s.inputNames[0]]: input }))[s.outputNames[0]];
	const d = t.data as Float32Array, [mh, mw] = t.dims.slice(-2);
	let min = Infinity, max = -Infinity;
	for (const v of d) {
		if (v < min) min = v;
		if (v > max) max = v;
	}
	const logits = min < -1e-5 || max > 1 + 1e-5;
	const range = model === 'rmbg' && !logits && max > min ? max - min : 0;
	const alpha = new Uint8ClampedArray(mw * mh);
	for (let i = 0; i < alpha.length; i++) alpha[i] = 255 * (logits ? sigmoid(d[i]) : range ? (d[i] - min) / range : d[i]);
	return resizeAlpha(alpha, mw, mh, img.width, img.height);
}

export type SamPoint = { x: number; y: number; label: 0 | 1 };

/** Alfa do objeto indicado pelos pontos (label 1 = dentro, 0 = fora), em pixels da imagem. */
export async function segment(img: Rgba, points: SamPoint[]): Promise<{ alpha: Uint8ClampedArray; score: number }> {
	const o = await runtime();
	const [enc, dec] = [await session('sam-encoder'), await session('sam-decoder')];
	const SIDE = 1024, k = SIDE / Math.max(img.width, img.height);
	const w = Math.round(img.width * k), h = Math.round(img.height * k);
	const small = resize(flatten(img, '#ffffff'), w, h);
	const pixels = new o.Tensor('float32', planar(small, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225], SIDE, SIDE), [1, 3, SIDE, SIDE]);
	const emb = await enc.run({ [enc.inputNames[0]]: pixels });
	const feeds: Record<string, Tensor> = {
		input_points: new o.Tensor('float32', Float32Array.from(points.flatMap((p) => [(p.x * w) / img.width, (p.y * h) / img.height])), [1, 1, points.length, 2]),
		input_labels: new o.Tensor('int64', BigInt64Array.from(points.map((p) => BigInt(p.label))), [1, 1, points.length])
	};
	for (const n of enc.outputNames) feeds[n] = emb[n];
	const out = await dec.run(feeds);
	const scores = out.iou_scores.data as Float32Array;
	const best = scores.indexOf(Math.max(...scores));
	const masks = out.pred_masks, [mh, mw] = masks.dims.slice(-2), at = best * mw * mh;
	// A máscara cobre o quadrado de 1024 com sobra: só vale a parte com imagem.
	const cw = Math.max(1, Math.round((w * mw) / SIDE)), ch = Math.max(1, Math.round((h * mh) / SIDE));
	const alpha = new Uint8ClampedArray(cw * ch);
	for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) alpha[y * cw + x] = 255 * sigmoid((masks.data as Float32Array)[at + y * mw + x]);
	const soft = resizeAlpha(alpha, cw, ch, img.width, img.height);
	// Interpolar 256 px deixa a borda larga demais: aperta a transição em volta de 50%.
	for (let i = 0; i < soft.length; i++) soft[i] = 255 * Math.min(1, Math.max(0, (soft[i] / 255 - 0.35) / 0.3));
	return { alpha: soft, score: scores[best] };
}
