"""Collector tests. No API key or network needed: the pipeline test uses the mock client."""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "collector"))
import collect  # noqa: E402
from ai_label import ai_label  # noqa: E402

NOW = datetime(2026, 12, 8, 10, tzinfo=timezone.utc)
NOW_MIN = int(NOW.timestamp() // 60)


class Helpers(unittest.TestCase):
    def test_duration(self):
        self.assertEqual(collect.duration_sec("PT1H2M3S"), 3723)
        self.assertEqual(collect.duration_sec("P1DT5S"), 86405)
        self.assertIsNone(collect.duration_sec(None))

    def test_title_script_beats_declared_language(self):
        self.assertEqual(collect.lang_of({"title": "자취 요리", "lang": "en"}), "ko")
        self.assertEqual(collect.lang_of({"title": "Budget meals #자취", "lang": "en-US"}), "en")

    def test_keyword_pairs(self):
        self.assertEqual(collect.keyword_pairs(["요리", {"q": "camping", "regions": ["US", "JP"]}]),
                         [("요리", "KR"), ("camping", "US"), ("camping", "JP")])

    def test_ai_label_needs_disclosure_not_topic(self):
        self.assertIsNotNone(ai_label("옛날 이야기", [], "본 영상은 AI를 활용해 제작되었습니다"))
        self.assertIsNone(ai_label("AI 활용법 총정리", [], "AI 도구 사용법을 알려드립니다"))


class Metrics(unittest.TestCase):
    def test_speed_acceleration_and_score(self):
        # 100 views/hour for six hours, then 400 views/hour for six hours.
        video = {"snaps": [[NOW_MIN - 720, 1000, 0, 0], [NOW_MIN - 360, 1600, 0, 0], [NOW_MIN, 4000, 0, 0]],
                 "published": collect.iso(NOW - timedelta(hours=20)), "channelId": "c", "dur": 600}
        state = {"videos": {"v": video}, "channels": {"c": {"subs": 2000, "avg": 1000}}}
        collect.compute_metrics({}, state, NOW, NOW_MIN)
        self.assertEqual((video["vphNow"], video["accel"]), (400, 4.0))
        self.assertEqual((video["outlier"], video["vsAvg"]), (2.0, 4.0))
        self.assertEqual(video["score"], round(400 * 3 ** 0.5))  # acceleration counts up to 3x


class MockPipeline(unittest.TestCase):
    def test_repeated_runs_with_real_config(self):
        env = {k: v for k, v in os.environ.items() if not k.startswith(("YT_", "TELEGRAM_"))}
        env["PYTHONIOENCODING"] = "utf-8"
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "data.json"
            for hours in range(0, 14, 2):
                run = subprocess.run(
                    [sys.executable, str(ROOT / "collector" / "collect.py"), "--mock",
                     "--now", collect.iso(NOW + timedelta(hours=hours)),
                     "--state", str(Path(tmp) / "state.json"), "--out", str(out)],
                    env=env, capture_output=True, encoding="utf-8")
                self.assertEqual(run.returncode, 0, run.stderr)
            data = json.loads(out.read_text(encoding="utf-8"))
            self.assertTrue(out.with_name("data-old.json").exists())
        self.assertEqual(data["run"]["status"], "ok")
        self.assertTrue(data["videos"])
        self.assertTrue(any(v["accel"] for v in data["videos"]))
        scores = [v["score"] for v in data["videos"]]
        self.assertEqual(scores, sorted(scores, reverse=True))


if __name__ == "__main__":
    unittest.main()
