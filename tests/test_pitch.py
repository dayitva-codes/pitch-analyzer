"""Run with: python3 -m unittest discover -s tests   (needs only NumPy)"""
import asyncio
import json
import math
import pathlib
import re
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).parent.parent / "py"))
import numpy as np

from pitch import api, insights, judge, score, speech, study, voice, words
from pitch.modes import MODES, SAY_IT
from pitch.sample import sample
from pitch.score import GUIDE, SECTIONS, analyze, guide_from, tag


def tone(hz, seconds):
    t = np.arange(seconds * 16000) / 16000
    return (0.2 * sum(np.sin(2 * np.pi * hz * h * t) / h for h in range(1, 6))).astype(np.float32)


def say(text, gap=0.7):
    """Words at an even pace, with a pause after every sentence."""
    t, out = 0, []
    for w in text.split():
        out.append({"w": w, "s": t, "e": t + 0.3})
        t += 0.34 + (gap if w[-1] in ".?!" else 0)
    return out


def talk(text, mode="pitch"):
    ws = say(text)
    n = int(ws[-1]["e"] * 100) + 50
    return {"id": "x", "words": ws, "mode": mode, "f0": (150 + 25 * np.sin(np.arange(n) / 40)).astype(np.float32), "db": np.full(n, 60, np.float32)}


def points(r):
    return {s["name"]: s["score"] for s in r["scores"]}


GOOD = {
    "pitch": "Imagine losing a sale every hour. Shop owners waste two hours a day counting stock by hand. We built an app that counts stock from one photo. Unlike billing software it needs no scanner. Forty shops are paying customers, up from ten last month. We are raising fifty lakh rupees to reach five hundred shops by June.",
    "sales": "Thanks for your time today. Your team told me you lose six hours a week chasing invoices. That costs you about forty thousand rupees a month. Our software sends every reminder for you automatically. It cuts late payments by thirty percent. A customer like you, Mehta Traders, got paid eleven days faster in two months. Can we book a trial for your team on Tuesday?",
    "interview": "In my last job at a bakery chain our delivery app kept failing. We had three weeks before Diwali and orders were dropping. I was responsible for the fix. I decided to log every failure first, then I rewrote the payment step because it caused most of them. As a result failures dropped from nine percent to one percent. I learned to measure before changing code. That is why this role interests me, because your team works on reliability.",
    "talk": "What if you could remember every name you hear? The idea is simple: say the name back within ten seconds. This matters because names open doors. A study of two hundred students found that repeating a name doubled recall. For example, my friend Asha met thirty people in one evening and remembered twenty eight. So remember one thing: say it back. Try it with the next person you meet.",
}
VAGUE = "So um yeah I think we are kind of doing some things. Basically it is maybe going to be good. I guess people sort of like it. Hopefully it works out in the end somehow."

# Real output of the Hinglish speech model on synthetic Hindi voices, mistakes included. Its spelling differs from common usage (hamne, banaaya, chaahie).
HINGLISH = [
    [
        ("hook", "Pichhale saal mere uncle ke dukaan mein divaali par chaalis customer vaapas chale gae."),
        ("problem", "Chhote dukaandaaron ko har din stock ki problem hoti hai."),
        ("problem", "Hamne saath dukaandaaron se baat ki aur unmen se chaalis ne yahi bola."),
        ("solution", "Islie hamne ek app banaaya jo bill ki photo se bataata hai ki kal kya order karna hai."),
        ("market", "India mein aisi baarah million dukaanen hain aur yah market bahut bada hai."),
        ("traction", "Ab tak adtis dukaanen hamaare pain customer hain aur tin mahine pahle sirph northean."),
        ("model", "Hamaar mahine do sau rupe charge karte hain."),
        ("team", "Hamaari team mein ek engineer hai aur mainne chhah saal retail mein kaam kiya hai."),
        ("ask", "Hamen pachaas laakh rupe ki funding chaahie jisse ham do engineer hire karenge."),
    ],
    [
        ("hook", "Meri mummy rose tin ghante sirph paani ki taykar ka intazaar karti thi."),
        ("problem", "Shahar ke laakhon parivaaron ko garmi mein yahi pareshaani hoti hai."),
        ("problem", "Ek ghar har mahine aath sau rupe paani par barbaad karta hai."),
        ("solution", "Hamaara device tanki mein lagta hai aur phone par bataata hai ki paani kab khatm hoga."),
        ("solution", "Yah baaki sensor se aadha sakta hai."),
        ("market", "Bhaarat mein paanch karod ghar is market mein aate hain."),
        ("traction", "Pichhale chhah mahine mein do sau gharon ne ise kharida hai aur sales har mahine badh rahi hai."),
        ("model", "Ham ek device par tin sau rupe kamaate hain."),
        ("team", "Mera naam nahin hai aur Meri ko phaangadhanik das saal hardware banaaya hai."),
        ("ask", "Ham ek karod rupe ka nivesh chaahte hain taaki abhi saal tak das hazaar gharon tak pahunche."),
    ],
]


