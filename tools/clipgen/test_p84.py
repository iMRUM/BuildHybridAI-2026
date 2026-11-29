"""Offline tests for the P84 long demo clip tools.  python3 -m unittest tools/clipgen/test_p84.py"""
import base64, json, os, re, subprocess, sys, tempfile, time, unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
os.environ.setdefault("CLIPGEN_POLL_S", "0")
import p84_prompts as pr  # noqa: E402
import p84_long as lg  # noqa: E402

BANNED = re.compile(r"\b(text|captions?|logos?|child|children|kids?|subtitles?)\b", re.I)


def testsrc(path: Path, sec: float, audio: bool = True) -> Path:
    args = ["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"testsrc=size=160x90:rate=24:duration={sec}"]
    if audio:
        args += ["-f", "lavfi", "-i", f"sine=frequency=440:duration={sec}", "-c:a", "aac"]
    subprocess.run(args + ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-shortest", str(path)], check=True)
    return path


class FakeVx:
    """Veo stand-in: text-to-video gives 8 s; an extend gives back the input plus 7 s (as the spike showed)."""

    def __init__(self, work: Path, fail_extend_at: int = 0):
        self.work, self.calls, self.fail_extend_at, self.n_ext = work, [], fail_extend_at, 0
        self.pending = None

    def call(self, endpoint, body, model=None):
        self.calls.append((endpoint, body))
        if endpoint == "predictLongRunning":
            inst = body["instances"][0]
            if "video" in inst:
                self.n_ext += 1
                if self.fail_extend_at and self.n_ext >= self.fail_extend_at:
                    self.pending = {"done": True, "error": {"message": "boom"}}
                    return {"name": "op"}
                src = self.work / "fx_in.mp4"
                src.write_bytes(base64.b64decode(inst["video"]["bytesBase64Encoded"]))
                add = testsrc(self.work / "fx_add.mp4", 7)
                out = self.work / "fx_out.mp4"
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-i", str(add), "-filter_complex",
                                "[0:v][0:a][1:v][1:a]concat=n=2:v=1:a=1[v][a]", "-map", "[v]", "-map", "[a]",
                                "-c:v", "libx264", "-c:a", "aac", str(out)], check=True)
            else:
                out = testsrc(self.work / "fx_base.mp4", 8)
            self.pending = {"done": True, "response": {"videos": [{"bytesBase64Encoded": base64.b64encode(out.read_bytes()).decode()}]}}
            return {"name": "op"}
        return self.pending


class Prompts(unittest.TestCase):
    def test_eight_scenarios(self):
        self.assertEqual(set(pr.SCENARIOS), {"fire", "cat", "fall", "baby", "lab", "classroom", "hillside", "creek"})

    def test_every_scenario_has_3_variants(self):
        for sid, s in pr.SCENARIOS.items():
            self.assertGreaterEqual(len(s["variants"]), 3, sid)
            ids = [v["id"] for v in s["variants"]]
            self.assertEqual(len(ids), len(set(ids)), sid)

    def test_event_starts_by_segment_3(self):
        for sid, s in pr.SCENARIOS.items():
            for v in s["variants"]:
                idx = [i for i, seg in enumerate(v["segments"]) if re.search(s["event"], seg, re.I)]
                self.assertTrue(idx and idx[0] <= 2, f"{sid}/{v['id']}")
                self.assertGreaterEqual(len(v["segments"]), 3, f"{sid}/{v['id']}")

    def test_no_text_terms(self):
        for sid, s in pr.SCENARIOS.items():
            for v in s["variants"]:
                for seg in v["segments"]:
                    self.assertIsNone(BANNED.search(seg), f"{sid}/{v['id']}: {seg}")

    def test_fire_has_nobody(self):
        for v in pr.SCENARIOS["fire"]["variants"]:
            for seg in v["segments"]:
                self.assertIn("Nobody is in the room", seg, v["id"])

    def test_cameras_and_rules(self):
        cams = {s["camera"] for s in pr.SCENARIOS.values()}
        self.assertEqual(len(cams), 8)
        for s in pr.SCENARIOS.values():
            self.assertTrue(s["rule"] and s["room"] and s["title"])
        self.assertTrue(pr.SCENARIOS["baby"]["audio"])


