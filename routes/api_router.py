import re
from controllers.admin_controller import AdminController
from controllers.auth_controller import AuthController
from controllers.proxy_controller import ProxyController
from controllers.store_controller import StoreController
from controllers.wallet_controller import WalletController


ROUTES = [
    # Health & Public Catalog
    ("GET", re.compile(r"^/health$"), StoreController.health),
    ("GET", re.compile(r"^/products$"), StoreController.list_products),
    # Authentication & Account
    ("GET", re.compile(r"^/auth/me$"), AuthController.me),
    ("POST", re.compile(r"^/auth/register$"), AuthController.register),
    ("POST", re.compile(r"^/auth/login$"), AuthController.login),
    ("POST", re.compile(r"^/auth/logout$"), AuthController.logout),
    ("POST", re.compile(r"^/auth/profile$"), AuthController.update_profile),
    ("POST", re.compile(r"^/auth/password$"), AuthController.change_password),
    # Commercial Orders
    ("GET", re.compile(r"^/orders$"), StoreController.list_my_orders),
    ("POST", re.compile(r"^/orders$"), StoreController.create_order),
    # Proxies & Key Xoay
    ("GET", re.compile(r"^/proxies$"), ProxyController.list_proxies),
    ("GET", re.compile(r"^/proxies/(?P<id>[^/]+)/rotate$"), ProxyController.rotate_proxy),
    ("POST", re.compile(r"^/proxies/change-info$"), ProxyController.change_info),
    ("POST", re.compile(r"^/proxies/renew$"), ProxyController.renew),
    ("GET", re.compile(r"^/key-rotate$"), ProxyController.key_rotate),
    # Wallet & Deposits
    ("GET", re.compile(r"^/deposits$"), WalletController.list_deposits),
    ("POST", re.compile(r"^/deposits$"), WalletController.create_deposit),
    # Admin Management
    ("GET", re.compile(r"^/admin/overview$"), AdminController.overview),
    ("POST", re.compile(r"^/admin/deposits/(?P<id>\d+)/review$"), AdminController.approve_deposit),
    ("POST", re.compile(r"^/admin/users/(?P<id>\d+)/balance$"), AdminController.adjust_user_balance),
    ("POST", re.compile(r"^/admin/settings/markup$"), AdminController.update_markup),
    ("POST", re.compile(r"^/admin/settings/banner$"), AdminController.update_banner),
    ("POST", re.compile(r"^/admin/settings/price$"), AdminController.update_product_price),
]


def parse_cookies(cookie_header: str) -> dict:
    out = {}
    if not cookie_header:
        return out
    for part in cookie_header.split(";"):
        if "=" in part:
            k, v = part.split("=", 1)
            out[k.strip()] = v.strip()
    return out


def dispatch_api(method: str, pathname: str, query: dict, headers, body=None):
    route_path = re.sub(r"^/api", "", pathname).rstrip("/") or "/"
    cookies = parse_cookies(headers.get("Cookie") or headers.get("cookie") or "")
    user = AuthController.get_current_user(cookies)

    for m, pattern, handler in ROUTES:
        if m != method:
            continue
        match = pattern.match(route_path)
        if match:
            ctx = {
                "method": method,
                "path": route_path,
                "params": match.groupdict(),
                "query": query,
                "headers": headers,
                "cookies": cookies,
                "user": user,
                "body": body if isinstance(body, dict) else {},
            }
            return handler(ctx)

    return 404, {"message": f"Không tìm thấy endpoint: {method} {route_path}"}, {}
