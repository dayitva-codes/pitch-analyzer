"""Compare our pitch tracker with Praat, the program speech researchers use.

pip install praat-parselmouth numpy
python tests/praat_check.py file16k.wav      a 16 kHz, mono, 16-bit WAV file
"""
import pathlib
import sys
import time

import numpy as np
import parselmouth

sys.path.insert(0, str(pathlib.Path(__file__).parent.parent / "py"))
from pitch.__main__ import read
from pitch.voice import prosody

x, start = read(sys.argv[1]), time.perf_counter()
ours = prosody(x)
ms = (time.perf_counter() - start) * 1000
s = parselmouth.Sound(sys.argv[1])
pitch, intensity = s.to_pitch(time_step=0.01, pitch_floor=75, pitch_ceiling=500), s.to_intensity(time_step=0.01)
f = ours["f0"].astype(float)
t = (np.arange(len(f)) + 0.5) * 0.01
g = np.nan_to_num(np.array([pitch.get_value_at_time(v) for v in t]))
d = np.array([intensity.get_value(v) if intensity.xmin < v < intensity.xmax else np.nan for v in t])
both = (f > 0) & (g > 0)
off = np.abs(12 * np.log2(f[both] / g[both]))
known = both & ~np.isnan(d)


def spread(v):
    return np.ptp(np.percentile(12 * np.log2(v[v > 0]), [10, 90]))


print(f"{len(f) / 100:.0f}s audio in {ms:.0f} ms | voicing agrees {np.mean((f > 0) == (g > 0)):.1%} | median error {np.median(off):.2f} st | off by >1 st {np.mean(off > 1):.1%}")
print(f"median F0 {np.median(f[f > 0]):.1f} vs Praat {np.median(g[g > 0]):.1f} Hz | range {spread(f):.2f} vs {spread(g):.2f} st | loudness r = {np.corrcoef(ours['db'][known], d[known])[0, 1]:.3f}")
