"""Step 2: the words. Cleans the times the speech model gives, then groups words into sentences."""
import math
import re

from .voice import HOP, quantile

DEVANAGARI = re.compile("[\u0900-\u097F]")
ENDS = re.compile("[.?!\u0964]$")
INF = float("inf")


def syllables(w):
    if DEVANAGARI.search(w):
        full = len(re.findall("[\u0904-\u0939\u0958-\u0961]", w)) - w.count("\u094D")
        return max(1, full - (1 if len(w) > 2 and re.search("[\u0915-\u0939]$", w) else 0))
    if re.search("[0-9]", w):
        return max(1, len(re.sub("[^0-9]", "", w)) * 1.6)
    return max(1, len(re.findall("[aeiouy]+", re.sub(r"e\b", "", w.lower(), count=1, flags=re.A))))


def clean(words):
    """Repair overlaps, and mark odd word times so the pace figures skip them."""
    words, out = [w for w in words if w["w"].strip()], []
    for i, w in enumerate(words):
        s = max(w["s"], words[i - 1]["s"] if i else 0)
        after = words[i + 1]["s"] if i + 1 < len(words) else INF
        limit = after if after > s else INF
        e = min(w["e"] if w.get("e") is not None else s + 0.3, limit)
        odd = not e > s + 0.02 or e - s > 1.6
        if odd:
            e = min(s + 0.09 + 0.14 * syllables(w["w"]), limit)
        out.append({"w": w["w"].strip(), "s": s, "e": e, **({"odd": True} if odd else {})})
    return out


def sentences(words):
    """A unit ends at a full stop, at a clear pause, or after 30 words."""
    units, cur = [], []
    for i, w in enumerate(words):
        cur.append(w)
        gap = (words[i + 1]["s"] if i + 1 < len(words) else INF) - w["e"]
        if ENDS.search(w["w"]) or (gap > 0.6 and len(cur) > 4) or len(cur) >= 30:
            units.append(cur)
            cur = []
    if cur:
        units.append(cur)
    return [{"words": u, "text": " ".join(w["w"] for w in u)} for u in units]


def tidy(words, db, out=None):
    """Whisper stretches words over the silence next to them, which hides pauses. Pull the edges back to where the voice is."""
    out = [] if out is None else out
    cut, n, first = max(quantile(db, 0.95) - 25, quantile(db, 0.05) + 6), len(db), len(out)

    def loud(t):
        i = math.floor(t / HOP)
        return 0 <= i < n and db[i] >= cut

    for w in words:
        if not any(c.isalnum() for c in w["w"]):  # a stray symbol belongs to the word before it
            if out:
                out[-1]["w"] += w["w"].strip()
                out[-1]["e"] = w["e"]
            continue
        out.append(dict(w))
    for w in out[max(0, first - 1) :]:
        s, e = w["s"], w["e"]
        while s < e and not loud(s):
            s += HOP
        while e > s and not loud(e - HOP):
            e -= HOP
        if e - s > 0.05:
            w["s"], w["e"] = s, e
    return out


def spread(text, a, b, db):
    """When only a sentence's start and end are known, share its time between the words by syllables, over the loud frames."""
    ws, cut = text.split(), quantile(db[max(0, math.floor(a / HOP)) : max(0, math.ceil(b / HOP))], 0.3)
    fr = [t * HOP for t in range(math.floor(a / HOP), min(len(db), math.ceil(b / HOP))) if db[t] >= cut]
    if not ws or not fr:
        return []
    total, c, out = sum(syllables(w) for w in ws), 0, []
    for w in ws:
        s = fr[math.floor(c / total * (len(fr) - 1))]
        c += syllables(w)
        out.append({"w": w, "s": s, "e": max(s + 0.05, fr[math.floor(c / total * (len(fr) - 1))])})
    return out
