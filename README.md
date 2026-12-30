# Pitch Analyzer

Paste a video link, upload a file or record yourself. The talk is analysed first, then plays back with notes at the moments that matter. You get three things to fix, scores with quoted proof, the questions you are likely to be asked, and a stronger next draft. Works in English, Hindi and Hinglish.

All analysis is written in Python and runs inside the browser.

**Live:** https://pitch-analyzer-one.vercel.app

**Want to understand it or build your own?** Read [GUIDE.md](GUIDE.md).

## What you get

- **A live preview with notes.** The video plays while checks light up and notes appear at the right second. Long talks start playing after the first part, while the rest is still being analysed.
- **The report in brief:** one headline, three actions in order of what they add to the score, each with the line it is about and a sentence to add, and one line to keep.
- **Scores for four kinds of talk:** startup pitch, sales pitch, interview answer, talk or video. Switch after analysis and it rescores at once.
- **"Say it again"** measures a new take of one line against the old one.
- **Timeline** of pitch and loudness, with the flat, rushed and strong stretches marked.
- **Your words:** how you open, seconds until the problem and the product, fillers and hedges, and which numbers you stressed.
- **Likely questions**, built from what you left out, and **a next draft** from your own lines with gaps marked.
- **Comparison** with your earlier talks, JSON export and print to PDF.
- **Optional second opinion from Claude** with your own API key. Only the transcript and voice tags are sent.

## Which links work

| Link | How it works | Where |
|---|---|---|
| Video or audio files, public Google Drive and Dropbox links, pages that publish their file | Downloaded through `api/media.js`, up to 300 MB | Any browser |
| YouTube, Vimeo, Loom, TikTok, Instagram, Facebook, X, LinkedIn, Dailymotion, Wistia | Plays in the page while the app listens to the tab, in real time | Chrome or Edge on a computer |
| Anything else you can play | Open it in another tab and share that tab | Chrome or Edge on a computer |

These sites do not hand out their video files, and downloading from YouTube breaks its terms, so the app listens instead. Phones, Safari and Firefox cannot capture tab sound. Upload the file there. Copy-protected video cannot be captured.

## Privacy

Speech recognition and voice analysis run in your browser. Files and recordings stay on your device. Links to video files pass through the server and are not stored. Analyse talks that are yours or that you may analyse.

## Limits

- Scores come from a fixed checklist and have **not** been checked against human judges. Use "Rate this talk" to collect ratings and see how well the scores agree.
- The speech model often leaves out "um" and "uh", so filler counts can be low.
- Section labels can be wrong. Change them in the transcript and everything updates.

## Run it

```bash
npm install
```

```bash
npm run dev
```

```bash
npm test
```

The first build downloads NumPy for the browser from PyPI and checks its checksum. The tests need Python 3.11 or newer with NumPy.

To use the analysis without the website:

```bash
pip install numpy faster-whisper
```

```bash
cd py && python3 -m pitch talk.wav
```

## How it is built

| File | Job |
|---|---|
| `py/pitch/voice.py` | Pitch and loudness tracker |
| `py/pitch/words.py`, `score.py`, `modes.py` | Sentences, section labels, scores and the checks for each kind of talk |
| `py/pitch/insights.py`, `brief.py` | Moments, words, numbers, questions, draft, the three actions and the live notes |
| `py/pitch/speech.py`, `judge.py`, `study.py` | The order of the steps, the optional Claude opinion, and agreement with human ratings |
| `src/brain.js`, `src/brain.worker.js`, `python.config.js` | Runs that Python in a browser worker with Pyodide |
| `src/ears.js` | The Whisper speech model, in ONNX Runtime. This compiled engine is the one part of the AI that is not Python |
| `src/main.js`, `report.js`, `scene.js` | The page, the report and the three.js ring |
| `src/links.js`, `api/media.js` | Link handling, tab listening and the guarded download relay |

The relay only returns audio and video, only answers this site, and refuses private network addresses at the moment of connecting. Deploy to Vercel with no settings.
