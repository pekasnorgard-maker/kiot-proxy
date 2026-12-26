(() => {
  const LS_TOKEN = 'naproxy_api_token';
  const LS_MERCHANT = 'naproxy_merchant_id';
  const LS_THEME = 'naproxy_theme';
  const LS_LAST_KEY = 'naproxy_last_rotate_key';

  const state = {
    view: 'store',
    health: null,
    account: null,
    products: [],
    proxies: [],
    selectedProxyIds: new Set(),
    activeCategory: 'all',
    productSearch: '',
    productSort: 'featured',
    proxyTypeFilter: 'all',
    proxyOrderFilter: '',
    proxySearch: '',
    activeProduct: null,
    lastOrderId: null,
    countdownTimer: null,
  };

  const PAGE_META = {
    store: ['Mua Proxy', 'IP sạch dân cư & datacenter kích hoạt tức thì qua HomeProxy API'],
    proxies: ['Proxy đã mua', 'Quản lý danh sách proxy, xoay IP, đổi tài khoản và gia hạn tự động'],
    'key-rotate': ['Công cụ Key Xoay', 'Kiểm tra trạng thái & xoay IP trực tiếp qua API v3 Key Xoay'],
    deposit: ['Nạp tiền QR', 'Tạo lệnh chuyển khoản ngân hàng kèm mã QR tự động cộng số dư'],
    settings: ['Cài đặt API', 'Trạng thái kết nối HomeProxy API và thông tin tài khoản hiện tại'],
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  // Helpers
  function formatVND(value) {
    const num = Number(value) || 0;
    return `${num.toLocaleString('vi-VN')}đ`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg, type = 'success') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    $('#toastContainer').appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 220);
    }, 3400);
  }

  async function copyText(text, label = 'Đã sao chép!') {
    try {
      await navigator.clipboard.writeText(text);
      showToast(label, 'success');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast(label, 'success');
    }
  }

  function getAuthHeaders() {
    const headers = { Accept: 'application/json' };
    const localToken = (localStorage.getItem(LS_TOKEN) || '').trim();
    const localMerchant = (localStorage.getItem(LS_MERCHANT) || '').trim();
    if (localToken) headers['x-api-token'] = localToken;
    if (localMerchant) headers['x-merchant-id'] = localMerchant;
    return headers;
  }

  async function apiFetch(path, options = {}) {
    const headers = { ...getAuthHeaders(), ...(options.headers || {}) };
    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(path, {
      ...options,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { message: text };
    }
    if (!res.ok) {
      const errMsg = data?.message || data?.error || `Lỗi API (${res.status})`;
      throw new Error(Array.isArray(errMsg) ? errMsg.join(', ') : errMsg);
    }
    return data;
  }

  // Classify HomeProxy products cleanly
  function classifyProduct(p) {
    const cat = p.category || {};
    const ctId = cat.categorytype?.id;
    const slug = (cat.slug || '').toLowerCase();
    const provider = (p.provider || '').toUpperCase();

    if (ctId === 4 || slug.includes('combo')) return 'combo';
    if (ctId === 2 || slug.includes('xoay')) return 'rotate';
    if (slug.includes('datacenter') || provider === 'US' || provider === 'CMC') return 'datacenter';
    return 'static-vn';
  }

  function getProductBilling(p) {
    const unitRaw = ((p.category && p.category.unit) || 'ngày').toLowerCase();
    if (unitRaw.includes('thang') || unitRaw.includes('tháng')) {
      return { mode: 'month', label: 'tháng', fixedDays: 30 };
    }
    if (unitRaw.includes('tuan') || unitRaw.includes('tuần')) {
      return { mode: 'week', label: 'tuần', fixedDays: 7 };
    }
    return { mode: 'day', label: 'ngày', fixedDays: null };
  }

  function getCleanDescription(p) {
    const raw = (p.description || '').trim();
    const catDesc = (p.category?.description || '').trim();
    const bad = new Set(['', 'qq', 'abc', 'nothing', 'string', 'test']);
    if (!bad.has(raw.toLowerCase()) && raw.length > 5) return raw;
    if (catDesc && !bad.has(catDesc.toLowerCase())) return catDesc;
    const cls = classifyProduct(p);
    if (cls === 'rotate') return 'Proxy xoay IP dân cư Việt Nam tự động, hỗ trợ xoay qua API.';
    if (cls === 'datacenter') return 'Proxy Datacenter tốc độ cao, băng thông không giới hạn.';
    if (cls === 'combo') return 'Gói combo số lượng lớn giá ưu đãi dành cho đội nhóm & MMO.';
    return 'Proxy tĩnh dân cư IP sạch Việt Nam ổn định 24/7.';
  }

  function getProviderBadgeClass(p) {
    const prov = (p.provider || '').toLowerCase();
    const cls = classifyProduct(p);
    if (cls === 'rotate') return 'violet';
    if (cls === 'combo') return 'amber';
    if (prov === 'viettel') return 'coral';
    if (prov === 'fpt') return 'amber';
    if (prov === 'mobifone' || prov === 'us') return 'emerald';
    if (prov === 'cmc') return 'violet';
    return '';
  }

  function bindGlassGlare() {
    $$('.glass-glare').forEach((el) => {
      if (el.dataset.glareBound) return;
      el.dataset.glareBound = '1';
      el.addEventListener('pointermove', (e) => {
        const rect = el.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        const y = ((e.clientY - rect.top) / rect.height) * 100;
        el.style.setProperty('--mx', `${x.toFixed(1)}%`);
        el.style.setProperty('--my', `${y.toFixed(1)}%`);
      });
    });
  }

  function getDisplayTitle(p) {
    const prov = (p.provider || '').toUpperCase();
    const name = (p.name || '').trim();
    if (['VIETTEL', 'FPT', 'VNPT', 'MOBIFONE'].includes(name.toUpperCase())) {
      const billing = getProductBilling(p);
      return `Proxy Tĩnh ${name.toUpperCase()} (${billing.mode === 'month' ? 'Tháng' : 'Ngày'})`;
    }
    if (name.toUpperCase() === 'US') return 'Proxy Datacenter US (Tháng)';
    return name || `Gói Proxy ${prov}`;
  }

  // Navigation
  function switchView(viewName) {
    if (!PAGE_META[viewName]) viewName = 'store';
    state.view = viewName;
    $$('.view').forEach((el) => el.classList.toggle('active', el.id === `view-${viewName}`));
    $$('.nav-item').forEach((el) => el.classList.toggle('active', el.dataset.nav === viewName));
    $('#pageTitle').textContent = PAGE_META[viewName][0];
    $('#pageSubtitle').textContent = PAGE_META[viewName][1];
    closeSidebar();

    if (viewName === 'proxies') loadProxies();
    if (viewName === 'key-rotate') updateCodeSnippets();
  }

  function openSidebar() {
    $('#sidebar').classList.add('open');
    $('#sidebarBackdrop').classList.add('open');
  }

  function closeSidebar() {
    $('#sidebar').classList.remove('open');
    $('#sidebarBackdrop').classList.remove('open');
  }

  // Theme
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(LS_THEME, theme);
    $('#themeIconSun').classList.toggle('hidden', theme === 'dark');
    $('#themeIconMoon').classList.toggle('hidden', theme !== 'dark');
  }

  // Data Loading
  async function loadHealth() {
    try {
      const h = await apiFetch('/api/health');
      state.health = h;
      const connected = Boolean(h.connected);
      $('#sidebarStatusDot').className = `status-dot ${connected ? 'online' : 'offline'}`;
      $('#statApiStatus').textContent = connected ? 'Đã kết nối' : 'Chưa kết nối';
      $('#statApiStatus').className = `stat-value text-sm ${connected ? 'text-emerald' : ''}`;
      $('#statApiStatus').style.color = connected ? '' : 'var(--danger)';

      $('#cfgStatus').textContent = connected ? 'Đang hoạt động' : 'Chưa cấu hình token';
      $('#cfgSource').textContent =
        h.source === 'client' ? 'Trình duyệt (localStorage)' : h.source === 'server' ? 'Server (.env)' : 'Chưa có';
      $('#cfgMaskedToken').textContent = h.maskedToken || '—';
      $('#cfgMerchantDisplay').textContent = h.merchantId || '—';
      $('#cfgApiBase').textContent = h.apiBase || '—';

      if (!$('#inputMerchantId').value && h.merchantId) {
        $('#inputMerchantId').placeholder = h.merchantId;
      }
      $('#connectionBanner').classList.toggle('hidden', connected);
      return connected;
    } catch (err) {
      $('#sidebarStatusDot').className = 'status-dot offline';
      $('#statApiStatus').textContent = 'Lỗi kết nối';
      $('#connectionBanner').classList.remove('hidden');
      $('#connectionBannerMsg').textContent = err.message;
      return false;
    }
  }

  async function loadAccount() {
    try {
      const acc = await apiFetch('/api/me');
      state.account = acc;
      const balance = Number(acc.coin) || 0;
      const totalDep = Number(acc.totalDeposit) || 0;
      const fullName = [acc.firstName, acc.lastName].filter(Boolean).join(' ') || acc.fullName || acc.userName || 'Khách hàng';

      $('#sidebarBalance').textContent = formatVND(balance);
      $('#topbarBalance').textContent = formatVND(balance);
      $('#statBalance').textContent = formatVND(balance);
      $('#depositBalance').textContent = formatVND(balance);
      $('#depositTotal').textContent = formatVND(totalDep);
      $('#sidebarUser').textContent = `${fullName} · ${acc.merchant?.code || 'HomeProxy'}`;

      $('#accFullName').textContent = fullName;
      $('#accUserName').textContent = acc.userName || '—';
      $('#accEmail').textContent = acc.email || '—';
      $('#accPhone').textContent = acc.phone || '—';
      $('#accMerchantCode').textContent = acc.merchant?.code || acc.merchant?.id || '—';
      $('#accStatus').textContent = acc.status?.name || 'ACTIVE';
      $('#accCoin').textContent = formatVND(balance);
      $('#connectionBanner').classList.add('hidden');
    } catch (err) {
      state.account = null;
      $('#sidebarUser').textContent = 'Chưa xác thực API';
      $('#connectionBanner').classList.remove('hidden');
      $('#connectionBannerMsg').textContent = err.message;
    }
  }

  function renderProductSkeletons() {
    $('#productGrid').innerHTML = Array.from({ length: 6 }, () => '<div class="skeleton-card"></div>').join('');
  }

  async function loadProducts() {
    renderProductSkeletons();
    try {
      const res = await apiFetch('/api/products?limit=100');
      const items = Array.isArray(res.data) ? res.data : [];
      state.products = items;
      $('#navProductCount').textContent = String(items.length);
      $('#statProducts').textContent = String(items.length);
      updateCategoryCounts();
      renderProducts();
    } catch (err) {
      $('#productGrid').innerHTML = `
        <div class="panel" style="grid-column: 1 / -1">
          <div class="empty-state">
            <h3>Không thể tải danh sách gói Proxy</h3>
            <p>${escapeHtml(err.message)}</p>
            <button class="btn btn-primary" onclick="location.reload()">Thử lại</button>
          </div>
        </div>`;
    }
  }

  function updateCategoryCounts() {
    const counts = { all: state.products.length, 'static-vn': 0, rotate: 0, datacenter: 0, combo: 0 };
    for (const p of state.products) {
      const c = classifyProduct(p);
      if (counts[c] !== undefined) counts[c]++;
    }
    Object.entries(counts).forEach(([k, v]) => {
      const el = $(`[data-count="${k}"]`);
      if (el) el.textContent = String(v);
    });
  }

  function renderProducts() {
    let list = [...state.products];

    if (state.activeCategory !== 'all') {
      list = list.filter((p) => classifyProduct(p) === state.activeCategory);
    }

    const q = state.productSearch.trim().toLowerCase();
    if (q) {
      list = list.filter((p) => {
        const hay = `${getDisplayTitle(p)} ${p.name || ''} ${p.provider || ''} ${p.category?.name || ''} ${getCleanDescription(p)}`.toLowerCase();
        return hay.includes(q);
      });
    }

    if (state.productSort === 'price-asc') {
      list.sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
    } else if (state.productSort === 'price-desc') {
      list.sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));
    } else if (state.productSort === 'discount') {
      const disc = (p) => (p.originPrice > p.price ? (p.originPrice - p.price) / p.originPrice : 0);
      list.sort((a, b) => disc(b) - disc(a));
    } else {
      const order = { rotate: 1, 'static-vn': 2, datacenter: 3, combo: 4 };
      list.sort((a, b) => (order[classifyProduct(a)] || 9) - (order[classifyProduct(b)] || 9) || (a.price - b.price));
    }

    if (list.length === 0) {
      $('#productGrid').innerHTML = `
        <div class="empty-state glass-surface" style="grid-column: 1 / -1; border-radius: 24px">
          <h3>Không tìm thấy gói Proxy phù hợp</h3>
          <p>Thử chọn danh mục khác hoặc xóa bộ lọc tìm kiếm.</p>
        </div>`;
      return;
    }

    $('#productGrid').innerHTML = list
      .map((p) => {
        const billing = getProductBilling(p);
        const cls = classifyProduct(p);
        const badgeCls = getProviderBadgeClass(p);
        const badgeText = cls === 'combo' ? 'COMBO' : cls === 'rotate' ? 'XOAY IP' : p.provider || 'HOMEPROXY';
        const price = Number(p.price) || 0;
        const orig = Number(p.originPrice) || 0;
        const discountPct = orig > price ? Math.round(((orig - price) / orig) * 100) : 0;

        const tags =
          cls === 'rotate'
            ? ['HTTP / SOCKS5', 'Auto Rotate', 'API v3']
            : cls === 'combo'
              ? ['Giá sỉ', 'HTTP / SOCKS5', 'Kích hoạt ngay']
              : cls === 'datacenter'
                ? ['Băng thông KGH', '99.9% Uptime', 'HTTP / SOCKS5']
                : ['IP sạch VN', 'HTTP / SOCKS5', 'Gia hạn dễ'];

        const isRotate = cls === 'rotate';

        return `
          <article class="product-card glass-surface glass-glare${isRotate ? ' featured-rotate' : ''}">
            <div class="pc-top">
              <div class="pc-top-left">
                <span class="pc-isp ${badgeCls}">${escapeHtml(badgeText)}</span>
                ${isRotate ? '<span class="featured-tag">Nổi bật</span>' : ''}
              </div>
              ${discountPct > 0 ? `<span class="pc-discount">-${discountPct}%</span>` : `<span class="badge badge-neutral">${escapeHtml(p.category?.categorytype?.name || 'Proxy')}</span>`}
            </div>
            <h3 class="pc-title">${escapeHtml(getDisplayTitle(p))}</h3>
            <p class="pc-desc">${escapeHtml(getCleanDescription(p))}</p>
            <div class="pc-tags">
              ${tags.map((t) => `<span class="pc-tag">${escapeHtml(t)}</span>`).join('')}
            </div>
            <div class="pc-bottom">
              <div class="pc-price">
                <div class="pc-price-row">
                  <span class="pc-price-now">${formatVND(price)}</span>
                  ${orig > price ? `<span class="pc-price-orig">${formatVND(orig)}</span>` : ''}
                </div>
                <span class="pc-price-unit">/ proxy / ${escapeHtml(billing.label)}</span>
              </div>
              <button class="btn btn-primary btn-sm buy-product-btn" data-product-id="${escapeHtml(p.id)}">
                Mua ngay
              </button>
            </div>
          </article>`;
      })
      .join('');

    bindGlassGlare();
  }

  // Order Modal Logic
  function randomAlphaNum(len) {
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    let out = '';
    for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function generateCredentials() {
    const isRotate = state.activeProduct && classifyProduct(state.activeProduct) === 'rotate';
    $('#ordUser').value = isRotate ? '' : `na${randomAlphaNum(6)}`;
    $('#ordPass').value = `p${randomAlphaNum(9)}`;
  }

  function openOrderModal(productId) {
    const p = state.products.find((item) => item.id === productId);
    if (!p) return;
    state.activeProduct = p;

    const cls = classifyProduct(p);
    const billing = getProductBilling(p);
    const isRotate = cls === 'rotate';
    const isUS = (p.provider || '').toUpperCase() === 'US';

    $('#orderFormFields').classList.remove('hidden');
    $('#orderSuccessView').classList.add('hidden');

    $('#orderModalBadge').className = `provider-badge ${getProviderBadgeClass(p)}`;
    $('#orderModalBadge').textContent = cls === 'combo' ? 'COMBO' : p.provider || 'HOMEPROXY';
    $('#orderModalTitle').textContent = getDisplayTitle(p);

    $('#ordQty').value = '1';
    if (billing.fixedDays) {
      $('#ordDays').value = String(billing.fixedDays);
      $('#ordDays').readOnly = true;
      $('#dayPresets').classList.add('hidden');
    } else {
      $('#ordDays').value = '7';
      $('#ordDays').readOnly = false;
      $('#dayPresets').classList.remove('hidden');
      $$('#dayPresets .mini-chip').forEach((c) => c.classList.toggle('active', c.dataset.days === '7'));
    }

    $('#ordRotateGroup').classList.toggle('hidden', !isRotate);
    $('#ordLocationGroup').classList.toggle('hidden', isUS || cls === 'combo');
    $('#ordUserHint').textContent = isRotate ? '(nên để trống với Proxy Xoay)' : '';
    $('#ordUser').required = !isRotate;

    generateCredentials();
    updateOrderSummary();
    $('#orderModal').classList.remove('hidden');
  }

  function updateOrderSummary() {
    const p = state.activeProduct;
    if (!p) return;
    const billing = getProductBilling(p);
    const qty = Math.max(1, Number($('#ordQty').value) || 1);
    const days = billing.fixedDays || Math.max(1, Number($('#ordDays').value) || 1);
    const unitPrice = Number(p.price) || 0;
    const total = billing.fixedDays ? unitPrice * qty : unitPrice * qty * days;
    const balance = Number(state.account?.coin) || 0;

    $('#sumUnitPrice').textContent = `${formatVND(unitPrice)} / ${billing.label}`;
    $('#sumDetail').textContent = billing.fixedDays
      ? `${qty} gói × ${billing.fixedDays} ngày`
      : `${qty} proxy × ${days} ngày`;
    $('#sumTotalPrice').textContent = formatVND(total);
    $('#sumWalletBalance').textContent = formatVND(balance);

    const lowBalance = state.account && balance < total;
    $('#insufficientAlert').classList.toggle('hidden', !lowBalance);
  }

  async function submitOrder(e) {
    e.preventDefault();
    const p = state.activeProduct;
    if (!p) return;

    const btn = $('#confirmOrderBtn');
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Đang tạo đơn hàng...';

    try {
      const cls = classifyProduct(p);
      const billing = getProductBilling(p);
      const item = {
        dayOfUse: billing.fixedDays || Math.max(1, Number($('#ordDays').value) || 1),
        password: $('#ordPass').value.trim(),
        user: $('#ordUser').value.trim(),
        protocolType: $('#ordProtocol').value,
        quantity: Math.max(1, Number($('#ordQty').value) || 1),
        product: { id: p.id },
      };

      if (p.provider) item.provider = p.provider;
      const loc = $('#ordLocation').value;
      if (!$('#ordLocationGroup').classList.contains('hidden') && loc && loc !== 'RANDOM') {
        item.location = loc;
      }
      if (cls === 'rotate') {
        item.rotateInterval = Number($('#ordRotateInterval').value) || 0;
      }

      const res = await apiFetch('/api/orders', {
        method: 'POST',
        body: {
          paymentMethod: 'WALLET',
          products: [item],
        },
      });

      state.lastOrderId = res.orderId || res.id || '';
      $('#resOrderId').textContent = state.lastOrderId || 'Đã tạo';
      $('#resOrderStatus').textContent = res.status || 'SUCCESS';
      $('#resOrderAmount').textContent = formatVND(res.amount || 0);

      $('#orderFormFields').classList.add('hidden');
      $('#orderSuccessView').classList.remove('hidden');
      showToast('Tạo đơn mua Proxy thành công!', 'success');

      // Refresh wallet & proxy counts in background
      loadAccount();
      loadProxies(true);
    } catch (err) {
      showToast(err.message || 'Không thể tạo đơn hàng.', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }

  // Owned Proxies
  async function loadProxies(silent = false) {
    if (!silent) {
      $('#proxyTableBody').innerHTML = `<tr><td colspan="7" class="text-center muted" style="padding:28px">Đang tải danh sách proxy...</td></tr>`;
    }
    try {
      const params = new URLSearchParams({ limit: '100', page: '1' });
      if (state.proxyTypeFilter !== 'all') params.set('categoryTypeId', state.proxyTypeFilter);
      if (state.proxyOrderFilter.trim()) params.set('orderId', state.proxyOrderFilter.trim());

      const res = await apiFetch(`/api/proxies?${params.toString()}`);
      const list = Array.isArray(res.data) ? res.data : [];
      state.proxies = list;
      state.selectedProxyIds.clear();
      $('#selectAllProxies').checked = false;

      const total = Number(res.total ?? list.length) || 0;
      $('#navProxyCount').textContent = String(total);
      $('#statOwned').textContent = String(total);

      renderProxies();
    } catch (err) {
      $('#proxyTableBody').innerHTML = `<tr><td colspan="7" class="text-center muted" style="padding:24px">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  function formatProxyLine(item, fmt = 'colon') {
    const px = item.proxy || {};
    const ip = px.ipaddress?.ip || px.ipaddress?.domain || '0.0.0.0';
    const port = px.port || '';
    const user = px.username || '';
    const pass = px.password || '';
    if (fmt === 'http') return `http://${user}:${pass}@${ip}:${port}`;
    if (fmt === 'socks5') return `socks5://${user}:${pass}@${ip}:${port}`;
    return `${ip}:${port}:${user}:${pass}`;
  }

  function formatExpiry(ts) {
    if (!ts) return '—';
    const ms = Number(ts) < 1e12 ? Number(ts) * 1000 : Number(ts);
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return String(ts);
    return d.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function isProxyRotating(item) {
    const ct = item.proxy?.ipaddress?.categorytype;
    if (ct?.id === 2) return true;
    if (typeof item.proxy?.rotateInterval === 'number') return true;
    return state.proxyTypeFilter === '2';
  }

  function renderProxies() {
    const q = state.proxySearch.trim().toLowerCase();
    const filtered = q
      ? state.proxies.filter((item) => {
          const hay = `${item.code || ''} ${item.proxy?.ipaddress?.ip || ''} ${item.proxy?.ipaddress?.domain || ''} ${item.proxy?.username || ''} ${item.proxy?.ipaddress?.provider || ''}`.toLowerCase();
          return hay.includes(q);
        })
      : state.proxies;

    updateBulkBar();

    if (filtered.length === 0) {
      $('#proxyTableBody').innerHTML = '';
      $('#proxyEmptyState').classList.remove('hidden');
      return;
    }

    $('#proxyEmptyState').classList.add('hidden');
    $('#proxyTableBody').innerHTML = filtered
      .map((item) => {
        const px = item.proxy || {};
        const addr = px.ipaddress || {};
        const ipPort = `${addr.ip || addr.domain || '—'}:${px.port || '—'}`;
        const userPass = `${px.username || '—'}:${px.password || '—'}`;
        const statusName = (item.status?.name || 'ACTIVE').toUpperCase();
        const badgeCls = statusName.includes('ACTIVE') || statusName.includes('HOẠT') ? 'badge-success' : 'badge-amber';
        const rotating = isProxyRotating(item);
        const checked = state.selectedProxyIds.has(Number(item.id)) ? 'checked' : '';

        return `
          <tr>
            <td class="col-check"><input type="checkbox" class="proxy-check" data-id="${escapeHtml(item.id)}" ${checked} /></td>
            <td>
              <div class="mono" style="font-weight:700">${escapeHtml(item.code || `#${item.id}`)}</div>
              <div class="tbl-sub"><span class="badge badge-sky">${escapeHtml(item.protocol || 'HTTP')}</span> ${rotating ? `Xoay ${px.rotateInterval ?? 0}p` : 'Tĩnh'}</div>
            </td>
            <td>
              <div class="mono" style="font-weight:600">${escapeHtml(ipPort)}</div>
              <div class="tbl-sub">${escapeHtml(addr.domain || '')}</div>
            </td>
            <td>
              <code class="mono">${escapeHtml(userPass)}</code>
            </td>
            <td>
              <div style="font-weight:700">${escapeHtml(addr.provider || '—')}</div>
              <div class="tbl-sub">${escapeHtml(addr.location || 'VN')}</div>
            </td>
            <td>
              <span class="badge ${badgeCls}">${escapeHtml(statusName)}</span>
              <div class="tbl-sub">HSD: ${escapeHtml(formatExpiry(item.expiredAt))}</div>
            </td>
            <td>
              <div class="row-actions">
                <button class="btn btn-secondary btn-sm row-copy-btn" data-id="${escapeHtml(item.id)}" title="Sao chép proxy">Copy</button>
                ${rotating ? `<button class="btn btn-primary btn-sm row-rotate-btn" data-id="${escapeHtml(item.id)}">Xoay IP</button>` : ''}
                <button class="btn btn-ghost btn-sm row-edit-btn" data-id="${escapeHtml(item.id)}" title="Đổi thông tin">Sửa</button>
                <button class="btn btn-ghost btn-sm row-renew-btn" data-id="${escapeHtml(item.id)}" title="Gia hạn">Gia hạn</button>
              </div>
            </td>
          </tr>`;
      })
      .join('');
  }

  function updateBulkBar() {
    const count = state.selectedProxyIds.size;
    $('#selectedCount').textContent = String(count);
    $('#bulkBar').classList.toggle('hidden', count === 0);
  }

  async function rotateSingleProxy(id, btn) {
    const orig = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Đang xoay...';
    try {
      const res = await apiFetch(`/api/proxies/${encodeURIComponent(id)}/rotate`);
      showToast(`IP mới: ${res.ip || res.proxy || 'Thành công'}`, 'success');
      if (res.proxy) {
        copyText(res.proxy, `Đã xoay & copy: ${res.proxy}`);
      }
      loadProxies(true);
    } catch (err) {
      showToast(err.message || 'Không thể xoay IP.', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = orig;
    }
  }

  // Change Info Modal
  let modalTargetIds = [];
  let modalTargetIsRotate = false;

  function openChangeInfoModal(ids) {
    modalTargetIds = ids.map(Number);
    const first = state.proxies.find((p) => Number(p.id) === modalTargetIds[0]);
    modalTargetIsRotate = first ? isProxyRotating(first) : state.proxyTypeFilter === '2';

    $('#ciCount').textContent = String(modalTargetIds.length);
    $('#ciUserGroup').classList.toggle('hidden', modalTargetIsRotate);
    $('#ciProtocolGroup').classList.toggle('hidden', modalTargetIsRotate);
    $('#ciRotateGroup').classList.toggle('hidden', !modalTargetIsRotate);

    $('#ciUsername').value = '';
    $('#ciPassword').value = `p${randomAlphaNum(9)}`;
    $('#changeInfoModal').classList.remove('hidden');
  }

  async function submitChangeInfo(e) {
    e.preventDefault();
    const btn = $('#ciSubmitBtn');
    btn.disabled = true;
    btn.textContent = 'Đang cập nhật...';
    try {
      const payload = {
        userProxyIds: modalTargetIds,
        password: $('#ciPassword').value.trim(),
      };
      if (modalTargetIsRotate) {
        payload.rotateInterval = Number($('#ciRotateInterval').value) || 0;
      } else {
        if ($('#ciUsername').value.trim()) payload.username = $('#ciUsername').value.trim();
        payload.protocol = $('#ciProtocol').value;
      }
      const res = await apiFetch('/api/proxies/change-info', { method: 'POST', body: payload });
      showToast(res.message || 'Đã cập nhật thông tin proxy!', 'success');
      $('#changeInfoModal').classList.add('hidden');
      loadProxies(true);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Cập nhật thông tin';
    }
  }

  // Renew Modal
  function openRenewModal(ids) {
    modalTargetIds = ids.map(Number);
    const first = state.proxies.find((p) => Number(p.id) === modalTargetIds[0]);
    const isRot = first ? isProxyRotating(first) : state.proxyTypeFilter === '2';
    $('#rnCount').textContent = String(modalTargetIds.length);
    $('#rnCategoryType').value = isRot ? '2' : '1';
    $('#rnDays').value = '30';
    $('#renewModal').classList.remove('hidden');
  }

  async function submitRenew(e) {
    e.preventDefault();
    const btn = $('#rnSubmitBtn');
    btn.disabled = true;
    btn.textContent = 'Đang gia hạn...';
    try {
      const payload = {
        userProxyIds: modalTargetIds,
        dayOfRenewal: Math.max(1, Number($('#rnDays').value) || 1),
        categoryTypeId: Number($('#rnCategoryType').value) || 1,
      };
      const res = await apiFetch('/api/proxies/renew', { method: 'POST', body: payload });
      showToast(res.message || 'Đã gia hạn proxy thành công!', 'success');
      $('#renewModal').classList.add('hidden');
      loadAccount();
      loadProxies(true);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Xác nhận gia hạn';
    }
  }

  // Key Xoay Tool
  function updateCodeSnippets() {
    const key = ($('#rotateKeyInput').value || '').trim() || '{YOUR_ROTATE_KEY}';
    const rotateUrl = `https://api-proxy.homeproxy.vn/v3/users/rotatev2?token=${key}`;
    const checkUrl = `${rotateUrl}&checkOnly=true`;
    $('#curlRotateCode').textContent = `curl -s "${rotateUrl}"`;
    $('#curlCheckCode').textContent = `curl -s "${checkUrl}"`;
    $('#pyRotateCode').textContent = `import requests\n\nresp = requests.get("${rotateUrl}")\ndata = resp.json()\nprint("Proxy:", data.get("proxy"))`;
  }

  function startCountdown(seconds) {
    if (state.countdownTimer) clearInterval(state.countdownTimer);
    let rem = Math.max(0, Number(seconds) || 0);
    $('#krCountdown').textContent = `${rem}s`;
    if (rem <= 0) return;
    state.countdownTimer = setInterval(() => {
      rem -= 1;
      $('#krCountdown').textContent = rem > 0 ? `${rem}s` : 'Sẵn sàng xoay';
      if (rem <= 0) clearInterval(state.countdownTimer);
    }, 1000);
  }

  async function callKeyRotate(checkOnly) {
    const key = $('#rotateKeyInput').value.trim();
    if (!key) {
      showToast('Vui lòng nhập Key Xoay trước.', 'warn');
      return;
    }
    localStorage.setItem(LS_LAST_KEY, key);
    updateCodeSnippets();

    const btn = checkOnly ? $('#checkKeyBtn') : $('#rotateKeyBtn');
    const orig = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = checkOnly ? 'Đang kiểm tra...' : 'Đang xoay IP...';

    try {
      const qs = new URLSearchParams({ token: key });
      if (checkOnly) qs.set('checkOnly', 'true');
      const res = await apiFetch(`/api/key-rotate?${qs.toString()}`);

      $('#keyRotateResult').classList.remove('hidden');
      const ok = String(res.status || '').toLowerCase() === 'success' || Boolean(res.proxy);
      $('#krStatusBadge').className = `badge ${ok ? 'badge-success' : 'badge-amber'}`;
      $('#krStatusBadge').textContent = (res.status || (ok ? 'SUCCESS' : 'INFO')).toUpperCase();
      $('#krMessage').textContent = res.message || (checkOnly ? 'Đã lấy thông tin proxy' : 'Đã gửi yêu cầu xoay IP');
      $('#krProxyString').textContent = res.proxy || 'Không có dữ liệu proxy';
      $('#krProvider').textContent = res.provider || '—';
      $('#krLocation').textContent = res.location || '—';
      $('#krLastRotate').textContent = res.lastRotate ? new Date(res.lastRotate).toLocaleString('vi-VN') : '—';
      startCountdown(res.timeRemaining || 0);

      showToast(res.message || 'Thành công!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.innerHTML = orig;
    }
  }

  // Deposit Flow
  async function createDeposit() {
    const amount = Number($('#depositAmountInput').value) || 0;
    if (amount < 10000) {
      showToast('Số tiền nạp tối thiểu là 10.000đ.', 'warn');
      return;
    }
    const btn = $('#createDepositBtn');
    btn.disabled = true;
    btn.textContent = 'Đang tạo mã QR...';

    try {
      const res = await apiFetch('/api/deposit', { method: 'POST', body: { amount } });
      $('#depositPlaceholder').classList.add('hidden');
      $('#depositResult').classList.remove('hidden');

      $('#depCode').textContent = res.code || '—';
      $('#depBank').textContent = `${res.bankName || ''} ${res.bankCode ? `(${res.bankCode})` : ''}`.trim() || '—';
      $('#depAccount').textContent = res.accountNumber || '—';
      $('#depAccountName').textContent = res.accountName || '—';
      $('#depAmount').textContent = formatVND(res.amount || amount);
      $('#depDesc').textContent = res.description || res.code || '—';
      $('#depStatus').textContent = res.status || 'PENDING';

      let qrSrc = '';
      if (res.qrCode && (res.qrCode.startsWith('http') || res.qrCode.startsWith('data:image'))) {
        qrSrc = res.qrCode;
      } else if (res.bankCode && res.accountNumber) {
        const desc = encodeURIComponent(res.description || res.code || '');
        const accName = encodeURIComponent(res.accountName || '');
        qrSrc = `https://img.vietqr.io/image/${encodeURIComponent(res.bankCode)}-${encodeURIComponent(res.accountNumber)}-compact2.png?amount=${Math.round(res.amount || amount)}&addInfo=${desc}&accountName=${accName}`;
      }
      $('#depositQrImg').src = qrSrc;
      $('#depositQrImg').parentElement.classList.toggle('hidden', !qrSrc);

      showToast('Đã tạo giao dịch nạp tiền thành công!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Tạo mã QR chuyển khoản';
    }
  }

  // Init & Event Bindings
  async function refreshAll() {
    const connected = await loadHealth();
    if (connected) {
      await Promise.all([loadAccount(), loadProducts(), loadProxies(true)]);
    } else {
      renderProducts();
    }
  }

  function bindEvents() {
    // Navigation
    $$('[data-nav]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        switchView(el.dataset.nav);
      });
    });

    $('#openSidebarBtn').addEventListener('click', openSidebar);
    $('#closeSidebarBtn').addEventListener('click', closeSidebar);
    $('#sidebarBackdrop').addEventListener('click', closeSidebar);

    $('#themeToggleBtn').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      showToast(next === 'dark' ? 'Đã bật Obsidian Aurora Glass (Tối)' : 'Đã bật Ocean Liquid Glass (Sáng)', 'success');
    });

    $('#refreshAllBtn').addEventListener('click', async () => {
      showToast('Đang đồng bộ dữ liệu mới nhất...', 'success');
      await refreshAll();
    });

    // Storefront filters
    $('#categoryTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.pill-tab');
      if (!btn) return;
      state.activeCategory = btn.dataset.cat;
      $$('#categoryTabs .pill-tab').forEach((b) => b.classList.toggle('active', b === btn));
      renderProducts();
    });

    $('#productSearch').addEventListener('input', (e) => {
      state.productSearch = e.target.value;
      renderProducts();
    });

    $('#productSort').addEventListener('change', (e) => {
      state.productSort = e.target.value;
      renderProducts();
    });

    $('#productGrid').addEventListener('click', (e) => {
      const btn = e.target.closest('.buy-product-btn');
      if (!btn) return;
      openOrderModal(btn.dataset.productId);
    });

    // Order Modal
    $('#qtyMinus').addEventListener('click', () => {
      $('#ordQty').value = String(Math.max(1, (Number($('#ordQty').value) || 1) - 1));
      updateOrderSummary();
    });
    $('#qtyPlus').addEventListener('click', () => {
      $('#ordQty').value = String(Math.min(200, (Number($('#ordQty').value) || 1) + 1));
      updateOrderSummary();
    });
    $('#ordQty').addEventListener('input', updateOrderSummary);
    $('#ordDays').addEventListener('input', () => {
      $$('#dayPresets .mini-chip').forEach((c) => c.classList.toggle('active', c.dataset.days === $('#ordDays').value));
      updateOrderSummary();
    });
    $('#dayPresets').addEventListener('click', (e) => {
      const chip = e.target.closest('.mini-chip');
      if (!chip) return;
      $('#ordDays').value = chip.dataset.days;
      $$('#dayPresets .mini-chip').forEach((c) => c.classList.toggle('active', c === chip));
      updateOrderSummary();
    });
    $('#genCredsBtn').addEventListener('click', generateCredentials);
    $('#orderForm').addEventListener('submit', submitOrder);

    $('#goDepositFromModal').addEventListener('click', () => {
      $('#orderModal').classList.add('hidden');
      switchView('deposit');
    });

    $('#viewOrderedProxiesBtn').addEventListener('click', () => {
      $('#orderModal').classList.add('hidden');
      if (state.lastOrderId) {
        $('#proxyOrderFilter').value = state.lastOrderId;
        state.proxyOrderFilter = state.lastOrderId;
      }
      switchView('proxies');
    });

    // Close modals
    $$('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => $(`#${btn.dataset.close}`).classList.add('hidden'));
    });
    $$('.modal-overlay').forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.classList.add('hidden');
      });
    });

    // Proxies view
    $('#proxyTypeTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.pill-tab');
      if (!btn) return;
      state.proxyTypeFilter = btn.dataset.proxyType;
      $$('#proxyTypeTabs .pill-tab').forEach((b) => b.classList.toggle('active', b === btn));
      loadProxies();
    });

    $('#proxySearchInput').addEventListener('input', (e) => {
      state.proxySearch = e.target.value;
      renderProxies();
    });

    $('#applyProxyFilterBtn').addEventListener('click', () => {
      state.proxyOrderFilter = $('#proxyOrderFilter').value;
      loadProxies();
    });

    $('#selectAllProxies').addEventListener('change', (e) => {
      const checked = e.target.checked;
      $$('.proxy-check').forEach((cb) => {
        cb.checked = checked;
        const id = Number(cb.dataset.id);
        if (checked) state.selectedProxyIds.add(id);
        else state.selectedProxyIds.delete(id);
      });
      updateBulkBar();
    });

    $('#proxyTableBody').addEventListener('change', (e) => {
      const cb = e.target.closest('.proxy-check');
      if (!cb) return;
      const id = Number(cb.dataset.id);
      if (cb.checked) state.selectedProxyIds.add(id);
      else state.selectedProxyIds.delete(id);
      updateBulkBar();
    });

    $('#proxyTableBody').addEventListener('click', (e) => {
      const copyBtn = e.target.closest('.row-copy-btn');
      if (copyBtn) {
        const item = state.proxies.find((p) => String(p.id) === copyBtn.dataset.id);
        if (item) copyText(formatProxyLine(item, $('#copyFormatSelect').value), 'Đã sao chép Proxy!');
        return;
      }
      const rotBtn = e.target.closest('.row-rotate-btn');
      if (rotBtn) {
        rotateSingleProxy(rotBtn.dataset.id, rotBtn);
        return;
      }
      const editBtn = e.target.closest('.row-edit-btn');
      if (editBtn) {
        openChangeInfoModal([editBtn.dataset.id]);
        return;
      }
      const renewBtn = e.target.closest('.row-renew-btn');
      if (renewBtn) {
        openRenewModal([renewBtn.dataset.id]);
      }
    });

    $('#bulkCopyBtn').addEventListener('click', () => {
      const fmt = $('#copyFormatSelect').value;
      const lines = state.proxies
        .filter((p) => state.selectedProxyIds.has(Number(p.id)))
        .map((p) => formatProxyLine(p, fmt));
      if (lines.length) copyText(lines.join('\n'), `Đã sao chép ${lines.length} proxy!`);
    });

    $('#bulkExportBtn').addEventListener('click', () => {
      const fmt = $('#copyFormatSelect').value;
      const lines = state.proxies
        .filter((p) => state.selectedProxyIds.has(Number(p.id)))
        .map((p) => formatProxyLine(p, fmt));
      if (!lines.length) return;
      const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `na-proxy-${Date.now()}.txt`;
      a.click();
      URL.revokeObjectURL(a.href);
      showToast(`Đã xuất ${lines.length} proxy ra file .txt`, 'success');
    });

    $('#bulkChangeInfoBtn').addEventListener('click', () => {
      if (state.selectedProxyIds.size) openChangeInfoModal(Array.from(state.selectedProxyIds));
    });

    $('#bulkRenewBtn').addEventListener('click', () => {
      if (state.selectedProxyIds.size) openRenewModal(Array.from(state.selectedProxyIds));
    });

    $('#changeInfoForm').addEventListener('submit', submitChangeInfo);
    $('#renewForm').addEventListener('submit', submitRenew);
    $$('.rn-preset').forEach((chip) => {
      chip.addEventListener('click', () => {
        $('#rnDays').value = chip.dataset.days;
        $$('.rn-preset').forEach((c) => c.classList.toggle('active', c === chip));
      });
    });

    // Key Xoay
    $('#rotateKeyInput').addEventListener('input', updateCodeSnippets);
    $('#checkKeyBtn').addEventListener('click', () => callKeyRotate(true));
    $('#rotateKeyBtn').addEventListener('click', () => callKeyRotate(false));
    $('#krCopyBtn').addEventListener('click', () => copyText($('#krProxyString').textContent, 'Đã sao chép Proxy!'));
    $$('.copy-code-btn').forEach((btn) => {
      btn.addEventListener('click', () => copyText($(`#${btn.dataset.target}`).textContent, 'Đã sao chép đoạn mã!'));
    });

    // Deposit
    $$('.amount-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        $('#depositAmountInput').value = chip.dataset.amount;
        $$('.amount-chip').forEach((c) => c.classList.toggle('active', c === chip));
      });
    });
    $('#createDepositBtn').addEventListener('click', createDeposit);
    $('#checkBalanceBtn').addEventListener('click', async () => {
      await loadAccount();
      showToast('Đã cập nhật số dư ví mới nhất!', 'success');
    });
    $$('.copy-mini').forEach((btn) => {
      btn.addEventListener('click', () => copyText($(`#${btn.dataset.copyEl}`).textContent, 'Đã sao chép!'));
    });

    // Settings
    $('#settingsForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const token = $('#inputApiToken').value.trim();
      const merchant = $('#inputMerchantId').value.trim();
      if (token) localStorage.setItem(LS_TOKEN, token);
      else localStorage.removeItem(LS_TOKEN);
      if (merchant) localStorage.setItem(LS_MERCHANT, merchant);
      else localStorage.removeItem(LS_MERCHANT);

      await refreshAll();
      showToast('Đã lưu cấu hình & kiểm tra kết nối API!', 'success');
    });

    $('#clearLocalCredsBtn').addEventListener('click', async () => {
      localStorage.removeItem(LS_TOKEN);
      localStorage.removeItem(LS_MERCHANT);
      $('#inputApiToken').value = '';
      $('#inputMerchantId').value = '';
      await refreshAll();
      showToast('Đã chuyển về cấu hình .env của server.', 'success');
    });
  }

  // Boot
  document.addEventListener('DOMContentLoaded', () => {
    const savedTheme = localStorage.getItem(LS_THEME) || 'light';
    applyTheme(savedTheme);

    const savedKey = localStorage.getItem(LS_LAST_KEY);
    if (savedKey) $('#rotateKeyInput').value = savedKey;
    const savedMerchant = localStorage.getItem(LS_MERCHANT);
    if (savedMerchant) $('#inputMerchantId').value = savedMerchant;

    updateCodeSnippets();
    bindGlassGlare();
    bindEvents();
    refreshAll();
  });
})();
