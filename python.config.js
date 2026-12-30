// Ships Python with the site: the Pyodide runtime, NumPy, and a sample report made at build time by the same Python files.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { loadPyodide, version } from 'pyodide';

const NUMPY = { name: 'numpy-2.6.0-cp314-cp314-pyemscripten_2026_0_wasm32.whl', path: '03/bb/0b255999cbec85fd50dbfcbc231f2a4c2ad074e5684621e172ecb3740c42', sha256: '25d2d483a1f15de63ea4a840f2ba0995bcf6e752a51394d67d3460632022a7fc' };
const root = import.meta.dirname, runtime = dirname(createRequire(import.meta.url).resolve('pyodide/package.json')), cache = join(root, 'node_modules/.cache/python');
const CORE = ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'], TYPES = { mjs: 'text/javascript', wasm: 'application/wasm', json: 'application/json' };
export const home = `/py/${version}/`;

async function numpy() {
  const file = join(cache, NUMPY.name), good = (b) => createHash('sha256').update(b).digest('hex') === NUMPY.sha256;
  const old = await readFile(file).catch(() => null); if (old && good(old)) return file;
  const r = await fetch(`https://files.pythonhosted.org/packages/${NUMPY.path}/${NUMPY.name}`); if (!r.ok) throw new Error(`NumPy download failed: ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer()); if (!good(b)) throw new Error('The NumPy download does not match its checksum.');
  await mkdir(cache, { recursive: true }); await writeFile(file, b); return file;
}
async function sample() {
  const py = await loadPyodide(), dir = join(root, 'py/pitch'); await py.loadPackage(await numpy(), { messageCallback() {} }); py.FS.mkdirTree('/home/pyodide/pitch');
  for (const f of await readdir(dir)) if (f.endsWith('.py')) py.FS.writeFile(`/home/pyodide/pitch/${f}`, await readFile(join(dir, f), 'utf8'));
  return py.pyimport('pitch.api').page();
}
const read = async (f) => readFile(f === NUMPY.name ? await numpy() : join(runtime, f));
export const python = () => ({
  name: 'python',
  config: () => ({ define: { __PYTHON__: JSON.stringify({ home, numpy: NUMPY.name }) } }),
  resolveId: (id) => (id === 'virtual:page' ? '\0page' : null),
  async load(id) { if (id === '\0page') return `export default JSON.parse(${JSON.stringify(await sample())})`; },
  configureServer(s) { s.middlewares.use(async (q, r, next) => { const f = q.url.startsWith(home) && q.url.slice(home.length).split('?')[0]; if (!f || ![...CORE, NUMPY.name].includes(f)) return next(); r.setHeader('content-type', TYPES[f.split('.').pop()] || 'application/octet-stream'); r.end(await read(f)); }); },
  async generateBundle() { for (const f of [...CORE, NUMPY.name]) this.emitFile({ type: 'asset', fileName: home.slice(1) + f, source: await read(f) }); },
});
