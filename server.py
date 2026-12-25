#!/usr/bin/env python3
"""
Kiot Proxy — Zero-dependency Python 3 server (mirrors server.js & api/index.js).
Serves ./public static storefront and proxies /api/* to HomeProxy API.
"""
import json
import mimetypes
import os
import re
import ssl
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
DEFAULT_API_BASE = "https://api.homeproxy.vn/api/v1"
DEFAULT_ROTATE_BASE = "https://api-proxy.homeproxy.vn/v3"


def load_env_file(env_path: Path):
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip()
        if (val.startswith('"') and val.endswith('"')) or (val.startswith("'") and val.endswith("'")):
            val = val[1:-1]
        if key not in os.environ:
            os.environ[key] = val


load_env_file(BASE_DIR / ".env")


def mask_token(token: str) -> str:
    if not token:
        return ""
    if len(token) <= 14:
        return "***"
    return f"{token[:10]}...{token[-6:]}"


def resolve_credentials(headers):
    env_token = os.environ.get("HOMEPROXY_API_TOKEN", "").strip()
    env_merchant = os.environ.get("HOMEPROXY_MERCHANT_ID", "").strip()
    allow_client = os.environ.get("ALLOW_CLIENT_CREDENTIALS", "true").strip().lower() != "false"

    client_token = (headers.get("x-api-token") or "").strip() if allow_client else ""
    client_merchant = (headers.get("x-merchant-id") or "").strip() if allow_client else ""

    token = client_token or env_token
    merchant_id = client_merchant or env_merchant

    return {
        "token": token,
        "merchant_id": merchant_id,
        "source": "client" if client_token else ("server" if env_token else "none"),
        "allow_client": allow_client,
        "has_server_token": bool(env_token),
        "api_base": os.environ.get("HOMEPROXY_API_BASE", DEFAULT_API_BASE).strip().rstrip("/"),
        "rotate_base": os.environ.get("HOMEPROXY_ROTATE_BASE", DEFAULT_ROTATE_BASE).strip().rstrip("/"),
    }


def upstream_request(url: str, method: str = "GET", token: str = "", merchant_id: str = "", body=None):
    req_headers = {
        "Accept": "application/json",
        "User-Agent": "KiotProxy/1.0",
    }
    if token:
        req_headers["Authorization"] = token if token.startswith("Bearer ") else f"Bearer {token}"
    if merchant_id:
        req_headers["x-merchant-id"] = merchant_id
    data_bytes = None
    if body is not None:
        req_headers["Content-Type"] = "application/json"
        data_bytes = json.dumps(body).encode("utf-8")

    req = urllib.request.Request(url, data=data_bytes, headers=req_headers, method=method)
    ctx = ssl.create_default_context()
    try:
        with urllib.request.urlopen(req, context=ctx, timeout=25) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            try:
                parsed = json.loads(raw) if raw else {}
            except Exception:
                parsed = {"raw": raw}
            return resp.status, parsed
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(raw) if raw else {"message": e.reason}
        except Exception:
            parsed = {"message": raw or e.reason}
        return e.code, parsed
    except Exception as e:
        return 502, {"message": "Không thể kết nối tới HomeProxy API.", "detail": str(e)}


class KiotProxyHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        print(f"[KiotProxy] {self.address_string()} - {format % args}")

    def send_json(self, status: int, payload):
        encoded = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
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
            self.handle_api("GET", parsed)
        else:
            self.serve_static(parsed.path)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self.handle_api("POST", parsed)
        else:
            self.send_json(405, {"message": "Method Not Allowed"})

    def serve_static(self, url_path: str):
        rel = url_path.lstrip("/") or "index.html"
        target = (PUBLIC_DIR / rel).resolve()
        if not str(target).startswith(str(PUBLIC_DIR.resolve())):
            self.send_response(403)
            self.end_headers()
            return
        if not target.exists() or target.is_dir():
            target = PUBLIC_DIR / "index.html"
        content = target.read_bytes()
        mime, _ = mimetypes.guess_type(str(target))
        content_type = mime or "application/octet-stream"
        if content_type.startswith("text/") or content_type in ("application/javascript", "application/json"):
            content_type += "; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def handle_api(self, method: str, parsed):
        route = re.sub(r"^/api", "", parsed.path).rstrip("/") or "/"
        query = {k: v[0] for k, v in urllib.parse.parse_qs(parsed.query).items()}
        creds = resolve_credentials(self.headers)
        body = self.read_json_body() if method == "POST" else None

        if method == "GET" and route == "/health":
            return self.send_json(
                200,
                {
                    "ok": True,
                    "connected": bool(creds["token"]),
                    "source": creds["source"],
                    "hasServerToken": creds["has_server_token"],
                    "allowClientCredentials": creds["allow_client"],
                    "maskedToken": mask_token(creds["token"]),
                    "merchantId": creds["merchant_id"],
                    "apiBase": creds["api_base"],
                },
            )

        if method == "GET" and route == "/key-rotate":
            key = (query.get("token") or "").strip()
            if not key:
                return self.send_json(400, {"message": "Vui lòng nhập Key Xoay (token)."})
            check_only = query.get("checkOnly") in ("true", "1")
            target_url = f"{creds['rotate_base']}/users/rotatev2?token={urllib.parse.quote(key)}"
            if check_only:
                target_url += "&checkOnly=true"
            status, data = upstream_request(target_url, method="GET")
            return self.send_json(status, data)

        if not creds["token"]:
            return self.send_json(
                401,
                {
                    "message": "Chưa cấu hình HomeProxy API Token. Vui lòng thêm HOMEPROXY_API_TOKEN trong .env hoặc nhập tại mục Cài đặt API."
                },
            )

        if method == "GET" and route == "/me":
            status, data = upstream_request(
                f"{creds['api_base']}/auth/me",
                method="GET",
                token=creds["token"],
                merchant_id=creds["merchant_id"],
            )
            return self.send_json(status, data)

        if method == "POST" and route == "/deposit":
            try:
                amount = float(body.get("amount", 0))
            except Exception:
                amount = 0
            if amount < 10000:
                return self.send_json(422, {"message": "Số tiền nạp tối thiểu là 10,000 VNĐ."})
            status, data = upstream_request(
                f"{creds['api_base']}/transactions",
                method="POST",
                token=creds["token"],
                merchant_id=creds["merchant_id"],
                body={"amount": round(amount)},
            )
            return self.send_json(status, data)

        if method == "GET" and route == "/products":
            params = {"limit": query.get("limit", "100")}
            if query.get("page"):
                params["page"] = query["page"]
            if query.get("categoryTypeId"):
                params["filters"] = json.dumps(
                    {"category": {"categorytype": {"id": int(query["categoryTypeId"])}}}
                )
            qs = urllib.parse.urlencode(params)
            status, data = upstream_request(
                f"{creds['api_base']}/products?{qs}",
                method="GET",
                token=creds["token"],
                merchant_id=creds["merchant_id"],
            )
            return self.send_json(status, data)

        if method == "POST" and route == "/orders":
            products = body.get("products") if isinstance(body, dict) else None
            if not isinstance(products, list) or not products:
                return self.send_json(422, {"message": "Danh sách sản phẩm đặt mua không hợp lệ."})
            cleaned = []
            for item in products:
                pid = (item.get("product") or {}).get("id") or item.get("productId") or ""
                clean = {
                    "dayOfUse": int(item.get("dayOfUse") or 1),
                    "password": str(item.get("password") or ""),
                    "user": str(item.get("user") or ""),
                    "protocolType": "SOCKS" if item.get("protocolType") == "SOCKS" else "HTTP",
                    "quantity": max(1, int(item.get("quantity") or 1)),
                    "product": {"id": str(pid)},
                }
                if item.get("provider"):
                    clean["provider"] = str(item["provider"])
                if item.get("location") and item["location"] != "RANDOM":
                    clean["location"] = str(item["location"])
                if item.get("rotateInterval") not in (None, ""):
                    clean["rotateInterval"] = int(item["rotateInterval"])
                cleaned.append(clean)
            payload = {
                "paymentMethod": body.get("paymentMethod") or "WALLET",
                "products": cleaned,
            }
            status, data = upstream_request(
                f"{creds['api_base']}/orders",
                method="POST",
                token=creds["token"],
                merchant_id=creds["merchant_id"],
                body=payload,
            )
            return self.send_json(status, data)

        if method == "GET" and route == "/proxies":
            params = {
                "sort": json.dumps([{"orderBy": "createdAt", "order": "desc"}]),
                "page": query.get("page", "1"),
                "limit": query.get("limit", "50"),
            }
            cat_id = query.get("categoryTypeId")
            if cat_id and cat_id != "all":
                params["filters"] = json.dumps(
                    {"proxy": {"ipaddress": {"categorytype": {"id": int(cat_id)}}}}
                )
            url = f"{creds['api_base']}/users/proxies?{urllib.parse.urlencode(params)}"
            if query.get("orderId"):
                url += f"&filter=orderId:$eq:string:{urllib.parse.quote(query['orderId'].strip())}"
            status, data = upstream_request(
                url,
                method="GET",
                token=creds["token"],
                merchant_id=creds["merchant_id"],
            )
            return self.send_json(status, data)

        m = re.match(r"^/proxies/([^/]+)/rotate$", route)
        if method == "GET" and m:
            pid = urllib.parse.quote(m.group(1))
            status, data = upstream_request(
                f"{creds['api_base']}/proxies/{pid}/rotate",
                method="GET",
                token=creds["token"],
            )
            return self.send_json(status, data)

        if method == "POST" and route == "/proxies/change-info":
            ids = body.get("userProxyIds") if isinstance(body, dict) else None
            if not isinstance(ids, list) or not ids:
                return self.send_json(422, {"message": "Vui lòng chọn ít nhất một proxy để cập nhật."})
            payload = {"userProxyIds": [int(x) for x in ids]}
            if body.get("username"):
                payload["username"] = str(body["username"])
            if body.get("password"):
                payload["password"] = str(body["password"])
            if body.get("protocol"):
                payload["protocol"] = "SOCKS" if body["protocol"] == "SOCKS" else "HTTP"
            if body.get("rotateInterval") not in (None, ""):
                payload["rotateInterval"] = int(body["rotateInterval"])
            status, data = upstream_request(
                f"{creds['api_base']}/orders/change-info-proxies",
                method="POST",
                token=creds["token"],
                merchant_id=creds["merchant_id"],
                body=payload,
            )
            return self.send_json(status, data)

        if method == "POST" and route == "/proxies/renew":
            ids = body.get("userProxyIds") if isinstance(body, dict) else None
            if not isinstance(ids, list) or not ids:
                return self.send_json(422, {"message": "Vui lòng chọn ít nhất một proxy để gia hạn."})
            try:
                days = int(body.get("dayOfRenewal") or 0)
            except Exception:
                days = 0
            if days < 1:
                return self.send_json(422, {"message": "Số ngày gia hạn phải lớn hơn hoặc bằng 1."})
            payload = {
                "userProxyIds": [int(x) for x in ids],
                "dayOfRenewal": days,
                "isRenewal": False,
                "categoryTypeId": int(body.get("categoryTypeId") or 1),
            }
            status, data = upstream_request(
                f"{creds['api_base']}/orders/renewal-proxies",
                method="POST",
                token=creds["token"],
                merchant_id=creds["merchant_id"],
                body=payload,
            )
            return self.send_json(status, data)

        return self.send_json(404, {"message": f"Không tìm thấy API endpoint: {method} {route}"})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "3000"))
    server = ThreadingHTTPServer(("0.0.0.0", port), KiotProxyHandler)
    print(f"Kiot Proxy (Python) running at http://localhost:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down...")
        server.server_close()
