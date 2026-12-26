# N/A proxy — Nền Tảng Thương Mại Mua Bán Proxy (Mô Hình MVC)

Website thương mại mua bán & quản lý Proxy (**N/A proxy**) thiết kế theo kiến trúc **MVC (Model – View – Controller)** chuẩn, giao diện **Liquid Glass** (Sáng / Tối), tích hợp đăng nhập/đăng ký khách hàng, ví tiền riêng, bảng quản trị Admin và ẩn hoàn toàn API nhà cung cấp ở phía server.

## Tính năng phiên bản thương mại

- **Hệ thống Tài khoản & Phân quyền (Auth):**
  - Đăng ký, đăng nhập, đăng xuất bằng Cookie phiên ký HMAC-SHA256 (`HttpOnly`, `SameSite=Lax`) và mật khẩu băm PBKDF2-SHA256.
  - Quản lý hồ sơ cá nhân, đổi mật khẩu, xem lịch sử đơn hàng & lịch sử nạp tiền.
  - **Không còn giao diện Cài đặt API** — toàn bộ thông tin kết nối nhà cung cấp nằm hoàn toàn trong `.env` trên server.
- **Cửa hàng Proxy trực tiếp (Storefront):**
  - Tự động đồng bộ bảng giá thật từ HomeProxy API, ưu tiên hiển thị & làm nổi bật nhóm **Proxy Xoay** lên đầu trang.
  - Hỗ trợ biên lợi nhuận bán lẻ (`MARKUP_PERCENT`) cộng tự động vào giá bán.
  - Thanh toán trừ ví khách hàng, tự động cấp proxy và gắn quyền sở hữu riêng theo từng tài khoản.
- **Quản lý Proxy & Công cụ Key Xoay:**
  - Mỗi khách hàng chỉ thấy và thao tác trên proxy của chính mình: sao chép đa định dạng, xuất `.txt`, xoay IP tức thì, đổi tài khoản/giao thức và gia hạn.
  - Công cụ kiểm tra & xoay IP bằng Key Xoay kèm snippet cURL / Python.
- **Nạp tiền QR & Bảng điều khiển Admin:**
  - Khách tạo lệnh nạp kèm mã VietQR (hỗ trợ cấu hình tài khoản ngân hàng riêng qua `.env`).
  - Admin theo dõi tổng doanh thu, số dư ví gốc nhà cung cấp, duyệt/từ chối lệnh nạp tiền, cộng/trừ ví khách hàng và điều chỉnh `%` lợi nhuận bán lẻ ngay trên web.

## Kiến trúc thư mục MVC

```text
kiot-proxy/
├── config/
│   ├── env.py / env.js               # Nạp cấu hình .env & thông số hệ thống
├── models/
│   ├── database.py / database.js     # Tầng lưu trữ SQLite (Python) / JSON (Node)
│   ├── user_model.py / userModel.js  # Model tài khoản, PBKDF2 hash & session token
│   ├── order_model.py / orderModel.js# Model đơn hàng, sở hữu proxy & lệnh nạp
│   └── homeproxy_model.py / .js      # Model giao tiếp HomeProxy API v1/v3
├── controllers/
│   ├── auth_controller.py / .js      # Đăng nhập, đăng ký, hồ sơ, đổi mật khẩu
│   ├── store_controller.py / .js     # Bảng giá bán lẻ (+markup) & xử lý mua hàng
│   ├── proxy_controller.py / .js     # Quản lý proxy theo quyền sở hữu & xoay IP
│   ├── wallet_controller.py / .js    # Tạo mã QR nạp tiền & lịch sử nạp
│   └── admin_controller.py / .js     # Quản trị duyệt nạp, số dư, doanh thu, markup
├── routes/
│   ├── api_router.py / apiRouter.js  # Định tuyến REST API -> Controllers
├── views/                            # Tầng View + Frontend MVC (ES Modules)
│   ├── index.html
│   ├── styles.css                    # Liquid Glass Design System
│   ├── favicon.svg
│   └── js/
│       ├── models/storeModel.js
│       ├── views/{helpers,storeView,proxyView,accountView,adminView}.js
│       └── controllers/appController.js
├── api/index.js                      # Entry serverless cho Vercel
├── server.py                         # Entry server Python 3 (zero-dependency)
├── server.js                         # Entry server Node.js >= 18 (zero-dependency)
└── Dockerfile
```

## Hướng dẫn chạy & Deploy

### 1. Cấu hình `.env`

```bash
cp .env.example .env
```

Điền `HOMEPROXY_API_TOKEN`, `HOMEPROXY_MERCHANT_ID`, `SESSION_SECRET`, tài khoản Admin (`ADMIN_EMAIL`, `ADMIN_PASSWORD`) và tùy chọn tài khoản ngân hàng nhận tiền (`BANK_CODE`, `BANK_ACCOUNT`, `BANK_OWNER`).

### 2. Chạy cục bộ

**Python 3 (SQLite tích hợp sẵn, không cần cài thư viện):**
```bash
python3 server.py
```

**Hoặc Node.js (>= 18):**
```bash
npm start
```

Truy cập: `http://localhost:3000`

### 3. Tài khoản Admin mặc định

- **Email / Username:** `admin@naproxy.vn` hoặc `admin`
- **Mật khẩu mặc định:** `Admin@123456` *(hãy đổi ngay sau khi đăng nhập hoặc thiết lập trong `.env`)*

### 4. Deploy lên Vercel

Import repo vào Vercel và khai báo các biến môi trường trong `.env.example` (lưu ý: môi trường serverless Vercel có ổ đĩa tạm `/tmp`, với bản thương mại dài hạn nên chạy trên VPS / Docker / Railway với volume gắn vào thư mục `data/`).
