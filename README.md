# Pitch Analyzer

Upload or record a startup pitch in English, Hindi or Hinglish. Get a 3D view of every word, section scores with quoted evidence, three fixes, and a study mode that checks the scores against human ratings.

Everything runs in the browser. There is no server, database, or upload.

    npm install && npm run dev     # develop
    npm test                       # unit tests
    python tests/praat_check.py x.wav   # compare the pitch tracker with real Praat (16 kHz mono WAV)

## What changed from the blueprint, and why

| Blueprint | Here | Why |
|---|---|---|
| FastAPI, Postgres, GPU | Browser only, installable web app | No hosting cost, no stored voices, runs on any platform |
| faster-whisper large-v3 | Whisper base, small, or Oriserve Hinglish (8-bit) | 76 MB instead of about 3 GB. Less accurate, so words are editable |
| Praat, fixed 75 to 500 Hz | JS tracker, range fitted to the speaker | A fixed range causes octave errors |
| Voice tags from thirds only | Thirds plus absolute range | Thirds alone give a monotone speaker "high" tags |
| LLM judge only | Fixed checklist, with Claude as an option | Repeatable and free by default |
| LLM quotes trusted | Quotes checked against the transcript | Invented evidence is dropped |

## Files

`prosody.js` voice, `work.js` speech-to-text, `analyze.js` sections and scores, `llm.js` Claude judge, `stats.js` study metrics, `scene.js` 3D, `main.js` interface, `store.js` saved pitches.

## Not validated yet

- The Hinglish model was tested on synthetic Hindi voices only, never on a real person. On a script it had not been tuned on, 9 of 10 sections were right.
- Section tagging passes only invented scripts. The blueprint asks for macro-F1 of 0.7 on 30 hand-tagged pitches.
- The time and pace guide is a set of sensible defaults, not research. It switches to your own best quarter after eight rated pitches.
- Hindi is written in Roman letters. The larger Whisper model that writes Devanagari took over 200 s for a 52 s pitch and used 2.2 GB of memory, so it was left out.
- One speaker is assumed. Mark a judge's lines as "Leave out".
- Claude scoring uses a model that needs 30-day data retention on the Anthropic account. If a request is refused, it falls back to another Claude model.
