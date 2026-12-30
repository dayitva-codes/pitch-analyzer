"""Step 4: the details. Fillers, numbers, the opening, moments on the timeline, likely questions and a next draft."""
import functools
import re
import unicodedata

from .modes import ASKED, MODES, NUM, SAY_IT, Q, has, rx
from .voice import median, quantile, show, whole
from .words import ENDS

FILLER = set("um|uh|uhm|umm|hmm|erm|er|basically|actually|literally|obviously|you know|i mean|sort of|kind of|matlab|yaani|yani|wagairah|vagairah|and stuff|or something".split("|"))
HEDGE = set("i think|i guess|i believe|maybe|perhaps|probably|hopefully|might|somehow|we hope|try to|trying to|a little bit|a bit|shayad|ho sakta hai|not sure".split("|"))
STOP = set("the|and|for|that|this|with|have|has|are|was|were|they|them|their|from|you|your|our|will|can|not|but|all|one|who|what|when|which|there|into|over|than|then|also|more|very|just|about|because|been|had|his|her|she|him|its|it's|get|how|out|hai|hain|mein|main|aur|yah|yeh|kar|karte|karta|karti|hota|hoti|liye|isko|kya|bhi|hamne|humne|hum|ham|hamare|hamaare|hamaara|apne|raha|rahi|rahe|wala|wale|gaya|gaye|tha|thi|sakta|sakte|unke|unki|iske|koi|kuch|ek|se|ko|ka|ki|ke|we|to|of|in|a|an|is|it|i|on|at|by|as|or|so|be|do|if|us|my|me|he|no|two|three|lakh|crore|million|hundred|thousand|percent|rupees|like".split("|"))
LOOSE = re.compile(r"( (and|or|in|of|to|for|from|with|on|at|by|the|a|an|is|are|was|were|we|i|they|it|that|this|up|so|but|as|our|ke|ki|ka|ko|se|mein|me|hai|aur))+$", re.I | re.A)
GREET = rx(r"hello|hi|hey|good (?:morning|afternoon|evening)|namast[ea]|my name is|mera nam|thank you|thanks|welcome", "नमस्ते")
SCENE = rx(r"imagine|when|last|my|uncle|mother|father|friend|once|socho|pi[ch]*le|mere|meri|mummy")


@functools.lru_cache(8192)
def key(w):
    """A word without punctuation or capitals, in any script."""
    return "".join(c for c in w.lower() if c in "' " or unicodedata.category(c)[0] in "LMN")


def verbal(words):
    """Fillers and hedges. Whisper leaves out many "um"s, so these counts are a minimum."""
    k, out, i = [key(w["w"]) for w in words], [], 0
    while i < len(k):
        for n in range(min(3, len(k) - i), 0, -1):
            p = " ".join(k[i : i + n])
            like = p == "like" and n == 1 and i and words[i - 1]["w"].endswith(",") and words[i]["w"].endswith(",")
            kind = "filler" if p in FILLER or like else "hedge" if p in HEDGE else None
            if kind:
                out.append({"kind": kind, "text": p, "t": words[i]["s"], "i": i, "n": n})
                i += n - 1
                break
        i += 1
    return out


def numbers(units):
    """Every number, and whether it landed: said with a lift, or followed by a pause."""
    out = []
    for u in units:
        ws = u["words"]
        num = [NUM.test(key(w["w"]).strip()) and key(w["w"]) not in ("one", "half") for w in ws]
        i = 0
        while i < len(ws):
            if num[i]:
                j = i
                while j + 1 < len(ws) and num[j + 1]:
                    j += 1
                said = ws[i : j + 1]
                after = (ws[j + 1]["s"] if j + 1 < len(ws) else said[-1]["e"] + 0.6) - said[-1]["e"]
                lift = max(w["db"] for w in said) > 0.8 or max(-9 if w["st"] is None else w["st"] for w in said) > 1
                text = re.sub("[.,;:!?] .*$", "", " ".join(w["w"] for w in ws[i : j + 3]))
                out.append({"text": re.sub("[.,;:!?]$", "", LOOSE.sub("", text)), "t": said[0]["s"], "landed": lift or after > 0.3})
                i = j
            i += 1
    return out


