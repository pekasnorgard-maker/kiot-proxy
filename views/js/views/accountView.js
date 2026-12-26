import { $, escapeHtml, formatDateTime, formatVND } from './helpers.js';

export const AccountView = {
  renderAuthShell(user) {
    const isAuth = Boolean(user);
    const isAdmin = user?.role === 'admin';

    $('#sidebarGuestPod').classList.toggle('hidden', isAuth);
    $('#sidebarAuthPod').classList.toggle('hidden', !isAuth);
    $('#sidebarLogoutBtn').classList.toggle('hidden', !isAuth);
    $('#topbarAuthBtn').classList.toggle('hidden', isAuth);
    $('#topbarWalletChip').classList.toggle('hidden', !isAuth);
    $('#adminNavSection').classList.toggle('hidden', !isAdmin);

    const balanceTxt = isAuth ? formatVND(user.balance) : '0đ';
    $('#sidebarBalance').textContent = balanceTxt;
    $('#topbarBalance').textContent = balanceTxt;
    $('#statBalance').textContent = balanceTxt;
    $('#depositBalance').textContent = balanceTxt;
    $('#depositTotal').textContent = isAuth ? formatVND(user.totalDeposit) : '0đ';

    if (isAuth) {
      $('#sidebarUser').textContent = `${user.fullName || user.username} (@${user.username})`;
      $('#sidebarRoleBadge').textContent = isAdmin ? 'ADMIN' : 'MEMBER';
      $('#sidebarRoleBadge').className = `badge ${isAdmin ? 'badge-violet' : 'badge-success'}`;

      $('#profUsername').textContent = user.username;
      $('#profEmail').textContent = user.email;
      $('#profRole').textContent = isAdmin ? 'QUẢN TRỊ VIÊN' : 'THÀNH VIÊN';
      $('#profRole').className = `badge ${isAdmin ? 'badge-violet' : 'badge-sky'}`;
      $('#profBalance').textContent = balanceTxt;
      $('#profFullNameInput').value = user.fullName || '';
      $('#profPhoneInput').value = user.phone || '';
    } else {
      $('#navProxyCount').textContent = '0';
      $('#statOwned').textContent = '0';
    }
  },

  renderDepositResult(dep) {
    $('#depositPlaceholder').classList.add('hidden');
    $('#depositResult').classList.remove('hidden');

    $('#depCode').textContent = dep.code || '—';
    $('#depBank').textContent = `${dep.bankName || ''} ${dep.bankCode ? `(${dep.bankCode})` : ''}`.trim() || '—';
    $('#depAccount').textContent = dep.accountNumber || '—';
    $('#depAccountName').textContent = dep.accountName || '—';
    $('#depAmount').textContent = formatVND(dep.amount || 0);
    $('#depDesc').textContent = dep.description || dep.code || '—';
    $('#depStatus').textContent = dep.status || 'PENDING';
    $('#depStatus').className = `badge ${dep.status === 'APPROVED' ? 'badge-success' : dep.status === 'REJECTED' ? 'badge-danger' : 'badge-amber'}`;

    const qrSrc = dep.qrCode || '';
    $('#depositQrImg').src = qrSrc;
    $('#depositQrImg').parentElement.classList.toggle('hidden', !qrSrc);
  },

  renderDepositHistory(deposits) {
    const body = $('#depositHistoryBody');
    if (!deposits.length) {
      body.innerHTML = `<tr><td colspan="6" class="text-center muted" style="padding:24px">Chưa có giao dịch nạp tiền nào.</td></tr>`;
      return;
    }
    body.innerHTML = deposits
      .map((d) => {
        const badge =
          d.status === 'APPROVED'
            ? '<span class="badge badge-success">ĐÃ CỘNG TIỀN</span>'
            : d.status === 'REJECTED'
              ? '<span class="badge badge-danger">TỪ CHỐI</span>'
              : '<span class="badge badge-amber">CHỜ DUYỆT</span>';
        return `
          <tr>
            <td class="mono" style="font-weight:700">${escapeHtml(d.code)}</td>
            <td class="text-emerald" style="font-weight:800">${formatVND(d.amount)}</td>
            <td>${escapeHtml(d.bankName || d.bankCode || '—')}</td>
            <td><code class="mono">${escapeHtml(d.description)}</code></td>
            <td>${badge}</td>
            <td class="text-right muted">${escapeHtml(formatDateTime(d.createdAt))}</td>
          </tr>`;
      })
      .join('');
  },

  renderOrderHistory(orders) {
    const body = $('#orderHistoryBody');
    if (!orders.length) {
      body.innerHTML = `<tr><td colspan="6" class="text-center muted" style="padding:24px">Bạn chưa có đơn hàng mua proxy nào.</td></tr>`;
      return;
    }
    body.innerHTML = orders
      .map((o) => `
        <tr>
          <td class="mono" style="font-weight:700">${escapeHtml(o.code)}</td>
          <td>
            <div style="font-weight:700">${escapeHtml(o.productName)}</div>
            <div class="tbl-sub">${escapeHtml(o.provider || 'N/A proxy')}</div>
          </td>
          <td>${o.quantity} proxy × ${o.days} ngày</td>
          <td class="text-emerald" style="font-weight:800">${formatVND(o.totalPrice)}</td>
          <td><span class="badge badge-success">${escapeHtml(o.status)}</span></td>
          <td class="text-right muted">${escapeHtml(formatDateTime(o.createdAt))}</td>
        </tr>`)
      .join('');
  },
};
