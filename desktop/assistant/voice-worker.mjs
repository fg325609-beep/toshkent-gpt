// ============================================================
// ICHKI OVOZ (v1.5.0): o'zbekcha matnni SHU KOMPYUTERDA ovozga aylantiradi — internetsiz va limitsiz.
// Model: Ovoz TTS v1 (Apache 2.0, ovoz/NOTICE.txt), dvigatel: ONNX Runtime Web (WASM, bitta oqim).
// Sharcha sahifasi so'raydi: { id, text, male } → { id, pcm: Float32Array, rate } | { id, error }
// ============================================================
import * as ort from './ort.mjs';
import { phonemize, MAX_TOKENS } from './ovoz/uz-frontend.mjs';

const RATE = 24000;
// Modelda bitta (ayol) ovoz bor; erkakniki — o'sha ovozning balandligini pasaytirib olinadi.
const MALE = { pitch: -0.46, range: 0.92 };
const cache = new Map(); // oxirgi gaplar: "Labbay, eshitaman" kabilar darhol chiqsin
let session = null;

const load = (async () => {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { wasm: new URL('./ort.wasm', import.meta.url).href };
  const r = await fetch('./ovoz.onnx');
  if (!r.ok) throw new Error(`model ${r.status}`);
  session = await ort.InferenceSession.create(await r.arrayBuffer(), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
})();
load.then(
  () => postMessage({ ready: true }),
  (err) => postMessage({ failed: String(err?.message || err).slice(0, 300) })
);

const ints = (v) => new ort.Tensor('int64', BigInt64Array.from(v, BigInt), [1, v.length]);
const num = (v) => new ort.Tensor('float32', Float32Array.of(v), [1]);

async function make(text, male) {
  const key = `${male ? 1 : 0}|${text}`;
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const { ids, stress } = phonemize(text);
  if (ids.length > MAX_TOKENS) throw new Error('uzun');
  const out = await session.run({
    tokens: ints(ids),
    stress: ints(stress),
    voice: new ort.Tensor('int64', BigInt64Array.of(0n), [1]),
    speed: num(1),
    pitch_shift: num(male ? MALE.pitch : 0),
    pitch_range: num(male ? MALE.range : 1),
  });
  const pcm = Float32Array.from(out.audio.data);
  for (const t of Object.values(out)) t.dispose?.();
  cache.set(key, pcm);
  if (cache.size > 60) cache.delete(cache.keys().next().value);
  return pcm;
}

// Navbat: bir vaqtda bitta gap (WASM bitta oqimda ishlaydi).
let tail = load.catch(() => {});
onmessage = ({ data }) => {
  tail = tail.then(async () => {
    try {
      if (!session) throw new Error('model yuklanmagan');
      const pcm = await make(String(data.text), Boolean(data.male));
      if (data.id) postMessage({ id: data.id, pcm, rate: RATE });
    } catch (err) {
      if (data.id) postMessage({ id: data.id, error: String(err?.message || err).slice(0, 200) });
    }
  });
};
