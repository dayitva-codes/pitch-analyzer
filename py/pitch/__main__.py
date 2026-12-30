"""Use the analysis without the website.

python3 -m pitch                    the sample pitch
python3 -m pitch talk.wav           your talk (needs: pip install faster-whisper)
python3 -m pitch talk.wav sales     judged as a sales pitch (or interview, or talk)
"""
import asyncio
import json
import sys
import wave

import numpy as np

from .score import analyze
from .sample import sample
from .speech import listen


def read(path):
    """Any 16-bit WAV file as 16 kHz mono."""
    with wave.open(path) as f:
        if f.getsampwidth() != 2:
            raise SystemExit("Please use a 16-bit WAV file. ffmpeg -i talk.mp4 -ac 1 -ar 16000 talk.wav makes one.")
        x = np.frombuffer(f.readframes(f.getnframes()), np.int16).reshape(-1, f.getnchannels()).mean(axis=1) / 32768
        t = np.arange(0, len(x), f.getframerate() / 16000)
    return np.interp(t, np.arange(len(x)), x).astype(np.float32)


def transcribe(path, mode):
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        raise SystemExit("The speech model is not installed. Run: pip install faster-whisper")
    pcm, model = read(path), None

    async def hear(first, last, how):
        nonlocal model
        model = model or WhisperModel("base", device="cpu", compute_type="int8")
        if how == "load":
            return "[]"
        parts, _ = model.transcribe(pcm[first:last], word_timestamps=True)
        return json.dumps([{"text": w.word, "timestamp": [float(w.start), float(w.end)]} for p in parts for w in p.words])

    def tell(step, data):
        if step == "words":
            print(f"part {data['done'] + 1} of {data['total']}, {data['count']} words so far", file=sys.stderr)

    return {**asyncio.run(listen(pcm, mode, None, hear, tell)), "mode": mode}


def main(args):
    if args and args[0] in ("-h", "--help"):
        return print(__doc__)
    r = analyze(transcribe(args[0], args[1] if len(args) > 1 else "pitch") if args else sample())
    b = r["brief"]
    print(f"\n{r['overall']:.1f} out of 5. {b['headline']}.\n{b['voice']}\n")
    print("  ".join(f"{s['name']} {s['score']}/5" for s in r["scores"]))
    for n, a in enumerate(b["do"], 1):
        gain = f" (+{a['gain']:.1f})" if a["gain"] else ""
        print(f"\n{n}. {a['from']}{gain}: {a['text']}")
        if a["quote"]:
            print(f"   You said: {a['quote']}")
        if a["say"]:
            print(f"   Add: {' '.join(a['say'])}")


if __name__ == "__main__":
    main(sys.argv[1:])
