const { getSetting, setSetting } = require('../models/database');
const { HomeProxyModel } = require('../models/homeproxyModel');
const { OrderModel } = require('../models/orderModel');
const { UserModel } = require('../models/userModel');
const { getPriceOverrides } = require('./storeController');

function requireAdmin(ctx) {
  if (!ctx.user) return { status: 401, data: { message: 'Vui lòng đăng nhập.' } };
  if (ctx.user.role !== 'admin') return { status: 403, data: { message: 'Chức năng chỉ dành cho quản trị viên.' } };
  return null;
}

const AdminController = {
  async overview(ctx) {
    const err = requireAdmin(ctx);
    if (err) return err;

    const stats = OrderModel.getStats();
    const markupPercent = Number(getSetting('markup_percent', '0')) || 0;
    let supplierBalance = null;
    let supplierStatus = 'DISCONNECTED';

    if (HomeProxyModel.isConfigured()) {
      const { status, data } = await HomeProxyModel.getSupplierAccount();
      if (status === 200) {
        supplierBalance = Math.round(Number(data?.coin) || 0);
        supplierStatus = 'CONNECTED';
      } else {
        supplierStatus = `ERROR (${status})`;
      }
    }

    return {
      status: 200,
      data: {
        stats,
        markupPercent,
        priceOverrides: getPriceOverrides(),
        bannerUrl: getSetting('banner_url', '/assets/banner.jpg'),
        bannerLink: getSetting('banner_link', 'https://baothu24.site'),
        supplierStatus,
        supplierBalance,
        users: UserModel.listAll(),
        deposits: OrderModel.listAllDeposits(),
        orders: OrderModel.listAllOrders(),
      },
    };
  },

  async approveDeposit(ctx) {
    const err = requireAdmin(ctx);
    if (err) return err;

    const depId = Number(ctx.params?.id);
    const action = String(ctx.body?.action || 'APPROVE').toUpperCase();
    const newStatus = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';

    const result = OrderModel.updateDepositStatus(depId, newStatus);
    if (!result) return { status: 404, data: { message: 'Không tìm thấy lệnh nạp tiền.' } };
    if (result.alreadyProcessed) return { status: 409, data: { message: 'Lệnh nạp tiền này đã được xử lý trước đó.' } };

    if (newStatus === 'APPROVED') {
      UserModel.adjustBalance(result.deposit.userId, result.deposit.amount, true);
    }

    return {
      status: 200,
      data: {
        message: newStatus === 'APPROVED' ? 'Đã duyệt & cộng tiền vào ví khách hàng!' : 'Đã từ chối lệnh nạp tiền.',
        deposit: result.deposit,
      },
    };
  },

  async adjustUserBalance(ctx) {
    const err = requireAdmin(ctx);
    if (err) return err;

    const userId = Number(ctx.params?.id);
    const delta = Math.round(Number(ctx.body?.delta) || 0);
    if (!delta) return { status: 422, data: { message: 'Số tiền điều chỉnh phải khác 0.' } };

    const updated = UserModel.adjustBalance(userId, delta, delta > 0);
    if (updated === null) return { status: 404, data: { message: 'Không tìm thấy người dùng.' } };
    if (updated === false) return { status: 422, data: { message: 'Số dư sau khi trừ không thể nhỏ hơn 0đ.' } };
    return { status: 200, data: { message: 'Đã cập nhật số dư thành công!', user: updated } };
  },

  async updateMarkup(ctx) {
    const err = requireAdmin(ctx);
    if (err) return err;

    const markup = Number(ctx.body?.markupPercent);
    if (!Number.isFinite(markup) || markup < 0 || markup > 500) {
      return { status: 422, data: { message: 'Tỷ lệ lợi nhuận phải nằm trong khoảng 0% - 500%.' } };
    }
    setSetting('markup_percent', String(markup));
    return { status: 200, data: { message: `Đã cập nhật biên lợi nhuận bán lẻ: +${markup}%.`, markupPercent: markup } };
  },

  async updateBanner(ctx) {
    const err = requireAdmin(ctx);
    if (err) return err;
    const bannerUrl = String(ctx.body?.bannerUrl || '').trim();
    const bannerLink = String(ctx.body?.bannerLink || '').trim();
    setSetting('banner_url', bannerUrl);
    setSetting('banner_link', bannerLink);
    return {
      status: 200,
      data: {
        message: bannerUrl ? 'Đã cập nhật Banner trang chủ!' : 'Đã gỡ ảnh Banner (hiển thị khung chờ).',
        bannerUrl,
        bannerLink,
      },
    };
  },

  async updateProductPrice(ctx) {
    const err = requireAdmin(ctx);
    if (err) return err;
    const pid = String(ctx.body?.productId || '').trim();
    const price = Math.round(Number(ctx.body?.price) || 0);
    const originPrice = Math.round(Number(ctx.body?.originPrice) || price);
    if (!pid || price < 1000) {
      return { status: 422, data: { message: 'Thiếu mã sản phẩm hoặc giá bán phải >= 1,000đ.' } };
    }
    const overrides = getPriceOverrides();
    overrides[pid] = { price, originPrice: Math.max(price, originPrice) };
    setSetting('price_overrides', JSON.stringify(overrides));
    return {
      status: 200,
      data: { message: `Đã cập nhật giá bán gói: ${price.toLocaleString('vi-VN')}đ!`, priceOverrides: overrides },
    };
  },
};

module.exports = { AdminController };
