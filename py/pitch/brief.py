"""Step 5: the short version. Three things to do, in order of what they add to the score, and notes for the live preview."""
from .insights import verbal
from .modes import MODES, SAY_IT
from .voice import show


def headline(scores, first):
    top, low = max(s["score"] for s in scores), min(s["score"] for s in scores)
    if top == low:
        return "Even across all five"
    best = next(s for s in scores if s["score"] == top)
    weak = [s for s in scores if s["score"] == low]
    weak = next((s for s in weak if s["name"] == first), weak[0])
    return f"Strong. {weak['name']} has room left" if low > 3 else f"Strong on {best['name'].lower()}, weak on {weak['name'].lower()}"


def actions(r):
    """One action per weak criterion. Every failed check is worth a fifth of a point, so the gain is exact for the checklist."""
    m, units, out = MODES[r["mode"]], r["units"], []
    for s in r["scores"]:
        missed = [i for i, k in enumerate(s["checks"]) if not k["ok"]]
        if s["name"] == "Delivery":
            missed = missed[:1]  # one change to your voice at a time
        claude = "rule" in s
        if (claude and s["score"] == 5) or (not claude and not missed):
            continue
        k = s["checks"][missed[0]] if missed else None
        section = m["at"].get(s["name"])
        lines = [i for i, u in enumerate(units) if u["section"] == section]
        if s["name"] == "Delivery":
            lines = [i for i, u in enumerate(units) if k and u["words"][0]["s"] == k["t"]]
        # The line to build on: the one that already proves the most.
        proof = [c["t"] for c in s["checks"] if c["ok"]]
        at = max(lines, key=lambda i: proof.count(units[i]["words"][0]["s"]), default=None)
        out.append({
            "from": s["name"], "section": section, "text": s["tip"] if claude else k["tip"], "gain": None if claude else len(missed) / 5, "room": 5 - s["score"],
            "unit": at, "t": None if at is None else units[at]["words"][0]["s"], "quote": None if at is None else units[at]["text"],
            "say": [] if claude or s["name"] == "Delivery" else [SAY_IT[s["name"]][i] for i in missed if SAY_IT[s["name"]][i]],
        })
    return sorted(out, key=lambda a: -(a["room"] if a["gain"] is None else a["gain"] * 5))[:3]


def strongest(r):
    """The line that passes the most checks, and why."""
    won = {}
    for s in r["scores"]:
        for k in s["checks"] if s["name"] != "Delivery" else []:
            if k["ok"]:
                won.setdefault((k["t"], k["quote"]), []).append(k["label"][0].lower() + k["label"][1:])
    if not won:
        return None
    (t, quote), why = max(won.items(), key=lambda x: len(x[1]))
    return {"t": t, "quote": quote, "why": why}


def cues(r, words):
    """Notes that appear while the video plays, each at the moment it is about. The most useful ones win a crowded spot."""
    out, near = [], {}
    for s in r["scores"]:
        for k in s["checks"] if s["name"] != "Delivery" else []:
            if k["ok"]:
                near.setdefault(k["t"], []).append((s["name"], k["label"]))

    def add(kind, t, title, text=""):
        if all(abs(t - c["t"]) > 1.5 for c in out):
            out.append({"kind": kind, "t": t, "title": title, "text": text})

    o = r["opening"]
    add("good" if o["good"] else "fix", o["t"], "Your opening", o["why"])
    for m in r["moments"]:
        add(m["kind"], m["t"], m["title"], m["text"])
    for t, got in near.items():
        add("good", t, got[0][0], ". ".join(label for _, label in got) + ".")
    for n in r["numbers"]:
        if not n["landed"]:
            add("fix", n["t"], f"“{n['text']}” slips by", "Lift it, or stop for a beat after it.")
    for v in verbal(words):
        add("fix", v["t"], f"“{v['text']}”", "A silent beat is stronger." if v["kind"] == "filler" else "This weakens the claim. Say it plainly.")
    return sorted(out, key=lambda c: c["t"])


def brief(r):
    do = actions(r)
    gain = sum(a["gain"] or 0 for a in do)
    said = [w for u in r["units"] if u["section"] != "skip" for w in u["words"]]
    return {
        "brief": {"headline": headline(r["scores"], do[0]["from"] if do else None), "do": do, "keep": strongest(r), "could": min(5, r["overall"] + gain) if gain else None,
                  "voice": f"{show(r['voice']['wpm'])} words a minute, {show(r['voice']['range'], 1)} semitones of movement, {show(r['voice']['pausesPerMin'])} pauses a minute"},
        "cues": cues(r, said),
    }
