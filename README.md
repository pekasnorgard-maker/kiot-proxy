# N/A proxy — Web Mua & Quản Lý Proxy (HomeProxy API)

Website mua bán và quản lý Proxy **N/A proxy** tích hợp trực tiếp **HomeProxy API** (`https://api.homeproxy.vn/api/v1` & `https://api-proxy.homeproxy.vn/v3`), không cần cài đặt thêm thư viện ngoài (zero-dependency), chạy được ngay bằng **Node.js**, **Python 3**, **Docker** hoặc deploy 1-click lên **Vercel**.

## Tính năng chính

- **Cửa hàng Proxy trực tiếp (Storefront):**
  - Đồng bộ trực tiếp danh sách sản phẩm & giá theo thời gian thực từ `GET /api/v1/products`.
  - Phân loại thông minh: **Proxy Tĩnh Dân Cư** (Viettel, FPT, VNPT, Mobifone), **Proxy Xoay** (Ngày / Tuần / Tháng), **Datacenter VN/US** (CMC, US), **Combo Tiết Kiệm**.
  - Tìm kiếm, lọc theo danh mục, sắp xếp theo giá / ưu đãi, chế độ Sáng & Tối (Light / Dark).
- **Đặt mua Proxy (`POST /api/v1/orders`):**
  - Tùy chỉnh số lượng, số ngày sử dụng, giao thức (`HTTP` / `SOCKS`), vị trí (`RANDOM` / `HCM` / `HNI` / `BDG`), chu kỳ xoay IP (`rotateInterval`), tự động tạo Username/Password ngẫu nhiên.
  - Tính tổng tiền & kiểm tra số dư ví theo thời gian thực.
- **Quản lý Proxy đã mua (`GET /api/v1/users/proxies`):**
  - Lọc theo loại Proxy Tĩnh / Proxy Xoay hoặc theo `Order ID`.
  - Sao chép hàng loạt theo nhiều định dạng (`ip:port:user:pass`, `http://...`, `socks5://...`) & xuất file `.txt`.
  - Xoay IP tức thì (`GET /api/v1/proxies/{id}/rotate`).
  - Đổi Username / Password / Giao thức / Chu kỳ xoay (`POST /api/v1/orders/change-info-proxies`).
  - Gia hạn đơn lẻ hoặc hàng loạt (`POST /api/v1/orders/renewal-proxies`).
- **Công cụ Key Xoay (`GET /v3/users/rotatev2`):**
  - Kiểm tra IP không xoay (`checkOnly=true`) hoặc xoay IP ngay lập tức kèm bộ đếm ngược `timeRemaining` và đoạn mã cURL / Python dựng sẵn.
- **Nạp tiền tự động QR Banking (`POST /api/v1/transactions`):**
  - Tạo giao dịch nạp tiền, hiển thị mã QR chuyển khoản, thông tin ngân hàng & nút copy 1 chạm.
- **Bảo mật API Token:**
  - Backend proxy ẩn Bearer Token & `x-merchant-id` trong file `.env` (không bao giờ commit lên Git).

## Cấu trúc dự án

```text
kiot-proxy/
├── api/index.js        # Serverless API router cho Vercel
├── lib/homeproxy.js    # Module kết nối HomeProxy API (Node.js)
├── public/
│   ├── index.html      # Giao diện SPA N/A proxy
│   ├── styles.css      # Giao diện Light/Dark Responsive
│   ├── app.js          # Logic cửa hàng, quản lý proxy, xoay IP, nạp tiền
│   └── favicon.svg
├── server.js           # Server Node.js (zero-dependency, Node >= 18)
├── server.py           # Server Python 3 (zero-dependency, stdlib)
├── vercel.json         # Cấu hình deploy Vercel
├── Dockerfile          # Chạy bằng Docker
├── .env.example        # Mẫu biến môi trường
└── package.json
```

## Hướng dẫn chạy nhanh

### 1. Cấu hình biến môi trường

Tạo file `.env` từ file mẫu:

```bash
cp .env.example .env
```

Điền thông tin từ trang `https://app.homeproxy.vn/tai-lieu-api`:

```env
HOMEPROXY_API_TOKEN=your_homeproxy_bearer_token
HOMEPROXY_MERCHANT_ID=56cf5b7e-37ec-4589-8f5b-51ff94694126
PORT=3000
```

### 2. Chạy cục bộ (Local)

**Bằng Node.js (>= 18):**
```bash
npm start
```

**Hoặc bằng Python 3 (không cần cài Node/pip):**
```bash
python3 server.py
```

Mở trình duyệt tại: `http://localhost:3000`

### 3. Deploy lên Vercel

1. Import repository này vào [Vercel](https://vercel.com/new).
2. Vào **Settings → Environment Variables** và thêm:
   - `HOMEPROXY_API_TOKEN`: API Bearer Token của bạn
   - `HOMEPROXY_MERCHANT_ID`: Merchant ID của bạn
   - `ALLOW_CLIENT_CREDENTIALS`: `false` (khuyên dùng trên production để khóa token phía server)
3. Nhấn **Deploy**.

## Lưu ý bảo mật

- File `.env` đã được đưa vào `.gitignore` — **tuyệt đối không commit API Token lên GitHub**.
- Nếu lộ API Token, hãy truy cập `https://app.homeproxy.vn/tai-lieu-api` để vô hiệu hóa (`Disable API`) và tạo token mới ngay.
