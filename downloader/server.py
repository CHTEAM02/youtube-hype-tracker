"""Local downloader: serves the dashboard on this PC and downloads videos with yt-dlp.

Only this computer can reach it (127.0.0.1), and only pages it served itself may call the API.
"""
import gc
import json
import os
import re
import shutil
import sys
import threading
import uuid
import webbrowser
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

try:
    import yt_dlp
except ImportError:
    sys.exit("yt-dlp가 없습니다. 다음을 실행한 뒤 다시 켜 주세요:  python -m pip install -U yt-dlp")

PORT = 8777
HOST = f"127.0.0.1:{PORT}"
ORIGIN = f"http://{HOST}"
ROOT = Path(__file__).resolve().parent.parent
OUT = Path.home() / "Downloads" / "하이프_다운로드"
PAGES = {
    "/": (ROOT / "유튜브_하이프_트래커.html", "text/html"),
    "/site/app.js": (ROOT / "site" / "app.js", "text/javascript"),
    "/site/style.css": (ROOT / "site" / "style.css", "text/css"),
}
QUALITIES = {"best", "1080", "720", "audio"}

jobs = {}  # id -> job, oldest first
lock = threading.Lock()
pool = ThreadPoolExecutor(max_workers=2)


def clean_url(text):
    """The address of one post, rebuilt from its id; None for anything else (channels, playlists, other sites)."""
    text = text.strip()
    try:
        u = urlsplit(text if re.match(r"https?://", text, re.I) else "https://" + text)
        host = re.sub(r"^(www|m|music|mobile)\.", "", (u.hostname or "").lower())
    except ValueError:
        return None
    if host in ("youtube.com", "youtu.be"):
        if host == "youtu.be":
            vid = u.path.strip("/").split("/")[0]
        else:
            m = re.match(r"/(?:shorts|embed|live|v)/([\w-]+)", u.path)
            vid = m[1] if m else parse_qs(u.query).get("v", [""])[0]
        return f"https://www.youtube.com/watch?v={vid}" if re.fullmatch(r"[\w-]{11}", vid) else None
    if host == "instagram.com":
        m = re.match(r"/(?:[\w.]+/)?(p|reels?|tv)/([\w-]+)", u.path)
        return f"https://www.instagram.com/{'reel' if m[1] == 'reels' else m[1]}/{m[2]}/" if m else None
    if host in ("x.com", "twitter.com"):
        m = re.match(r"/(\w+)(?:/web)?/status/(\d+)", u.path)
        return f"https://x.com/{m[1]}/status/{m[2]}" if m else None
    return None


def find_ffmpeg():
    """ffmpeg on PATH, or where winget unpacks it: winget does not always add it to PATH."""
    found = shutil.which("ffmpeg")
    if found:
        return found
    winget = Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet"
    for pattern in ("Links/ffmpeg.exe", "Packages/Gyan.FFmpeg*/*/bin/ffmpeg.exe"):
        for path in winget.glob(pattern):
            return str(path)
    return None


def explain(err, url):
    msg = re.sub(r"\x1b\[[\d;]*m", "", str(err)).removeprefix("ERROR: ")
    low = msg.lower()
    if "no video" in low:
        return "이 게시물에는 영상이 없습니다."
    if "instagram.com" in url and re.search(r"log ?in|empty media|rate-limit|not available|cookies", low):
        return "인스타그램이 로그인을 요구해 받지 못했습니다. 비공개 게시물이거나 잠시 접속이 제한된 경우입니다."
    if "x.com" in url and re.search(r"nsfw|log ?in|authenticat|protected|cookies", low):
        return "로그인해야 볼 수 있는 X 게시물이라 받지 못했습니다."
    if "private video" in low:
        return "비공개 영상입니다."
    if "confirm your age" in low:
        return "연령 제한 영상이라 받지 못했습니다."
    if "not a bot" in low:
        return "YouTube가 잠시 접속을 제한했습니다. 시간을 두고 다시 해 보세요."
    if "drm" in low:
        return "복제 방지(DRM)가 걸린 영상이라 받을 수 없습니다."
    return msg[:300]


def options(quality, ffmpeg):
    opts = {
        "outtmpl": str(OUT / "%(title).100B [%(id)s]%(resolution& {}|)s.%(ext)s"),  # another quality is another file
        "windowsfilenames": True,
        "noplaylist": True,
        "playlist_items": "1-10",  # one post can hold several videos
        "quiet": True, "no_warnings": True, "noprogress": True,
        "retries": 5,
    }
    if ffmpeg:
        opts["ffmpeg_location"] = ffmpeg
    if quality == "audio":
        opts["format"] = "ba[ext=m4a]/ba/b"
        return opts
    # Video and sound come separately above 360p on YouTube; joining them needs ffmpeg.
    opts["format"] = "bv*+ba/b" if ffmpeg else "b"
    opts["format_sort"] = ["res" if quality == "best" else f"res:{quality}", "vcodec:h264", "acodec:aac"]
    opts["merge_output_format"] = "mp4"
    return opts


