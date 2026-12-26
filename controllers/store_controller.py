import json
from models.database import db
from models.homeproxy_model import HomeProxyModel
from models.order_model import OrderModel
from models.user_model import UserModel

# Default Mức 2 (Cắn sâu đẹp) retail prices for Rotating Proxies
DEFAULT_PRICE_OVERRIDES = {
    "fe35e88e-3347-4fda-ba15-2ea43a18c2d6": {"price": 6000, "originPrice": 8000},     # Proxy Xoay 1 ngày (gốc 3k -> lãi 3k)
    "78e1adbb-08db-490e-a638-82bf97b6312a": {"price": 35000, "originPrice": 45000},   # Proxy Xoay 1 tuần (gốc 21k -> lãi 14k)
    "2f80bba0-c495-4787-901d-8543f94fd855": {"price": 139000, "originPrice": 179000}, # Proxy Xoay 1 tháng (gốc 90k -> lãi 49k)
}


def get_price_overrides() -> dict:
    raw = db.get_setting("price_overrides", "")
    merged = {k: dict(v) for k, v in DEFAULT_PRICE_OVERRIDES.items()}
    if raw:
        try:
            saved = json.loads(raw)
            if isinstance(saved, dict):
                for k, v in saved.items():
                    if isinstance(v, dict) and int(v.get("price") or 0) > 0:
                        merged[str(k)] = {
                            "price": int(v["price"]),
                            "originPrice": int(v.get("originPrice") or v["price"]),
                        }
        except Exception:
            pass
    return merged


def _get_markup_percent() -> float:
    try:
        return max(0.0, float(db.get_setting("markup_percent", "0")))
    except Exception:
        return 0.0


def _apply_markup(price: int, markup: float) -> int:
    if markup <= 0:
        return int(price)
    raw = int(round(price * (1.0 + markup / 100.0)))
    return int(round(raw / 100.0) * 100)


def resolve_product_pricing(product: dict, markup: float, overrides: dict):
    pid = str(product.get("id") or "")
    base_price = int(product.get("price") or 0)
    base_origin = int(product.get("originPrice") or base_price)
    ov = overrides.get(pid)
    if ov and int(ov.get("price") or 0) > 0:
        sell = int(ov["price"])
        orig = max(sell, int(ov.get("originPrice") or sell))
        return sell, orig
    return _apply_markup(base_price, markup), _apply_markup(base_origin, markup)


def _billing_fixed_days(product: dict):
    unit = str((product.get("category") or {}).get("unit") or "ngày").lower()
    if "thang" in unit or "tháng" in unit:
        return 30
    if "tuan" in unit or "tuần" in unit:
        return 7
    return None


