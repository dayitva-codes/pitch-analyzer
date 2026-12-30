# How this project works, and how to build it yourself

You need basic Python: functions, lists and dictionaries. You do not need to know audio, AI or 3D.

- [1. What it does](#1-what-it-does)
- [2. The whole thing in one picture](#2-the-whole-thing-in-one-picture)
- [3. Words you need](#3-words-you-need)
- [4. Run it on your computer](#4-run-it-on-your-computer)
- [5. Read the code in this order](#5-read-the-code-in-this-order)
- [6. Follow one sentence through the code](#6-follow-one-sentence-through-the-code)
- [7. Why it is built this way](#7-why-it-is-built-this-way)
- [8. Build your own, in ten lessons](#8-build-your-own-in-ten-lessons)
- [9. From the lessons to this project](#9-from-the-lessons-to-this-project)
- [10. Change this project](#10-change-this-project)
- [11. When something breaks](#11-when-something-breaks)
- [12. What it cannot do](#12-what-it-cannot-do)
- [13. A plan for learning it](#13-a-plan-for-learning-it)

## 1. What it does

You give it a talk. It answers three questions:

1. **What did you say?** A speech model writes down every word with its time.
2. **How did you say it?** Our own code measures pitch, loudness, pace and pauses.
3. **What should you change?** A checklist looks for facts a listener needs, such as a number or a clear request. Every check that fails becomes advice.

Then the video plays with notes at the moments they are about.

## 2. The whole thing in one picture

```mermaid
flowchart TD
  A[Link, file, microphone or browser tab] --> B[The browser opens it and gives 16,000 readings a second]
  B --> C[voice.py: pitch and loudness every 10 ms]
  C --> D[voice.py: cut at quiet points into parts under 28 s]
  D --> E[Whisper: words with times, one part at a time]
  E --> F[words.py: repair the times, join words into sentences]
  F --> G[score.py: give each sentence a section, run the checklist]
  G --> H[insights.py: fillers, numbers, moments, questions, draft]
  H --> I[brief.py: three actions and the notes for the preview]
  I --> J[main.js, report.js, scene.js: play it, draw it]
```

Everything from `voice.py` to `brief.py` is Python. JavaScript only opens files, plays the video and draws.

**Where does the Python run?** Inside your browser. [Pyodide](https://pyodide.org) is the normal Python program, compiled so that a web page can run it. So there is no server to pay for, and your recording never leaves your device.

**One part is not Python:** the neural network that turns sound into words. It runs in ONNX Runtime, which is written in C++. That is also true of most Python AI programs: Python gives the orders, and compiled code does the heavy multiplication.

## 3. Words you need

| Word | Meaning |
|---|---|
| Sample | One reading of air pressure. We use 16,000 a second. |
| Frame | A short slice of sound, here 10 milliseconds. |
| Pitch (F0) | How many times a second the voice vibrates, in hertz. |
| Semitone | One step on a piano. Ears hear pitch in steps, not hertz. |
| Decibel (dB) | Loudness on a scale that matches hearing. |
| Whisper | The open speech-to-text model we use. |
| Viterbi | A way to find the best whole path instead of the best single step. We use it twice. |
| Regular expression | A search pattern for text, such as "any number word". |
| Worker | A second thread in the browser, so the page does not freeze. |
| WebAssembly | A format that lets browsers run compiled programs. |

## 4. Run it on your computer

You need [Node.js](https://nodejs.org) 22 or newer and [Python](https://www.python.org) 3.11 or newer.

```bash
git clone https://github.com/dayitva-codes/pitch-analyzer.git
```

```bash
cd pitch-analyzer
```

```bash
npm install
```

```bash
npm run dev
```

Open the address it prints. To use only the Python, without the website:

```bash
pip install numpy faster-whisper
```

```bash
cd py
```

```bash
python3 -m pitch
```

That prints the brief for the sample talk. Add a 16-bit WAV file to analyse your own: `python3 -m pitch talk.wav`.

## 5. Read the code in this order

Start with the Python, in `py/pitch/`. Each file begins with a sentence that says what it does.

| Order | File | What to look for |
|---|---|---|
| 1 | `voice.py` | `candidates` finds possible pitches. `track` picks the best path through them. |
| 2 | `words.py` | `tidy` pulls word edges out of the silence. `sentences` groups words. |
| 3 | `modes.py` | The word lists and the checklist. Mostly data. |
| 4 | `score.py` | `tag` labels sentences. `scores` runs the checks. `analyze` runs everything. |
| 5 | `insights.py` | One small function for each part of the report. |
| 6 | `brief.py` | `actions` picks the three things to fix. `cues` makes the live notes. |
| 7 | `speech.py` | The order of the steps, one part at a time. |
| 8 | `api.py` | The door between the page and Python. |
| 9 | `judge.py`, `study.py` | Optional: a second opinion from Claude, and the comparison with human ratings. |

Then the page, in `src/`:

| Order | File | What to look for |
|---|---|---|
| 1 | `brain.js`, `brain.worker.js` | How the page starts Python and asks it questions. |
| 2 | `ears.js` | Whisper in the browser. |
| 3 | `report.js` | Turns the answer into HTML. Decides nothing. |
| 4 | `main.js` | Buttons, playback, the preview, saved talks. |
| 5 | `links.js`, `api/media.js` | What happens to a pasted link. |
| 6 | `scene.js` | The 3D ring. |

`python.config.js` puts Python into the website at build time.

## 6. Follow one sentence through the code

Take this line from the sample talk:

> Today thirty eight shops are paying customers, up from nine in three months.

1. **`voice.py`** has already measured the voice. This speaker's usual pitch is 130 Hz.
2. **Whisper** gives words with times: `Today` runs from 46.52 to 46.81 seconds, `thirty` from 46.84 to 47.17.
3. **`words.py`** sees the full stop and closes the sentence.
4. **`score.py`, `tag`** lets every word list vote. Traction gets 3 points, problem gets 0.7, all others get 0. The sentence becomes `traction`.
5. **`score.py`, `measure`** compares the line with the speaker's usual voice: 2.8 semitones lower and 2.7 dB quieter. So it is tagged `low pitch`, `soft`, `fast`.
6. **`score.py`, `scores`** runs the Traction checks. Is there a metric? *Customers.* A number? *Thirty eight.* A period? *Three months.* A trend? *Up from.* Four checks pass, so Traction gets 1 + 4 = **5 out of 5**.
7. **But Delivery loses a point.** The strongest fact in the talk was said in the weakest voice. The advice is: "Slow down and lift it."
8. **`brief.py`** picks this as the line to keep, and adds a note at 46.52 seconds. That note appears while the video plays.

See it yourself. From the `py` folder, run `python3`, then type:

```python
from pitch.sample import sample
from pitch.score import analyze
r = analyze(sample())
line = r["units"][10]
print(line["text"], line["section"], line["tags"], line["f"])
```

## 7. Why it is built this way

| Choice | Other ways, and why not |
|---|---|
| **Python in the browser** | A Python server would cost money, would receive people's recordings, and Vercel limits a request to 4.5 MB, which is less than most videos. |
| **Our own pitch tracker** | Large audio libraries are slow to download into a browser. Ours is 60 lines and agrees closely with Praat, the program speech researchers use. |
| **A checklist, not a trained model** | There is no labelled data to train on. A checklist can also show its proof: every point links to a line you said. |
| **Compare you with yourself** | A deep voice is not a "low" voice. Everything is measured from your own usual pitch and loudness. |
| **Three actions, not thirty** | A [review of 607 results](https://doi.org/10.1037/0033-2909.119.2.254) found that over a third of feedback made people do worse. Short, specific feedback about the task is safer. |
| **Analyse first, then play** | Notes need the whole sentence, so they cannot be written before it is heard. Long talks start playing after the first part, and never overtake the analysis. |

## 8. Build your own, in ten lessons

Make an empty folder called `my-pitch`. Every lesson adds one file, and every file runs. Do not copy and paste everything: type it, then change something and see what breaks.

```bash
pip install numpy faster-whisper
```

You also need a talk as a WAV file. Record one minute on your phone, then convert it with [ffmpeg](https://ffmpeg.org):

```bash
ffmpeg -i talk.mp4 -ac 1 -ar 16000 talk.wav
```

### Lesson 1. Sound is a list of numbers

`sound.py`

```python
import sys
import wave

import numpy as np


def read(path):
    """A WAV file is a list of numbers: 16,000 or more air-pressure readings every second."""
    with wave.open(path) as f:
        x = np.frombuffer(f.readframes(f.getnframes()), np.int16)
        return x.reshape(-1, f.getnchannels()).mean(axis=1) / 32768, f.getframerate()


def loudness(x, rate):
    """One value in decibels for every 10 milliseconds."""
    step = rate // 100
    frames = x[: len(x) // step * step].reshape(-1, step)
    return 10 * np.log10((frames**2).mean(axis=1) + 1e-10) + 94


if __name__ == "__main__":
    x, rate = read(sys.argv[1])
    for i, db in enumerate(loudness(x, rate)[::25]):
        print(f"{i / 4:6.2f}s", "#" * max(0, int(db - 30)))
```

```bash
python3 sound.py talk.wav
```

**You should see** a bar for every quarter second. Long bars are speech, short bars are silence.
**Try this:** find your longest pause from the bars alone.

### Lesson 2. Find the pitch

`pitch.py`

```python
import sys

import numpy as np

from sound import read


def pitch(x, rate, low=70, high=400):
    """The voice repeats itself. Slide a short piece along the sound until it matches again: that distance is one cycle."""
    size, near, far = rate // 25, rate // high, rate // low
    out = []
    for start in range(0, len(x) - size - far, rate // 100):
        piece, area = x[start : start + size], x[start : start + size + far]
        match = np.correlate(area, piece, "valid")
        energy = np.convolve(area**2, np.ones(size), "valid")
        match = match / np.sqrt(energy[0] * energy + 1e-9)  # 1 means a perfect copy
        lag = near + int(np.argmax(match[near:]))
        out.append(rate / lag if match[lag] > 0.6 and energy[0] / size > 1e-5 else 0)  # 0 means no voice here
    return np.array(out)


if __name__ == "__main__":
    x, rate = read(sys.argv[1])
    hz = pitch(x, rate)
    voice = hz[hz > 0]
    middle = np.median(voice)
    moves = 12 * np.log2(voice / middle)  # semitones: how far from the usual voice, as ears hear it
    print(f"usual pitch {middle:.0f} Hz, movement {np.percentile(moves, 90) - np.percentile(moves, 10):.1f} semitones")
```

```bash
python3 pitch.py talk.wav
```

**You should see** something like `usual pitch 214 Hz, movement 11.0 semitones`. Under about 5 semitones sounds flat.
**The weak point:** this looks at each moment alone, so it sometimes jumps an octave. The project keeps five candidates for each moment and finds the best path through all of them. Read `track` in `voice.py` now.

### Lesson 3. Sound to words

`words.py`

```python
import json
import sys

import numpy as np
from faster_whisper import WhisperModel  # pip install faster-whisper

from sound import read


def listen(path):
    x, rate = read(path)
    assert rate == 16000, "The model expects 16,000 readings a second"
    model = WhisperModel("base", device="cpu", compute_type="int8")
    parts, _ = model.transcribe(x.astype(np.float32), word_timestamps=True)
    return [{"w": w.word.strip(), "s": round(w.start, 2), "e": round(w.end, 2)} for p in parts for w in p.words]


if __name__ == "__main__":
    words = listen(sys.argv[1])
    json.dump(words, open("words.json", "w"), ensure_ascii=False)  # keep it, so later steps need no speech model
    print(" ".join(w["w"] for w in words))
```

```bash
python3 words.py talk.wav
```

**You should see** your own words, and a new file, `words.json`, with a start and end for each. The first run downloads the model.
**No recording yet?** This makes a `words.json` to practise with. Save it as `fake.py` and run it:

```python
import json

text = "Imagine losing a sale every hour. Shop owners waste two hours a day counting stock by hand. We built an app that counts stock from one photo. Unlike billing software it needs no scanner. Forty shops are paying customers, up from ten last month. We are raising money to reach more shops."
words, t = [], 0
for w in text.split():
    words.append({"w": w, "s": round(t, 2), "e": round(t + 0.3, 2)})
    t += 1 if w[-1] == "." else 0.36
json.dump(words, open("words.json", "w"))
```

### Lesson 4. Give each sentence a section

`sections.py`

```python
import json
import re

SECTIONS = {
    "opening": r"imagine|hello|last year",
    "problem": r"problem|waste|lose|struggle|difficult|cannot",
    "solution": r"we built|our app|it works|automatically",
    "proof": r"customers|users|grew|sold|up from",
    "ask": r"raising|invest|join us|looking for",
}


def sentences(words):
    out, line = [], []
    for w in words:
        line.append(w)
        if w["w"][-1] in ".?!":
            out.append(line)
            line = []
    return out + [line] if line else out


def label(texts):
    """Each word list votes. Staying in a section is free, moving on costs a little, going back costs more."""
    names = list(SECTIONS)
    votes = [[len(re.findall(SECTIONS[n], t.lower())) + (i == 0 and n == "opening") for n in names] for i, t in enumerate(texts)]
    best, back = votes[0], []
    for v in votes[1:]:
        cost = [[best[k] - (0 if k == j else 0.4 if j > k else 0.8) for k in range(len(names))] for j in range(len(names))]
        back.append([c.index(max(c)) for c in cost])
        best = [max(c) + v[j] for j, c in enumerate(cost)]
    path = [best.index(max(best))]
    for b in reversed(back):
        path.append(b[path[-1]])
    return [names[j] for j in reversed(path)]


if __name__ == "__main__":
    texts = [" ".join(w["w"] for w in s) for s in sentences(json.load(open("words.json")))]
    for name, text in zip(label(texts), texts):
        print(f"{name:9} {text}")
```

```bash
python3 sections.py
```

**You should see** a label before each sentence.
**The idea to learn:** a sentence with no clue words still gets the right label, because its neighbours pull it in. That is Viterbi again, the same idea as in the pitch tracker.

### Lesson 5. A score that shows its proof

`score.py`

```python
import json
import re

from sections import label, sentences

NUMBER = r"\d|two|three|four|five|ten|twenty|thirty|forty|fifty|hundred|thousand|lakh|crore|percent"
# section, what we check, the words that prove it, what to say when it is missing
CHECKS = [
    ("problem", "States a problem", r".", "Start with one sentence on what goes wrong today."),
    ("problem", "Puts a number on it", NUMBER, "Say how much it costs people: [number] hours a [week]."),
    ("solution", "Says what you built", r".", "We built [product]."),
    ("solution", "Beats the alternative", r"unlike|faster|cheaper|instead", "Unlike [what they use today], it [does what better]."),
    ("proof", "Names a real metric", r"customers|users|sales|orders", "Name one: customers, users or sales."),
    ("proof", "Shows the trend", r"up from|grew|last month", "It is up from [number]."),
    ("ask", "Makes a clear ask", r".", "Say what you want from the listener."),
    ("ask", "States the amount", NUMBER, "We are raising [number]."),
]


def score(words):
    lines = sentences(words)
    texts = [" ".join(w["w"] for w in s) for s in lines]
    names, checks = label(texts), []
    for section, what, proof, tip in CHECKS:
        hit = next((i for i, t in enumerate(texts) if names[i] == section and re.search(proof, t.lower())), None)
        checks.append({"section": section, "what": what, "tip": tip, "ok": hit is not None, "t": lines[hit][0]["s"] if hit is not None else None, "quote": texts[hit] if hit is not None else None})
    passed = sum(c["ok"] for c in checks)
    return {"score": 1 + 4 * passed / len(checks), "checks": checks, "todo": [c for c in checks if not c["ok"]][:3]}


if __name__ == "__main__":
    r = score(json.load(open("words.json")))
    print(f"{r['score']:.1f} out of 5")
    for c in r["checks"]:
        print("yes" if c["ok"] else "NO ", c["what"], f"({c['t']}s: {c['quote']})" if c["ok"] else "")
    print("Do these first:", *[c["tip"] for c in r["todo"]], sep="\n- ")
```

```bash
python3 score.py
```

**You should see** a score, a yes or no for every check with the line that proves it, and what to do first.
**The rule to keep:** never give a score without showing the line behind it. People can then disagree with a check instead of with you.

### Lesson 6. Notes with a time

`notes.py`

```python
import json

import numpy as np

from pitch import pitch
from sound import loudness


def notes(x, rate):
    """What the page needs: the voice, and a few notes, each with the second it belongs to."""
    x = np.asarray(x.to_py() if hasattr(x, "to_py") else x)  # a list that comes from JavaScript needs converting
    db, hz = loudness(x, rate), pitch(x, rate)
    usual, talking, out = np.median(hz[hz > 0]), db > np.percentile(db, 95) - 25, []
    quiet = 0
    for i, on in enumerate(talking):
        if on and quiet > 50:
            out.append({"t": (i - quiet) / 100, "text": f"A pause of {quiet / 100:.1f} seconds"})
        quiet = 0 if on else quiet + 1
    for start in range(0, len(hz) - 500, 500):
        v = hz[start : start + 500]
        v = v[v > 0]
        if len(v) > 100:
            move = np.ptp(np.percentile(12 * np.log2(v / usual), [10, 90]))
            if move < 3:
                out.append({"t": start / 100, "text": f"Your voice is flat here: {move:.1f} semitones"})
    return json.dumps({"hz": hz.round(1).tolist(), "db": db[: len(hz)].round(1).tolist(), "usual": float(usual), "notes": sorted(out, key=lambda n: n["t"])})
```

There is nothing to run yet. The page in the next lesson calls it.

### Lesson 7. Your Python in a web page, with a live preview

`index.html`

```html
<!doctype html>
<meta charset="utf-8">
<title>My pitch analyser</title>
<style>body{font:18px system-ui;max-width:760px;margin:40px auto;background:#0c0a3a;color:#fff}video,canvas{width:100%}#note{min-height:2em;font-weight:700}</style>
<h1>My pitch analyser</h1>
<input type="file" id="file" accept="audio/*,video/*"> <span id="state"></span>
<video id="video" controls hidden></video>
<p id="note"></p>
<canvas id="voice" width="1500" height="300"></canvas>
<script type="module">
import { loadPyodide } from 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.mjs';
const $ = (id) => document.getElementById(id), say = (t) => { $('state').textContent = t; };

// Start Python inside the browser and give it your own files.
const python = (async () => {
  const py = await loadPyodide();
  await py.loadPackage('numpy');
  for (const f of ['sound.py', 'pitch.py', 'notes.py']) py.FS.writeFile(f, await (await fetch(f)).text());
  return py.pyimport('notes');
})();

$('file').onchange = async () => {
  const file = $('file').files[0];
  say('Reading the sound');
  // The browser can open MP4, WebM, MP3 and more. Ask it for 16,000 readings a second.
  const sound = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await file.arrayBuffer());
  say('Python is analysing');
  const notes = await python, r = JSON.parse(notes.notes(sound.getChannelData(0), 16000));
  say(`${r.notes.length} notes`);
  // First the analysis, then the preview with its notes.
  const video = $('video');
  video.src = URL.createObjectURL(file); video.hidden = false; video.play().catch(() => {});
  const draw = () => {
    const t = video.currentTime, pen = $('voice').getContext('2d'), wide = 1500 / r.hz.length;
    pen.clearRect(0, 0, 1500, 300);
    r.hz.forEach((hz, i) => { if (hz) { pen.fillStyle = i / 100 < t ? '#4be3c1' : '#6f6be0'; pen.fillRect(i * wide, 150 - 12 * Math.log2(hz / r.usual) * 12, Math.max(1, wide), 5); } });
    pen.fillStyle = '#fff'; pen.fillRect(t * 100 * wide, 0, 3, 300);
    $('note').textContent = r.notes.findLast((n) => n.t <= t && t < n.t + 4)?.text ?? '';
    requestAnimationFrame(draw);
  };
  draw();
};
</script>
```

```bash
python3 -m http.server 8000
```

Open http://localhost:8000 and choose a video.

**You should see** the analysis first, then the video playing with notes at the right moments and your pitch drawn below it.
**What just happened:** the same `pitch.py` that ran in your terminal now runs in the browser. No server saw your video.

### Lesson 8. Words in 3D

`ring.html`

```html
<!doctype html>
<meta charset="utf-8">
<title>Ring of words</title>
<style>body{margin:0;background:#0c0a3a}canvas{display:block}</style>
<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.js"}}</script>
<script type="module">
import * as THREE from 'three';
const words = await (await fetch('words.json')).json(), length = words.at(-1).e;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 1, 100), renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight); document.body.append(renderer.domElement);
camera.position.set(0, -9, 18); camera.lookAt(0, 0, 0);
const ring = new THREE.Group(); scene.add(ring);
for (const w of words) {
  const angle = (w.s / length) * Math.PI * 2, tall = 0.5 + (w.e - w.s) * 4; // try pitch here instead of word length
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.2, tall, 0.4), new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(w.s / length, 0.8, 0.6) }));
  bar.position.set(Math.sin(angle) * (5 + tall / 2), Math.cos(angle) * (5 + tall / 2), 0); bar.rotation.z = -angle; ring.add(bar);
}
renderer.setAnimationLoop(() => { ring.rotation.z += 0.002; renderer.render(scene, camera); });
</script>
```

With the server still running, open http://localhost:8000/ring.html.

**You should see** a turning ring with one bar for each word.
**Try this:** make the height follow pitch, and the colour follow the section.

### Lesson 9. Do not freeze the page

Lesson 7 freezes for a moment while Python works. The cure is a worker: a second thread that only gets messages.

- `src/brain.worker.js` starts Python and waits for questions.
- `src/brain.js` sends a question and returns a promise for the answer.
- `src/ears.js` runs Whisper in the same worker, so your page can do lesson 3 as well.

Copy the idea, not the files: move your Pyodide code into `worker.js`, start it with `new Worker('worker.js', { type: 'module' })`, and talk to it with `postMessage`.

### Lesson 10. Put it online

1. Put your folder in a GitHub repository.
2. Go to [vercel.com/new](https://vercel.com/new) and import it. Plain HTML needs no settings.
3. Every push to GitHub now updates the site.

You have built the core of this project.

## 9. From the lessons to this project

| Lesson | Here | What was added |
|---|---|---|
| 1, 2 | `voice.py` | Two passes to fit each speaker, five candidates a moment, cuts at quiet points |
| 3 | `speech.py`, `words.py`, `ears.js` | Runs in the browser, one part at a time, Hindi and Hinglish, repaired word times |
| 4 | `score.py`, `modes.py` | Four kinds of talk, eight sections, weights, Hindi in both scripts, spelling differences |
| 5 | `score.py`, `insights.py`, `brief.py` | Sixteen criteria with four checks each, delivery, likely questions, a next draft |
| 6, 7 | `brief.py`, `main.js` | The preview starts before a long talk is finished, and waits at the edge |
| 8 | `scene.js` | One drawing call for all words, colours, a spiral for long talks, touch |
| 9 | `brain.js`, `brain.worker.js` | Cancel, progress, error messages |
| 10 | `vercel.json`, `api/media.js`, `python.config.js` | Safety headers, a guarded download helper for links, offline use |

Two harder parts to read when you are ready:

- **Links.** A page may not read a video from another site. `api/media.js` fetches it on the server and passes it on. Such a helper can be abused, so it refuses private network addresses, wrong file types and other websites.
- **YouTube and similar sites** do not give out their files, and downloading breaks YouTube's terms. So `links.js` plays the video in the page and listens to the browser tab.

## 10. Change this project

**Make a check recognise more words.** Open `py/pitch/modes.py` and find the check. For example, "Names a real metric" has a list with `customers?` and `users?`. Add your word to the list, separated by `|`. Then run the tests.

**Change the advice.** The last text in each check is the advice. `SAY_IT` holds the sentence with blanks. A test fills the blanks and proves that the sentence really passes its check.

**Add a kind of talk.** You need all of these:

1. In `modes.py`: section names, word lists, four criteria with four checks each, and time shares, then a new entry in `MODES`.
2. In `modes.py`: entries in `SAY_IT`, `Q` and `ASKED` for the new criteria.
3. In `judge.py`: what 1, 3 and 5 look like for each new criterion, in `RUBRIC`.
4. In `index.html`: one more choice under "What is it?".
5. In `tests/test_pitch.py`: one good talk in `GOOD`.

**Change the colours.** They are at the top of `src/style.css`, one for each section.

## 11. When something breaks

```bash
npm test
```

This runs all analysis tests in Python. If one fails, you can debug it in plain Python, without a browser.

| What you see | Look here |
|---|---|
| A wrong section label | Print the votes in `tag`. Usually a word is missing from a list. |
| A check that should pass | Try the pattern alone: `from pitch.modes import NUM; NUM.test("thirty shops")` |
| "The analysis stopped unexpectedly" | Open the browser console. The full Python error is there. |
| Wrong pitch | `tests/praat_check.py` compares the tracker with Praat on your file. |
| The page works, but not offline | The first analysis must finish once while online. |

## 12. What it cannot do

Be honest about this when you show the project.

- **The scores are not proven.** Nobody has checked them against human judges. A 5 means "every item on the list was found", not "this will win". Use "Rate this talk" with real people. After eight talks the app shows how well it agrees with them.
- **It checks for facts, not for truth or good ideas.** A false number passes the "gives a number" check.
- **It misses "um".** The speech model cleans up speech, so real filler counts are higher.
- **Hindi was tested with computer voices**, not with many real speakers.
- **Tab listening** works only in Chrome and Edge on a computer.

The best next step for this project is not another feature. It is fifty real talks, each rated by three people.

## 13. A plan for learning it

| Session | Do this | You are done when |
|---|---|---|
| 1 | Sections 1 to 4 | The sample brief prints on your computer |
| 2 | Lessons 1 and 2 | You can explain why a voice has a pitch and a whisper does not |
| 3 | Lesson 3 | Your own words are in `words.json` |
| 4 | Lessons 4 and 5 | You added a section and a check of your own |
| 5 | Lessons 6 and 7 | Your page shows notes on your own video |
| 6 | Lesson 8 | The bars follow your pitch |
| 7 | Read `voice.py` and `score.py` | You can say what Viterbi does in both |
| 8 | Read `insights.py` and `brief.py` | You changed one piece of advice, and the tests pass |
| 9 | Lesson 9, then read `main.js` | Your page no longer freezes |
| 10 | Lesson 10 | A friend opened your link |

---

Every code block in section 8 was run before it was published here. The two web pages load Pyodide and three.js from a public address (jsDelivr). They were tested with local copies of the same files, because the test machine could not reach that address.