class Voice(unittest.TestCase):
    def test_pitch_is_right_within_one_percent(self):
        for hz in (95, 180, 290):
            f0 = voice.prosody(tone(hz, 2))["f0"]
            self.assertGreater((f0 > 0).sum(), 150)
            self.assertLess(abs(np.median(f0[f0 > 0]) - hz) / hz, 0.01)

    def test_silence_and_clipping(self):
        self.assertEqual((voice.prosody(np.zeros(32000))["f0"] > 0).sum(), 0)
        self.assertGreater(voice.prosody(np.ones(32000))["quality"]["clip"], 0.9)
        self.assertEqual(len(voice.prosody(np.zeros(100))["f0"]), 0)

    def test_long_audio_is_cut_at_quiet_points(self):
        db = np.full(7000, 60, np.float32)
        db[2000:2050] = db[4400:4450] = 20
        c = voice.chunks(db)
        self.assertAlmostEqual(c[0][1], 20.25, delta=0.4)
        self.assertEqual([b for _, b in c[:-1]], [a for a, _ in c[1:]])
        self.assertEqual(c[-1][1], 70)
        self.assertTrue(all(b - a <= 28.01 for a, b in c))


class Words(unittest.TestCase):
    def test_odd_times_are_repaired_and_marked(self):
        w = words.clean([{"w": "a", "s": 0, "e": 5}, {"w": "b", "s": 1, "e": 1}, {"w": " ", "s": 2, "e": 3}, {"w": "c", "s": 2, "e": 2.2}])
        self.assertEqual(len(w), 3)
        self.assertTrue(w[1]["odd"])
        self.assertTrue(all(x["e"] > x["s"] for x in w))
        self.assertLessEqual(w[0]["e"], w[1]["s"])

    def test_edges_leave_the_silence_and_stray_symbols_join_the_word_before(self):
        db = np.full(300, 30, np.float32)
        db[20:100] = db[180:260] = 65
        w = words.tidy([{"w": "40", "s": 0, "e": 1.2}, {"w": "%", "s": 1.2, "e": 1.4}, {"w": "margin.", "s": 1.4, "e": 2.9}], db)
        self.assertEqual([x["w"] for x in w], ["40%", "margin."])
        for got, want in zip((w[0]["s"], w[0]["e"], w[1]["s"], w[1]["e"]), (0.2, 1, 1.8, 2.6)):
            self.assertAlmostEqual(got, want, delta=0.02)

    def test_sentence_times_are_shared_between_words(self):
        w = words.spread("one two three four", 0, 2, np.full(300, 60, np.float32))
        self.assertEqual(len(w), 4)
        self.assertEqual([x["s"] for x in w], sorted(x["s"] for x in w))


