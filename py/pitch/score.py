"""Step 3: the scores. Labels each sentence with a section, measures how it was said, then runs the checklist."""
import math

from .modes import MODES, NUM, has
from .voice import HOP, median, quantile, semitones, show, whole
from .words import clean, sentences, syllables

SECTIONS = ["hook", "problem", "solution", "market", "traction", "model", "team", "ask", "other"]

# Starting guide only: sensible defaults, not research findings. Replaced by your own top quarter once 8 talks are rated.
GUIDE = {"source": "default", "share": MODES["pitch"]["share"], "wpm": [120, 170], "range": [5, 14], "pauses": [6, 20]}


def pct(v):
    return f"{whole(v * 100)}%"


def tag(units, mode="pitch"):
    """Give every sentence a section. Each word list votes, and moving between sections has a price, so labels do not flicker."""
    lex, labels = MODES[mode]["lex"], MODES[mode]["labels"]
    n, prev, back = len(SECTIONS), None, []
    for i, u in enumerate(units):
        votes = []
        for s in SECTIONS:
            if s == "other":
                votes.append(0.25)
            elif s == "hook":
                votes.append(1.6 if i == 0 else 0.5 if i == 1 else 0)
            elif s not in lex or s not in labels:
                votes.append(-9)
            else:
                votes.append(min(4, sum(points for words, points in lex[s] if has(u, words))))
        if prev is None:
            prev = votes
            back.append(None)
            continue
        came, best = [], []
        for j in range(n):
            # Staying is free, moving on costs 0.9, going back costs 1.5, and returning to the opening costs 3.
            v = [prev[k] - (0 if k == j else 3 if j == 0 else 0.9 if j > k else 1.5) for k in range(n)]
            k = v.index(max(v))
            came.append(k)
            best.append(v[k] + votes[j])
        prev = best
        back.append(came)
    j = prev.index(max(prev)) if prev else 0
    for i in range(len(units) - 1, -1, -1):
        if not units[i].get("section"):
            units[i]["section"] = SECTIONS[j]
        if i:
            j = back[i][j]
    return units


def cut(a, s, e):
    return a[max(0, math.floor(s / HOP)) : max(0, math.ceil(e / HOP))]


def measure(ws, f0, db, base):
    """How one sentence was said, compared with this speaker's own usual voice."""
    hz = [h for w in ws for h in cut(f0, w["s"], w["e"]).tolist() if h > 0]
    loud = [d for w in ws for d in cut(db, w["s"], w["e"]).tolist()]
    st = semitones(hz, base["f0"]) if len(hz) > 9 else None
    gaps, ok = [b["s"] - a["e"] for a, b in zip(ws, ws[1:])], [w for w in ws if not w.get("odd")]
    talk = sum(w["e"] - w["s"] for w in ok) or 1
    return {
        "level": median(st) if st is not None else 0,
        "range": quantile(st, 0.9) - quantile(st, 0.1) if st is not None else None,
        "loud": median(loud) - base["db"] if loud else 0,
        "wps": len(ws) / max(0.3, ws[-1]["e"] - ws[0]["s"]),
        "syl": sum(syllables(w["w"]) for w in ok) / talk,
        "pauses": sum(g > 0.3 for g in gaps),
        "long": sum(g > 1 for g in gaps),
    }


class Finder:
    """What the checks may ask: is there a line in this section that matches these words? The answer is the line, as proof."""

    def __init__(self, live):
        self.live = live

    def find(self, section, words=None):
        return next((u for u in self.live if u["section"] == section and (not words or has(u, words))), None)

    def any(self, words):
        return next((u for u in self.live if has(u, words)), None)

    def early(self, section, seconds):
        t0 = self.live[0]["words"][0]["s"]
        return next((u for u in self.live if u["section"] == section and u["words"][0]["s"] - t0 <= seconds), None)

    def twice(self, section):
        got = [u for u in self.live if u["section"] == section]
        return got[-1] if len(got) > 1 and got[-1]["words"][0]["s"] - got[0]["words"][0]["s"] > 15 else None


