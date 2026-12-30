"""Step 1: the voice. Turns raw sound into pitch and loudness, one value every 10 milliseconds.

Input is 16 kHz mono audio as numbers from -1 to 1. Checked against Praat in tests/praat_check.py.
"""
import math
from decimal import ROUND_HALF_UP, Decimal

import numpy as np

HOP = 0.01  # seconds between two measurements
NAN = float("nan")


def quantile(values, q):
    """The value below which a share q of the numbers lie. quantile(v, 0.5) is the middle one."""
    s = np.sort(np.asarray(values, dtype=float))
    if not len(s):
        return NAN
    i = (len(s) - 1) * q
    lo = int(i)
    return float(s[lo] + (s[min(lo + 1, len(s) - 1)] - s[lo]) * (i - lo))


def median(values):
    return quantile(values, 0.5)


def whole(x):
    """Round halves up, as people do. Python's own round() sends 2.5 to 2."""
    return math.floor(x + 0.5)


def show(x, digits=0):
    return str(Decimal(x).quantize(Decimal(1).scaleb(-digits), ROUND_HALF_UP))


def semitones(hz, base):
    """Distance from a base pitch the way ears hear it: 12 semitones is one octave."""
    return 12 * np.log2(np.asarray(hz, dtype=float) / base)


def halve(x):
    """16 kHz to 8 kHz with a short smoothing filter. Voice pitch sits far below 4 kHz, and this makes tracking 4x cheaper."""
    h = np.array([0.03, 0.12, 0.22, 0.26, 0.22, 0.12, 0.03])
    y = np.convolve(x, h)[3 : 3 + len(x)][::2] if len(x) else np.zeros(0)
    return y[: len(x) // 2].astype(np.float32)


def candidates(x, rate, floor, ceil, keep=5):
    """For each frame, the few pitches at which the sound best repeats itself. Column 0 always means 'no voice here'."""
    win, near, far = whole(rate * 0.03), rate // int(ceil) if ceil == int(ceil) else math.floor(rate / ceil), math.ceil(rate / floor)
    n = math.floor(len(x) / (rate * HOP))
    hz, score = np.zeros((n, keep + 1)), np.full((n, keep + 1), -np.inf)
    score[:, 0] = 0.45
    if not len(x):
        return hz, score
    x = x.astype(float)
    peak, size = np.abs(x).max(), win + far + 1
    start = np.floor((np.arange(n) + 0.5) * HOP * rate + 0.5).astype(int) - ((win + far) >> 1)
    ok = np.flatnonzero((start >= 0) & (start + size < len(x)))
    energy, lags = np.concatenate([[0], np.cumsum(x * x)]), np.arange(near - 1, far + 2)
    for part in np.array_split(ok, max(1, len(ok) // 2000)):
        a = start[part]
        seg = x[a[:, None] + np.arange(size)]
        loud = np.abs(seg[:, :win]).max(axis=1) > peak * 0.02
        part, a, seg = part[loud], a[loud], seg[loud]
        if not len(part):
            continue
        # How well does the frame match a copy of itself shifted by each lag? The FFT answers for all lags at once.
        same = np.fft.irfft(np.fft.rfft(seg, 512) * np.conj(np.fft.rfft(seg[:, :win], 512)), 512)[:, lags]
        e0 = energy[a + win] - energy[a]
        el = energy[a[:, None] + lags + win] - energy[a[:, None] + lags]
        r = (same / np.sqrt(e0[:, None] * el + 1e-9)).astype(np.float32).astype(float)
        l, m, h, lag = r[:, :-2], r[:, 1:-1], r[:, 2:], lags[1:-1]
        top = (m > 0.4) & (m >= l) & (m > h)
        bend = 2 * (l - 2 * m + h)
        shift = (l - h) / np.where(bend == 0, 1, bend)
        s = np.where(top, m - 0.02 * np.log2(lag * floor / rate), -np.inf)  # a small bonus for shorter lags stops octave errors
        best = np.argsort(-s, axis=1, kind="stable")[:, :keep]
        score[part, 1:] = np.take_along_axis(s, best, 1)
        hz[part, 1:] = np.where(np.isfinite(score[part, 1:]), rate / (lag[best] + np.take_along_axis(shift, best, 1)), 0)
    return hz, score


def track(x, rate, floor, ceil):
    """Choose one candidate per frame so that the whole path is strong and does not jump. This is the Viterbi algorithm."""
    hz, score = candidates(x, rate, floor, ceil)
    n = len(hz)
    if not n:
        return np.zeros(0, np.float32)
    on, log = hz > 0, np.log2(np.where(hz > 0, hz, 1))
    was, now = on[:-1, :, None], on[1:, None, :]
    cost = np.where(was & now, 0.35 * np.abs(log[:-1, :, None] - log[1:, None, :]), np.where(was | now, 0.14, 0))
    back, prev, cols = np.zeros((n, hz.shape[1]), int), score[0], np.arange(hz.shape[1])
    for f in range(1, n):
        m = prev[:, None] - cost[f - 1]
        b = back[f] = m.argmax(axis=0)
        prev = m[b, cols] + score[f]
    out, j = np.zeros(n, np.float32), int(prev.argmax())
    for f in range(n - 1, -1, -1):
        out[f] = hz[f, j]
        j = back[f, j]
    return out


def loudness(x):
    """Decibels per frame, from a soft-edged 32 ms window."""
    n, g = len(x) // 160, 0.5 + 0.5 * np.cos(np.pi * np.arange(-256, 256) / 256)
    out = np.zeros(n, np.float32)
    for a in range(0, n, 3000):
        b = min(n, a + 3000)
        lo, hi = a * 160 + 80 - 256, (b - 1) * 160 + 80 + 256
        part = np.pad(x[max(0, lo) : hi], (max(0, -lo), max(0, hi - len(x)))).astype(float) ** 2
        frames = np.lib.stride_tricks.sliding_window_view(part, 512)[::160]
        out[a:b] = 10 * np.log10(frames @ g / g.sum() + 1e-10) + 94
    return out


def prosody(x):
    """Pitch (0 where there is no voice), loudness and recording quality."""
    x, db = np.asarray(x, dtype=np.float32), loudness(np.asarray(x, dtype=np.float32))
    low = halve(x)
    # Two passes: a fixed range causes octave errors, so find this speaker's range first, then track inside it.
    f0 = track(low, 8000, 70, 500)
    v = f0[f0 > 0]
    if len(v) > 50:
        f0 = track(low, 8000, max(60, quantile(v, 0.25) * 0.7), min(600, quantile(v, 0.75) * 1.9))
    clip = float(np.mean(np.abs(x) > 0.985)) if len(x) else 0.0
    return {"f0": f0, "db": db, "quality": {"clip": clip, "snr": quantile(db, 0.8) - quantile(db, 0.05)}}


def chunks(db, longest=2800, shortest=1200):
    """Cut long audio at its quietest points, into parts the speech model can take."""
    n, c = len(db), np.concatenate([[0], np.cumsum(np.asarray(db, dtype=float))])
    i = np.arange(n)
    lo, hi = np.maximum(0, i - 12), np.minimum(n - 1, i + 12) + 1
    calm = (c[hi] - c[lo]) / (hi - lo)
    out, a = [], 0
    while n - a > longest:
        cut = a + shortest + int(np.argmin(calm[a + shortest : a + longest].astype(np.float32)))
        out.append([a * HOP, cut * HOP])
        a = cut
    return out + [[a * HOP, n * HOP]]


def outline(f0, db, n=26):
    """The whole voice before any word is known: one bar for each quarter second of speech."""
    voiced = np.sort(f0[f0 > 0])
    if not len(voiced):
        return []
    mid, top, bars = voiced[len(voiced) >> 1], np.sort(db)[int(len(db) * 0.9)], []
    for i in range(0, len(f0) - n + 1, n):
        v = f0[i : i + n]
        v = v[v > 0]
        if len(v) > n / 3:
            bars.append({"w": "", "s": i / 100, "e": (i + n) / 100, "st": float(semitones(v.mean(), mid)), "db": float(db[i : i + n].mean() - top + 4)})
    return bars
