"""YouTube Data API v3 client (standard library only) with quota accounting."""

import json
import urllib.error
import urllib.parse
import urllib.request

API_BASE = "https://www.googleapis.com/youtube/v3/"

# Units charged per call (https://developers.google.com/youtube/v3/determine_quota_cost)
COST = {"videos": 1, "channels": 1, "playlistItems": 1, "search": 100}


class QuotaExceeded(Exception):
    pass


class ApiError(Exception):
    def __init__(self, status, reason, message):
        super().__init__(f"{status} {reason}: {message}")
        self.status = status
        self.reason = reason


class YouTubeClient:
    def __init__(self, api_key, budget):
        self.api_key = api_key
        self.budget = budget
        self.used = 0

    def _get(self, endpoint, params):
        cost = COST[endpoint]
        if self.used + cost > self.budget:
            raise QuotaExceeded(f"run budget of {self.budget} units reached")
        query = urllib.parse.urlencode({**params, "key": self.api_key})
        req = urllib.request.Request(API_BASE + endpoint + "?" + query,
                                     headers={"Accept": "application/json"})
        self.used += cost
        try:
            with urllib.request.urlopen(req, timeout=30) as res:
                return json.load(res)
        except urllib.error.HTTPError as e:
            try:
                err = json.load(e).get("error", {})
            except Exception:
                err = {}
            reason = (err.get("errors") or [{}])[0].get("reason", "")
            if reason in ("quotaExceeded", "dailyLimitExceeded"):
                raise QuotaExceeded(err.get("message", "quota exceeded"))
            raise ApiError(e.code, reason, err.get("message", str(e)))

    # Full video resources for a region's popular chart (optionally one category).
    def popular(self, region, category=None, pages=1):
        items, token = [], None
        for _ in range(pages):
            params = {"part": "snippet,statistics,contentDetails", "chart": "mostPopular",
                      "regionCode": region, "maxResults": 50}
            if category:
                params["videoCategoryId"] = category
            if token:
                params["pageToken"] = token
            data = self._get("videos", params)
            items += data.get("items", [])
            token = data.get("nextPageToken")
            if not token:
                break
        return items

    # Video ids only (search.list is expensive: 100 units per call).
    def search_ids(self, query, region, lang, published_after):
        data = self._get("search", {
            "part": "id", "type": "video", "q": query, "order": "viewCount",
            "regionCode": region, "relevanceLanguage": lang,
            "publishedAfter": published_after, "maxResults": 50,
        })
        return [it["id"]["videoId"] for it in data.get("items", []) if it.get("id", {}).get("videoId")]

    def videos(self, ids):
        out = []
        for i in range(0, len(ids), 50):
            data = self._get("videos", {"part": "snippet,statistics,contentDetails",
                                        "id": ",".join(ids[i:i + 50]), "maxResults": 50})
            out += data.get("items", [])
        return out

    # Shorts are not flagged in the API. youtube.com/shorts/<id> answers 200 for a Short
    # and redirects to /watch for a regular video. Returns True/False, or None if unclear.
    def is_short_url(self, video_id):
        class NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *args, **kwargs):
                return None

        opener = urllib.request.build_opener(NoRedirect)
        req = urllib.request.Request(f"https://www.youtube.com/shorts/{video_id}", method="HEAD",
                                     headers={"User-Agent": "Mozilla/5.0 (hype-tracker)"})
        try:
            with opener.open(req, timeout=10) as res:
                return res.status == 200
        except urllib.error.HTTPError as e:
            if 300 <= e.code < 400:
                # Redirect to /watch means "not a Short"; anything else (consent page...) is unclear.
                return False if "/watch" in (e.headers.get("Location") or "") else None
            return None
        except Exception:
            return None

    # {"id", "title"} for a channel id or @handle; None if it does not exist.
    def channel_info(self, ref):
        key = "forHandle" if ref.startswith("@") else "id"
        items = self._get("channels", {"part": "snippet", key: ref}).get("items", [])
        return {"id": items[0]["id"], "title": items[0]["snippet"]["title"]} if items else None

    # Latest uploads as [(video id, published)]. A channel's uploads playlist is UU + id[2:].
    def uploads(self, channel_id):
        data = self._get("playlistItems", {"part": "contentDetails", "playlistId": "UU" + channel_id[2:],
                                           "maxResults": 50})
        out = [it["contentDetails"] for it in data.get("items", [])]
        return [(c["videoId"], c["videoPublishedAt"]) for c in out if c.get("videoPublishedAt")]

    def channels(self, ids):
        out = []
        for i in range(0, len(ids), 50):
            data = self._get("channels", {"part": "statistics",
                                          "id": ",".join(ids[i:i + 50]), "maxResults": 50})
            out += data.get("items", [])
        return out
