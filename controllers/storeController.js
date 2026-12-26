const { getSetting } = require('../models/database');
const { HomeProxyModel } = require('../models/homeproxyModel');
const { OrderModel } = require('../models/orderModel');
const { UserModel } = require('../models/userModel');

const DEFAULT_PRICE_OVERRIDES = {
  'fe35e88e-3347-4fda-ba15-2ea43a18c2d6': { price: 6000, originPrice: 8000 },
  '78e1adbb-08db-490e-a638-82bf97b6312a': { price: 35000, originPrice: 45000 },
  '2f80bba0-c495-4787-901d-8543f94fd855': { price: 139000, originPrice: 179000 },
};

function getPriceOverrides() {
  const merged = {};
  for (const [k, v] of Object.entries(DEFAULT_PRICE_OVERRIDES)) merged[k] = { ...v };
  const raw = getSetting('price_overrides', '');
  if (raw) {
    try {
      const saved = JSON.parse(raw);
      if (saved && typeof saved === 'object') {
        for (const [k, v] of Object.entries(saved)) {
          if (v && Number(v.price) > 0) {
            merged[String(k)] = {
              price: Math.round(Number(v.price)),
              originPrice: Math.round(Number(v.originPrice || v.price)),
            };
          }
        }
      }
    } catch {}
  }
  return merged;
}

function getMarkupPercent() {
  const val = Number(getSetting('markup_percent', '0'));
  return Number.isFinite(val) && val > 0 ? val : 0;
}

function applyMarkup(price, markup) {
  const base = Number(price) || 0;
  if (markup <= 0) return Math.round(base);
  return Math.round((base * (1 + markup / 100)) / 100) * 100;
}

function resolveProductPricing(product, markup, overrides) {
  const pid = String(product?.id || '');
  const ov = overrides[pid];
  if (ov && ov.price > 0) {
    return { price: ov.price, originPrice: Math.max(ov.price, ov.originPrice || ov.price) };
  }
  const basePrice = Number(product?.price) || 0;
  const baseOrigin = Number(product?.originPrice) || basePrice;
  return { price: applyMarkup(basePrice, markup), originPrice: applyMarkup(baseOrigin, markup) };
}

function billingFixedDays(product) {
  const unit = String(product?.category?.unit || 'ngày').toLowerCase();
  if (unit.includes('thang') || unit.includes('tháng')) return 30;
  if (unit.includes('tuan') || unit.includes('tuần')) return 7;
  return null;
}

