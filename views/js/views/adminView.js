import { $, classifyProduct, escapeHtml, formatVND, getDisplayTitle } from './helpers.js';

export const AdminView = {
  renderOverview(data, products = []) {
    if (!data) return;
    const stats = data.stats || {};
    $('#admRevenue').textContent = formatVND(stats.totalRevenue || 0);
    $('#admUsersCount').textContent = String(stats.totalUsers || 0);
    $('#admOrdersPending').textContent = `${stats.totalOrders || 0} / ${stats.pendingDeposits || 0}`;
    $('#navPendingDepCount').textContent = String(stats.pendingDeposits || 0);

    $('#admSupplierBalance').textContent =
      data.supplierBalance !== null && data.supplierBalance !== undefined
        ? formatVND(data.supplierBalance)
        : data.supplierStatus || 'Chưa kết nối';
    $('#markupPercentInput').value = String(data.markupPercent ?? 0);
    if ($('#bannerUrlInput')) $('#bannerUrlInput').value = data.bannerUrl || '';
    if ($('#bannerLinkInput')) $('#bannerLinkInput').value = data.bannerLink || '';

    // Render per-package price editor (Rotating Proxies)
    const priceBody = $('#adminPricesBody');
    if (priceBody) {
      const rotateProds = products
        .filter((p) => classifyProduct(p) === 'rotate')
        .sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
      priceBody.innerHTML = rotateProds
        .map((p) => `
          <tr>
            <td>
              <div style="font-weight:700">${escapeHtml(getDisplayTitle(p))}</div>
              <div class="tbl-sub mono">${escapeHtml(p.id)}</div>
            </td>
            <td><input type="number" class="input mono adm-price-input" data-pid="${escapeHtml(p.id)}" value="${Number(p.price) || 0}" step="1000" min="1000" style="width:130px;height:34px" /></td>
            <td><input type="number" class="input mono adm-orig-input" data-pid="${escapeHtml(p.id)}" value="${Number(p.originPrice) || Number(p.price) || 0}" step="1000" min="1000" style="width:130px;height:34px" /></td>
            <td class="text-right"><button class="btn btn-primary btn-xs adm-price-btn" data-pid="${escapeHtml(p.id)}">Lưu giá</button></td>
          </tr>`)
        .join('') || `<tr><td colspan="4" class="text-center muted" style="padding:18px">Đang tải danh sách gói...</td></tr>`;
    }

    // Render deposits table
    const depBody = $('#adminDepositsBody');
    const deposits = data.deposits || [];
    if (!deposits.length) {
      depBody.innerHTML = `<tr><td colspan="6" class="text-center muted" style="padding:24px">Chưa có lệnh nạp tiền nào.</td></tr>`;
    } else {
      depBody.innerHTML = deposits
        .map((d) => {
          const badge =
            d.status === 'APPROVED'
              ? '<span class="badge badge-success">ĐÃ DUYỆT</span>'
              : d.status === 'REJECTED'
                ? '<span class="badge badge-danger">TỪ CHỐI</span>'
                : '<span class="badge badge-amber">CHỜ DUYỆT</span>';

          const actions =
            d.status === 'PENDING'
              ? `
                <button class="btn btn-primary btn-xs adm-dep-btn" data-id="${d.id}" data-action="APPROVE">Duyệt &amp; Cộng</button>
                <button class="btn btn-danger btn-xs adm-dep-btn" data-id="${d.id}" data-action="REJECT">Từ chối</button>`
              : `<span class="muted">Đã xử lý</span>`;

          return `
            <tr>
              <td class="mono" style="font-weight:700">${escapeHtml(d.code)}</td>
              <td>
                <div style="font-weight:700">${escapeHtml(d.username || `#${d.userId}`)}</div>
                <div class="tbl-sub">${escapeHtml(d.email || '')}</div>
              </td>
              <td class="text-emerald" style="font-weight:800">${formatVND(d.amount)}</td>
              <td><code class="mono">${escapeHtml(d.description)}</code></td>
              <td>${badge}</td>
              <td class="text-right"><div class="row-actions">${actions}</div></td>
            </tr>`;
        })
        .join('');
    }

    // Render users table
    const userBody = $('#adminUsersBody');
    const users = data.users || [];
    userBody.innerHTML = users
      .map((u) => `
        <tr>
          <td>
            <div style="font-weight:700">${escapeHtml(u.fullName || u.username)}</div>
            <div class="tbl-sub mono">@${escapeHtml(u.username)}</div>
          </td>
          <td>
            <div>${escapeHtml(u.email)}</div>
            <div class="tbl-sub">${escapeHtml(u.phone || '—')}</div>
          </td>
          <td><span class="badge ${u.role === 'admin' ? 'badge-violet' : 'badge-sky'}">${escapeHtml(u.role.toUpperCase())}</span></td>
          <td class="text-emerald" style="font-weight:800">${formatVND(u.balance)}</td>
          <td class="text-right">
            <div class="inline-adjust">
              <input type="number" class="input mono adm-bal-input" data-user-id="${u.id}" placeholder="+100000" step="10000" />
              <button class="btn btn-secondary btn-xs adm-bal-btn" data-user-id="${u.id}">Cập nhật</button>
            </div>
          </td>
        </tr>`)
      .join('');
  },
};