def remove_partial(ids):
    """Delete the unfinished pieces of these videos; finished files have none of these endings."""
    for file in OUT.iterdir() if OUT.exists() else ():
        if any(f"[{i}]" in file.name for i in ids) and re.search(r"\.(part|ytdl)$|\.part-|\.f[\w-]+\.\w+$|\.temp\.\w+$", file.name):
            try:
                file.unlink()
            except OSError:
                pass


def run(job):
    ids = set()

    def check():
        if job["cancel"]:
            raise yt_dlp.utils.DownloadCancelled()

    def progress(d):
        check()
        info = d.get("info_dict") or {}
        ids.add(info.get("id"))
        total = d.get("total_bytes") or d.get("total_bytes_estimate")
        done = d.get("downloaded_bytes") or 0
        job.update(title=info.get("title") or job["title"], speed=d.get("speed"),
                   pct=round(min(100, done / total * 100), 1) if total else None)

    def post(d):
        check()
        if d["status"] == "started":
            job["state"] = "merging"

    try:
        check()
        job["state"] = "running"
        OUT.mkdir(parents=True, exist_ok=True)
        opts = options(job["quality"], find_ffmpeg())
        opts.update(progress_hooks=[progress], postprocessor_hooks=[post])
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(job["url"])
        entries = [e for e in info["entries"] if e] if "entries" in info else [info]
        got = [d for e in entries for d in e.get("requested_downloads") or []]
        if not got:
            raise RuntimeError("no video")
        # "1080p" means the short side, so an upright 1080x1920 video is 1080p too.
        height = max(min(d.get("width") or d.get("height") or 0, d.get("height") or 0) for d in got)
        job.update(state="done", pct=100, title=info.get("title") or job["title"],
                   files=[Path(d["filepath"]).name for d in got],
                   height=height if job["quality"] != "audio" else 0)
    except yt_dlp.utils.DownloadCancelled:
        job["state"] = "cancelled"
    except Exception as e:  # one failed download must not stop the program
        job.update(state="failed", error=explain(e, job["url"]))
    if job["state"] == "cancelled":
        # Only here: while the exception is alive it keeps the file open, and Windows won't delete it.
        gc.collect()
        remove_partial(ids)


def public(job):
    return {k: v for k, v in job.items() if k != "cancel"}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status, body, ctype="application/json"):
        data = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", ctype + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.headers.get("Host") != HOST:  # another site pointing its name at this PC
            return self.reply(403, {"error": "forbidden"})
        path = urlsplit(self.path).path
        if path in PAGES:
            file, ctype = PAGES[path]
            return self.reply(200, file.read_bytes(), ctype)
        if path == "/api/jobs":
            with lock:
                rows = [public(j) for j in reversed(jobs.values())]
            return self.reply(200, {"jobs": rows, "ffmpeg": bool(find_ffmpeg()), "folder": str(OUT)})
        self.reply(404, {"error": "not found"})

    def do_POST(self):
        # Other websites open in the browser can send requests here, but not with our Origin.
        if self.headers.get("Host") != HOST or self.headers.get("Origin") != ORIGIN:
            return self.reply(403, {"error": "forbidden"})
        try:
            size = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(size)) if 0 < size < 10000 else {}
            if not isinstance(body, dict):
                raise ValueError
        except ValueError:
            return self.reply(400, {"error": "잘못된 요청입니다."})
        path = urlsplit(self.path).path
        if path == "/api/download":
            url, quality = clean_url(str(body.get("url", ""))), body.get("quality")
            if not url:
                return self.reply(400, {"error": "유튜브·인스타그램·X의 영상 게시물 주소를 넣어 주세요. 채널이나 재생목록 주소는 받을 수 없습니다."})
            if quality not in QUALITIES:
                return self.reply(400, {"error": "화질을 다시 골라 주세요."})
            with lock:
                if any(j["url"] == url and j["state"] in ("queued", "running", "merging") for j in jobs.values()):
                    return self.reply(409, {"error": "이미 받고 있는 영상입니다."})
            job = {"id": uuid.uuid4().hex, "url": url, "quality": quality, "title": "", "state": "queued",
                   "pct": None, "speed": None, "files": [], "height": 0, "error": "", "cancel": False}
            with lock:
                jobs[job["id"]] = job
            pool.submit(run, job)
            return self.reply(200, public(job))
        if path == "/api/cancel":
            job = jobs.get(str(body.get("id")))
            if job:
                job["cancel"] = True
            return self.reply(200, {})
        if path == "/api/open":
            OUT.mkdir(parents=True, exist_ok=True)
            os.startfile(OUT)
            return self.reply(200, {})
        self.reply(404, {"error": "not found"})


class Server(ThreadingHTTPServer):
    allow_reuse_address = False  # on Windows, reuse would let two copies share the port
    daemon_threads = True


def main():
    show = "--no-browser" not in sys.argv
    try:
        server = Server(("127.0.0.1", PORT), Handler)
    except OSError:
        print("이미 켜져 있습니다. 브라우저를 엽니다.")
        if show:
            webbrowser.open(ORIGIN)
        return
    print(f"유튜브 하이프 트래커 + 다운로드: {ORIGIN}\n저장 폴더: {OUT}\n이 창을 닫으면 다운로드 기능이 꺼집니다.", flush=True)
    if show:
        webbrowser.open(ORIGIN)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        os._exit(0)  # do not wait for running downloads


if __name__ == "__main__":
    main()
