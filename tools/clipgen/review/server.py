#!/usr/bin/env python3
"""Label review page for generated eval clips (P45). Python 3 stdlib only; runs on the owner's LAN Pi.

  python3 server.py --dir . --host 0.0.0.0 --port 8790

Serves index.html, the clips under clips/, GET /api/queue (queue.json with each clip's verdict) and
POST /api/review {id, verdict: keep|wrong|unusable, note, labels}. Verdicts go to review.json, written
atomically. A verdict counts only while the clip's labels are the ones it was given for; after a relabel the
clip shows as unreviewed again, with the old verdict as "previous". LAN only, no login: it holds only
synthetic clips and their labels.
"""
import argparse, json, mimetypes, os, re, tempfile, threading
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

VERDICTS = ("keep", "wrong", "unusable")
mimetypes.add_type("audio/mpeg", ".mp3")


class Store:
    def __init__(self, root: Path):
        self.root, self.lock = root, threading.Lock()

    def queue(self) -> list:
        try:
            return json.loads((self.root / "queue.json").read_text())["clips"]
        except FileNotFoundError:
            return []

    def reviews(self) -> dict:
        try:
            return json.loads((self.root / "review.json").read_text())
        except FileNotFoundError:
            return {}

    def view(self) -> list:
        rev = self.reviews()
        out = []
        for c in self.queue():
            c = dict(c)
            r = rev.get(c["id"])
            if r and r.get("labels") == c["labels"]:
                c["verdict"] = r
            elif r:
                c["previous"] = r
            out.append(c)
        return out

    def save(self, body: dict):
        """(status, record or error message)."""
        clip = next((c for c in self.queue() if c["id"] == body.get("id")), None)
        if clip is None:
            return 400, "unknown clip id"
        if body.get("verdict") not in VERDICTS:
            return 400, f"verdict must be one of {', '.join(VERDICTS)}"
        if body.get("labels") != clip["labels"]:
            return 409, "labels changed since this page loaded; reload"
        rec = {"verdict": body["verdict"], "note": str(body.get("note", ""))[:2000], "labels": clip["labels"],
               "at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
        with self.lock:
            rev = self.reviews()
            rev[clip["id"]] = rec
            fd, tmp = tempfile.mkstemp(dir=self.root, prefix=".review-", suffix=".json")
            with os.fdopen(fd, "w") as f:
                json.dump(rev, f, indent=1, sort_keys=True)
                f.flush()
                os.fsync(f.fileno())
            os.replace(tmp, self.root / "review.json")
        return 200, rec


def make_server(root: Path, host: str, port: int) -> ThreadingHTTPServer:
    root = Path(root).resolve()
    store = Store(root)
    clips_dir = root / "clips"

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *a):  # quiet; systemd keeps errors only
            pass

        def send(self, status: int, body: bytes, ctype: str, extra=None):
            self.send_response(status)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(body)

        def json(self, status: int, obj):
            self.send(status, json.dumps(obj).encode(), "application/json")

        def do_GET(self):
            path = unquote(urlsplit(self.path).path)
            if path in ("/", "/index.html"):
                return self.send(200, (root / "index.html").read_bytes(), "text/html; charset=utf-8")
            if path == "/api/queue":
                return self.json(200, {"clips": store.view()})
            if path.startswith("/clips/"):
                f = (clips_dir / path[len("/clips/"):]).resolve()
                if clips_dir not in f.parents or not f.is_file():
                    return self.send(404, b"not found", "text/plain")
                return self.file(f)
            self.send(404, b"not found", "text/plain")

        def file(self, f: Path):
            data = f.read_bytes()
            ctype = mimetypes.guess_type(f.name)[0] or "application/octet-stream"
            m = re.fullmatch(r"bytes=(\d*)-(\d*)", self.headers.get("Range", ""))
            if not m or not (m.group(1) or m.group(2)):
                return self.send(200, data, ctype, {"Accept-Ranges": "bytes"})
            n = len(data)
            if m.group(1):
                start, end = int(m.group(1)), int(m.group(2) or n - 1)
            else:
                start, end = max(0, n - int(m.group(2))), n - 1
            end = min(end, n - 1)
            if start > end:
                return self.send(416, b"", ctype, {"Content-Range": f"bytes */{n}"})
            self.send(206, data[start:end + 1], ctype, {"Accept-Ranges": "bytes", "Content-Range": f"bytes {start}-{end}/{n}"})

        def do_POST(self):
            if urlsplit(self.path).path != "/api/review":
                return self.send(404, b"not found", "text/plain")
            try:
                body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
            except (ValueError, json.JSONDecodeError):
                return self.json(400, {"error": "bad JSON"})
            status, res = store.save(body if isinstance(body, dict) else {})
            self.json(status, res if status == 200 else {"error": res})

    return ThreadingHTTPServer((host, port), Handler)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dir", default=str(Path(__file__).resolve().parent))
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=8790)
    a = ap.parse_args()
    srv = make_server(Path(a.dir), a.host, a.port)
    print(f"review page on http://{a.host}:{a.port}/", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