class Scores(unittest.TestCase):
    def test_sample(self):
        r = analyze(sample())
        text = " ".join(u["text"] for u in r["units"])
        self.assertEqual(len(r["scores"]), 5)
        for s in r["scores"]:
            self.assertIn(s["score"], range(1, 6))
            for k in s["checks"]:
                self.assertTrue(not k["ok"] or not k["quote"] or k["quote"] in text)
        self.assertAlmostEqual(sum(r["share"].values()), 1)

    def test_specific_beats_vague(self):
        a = analyze(talk("Hello everyone. The problem is that things are difficult. We built a platform. People are interested. Thank you."))
        b = analyze(talk("Hello everyone. Farmers lose 20 percent of crops every year, we surveyed 80 of them. We built an app that predicts rain using phone sensors, 3 times faster than others. We have 400 paying customers, grew from 90 in 4 months. We are raising 2 crore to hire engineers and reach 5000 farmers in 12 months."))
        self.assertGreater(b["overall"], a["overall"] + 1)
        self.assertEqual((points(a)["Ask"], points(b)["Ask"]), (1, 5))

    def test_every_kind_of_talk(self):
        for mode, text in GOOD.items():
            with self.subTest(mode):
                good, bad = analyze(talk(text, mode)), analyze(talk(VAGUE, mode))
                content = lambda r: sum(v for k, v in points(r).items() if k != "Delivery") / 4
                self.assertEqual(list(points(good)), MODES[mode]["criteria"])
                self.assertGreaterEqual(content(good), 3.5)
                self.assertGreaterEqual(content(good) - content(bad), 1.5)
                self.assertGreaterEqual(len(bad["verbal"]), 6)
                self.assertLess(len(good["verbal"]), 2)
                self.assertGreaterEqual(len(bad["questions"]), 3)
                self.assertTrue(any("gap" in line for d in bad["draft"] for line in d["lines"]))
                self.assertLessEqual(set(good["share"]), set(MODES[mode]["labels"]))

    def test_hinglish_as_the_speech_model_spells_it(self):
        for lines in HINGLISH:
            r = analyze(talk(" ".join(t for _, t in lines)))
            self.assertEqual([u["section"] for u in r["units"]], [s for s, _ in lines])
            p = points(r)
            self.assertTrue(p["Problem"] >= 4 and p["Solution"] >= 3 and p["Traction"] >= 4 and p["Ask"] >= 4, p)

    def test_sections_on_two_invented_scripts(self):  # a smoke test, not validation
        scripts = [
            ["hook|Imagine waiting nine hours for a blood test.", "problem|Patients in small towns struggle with this every day.", "problem|Labs are far and reports get lost.", "solution|We built a kit that nurses use at home.", "solution|It sends results to the phone automatically.", "market|The diagnostics market in India is twelve billion dollars.", "traction|We ran pilots in three clinics and 210 patients signed up.", "model|We charge 150 rupees per test with a 40 percent margin.", "team|Our team has two doctors and an engineer.", "ask|We are raising 80 lakh to reach 50 clinics."],
            ["hook|Aapne kabhi bus ke liye ek ghanta wait kiya hai?", "problem|College students har din is dikkat se pareshan hain.", "solution|Humne ek app banaya jo live location batata hai.", "solution|Driver ko kuch nahi karna padta.", "market|Yeh market paanch hazaar crore ka hai.", "traction|Abhi tak do hazaar students isko use karte hain.", "model|Hum college se per month subscription lete hain.", "team|Meri team mein teen engineers hain.", "ask|Humein bees lakh ki funding chahiye."],
        ]
        pairs = []
        for s in scripts:
            got = tag([{"text": line.split("|")[1]} for line in s])
            pairs += [(line.split("|")[0], u["section"]) for line, u in zip(s, got)]
        f1 = []
        for s in SECTIONS[:8]:
            hit = sum(a == b == s for a, b in pairs)
            f1.append(2 * hit / (2 * hit + sum(a != b and s in (a, b) for a, b in pairs) or 1))
        self.assertGreaterEqual(sum(f1) / 8, 0.7)

    def test_skipped_lines_leave_the_scores(self):
        d = sample()
        units = analyze(d)["units"]
        for i in (13, 14, 15):
            units[i]["section"] = "skip"
        self.assertEqual(points(analyze({**d, "units": units}))["Ask"], 1)

    def test_guide_switches_after_eight_ratings(self):
        s = api.short(analyze(sample()))
        rated = [{"human": 1 + i / 2, "sum": s} for i in range(8)]
        self.assertIs(guide_from(rated[1:]), GUIDE)
        self.assertIn("2 best", guide_from(rated)["source"])


