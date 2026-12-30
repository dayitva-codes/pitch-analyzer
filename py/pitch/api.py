"""The door between the page and Python. Data crosses as JSON text; sound and other long number lists cross as arrays beside it."""
import json
import traceback

import numpy as np

from . import insights, score, speech, study
from .words import spread


def short(r):
    """What is kept with a saved talk, enough to list it, compare it and build a guide from it."""
    return {"v": 3, "mode": r["mode"], "overall": r["overall"], "scores": [{"name": s["name"], "score": s["score"]} for s in r["scores"]], "voice": r["voice"], "share": r["share"], "fillersPerMin": r["fillersPerMin"]}


def filled(rec):
    """The page keeps no voice data for the sample talk, so add it here."""
    if rec.get("id") != "demo":
        return rec
    from .sample import sample

    return {**sample(), **{k: v for k, v in rec.items() if v is not None}}


def report(rec, guide=None, change=None):
    rec = filled(rec)
    if change:  # someone corrected a line: keep the word times if the count is the same, or share the time out again
        u, new = rec["units"][change["unit"]], change["text"].split()
        old, u["text"] = u["words"], change["text"]
        u["words"] = [{**w, "w": n} for w, n in zip(old, new)] if len(new) == len(old) else spread(u["text"], old[0]["s"], old[-1]["e"], rec["db"])
    r = score.analyze(rec, guide)
    return {**r, "sum": short(r)}


def sums(recs):
    out = []
    for rec in recs:
        try:
            out.append(short(score.analyze(rec)))
        except Exception:  # a damaged record must not hide the others
            out.append(None)
    return out


def page():
    """What the page needs before any Python runs: the names of things, and the finished sample report. Made once, at build time."""
    from .modes import MODES

    def trim(v):
        return round(v, 3) if isinstance(v, float) else {k: trim(x) for k, x in v.items()} if isinstance(v, dict) else [trim(x) for x in v] if isinstance(v, list) else v

    return json.dumps({"modes": {k: {x: m[x] for x in ("name", "labels", "order", "criteria", "at")} for k, m in MODES.items()}, "sections": score.SECTIONS, "report": trim(report({"id": "demo"}))}, ensure_ascii=False)


def export(recs):
    out = []
    for rec in map(filled, recs):
        r = report(rec)
        b = r["brief"]
        out.append({**rec, "f0": [round(float(v), 1) for v in rec["f0"]], "db": [round(float(v), 1) for v in rec["db"]],
                    "report": {"headline": b["headline"], "do": b["do"], **{k: r[k] for k in ("scores", "overall", "voice", "share")}}})
    return json.dumps({"app": "pitch-analyzer", "pitches": out}, ensure_ascii=False)


async def run(name, a, link):
    match name:
        case "ready":
            return True
        case "report":
            return report(a["rec"], a.get("guide"), a.get("change"))
        case "listen":
            return await speech.listen(a["pcm"], a["mode"], a.get("guide"), link.hear, link.tell)
        case "again":
            return speech.again(a["pcm"], a["unit"])
        case "judge":
            from .judge import judge

            return await judge(filled(a["rec"]), link.send, link.tell)
        case "sums":
            return sums(a["recs"])
        case "guide":
            return score.guide_from(a["rated"])
        case "compare":
            return insights.compare(a["now"], a["then"])
        case "study":
            return study.study(a["talks"])
        case "export":
            return export(a["recs"])
    raise ValueError(f"Unknown request {name}")


def pack(value):
    """JSON text, with every array replaced by its number in a list."""
    arrays = []

    def other(v):
        if isinstance(v, np.ndarray):
            arrays.append(v)
            return {"$": len(arrays) - 1}
        return v.item()  # NumPy's own number types

    return json.dumps(value, default=other, ensure_ascii=False, allow_nan=False), arrays


def unpack(text, arrays):
    return json.loads(text, object_hook=lambda d: arrays[d["$"]] if "$" in d else d)


class Link:
    """What Python may ask of the page."""

    def __init__(self, js):
        self.js, self.hear = js, js.hear

    def tell(self, step, data):
        self.js.tell(step, pack(data)[0])

    async def send(self, request):
        return json.loads(await self.js.send(json.dumps(request)))


async def call(name, text, arrays, js):
    from pyodide.ffi import to_js

    try:
        a = unpack(text, [np.asarray(x.to_py()) for x in arrays])
        out, arrays = pack(await run(name, a, Link(js)))
        return to_js([out, *arrays])
    except Exception as e:
        why = getattr(e, "message", None)  # an error that came from the page, such as a failed download
        if not why and not isinstance(e, ValueError):
            traceback.print_exc()
            why = f"The analysis stopped unexpectedly ({type(e).__name__})."
        return to_js([json.dumps({"error": why or str(e)})])
