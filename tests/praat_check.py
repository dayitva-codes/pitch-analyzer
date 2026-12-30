"""Compare the JS pitch tracker with real Praat. Usage: python praat_check.py file16k.wav (pip install praat-parselmouth numpy)"""
import json, subprocess, sys, pathlib, numpy as np, parselmouth
js = """import{readFileSync as r}from'fs';import{prosody}from'%s';const b=r(process.argv[1]).subarray(44);
const x=Float32Array.from(new Int16Array(b.buffer.slice(b.byteOffset,b.byteOffset+(b.length&~1))),v=>v/32768);
const t=performance.now(),p=prosody(x);console.log(JSON.stringify({ms:performance.now()-t,f0:[...p.f0],db:[...p.db]}))""" % (pathlib.Path(__file__).parent.parent / "src/prosody.js").as_uri()
o = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", js, sys.argv[1]]))
s = parselmouth.Sound(sys.argv[1]); p = s.to_pitch(time_step=0.01, pitch_floor=75, pitch_ceiling=500); i = s.to_intensity(time_step=0.01)
f = np.array(o["f0"]); t = (np.arange(len(f)) + .5) * .01
g = np.nan_to_num(np.array([p.get_value_at_time(x) for x in t])); d = np.array([i.get_value(x) if i.xmin < x < i.xmax else np.nan for x in t])
b = (f > 0) & (g > 0); st = 12 * np.log2(f[b] / g[b]); rg = lambda v: np.ptp(np.percentile(12 * np.log2(v[v > 0]), [10, 90]))
k = b & ~np.isnan(d)
print(f"{len(f)/100:.0f}s audio in {o['ms']:.0f} ms | voicing agrees {np.mean((f>0)==(g>0)):.1%} | median error {np.median(abs(st)):.2f} st | off by >1 st {np.mean(abs(st)>1):.1%}")
print(f"median F0 {np.median(f[f>0]):.1f} vs Praat {np.median(g[g>0]):.1f} Hz | range {rg(f):.2f} vs {rg(g):.2f} st | loudness r = {np.corrcoef(np.array(o['db'])[k], d[k])[0,1]:.3f}")