const StoreController = {
  async health() {
    return {
      status: 200,
      data: {
        ok: true,
        brand: 'N/A proxy',
        mode: 'commercial',
        supplierConnected: HomeProxyModel.isConfigured(),
        bannerUrl: getSetting('banner_url', '/assets/banner.jpg'),
        bannerLink: getSetting('banner_link', 'https://baothu24.site'),
      },
    };
  },

  async listProducts(ctx) {
    const query = ctx.query || {};
    const { status, data } = await HomeProxyModel.getProducts({
      limit: Number(query.limit) || 100,
      categoryTypeId: query.categoryTypeId,
    });
    if (status !== 200) {
      return { status, data: { message: data?.message || 'Không thể tải danh sách gói proxy.' } };
    }
    const markup = getMarkupPercent();
    const overrides = getPriceOverrides();
    const products = (data?.data || []).map((p) => {
      const { merchant, ...rest } = p;
      const pricing = resolveProductPricing(p, markup, overrides);
      return {
        ...rest,
        price: pricing.price,
        originPrice: pricing.originPrice,
      };
    });
    return { status: 200, data: { data: products, total: products.length, hasNextPage: false } };
  },

  async listMyOrders(ctx) {
    if (!ctx.user) return { status: 401, data: { message: 'Vui lòng đăng nhập để xem lịch sử đơn hàng.' } };
    const orders = OrderModel.listOrdersByUser(ctx.user.id);
    return { status: 200, data: { data: orders, total: orders.length } };
  },

  async createOrder(ctx) {
    if (!ctx.user) return { status: 401, data: { message: 'Vui lòng đăng nhập để đặt mua proxy.' } };
    const productsReq = ctx.body?.products;
    if (!Array.isArray(productsReq) || !productsReq.length) {
      return { status: 422, data: { message: 'Danh sách sản phẩm đặt mua không hợp lệ.' } };
    }

    const reqItem = productsReq[0];
    const productId = String(reqItem?.product?.id || reqItem?.productId || '').trim();
    if (!productId) return { status: 422, data: { message: 'Thiếu mã sản phẩm cần mua.' } };

    const { status: pStatus, data: pData } = await HomeProxyModel.getProducts({ limit: 100 });
    if (pStatus !== 200) return { status: 502, data: { message: 'Không thể xác thực giá sản phẩm từ hệ thống.' } };

    const product = (pData?.data || []).find((p) => String(p.id) === productId);
    if (!product) return { status: 404, data: { message: 'Gói proxy không tồn tại hoặc đã ngừng bán.' } };

    const markup = getMarkupPercent();
    const overrides = getPriceOverrides();
    const unitPrice = resolveProductPricing(product, markup, overrides).price;
    const fixedDays = billingFixedDays(product);
    const quantity = Math.max(1, Math.min(200, Number(reqItem.quantity) || 1));
    const days = fixedDays || Math.max(1, Math.min(365, Number(reqItem.dayOfUse) || 1));
    const totalPrice = fixedDays ? unitPrice * quantity : unitPrice * quantity * days;

    const freshUser = UserModel.findById(ctx.user.id);
    if (freshUser.balance < totalPrice) {
      return {
        status: 402,
        data: { message: `Số dư ví không đủ (${freshUser.balance.toLocaleString('vi-VN')}đ < ${totalPrice.toLocaleString('vi-VN')}đ). Vui lòng nạp thêm tiền.` },
      };
    }

    const supplierItem = {
      dayOfUse: days,
      password: String(reqItem.password || ''),
      user: String(reqItem.user || ''),
      protocolType: reqItem.protocolType === 'SOCKS' ? 'SOCKS' : 'HTTP',
      quantity,
      product: { id: productId },
    };
    if (product.provider) supplierItem.provider = String(product.provider);
    if (reqItem.location && reqItem.location !== 'RANDOM') supplierItem.location = String(reqItem.location);
    if (reqItem.rotateInterval !== undefined && reqItem.rotateInterval !== null && reqItem.rotateInterval !== '') {
      supplierItem.rotateInterval = Number(reqItem.rotateInterval);
    }

    const { status: sStatus, data: sData } = await HomeProxyModel.createOrder({
      paymentMethod: 'WALLET',
      products: [supplierItem],
    });
    if (sStatus !== 200 && sStatus !== 201) {
      const msg = Array.isArray(sData?.message) ? sData.message.join(', ') : sData?.message || 'Hệ thống cung cấp tạm thời không thể khởi tạo proxy.';
      return { status: sStatus >= 400 ? sStatus : 502, data: { message: msg } };
    }

    const updatedUser = UserModel.adjustBalance(ctx.user.id, -totalPrice, false);
    const supplierOrderId = String(sData?.orderId || sData?.id || '');
    const order = OrderModel.createOrder({
      userId: ctx.user.id,
      supplierOrderId,
      productId,
      productName: product.name || 'Proxy',
      provider: product.provider || '',
      categoryTypeId: product?.category?.categorytype?.id || 1,
      quantity,
      days,
      unitPrice,
      totalPrice,
      status: sData?.status || 'SUCCESS',
    });

    if (supplierOrderId) {
      const { status: lpStatus, data: lpData } = await HomeProxyModel.listProxies({
        orderId: supplierOrderId,
        limit: quantity + 10,
      });
      if (lpStatus === 200) {
        const pids = (lpData?.data || []).map((x) => Number(x.id)).filter(Boolean);
        OrderModel.linkOwnedProxies(ctx.user.id, order.code, supplierOrderId, pids);
      }
    }

    return {
      status: 200,
      data: {
        orderId: order.code,
        supplierOrderId,
        status: order.status,
        amount: totalPrice,
        order,
        balance: updatedUser?.balance ?? 0,
      },
    };
  },
};

module.exports = { StoreController, getPriceOverrides };
