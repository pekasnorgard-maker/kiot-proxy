export const StoreModel = {
  state: {
    view: 'store',
    user: null,
    products: [],
    proxies: [],
    orders: [],
    deposits: [],
    adminData: null,
    selectedProxyIds: new Set(),
    activeCategory: 'all',
    productSearch: '',
    productSort: 'featured',
    proxyTypeFilter: 'all',
    proxyOrderFilter: '',
    proxySearch: '',
    activeProduct: null,
    lastOrderId: null,
    pendingNavAfterLogin: null,
    pendingProductAfterLogin: null,
    countdownTimer: null,
  },

  async request(path, options = {}) {
    const headers = { Accept: 'application/json', ...(options.headers || {}) };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(path, {
      method: options.method || 'GET',
      credentials: 'same-origin',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { message: text };
    }
    if (!res.ok) {
      const msg = data?.message || data?.error || `Lỗi máy chủ (${res.status})`;
      const err = new Error(Array.isArray(msg) ? msg.join(', ') : msg);
      err.status = res.status;
      throw err;
    }
    return data;
  },

  // Auth API
  fetchMe() {
    return this.request('/api/auth/me');
  },
  login(identifier, password) {
    return this.request('/api/auth/login', { method: 'POST', body: { identifier, password } });
  },
  register(payload) {
    return this.request('/api/auth/register', { method: 'POST', body: payload });
  },
  logout() {
    return this.request('/api/auth/logout', { method: 'POST' });
  },
  updateProfile(fullName, phone) {
    return this.request('/api/auth/profile', { method: 'POST', body: { fullName, phone } });
  },
  changePassword(currentPassword, newPassword) {
    return this.request('/api/auth/password', { method: 'POST', body: { currentPassword, newPassword } });
  },

  // Store & Orders API
  fetchHealth() {
    return this.request('/api/health');
  },
  fetchProducts() {
    return this.request('/api/products?limit=100');
  },
  fetchOrders() {
    return this.request('/api/orders');
  },
  createOrder(productItem) {
    return this.request('/api/orders', {
      method: 'POST',
      body: { paymentMethod: 'WALLET', products: [productItem] },
    });
  },

  // Proxies & Key Xoay API
  fetchProxies({ categoryTypeId = 'all', orderId = '' } = {}) {
    const params = new URLSearchParams({ limit: '100', page: '1' });
    if (categoryTypeId !== 'all') params.set('categoryTypeId', categoryTypeId);
    if (orderId.trim()) params.set('orderId', orderId.trim());
    return this.request(`/api/proxies?${params.toString()}`);
  },
  rotateProxy(id) {
    return this.request(`/api/proxies/${encodeURIComponent(id)}/rotate`);
  },
  changeProxyInfo(payload) {
    return this.request('/api/proxies/change-info', { method: 'POST', body: payload });
  },
  renewProxies(payload) {
    return this.request('/api/proxies/renew', { method: 'POST', body: payload });
  },
  keyRotate(token, checkOnly = false) {
    const qs = new URLSearchParams({ token });
    if (checkOnly) qs.set('checkOnly', 'true');
    return this.request(`/api/key-rotate?${qs.toString()}`);
  },

  // Wallet & Deposits API
  fetchDeposits() {
    return this.request('/api/deposits');
  },
  createDeposit(amount) {
    return this.request('/api/deposits', { method: 'POST', body: { amount } });
  },

  // Admin API
  fetchAdminOverview() {
    return this.request('/api/admin/overview');
  },
  reviewDeposit(id, action) {
    return this.request(`/api/admin/deposits/${encodeURIComponent(id)}/review`, {
      method: 'POST',
      body: { action },
    });
  },
  adjustUserBalance(id, delta) {
    return this.request(`/api/admin/users/${encodeURIComponent(id)}/balance`, {
      method: 'POST',
      body: { delta },
    });
  },
  updateMarkup(markupPercent) {
    return this.request('/api/admin/settings/markup', {
      method: 'POST',
      body: { markupPercent },
    });
  },
  updateBanner(bannerUrl, bannerLink) {
    return this.request('/api/admin/settings/banner', {
      method: 'POST',
      body: { bannerUrl, bannerLink },
    });
  },
  updateProductPrice(productId, price, originPrice) {
    return this.request('/api/admin/settings/price', {
      method: 'POST',
      body: { productId, price, originPrice },
    });
  },
};
