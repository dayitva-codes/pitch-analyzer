// The speech engine: Whisper in ONNX Runtime, compiled C++ in the browser. Python calls it for one stretch of sound at a time.
import { env, pipeline } from '@huggingface/transformers';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import mjs from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';

env.allowLocalModels = false;
// Self-hosted CPU engine: half the size of the library's default, and no third-party CDN.
env.backends.onnx.wasm.wasmPaths = { wasm: new URL(wasm, location.origin).href, mjs: new URL(mjs, location.origin).href };
let asr, loaded;
export async function load(id, progress) {
  if (loaded === id) return;
  await asr?.dispose?.(); const files = {};
  asr = await pipeline('automatic-speech-recognition', id, {
    device: 'wasm', dtype: 'q8',
    progress_callback: (p) => {
      if (p.status !== 'progress' || !/onnx/.test(p.file)) return;
      files[p.file] = [p.loaded, p.total]; const v = Object.values(files), mb = (k) => v.reduce((s, x) => s + (x[k] || 0), 0) / 1e6; progress({ done: mb(0), total: mb(1) });
    },
  });
  loaded = id;
}
export const hear = async (sound, how, language) => JSON.stringify((await asr(sound, { language, task: 'transcribe', return_timestamps: how === 'word' ? 'word' : true })).chunks);
