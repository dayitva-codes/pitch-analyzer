"""An invented sample pitch with generated voice data, so the app opens with something to look at.
It goes through the same analysis as real sound."""
import math
import re

import numpy as np

# Each line: text, pitch shift in semitones, loudness shift in dB, speed
LINES = [
    ("Last Diwali, my uncle turned away forty customers in one evening.", 2.5, 2, 0.9),
    ("His shelves were full, but not with what people wanted.", 0.5, 0, 0.95),
    ("Small shop owners have this problem every day.", 1, 1.5, 1),
    ("They order stock by memory, and they lose about eight percent of sales because of it.", 0, 0, 1.1),
    ("We interviewed sixty shopkeepers in Indore, and forty four said the same thing.", 1.5, 2, 1),
    ("So we built an app that reads the bill book.", 2, 2.5, 0.9),
    ("The owner takes one photo, and it tells him what to reorder tomorrow.", 0.5, 0.5, 1),
    ("Unlike billing software, it works without a computer or barcode scanner.", 1, 1, 1.05),
    ("There are twelve million shops like this across India.", 0, -0.5, 1.1),
    ("We started in two streets.", -0.5, -1, 1),
    ("Today thirty eight shops are paying customers, up from nine in three months.", -2, -3, 1.3),
    ("We charge two hundred rupees per month, and it costs us thirty to serve a shop.", -1, -1.5, 1.2),
    ("I worked in retail supply for six years, and my co-founder is an engineer who built payment systems.", -0.5, -1, 1.15),
    ("We are raising fifty lakh rupees.", 1, 1, 0.9),
    ("We will use it to hire two engineers and a field sales team.", 0, 0, 1),
    ("Shopkeepers know their customers, and we want to help them serve every one.", 1.5, 1, 0.9),
]


def sample():
    state, t, words, points = 42, 0.4, [], []

    def rnd():  # a fixed list of "random" numbers, so the sample is the same every time
        nonlocal state
        state = state * 16807 % 2147483647
        return state / 2147483647

    for text, up, loud, speed in LINES:
        ws = text.split(" ")
        for i, w in enumerate(ws):
            syl = max(1, len(re.findall("[aeiouy]+", re.sub(r"e\b", "", w.lower(), count=1))))
            big = 1 if len(w) > 5 else 0
            d = (0.08 + 0.15 * syl + 0.05 * big) / speed
            st = up + 2.4 * big * min(1.4, 0.6 + rnd()) - 3.4 * i / len(ws) + (rnd() - 0.5) * 2.4
            words.append({"w": w, "s": t, "e": t + d})
            points.append((t, t + d, st, loud + 2 * big + (rnd() - 0.5) * 3))
            t += d + (0.34 + rnd() * 0.15 if w.endswith(",") else 0.03)
        t += 0.45 + rnd() * 0.5
    n = math.ceil((t + 0.3) * 100)
    f0, db = np.zeros(n, np.float32), np.full(n, 38, np.float32)
    for a, b, st, loud in points:
        i = math.floor(a * 100 + 0.5)
        while i < b * 100:
            x = (i / 100 - a) / (b - a)
            db[i] = 64 + loud - 9 * (2 * x - 1) ** 4
            if 0.12 < x < 0.9:
                f0[i] = 128 * 2 ** ((st + 1.6 * math.sin(math.pi * x) - 0.8) / 12)
            i += 1
    return {"id": "demo", "name": "Sample pitch", "words": words, "f0": f0, "db": db, "quality": {"clip": 0, "snr": 30}, "ratings": [], "lang": "en"}