def series(words, step=3, span=12):
    """Pace, movement and loudness in 12-second windows."""
    t, b, out = words[0]["s"], words[-1]["e"], []
    end = max(t + 1, b - span / 2)
    while t < end:
        ws = [w for w in words if t <= w["s"] < t + span]
        if len(ws) >= 5:
            st, size = [w["st"] for w in ws if w["st"] is not None], min(span, b - t)
            out.append({"t": t, "e": t + size, "pace": len(ws) / size * 60, "move": quantile(st, 0.9) - quantile(st, 0.1) if len(st) > 4 else None, "loud": median([w["db"] for w in ws])})
        t += step
    return out


def moments(r, live, words):
    """The stretches worth hearing again: the best one, and the ones that rush, go flat, fade or stall."""
    s, out = r["series"], []

    def add(kind, x, title, text):
        out.append({"kind": kind, "t": x["t"], "e": x["e"], "title": title, "text": text})

    if not s:
        return out
    fast, quiet = max(s, key=lambda x: x["pace"]), min(s, key=lambda x: x["loud"])
    flat = min((x for x in s if x["move"] is not None), key=lambda x: x["move"], default=None)
    best = max(s, key=lambda x: x["loud"] * 0.5 + (x["move"] or 0))
    add("good", best, "Your best stretch", "Your voice moves and carries most here. Use this energy for the lines you want remembered.")
    if fast["pace"] > r["guide"]["wpm"][1]:
        add("fix", fast, f"You rush, {whole(fast['pace'])} words a minute", "Cut a sentence here rather than speaking faster.")
    if flat and flat["move"] < 3.5 and flat is not best:
        add("fix", flat, "Your voice goes flat", f"It moves only {show(flat['move'], 1)} semitones for {whole(flat['e'] - flat['t'])} seconds. Pick one word per sentence and lift it.")
    if quiet["loud"] < -2.5:
        add("fix", quiet, "You fade out", f"{show(abs(quiet['loud']))} dB below your usual level. Listeners read this as doubt.")
    rests = [{"t": a["e"], "e": b["s"], "w": a["w"]} for a, b in zip(words, words[1:])]
    long = max((g for g in rests if g["e"] - g["t"] > 1.6), key=lambda g: g["e"] - g["t"], default=None)
    if long:
        ends = ENDS.search(long["w"])
        add("good" if ends else "fix", long, f"{show(long['e'] - long['t'], 1)} seconds of silence", "It falls after a full sentence, so it works as emphasis." if ends else "It falls in the middle of a sentence, so it sounds like a lost thread.")
    wordy = max(live, key=lambda u: len(u["words"]))["words"]
    if len(wordy) > 24:
        add("fix", {"t": wordy[0]["s"], "e": wordy[-1]["e"]}, f"One sentence runs {len(wordy)} words", "Split it in two. Say the first half, stop, then say the second.")
    return sorted(out, key=lambda x: x["t"])


WHY = {
    "greeting": "You open with a greeting. Those are the seconds with the most attention. Open with your strongest fact, then say who you are.",
    "question": "You open with a question, which makes people answer in their heads. Pause after it.",
    "number": "You open with a number. Give it a second of silence so it registers.",
    "story": "You open with a person and a scene. Keep it under fifteen seconds.",
    "statement": "You open with a plain statement. A question, a number or one person’s story would give people a reason to keep listening.",
}


def opening(r, live):
    first, two, labels = live[0], live[:2], MODES[r["mode"]]["labels"]

    def wait(section):
        return next((u["words"][0]["s"] - first["words"][0]["s"] for u in live if u["section"] == section), None)

    kind = ("greeting" if GREET.test(first["text"]) else "question" if any("?" in u["text"] for u in two) else "number" if any(has(u, NUM) for u in two)
            else "story" if any(has(u, SCENE) for u in two) else "statement")
    return {"type": kind, "good": kind in ("question", "number", "story"), "why": WHY[kind], "quote": first["text"], "t": first["words"][0]["s"],
            "need": wait("problem"), "offer": wait("solution"), "needName": labels["problem"], "offerName": labels["solution"]}


ALSO = [("market", "How big can this get?", "Count it from the bottom up: customers you can reach times what each pays in a year."),
        ("model", "How do you make money?", "Say who pays, how much and how often, in one sentence."),
        ("team", "Why are you the right people?", "Give one fact per founder that nobody else in the room could say.")]


