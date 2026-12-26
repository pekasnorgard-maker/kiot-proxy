const { HomeProxyModel } = require('../models/homeproxyModel');
const { OrderModel } = require('../models/orderModel');

function ensureOwnership(user, proxyIds) {
  if (user.role === 'admin') return true;
  const owned = OrderModel.getOwnedProxyIds(user.id);
  return proxyIds.every((pid) => owned.has(Number(pid)));
}

const ProxyController = {
  async listProxies(ctx) {
    if (!ctx.user) return { status: 401, data: { message: 'Vui lòng đăng nhập để xem danh sách proxy đã mua.' } };
    const query = ctx.query || {};
    const ownedIds = ctx.user.role === 'admin' ? null : OrderModel.getOwnedProxyIds(ctx.user.id);
    if (ownedIds && ownedIds.size === 0) {
      return { status: 200, data: { data: [], total: 0, hasNextPage: false } };
    }
    const { status, data } = await HomeProxyModel.listProxies({
      categoryTypeId: query.categoryTypeId || 'all',
      orderId: ctx.user.role === 'admin' ? String(query.orderId || '') : '',
      page: Number(query.page) || 1,
      limit: Number(query.limit) || 100,
    });
    if (status !== 200) return { status, data: { message: data?.message || 'Không thể tải danh sách proxy.' } };
    let items = data?.data || [];
    if (ownedIds) items = items.filter((x) => x.id !== undefined && ownedIds.has(Number(x.id)));
    return { status: 200, data: { data: items, total: items.length, hasNextPage: false } };
  },

  async rotateProxy(ctx) {
    if (!ctx.user) return { status: 401, data: { message: 'Vui lòng đăng nhập.' } };
    const pid = Number(ctx.params?.id);
    if (!Number.isFinite(pid)) return { status: 400, data: { message: 'ID proxy không hợp lệ.' } };
    if (!ensureOwnership(ctx.user, [pid])) {
      return { status: 403, data: { message: 'Bạn không có quyền thao tác trên proxy này.' } };
    }
    return HomeProxyModel.rotateProxy(pid);
  },

  async changeInfo(ctx) {
    if (!ctx.user) return { status: 401, data: { message: 'Vui lòng đăng nhập.' } };
    const ids = ctx.body?.userProxyIds;
    if (!Array.isArray(ids) || !ids.length) {
      return { status: 422, data: { message: 'Vui lòng chọn ít nhất một proxy để cập nhật.' } };
    }
    const intIds = ids.map(Number);
    if (!ensureOwnership(ctx.user, intIds)) {
      return { status: 403, data: { message: 'Bạn không có quyền chỉnh sửa một số proxy đã chọn.' } };
    }
    const payload = { userProxyIds: intIds };
    if (ctx.body.username) payload.username = String(ctx.body.username);
    if (ctx.body.password) payload.password = String(ctx.body.password);
    if (ctx.body.protocol) payload.protocol = ctx.body.protocol === 'SOCKS' ? 'SOCKS' : 'HTTP';
    if (ctx.body.rotateInterval !== undefined && ctx.body.rotateInterval !== null && ctx.body.rotateInterval !== '') {
      payload.rotateInterval = Number(ctx.body.rotateInterval);
    }
    return HomeProxyModel.changeInfoProxies(payload);
  },

  async renew(ctx) {
    if (!ctx.user) return { status: 401, data: { message: 'Vui lòng đăng nhập.' } };
    const ids = ctx.body?.userProxyIds;
    if (!Array.isArray(ids) || !ids.length) {
      return { status: 422, data: { message: 'Vui lòng chọn ít nhất một proxy để gia hạn.' } };
    }
    const intIds = ids.map(Number);
    if (!ensureOwnership(ctx.user, intIds)) {
      return { status: 403, data: { message: 'Bạn không có quyền gia hạn một số proxy đã chọn.' } };
    }
    const days = Number(ctx.body.dayOfRenewal);
    if (!Number.isFinite(days) || days < 1) {
      return { status: 422, data: { message: 'Số ngày gia hạn phải lớn hơn hoặc bằng 1.' } };
    }
    return HomeProxyModel.renewProxies({
      userProxyIds: intIds,
      dayOfRenewal: Math.round(days),
      isRenewal: false,
      categoryTypeId: Number(ctx.body.categoryTypeId) || 1,
    });
  },

  async keyRotate(ctx) {
    const key = String(ctx.query?.token || '').trim();
    if (!key) return { status: 400, data: { message: 'Vui lòng nhập Key Xoay (token).' } };
    const checkOnly = ctx.query?.checkOnly === 'true' || ctx.query?.checkOnly === '1';
    return HomeProxyModel.keyRotate(key, checkOnly);
  },
};

module.exports = { ProxyController };
