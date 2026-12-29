"""Downloader address rules. yt-dlp is replaced by an empty module, so nothing is downloaded."""

import sys
import types
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "downloader"))
with mock.patch.dict(sys.modules, {"yt_dlp": types.ModuleType("yt_dlp")}):
    from server import clean_url


class CleanUrl(unittest.TestCase):
    def test_posts_are_normalised(self):
        for given, expected in {
            "https://youtu.be/dQw4w9WgXcQ?si=abc": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            "m.youtube.com/shorts/dQw4w9WgXcQ": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            "https://www.instagram.com/reels/Abc_123/": "https://www.instagram.com/reel/Abc_123/",
            "https://twitter.com/user/status/123?s=20": "https://x.com/user/status/123",
        }.items():
            with self.subTest(given):
                self.assertEqual(clean_url(given), expected)

    def test_everything_else_is_refused(self):
        for given in ("", "https://www.youtube.com/@channel", "https://www.youtube.com/playlist?list=PL123",
                      "https://youtube.com.example.com/watch?v=dQw4w9WgXcQ", "file:///etc/passwd"):
            with self.subTest(given):
                self.assertIsNone(clean_url(given))


if __name__ == "__main__":
    unittest.main()
