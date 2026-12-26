import json
from models.database import db
from models.homeproxy_model import HomeProxyModel
from models.order_model import OrderModel
from models.user_model import UserModel
from controllers.store_controller import get_price_overrides


class AdminController:
    @staticmethod
    def _require_admin(ctx: dict):
        user = ctx.get("user")
        if not user:
            return 401, {"message": "Vui lòng đăng nhập."}
        if user.get("role") != "admin":
            return 403, {"message": "Chức năng chỉ dành cho quản trị viên."}
        return None

    @staticmethod
    def overview(ctx: dict):
        err = AdminController._require_admin(ctx)
        if err:
            return err[0], err[1], {}

        stats = OrderModel.get_stats()
        markup = float(db.get_setting("markup_percent", "0") or 0)
        supplier_balance = None
        supplier_status = "DISCONNECTED"

        if HomeProxyModel.is_configured():
            s_code, s_data = HomeProxyModel.get_supplier_account()
            if s_code == 200:
                supplier_balance = int(float(s_data.get("coin") or 0))
                supplier_status = "CONNECTED"
            else:
                supplier_status = f"ERROR ({s_code})"

        return 200, {
            "stats": stats,
            "markupPercent": markup,
            "priceOverrides": get_price_overrides(),
            "bannerUrl": db.get_setting("banner_url", "/assets/banner.jpg"),
            "bannerLink": db.get_setting("banner_link", "https://baothu24.site"),
            "supplierStatus": supplier_status,
            "supplierBalance": supplier_balance,
            "users": UserModel.list_all(),
            "deposits": OrderModel.list_all_deposits(),
            "orders": OrderModel.list_all_orders(),
        }, {}

    @staticmethod
    def approve_deposit(ctx: dict):
        err = AdminController._require_admin(ctx)
        if err:
            return err[0], err[1], {}

        dep_id = ctx.get("params", {}).get("id")
        body = ctx.get("body") or {}
        action = str(body.get("action") or "APPROVE").upper()
        new_status = "APPROVED" if action == "APPROVE" else "REJECTED"

        result = OrderModel.update_deposit_status(int(dep_id), new_status)
        if not result:
            return 404, {"message": "Không tìm thấy lệnh nạp tiền."}, {}
        if result["alreadyProcessed"]:
            return 409, {"message": "Lệnh nạp tiền này đã được xử lý trước đó."}, {}

        dep = result["deposit"]
        if new_status == "APPROVED":
            UserModel.adjust_balance(dep["userId"], dep["amount"], count_as_deposit=True)

        return 200, {
            "message": "Đã duyệt & cộng tiền vào ví khách hàng!" if new_status == "APPROVED" else "Đã từ chối lệnh nạp tiền.",
            "deposit": dep,
        }, {}

    @staticmethod
    def adjust_user_balance(ctx: dict):
        err = AdminController._require_admin(ctx)
        if err:
            return err[0], err[1], {}

        user_id = int(ctx.get("params", {}).get("id") or 0)
        body = ctx.get("body") or {}
        try:
            delta = int(round(float(body.get("delta", 0))))
        except Exception:
            delta = 0
        if delta == 0:
            return 422, {"message": "Số tiền điều chỉnh phải khác 0."}, {}

        updated = UserModel.adjust_balance(user_id, delta, count_as_deposit=(delta > 0))
        if updated is None:
            return 404, {"message": "Không tìm thấy người dùng."}, {}
        if updated is False:
            return 422, {"message": "Số dư sau khi trừ không thể nhỏ hơn 0đ."}, {}

        return 200, {"message": "Đã cập nhật số dư thành công!", "user": updated}, {}

    @staticmethod
    def update_markup(ctx: dict):
        err = AdminController._require_admin(ctx)
        if err:
            return err[0], err[1], {}

        body = ctx.get("body") or {}
        try:
            markup = float(body.get("markupPercent", 0))
        except Exception:
            return 422, {"message": "Tỷ lệ lợi nhuận không hợp lệ."}, {}
        if markup < 0 or markup > 500:
            return 422, {"message": "Tỷ lệ lợi nhuận phải nằm trong khoảng 0% - 500%."}, {}

        db.set_setting("markup_percent", str(markup))
        return 200, {"message": f"Đã cập nhật biên lợi nhuận bán lẻ: +{markup}%.", "markupPercent": markup}, {}

    @staticmethod
    def update_banner(ctx: dict):
        err = AdminController._require_admin(ctx)
        if err:
            return err[0], err[1], {}
        body = ctx.get("body") or {}
        url = str(body.get("bannerUrl") or "").strip()
        link = str(body.get("bannerLink") or "").strip()
        db.set_setting("banner_url", url)
        db.set_setting("banner_link", link)
        return 200, {
            "message": "Đã cập nhật Banner trang chủ!" if url else "Đã gỡ ảnh Banner (hiển thị khung chờ).",
            "bannerUrl": url,
            "bannerLink": link,
        }, {}

    @staticmethod
    def update_product_price(ctx: dict):
        err = AdminController._require_admin(ctx)
        if err:
            return err[0], err[1], {}
        body = ctx.get("body") or {}
        pid = str(body.get("productId") or "").strip()
        try:
            price = int(round(float(body.get("price") or 0)))
            origin_price = int(round(float(body.get("originPrice") or price)))
        except Exception:
            return 422, {"message": "Giá bán không hợp lệ."}, {}
        if not pid or price < 1000:
            return 422, {"message": "Thiếu mã sản phẩm hoặc giá bán phải >= 1,000đ."}, {}

        overrides = get_price_overrides()
        overrides[pid] = {"price": price, "originPrice": max(price, origin_price)}
        db.set_setting("price_overrides", json.dumps(overrides))
        return 200, {"message": f"Đã cập nhật giá bán gói: {price:,}đ!", "priceOverrides": overrides}, {}
