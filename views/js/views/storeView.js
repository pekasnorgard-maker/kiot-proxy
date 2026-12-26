import {
  $,
  $$,
  bindGlassGlare,
  classifyProduct,
  escapeHtml,
  formatVND,
  getCleanDescription,
  getDisplayTitle,
  getProductBilling,
  getProviderBadgeClass,
  randomAlphaNum,
} from './helpers.js';

// Temporarily show only Rotating Proxies (set to false to re-enable all categories)
export const ROTATE_ONLY_MODE = true;

export const StoreView = {
  renderBanner(bannerUrl = '', bannerLink = '') {
    const url = String(bannerUrl || '').trim();
    const link = String(bannerLink || '').trim();
    const mediaEl = $('#storeBannerLink');
    const imgEl = $('#storeBannerImg');
    const phEl = $('#storeBannerPlaceholder');
    if (!mediaEl || !imgEl || !phEl) return;

    if (url) {
      imgEl.src = url;
      if (link) {
        mediaEl.href = link;
        mediaEl.style.pointerEvents = 'auto';
      } else {
        mediaEl.removeAttribute('href');
        mediaEl.style.pointerEvents = 'none';
      }
      mediaEl.classList.remove('hidden');
      phEl.classList.add('hidden');
    } else {
      imgEl.removeAttribute('src');
      mediaEl.classList.add('hidden');
      phEl.classList.remove('hidden');
    }
  },

  renderSkeletons() {
    $('#productGrid').innerHTML = Array.from({ length: 6 }, () => '<div class="skeleton-card"></div>').join('');
  },

  renderError(msg) {
    $('#productGrid').innerHTML = `
      <div class="empty-state glass-surface" style="grid-column: 1 / -1; border-radius: 24px">
        <h3>Không thể tải danh sách gói Proxy</h3>
        <p>${escapeHtml(msg)}</p>
        <button class="btn btn-primary" onclick="location.reload()">Thử lại</button>
      </div>`;
  },

  updateCategoryCounts(products) {
    const visible = ROTATE_ONLY_MODE ? products.filter((p) => classifyProduct(p) === 'rotate') : products;
    const counts = { all: visible.length, rotate: 0, 'static-vn': 0, datacenter: 0, combo: 0 };
    for (const p of visible) {
      const c = classifyProduct(p);
      if (counts[c] !== undefined) counts[c]++;
    }
    Object.entries(counts).forEach(([k, v]) => {
      const el = $(`[data-count="${k}"]`);
      if (el) el.textContent = String(v);
    });
    $('#navProductCount').textContent = String(visible.length);
    $('#statProducts').textContent = String(visible.length);
  },

  renderProducts(state) {
    let list = ROTATE_ONLY_MODE
      ? state.products.filter((p) => classifyProduct(p) === 'rotate')
      : [...state.products];

    if (!ROTATE_ONLY_MODE && state.activeCategory !== 'all') {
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
      // Pin Proxy Xoay prominently at top
      const order = { rotate: 1, 'static-vn': 2, datacenter: 3, combo: 4 };
      list.sort((a, b) => (order[classifyProduct(a)] || 9) - (order[classifyProduct(b)] || 9) || a.price - b.price);
    }

    if (!list.length) {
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
        const badgeText = cls === 'combo' ? 'COMBO' : cls === 'rotate' ? 'XOAY IP' : p.provider || 'N/A PROXY';
        const price = Number(p.price) || 0;
        const orig = Number(p.originPrice) || 0;
        const discountPct = orig > price ? Math.round(((orig - price) / orig) * 100) : 0;
        const isRotate = cls === 'rotate';

        const tags =
          cls === 'rotate'
            ? ['HTTP / SOCKS5', 'Auto Rotate', 'API v3']
            : cls === 'combo'
              ? ['Giá sỉ', 'HTTP / SOCKS5', 'Kích hoạt ngay']
              : cls === 'datacenter'
                ? ['Băng thông KGH', '99.9% Uptime', 'HTTP / SOCKS5']
                : ['IP sạch VN', 'HTTP / SOCKS5', 'Gia hạn dễ'];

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
  },

  openOrderModal(product, user) {
    const cls = classifyProduct(product);
    const billing = getProductBilling(product);
    const isRotate = cls === 'rotate';
    const isUS = (product.provider || '').toUpperCase() === 'US';

    $('#orderFormFields').classList.remove('hidden');
    $('#orderSuccessView').classList.add('hidden');

    $('#orderModalBadge').textContent = cls === 'combo' ? 'COMBO' : cls === 'rotate' ? 'XOAY IP' : product.provider || 'N/A PROXY';
    $('#orderModalTitle').textContent = getDisplayTitle(product);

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

    this.generateCredentials(isRotate);
    this.updateOrderSummary(product, user);
    $('#orderModal').classList.remove('hidden');
  },

  generateCredentials(isRotate) {
    $('#ordUser').value = isRotate ? '' : `na${randomAlphaNum(6)}`;
    $('#ordPass').value = `p${randomAlphaNum(9)}`;
  },

  updateOrderSummary(product, user) {
    if (!product) return;
    const billing = getProductBilling(product);
    const qty = Math.max(1, Number($('#ordQty').value) || 1);
    const days = billing.fixedDays || Math.max(1, Number($('#ordDays').value) || 1);
    const unitPrice = Number(product.price) || 0;
    const total = billing.fixedDays ? unitPrice * qty : unitPrice * qty * days;
    const balance = Number(user?.balance) || 0;

    $('#sumUnitPrice').textContent = `${formatVND(unitPrice)} / ${billing.label}`;
    $('#sumDetail').textContent = billing.fixedDays ? `${qty} gói × ${billing.fixedDays} ngày` : `${qty} proxy × ${days} ngày`;
    $('#sumTotalPrice').textContent = formatVND(total);
    $('#sumWalletBalance').textContent = formatVND(balance);

    const low = balance < total;
    $('#insufficientAlert').classList.toggle('hidden', !low);
  },

  showOrderSuccess(res) {
    $('#resOrderId').textContent = res.orderId || 'Đã tạo';
    $('#resOrderStatus').textContent = res.status || 'SUCCESS';
    $('#resOrderAmount').textContent = formatVND(res.amount || 0);
    $('#orderFormFields').classList.add('hidden');
    $('#orderSuccessView').classList.remove('hidden');
  },
};
