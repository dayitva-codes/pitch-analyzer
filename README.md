# Pitch Analyzer

Paste a video link, upload a file or record yourself. See every word as a ring of light, get scores with quoted proof, the questions you are likely to be asked, and a stronger next draft. Works in English, Hindi and Hinglish.

**Live:** https://pitch-analyzer-one.vercel.app

## What you get

- **Scores for four kinds of talk:** startup pitch, sales pitch, interview answer, talk or video. Switch after analysis and it rescores at once.
- **Three things to fix first**, each with the line it is about and a "Say it again" button that measures your new take against the old one.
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

## How it is built

| File | Job |
|---|---|
| `src/work.js` | Whisper in a worker, one chunk at a time |
| `src/prosody.js` | Pitch and loudness tracker |
| `src/analyze.js`, `src/modes.js` | Section labels, scores and the checks for each kind of talk |
| `src/insights.js` | Moments, words, numbers, questions, draft and comparison |
| `src/scene.js` | The ring, drawn with three.js |
| `src/links.js`, `api/media.js` | Link handling, tab listening and the guarded download relay |

The relay only returns audio and video, only answers this site, and refuses private network addresses at the moment of connecting. Deploy to Vercel with no settings.
