from models.homeproxy_model import HomeProxyModel
from models.order_model import OrderModel


class ProxyController:
    @staticmethod
    def _ensure_ownership(user: dict, proxy_ids):
        if user["role"] == "admin":
            return True
        owned = OrderModel.get_owned_proxy_ids(user["id"])
        return all(int(pid) in owned for pid in proxy_ids)

    @staticmethod
    def list_proxies(ctx: dict):
        user = ctx.get("user")
        if not user:
            return 401, {"message": "Vui lòng đăng nhập để xem danh sách proxy đã mua."}, {}

        query = ctx.get("query") or {}
        cat_id = query.get("categoryTypeId", "all")
        order_filter = str(query.get("orderId") or "").strip()

        # Non-admin customers only see proxies linked to their account
        owned_ids = None if user["role"] == "admin" else OrderModel.get_owned_proxy_ids(user["id"])
        if owned_ids is not None and not owned_ids:
            return 200, {"data": [], "total": 0, "hasNextPage": False}, {}

        status, data = HomeProxyModel.list_proxies(
            category_type_id=cat_id,
            order_id=order_filter if user["role"] == "admin" else "",
            page=int(query.get("page") or 1),
            limit=int(query.get("limit") or 100),
        )
        if status != 200:
            return status, {"message": data.get("message") or "Không thể tải danh sách proxy."}, {}

        items = data.get("data") or []
        if owned_ids is not None:
            items = [x for x in items if x.get("id") is not None and int(x["id"]) in owned_ids]

        return 200, {"data": items, "total": len(items), "hasNextPage": False}, {}

    @staticmethod
    def rotate_proxy(ctx: dict):
        user = ctx.get("user")
        if not user:
            return 401, {"message": "Vui lòng đăng nhập."}, {}

        proxy_id = ctx.get("params", {}).get("id")
        if not proxy_id:
            return 400, {"message": "Thiếu ID proxy."}, {}

        try:
            pid_int = int(proxy_id)
        except Exception:
            return 400, {"message": "ID proxy không hợp lệ."}, {}

        if not ProxyController._ensure_ownership(user, [pid_int]):
            return 403, {"message": "Bạn không có quyền thao tác trên proxy này."}, {}

        status, data = HomeProxyModel.rotate_proxy(pid_int)
        return status, data, {}

    @staticmethod
    def change_info(ctx: dict):
        user = ctx.get("user")
        if not user:
            return 401, {"message": "Vui lòng đăng nhập."}, {}

        body = ctx.get("body") or {}
        ids = body.get("userProxyIds")
        if not isinstance(ids, list) or not ids:
            return 422, {"message": "Vui lòng chọn ít nhất một proxy để cập nhật."}, {}

        int_ids = [int(x) for x in ids]
        if not ProxyController._ensure_ownership(user, int_ids):
            return 403, {"message": "Bạn không có quyền chỉnh sửa một số proxy đã chọn."}, {}

        payload = {"userProxyIds": int_ids}
        if body.get("username"):
            payload["username"] = str(body["username"])
        if body.get("password"):
            payload["password"] = str(body["password"])
        if body.get("protocol"):
            payload["protocol"] = "SOCKS" if body["protocol"] == "SOCKS" else "HTTP"
        if body.get("rotateInterval") not in (None, ""):
            payload["rotateInterval"] = int(body["rotateInterval"])

        status, data = HomeProxyModel.change_info_proxies(payload)
        return status, data, {}

    @staticmethod
    def renew(ctx: dict):
        user = ctx.get("user")
        if not user:
            return 401, {"message": "Vui lòng đăng nhập."}, {}

        body = ctx.get("body") or {}
        ids = body.get("userProxyIds")
        if not isinstance(ids, list) or not ids:
            return 422, {"message": "Vui lòng chọn ít nhất một proxy để gia hạn."}, {}

        int_ids = [int(x) for x in ids]
        if not ProxyController._ensure_ownership(user, int_ids):
            return 403, {"message": "Bạn không có quyền gia hạn một số proxy đã chọn."}, {}

        try:
            days = int(body.get("dayOfRenewal") or 0)
        except Exception:
            days = 0
        if days < 1:
            return 422, {"message": "Số ngày gia hạn phải lớn hơn hoặc bằng 1."}, {}

        payload = {
            "userProxyIds": int_ids,
            "dayOfRenewal": days,
            "isRenewal": False,
            "categoryTypeId": int(body.get("categoryTypeId") or 1),
        }
        status, data = HomeProxyModel.renew_proxies(payload)
        return status, data, {}

    @staticmethod
    def key_rotate(ctx: dict):
        query = ctx.get("query") or {}
        key = str(query.get("token") or "").strip()
        if not key:
            return 400, {"message": "Vui lòng nhập Key Xoay (token)."}, {}
        check_only = query.get("checkOnly") in ("true", "1")
        status, data = HomeProxyModel.key_rotate(key, check_only=check_only)
        return status, data, {}
