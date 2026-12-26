import { $, escapeHtml, formatDateTime, randomAlphaNum } from './helpers.js';

export function isProxyRotating(item, proxyTypeFilter = 'all') {
  const ct = item.proxy?.ipaddress?.categorytype;
  if (ct?.id === 2) return true;
  if (typeof item.proxy?.rotateInterval === 'number') return true;
  return proxyTypeFilter === '2';
}

export function formatProxyLine(item, fmt = 'colon') {
  const px = item.proxy || {};
  const ip = px.ipaddress?.ip || px.ipaddress?.domain || '0.0.0.0';
  const port = px.port || '';
  const user = px.username || '';
  const pass = px.password || '';
  if (fmt === 'http') return `http://${user}:${pass}@${ip}:${port}`;
  if (fmt === 'socks5') return `socks5://${user}:${pass}@${ip}:${port}`;
  return `${ip}:${port}:${user}:${pass}`;
}

export const ProxyView = {
  renderLoading() {
    $('#proxyTableBody').innerHTML = `<tr><td colspan="7" class="text-center muted" style="padding:28px">Đang tải danh sách proxy...</td></tr>`;
    $('#proxyEmptyState').classList.add('hidden');
  },

  renderError(msg) {
    $('#proxyTableBody').innerHTML = `<tr><td colspan="7" class="text-center muted" style="padding:24px">${escapeHtml(msg)}</td></tr>`;
  },

  updateBulkBar(selectedSize) {
    $('#selectedCount').textContent = String(selectedSize);
    $('#bulkBar').classList.toggle('hidden', selectedSize === 0);
  },

  renderProxies(state) {
    const q = state.proxySearch.trim().toLowerCase();
    const filtered = q
      ? state.proxies.filter((item) => {
          const hay = `${item.code || ''} ${item.proxy?.ipaddress?.ip || ''} ${item.proxy?.ipaddress?.domain || ''} ${item.proxy?.username || ''} ${item.proxy?.ipaddress?.provider || ''}`.toLowerCase();
          return hay.includes(q);
        })
      : state.proxies;

    this.updateBulkBar(state.selectedProxyIds.size);

    if (!filtered.length) {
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
        const rotating = isProxyRotating(item, state.proxyTypeFilter);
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
            <td><code class="mono">${escapeHtml(userPass)}</code></td>
            <td>
              <div style="font-weight:700">${escapeHtml(addr.provider || '—')}</div>
              <div class="tbl-sub">${escapeHtml(addr.location || 'VN')}</div>
            </td>
            <td>
              <span class="badge ${badgeCls}">${escapeHtml(statusName)}</span>
              <div class="tbl-sub">HSD: ${escapeHtml(formatDateTime(item.expiredAt))}</div>
            </td>
            <td>
              <div class="row-actions">
                <button class="btn btn-secondary btn-sm row-copy-btn" data-id="${escapeHtml(item.id)}">Copy</button>
                ${rotating ? `<button class="btn btn-primary btn-sm row-rotate-btn" data-id="${escapeHtml(item.id)}">Xoay IP</button>` : ''}
                <button class="btn btn-ghost btn-sm row-edit-btn" data-id="${escapeHtml(item.id)}">Sửa</button>
                <button class="btn btn-ghost btn-sm row-renew-btn" data-id="${escapeHtml(item.id)}">Gia hạn</button>
              </div>
            </td>
          </tr>`;
      })
      .join('');
  },

  openChangeInfoModal(ids, isRotate) {
    $('#ciCount').textContent = String(ids.length);
    $('#ciUserGroup').classList.toggle('hidden', isRotate);
    $('#ciProtocolGroup').classList.toggle('hidden', isRotate);
    $('#ciRotateGroup').classList.toggle('hidden', !isRotate);
    $('#ciUsername').value = '';
    $('#ciPassword').value = `p${randomAlphaNum(9)}`;
    $('#changeInfoModal').classList.remove('hidden');
  },

  openRenewModal(ids, isRotate) {
    $('#rnCount').textContent = String(ids.length);
    $('#rnCategoryType').value = isRotate ? '2' : '1';
    $('#rnDays').value = '30';
    $('#renewModal').classList.remove('hidden');
  },

  updateCodeSnippets(keyRaw) {
    const key = (keyRaw || '').trim() || '{YOUR_ROTATE_KEY}';
    const rotateUrl = `https://api-proxy.homeproxy.vn/v3/users/rotatev2?token=${key}`;
    const checkUrl = `${rotateUrl}&checkOnly=true`;
    $('#curlRotateCode').textContent = `curl -s "${rotateUrl}"`;
    $('#curlCheckCode').textContent = `curl -s "${checkUrl}"`;
    $('#pyRotateCode').textContent = `import requests\n\nresp = requests.get("${rotateUrl}")\ndata = resp.json()\nprint("Proxy:", data.get("proxy"))`;
  },

  renderKeyRotateResult(res, checkOnly) {
    $('#keyRotateResult').classList.remove('hidden');
    const ok = String(res.status || '').toLowerCase() === 'success' || Boolean(res.proxy);
    $('#krStatusBadge').className = `badge ${ok ? 'badge-success' : 'badge-amber'}`;
    $('#krStatusBadge').textContent = (res.status || (ok ? 'SUCCESS' : 'INFO')).toUpperCase();
    $('#krMessage').textContent = res.message || (checkOnly ? 'Đã lấy thông tin proxy' : 'Đã gửi yêu cầu xoay IP');
    $('#krProxyString').textContent = res.proxy || 'Không có dữ liệu proxy';
    $('#krProvider').textContent = res.provider || '—';
    $('#krLocation').textContent = res.location || '—';
    $('#krLastRotate').textContent = res.lastRotate ? formatDateTime(res.lastRotate) : '—';
  },
};