def questions(r):
    """Every failed check invites a question. The weakest criterion comes first."""
    out = []
    for s in r["scores"]:
        for i, k in enumerate(s["checks"]):
            if not k["ok"] and s["name"] in Q:
                out.append({"q": Q[s["name"]][i], "a": k["tip"], "from": s["name"], "weight": 5 - s["score"] + (2 if i == 0 else 0)})
    if r["mode"] == "pitch":
        out += [{"q": q, "a": a, "from": MODES["pitch"]["labels"][s], "weight": 4} for s, q, a in ALSO if not r["share"].get(s)]
    return sorted(out, key=lambda x: -x["weight"])[:5] + [{"q": q, "a": a, "from": "Asked nearly every time"} for q, a in ASKED[r["mode"]]]


def draft(r, live):
    """The same words in the usual order, without fillers, and with a sentence to complete wherever a fact is missing."""
    m, by, last = MODES[r["mode"]], {}, "hook"
    for u in live:
        drop = {v["i"] + j for v in verbal(u["words"]) if v["kind"] == "filler" for j in range(v["n"])}
        text = " ".join(w["w"] for i, w in enumerate(u["words"]) if i not in drop)
        if text and unicodedata.category(text[0]) == "Ll":
            text = text[0].upper() + text[1:]
        if u["section"] != "other":
            last = u["section"]
        if text:
            by.setdefault(last, []).append({"text": text})
    for s in r["scores"]:
        if s["name"] in m["at"]:
            by.setdefault(m["at"][s["name"]], []).extend({"gap": SAY_IT[s["name"]][i]} if SAY_IT[s["name"]][i] else {"note": k["tip"]} for i, k in enumerate(s["checks"]) if not k["ok"])
    for s in m["order"]:
        if not by.get(s) and m["share"].get(s):
            by[s] = [{"note": "Open with a question, a number or one person’s story." if s == "hook" else f"Add one sentence for {m['labels'][s].lower()}."}]
    return [{"section": s, "lines": by[s]} for s in m["order"] if by.get(s)]


def rolling(words, usual, span=8):
    """The pace of the last eight seconds at each word, for the live readout."""
    a, t0 = 0, words[0]["s"]
    for i, w in enumerate(words):
        while words[a]["s"] <= w["e"] - span:
            a += 1
        n, size = i - a + 1, min(span, w["e"] - t0)
        w["pace"] = n / size * 60 if n > 3 and size > 2 else usual


def insights(r, words):
    live = [u for u in r["units"] if u["section"] != "skip"] or r["units"]
    minutes, found, seen = r["dur"] / 60, verbal(words), {}
    for w in words:
        k = re.sub("'s$", "", key(w["w"]))
        if len(k) > 3 and k not in STOP and not NUM.test(k):
            seen.setdefault(k, []).append(w["s"])
    r["series"] = series(words)
    rolling(words, r["voice"]["wpm"])
    often = sorted(((w, t) for w, t in seen.items() if len(t) >= max(4, minutes * 1.5)), key=lambda x: -len(x[1]))[:4]
    return {
        "verbal": found, "fillersPerMin": sum(v["kind"] == "filler" for v in found) / minutes,
        "repeats": [{"word": w, "n": len(t), "t": t[0]} for w, t in often],
        "numbers": numbers(live), "moments": moments(r, live, words), "opening": opening(r, live), "questions": questions(r), "draft": draft(r, live),
        "sentence": median([len(u["words"]) for u in live]),
    }


def compare(now, then):
    """What changed since an earlier take of the same talk. Both are the short summaries kept with each talk."""
    old = {s["name"]: s["score"] for s in then["scores"]}
    rows = [{"name": s["name"], "a": old[s["name"]], "b": s["score"], "unit": "/5", "up": s["score"] - old[s["name"]], "d": 0} for s in now["scores"] if s["name"] in old]
    a, b = then["voice"], now["voice"]
    return rows + [
        {"name": "Pitch range", "a": a["range"], "b": b["range"], "unit": " semitones", "up": b["range"] - a["range"], "d": 1},
        {"name": "Fillers a minute", "a": then["fillersPerMin"], "b": now["fillersPerMin"], "unit": "", "up": then["fillersPerMin"] - now["fillersPerMin"], "d": 1},
        {"name": "Words a minute", "a": a["wpm"], "b": b["wpm"], "unit": "", "up": 0, "d": 0},
    ]