class Brief(unittest.TestCase):
    def test_three_actions_with_the_largest_gain_first(self):
        r = analyze(sample())
        b = r["brief"]
        gains = [a["gain"] for a in b["do"]]
        self.assertEqual(len(gains), 3)
        self.assertEqual(gains, sorted(gains, reverse=True))
        self.assertAlmostEqual(b["could"], r["overall"] + sum(gains))
        self.assertIn(b["keep"]["quote"], [u["text"] for u in r["units"]])

    def test_suggested_sentences_really_pass_their_checks(self):
        """Fill every blank, add the lines to a vague talk in the right section, and the checklist must agree."""
        fill = {"number": "40", "period": "month", "week": "week", "week, month or year": "month", "day": "Tuesday", "people or orders": "people", "before": "9", "after": "2"}
        for mode, m in MODES.items():
            for name, lines in SAY_IT.items():
                if name not in m["checks"]:
                    continue
                with self.subTest(f"{mode} {name}"):
                    units = [{"text": "Hello everyone.", "section": "hook"}]
                    lines_in = {"Gives your background": "team"}  # this one belongs in another section
                    where = [lines_in.get(row[0], m["at"][name]) for row in m["checks"][name]]
                    units += [{"text": re.sub(r"\[([^\]]+)\]", lambda x: fill.get(x[1], x[1]), line), "section": s} for s, line in zip(where, lines) if line]
                    units.insert(-1, {"text": "and so on " * 20, "section": "other"})  # time passes before the last line
                    ws = say(" ".join(u["text"] for u in units))
                    for u in units:
                        u["words"], ws = ws[: len(u["text"].split())], ws[len(u["text"].split()) :]
                    n = int(units[-1]["words"][-1]["e"] * 100) + 50
                    r = analyze({"words": [w for u in units for w in u["words"]], "units": units, "mode": mode, "f0": np.full(n, 150, np.float32), "db": np.full(n, 60, np.float32)})
                    checks = next(s["checks"] for s in r["scores"] if s["name"] == name)
                    self.assertEqual([k["label"] for k, line in zip(checks, lines) if line and not k["ok"]], [])

    def test_notes_are_spaced_ordered_and_inside_the_talk(self):
        for r in [analyze(sample()), *(analyze(talk(t, m)) for m, t in GOOD.items()), analyze(talk(VAGUE))]:
            t = [c["t"] for c in r["cues"]]
            self.assertGreaterEqual(len(t), 2)
            self.assertTrue(all(b - a > 1.5 for a, b in zip(t, t[1:])))
            self.assertTrue(0 <= t[0] and t[-1] <= r["units"][-1]["words"][-1]["e"])


class Details(unittest.TestCase):
    def test_number_phrases_read_cleanly(self):
        for mode, text in GOOD.items():
            r = analyze(talk(text, mode))
            self.assertTrue(r["numbers"])
            for n in r["numbers"]:
                self.assertNotRegex(n["text"], r"(?i)( and| in| of| to|,|\.)$")

    def test_a_talk_compared_with_itself_shows_no_change(self):
        s = api.short(analyze(sample()))
        rows = insights.compare(s, s)
        self.assertGreater(len(rows), 5)
        self.assertTrue(all(abs(x["up"]) < 1e-9 for x in rows))

    def test_research_measures_match_known_values(self):
        self.assertAlmostEqual(study.spearman([1, 2, 3, 4], [10, 20, 30, 40]), 1)
        self.assertAlmostEqual(study.spearman([1, 2, 3], [3, 2, 1]), -1)
        self.assertEqual(study.ndcg([3, 2, 1], [5, 3, 1]), 1)
        self.assertEqual(study.alpha([[1, 1], [5, 5], [3, 3]]), 1)
        self.assertLess(study.alpha([[1, 5], [5, 1], [2, 4]]), 0)
        lo, hi = study.bootstrap(study.spearman, [1, 2, 3, 4, 5, 6], [1, 3, 2, 4, 6, 5])
        self.assertTrue(lo <= hi <= 1 + 1e-9)


