// The page's side of the Python analysis. brain('report', { rec }) returns a promise for the answer.
let worker, last = 0; const jobs = new Map();
function start() {
  worker = new Worker(new URL('./brain.worker.js', import.meta.url), { type: 'module' });
  worker.onerror = () => stop('The analyser could not start in this browser. Update it and try again.');
  worker.onmessage = ({ data: { id, step, text, arrays, error } }) => {
    const job = jobs.get(id), read = () => JSON.parse(text, (_, v) => (v && v.$ !== undefined ? arrays[v.$] : v)); if (!job) return;
    if (step) return job.tell?.(step, read());
    jobs.delete(id); error ? job.no(new Error(error)) : job.ok(read());
  };
}
// Long number lists travel beside the JSON as arrays. extra goes to the worker only: the speech model's name, or an API key.
export function brain(name, args = {}, { tell, ...extra } = {}) {
  if (!worker) start();
  const id = ++last, arrays = [], text = JSON.stringify(args, (_, v) => (ArrayBuffer.isView(v) ? { $: arrays.push(v) - 1 } : v));
  return new Promise((ok, no) => { jobs.set(id, { ok, no, tell }); worker.postMessage({ id, name, text, arrays, extra }, args.pcm ? [args.pcm.buffer] : []); });
}
export function stop(why = 'Cancelled.') { worker?.terminate(); worker = null; for (const j of jobs.values()) j.no(new Error(why)); jobs.clear(); }
