import secrets
from datetime import datetime, timezone
from models.database import db, _LOCK


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class OrderModel:
    @staticmethod
    def serialize_order(row) -> dict:
        return {
            "id": row["id"],
            "code": row["code"],
            "userId": row["user_id"],
            "supplierOrderId": row["supplier_order_id"],
            "productId": row["product_id"],
            "productName": row["product_name"],
            "provider": row["provider"],
            "categoryTypeId": row["category_type_id"],
            "quantity": row["quantity"],
            "days": row["days"],
            "unitPrice": row["unit_price"],
            "totalPrice": row["total_price"],
            "status": row["status"],
            "createdAt": row["created_at"],
        }

    @staticmethod
    def serialize_deposit(row) -> dict:
        d = {
            "id": row["id"],
            "code": row["code"],
            "userId": row["user_id"],
            "amount": row["amount"],
            "bankCode": row["bank_code"],
            "bankName": row["bank_name"],
            "accountNumber": row["account_number"],
            "accountName": row["account_name"],
            "description": row["description"],
            "qrCode": row["qr_code"],
            "status": row["status"],
            "createdAt": row["created_at"],
            "updatedAt": row["updated_at"],
        }
        if "username" in row.keys():
            d["username"] = row["username"]
            d["email"] = row["email"]
        return d

    @classmethod
    def create_order(
        cls,
        user_id: int,
        supplier_order_id: str,
        product_id: str,
        product_name: str,
        provider: str,
        category_type_id: int,
        quantity: int,
        days: int,
        unit_price: int,
        total_price: int,
        status: str = "SUCCESS",
    ) -> dict:
        now = utc_now_iso()
        code = f"NA{datetime.now().strftime('%y%m%d')}{secrets.token_hex(3).upper()}"
        with _LOCK:
            conn = db.connect()
            try:
                cur = conn.execute(
                    """
                    INSERT INTO orders
                    (code, user_id, supplier_order_id, product_id, product_name, provider,
                     category_type_id, quantity, days, unit_price, total_price, status, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        code,
                        int(user_id),
                        str(supplier_order_id or ""),
                        str(product_id),
                        str(product_name),
                        str(provider or ""),
                        int(category_type_id or 1),
                        int(quantity),
                        int(days),
                        int(unit_price),
                        int(total_price),
                        status,
                        now,
                    ),
                )
                conn.commit()
                row = conn.execute("SELECT * FROM orders WHERE id = ?", (cur.lastrowid,)).fetchone()
                return cls.serialize_order(row)
            finally:
                conn.close()

    @classmethod
    def list_orders_by_user(cls, user_id: int, limit: int = 50):
        with _LOCK:
            conn = db.connect()
            try:
                rows = conn.execute(
                    "SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT ?",
                    (int(user_id), int(limit)),
                ).fetchall()
                return [cls.serialize_order(r) for r in rows]
            finally:
                conn.close()

    @classmethod
    def list_all_orders(cls, limit: int = 100):
        with _LOCK:
            conn = db.connect()
            try:
                rows = conn.execute(
                    """
                    SELECT o.*, u.username, u.email
                    FROM orders o
                    LEFT JOIN users u ON u.id = o.user_id
                    ORDER BY o.id DESC LIMIT ?
                    """,
                    (int(limit),),
                ).fetchall()
                out = []
                for r in rows:
                    item = cls.serialize_order(r)
                    item["username"] = r["username"]
                    item["email"] = r["email"]
                    out.append(item)
                return out
            finally:
                conn.close()

    @classmethod
    def link_owned_proxies(cls, user_id: int, order_code: str, supplier_order_id: str, supplier_proxy_ids):
        if not supplier_proxy_ids:
            return
        now = utc_now_iso()
        with _LOCK:
            conn = db.connect()
            try:
                for pid in supplier_proxy_ids:
                    conn.execute(
                        """
                        INSERT OR IGNORE INTO owned_proxies
                        (user_id, order_code, supplier_order_id, supplier_proxy_id, created_at)
                        VALUES (?, ?, ?, ?, ?)
                        """,
                        (int(user_id), order_code, str(supplier_order_id or ""), int(pid), now),
                    )
                conn.commit()
            finally:
                conn.close()

    @classmethod
    def get_owned_proxy_ids(cls, user_id: int):
        with _LOCK:
            conn = db.connect()
            try:
                rows = conn.execute(
                    "SELECT supplier_proxy_id FROM owned_proxies WHERE user_id = ?",
                    (int(user_id),),
                ).fetchall()
                return {int(r["supplier_proxy_id"]) for r in rows}
            finally:
                conn.close()

    @classmethod
    def create_deposit(
        cls,
        user_id: int,
        amount: int,
        code: str,
        bank_code: str,
        bank_name: str,
        account_number: str,
        account_name: str,
        description: str,
        qr_code: str,
    ) -> dict:
        now = utc_now_iso()
        with _LOCK:
            conn = db.connect()
            try:
                cur = conn.execute(
                    """
                    INSERT INTO deposits
                    (code, user_id, amount, bank_code, bank_name, account_number, account_name,
                     description, qr_code, status, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)
                    """,
                    (
                        code,
                        int(user_id),
                        int(amount),
                        bank_code,
                        bank_name,
                        account_number,
                        account_name,
                        description,
                        qr_code,
                        now,
                        now,
                    ),
                )
                conn.commit()
                row = conn.execute("SELECT * FROM deposits WHERE id = ?", (cur.lastrowid,)).fetchone()
                return cls.serialize_deposit(row)
            finally:
                conn.close()

    @classmethod
    def list_deposits_by_user(cls, user_id: int, limit: int = 30):
        with _LOCK:
            conn = db.connect()
            try:
                rows = conn.execute(
                    "SELECT * FROM deposits WHERE user_id = ? ORDER BY id DESC LIMIT ?",
                    (int(user_id), int(limit)),
                ).fetchall()
                return [cls.serialize_deposit(r) for r in rows]
            finally:
                conn.close()

    @classmethod
    def list_all_deposits(cls, limit: int = 100):
        with _LOCK:
            conn = db.connect()
            try:
                rows = conn.execute(
                    """
                    SELECT d.*, u.username, u.email
                    FROM deposits d
                    LEFT JOIN users u ON u.id = d.user_id
                    ORDER BY d.id DESC LIMIT ?
                    """,
                    (int(limit),),
                ).fetchall()
                return [cls.serialize_deposit(r) for r in rows]
            finally:
                conn.close()

    @classmethod
    def update_deposit_status(cls, deposit_id: int, new_status: str):
        now = utc_now_iso()
        with _LOCK:
            conn = db.connect()
            try:
                row = conn.execute("SELECT * FROM deposits WHERE id = ?", (int(deposit_id),)).fetchone()
                if not row:
                    return None
                if row["status"] != "PENDING":
                    return {"alreadyProcessed": True, "deposit": cls.serialize_deposit(row)}
                conn.execute(
                    "UPDATE deposits SET status = ?, updated_at = ? WHERE id = ?",
                    (new_status, now, int(deposit_id)),
                )
                conn.commit()
                updated = conn.execute("SELECT * FROM deposits WHERE id = ?", (int(deposit_id),)).fetchone()
                return {"alreadyProcessed": False, "deposit": cls.serialize_deposit(updated)}
            finally:
                conn.close()

    @classmethod
    def get_stats(cls) -> dict:
        with _LOCK:
            conn = db.connect()
            try:
                users_cnt = conn.execute("SELECT COUNT(*) AS c FROM users").fetchone()["c"]
                orders_row = conn.execute("SELECT COUNT(*) AS c, COALESCE(SUM(total_price), 0) AS rev FROM orders").fetchone()
                pending_dep = conn.execute("SELECT COUNT(*) AS c FROM deposits WHERE status = 'PENDING'").fetchone()["c"]
                return {
                    "totalUsers": int(users_cnt),
                    "totalOrders": int(orders_row["c"]),
                    "totalRevenue": int(orders_row["rev"]),
                    "pendingDeposits": int(pending_dep),
                }
            finally:
                conn.close()
