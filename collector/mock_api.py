"""Fake YouTube API for testing the pipeline without an API key.

Views grow over (simulated) time, so running the collector several times with
--now set 2 hours apart produces real snapshot deltas, early hype, late surges, etc.
"""

import math
import random
from datetime import datetime, timedelta, timezone

from youtube_api import COST, QuotaExceeded

ANCHOR = datetime(2026, 12, 1, tzinfo=timezone.utc)

TOPICS = {
    "KR": {"10": ["신곡 라이브 무대", "커버 노래 모음"], "20": ["신작 RPG 히든 보스 공략", "랭크 1위 플레이"],
           "24": ["편의점 신상 조합 리뷰", "연예인 비하인드"], "28": ["AI 코딩 에이전트 실전 사용기", "아이폰 신제품 언박싱"],
           "26": ["겨울 데일리룩 코디", "5분 집밥 레시피"], "27": ["경제 개념 10분 정리", "영어 회화 루틴"],
           "17": ["바다낚시 포인트 공개", "K리그 하이라이트"], "22": ["직장인 브이로그", "자취방 랜선 집들이"]},
    "US": {"10": ["Live performance", "Cover songs"], "20": ["Speedrun world record", "New game first look"],
           "24": ["Late night show clip", "Prank compilation"], "28": ["AI agent coding demo", "Phone teardown"],
           "26": ["Budget meal prep", "Room makeover"], "27": ["Economics explained", "History in 10 minutes"],
           "17": ["NFL highlights", "Bass fishing tips"], "22": ["Day in my life", "Van life vlog"]},
    "JP": {"10": ["ライブ映像", "歌ってみた"], "20": ["新作RPG攻略", "ランクマッチ実況"],
           "24": ["コンビニ新商品レビュー", "ドッキリ企画"], "28": ["AIツール比較", "スマホ開封"],
           "26": ["簡単レシピ", "冬コーデ"], "27": ["経済の基本", "英会話レッスン"],
           "17": ["釣り実況", "サッカーハイライト"], "22": ["一人暮らしVlog", "社会人の休日"]},
}


class MockClient:
    def __init__(self, now, budget=10_000, seed=7):
        self.now = now
        self.budget = budget
        self.used = 0
        rnd = random.Random(seed)
        self.channels_pool = {f"UCmock{i:03d}": int(10 ** rnd.uniform(3, 7)) for i in range(120)}
        ch_ids = list(self.channels_pool)
        self.pool = []
        for i in range(600):
            region = rnd.choice(["KR", "KR", "US", "JP"])
            cat = rnd.choice(list(TOPICS[region]))
            pattern = rnd.choices(["normal", "hype", "late"], weights=[70, 18, 12])[0]
            dur = rnd.choice([rnd.randint(15, 60), rnd.randint(61, 180), rnd.randint(240, 2400), rnd.randint(240, 1500)])
            ch = rnd.choice(ch_ids)
            self.pool.append({
                "id": f"mock{i:07d}", "region": region, "cat": cat, "pattern": pattern,
                "title": f"{rnd.choice(TOPICS[region][cat])} #{i}",
                "channelId": ch, "channelTitle": f"Channel {ch[-3:]}",
                "published": ANCHOR + timedelta(hours=rnd.uniform(-72, 240)),
                "dur": dur, "short": dur <= 60 or (dur <= 180 and rnd.random() < 0.6),
                "A": self.channels_pool[ch] * rnd.uniform(0.2, 4) * (6 if pattern == "hype" else 1),
                "tau": rnd.uniform(6, 14) if pattern == "hype" else rnd.uniform(24, 96),
                "t0": rnd.uniform(48, 140), "B": self.channels_pool[ch] * rnd.uniform(3, 15),
                "like": rnd.uniform(0.01, 0.06), "cmt": rnd.uniform(0.001, 0.006),
            })
        self.by_id = {v["id"]: v for v in self.pool}

    def _charge(self, endpoint):
        if self.used + COST[endpoint] > self.budget:
            raise QuotaExceeded("mock budget reached")
        self.used += COST[endpoint]

    def _views(self, v, at=None):
        age = ((at or self.now) - v["published"]).total_seconds() / 3600
        if age <= 0:
            return 0
        views = v["A"] * (1 - math.exp(-age / v["tau"]))
        if v["pattern"] == "late" and age > v["t0"]:
            views += v["B"] * (1 - math.exp(-(age - v["t0"]) / 30))
        return int(views)

    def _live(self):
        return [v for v in self.pool if v["published"] <= self.now
                and (self.now - v["published"]).days < 7]

    def _resource(self, v):
        views = self._views(v)
        m, s = divmod(v["dur"], 60)
        return {
            "id": v["id"],
            "snippet": {"title": v["title"], "channelId": v["channelId"], "channelTitle": v["channelTitle"],
                        "categoryId": v["cat"], "publishedAt": v["published"].strftime("%Y-%m-%dT%H:%M:%SZ"),
                        "tags": v["title"].split()[:3], "thumbnails": {}},
            "statistics": {"viewCount": str(views), "likeCount": str(int(views * v["like"])),
                           "commentCount": str(int(views * v["cmt"]))},
            "contentDetails": {"duration": f"PT{m}M{s}S"},
        }

    def popular(self, region, category=None, pages=1):
        out = []
        for _ in range(pages):
            self._charge("videos")
        if category == "2" and region == "JP":  # simulate a chart the API does not offer
            from youtube_api import ApiError
            raise ApiError(404, "videoChartNotFound", "chart not supported")
        cands = [v for v in self._live() if v["region"] == region and (not category or v["cat"] == category)]
        # "Popular" here = most views gained in the last 6 hours.
        cands.sort(key=lambda v: self._views(v) - self._views(v, self.now - timedelta(hours=6)), reverse=True)
        for v in cands[:50 * pages]:
            out.append(self._resource(v))
        return out

    def search_ids(self, query, region, lang, published_after):
        self._charge("search")
        q = query.lower()
        hits = [v for v in self._live() if v["region"] == region and q in v["title"].lower()]
        hits.sort(key=self._views, reverse=True)
        return [v["id"] for v in hits[:50]]

    def videos(self, ids):
        for _ in range(0, len(ids), 50):
            self._charge("videos")
        return [self._resource(self.by_id[i]) for i in ids if i in self.by_id]

    def is_short_url(self, video_id):
        v = self.by_id.get(video_id)
        return v["short"] if v else None

    def channel_info(self, ref):
        self._charge("channels")
        cid = "UC" + ref[1:] if ref.startswith("@") else ref
        return {"id": cid, "title": f"Channel {cid[-3:]}"} if cid in self.channels_pool else None

    def uploads(self, channel_id):
        self._charge("playlistItems")
        vids = [v for v in self.pool if v["channelId"] == channel_id and v["published"] <= self.now]
        vids.sort(key=lambda v: v["published"], reverse=True)
        return [(v["id"], v["published"].strftime("%Y-%m-%dT%H:%M:%SZ")) for v in vids[:50]]

    def channels(self, ids):
        for _ in range(0, len(ids), 50):
            self._charge("channels")
        return [{"id": c, "statistics": {"subscriberCount": str(self.channels_pool[c]),
                                         "viewCount": str(self.channels_pool[c] * 60), "videoCount": "200"}}
                for c in ids if c in self.channels_pool]
