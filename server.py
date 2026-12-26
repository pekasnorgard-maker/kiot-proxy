#!/usr/bin/env python3
"""
N/A proxy — Commercial MVC Server (Python 3 zero-dependency).
Entry point wiring Views (./views) and MVC API Router (./routes/api_router.py).
"""
import json
import mimetypes
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from config.env import Config, VIEWS_DIR
from routes.api_router import dispatch_api

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")


class NAProxyMVCServer(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        print(f"[N/A proxy] {self.address_string()} - {format % args}")

    def send_json(self, status: int, payload, extra_headers=None):
        encoded = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def read_json_body(self):
        length = int(self.headers.get("Content-Length") or "0")
        if length <= 0:
            return {}
        if length > 1024 * 1024:
            raise ValueError("Request body too large")
        raw = self.rfile.read(length).decode("utf-8", errors="replace").strip()
        if not raw:
            return {}
        try:
            return json.loads(raw)
        except Exception:
            return {}

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self._handle_api("GET", parsed)
        else:
            self._serve_view(parsed.path)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self._handle_api("POST", parsed)
        else:
            self.send_json(405, {"message": "Method Not Allowed"})

    def _handle_api(self, method: str, parsed):
        query = {k: v[0] for k, v in urllib.parse.parse_qs(parsed.query).items()}
        body = self.read_json_body() if method == "POST" else {}
        try:
            status, data, extra_headers = dispatch_api(method, parsed.path, query, self.headers, body)
            self.send_json(status, data, extra_headers)
        except Exception as e:
            self.send_json(500, {"message": "Lỗi hệ thống máy chủ.", "detail": str(e)})

    def _serve_view(self, url_path: str):
        rel = url_path.lstrip("/") or "index.html"
        target = (VIEWS_DIR / rel).resolve()
        if not str(target).startswith(str(VIEWS_DIR.resolve())):
            self.send_response(403)
            self.end_headers()
            return
        if not target.exists() or target.is_dir():
            target = VIEWS_DIR / "index.html"
        content = target.read_bytes()
        mime, _ = mimetypes.guess_type(str(target))
        content_type = mime or "application/octet-stream"
        if content_type.startswith("text/") or content_type in ("application/javascript", "application/json"):
            content_type += "; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)


if __name__ == "__main__":
    server = ThreadingHTTPServer(("0.0.0.0", Config.PORT), NAProxyMVCServer)
    print(f"N/A proxy (Commercial MVC Python) running at http://localhost:{Config.PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down...")
        server.server_close()