def scores(r):
    """Five criteria. Each starts at 1 and earns a point for every check that passes, up to 5."""
    m, voice, guide = MODES[r["mode"]], r["voice"], r["guide"]
    live = [u for u in r["units"] if u["section"] != "skip"]
    find, out = Finder(live), []
    for name, rows in m["checks"].items():
        checks = []
        for label, test, *tip in rows:
            u = test(find)
            checks.append({"label": label, "ok": bool(u), "tip": tip[0] if tip else None, "quote": u and u["text"], "t": u and u["words"][0]["s"]})
        out.append({"name": name, "score": 1 + sum(k["ok"] for k in checks), "checks": checks})

    keyed = [u for u in live if has(u, NUM) or u["section"] == "ask"]
    strong = [u for u in keyed if u["f"]["loud"] > 0.3 or u["f"]["level"] > 0.3]
    full = [u for u in live if len(u["words"]) > 5]
    flat = min((u for u in full if u["f"]["range"] is not None), key=lambda u: u["f"]["range"], default=None)
    fast = max(full, key=lambda u: u["f"]["syl"], default=None)
    dull = min((u for u in keyed if not any(u is s for s in strong)), key=lambda u: u["f"]["loud"] + u["f"]["level"], default=None)
    wpm, span, rests = voice["wpm"], voice["range"], voice["pausesPerMin"]
    rush, first = wpm > guide["wpm"][1], live[0] if live else None

    def check(label, ok, tip, u):
        return {"label": label, "ok": bool(ok), "tip": tip, "t": u and u["words"][0]["s"], "quote": u and u["text"]}

    checks = [
        check(f"Speaks at a followable pace ({whole(wpm)} words a minute)", guide["wpm"][0] <= wpm <= guide["wpm"][1],
              "You are rushing. Cut words rather than speeding up, starting with your fastest line." if rush else "You are dragging. Shorten the gaps between sentences or tighten the script.", fast if rush else first),
        check(f"Voice moves up and down ({show(span, 1)} semitones)", span >= guide["range"][0], "Your voice stays flat. Say this line again and lift the one word that matters most.", flat),
        check(f"Pauses between ideas ({show(rests)} a minute)", guide["pauses"][0] <= rests <= guide["pauses"][1],
              "Stop for a full second after your biggest claim so it lands." if rests < guide["pauses"][0] else "Frequent gaps sound like hesitation. Rehearse until sentences run through.", first),
        check(f"Stresses key points ({len(strong)} of {len(keyed)} lines with numbers or the ask)", keyed and len(strong) / len(keyed) >= 0.5,
              "This line holds a key fact but you say it quieter or lower than the rest. Slow down and lift it.", dull),
    ]
    out.append({"name": "Delivery", "score": 1 + sum(k["ok"] for k in checks), "checks": checks})
    return out


def gaps(r):
    """The three biggest differences between this talk and the guide."""
    g, labels, out = r["guide"], MODES[r["mode"]]["labels"], []
    for s, want in g["share"].items():
        got, name = r["share"].get(s, 0), labels.get(s, s)
        if abs(got - want) > 0.03:
            out.append((abs(math.log2(got / want)), f"{name} takes {pct(got)} of your time; the guide is about {pct(want)}.") if got
                       else (2.5, f"No {name.lower()} section found; the guide gives it about {pct(want)}."))
    for v, (a, b), name, unit in [(r["voice"]["wpm"], g["wpm"], "Pace", "words a minute"), (r["voice"]["range"], g["range"], "Pitch range", "semitones"), (r["voice"]["pausesPerMin"], g["pauses"], "Pausing", "pauses a minute")]:
        if v < a or v > b:
            out.append((1.5 * abs(math.log2(max(v, 0.1) / (a if v < a else b))) + 0.6, f"{name} is {show(v)} {unit}; the guide is {show(a)} to {show(b)}."))
    return [text for _, text in sorted(out, key=lambda x: -x[0])[:3]]


