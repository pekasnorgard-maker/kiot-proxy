import sqlite3
import threading
from pathlib import Path
from config.env import DATA_DIR, DB_PATH, Config

_LOCK = threading.RLock()


class Database:
    """Thread-safe SQLite database wrapper for the MVC Model layer."""

    def __init__(self, db_path: Path = DB_PATH):
        self.db_path = Path(db_path)
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def connect(self):
        conn = sqlite3.connect(str(self.db_path), timeout=15, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA foreign_keys=ON;")
        return conn

    def _init_schema(self):
        with _LOCK:
            conn = self.connect()
            try:
                conn.executescript(
                    """
                    CREATE TABLE IF NOT EXISTS users (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        username TEXT NOT NULL UNIQUE,
                        email TEXT NOT NULL UNIQUE,
                        full_name TEXT NOT NULL DEFAULT '',
                        phone TEXT NOT NULL DEFAULT '',
                        password_hash TEXT NOT NULL,
                        role TEXT NOT NULL DEFAULT 'user',
                        balance INTEGER NOT NULL DEFAULT 0,
                        total_deposit INTEGER NOT NULL DEFAULT 0,
                        status TEXT NOT NULL DEFAULT 'ACTIVE',
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL
                    );

                    CREATE TABLE IF NOT EXISTS orders (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        code TEXT NOT NULL UNIQUE,
                        user_id INTEGER NOT NULL,
                        supplier_order_id TEXT NOT NULL DEFAULT '',
                        product_id TEXT NOT NULL,
                        product_name TEXT NOT NULL,
                        provider TEXT NOT NULL DEFAULT '',
                        category_type_id INTEGER NOT NULL DEFAULT 1,
                        quantity INTEGER NOT NULL DEFAULT 1,
                        days INTEGER NOT NULL DEFAULT 1,
                        unit_price INTEGER NOT NULL DEFAULT 0,
                        total_price INTEGER NOT NULL DEFAULT 0,
                        status TEXT NOT NULL DEFAULT 'SUCCESS',
                        created_at TEXT NOT NULL,
                        FOREIGN KEY (user_id) REFERENCES users(id)
                    );

                    CREATE TABLE IF NOT EXISTS owned_proxies (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        user_id INTEGER NOT NULL,
                        order_code TEXT NOT NULL DEFAULT '',
                        supplier_order_id TEXT NOT NULL DEFAULT '',
                        supplier_proxy_id INTEGER NOT NULL,
                        created_at TEXT NOT NULL,
                        UNIQUE(user_id, supplier_proxy_id),
                        FOREIGN KEY (user_id) REFERENCES users(id)
                    );

                    CREATE TABLE IF NOT EXISTS deposits (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        code TEXT NOT NULL UNIQUE,
                        user_id INTEGER NOT NULL,
                        amount INTEGER NOT NULL,
                        bank_code TEXT NOT NULL DEFAULT '',
                        bank_name TEXT NOT NULL DEFAULT '',
                        account_number TEXT NOT NULL DEFAULT '',
                        account_name TEXT NOT NULL DEFAULT '',
                        description TEXT NOT NULL DEFAULT '',
                        qr_code TEXT NOT NULL DEFAULT '',
                        status TEXT NOT NULL DEFAULT 'PENDING',
                        created_at TEXT NOT NULL,
                        updated_at TEXT NOT NULL,
                        FOREIGN KEY (user_id) REFERENCES users(id)
                    );

                    CREATE TABLE IF NOT EXISTS app_settings (
                        key TEXT PRIMARY KEY,
                        value TEXT NOT NULL
                    );
                    """
                )
                conn.execute(
                    "INSERT OR IGNORE INTO app_settings (key, value) VALUES ('markup_percent', ?)",
                    (str(Config.DEFAULT_MARKUP_PERCENT),),
                )
                conn.commit()
            finally:
                conn.close()

    def get_setting(self, key: str, default: str = "") -> str:
        with _LOCK:
            conn = self.connect()
            try:
                row = conn.execute("SELECT value FROM app_settings WHERE key = ?", (key,)).fetchone()
                return row["value"] if row else default
            finally:
                conn.close()

    def set_setting(self, key: str, value: str):
        with _LOCK:
            conn = self.connect()
            try:
                conn.execute(
                    "INSERT INTO app_settings (key, value) VALUES (?, ?) "
                    "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    (key, str(value)),
                )
                conn.commit()
            finally:
                conn.close()


db = Database()