class StoreController:
    @staticmethod
    def health(ctx: dict):
        banner_url = db.get_setting("banner_url", "/assets/banner.jpg")
        banner_link = db.get_setting("banner_link", "https://baothu24.site")
        return 200, {
            "ok": True,
            "brand": "N/A proxy",
            "mode": "commercial",
            "supplierConnected": HomeProxyModel.is_configured(),
            "bannerUrl": banner_url,
            "bannerLink": banner_link,
        }, {}

    @staticmethod
    def list_products(ctx: dict):
        query = ctx.get("query") or {}
        cat_id = query.get("categoryTypeId")
        limit = int(query.get("limit") or 100)
        status, data = HomeProxyModel.get_products(limit=limit, category_type_id=cat_id)
        if status != 200:
            return status, {"message": data.get("message") or "Không thể tải danh sách gói proxy."}, {}

        markup = _get_markup_percent()
        overrides = get_price_overrides()
        products = []
        for p in data.get("data") or []:
            item = dict(p)
            sell_price, sell_origin = resolve_product_pricing(p, markup, overrides)
            item["price"] = sell_price
            item["originPrice"] = sell_origin
            # Strip supplier internal merchant metadata from public catalog
            item.pop("merchant", None)
            products.append(item)

        return 200, {
            "data": products,
            "total": len(products),
            "hasNextPage": False,
        }, {}

    @staticmethod
    def list_my_orders(ctx: dict):
        user = ctx.get("user")
        if not user:
            return 401, {"message": "Vui lòng đăng nhập để xem lịch sử đơn hàng."}, {}
        orders = OrderModel.list_orders_by_user(user["id"])
        return 200, {"data": orders, "total": len(orders)}, {}

    @staticmethod
    def create_order(ctx: dict):
        user = ctx.get("user")
        if not user:
            return 401, {"message": "Vui lòng đăng nhập để đặt mua proxy."}, {}

        body = ctx.get("body") or {}
        products_req = body.get("products")
        if not isinstance(products_req, list) or not products_req:
            return 422, {"message": "Danh sách sản phẩm đặt mua không hợp lệ."}, {}

        req_item = products_req[0]
        product_id = str((req_item.get("product") or {}).get("id") or req_item.get("productId") or "").strip()
        if not product_id:
            return 422, {"message": "Thiếu mã sản phẩm cần mua."}, {}

        # Fetch authoritative live product catalog
        p_status, p_data = HomeProxyModel.get_products(limit=100)
        if p_status != 200:
            return 502, {"message": "Không thể xác thực giá sản phẩm từ hệ thống."}, {}

        product = next((p for p in (p_data.get("data") or []) if str(p.get("id")) == product_id), None)
        if not product:
            return 404, {"message": "Gói proxy không tồn tại hoặc đã ngừng bán."}, {}

        markup = _get_markup_percent()
        overrides = get_price_overrides()
        unit_price, _ = resolve_product_pricing(product, markup, overrides)
        fixed_days = _billing_fixed_days(product)
        quantity = max(1, min(200, int(req_item.get("quantity") or 1)))
        days = fixed_days if fixed_days else max(1, min(365, int(req_item.get("dayOfUse") or 1)))
        total_price = unit_price * quantity if fixed_days else unit_price * quantity * days

        fresh_user = UserModel.find_by_id(user["id"])
        if fresh_user["balance"] < total_price:
            return 402, {
                "message": f"Số dư ví không đủ ({fresh_user['balance']:,}đ < {total_price:,}đ). Vui lòng nạp thêm tiền."
            }, {}

        # Build supplier payload
        supplier_item = {
            "dayOfUse": days,
            "password": str(req_item.get("password") or ""),
            "user": str(req_item.get("user") or ""),
            "protocolType": "SOCKS" if req_item.get("protocolType") == "SOCKS" else "HTTP",
            "quantity": quantity,
            "product": {"id": product_id},
        }
        if product.get("provider"):
            supplier_item["provider"] = str(product["provider"])
        loc = str(req_item.get("location") or "").strip()
        if loc and loc != "RANDOM":
            supplier_item["location"] = loc
        if req_item.get("rotateInterval") not in (None, ""):
            supplier_item["rotateInterval"] = int(req_item["rotateInterval"])

        s_status, s_data = HomeProxyModel.create_order(
            {"paymentMethod": "WALLET", "products": [supplier_item]}
        )
        if s_status not in (200, 201):
            msg = s_data.get("message") or "Hệ thống cung cấp tạm thời không thể khởi tạo proxy."
            if isinstance(msg, list):
                msg = ", ".join(str(x) for x in msg)
            return s_status if s_status >= 400 else 502, {"message": msg}, {}

        # Deduct customer balance after supplier confirms order
        updated_user = UserModel.adjust_balance(user["id"], -total_price, count_as_deposit=False)
        supplier_order_id = str(s_data.get("orderId") or s_data.get("id") or "")
        cat_type_id = int(((product.get("category") or {}).get("categorytype") or {}).get("id") or 1)

        order = OrderModel.create_order(
            user_id=user["id"],
            supplier_order_id=supplier_order_id,
            product_id=product_id,
            product_name=str(product.get("name") or "Proxy"),
            provider=str(product.get("provider") or ""),
            category_type_id=cat_type_id,
            quantity=quantity,
            days=days,
            unit_price=unit_price,
            total_price=total_price,
            status=str(s_data.get("status") or "SUCCESS"),
        )

        # Link newly minted proxies to this customer
        if supplier_order_id:
            lp_status, lp_data = HomeProxyModel.list_proxies(order_id=supplier_order_id, limit=quantity + 10)
            if lp_status == 200:
                pids = [int(x["id"]) for x in (lp_data.get("data") or []) if x.get("id") is not None]
                OrderModel.link_owned_proxies(user["id"], order["code"], supplier_order_id, pids)

        return 200, {
            "orderId": order["code"],
            "supplierOrderId": supplier_order_id,
            "status": order["status"],
            "amount": total_price,
            "order": order,
            "balance": updated_user["balance"] if updated_user else 0,
        }, {}
