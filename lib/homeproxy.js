const DEFAULT_API_BASE = 'https://api.homeproxy.vn/api/v1';
const DEFAULT_ROTATE_BASE = 'https://api-proxy.homeproxy.vn/v3';

function getEnv(name, fallback = '') {
  return (process.env[name] || fallback).trim();
}

function maskToken(token) {
  if (!token) return '';
  if (token.length <= 14) return '***';
  return `${token.slice(0, 10)}...${token.slice(-6)}`;
}

function resolveCredentials(headers = {}) {
  const envToken = getEnv('HOMEPROXY_API_TOKEN');
  const envMerchant = getEnv('HOMEPROXY_MERCHANT_ID');
  const allowClient = getEnv('ALLOW_CLIENT_CREDENTIALS', 'true').toLowerCase() !== 'false';

  const clientToken = allowClient ? String(headers['x-api-token'] || '').trim() : '';
  const clientMerchant = allowClient ? String(headers['x-merchant-id'] || '').trim() : '';

  const token = clientToken || envToken;
  const merchantId = clientMerchant || envMerchant;

  return {
    token,
    merchantId,
    source: clientToken ? 'client' : envToken ? 'server' : 'none',
    allowClient,
    hasServerToken: Boolean(envToken),
    apiBase: getEnv('HOMEPROXY_API_BASE', DEFAULT_API_BASE).replace(/\/+$/, ''),
    rotateBase: getEnv('HOMEPROXY_ROTATE_BASE', DEFAULT_ROTATE_BASE).replace(/\/+$/, ''),
  };
}

