// Worker: voice features first (under a second), then speech-to-text chunk by chunk.
import { env, pipeline } from '@huggingface/transformers';
import { chunks, prosody, quantile } from './prosody.js';
import { spread, tidy } from './analyze.js';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import mjs from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';

env.allowLocalModels = false;
// Self-hosted CPU engine: half the size of the library's default, and no third-party CDN.
env.backends.onnx.wasm.wasmPaths = { wasm: new URL(wasm, location.origin).href, mjs: new URL(mjs, location.origin).href };
let asr, loaded;

async function load(id) {
  if (loaded === id) return;
  await asr?.dispose?.();
  const files = {};
  asr = await pipeline('automatic-speech-recognition', id, {
    device: 'wasm', dtype: 'q8',
    progress_callback: (p) => {
      if (p.status !== 'progress' || !/onnx/.test(p.file)) return;
      files[p.file] = [p.loaded, p.total];
      const v = Object.values(files), mb = (k) => v.reduce((s, x) => s + (x[k] || 0), 0) / 1e6;
      postMessage({ step: 'model', done: mb(0), total: mb(1) });
    },
  });
  loaded = id;
}

onmessage = async ({ data: { pcm, model, language } }) => {
  try {
    const p = prosody(pcm);
    postMessage({ step: 'voice', ...p });
    if (p.quality.snr < 6) throw new Error('No clear speech was found. Check the recording and try again.');
    await load(model);
    const parts = chunks(p.db), words = [], floor = quantile(p.db, 0.05) + 5;
    for (const [i, [a, b]] of parts.entries()) {
      postMessage({ step: 'words', done: i, total: parts.length, text: words.slice(-14).map((w) => w.w).join(' ') });
      // Whisper invents text on silence, so skip chunks with no speech in them.
      if (!p.db.subarray(a * 100, b * 100).some((d) => d > floor + 4)) continue;
      const audio = pcm.subarray(Math.round(a * 16000), Math.round(b * 16000)), opt = { language, task: 'transcribe' };
      let got = [];
      try {
        const r = await asr(audio, { ...opt, return_timestamps: 'word' });
        got = r.chunks.map((c) => ({ w: c.text, s: a + c.timestamp[0], e: a + (c.timestamp[1] ?? c.timestamp[0] + 0.3) }));
      } catch (e) {
        if (!/alignment|cross.attention|token.level/i.test(e.message)) throw e;
        const r = await asr(audio, { ...opt, return_timestamps: true });
        got = r.chunks.flatMap((c) => spread(c.text, a + c.timestamp[0], Math.min(b, a + (c.timestamp[1] ?? b - a)), p.db));
      }
      words.push(...got.filter((w) => w.w.trim()));
    }
    if (words.length < 3) throw new Error('Too few words were recognised. Try the other language option or a clearer recording.');
    postMessage({ step: 'done', words: tidy(words, p.db) });
  } catch (e) {
    postMessage({ step: 'error', message: /fetch|network/i.test(e.message) ? 'The speech model could not be downloaded. Check your connection and try again.' : e.message });
  }
};