class Long(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.scn = pr.SCENARIOS["fire"]
        self.var = self.scn["variants"][0]

    def test_extends_for_target(self):
        self.assertEqual(lg.extends_for(64), 8)
        self.assertEqual(lg.extends_for(8), 0)
        self.assertEqual(lg.extends_for(20), 2)

    def test_new_tail_is_only_the_added_seconds(self):
        ext = testsrc(self.tmp / "ext.mp4", 15)  # an 8 s input plus 7 s
        dest = self.tmp / "tail.mp4"
        lg.new_tail(ext, 8.0, dest)
        self.assertAlmostEqual(lg.duration(dest), 7.0, delta=0.2)

    def test_join_once(self):
        parts = [testsrc(self.tmp / f"p{i}.mp4", s) for i, s in enumerate((8, 7, 7))]
        dest = self.tmp / "joined.mp4"
        lg.join(parts, dest, self.tmp)
        self.assertAlmostEqual(lg.duration(dest), 22.0, delta=0.3)

    def test_build_reaches_target(self):
        vx = FakeVx(self.tmp)
        out = lg.build("fire", self.var, 22, self.tmp / "root", vx, seed=7)
        self.assertIsNotNone(out)
        self.assertTrue(out.is_file() and out.parent == self.tmp / "root" / "final" / "fire")
        self.assertAlmostEqual(lg.duration(out), 22.0, delta=0.5)
        ext_calls = [b for e, b in vx.calls if e == "predictLongRunning" and "video" in b["instances"][0]]
        self.assertEqual(len(ext_calls), 2)
        self.assertEqual(ext_calls[0]["instances"][0]["prompt"], lg.segment_prompts(self.var["segments"], 2)[1])

    def test_short_target_starts_with_the_event(self):
        # 15 s = base + 1 extend: the base already shows the event starting (from the full camera style), the
        # extend shows it grown, so the event fills most of the clip (gate: "the last third").
        self.assertEqual(lg.segment_prompts(self.var["segments"], 1),
                         [pr.STYLE + self.var["segments"][1][len(pr.SAME):], self.var["segments"][2]])
        self.assertEqual(lg.segment_prompts(self.var["segments"], 8)[:2], self.var["segments"][:2])
        self.assertEqual(len(lg.segment_prompts(self.var["segments"], 8)), 9)

    def test_atomic_on_failure(self):
        vx = FakeVx(self.tmp, fail_extend_at=1)
        out = lg.build("fire", self.var, 22, self.tmp / "root", vx, seed=7)
        self.assertIsNone(out)
        self.assertFalse(any((self.tmp / "root" / "final").rglob("*.mp4")))

    def test_audio_scenario_writes_m4a(self):
        vx = FakeVx(self.tmp)
        out = lg.build("baby", pr.SCENARIOS["baby"]["variants"][0], 15, self.tmp / "root", vx, seed=3)
        self.assertEqual(out.suffix, ".m4a")
        self.assertTrue(out.is_file())


import p84_gate as gt  # noqa: E402
import p84_publish as pb  # noqa: E402
sys.path.insert(0, str(HERE / "pi"))
import p84_autogen as ag  # noqa: E402


class FakeGemini:
    def __init__(self, reply=None, error=None):
        self.reply, self.error, self.bodies = reply, error, []

    def call(self, endpoint, body, model=None):
        self.bodies.append(body)
        if self.error:
            return {"error": {"message": self.error}}
        return {"candidates": [{"content": {"parts": [{"text": self.reply}]}}]}


class Gate(unittest.TestCase):
    def setUp(self):
        self.clip = testsrc(Path(tempfile.mkdtemp()) / "c.mp4", 2)

    def test_gate_parses_pass(self):
        r = gt.gate(self.clip, "fire", FakeGemini(json.dumps({"realism": 4, "event": True, "static": True, "why": "ok"})))
        self.assertEqual((r["pass"], r["realism"], r["event"]), (True, 4, True))

    def test_gate_low_realism_fails(self):
        r = gt.gate(self.clip, "fire", FakeGemini(json.dumps({"realism": 2, "event": True, "why": "morphing"})))
        self.assertFalse(r["pass"])

    def test_gate_bar_is_the_approved_cat_clip(self):
        # owner, 2026-11-29: realism 3 or more (the approved Veo cat clip scored 3; real footage 5)
        r = gt.gate(self.clip, "fire", FakeGemini(json.dumps({"realism": 3, "event": True, "static": True, "why": "slight morph"})))
        self.assertTrue(r["pass"])

    def test_gate_moving_camera_fails(self):
        # owner, 2026-11-29: the fall clips' camera followed the person; a fixed home camera never moves
        r = gt.gate(self.clip, "fall", FakeGemini(json.dumps({"realism": 4, "event": True, "static": False, "why": "pans"})))
        self.assertEqual((r["pass"], r["static"]), (False, False))

    def test_gate_prompt_asks_about_camera_motion(self):
        self.assertIn("static", gt.prompt_for("fall", False))
        self.assertIn("follows", gt.prompt_for("fall", False))

    def test_gate_no_event_fails(self):
        r = gt.gate(self.clip, "creek", FakeGemini(json.dumps({"realism": 5, "event": False, "why": "no flood"})))
        self.assertFalse(r["pass"])

    def test_gate_accepts_a_one_item_list(self):
        # seen on the Pi 2026-11-29: Gemini sometimes wraps the object in a list
        r = gt.gate(self.clip, "fire", FakeGemini(json.dumps([{"realism": 5, "event": True, "static": True, "why": "ok"}])))
        self.assertTrue(r["pass"])
        self.assertEqual(r["error"], "")

    def test_gate_bad_json_fails_closed(self):
        r = gt.gate(self.clip, "fire", FakeGemini("not json"))
        self.assertFalse(r["pass"])
        self.assertTrue(r["error"])

    def test_gate_api_error_is_marked(self):
        r = gt.gate(self.clip, "fire", FakeGemini(error="429"))
        self.assertFalse(r["pass"])
        self.assertTrue(r["error"])

    def test_gate_prompt_includes_rule_text_and_preconditions(self):
        g = FakeGemini(json.dumps({"realism": 5, "event": True, "why": ""}))
        gt.gate(self.clip, "fire", g)
        text = g.bodies[0]["contents"][0]["parts"][0]["text"]
        self.assertIn(pr.SCENARIOS["fire"]["rule"], text)
        self.assertIn("Nobody is in the room", text)
        self.assertEqual(g.bodies[0]["contents"][0]["parts"][1]["inlineData"]["mimeType"], "video/mp4")

    def test_audio_clip_sent_as_audio(self):
        m4a = self.clip.with_suffix(".m4a")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(self.clip), "-vn", "-c:a", "aac", str(m4a)], check=True)
        g = FakeGemini(json.dumps({"realism": 5, "event": True, "why": ""}))
        gt.gate(m4a, "baby", g)
        self.assertEqual(g.bodies[0]["contents"][0]["parts"][1]["inlineData"]["mimeType"], "audio/mp4")


