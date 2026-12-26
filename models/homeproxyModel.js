const { Config } = require('../config/env');

async function request({ url, method = 'GET', withAuth = true, withMerchant = true, body }) {
  const headers = {
    Accept: 'application/json',
    'User-Agent': 'NAProxy-Commercial/2.0',
  };
  if (withAuth && Config.HOMEPROXY_API_TOKEN) {
    const tok = Config.HOMEPROXY_API_TOKEN;
    headers.Authorization = tok.startsWith('Bearer ') ? tok : `Bearer ${tok}`;
  }
  if (withMerchant && Config.HOMEPROXY_MERCHANT_ID) {
    headers['x-merchant-id'] = Config.HOMEPROXY_MERCHANT_ID;
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  try {
    const res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    return { status: res.status, data };
  } catch (err) {
    return {
      status: 502,
      data: { message: 'Không thể kết nối tới hệ thống cung cấp proxy.', detail: err?.message || String(err) },
    };
  }
}

const HomeProxyModel = {
  isConfigured() {
    return Boolean(Config.HOMEPROXY_API_TOKEN);
  },
  getSupplierAccount() {
    return request({ url: `${Config.HOMEPROXY_API_BASE}/auth/me`, method: 'GET' });
  },
  getProducts({ limit = 100, categoryTypeId } = {}) {
    const params = new URLSearchParams({ limit: String(limit) });
    if (categoryTypeId) {
      params.set('filters', JSON.stringify({ category: { categorytype: { id: Number(categoryTypeId) } } }));
    }
    return request({ url: `${Config.HOMEPROXY_API_BASE}/products?${params.toString()}`, method: 'GET' });
  },
  createOrder(payload) {
    return request({ url: `${Config.HOMEPROXY_API_BASE}/orders`, method: 'POST', body: payload });
  },
  listProxies({ categoryTypeId, orderId = '', page = 1, limit = 100 } = {}) {
    const params = new URLSearchParams({
      sort: JSON.stringify([{ orderBy: 'createdAt', order: 'desc' }]),
      page: String(page),
      limit: String(limit),
    });
    if (categoryTypeId && String(categoryTypeId) !== 'all') {
      params.set('filters', JSON.stringify({ proxy: { ipaddress: { categorytype: { id: Number(categoryTypeId) } } } }));
    }
    let url = `${Config.HOMEPROXY_API_BASE}/users/proxies?${params.toString()}`;
    if (orderId) url += `&filter=orderId:$eq:string:${encodeURIComponent(orderId.trim())}`;
    return request({ url, method: 'GET' });
  },
  rotateProxy(proxyId) {
    return request({
      url: `${Config.HOMEPROXY_API_BASE}/proxies/${encodeURIComponent(String(proxyId))}/rotate`,
      method: 'GET',
      withMerchant: false,
    });
  },
  changeInfoProxies(payload) {
    return request({ url: `${Config.HOMEPROXY_API_BASE}/orders/change-info-proxies`, method: 'POST', body: payload });
  },
  renewProxies(payload) {
    return request({ url: `${Config.HOMEPROXY_API_BASE}/orders/renewal-proxies`, method: 'POST', body: payload });
  },
  createSupplierDeposit(amount) {
    return request({
      url: `${Config.HOMEPROXY_API_BASE}/transactions`,
      method: 'POST',
      withMerchant: false,
      body: { amount: Math.round(amount) },
    });
  },
  keyRotate(key, checkOnly = false) {
    const url = `${Config.HOMEPROXY_ROTATE_BASE}/users/rotatev2?token=${encodeURIComponent(key)}${checkOnly ? '&checkOnly=true' : ''}`;
    return request({ url, method: 'GET', withAuth: false, withMerchant: false });
  },
};

module.exports = { HomeProxyModel };
