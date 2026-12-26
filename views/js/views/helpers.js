export const $ = (sel) => document.querySelector(sel);
export const $$ = (sel) => Array.from(document.querySelectorAll(sel));

export function formatVND(value) {
  const num = Number(value) || 0;
  return `${num.toLocaleString('vi-VN')}đ`;
}

export function formatDateTime(isoOrTs) {
  if (!isoOrTs) return '—';
  const raw = typeof isoOrTs === 'number' && isoOrTs < 1e12 ? isoOrTs * 1000 : isoOrTs;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(isoOrTs);
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function showToast(msg, type = 'success') {
  const container = $('#toastContainer');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 220);
  }, 3200);
}

export async function copyText(text, label = 'Đã sao chép vào clipboard!') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label, 'success');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast(label, 'success');
  }
}

export function bindGlassGlare() {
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

export function randomAlphaNum(len) {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function classifyProduct(p) {
  const cat = p.category || {};
  const ctId = cat.categorytype?.id;
  const slug = (cat.slug || '').toLowerCase();
  const provider = (p.provider || '').toUpperCase();
  if (ctId === 4 || slug.includes('combo')) return 'combo';
  if (ctId === 2 || slug.includes('xoay')) return 'rotate';
  if (slug.includes('datacenter') || provider === 'US' || provider === 'CMC') return 'datacenter';
  return 'static-vn';
}

export function getProductBilling(p) {
  const unitRaw = ((p.category && p.category.unit) || 'ngày').toLowerCase();
  if (unitRaw.includes('thang') || unitRaw.includes('tháng')) return { mode: 'month', label: 'tháng', fixedDays: 30 };
  if (unitRaw.includes('tuan') || unitRaw.includes('tuần')) return { mode: 'week', label: 'tuần', fixedDays: 7 };
  return { mode: 'day', label: 'ngày', fixedDays: null };
}

export function getCleanDescription(p) {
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

export function getProviderBadgeClass(p) {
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

export function getDisplayTitle(p) {
  const prov = (p.provider || '').toUpperCase();
  const name = (p.name || '').trim();
  if (['VIETTEL', 'FPT', 'VNPT', 'MOBIFONE'].includes(name.toUpperCase())) {
    const billing = getProductBilling(p);
    return `Proxy Tĩnh ${name.toUpperCase()} (${billing.mode === 'month' ? 'Tháng' : 'Ngày'})`;
  }
  if (name.toUpperCase() === 'US') return 'Proxy Datacenter US (Tháng)';
  return name || `Gói Proxy ${prov}`;
}