def analyze(rec, guide=None):
    """The whole analysis. Needs words, f0 and db; run it again after any edit, no sound needed."""
    from .brief import brief  # these two build on the scores, so they are imported late
    from .insights import insights

    guide = guide or GUIDE
    mode = rec.get("mode") if rec.get("mode") in MODES else "pitch"
    m = MODES[mode]
    if guide["source"] == "default":
        guide = {**guide, "share": m["share"]}
    words = clean(rec["words"])
    units = [{"words": u["words"], "text": u["text"], "section": u.get("section")} for u in rec.get("units") or sentences(words)]
    if not units:
        raise ValueError("No words were found in this recording.")
    for u in units:
        if u["section"] != "skip" and u["section"] not in m["labels"]:
            u["section"] = None
    tag(units, mode)

    # The speaker's own middle pitch and loudness. Everything is measured from there, so a deep voice is not "low".
    used = [u for u in units if u["section"] != "skip"] or units
    said = [w for u in used for w in u["words"]]
    hz = [h for w in said for h in cut(rec["f0"], w["s"], w["e"]).tolist() if h > 0]
    db = [d for w in said for d in cut(rec["db"], w["s"], w["e"]).tolist()]
    base = {"f0": median(hz) if hz else 150, "db": median(db) if db else 60}
    for u in units:
        u["f"] = measure(u["words"], rec["f0"], rec["db"], base)
        for w in u["words"]:
            h = [v for v in cut(rec["f0"], w["s"], w["e"]).tolist() if v > 0]
            d = cut(rec["db"], w["s"], w["e"])
            w["st"] = float(semitones(median(h), base["f0"])) if len(h) > 2 else None
            w["db"] = median(d) - base["db"] if len(d) else 0

    # Tags compare a line with the speaker's other lines: the lowest and highest third get a name.
    names = {"level": ("low pitch", "high pitch"), "loud": ("soft", "loud"), "syl": ("slow", "fast")}
    thirds = {k: [quantile([u["f"][k] for u in used], q / 3) for q in (1, 2)] for k in names}
    for u in units:
        u["tags"] = [hi if u["f"][k] > thirds[k][1] else lo for k, (lo, hi) in names.items() if u["f"][k] > thirds[k][1] or u["f"][k] < thirds[k][0]]

    st, dur = semitones(hz, base["f0"]) if hz else [], max(1, said[-1]["e"] - said[0]["s"])
    rests = sum(b["s"] - a["e"] > 0.3 for a, b in zip(said, said[1:]))
    time = {}
    for i, u in enumerate(used):
        end = used[i + 1]["words"][0]["s"] if i + 1 < len(used) else u["words"][-1]["e"]
        time[u["section"]] = time.get(u["section"], 0) + end - u["words"][0]["s"]
    total = sum(time.values()) or 1
    r = {
        "mode": mode, "units": units, "base": base, "dur": dur, "guide": guide, "share": {k: v / total for k, v in time.items()},
        "voice": {"wpm": len(said) / dur * 60, "range": quantile(st, 0.9) - quantile(st, 0.1) if len(st) else 0, "pausesPerMin": rests / dur * 60, "syl": median([u["f"]["syl"] for u in used])},
        "odd": sum(bool(w.get("odd")) for w in words) / max(1, len(words)),
    }
    r["scores"] = scores(r)
    claude = rec.get("llm") or {}
    r["scores"] = [{**s, "rule": s["score"], **claude[s["name"]]} if claude.get(s["name"]) else s for s in r["scores"]]
    r["overall"] = sum(s["score"] for s in r["scores"]) / len(r["scores"])
    r["gaps"] = gaps(r)
    r.update(insights(r, said))
    r.update(brief(r))
    del r["series"]  # only needed while finding the moments
    return r


def guide_from(rated):
    """Once eight talks are rated by people, the guide comes from the best quarter of them."""
    rated = sorted((p for p in rated if p.get("human")), key=lambda p: -p["human"])
    if len(rated) < 8:
        return GUIDE
    top = [p["sum"] for p in rated[: max(2, whole(len(rated) / 4))]]

    def band(k):
        v = [p["voice"][k] for p in top]
        return [min(v) * 0.92, max(v) * 1.08]

    share = {s: median([p["share"].get(s, 0) for p in top]) for s in GUIDE["share"]}
    return {"source": f"your {len(top)} best-rated pitches", "share": {s: v for s, v in share.items() if v > 0.02}, "wpm": band("wpm"), "range": band("range"), "pauses": band("pausesPerMin")}
