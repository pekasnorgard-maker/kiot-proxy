import secrets
import urllib.parse
from datetime import datetime
from config.env import Config
from models.homeproxy_model import HomeProxyModel
from models.order_model import OrderModel


class WalletController:
    @staticmethod
    def list_deposits(ctx: dict):
        user = ctx.get("user")
        if not user:
            return 401, {"message": "Vui lòng đăng nhập để xem lịch sử nạp tiền."}, {}
        items = OrderModel.list_deposits_by_user(user["id"])
        return 200, {"data": items, "total": len(items)}, {}

    @staticmethod
    def create_deposit(ctx: dict):
        user = ctx.get("user")
        if not user:
            return 401, {"message": "Vui lòng đăng nhập để nạp tiền."}, {}

        body = ctx.get("body") or {}
        try:
            amount = int(round(float(body.get("amount", 0))))
        except Exception:
            amount = 0
        if amount < 10000:
            return 422, {"message": "Số tiền nạp tối thiểu là 10,000 VNĐ."}, {}

        code = f"NAP{datetime.now().strftime('%y%m%d')}{secrets.token_hex(3).upper()}"
        desc = f"NAPROXY {user['username'].upper()} {code}"

        # Option 1: Store owner's own commercial bank account in .env
        if Config.BANK_CODE and Config.BANK_ACCOUNT:
            bank_code = Config.BANK_CODE
            bank_name = Config.BANK_NAME or Config.BANK_CODE
            account_number = Config.BANK_ACCOUNT
            account_name = Config.BANK_OWNER or "N/A PROXY"
            qr_url = (
                f"https://img.vietqr.io/image/{urllib.parse.quote(bank_code)}-"
                f"{urllib.parse.quote(account_number)}-compact2.png"
                f"?amount={amount}&addInfo={urllib.parse.quote(desc)}"
                f"&accountName={urllib.parse.quote(account_name)}"
            )
            deposit = OrderModel.create_deposit(
                user_id=user["id"],
                amount=amount,
                code=code,
                bank_code=bank_code,
                bank_name=bank_name,
                account_number=account_number,
                account_name=account_name,
                description=desc,
                qr_code=qr_url,
            )
            return 200, deposit, {}

        # Option 2: Fallback to HomeProxy supplier QR generator
        status, data = HomeProxyModel.create_supplier_deposit(amount)
        if status not in (200, 201):
            return status, {"message": data.get("message") or "Không thể tạo giao dịch nạp tiền."}, {}

        tx_code = str(data.get("code") or code)
        bank_code = str(data.get("bankCode") or "")
        bank_name = str(data.get("bankName") or bank_code)
        account_number = str(data.get("accountNumber") or "")
        account_name = str(data.get("accountName") or "")
        tx_desc = str(data.get("description") or desc)
        qr_code = str(data.get("qrCode") or "")
        if not qr_code.startswith(("http://", "https://", "data:image")) and bank_code and account_number:
            qr_code = (
                f"https://img.vietqr.io/image/{urllib.parse.quote(bank_code)}-"
                f"{urllib.parse.quote(account_number)}-compact2.png"
                f"?amount={amount}&addInfo={urllib.parse.quote(tx_desc)}"
                f"&accountName={urllib.parse.quote(account_name)}"
            )

        deposit = OrderModel.create_deposit(
            user_id=user["id"],
            amount=amount,
            code=tx_code,
            bank_code=bank_code,
            bank_name=bank_name,
            account_number=account_number,
            account_name=account_name,
            description=tx_desc,
            qr_code=qr_code,
        )
        return 200, deposit, {}