class Door(unittest.TestCase):
    """What the page calls."""

    def ask(self, name, link=None, **a):
        text, arrays = api.pack(a)
        out, arrays = api.pack(asyncio.run(api.run(name, api.unpack(text, arrays), link)))
        return api.unpack(out, arrays)

    def test_report_survives_the_trip_and_an_edit(self):
        r = self.ask("report", rec={"id": "demo"})
        rec = {"id": "demo", "units": [{k: u[k] for k in ("words", "text", "section")} for u in r["units"]]}
        again = self.ask("report", rec=rec)
        self.assertAlmostEqual(again["overall"], r["overall"])
        edited = self.ask("report", rec=rec, change={"unit": 1, "text": "Um, his shelves were basically empty."})
        self.assertEqual([v["text"] for v in edited["verbal"][:2]], ["um", "basically"])
        self.assertEqual(json.loads(self.ask("export", recs=[rec]))["pitches"][0]["report"]["overall"], again["overall"])

    def test_damaged_talks_do_not_hide_the_others(self):
        good = talk(GOOD["pitch"])
        self.assertEqual([bool(x) for x in self.ask("sums", recs=[good, {"words": []}])], [True, False])

    def test_listening_part_by_part(self):
        """A stand-in speech engine: the order of the steps, the growing preview, and the final words."""
        steps = []

        class Page:
            def tell(self, step, data):
                steps.append((step, data))

            async def hear(self, first, last, how):
                n = (last - first) // 8000
                return json.dumps([{"text": f" word{i}{'.' if i % 9 == 8 else ''}", "timestamp": [i * 0.5, i * 0.5 + 0.4]} for i in range(n)])

        x = np.concatenate([tone(150, 25), tone(170, 25)])
        x[(np.arange(len(x)) // 800) % 10 < 2] *= 0.01  # a short gap twice a second, as in speech
        out = self.ask("listen", Page(), pcm=x, mode="talk")
        self.assertEqual(steps[0][0], "voice")
        first, *_, second = [d for s, d in steps if s == "words"]
        self.assertIsNone(first["report"])
        self.assertGreater(second["until"], 20)
        self.assertEqual(second["done"], second["total"] - 1)
        self.assertLessEqual(second["report"]["units"][-1]["words"][-1]["e"], second["until"] + 0.01)
        self.assertGreater(len(out["words"]), second["count"])

    def test_no_speech_is_explained(self):
        class Page:
            tell = hear = staticmethod(lambda *a: None)

        with self.assertRaisesRegex(ValueError, "No clear speech"):
            self.ask("listen", Page(), pcm=np.zeros(160000, np.float32), mode="pitch")

    def test_claude_scores_use_the_middle_run_and_real_quotes(self):
        class Page:
            calls = []

            def tell(self, *a):
                pass

            async def send(self, request):
                self.calls.append(request)
                if "Coach the speaker" in request["messages"][0]["content"]:
                    return {"stop": "end_turn", "text": json.dumps({"questions": [], "rewrite": "x"})}
                n = [1, 4, 5][len(self.calls) % 3]
                return {"stop": "end_turn", "text": json.dumps({"score": n, "evidence": ["thirty eight shops are paying", "never said this"], "missing": "m", "tip": "t"})}

        out = self.ask("judge", Page(), rec={"id": "demo"})
        self.assertEqual(len(Page.calls), 16)
        self.assertEqual(out["Problem"]["score"], 4)
        self.assertEqual([q["quote"] for q in out["Problem"]["quotes"]], ["thirty eight shops are paying"])
        r = self.ask("report", rec={"id": "demo", "llm": out})
        self.assertEqual(r["scores"][0]["score"], 4)
        self.assertEqual(r["brief"]["do"][0]["text"], "t")

    def test_page_data_is_plain_json(self):
        p = json.loads(api.page())
        self.assertEqual(set(p["modes"]), set(MODES))
        self.assertTrue(p["report"]["cues"])


if __name__ == "__main__":
    unittest.main()
