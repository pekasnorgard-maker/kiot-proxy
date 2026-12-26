import os
import secrets
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
VIEWS_DIR = BASE_DIR / "views"
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "naproxy.db"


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


class Config:
    PORT = int(os.environ.get("PORT", "3000"))
    HOMEPROXY_API_TOKEN = os.environ.get("HOMEPROXY_API_TOKEN", "").strip()
    HOMEPROXY_MERCHANT_ID = os.environ.get("HOMEPROXY_MERCHANT_ID", "").strip()
    HOMEPROXY_API_BASE = os.environ.get("HOMEPROXY_API_BASE", "https://api.homeproxy.vn/api/v1").strip().rstrip("/")
    HOMEPROXY_ROTATE_BASE = os.environ.get("HOMEPROXY_ROTATE_BASE", "https://api-proxy.homeproxy.vn/v3").strip().rstrip("/")

    SESSION_SECRET = os.environ.get("SESSION_SECRET", "").strip() or (
        HOMEPROXY_API_TOKEN[:32] if HOMEPROXY_API_TOKEN else secrets.token_hex(32)
    )
    SESSION_COOKIE = "naproxy_session"
    SESSION_TTL_SECONDS = 60 * 60 * 24 * 7  # 7 days

    ADMIN_EMAIL = os.environ.get("ADMIN_EMAIL", "admin@naproxy.vn").strip().lower()
    ADMIN_USERNAME = os.environ.get("ADMIN_USERNAME", "admin").strip().lower()
    ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "Admin@123456").strip()
    ADMIN_FULLNAME = os.environ.get("ADMIN_FULLNAME", "Quản trị viên N/A proxy").strip()

    DEFAULT_MARKUP_PERCENT = float(os.environ.get("MARKUP_PERCENT", "0") or 0)

    BANK_CODE = os.environ.get("BANK_CODE", "").strip()
    BANK_NAME = os.environ.get("BANK_NAME", "").strip()
    BANK_ACCOUNT = os.environ.get("BANK_ACCOUNT", "").strip()
    BANK_OWNER = os.environ.get("BANK_OWNER", "").strip()