async function upstreamRequest({ url, method = 'GET', token, merchantId, body }) {
  const reqHeaders = {
    Accept: 'application/json',
  };
  if (token) {
    reqHeaders.Authorization = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
  }
  if (merchantId) {
    reqHeaders['x-merchant-id'] = merchantId;
  }
  if (body !== undefined) {
    reqHeaders['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  return {
    ok: res.ok,
    status: res.status,
    data,
  };
}

function normalizeRoute(urlPath) {
  return urlPath.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
}

async function handleApiRoute({ method, pathname, query, headers, body }) {
  const route = normalizeRoute(pathname);
  const creds = resolveCredentials(headers);

  // Health & config status
  if (method === 'GET' && route === '/health') {
    return {
      status: 200,
      data: {
        ok: true,
        connected: Boolean(creds.token),
        source: creds.source,
        hasServerToken: creds.hasServerToken,
        allowClientCredentials: creds.allowClient,
        maskedToken: maskToken(creds.token),
        merchantId: creds.merchantId,
        apiBase: creds.apiBase,
      },
    };
  }

  // Key Xoay endpoint (does not require Bearer token — uses query token key)
  if (method === 'GET' && route === '/key-rotate') {
    const key = String(query.token || '').trim();
    if (!key) {
      return { status: 400, data: { message: 'Vui lòng nhập Key Xoay (token).' } };
    }
    const checkOnly = query.checkOnly === 'true' || query.checkOnly === '1';
    const targetUrl = `${creds.rotateBase}/users/rotatev2?token=${encodeURIComponent(key)}${checkOnly ? '&checkOnly=true' : ''}`;
    const result = await upstreamRequest({ url: targetUrl, method: 'GET' });
    return { status: result.status, data: result.data };
  }

  // All remaining routes require Bearer token
  if (!creds.token) {
    return {
      status: 401,
      data: {
        message: 'Chưa cấu hình HomeProxy API Token. Vui lòng thêm HOMEPROXY_API_TOKEN trong .env hoặc nhập tại mục Cài đặt API.',
      },
    };
  }

  // GET /api/me -> GET /api/v1/auth/me
  if (method === 'GET' && route === '/me') {
    const result = await upstreamRequest({
      url: `${creds.apiBase}/auth/me`,
      method: 'GET',
      token: creds.token,
      merchantId: creds.merchantId,
    });
    return { status: result.status, data: result.data };
  }

  // POST /api/deposit -> POST /api/v1/transactions
  if (method === 'POST' && route === '/deposit') {
    const amount = Number(body?.amount);
    if (!Number.isFinite(amount) || amount < 10000) {
      return { status: 422, data: { message: 'Số tiền nạp tối thiểu là 10,000 VNĐ.' } };
    }
    const result = await upstreamRequest({
      url: `${creds.apiBase}/transactions`,
      method: 'POST',
      token: creds.token,
      merchantId: creds.merchantId,
      body: { amount: Math.round(amount) },
    });
    return { status: result.status, data: result.data };
  }

  // GET /api/products -> GET /api/v1/products
  if (method === 'GET' && route === '/products') {
    const params = new URLSearchParams();
    params.set('limit', String(query.limit || '100'));
    if (query.page) params.set('page', String(query.page));
    if (query.categoryTypeId) {
      params.set(
        'filters',
        JSON.stringify({ category: { categorytype: { id: Number(query.categoryTypeId) } } })
      );
    }
    const result = await upstreamRequest({
      url: `${creds.apiBase}/products?${params.toString()}`,
      method: 'GET',
      token: creds.token,
      merchantId: creds.merchantId,
    });
    return { status: result.status, data: result.data };
  }

  // POST /api/orders -> POST /api/v1/orders
  if (method === 'POST' && route === '/orders') {
    if (!body || !Array.isArray(body.products) || body.products.length === 0) {
      return { status: 422, data: { message: 'Danh sách sản phẩm đặt mua không hợp lệ.' } };
    }
    const payload = {
      paymentMethod: body.paymentMethod || 'WALLET',
      products: body.products.map((item) => {
        const clean = {
          dayOfUse: Number(item.dayOfUse) || 1,
          password: String(item.password || ''),
          user: String(item.user || ''),
          protocolType: item.protocolType === 'SOCKS' ? 'SOCKS' : 'HTTP',
          quantity: Math.max(1, Number(item.quantity) || 1),
          product: { id: String(item.product?.id || item.productId || '') },
        };
        if (item.provider) clean.provider = String(item.provider);
        if (item.location && item.location !== 'RANDOM') clean.location = String(item.location);
        if (item.rotateInterval !== undefined && item.rotateInterval !== null && item.rotateInterval !== '') {
          clean.rotateInterval = Number(item.rotateInterval);
        }
        return clean;
      }),
    };
    const result = await upstreamRequest({
      url: `${creds.apiBase}/orders`,
      method: 'POST',
      token: creds.token,
      merchantId: creds.merchantId,
      body: payload,
    });
    return { status: result.status, data: result.data };
  }

  // GET /api/proxies -> GET /api/v1/users/proxies
  if (method === 'GET' && route === '/proxies') {
    const params = new URLSearchParams();
    params.set('sort', JSON.stringify([{ orderBy: 'createdAt', order: 'desc' }]));
    params.set('page', String(query.page || '1'));
    params.set('limit', String(query.limit || '50'));
    if (query.categoryTypeId && query.categoryTypeId !== 'all') {
      params.set(
        'filters',
        JSON.stringify({
          proxy: { ipaddress: { categorytype: { id: Number(query.categoryTypeId) } } },
        })
      );
    }
    let url = `${creds.apiBase}/users/proxies?${params.toString()}`;
    if (query.orderId) {
      url += `&filter=orderId:$eq:string:${encodeURIComponent(String(query.orderId).trim())}`;
    }
    const result = await upstreamRequest({
      url,
      method: 'GET',
      token: creds.token,
      merchantId: creds.merchantId,
    });
    return { status: result.status, data: result.data };
  }

  // GET /api/proxies/:id/rotate -> GET /api/v1/proxies/{id}/rotate
  const rotateMatch = route.match(/^\/proxies\/([^/]+)\/rotate$/);
  if (method === 'GET' && rotateMatch) {
    const proxyId = encodeURIComponent(rotateMatch[1]);
    const result = await upstreamRequest({
      url: `${creds.apiBase}/proxies/${proxyId}/rotate`,
      method: 'GET',
      token: creds.token,
    });
    return { status: result.status, data: result.data };
  }

  // POST /api/proxies/change-info -> POST /api/v1/orders/change-info-proxies
  if (method === 'POST' && route === '/proxies/change-info') {
    if (!Array.isArray(body?.userProxyIds) || body.userProxyIds.length === 0) {
      return { status: 422, data: { message: 'Vui lòng chọn ít nhất một proxy để cập nhật.' } };
    }
    const payload = {
      userProxyIds: body.userProxyIds.map((id) => Number(id)),
    };
    if (body.username !== undefined && body.username !== '') payload.username = String(body.username);
    if (body.password !== undefined && body.password !== '') payload.password = String(body.password);
    if (body.protocol) payload.protocol = body.protocol === 'SOCKS' ? 'SOCKS' : 'HTTP';
    if (body.rotateInterval !== undefined && body.rotateInterval !== null && body.rotateInterval !== '') {
      payload.rotateInterval = Number(body.rotateInterval);
    }
    const result = await upstreamRequest({
      url: `${creds.apiBase}/orders/change-info-proxies`,
      method: 'POST',
      token: creds.token,
      merchantId: creds.merchantId,
      body: payload,
    });
    return { status: result.status, data: result.data };
  }

  // POST /api/proxies/renew -> POST /api/v1/orders/renewal-proxies
  if (method === 'POST' && route === '/proxies/renew') {
    if (!Array.isArray(body?.userProxyIds) || body.userProxyIds.length === 0) {
      return { status: 422, data: { message: 'Vui lòng chọn ít nhất một proxy để gia hạn.' } };
    }
    const days = Number(body.dayOfRenewal);
    if (!Number.isFinite(days) || days < 1) {
      return { status: 422, data: { message: 'Số ngày gia hạn phải lớn hơn hoặc bằng 1.' } };
    }
    const payload = {
      userProxyIds: body.userProxyIds.map((id) => Number(id)),
      dayOfRenewal: Math.round(days),
      isRenewal: false,
      categoryTypeId: Number(body.categoryTypeId) || 1,
    };
    const result = await upstreamRequest({
      url: `${creds.apiBase}/orders/renewal-proxies`,
      method: 'POST',
      token: creds.token,
      merchantId: creds.merchantId,
      body: payload,
    });
    return { status: result.status, data: result.data };
  }

  return { status: 404, data: { message: `Không tìm thấy API endpoint: ${method} ${route}` } };
}

module.exports = {
  handleApiRoute,
  resolveCredentials,
};
