import base64
import hashlib
import hmac
import json
import secrets
import time
from datetime import datetime, timezone
from config.env import Config
from models.database import db, _LOCK


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120000)
    return f"pbkdf2_sha256${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, salt, digest_hex = stored_hash.split("$", 2)
        if scheme != "pbkdf2_sha256":
            return False
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120000)
        return hmac.compare_digest(dk.hex(), digest_hex)
    except Exception:
        return False


def create_session_token(user_id: int, role: str) -> str:
    payload = {
        "uid": int(user_id),
        "role": role,
        "exp": int(time.time()) + Config.SESSION_TTL_SECONDS,
    }
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(Config.SESSION_SECRET.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def verify_session_token(token: str):
    if not token or "." not in token:
        return None
    try:
        b64, sig = token.split(".", 1)
        expected = hmac.new(Config.SESSION_SECRET.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            return None
        padded = b64 + "=" * (-len(b64) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


class UserModel:
    @staticmethod
    def serialize(row) -> dict:
        if not row:
            return None
        return {
            "id": row["id"],
            "username": row["username"],
            "email": row["email"],
            "fullName": row["full_name"],
            "phone": row["phone"],
            "role": row["role"],
            "balance": int(row["balance"]),
            "totalDeposit": int(row["total_deposit"]),
            "status": row["status"],
            "createdAt": row["created_at"],
        }

    @classmethod
    def ensure_default_admin(cls):
        with _LOCK:
            conn = db.connect()
            try:
                existing = conn.execute("SELECT id FROM users WHERE role = 'admin' LIMIT 1").fetchone()
                if existing:
                    return
                now = utc_now_iso()
                conn.execute(
                    """
                    INSERT OR IGNORE INTO users
                    (username, email, full_name, phone, password_hash, role, balance, total_deposit, status, created_at, updated_at)
                    VALUES (?, ?, ?, '', ?, 'admin', 0, 0, 'ACTIVE', ?, ?)
                    """,
                    (
                        Config.ADMIN_USERNAME,
                        Config.ADMIN_EMAIL,
                        Config.ADMIN_FULLNAME,
                        hash_password(Config.ADMIN_PASSWORD),
                        now,
                        now,
                    ),
                )
                conn.commit()
            finally:
                conn.close()

    @classmethod
    def find_by_id(cls, user_id: int):
        with _LOCK:
            conn = db.connect()
            try:
                row = conn.execute("SELECT * FROM users WHERE id = ?", (int(user_id),)).fetchone()
                return cls.serialize(row)
            finally:
                conn.close()

    @classmethod
    def find_by_login(cls, identifier: str):
        ident = identifier.strip().lower()
        with _LOCK:
            conn = db.connect()
            try:
                return conn.execute(
                    "SELECT * FROM users WHERE LOWER(username) = ? OR LOWER(email) = ?",
                    (ident, ident),
                ).fetchone()
            finally:
                conn.close()

    @classmethod
    def create(cls, username: str, email: str, password: str, full_name: str = "", phone: str = "", role: str = "user"):
        uname = username.strip().lower()
        mail = email.strip().lower()
        now = utc_now_iso()
        with _LOCK:
            conn = db.connect()
            try:
                cur = conn.execute(
                    """
                    INSERT INTO users
                    (username, email, full_name, phone, password_hash, role, balance, total_deposit, status, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, 0, 0, 'ACTIVE', ?, ?)
                    """,
                    (uname, mail, full_name.strip() or uname, phone.strip(), hash_password(password), role, now, now),
                )
                conn.commit()
                row = conn.execute("SELECT * FROM users WHERE id = ?", (cur.lastrowid,)).fetchone()
                return cls.serialize(row)
            finally:
                conn.close()

    @classmethod
    def update_profile(cls, user_id: int, full_name: str, phone: str):
        now = utc_now_iso()
        with _LOCK:
            conn = db.connect()
            try:
                conn.execute(
                    "UPDATE users SET full_name = ?, phone = ?, updated_at = ? WHERE id = ?",
                    (full_name.strip(), phone.strip(), now, int(user_id)),
                )
                conn.commit()
                row = conn.execute("SELECT * FROM users WHERE id = ?", (int(user_id),)).fetchone()
                return cls.serialize(row)
            finally:
                conn.close()

    @classmethod
    def update_password(cls, user_id: int, new_password: str):
        now = utc_now_iso()
        with _LOCK:
            conn = db.connect()
            try:
                conn.execute(
                    "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
                    (hash_password(new_password), now, int(user_id)),
                )
                conn.commit()
            finally:
                conn.close()

    @classmethod
    def adjust_balance(cls, user_id: int, delta: int, count_as_deposit: bool = False):
        now = utc_now_iso()
        with _LOCK:
            conn = db.connect()
            try:
                row = conn.execute("SELECT balance, total_deposit FROM users WHERE id = ?", (int(user_id),)).fetchone()
                if not row:
                    return None
                new_bal = int(row["balance"]) + int(delta)
                if new_bal < 0:
                    return False
                new_dep = int(row["total_deposit"]) + (int(delta) if (count_as_deposit and delta > 0) else 0)
                conn.execute(
                    "UPDATE users SET balance = ?, total_deposit = ?, updated_at = ? WHERE id = ?",
                    (new_bal, new_dep, now, int(user_id)),
                )
                conn.commit()
                updated = conn.execute("SELECT * FROM users WHERE id = ?", (int(user_id),)).fetchone()
                return cls.serialize(updated)
            finally:
                conn.close()

    @classmethod
    def list_all(cls):
        with _LOCK:
            conn = db.connect()
            try:
                rows = conn.execute("SELECT * FROM users ORDER BY id DESC").fetchall()
                return [cls.serialize(r) for r in rows]
            finally:
                conn.close()


UserModel.ensure_default_admin()
