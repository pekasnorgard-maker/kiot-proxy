import json
import ssl
import urllib.error
import urllib.parse
import urllib.request
from config.env import Config


class HomeProxyModel:
    """Server-side supplier client for HomeProxy API v1 & v3 (credentials never leave backend)."""

    @staticmethod
    def is_configured() -> bool:
        return bool(Config.HOMEPROXY_API_TOKEN)

    @staticmethod
    def _request(url: str, method: str = "GET", with_auth: bool = True, with_merchant: bool = True, body=None):
        headers = {
            "Accept": "application/json",
            "User-Agent": "NAProxy-Commercial/2.0",
        }
        if with_auth and Config.HOMEPROXY_API_TOKEN:
            tok = Config.HOMEPROXY_API_TOKEN
            headers["Authorization"] = tok if tok.startswith("Bearer ") else f"Bearer {tok}"
        if with_merchant and Config.HOMEPROXY_MERCHANT_ID:
            headers["x-merchant-id"] = Config.HOMEPROXY_MERCHANT_ID

        data_bytes = None
        if body is not None:
            headers["Content-Type"] = "application/json"
            data_bytes = json.dumps(body).encode("utf-8")

        req = urllib.request.Request(url, data=data_bytes, headers=headers, method=method)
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
            return 502, {"message": "Không thể kết nối tới hệ thống cung cấp proxy.", "detail": str(e)}

    @classmethod
    def get_supplier_account(cls):
        return cls._request(f"{Config.HOMEPROXY_API_BASE}/auth/me", method="GET")

    @classmethod
    def get_products(cls, limit: int = 100, category_type_id=None):
        params = {"limit": str(limit)}
        if category_type_id:
            params["filters"] = json.dumps({"category": {"categorytype": {"id": int(category_type_id)}}})
        qs = urllib.parse.urlencode(params)
        return cls._request(f"{Config.HOMEPROXY_API_BASE}/products?{qs}", method="GET")

    @classmethod
    def create_order(cls, payload: dict):
        return cls._request(f"{Config.HOMEPROXY_API_BASE}/orders", method="POST", body=payload)

    @classmethod
    def list_proxies(cls, category_type_id=None, order_id: str = "", page: int = 1, limit: int = 100):
        params = {
            "sort": json.dumps([{"orderBy": "createdAt", "order": "desc"}]),
            "page": str(page),
            "limit": str(limit),
        }
        if category_type_id and str(category_type_id) != "all":
            params["filters"] = json.dumps(
                {"proxy": {"ipaddress": {"categorytype": {"id": int(category_type_id)}}}}
            )
        url = f"{Config.HOMEPROXY_API_BASE}/users/proxies?{urllib.parse.urlencode(params)}"
        if order_id:
            url += f"&filter=orderId:$eq:string:{urllib.parse.quote(order_id.strip())}"
        return cls._request(url, method="GET")

    @classmethod
    def rotate_proxy(cls, proxy_id):
        pid = urllib.parse.quote(str(proxy_id))
        return cls._request(f"{Config.HOMEPROXY_API_BASE}/proxies/{pid}/rotate", method="GET", with_merchant=False)

    @classmethod
    def change_info_proxies(cls, payload: dict):
        return cls._request(f"{Config.HOMEPROXY_API_BASE}/orders/change-info-proxies", method="POST", body=payload)

    @classmethod
    def renew_proxies(cls, payload: dict):
        return cls._request(f"{Config.HOMEPROXY_API_BASE}/orders/renewal-proxies", method="POST", body=payload)

    @classmethod
    def create_supplier_deposit(cls, amount: int):
        return cls._request(
            f"{Config.HOMEPROXY_API_BASE}/transactions",
            method="POST",
            with_merchant=False,
            body={"amount": int(amount)},
        )

    @classmethod
    def key_rotate(cls, key: str, check_only: bool = False):
        url = f"{Config.HOMEPROXY_ROTATE_BASE}/users/rotatev2?token={urllib.parse.quote(key)}"
        if check_only:
            url += "&checkOnly=true"
        return cls._request(url, method="GET", with_auth=False, with_merchant=False)