FAKE_GCLOUD = r"""#!/usr/bin/env python3
import os, shutil, sys
from pathlib import Path
store = Path(os.environ["FAKE_STORE"]); log = store / "calls.log"
args = [a for a in sys.argv[1:] if not a.startswith("--configuration")]
with open(log, "a") as f: f.write(" ".join(sys.argv[1:]) + "\n")
def obj(u): return store / u.replace("gs://", "").replace("/", "__")
if args[:2] == ["storage", "cat"]:
    o = obj(args[2])
    if not o.exists(): sys.stderr.write("matched no objects"); sys.exit(1)
    sys.stdout.write(o.read_text()); sys.exit(0)
if args[:2] == ["storage", "cp"]:
    pos = [a for a in args[2:] if not a.startswith("--")]
    shutil.copy(pos[0], obj(pos[1])); sys.exit(0)
if args[:2] == ["storage", "rm"]:
    o = obj(args[2]); o.exists() and o.unlink(); sys.exit(0)
sys.exit(9)
"""


class Publish(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        g = self.tmp / "gcloud"
        g.write_text(FAKE_GCLOUD)
        g.chmod(0o755)
        os.environ.update(P84_GCLOUD=str(g), FAKE_STORE=str(self.tmp), P84_NOW="2026-11-30T12:00:00-08:00")
        self.clip = testsrc(self.tmp / "candle-curtain-7.mp4", 1)

    def manifest(self):
        return json.loads((self.tmp / "hearthguard-2026.firebasestorage.app__demo-clips__manifest.json").read_text())

    def test_publish_merges_manifest(self):
        pb.publish(self.clip, "fire", "Candle curtain", 64)
        c2 = testsrc(self.tmp / "pan-kitchenette-7.mp4", 1)
        pb.publish(c2, "fire", "Pan kitchenette", 64)
        m = self.manifest()
        self.assertEqual(m["version"], 1)
        self.assertTrue(m["updated"])
        self.assertEqual([e["file"] for e in m["scenarios"]["fire"]], ["fire/candle-curtain-7.mp4", "fire/pan-kitchenette-7.mp4"])
        self.assertTrue((self.tmp / "hearthguard-2026.firebasestorage.app__demo-clips__fire__candle-curtain-7.mp4").exists())

    def test_manifest_no_cache(self):
        pb.publish(self.clip, "fire", "Candle curtain", 64)
        calls = (self.tmp / "calls.log").read_text()
        line = [l for l in calls.splitlines() if "manifest.json" in l and l.startswith("storage cp")][0]
        self.assertIn("--cache-control=no-cache", line)

    def test_publish_idempotent(self):
        pb.publish(self.clip, "fire", "Candle curtain", 64)
        pb.publish(self.clip, "fire", "Candle curtain", 64)
        self.assertEqual(len(self.manifest()["scenarios"]["fire"]), 1)

    def test_remove_drops_entry(self):
        pb.publish(self.clip, "fire", "Candle curtain", 64)
        pb.remove("fire/candle-curtain-7.mp4")
        self.assertEqual(self.manifest()["scenarios"]["fire"], [])

    def test_refuses_after_freeze(self):
        os.environ["P84_NOW"] = "2026-11-30T22:00:01Z"
        with self.assertRaises(SystemExit) as e:
            pb.publish(self.clip, "fire", "Candle curtain", 64)
        self.assertEqual(e.exception.code, 3)
        self.assertFalse((self.tmp / "calls.log").exists())

    def test_only_demo_clips_prefix(self):
        with self.assertRaises(SystemExit):
            pb.remove("../households/x/snap.jpg")
        with self.assertRaises(SystemExit):
            pb.publish(self.clip, "../households", "x", 1)


class Runner(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())

    def touch(self, d, scenario, name):
        p = self.root / d / scenario / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(b"x")

    def test_round_robin_fewest_first(self):
        for s in pr.SCENARIOS:
            if s != "creek":
                self.touch("final", s, "a-84.mp4")
        sc, var, seed = ag.pick_next(self.root, set())
        self.assertEqual(sc, "creek")

    def test_hard_scenario_waits_until_the_others_reach_the_goal(self):
        # 2026-11-29: fewest-first spent ~140 attempts on fall (0 kept) while fire and hillside sat idle
        for i in range(20):
            self.touch("rejected", "fall", f"x-{i}.mp4")
        for s in pr.SCENARIOS:
            if s not in ("fall", "lab"):
                for n in "abc":
                    self.touch("final", s, f"{n}-84.mp4")
        self.touch("final", "lab", "a-84.mp4")
        self.assertEqual(ag.pick_next(self.root, set())[0], "lab")
        for n in "bc":
            self.touch("final", "lab", f"{n}-84.mp4")
        self.assertEqual(ag.pick_next(self.root, set())[0], "fall")

    def held_result(self, realism=2, event=True):
        return {"pass": False, "realism": realism, "event": event, "why": "slight morph", "error": ""}

    def test_near_miss_fall_is_held_for_review(self):
        # owner 2026-11-29: fall and cat pass at realism 2 with the event shown, after the owner keeps them
        self.touch("staged", "fall", "rug-trip-90.mp4")
        clip = self.root / "staged" / "fall" / "rug-trip-90.mp4"
        dest = ag.settle(self.root, "fall", clip, self.held_result(), publish=lambda *a: self.fail("must not publish"))
        self.assertEqual(dest, self.root / "review" / "clips" / "fall" / "rug-trip-90.mp4")
        q = json.loads((self.root / "review" / "queue.json").read_text())["clips"]
        self.assertEqual([(c["id"], c["file"], c["kind"], c["batch"]) for c in q],
                         [("fall-rug-trip-90", "fall/rug-trip-90.mp4", "video", "fall")])

    def test_moving_camera_near_miss_is_rejected(self):
        self.touch("staged", "fall", "x-90.mp4")
        res = {**self.held_result(), "static": False}
        dest = ag.settle(self.root, "fall", self.root / "staged" / "fall" / "x-90.mp4", res, publish=lambda *a: None)
        self.assertEqual(dest.parent, self.root / "rejected" / "fall")

    def test_fall_prompts_pin_the_camera(self):
        for v in pr.SCENARIOS["fall"]["variants"]:
            for seg in v["segments"]:
                self.assertIn("does not move or follow", seg)
                self.assertNotIn("toward the camera", seg)
        self.assertIn("tracking shot", pr.NEGATIVE)

    def test_near_miss_elsewhere_or_without_the_event_is_rejected(self):
        for sc, res in (("fire", self.held_result()), ("fall", self.held_result(event=False)), ("cat", self.held_result(realism=1))):
            self.touch("staged", sc, "x-90.mp4")
            dest = ag.settle(self.root, sc, self.root / "staged" / sc / "x-90.mp4", res, publish=lambda *a: None)
            self.assertEqual(dest.parent, self.root / "rejected" / sc)

    def review(self, verdicts):
        (self.root / "review" / "review.json").write_text(json.dumps(
            {i: {"verdict": v, "note": "", "labels": {i.split("-")[0]: True}} for i, v in verdicts.items()}))

    def test_kept_review_is_published_and_others_rejected(self):
        for name in ("a-90.mp4", "b-90.mp4", "c-90.mp4"):
            self.touch("staged", "fall", name)
            ag.settle(self.root, "fall", self.root / "staged" / "fall" / name, self.held_result(), publish=lambda *a: None)
        self.review({"fall-a-90": "keep", "fall-b-90": "unusable"})
        seen = []
        ag.apply_reviews(self.root, publish=lambda *a: seen.append(a))
        self.assertEqual([a[1] for a in seen], ["fall"])
        self.assertTrue((self.root / "final" / "fall" / "a-90.mp4").exists())
        self.assertTrue((self.root / "rejected" / "fall" / "b-90.mp4").exists())
        self.assertTrue((self.root / "final" / ".arrived").exists())
        q = json.loads((self.root / "review" / "queue.json").read_text())["clips"]
        self.assertEqual([c["id"] for c in q], ["fall-c-90"])

    def test_reviews_apply_in_one_worker_at_a_time(self):
        # 2026-11-29 on the Pi: two workers applied the same verdicts and the second failed on moved files
        self.touch("staged", "cat", "a-90.mp4")
        ag.settle(self.root, "cat", self.root / "staged" / "cat" / "a-90.mp4", self.held_result(), publish=lambda *a: None)
        self.review({"cat-a-90": "keep"})
        with ag.REVIEW_LOCK:
            ag.apply_reviews(self.root, publish=lambda *a: self.fail("another worker is applying"))
        self.assertTrue((self.root / "review" / "clips" / "cat" / "a-90.mp4").exists())

    def test_failed_publish_keeps_the_clip_held(self):
        self.touch("staged", "cat", "a-90.mp4")
        ag.settle(self.root, "cat", self.root / "staged" / "cat" / "a-90.mp4", self.held_result(), publish=lambda *a: None)
        self.review({"cat-a-90": "keep"})
        def boom(*a):
            raise SystemExit(3)
        ag.apply_reviews(self.root, publish=boom)
        self.assertTrue((self.root / "review" / "clips" / "cat" / "a-90.mp4").exists())

    def test_held_counts_toward_the_goal_and_as_used(self):
        for s in pr.SCENARIOS:
            for n in "abc":
                (self.touch("review", "clips/fall", f"{n}-84.mp4") if s == "fall" else self.touch("final", s, f"{n}-84.mp4"))
        v0 = pr.SCENARIOS["fall"]["variants"][0]["id"]
        self.touch("review", "clips/fall", f"{v0}-84.mp4")
        sc, var, seed = ag.pick_next(self.root, set())
        self.assertEqual(sc, "fire")  # every scenario is at the goal: first in order, fall is not preferred
        for s in pr.SCENARIOS:
            if s != "fall":
                for n in "defg":
                    self.touch("final", s, f"{n}-84.mp4")
        sc, var, seed = ag.pick_next(self.root, set())
        self.assertEqual(sc, "fall")
        self.assertNotEqual((var["id"], seed), (v0, 84))

    def test_hold_from_rejected_moves_the_newest_near_misses(self):
        for i, (r, e) in enumerate(((2, True), (2, True), (1, True), (2, False), (2, True))):
            self.touch("rejected", "fall", f"x-{i}.mp4")
            p = self.root / "rejected" / "fall" / f"x-{i}.mp4"
            (p.parent / f"{p.name}.json").write_text(json.dumps(self.held_result(r, e)))
            os.utime(p, (1000 + i, 1000 + i))
        moved = ag.hold_from_rejected(self.root, "fall", 2)
        self.assertEqual(sorted(p.name for p in moved), ["x-1.mp4", "x-4.mp4"])
        self.assertTrue((self.root / "review" / "clips" / "fall" / "x-4.mp4.json").exists())
        self.assertFalse((self.root / "rejected" / "fall" / "x-4.mp4").exists())

    def test_failed_builds_count_as_attempts(self):
        for i in range(20):
            self.touch("rejected", "baby", f"x-{i}.failed")
        for s in pr.SCENARIOS:
            if s != "baby":
                self.touch("final", s, "a-84.mp4")
        self.assertNotEqual(ag.pick_next(self.root, set())[0], "baby")

    def test_skips_used_variant_seed_and_in_progress(self):
        v0 = pr.SCENARIOS["creek"]["variants"][0]["id"]
        for s in pr.SCENARIOS:
            if s != "creek":
                self.touch("final", s, "a-84.mp4"); self.touch("final", s, "b-84.mp4")
        self.touch("rejected", "creek", f"{v0}-84.mp4")
        sc, var, seed = ag.pick_next(self.root, {("creek", pr.SCENARIOS["creek"]["variants"][1]["id"], 84)})
        self.assertEqual((sc, var["id"], seed), ("creek", pr.SCENARIOS["creek"]["variants"][2]["id"], 84))

    def test_rejected_goes_to_rejected_dir(self):
        self.touch("staged", "fire", "x-84.mp4")
        clip = self.root / "staged" / "fire" / "x-84.mp4"
        dest = ag.settle(self.root, "fire", clip, {"pass": False, "realism": 2, "event": True, "why": "morph", "error": ""}, publish=lambda *a: None)
        self.assertEqual(dest, self.root / "rejected" / "fire" / "x-84.mp4")
        self.assertTrue(dest.exists() and not clip.exists())
        self.assertIn("morph", (self.root / "rejected" / "fire" / "x-84.mp4.json").read_text())
        # systemd PathChanged= watches only the top folder, so settle touches a marker there
        self.assertTrue((self.root / "rejected" / ".arrived").exists())

    def test_passed_is_published_then_final(self):
        self.touch("staged", "fire", "x-84.mp4")
        clip = self.root / "staged" / "fire" / "x-84.mp4"
        seen = []
        dest = ag.settle(self.root, "fire", clip, {"pass": True, "realism": 5, "event": True, "why": "", "error": ""},
                         publish=lambda *a: seen.append(a))
        self.assertEqual(dest, self.root / "final" / "fire" / "x-84.mp4")
        self.assertEqual(seen[0][1], "fire")

    def test_past_stop_revokes_and_disables(self):
        calls = []
        os.environ["P84_NOW"] = "2026-11-30T21:31:00Z"
        stopped = ag.stop_if_due("2026-11-30T13:30:00-08:00", run=lambda cmd: calls.append(cmd) or (0, "lab@example.invalid"))
        self.assertTrue(stopped)
        self.assertTrue(any("revoke" in c for c in map(" ".join, calls)))
        self.assertTrue(any("disable" in c for c in map(" ".join, calls)))

    def test_failed_revoke_exits_nonzero_and_keeps_the_unit(self):
        # review: systemd (Restart=on-failure) must retry the revoke; the lab login holds objectAdmin on the bucket
        calls = []
        os.environ["P84_NOW"] = "2026-11-30T21:31:00Z"
        run = lambda cmd: calls.append(cmd) or ((1, "") if "revoke" in cmd else (0, "lab@example.invalid"))
        with self.assertRaises(SystemExit) as e:
            ag.stop_if_due("2026-11-30T13:30:00-08:00", run=run)
        self.assertNotEqual(e.exception.code, 0)
        self.assertFalse(any("disable" in c for c in map(" ".join, calls)))

    def test_failed_build_is_not_picked_again(self):
        # review: a .failed marker counts as used, so an always-failing prompt is abandoned, not retried forever
        for s in pr.SCENARIOS:
            if s != "creek":
                self.touch("final", s, "a-84.mp4")
        v0 = pr.SCENARIOS["creek"]["variants"][0]["id"]
        p = self.root / "rejected" / "creek" / f"{v0}-84.failed"
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text("build failed\n")
        sc, var, seed = ag.pick_next(self.root, set())
        self.assertEqual(sc, "creek")
        self.assertNotEqual((var["id"], seed), (v0, 84))

    def test_gate_error_keeps_the_clip_staged(self):
        # review: a transient gate error must not reject a good clip for good; it is gated again on restart
        self.touch("staged", "fire", "x-84.mp4")
        clip = self.root / "staged" / "fire" / "x-84.mp4"
        dest = ag.settle(self.root, "fire", clip, {"pass": False, "realism": 0, "event": False, "why": "429", "error": "429"},
                         publish=lambda *a: self.fail("must not publish"))
        self.assertEqual(dest, clip)
        self.assertTrue(clip.exists())
        self.assertFalse((self.root / "rejected" / "fire" / "x-84.mp4").exists())

    def test_publishes_never_overlap(self):
        # review: three workers publishing at once must not lose manifest entries (read-merge-write)
        import threading
        active, overlaps = [0], []

        def publish(*a):
            active[0] += 1
            if active[0] > 1:
                overlaps.append(a)
            time.sleep(0.05)
            active[0] -= 1

        clips = []
        for i in range(3):
            self.touch("staged", "fire", f"x{i}-84.mp4")
            clips.append(self.root / "staged" / "fire" / f"x{i}-84.mp4")
        ok = {"pass": True, "realism": 5, "event": True, "why": "", "error": ""}
        ts = [threading.Thread(target=ag.settle, args=(self.root, "fire", c, ok, publish)) for c in clips]
        [t.start() for t in ts]
        [t.join() for t in ts]
        self.assertEqual(overlaps, [])

    def test_token_refresh_retries_after_an_empty_token(self):
        # review: a failed mint must not stall a worker for 30 minutes
        tokens = iter(["", "tok"])
        c = ag.TokenClock(mint=lambda: next(tokens))
        self.assertEqual(c.token(now=0.0), "")
        self.assertEqual(c.token(now=1.0), "tok")
        self.assertEqual(c.token(now=100.0), "tok")

    def test_before_stop_does_nothing(self):
        os.environ["P84_NOW"] = "2026-11-30T20:00:00Z"
        calls = []
        self.assertFalse(ag.stop_if_due("2026-11-30T13:30:00-08:00", run=lambda cmd: calls.append(cmd)))
        self.assertEqual(calls, [])


import p84_licenses as li  # noqa: E402


class Licenses(unittest.TestCase):
    def test_one_row_per_published_clip_marked_synthetic(self):
        m = {"version": 1, "updated": "2026-11-29T12:00:00+00:00", "scenarios": {
            "fire": [{"file": "fire/candle-curtain-84.mp4", "sec": 64, "title": "Candle curtain"}],
            "baby": [{"file": "baby/crib-night-85.m4a", "sec": 64, "title": "Crib night"}]}}
        md = li.render(m, "veo-3.1-generate-001")
        rows = [l for l in md.splitlines() if l.startswith("| `")]
        self.assertEqual(len(rows), 2)
        self.assertIn("| `demo-clips/fire/candle-curtain-84.mp4` | Synthetic (generated) | veo-3.1-generate-001 | 2026-11-29 | fire/candle-curtain, seed 84 | 64 s |", md)
        self.assertIn("p84_prompts.py", md)


if __name__ == "__main__":
    unittest.main()
