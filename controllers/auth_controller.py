import re
import sqlite3
from config.env import Config
from models.user_model import (
    UserModel,
    create_session_token,
    verify_password,
    verify_session_token,
)

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
USER_RE = re.compile(r"^[a-zA-Z0-9_.-]{3,32}$")


def build_session_cookie(token: str, max_age: int = None) -> str:
    ttl = Config.SESSION_TTL_SECONDS if max_age is None else max_age
    return f"{Config.SESSION_COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={ttl}"


class AuthController:
    @staticmethod
    def get_current_user(cookies: dict):
        token = cookies.get(Config.SESSION_COOKIE, "")
        payload = verify_session_token(token)
        if not payload:
            return None
        return UserModel.find_by_id(payload["uid"])

    @staticmethod
    def me(ctx: dict):
        user = ctx.get("user")
        if not user:
            return 200, {"authenticated": False, "user": None}, {}
        return 200, {"authenticated": True, "user": user}, {}

    @staticmethod
    def register(ctx: dict):
        body = ctx.get("body") or {}
        username = str(body.get("username") or "").strip()
        email = str(body.get("email") or "").strip().lower()
        password = str(body.get("password") or "")
        full_name = str(body.get("fullName") or "").strip()
        phone = str(body.get("phone") or "").strip()

        if not USER_RE.match(username):
            return 422, {"message": "Tên đăng nhập phải từ 3-32 ký tự (chữ, số, _, ., -)."}, {}
        if not EMAIL_RE.match(email):
            return 422, {"message": "Địa chỉ email không hợp lệ."}, {}
        if len(password) < 6:
            return 422, {"message": "Mật khẩu phải có ít nhất 6 ký tự."}, {}

        try:
            user = UserModel.create(
                username=username,
                email=email,
                password=password,
                full_name=full_name or username,
                phone=phone,
                role="user",
            )
        except sqlite3.IntegrityError:
            return 409, {"message": "Tên đăng nhập hoặc email đã được sử dụng."}, {}

        token = create_session_token(user["id"], user["role"])
        return 201, {"message": "Đăng ký tài khoản thành công!", "user": user}, {
            "Set-Cookie": build_session_cookie(token)
        }

    @staticmethod
    def login(ctx: dict):
        body = ctx.get("body") or {}
        identifier = str(body.get("identifier") or body.get("email") or body.get("username") or "").strip()
        password = str(body.get("password") or "")

        if not identifier or not password:
            return 422, {"message": "Vui lòng nhập tài khoản và mật khẩu."}, {}

        row = UserModel.find_by_login(identifier)
        if not row or not verify_password(password, row["password_hash"]):
            return 401, {"message": "Tài khoản hoặc mật khẩu không chính xác."}, {}

        if row["status"] != "ACTIVE":
            return 403, {"message": "Tài khoản đang bị tạm khóa. Vui lòng liên hệ hỗ trợ."}, {}

        user = UserModel.serialize(row)
        token = create_session_token(user["id"], user["role"])
        return 200, {"message": "Đăng nhập thành công!", "user": user}, {
            "Set-Cookie": build_session_cookie(token)
        }

    @staticmethod
    def logout(ctx: dict):
        return 200, {"message": "Đã đăng xuất."}, {
            "Set-Cookie": build_session_cookie("", max_age=0)
        }

    @staticmethod
    def update_profile(ctx: dict):
        user = ctx.get("user")
        if not user:
            return 401, {"message": "Vui lòng đăng nhập."}, {}
        body = ctx.get("body") or {}
        full_name = str(body.get("fullName") or user["fullName"]).strip()
        phone = str(body.get("phone") or "").strip()
        updated = UserModel.update_profile(user["id"], full_name, phone)
        return 200, {"message": "Đã cập nhật thông tin tài khoản.", "user": updated}, {}

    @staticmethod
    def change_password(ctx: dict):
        user = ctx.get("user")
        if not user:
            return 401, {"message": "Vui lòng đăng nhập."}, {}
        body = ctx.get("body") or {}
        current_pw = str(body.get("currentPassword") or "")
        new_pw = str(body.get("newPassword") or "")
        if len(new_pw) < 6:
            return 422, {"message": "Mật khẩu mới phải có ít nhất 6 ký tự."}, {}
        row = UserModel.find_by_login(user["username"])
        if not row or not verify_password(current_pw, row["password_hash"]):
            return 400, {"message": "Mật khẩu hiện tại không đúng."}, {}
        UserModel.update_password(user["id"], new_pw)
        return 200, {"message": "Đổi mật khẩu thành công!"}, {}
