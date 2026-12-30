// Runs the Python in py/pitch inside the browser, off the page's own thread. Python decides; JavaScript only lends it the
// speech engine and the network.
const code = import.meta.glob('../py/pitch/*.py', { query: '?raw', import: 'default', eager: true });
const home = new URL(__PYTHON__.home, location.origin).href;
let ready;
async function boot() {
  const { loadPyodide } = await import(/* @vite-ignore */ `${home}pyodide.mjs`), py = await loadPyodide({ indexURL: home });
  await py.loadPackage(home + __PYTHON__.numpy, { messageCallback() {} });
  py.FS.mkdirTree('/home/pyodide/pitch');
  for (const [path, text] of Object.entries(code)) py.FS.writeFile(`/home/pyodide/pitch/${path.split('/').pop()}`, text);
  return py.pyimport('pitch.api').call;
}
onmessage = async ({ data: { id, name, text, arrays, extra } }) => {
  const say = (m) => postMessage({ id, ...m });
  try {
    ready ??= boot().catch((e) => { ready = null; console.error(e); throw new Error('The analyser could not be downloaded. Check your connection and try again.'); });
    if (name === 'listen') say({ step: 'python', text: '{}' });
    const call = await ready, pcm = arrays[0], tell = (step, t) => say({ step, text: t });
    const [out, ...more] = await call(name, text, arrays, {
      tell,
      hear: async (first, end, how) => { const ears = await import('./ears.js'); return how === 'load' ? ears.load(extra.model, (d) => tell('model', JSON.stringify(d))) : ears.hear(pcm.subarray(first, end), how, extra.language); },
      send: async (request) => (await import('./claude.js')).send(request, extra.key),
    });
    const fail = out.startsWith('{"error"') && JSON.parse(out).error;
    if (fail) say({ error: /fetch|network/i.test(fail) ? 'The speech model could not be downloaded. Check your connection and try again.' : fail }); else say({ text: out, arrays: more });
  } catch (e) { say({ error: e.message }); }
};
