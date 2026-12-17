"""Daily pick of fresh breakout videos: shown on the dashboard, optionally sent to Telegram."""

import json
import urllib.error
import urllib.request
from datetime import timedelta

KST = timedelta(hours=9)
SEND_FROM_HOUR = 7  # first collection run after 07:00 Korean time


def pick(cfg, state, watch_ids, lang_of):
    """Best videos not picked before, one per channel: watched channels first, then each region."""
    seen = state["digest"].get("seen", {})
    langs = {r["code"]: r.get("lang") for r in cfg["regions"]}
    picked, channels = [], set()

    def take(cands, limit, reason):
        for vid, v in cands:
            if limit <= 0:
                break
            if v["channelId"] in channels:
                continue
            channels.add(v["channelId"])
            limit -= 1
            picked.append({"id": vid, "t": v["title"], "ch": v["channel"], "views": v["views"],
                           "short": bool(v.get("short", v.get("shortGuess", False))), "why": reason(v)})

    fresh = [(i, v) for i, v in state["videos"].items()
             if i not in seen and v["ageH"] <= 72 and v["views"] >= 10000]
    watched = [(i, v) for i, v in fresh if v["channelId"] in watch_ids and (v.get("vsUsual") or 0) >= 2]
    take(sorted(watched, key=lambda x: -x[1]["vsUsual"]), 2, lambda v: f"경쟁 채널 · 평소의 {v['vsUsual']:.1f}배")
    hits = [(i, v) for i, v in fresh if (v["subs"] or 0) >= 1000 and (v["outlier"] or 0) >= 5
            and v["eng"] >= 0.5 and not v["channel"].endswith(" - Topic")]
    hits.sort(key=lambda x: -x[1]["score"])
    for code, limit in cfg.get("digest", {"KR": 3, "US": 2}).items():
        name = next((r["name"] for r in cfg["regions"] if r["code"] == code), code)
        take([(i, v) for i, v in hits if code in v["regions"] and lang_of(v) == langs.get(code)], limit,
             lambda v, name=name: f"{name} · 구독자의 {v['outlier']:.0f}배")
    return picked


def message(digest, site_url):
    lines = [f"오늘의 추천 영상 ({digest['day']})", ""]
    for i, p in enumerate(digest["items"], 1):
        path = "shorts/" if p["short"] else "watch?v="
        lines += [f"{i}. {p['t']}", f"{p['ch']} · {p['views']:,}회 · {p['why']}",
                  f"https://www.youtube.com/{path}{p['id']}", ""]
    if site_url:
        lines.append(f"대시보드: {site_url}")
    return "\n".join(lines)[:4000]


def send_telegram(token, chat_id, text):
    """Returns an error description, or None on success. Never includes the token."""
    body = json.dumps({"chat_id": chat_id, "text": text, "disable_web_page_preview": True}).encode()
    req = urllib.request.Request(f"https://api.telegram.org/bot{token}/sendMessage", data=body,
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=20):
            return None
    except urllib.error.HTTPError as e:
        return f"HTTP {e.code}"
    except Exception as e:
        return type(e).__name__


def run(cfg, state, now, now_min, watch_ids, lang_of, token, chat_id, site_url, log):
    d = state.setdefault("digest", {})
    local = now + KST
    day = local.strftime("%Y-%m-%d")
    if local.hour >= SEND_FROM_HOUR and d.get("day") != day:
        items = pick(cfg, state, watch_ids, lang_of)
        seen = {k: t for k, t in d.get("seen", {}).items() if t >= now_min - 14 * 1440}
        seen.update({p["id"]: now_min for p in items})
        d.update({"day": day, "items": items, "seen": seen, "sent": False})
    # Retried on later runs of the same day if sending failed.
    if token and chat_id and d.get("day") == day and d.get("items") and not d.get("sent"):
        err = send_telegram(token, chat_id, message(d, site_url))
        d["sent"] = err is None
        log.append("telegram: sent" if err is None else f"telegram: failed ({err})")
