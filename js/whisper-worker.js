// Speech recognition with Whisper, inside the browser (nothing leaves your computer).
// The first time it downloads the model (~140 MB on a computer, ~40 MB on a phone) and keeps it.
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';

env.allowLocalModels = false;
let asr = null, loading = null;

let forceWasm = false;
async function load(model) {
  // compressed version (q8): ~77 MB with whisper-base, ~40 MB with whisper-tiny.
  // With a graphics card (WebGPU) the encoder runs faster; the decoder stays compressed.
  const gpu = !!(self.navigator && navigator.gpu && await navigator.gpu.requestAdapter().catch(() => null));
  const opts = gpu && !forceWasm
    ? { device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q8' } } // fp16 da basura en algunas tarjetas
    : { device: 'wasm', dtype: 'q8' };
  const files = {};
  asr = await pipeline('automatic-speech-recognition', model, {
    ...opts,
    progress_callback: p => {
      if (p.status === 'progress' && p.total) {
        files[p.file] = [p.loaded, p.total];
        const [l, t] = Object.values(files).reduce((a, [x, y]) => [a[0] + x, a[1] + y], [0, 0]);
        postMessage({ type: 'progress', pct: Math.round(100 * l / t), mb: Math.round(t / 1e6) });
      }
    },
  });
  // warm up (the first pass is slow)
  await asr(new Float32Array(16000), { language: 'spanish', task: 'transcribe' });
  postMessage({ type: 'ready', device: opts.device });
}

onmessage = async e => {
  const m = e.data;
  try {
    if (m.type === 'load') { forceWasm = !!m.wasm; loading = loading || load(m.model); await loading; }
    if (m.type === 'run') {
      await loading;
      const t0 = performance.now();
      // max. 24 word-pieces: with music Whisper sometimes keeps repeating and takes ages
      const out = await asr(m.audio, { language: m.language, task: 'transcribe', max_new_tokens: 24 });
      postMessage({ type: 'text', text: (out.text || '').trim(), ms: Math.round(performance.now() - t0), id: m.id });
    }
  } catch (err) {
    postMessage({ type: 'error', message: String(err?.message || err) });
  }
};
