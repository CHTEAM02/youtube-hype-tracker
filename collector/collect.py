"""YouTube hype collector.

One run = discover candidate videos (popular charts per region/category, keyword
search once a day), re-read stats of every tracked video, store a snapshot, compute
hype metrics from snapshot deltas, and write site/data.json for the dashboard.

Usage:
  YT_API_KEY=... python collector/collect.py
  python collector/collect.py --mock [--now 2026-12-08T10:00:00Z]   # no key needed
"""

import argparse
import json
import math
import os
import re
import statistics
import sys
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import digest  # noqa: E402
from ai_label import ai_label  # noqa: E402
from youtube_api import ApiError, QuotaExceeded, YouTubeClient  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent

CATEGORY_NAMES = {
    "1": "영화/애니", "2": "자동차", "10": "음악", "15": "반려동물", "17": "스포츠",
    "19": "여행", "20": "게임", "22": "인물/블로그", "23": "코미디", "24": "엔터테인먼트",
    "25": "뉴스/정치", "26": "노하우/스타일", "27": "교육", "28": "과학기술", "29": "비영리/사회",
}


def iso(dt):
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_iso(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def duration_sec(iso_dur):
    m = re.fullmatch(r"P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", iso_dur or "")
    if not m:
        return None
    d, h, mi, s = (int(x or 0) for x in m.groups())
    return d * 86400 + h * 3600 + mi * 60 + s


SCRIPTS = [("ko", "[\uac00-\ud7a3]"), ("ja", "[\u3040-\u30ff]"), ("hi", "[\u0900-\u097f]"),
           ("other", "[\u0400-\u04ff\u0590-\u06ff\u0980-\u0e7f]")]


def lang_of(v):
    """Language of a video. The uploader's setting is often wrong, so the title's script wins."""
    title = re.sub(r"#\S+", " ", v["title"])
    title = title if re.search(r"\w", title) else v["title"]
    for lang, pattern in SCRIPTS:
        if re.search(pattern, title):
            return lang
    declared = (v.get("lang") or "").lower().split("-")[0]
    if re.search("[\u4e00-\u9fff]", title):
        return declared if declared in ("ja", "ko") else "zh"
    return declared if declared not in ("und", "zxx") else ""


def load_json(path, default):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default


def save_json(path, obj, compact=True):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(obj, ensure_ascii=False, separators=(",", ":")) if compact \
        else json.dumps(obj, ensure_ascii=False, indent=2)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    tmp.replace(path)


# ---------------------------------------------------------------- state updates

def upsert_video(state, item, now_min, source, region):
    vid = item["id"]
    sn, st, cd = item.get("snippet", {}), item.get("statistics", {}), item.get("contentDetails", {})
    v = state["videos"].setdefault(vid, {"snaps": [], "sources": {}, "regions": []})
    v.update({
        "title": sn.get("title", ""),
        "channel": sn.get("channelTitle", ""),
        "channelId": sn.get("channelId", ""),
        "cat": sn.get("categoryId", ""),
        "published": sn.get("publishedAt", ""),
        "dur": duration_sec(cd.get("duration")),
        "tags": (sn.get("tags") or [])[:10],
        "lang": sn.get("defaultAudioLanguage") or sn.get("defaultLanguage") or "",
        "statsHidden": "likeCount" not in st,
        "ai": ai_label(sn.get("title", ""), sn.get("tags") or [], sn.get("description", "")),
    })
    if region and region not in v["regions"]:
        v["regions"].append(region)
    if source:
        v["sources"][source] = now_min
    snap = [now_min, int(st.get("viewCount", 0)), int(st.get("likeCount", 0)), int(st.get("commentCount", 0))]
    if v["snaps"] and v["snaps"][-1][0] == now_min:
        v["snaps"][-1] = snap
    else:
        v["snaps"].append(snap)


def discover(client, cfg, state, now, now_min, log):
    fetched = set()
    for reg in cfg["regions"]:
        code = reg["code"]
        jobs = [(None, cfg.get("chart_pages", 1))] + [(c, 1) for c in cfg.get("chart_categories", [])]
        for cat, pages in jobs:
            skip_key = f"{code}:{cat}"
            if cat and state["unsupported_charts"].get(skip_key, 0) > now_min:
                continue
            try:
                items = client.popular(code, cat, pages)
            except ApiError as e:
                if e.status in (400, 404):
                    # Not every category has a chart in every region; retry in a week.
                    state["unsupported_charts"][skip_key] = now_min + 7 * 24 * 60
                    log.append(f"chart {skip_key} unavailable ({e.reason})")
                    continue
                raise
            source = f"chart:{code}" + (f":{cat}" if cat else "")
            for rank, item in enumerate(items, 1):
                upsert_video(state, item, now_min, source, code)
                state["videos"][item["id"]]["sources"][source] = now_min
                state["videos"][item["id"]].setdefault("ranks", {})[source] = rank
                fetched.add(item["id"])

    # Every keyword+region pair has its own timer, so adding one keyword searches only that one.
    searched = state.setdefault("searched", {})
    if state.get("last_keywords"):  # state written before per-pair timers existed
        for pair in keyword_pairs(state.pop("last_keywords")):
            searched.setdefault("|".join(pair), state.get("last_search_min", 0))
    every = cfg.get("search_every_hours", 24) * 60 - 30
    pairs = keyword_pairs(cfg.get("keywords") or [])
    for key in set(searched) - {"|".join(p) for p in pairs}:
        del searched[key]
    due = [p for p in pairs if now_min - searched.get("|".join(p), 0) >= every]
    if due:
        after = iso(now - timedelta(days=cfg.get("search_window_days", 3)))
        langs = {r["code"]: r.get("lang", "") for r in cfg["regions"]}
        new_ids = {}
        for q, code in due:
            for vid in client.search_ids(q, code, langs.get(code, ""), after):
                new_ids.setdefault(vid, set()).add((f"kw:{q}", code))
        items = client.videos([i for i in new_ids if i not in fetched])
        for item in items:
            for source, code in new_ids[item["id"]]:
                upsert_video(state, item, now_min, source, code)
            fetched.add(item["id"])
        # Videos already fetched from charts just get the keyword tag.
        for vid, tags in new_ids.items():
            if vid in state["videos"]:
                for source, code in tags:
                    state["videos"][vid]["sources"][source] = now_min
        searched.update({"|".join(p): now_min for p in due})
        log.append(f"keyword search: {len(new_ids)} videos for {len(due)} of {len(pairs)} keywords")
    # Once per keyword: also look back over the whole archive window.
    done = state.setdefault("backfilled", [])
    done[:] = [k for k in done if k in {"|".join(p) for p in pairs}]
    langs = {r["code"]: r.get("lang", "") for r in cfg["regions"]}
    for q, code in pairs:
        if f"{q}|{code}" in done:
            continue
        ids = client.search_ids(q, code, langs.get(code, ""), iso(now - timedelta(days=cfg.get("archive_days", 30))))
        for item in client.videos([i for i in ids if i not in fetched]):
            upsert_video(state, item, now_min, None, code)
            fetched.add(item["id"])
        for vid in ids:
            if vid in state["videos"]:
                state["videos"][vid]["sources"].setdefault(f"kw:{q}", now_min)
        done.append(f"{q}|{code}")
        log.append(f"look back {q} ({code}): {len(ids)} videos")
    return fetched


def keyword_pairs(keywords):
    """Config keywords as (query, region) pairs. A plain string is searched in Korea."""
    return [(k, "KR") if isinstance(k, str) else (k["q"], code)
            for k in keywords for code in (["KR"] if isinstance(k, str) else k.get("regions", ["KR"]))]


def channel_ref(entry):
    """'@handle' or channel id from a handle, id or channel URL."""
    s = urllib.parse.unquote(entry.strip())
    m = re.search(r"(@[^/?#\s]+)", s) or re.search(r"\b(UC[\w-]{6,})", s)
    return m.group(1) if m else "@" + s


def watch_channels(client, cfg, state, now, now_min, fetched, log):
    """New uploads of the configured channels, plus each channel's usual view count."""
    refs = {channel_ref(e): e for e in cfg.get("channels") or []}
    watch = state.setdefault("watch", {})
    for ref in set(watch) - set(refs):
        del watch[ref]
    since = iso(now - timedelta(days=cfg.get("track_days", 7)))
    for ref, entry in refs.items():
        w = watch.setdefault(ref, {"checked": 0})
        if not w.get("id"):
            if now_min - w["checked"] < 24 * 60 - 30:
                continue
            w["checked"] = now_min
            info = client.channel_info(ref)
            if not info:
                log.append(f"channel not found: {entry}")
                continue
            w.update(info)
        try:
            uploads = client.uploads(w["id"])
        except ApiError as e:
            if e.status not in (400, 404):
                raise
            log.append(f"no uploads for channel: {entry}")
            continue
        new = [vid for vid, published in uploads if published >= since]
        for item in client.videos([i for i in new if i not in fetched]):
            upsert_video(state, item, now_min, f"ch:{w['id']}", None)
            fetched.add(item["id"])
        if now_min - w.get("baseT", 0) >= 24 * 60 - 30:
            # Usual views = median of recent uploads that had at least a week to collect views.
            views = {"long": [], "short": []}
            archive_since = iso(now - timedelta(days=cfg.get("archive_days", 30)))
            old = {vid: published for vid, published in uploads if published < since}
            for item in client.videos(list(old)):
                if old[item["id"]] >= archive_since:
                    upsert_video(state, item, now_min, f"ch:{w['id']}", None)
                    fetched.add(item["id"])
                if "viewCount" in item.get("statistics", {}):
                    views[length_kind(duration_sec(item["contentDetails"].get("duration")), cfg)].append(
                        int(item["statistics"]["viewCount"]))
            w["usual"] = {k: round(statistics.median(x)) if len(x) >= 5 else None for k, x in views.items()}
            w["baseT"] = now_min


def length_kind(dur, cfg):
    return "short" if dur is not None and dur <= cfg.get("shorts_max_seconds", 180) else "long"


def is_archived(v, cfg, now, now_min):
    """Past the tracking window and no longer in a chart: re-read once a day, for the 30-day view."""
    age_days = (now - parse_iso(v["published"])).total_seconds() / 86400 if v.get("published") else 999
    in_chart = any(t >= now_min - 48 * 60 for k, t in v["sources"].items() if k.startswith("chart:"))
    return age_days > cfg.get("track_days", 7) and not in_chart


def prune(cfg, state, now, now_min):
    keep_min = cfg.get("snapshot_keep_hours", 72) * 60
    archive_days = cfg.get("archive_days", 30)
    recent_source = now_min - 48 * 60
    for vid in list(state["videos"]):
        v = state["videos"][vid]
        age_days = (now - parse_iso(v["published"])).total_seconds() / 86400 if v.get("published") else 999
        seen_recently = any(t >= recent_source for t in v["sources"].values())
        if age_days > archive_days and not seen_recently:
            del state["videos"][vid]
            continue
        # Keep the newest snapshot at least; drop the rest beyond the window.
        v["snaps"] = [s for s in v["snaps"] if s[0] >= now_min - keep_min] or v["snaps"][-1:]
        v["sources"] = {k: t for k, t in v["sources"].items() if t >= now_min - archive_days * 1440}
    # Cap: drop the slowest videos if we track too many. Videos without a score yet (just
    # discovered) and small-channel breakouts go last: ranking by speed alone loses both.
    archived = {vid for vid, v in state["videos"].items() if is_archived(v, cfg, now, now_min)}
    for group, cap in ((set(state["videos"]) - archived, cfg.get("max_tracked", 8000)),
                       (archived, cfg.get("max_archived", 22000))):
        if len(group) <= cap:
            continue

        def keep_rank(vid):
            v = state["videos"][vid]
            if v["channelId"] in watch_ids(state):
                return (True, float("inf"))
            breakout = (v.get("outlier") or 0) >= 5 and (v.get("subs") or 0) >= 1000 \
                and not v["channel"].endswith(" - Topic")
            # Speed says nothing about an old video: keep the most viewed ones.
            return ("score" not in v or breakout, v["snaps"][-1][1] if vid in archived else v.get("score", 0))
        ranked = sorted(group, key=keep_rank, reverse=True)
        for vid in ranked[cap:]:
            del state["videos"][vid]


def watch_ids(state):
    return {w["id"] for w in state.get("watch", {}).values() if w.get("id")}


def refresh_tracked(client, cfg, state, fetched, now, now_min):
    stale = [vid for vid, v in state["videos"].items() if vid not in fetched and
             (now_min - v["snaps"][-1][0] >= 23 * 60 or not is_archived(v, cfg, now, now_min))]
    items = client.videos(stale)
    returned = set()
    for item in items:
        upsert_video(state, item, now_min, None, None)
        returned.add(item["id"])
    # Deleted / private videos no longer come back from the API.
    for vid in set(stale) - returned:
        del state["videos"][vid]


def detect_shorts(client, cfg, state):
    limit = cfg.get("shorts_max_seconds", 180)
    todo = [vid for vid, v in state["videos"].items()
            if "short" not in v and v.get("dur") is not None]
    for vid in todo:
        if state["videos"][vid]["dur"] > limit:
            state["videos"][vid]["short"] = False
    todo = [vid for vid in todo if "short" not in state["videos"][vid]]
    # Everything unchecked gets a heuristic guess first; URL checks below overwrite it.
    for vid in todo:
        v = state["videos"][vid]
        v["shortGuess"] = v["dur"] <= 60 or "#shorts" in v["title"].lower()
    todo = todo[:cfg.get("shorts_checks_per_run", 1500)]
    if not todo:
        return
    if cfg.get("shorts_check_via_url", True):
        with ThreadPoolExecutor(max_workers=16) as pool:
            results = list(pool.map(client.is_short_url, todo))
    else:
        results = [None] * len(todo)
    for vid, res in zip(todo, results):
        v = state["videos"][vid]
        if res is None:  # fall back to a heuristic, try the URL again next run
            v["shortGuess"] = v["dur"] <= 60 or "#shorts" in v["title"].lower()
        else:
            v["short"] = res
            v.pop("shortGuess", None)


def refresh_channels(client, state, now_min):
    ch = state["channels"]
    want = {v["channelId"] for v in state["videos"].values() if v.get("channelId")}
    stale = [c for c in want if now_min - ch.get(c, {}).get("t", 0) > 3 * 1440 or "avg" not in ch[c]]
    for item in client.channels(stale):
        subs = item.get("statistics", {})
        count = int(subs.get("videoCount", 0))
        ch[item["id"]] = {"subs": None if subs.get("hiddenSubscriberCount") else int(subs.get("subscriberCount", 0)),
                          # Lifetime views per video; meaningless for channels with only a few videos.
                          "avg": round(int(subs.get("viewCount", 0)) / count) if count >= 5 else None,
                          "t": now_min}
    for c in list(ch):
        if c not in want:
            del ch[c]


# ---------------------------------------------------------------- metrics

def rate_between(snaps, start_min, end_min):
    """Views/hour between the snapshots nearest to start and end (None if too short)."""
    if len(snaps) < 2:
        return None
    a = min(snaps, key=lambda s: abs(s[0] - start_min))
    b = min(snaps, key=lambda s: abs(s[0] - end_min))
    hours = (b[0] - a[0]) / 60
    if hours < 1.5:
        return None
    return max(b[1] - a[1], 0) / hours


def compute_metrics(cfg, state, now, now_min):
    w = cfg.get("velocity_window_hours", 6) * 60
    usual = {w["id"]: w.get("usual", {}) for w in state.get("watch", {}).values() if w.get("id")}
    for v in state["videos"].values():
        snaps = v["snaps"]
        views, likes, comments = snaps[-1][1:]
        age_h = max((now - parse_iso(v["published"])).total_seconds() / 3600, 0.5)
        lifetime = views / age_h
        # Archived videos are read once a day, so their windows are a day long.
        last = snaps[-1][0]
        win = max(w, last - snaps[-2][0]) if len(snaps) > 1 else w
        recent = rate_between(snaps, last - win, last)
        prev = rate_between(snaps, last - 2 * win, last - win)
        # Not enough of a gap between the two windows → no acceleration yet.
        accel = (recent / prev) if (recent is not None and prev) else None
        eng = (likes + 2 * comments) / views * 100 if views else 0
        channel = state["channels"].get(v.get("channelId"), {})
        subs, avg = channel.get("subs"), channel.get("avg")
        base_views = usual.get(v.get("channelId"), {}).get(length_kind(v.get("dur"), cfg))
        base = recent if recent is not None else lifetime
        momentum = min(max(accel, 0.5), 3.0) if accel else 1.0
        eng_factor = 1 + min(eng, 15) / 30
        score = base * math.sqrt(momentum) * eng_factor
        v.update({
            "ageH": round(age_h, 1), "views": views, "likes": likes, "comments": comments,
            "vphLife": round(lifetime), "vphNow": None if recent is None else round(recent),
            "accel": None if accel is None else round(accel, 2),
            "eng": round(eng, 2), "subs": subs,
            "outlier": round(views / subs, 2) if subs else None,
            "vsAvg": round(views / avg, 2) if avg else None,
            "vsUsual": round(views / base_views, 2) if base_views else None,
            "score": round(score),
        })


# ---------------------------------------------------------------- output

def spark(snaps, now_min, hours=48, points=16):
    pts = [s for s in snaps if s[0] >= now_min - hours * 60]
    if len(pts) > points:
        step = (len(pts) - 1) / (points - 1)
        pts = [pts[round(i * step)] for i in range(points)]
    return [[s[0] - now_min, s[1]] for s in pts]


def build_site_data(cfg, state, now, now_min, run_info):
    """(data.json, data-old.json): the last week, and older videos the page loads only when asked."""
    videos, older = [], []
    kw_regions = {}
    for q, code in keyword_pairs(cfg.get("keywords") or []):
        kw_regions.setdefault(q, []).append(code)
    for vid, v in state["videos"].items():
        if v["ageH"] > cfg.get("archive_days", 30) * 24:
            continue
        old = v["ageH"] > cfg.get("track_days", 7) * 24
        is_short = v.get("short", v.get("shortGuess", False))
        sources = sorted(v["sources"])
        out = {
            "id": vid, "t": v["title"], "ch": v["channel"], "chId": v["channelId"],
            "cat": v["cat"], "pub": v["published"], "dur": v["dur"], "short": bool(is_short),
            "shortSure": "short" in v, "reg": v["regions"], "lang": lang_of(v), "ai": v.get("ai"),
            "kw": [s[3:] for s in sources if s.startswith("kw:") and s[3:] in kw_regions],
            "rank": None if old else min(v.get("ranks", {}).values(), default=None),
            "tags": v.get("tags", []),
            "ageH": v["ageH"], "views": v["views"], "likes": v["likes"], "comments": v["comments"],
            "hidden": v.get("statsHidden", False),
            "vphLife": v["vphLife"], "vphNow": v["vphNow"], "accel": v["accel"],
            "eng": v["eng"], "subs": v["subs"], "outlier": v["outlier"], "vsAvg": v["vsAvg"],
            "vsUsual": v["vsUsual"], "score": v["score"],
            "spark": spark(v["snaps"], now_min),
        }
        if old:  # keep the big file small: the page does not use these
            for k in ("pub", "likes", "comments"):
                del out[k]
        (older if old else videos).append(out)
    videos.sort(key=lambda x: x["score"], reverse=True)
    older.sort(key=lambda x: x["score"], reverse=True)
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    return {
        "generatedAt": iso(now),
        "regions": cfg["regions"],
        "categories": CATEGORY_NAMES,
        "keywords": list(kw_regions),
        "kwRegions": kw_regions,
        "watch": [{"id": w["id"], "t": w["title"], "usual": w.get("usual", {})} if w.get("id")
                  else {"id": None, "t": ref} for ref, w in state.get("watch", {}).items()],
        "digest": {k: state.get("digest", {}).get(k) for k in ("day", "items")},
        "configUrl": f"https://github.com/{repo}/edit/main/config.json" if repo else "",
        "actionsUrl": f"https://github.com/{repo}/actions/workflows/collect.yml" if repo else "",
        "auto": os.environ.get("AUTO_COLLECT", "on") != "off",
        "run": run_info,
        "videos": videos,
    }, {"generatedAt": iso(now), "videos": older}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mock", action="store_true", help="use fake data instead of the real API")
    ap.add_argument("--now", help="override current time (ISO, mock testing)")
    ap.add_argument("--config", default=str(ROOT / "config.json"))
    ap.add_argument("--state", default=str(ROOT / "state" / "state.json"))
    ap.add_argument("--out", default=str(ROOT / "site" / "data.json"))
    args = ap.parse_args()

    cfg = load_json(args.config, None)
    now = parse_iso(args.now) if args.now else datetime.now(timezone.utc).replace(microsecond=0)
    now_min = int(now.timestamp() // 60)

    state = load_json(args.state, {})
    mode = "mock" if args.mock else "live"
    if state.get("mode", mode) != mode:  # switching mock <-> live: start fresh
        state = {}
    state["mode"] = mode
    state.setdefault("videos", {})
    state.setdefault("channels", {})
    state.setdefault("unsupported_charts", {})
    state.setdefault("quota", {})

    # Daily budget shared across runs (YouTube resets quota at midnight Pacific time).
    day = (now - timedelta(hours=8)).strftime("%Y-%m-%d")
    used_today = state["quota"].get(day, 0)
    budget = max(cfg.get("daily_quota_budget", 9000) - used_today, 0)

    if args.mock:
        from mock_api import MockClient
        client = MockClient(now, budget)
    else:
        key = os.environ.get("YT_API_KEY")
        if not key:
            sys.exit("YT_API_KEY is not set (or run with --mock)")
        client = YouTubeClient(key, budget)

    log, status = [], "ok"
    try:
        fetched = discover(client, cfg, state, now, now_min, log)
        watch_channels(client, cfg, state, now, now_min, fetched, log)
        prune(cfg, state, now, now_min)
        refresh_tracked(client, cfg, state, fetched, now, now_min)
        refresh_channels(client, state, now_min)
    except QuotaExceeded as e:
        status = "quota"
        log.append(f"stopped early: {e}")
    detect_shorts(client, cfg, state)
    # Videos discovered this run but never refreshed (quota stop) may lack fields.
    state["videos"] = {k: v for k, v in state["videos"].items() if v.get("snaps") and v.get("published")}
    compute_metrics(cfg, state, now, now_min)

    owner, _, repo = os.environ.get("GITHUB_REPOSITORY", "").partition("/")
    digest.run(cfg, state, now, now_min, watch_ids(state), lang_of,
               None if args.mock else os.environ.get("TELEGRAM_BOT_TOKEN"), os.environ.get("TELEGRAM_CHAT_ID"),
               f"https://{owner.lower()}.github.io/{repo}/" if repo else "", log)

    state["quota"][day] = used_today + client.used
    state["quota"] = dict(sorted(state["quota"].items())[-14:])
    run_info = {"status": status, "units": client.used, "unitsToday": state["quota"][day],
                "tracked": len(state["videos"]), "log": log, "mock": args.mock}
    save_json(args.state, state)
    recent, older = build_site_data(cfg, state, now, now_min, run_info)
    save_json(args.out, recent)
    save_json(Path(args.out).with_name(Path(args.out).stem + "-old.json"), older)
    print(json.dumps(run_info, ensure_ascii=False))


if __name__ == "__main__":
    main()
