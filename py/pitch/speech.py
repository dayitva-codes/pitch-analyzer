"""Step 0: from sound to words, part by part. The neural network runs in a compiled engine; this file decides what it hears and
what to make of the answer, and reports after every part so that a preview can start before the end."""
import json
import re

from .score import analyze
from .voice import chunks, outline, prosody, quantile
from .words import spread, tidy

RATE = 16000


async def listen(pcm, mode, guide, hear, tell):
    """hear(first, last, how) returns the engine's text for that stretch of samples. tell(step, data) shows progress."""
    v = prosody(pcm)
    f0, db = v["f0"], v["db"]
    tell("voice", {"bars": outline(f0, db)})
    if v["quality"]["snr"] < 6:
        raise ValueError("No clear speech was found. Check the recording and try again.")
    await hear(0, 0, "load")
    parts, words, floor, report = chunks(db), [], quantile(db, 0.05) + 9, None

    def now():
        return analyze({"words": [dict(w) for w in words], "f0": f0, "db": db, "mode": mode}, guide)

    for i, (a, b) in enumerate(parts):
        # Everything before a is finished, so a preview may play up to there.
        tell("words", {"done": i, "total": len(parts), "until": a, "count": len(words), "report": now() if len(words) > 4 else None})
        # Whisper invents text on silence, so skip parts with no speech in them.
        if not (db[int(a * 100) : int(b * 100)] > floor).any():
            continue
        first, last = int(a * RATE + 0.5), int(b * RATE + 0.5)
        try:
            got = [{"w": c["text"], "s": a + c["timestamp"][0], "e": a + (c["timestamp"][0] + 0.3 if c["timestamp"][1] is None else c["timestamp"][1])} for c in json.loads(await hear(first, last, "word"))]
        except Exception as e:
            if not re.search("alignment|cross.attention|token.level", str(e), re.I):
                raise
            # This model has no word times, so use its sentence times and share them out.
            got = [w for c in json.loads(await hear(first, last, "sentence")) for w in spread(c["text"], a + c["timestamp"][0], min(b, a + (b - a if c["timestamp"][1] is None else c["timestamp"][1])), db)]
        tidy([w for w in got if w["w"].strip()], db, words)
    if len(words) < 3:
        raise ValueError("Too few words were recognised. Try the other language option or a clearer recording.")
    return {"words": words, "f0": f0, "db": db, "quality": v["quality"]}


def again(pcm, unit):
    """Compare a new take of one line with the old one. Needs no speech model."""
    v = prosody(pcm)
    hz, db = v["f0"][v["f0"] > 0], v["db"]
    if len(hz) < 40:
        raise ValueError("Too little voice was picked up. Move closer and try again.")
    from .voice import semitones, show

    st, on = semitones(hz, quantile(hz, 0.5)), (db > quantile(db, 0.95) - 22).nonzero()[0]
    move, was = quantile(st, 0.9) - quantile(st, 0.1), unit["f"]["range"] or 0
    pace = len(unit["words"]) / max(0.5, (on[-1] + 1 - on[0]) / 100) * 60
    verdict = ("More alive than before. Keep this version." if move > was + 1 else "Flatter than before. Exaggerate the key word, then try again." if move < was - 1
               else "About the same. Exaggerate the key word until it feels silly.")
    return f"Movement {show(was, 1)} to {show(move, 1)} semitones, pace {show(unit['f']['wps'] * 60)} to {show(pace)} words a minute. {verdict}"
