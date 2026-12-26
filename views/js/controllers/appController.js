import { StoreModel } from '../models/storeModel.js';
import { $, $$, bindGlassGlare, classifyProduct, copyText, showToast } from '../views/helpers.js';
import { StoreView } from '../views/storeView.js';
import { ProxyView, formatProxyLine, isProxyRotating } from '../views/proxyView.js';
import { AccountView } from '../views/accountView.js';
import { AdminView } from '../views/adminView.js';

const LS_THEME = 'naproxy_theme';
const LS_LAST_KEY = 'naproxy_last_rotate_key';

const PAGE_META = {
  store: ['Mua Proxy', 'Proxy Xoay IP Dân Cư Việt Nam kích hoạt tức thì 24/7'],
  proxies: ['Proxy đã mua', 'Quản lý danh sách proxy, xoay IP, đổi tài khoản và gia hạn tự động'],
  'key-rotate': ['Công cụ Key Xoay', 'Kiểm tra trạng thái & xoay IP trực tiếp qua Key Xoay'],
  deposit: ['Nạp tiền QR', 'Tạo lệnh chuyển khoản ngân hàng kèm mã QR cộng số dư ví'],
  account: ['Tài khoản của tôi', 'Thông tin cá nhân, bảo mật mật khẩu và lịch sử đơn hàng'],
  admin: ['Bảng điều khiển Admin', 'Quản lý doanh thu, duyệt nạp tiền, khách hàng và biên lợi nhuận'],
};

const PROTECTED_VIEWS = new Set(['proxies', 'deposit', 'account', 'admin']);

const AppController = {
  modalTargetIds: [],
  modalTargetIsRotate: false,

  async init() {
    this.applyTheme(localStorage.getItem(LS_THEME) || 'light');
    const savedKey = localStorage.getItem(LS_LAST_KEY);
    if (savedKey) $('#rotateKeyInput').value = savedKey;
    ProxyView.updateCodeSnippets($('#rotateKeyInput').value);

    bindGlassGlare();
    this.bindEvents();
    await this.refreshAll();
  },

  applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(LS_THEME, theme);
    $('#themeIconSun').classList.toggle('hidden', theme === 'dark');
    $('#themeIconMoon').classList.toggle('hidden', theme !== 'dark');
  },

  openAuthModal(mode = 'login') {
    this.switchAuthTab(mode);
    $('#authModal').classList.remove('hidden');
  },

  switchAuthTab(mode) {
    const isReg = mode === 'register';
    $('#authModalTitle').textContent = isReg ? 'Đăng ký tài khoản mới' : 'Đăng nhập tài khoản';
    $('#loginForm').classList.toggle('hidden', isReg);
    $('#registerForm').classList.toggle('hidden', !isReg);
    $$('#authModeTabs .pill-tab').forEach((t) => t.classList.toggle('active', t.dataset.authMode === mode));
  },

  switchView(viewName) {
    if (!PAGE_META[viewName]) viewName = 'store';
    const { state } = StoreModel;

    if (PROTECTED_VIEWS.has(viewName) && !state.user) {
      state.pendingNavAfterLogin = viewName;
      showToast('Vui lòng đăng nhập để sử dụng mục này.', 'warn');
      this.openAuthModal('login');
      return;
    }
    if (viewName === 'admin' && state.user?.role !== 'admin') {
      showToast('Chỉ quản trị viên mới có quyền truy cập mục này.', 'error');
      return;
    }

    state.view = viewName;
    $$('.view').forEach((el) => el.classList.toggle('active', el.id === `view-${viewName}`));
    $$('.nav-item').forEach((el) => el.classList.toggle('active', el.dataset.nav === viewName));
    $('#pageTitle').textContent = PAGE_META[viewName][0];
    $('#pageSubtitle').textContent = PAGE_META[viewName][1];
    this.closeSidebar();

    if (viewName === 'proxies') this.loadProxies();
    if (viewName === 'deposit') this.loadDeposits();
    if (viewName === 'account') this.loadOrders();
    if (viewName === 'admin') this.loadAdmin();
    if (viewName === 'key-rotate') ProxyView.updateCodeSnippets($('#rotateKeyInput').value);
  },

  openSidebar() {
    $('#sidebar').classList.add('open');
    $('#sidebarBackdrop').classList.add('open');
  },

  closeSidebar() {
    $('#sidebar').classList.remove('open');
    $('#sidebarBackdrop').classList.remove('open');
  },

  async refreshAll() {
    await Promise.all([this.loadHealth(), this.loadAuth(), this.loadProducts()]);
    const { state } = StoreModel;
    if (state.user) {
      await this.loadProxies(true);
      if (state.view === 'deposit') await this.loadDeposits();
      if (state.view === 'account') await this.loadOrders();
      if (state.user.role === 'admin') await this.loadAdmin();
    }
  },

  async loadHealth() {
    try {
      const res = await StoreModel.fetchHealth();
      StoreView.renderBanner(res.bannerUrl || '', res.bannerLink || '');
    } catch {
      StoreView.renderBanner('', '');
    }
  },

  async loadAuth() {
    try {
      const res = await StoreModel.fetchMe();
      StoreModel.state.user = res.authenticated ? res.user : null;
      AccountView.renderAuthShell(StoreModel.state.user);
    } catch {
      StoreModel.state.user = null;
      AccountView.renderAuthShell(null);
    }
  },

  async loadProducts() {
    StoreView.renderSkeletons();
    try {
      const res = await StoreModel.fetchProducts();
      StoreModel.state.products = Array.isArray(res.data) ? res.data : [];
      StoreView.updateCategoryCounts(StoreModel.state.products);
      StoreView.renderProducts(StoreModel.state);
    } catch (err) {
      StoreView.renderError(err.message);
    }
  },

  async loadProxies(silent = false) {
    const { state } = StoreModel;
    if (!state.user) return;
    if (!silent) ProxyView.renderLoading();
    try {
      const res = await StoreModel.fetchProxies({
        categoryTypeId: state.proxyTypeFilter,
        orderId: state.proxyOrderFilter,
      });
      state.proxies = Array.isArray(res.data) ? res.data : [];
      state.selectedProxyIds.clear();
      $('#selectAllProxies').checked = false;
      const total = Number(res.total ?? state.proxies.length) || 0;
      $('#navProxyCount').textContent = String(total);
      $('#statOwned').textContent = String(total);
      ProxyView.renderProxies(state);
    } catch (err) {
      if (!silent) ProxyView.renderError(err.message);
    }
  },

  async loadDeposits() {
    if (!StoreModel.state.user) return;
    try {
      const res = await StoreModel.fetchDeposits();
      StoreModel.state.deposits = Array.isArray(res.data) ? res.data : [];
      AccountView.renderDepositHistory(StoreModel.state.deposits);
    } catch (err) {
      showToast(err.message, 'error');
    }
  },

  async loadOrders() {
    if (!StoreModel.state.user) return;
    try {
      const res = await StoreModel.fetchOrders();
      StoreModel.state.orders = Array.isArray(res.data) ? res.data : [];
      AccountView.renderOrderHistory(StoreModel.state.orders);
    } catch (err) {
      showToast(err.message, 'error');
    }
  },

  async loadAdmin() {
    if (StoreModel.state.user?.role !== 'admin') return;
    try {
      const data = await StoreModel.fetchAdminOverview();
      StoreModel.state.adminData = data;
      AdminView.renderOverview(data, StoreModel.state.products);
    } catch (err) {
      showToast(err.message, 'error');
    }
  },

  async handleAuthSuccess(user, msg) {
    StoreModel.state.user = user;
    AccountView.renderAuthShell(user);
    $('#authModal').classList.add('hidden');
    showToast(msg, 'success');

    await this.loadProxies(true);
    if (user.role === 'admin') await this.loadAdmin();

    const pendingProd = StoreModel.state.pendingProductAfterLogin;
    const pendingNav = StoreModel.state.pendingNavAfterLogin;
    StoreModel.state.pendingProductAfterLogin = null;
    StoreModel.state.pendingNavAfterLogin = null;

    if (pendingProd) {
      const p = StoreModel.state.products.find((x) => x.id === pendingProd);
      if (p) {
        StoreModel.state.activeProduct = p;
        StoreView.openOrderModal(p, user);
      }
    } else if (pendingNav) {
      this.switchView(pendingNav);
    }
  },

  startCountdown(seconds) {
    const { state } = StoreModel;
    if (state.countdownTimer) clearInterval(state.countdownTimer);
    let rem = Math.max(0, Number(seconds) || 0);
    $('#krCountdown').textContent = `${rem}s`;
    if (rem <= 0) return;
    state.countdownTimer = setInterval(() => {
      rem -= 1;
      $('#krCountdown').textContent = rem > 0 ? `${rem}s` : 'Sẵn sàng xoay';
      if (rem <= 0) clearInterval(state.countdownTimer);
    }, 1000);
  },

  bindEvents() {
    const { state } = StoreModel;

    // Navigation & Theme
    $$('[data-nav]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        this.switchView(el.dataset.nav);
      });
    });

    $('#openSidebarBtn').addEventListener('click', () => this.openSidebar());
    $('#closeSidebarBtn').addEventListener('click', () => this.closeSidebar());
    $('#sidebarBackdrop').addEventListener('click', () => this.closeSidebar());

    $('#themeToggleBtn').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      this.applyTheme(next);
      showToast(next === 'dark' ? 'Đã bật Obsidian Aurora Glass (Tối)' : 'Đã bật Ocean Liquid Glass (Sáng)', 'success');
    });

    $('#refreshAllBtn').addEventListener('click', async () => {
      showToast('Đang đồng bộ dữ liệu mới nhất...', 'success');
      await this.refreshAll();
    });

    // Auth Modal Controls
    $('#topbarAuthBtn').addEventListener('click', () => this.openAuthModal('login'));
    $('#sidebarLoginBtn').addEventListener('click', () => this.openAuthModal('login'));
    $('#authModeTabs').addEventListener('click', (e) => {
      const tab = e.target.closest('.pill-tab');
      if (tab) this.switchAuthTab(tab.dataset.authMode);
    });

    $('#loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#loginSubmitBtn');
      btn.disabled = true;
      btn.textContent = 'Đang đăng nhập...';
      try {
        const res = await StoreModel.login($('#loginIdentifier').value.trim(), $('#loginPassword').value);
        $('#loginForm').reset();
        await this.handleAuthSuccess(res.user, res.message || 'Đăng nhập thành công!');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Đăng nhập ngay';
      }
    });

    $('#registerForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#registerSubmitBtn');
      btn.disabled = true;
      btn.textContent = 'Đang tạo tài khoản...';
      try {
        const res = await StoreModel.register({
          username: $('#regUsername').value.trim(),
          fullName: $('#regFullName').value.trim(),
          email: $('#regEmail').value.trim(),
          phone: $('#regPhone').value.trim(),
          password: $('#regPassword').value,
        });
        $('#registerForm').reset();
        await this.handleAuthSuccess(res.user, res.message || 'Đăng ký thành công!');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Tạo tài khoản';
      }
    });

    $('#sidebarLogoutBtn').addEventListener('click', async () => {
      await StoreModel.logout();
      state.user = null;
      state.proxies = [];
      state.orders = [];
      state.deposits = [];
      state.adminData = null;
      AccountView.renderAuthShell(null);
      this.switchView('store');
      showToast('Đã đăng xuất khỏi tài khoản.', 'success');
    });

    // Store Filters & Buy Trigger
    $('#categoryTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.pill-tab');
      if (!btn) return;
      state.activeCategory = btn.dataset.cat;
      $$('#categoryTabs .pill-tab').forEach((b) => b.classList.toggle('active', b === btn));
      StoreView.renderProducts(state);
    });
    $('#productSearch').addEventListener('input', (e) => {
      state.productSearch = e.target.value;
      StoreView.renderProducts(state);
    });
    $('#productSort').addEventListener('change', (e) => {
      state.productSort = e.target.value;
      StoreView.renderProducts(state);
    });

    $('#productGrid').addEventListener('click', (e) => {
      const btn = e.target.closest('.buy-product-btn');
      if (!btn) return;
      const pid = btn.dataset.productId;
      if (!state.user) {
        state.pendingProductAfterLogin = pid;
        showToast('Vui lòng đăng nhập để đặt mua Proxy.', 'warn');
        this.openAuthModal('login');
        return;
      }
      const p = state.products.find((item) => item.id === pid);
      if (p) {
        state.activeProduct = p;
        StoreView.openOrderModal(p, state.user);
      }
    });

    // Order Modal Controls
    $('#qtyMinus').addEventListener('click', () => {
      $('#ordQty').value = String(Math.max(1, (Number($('#ordQty').value) || 1) - 1));
      StoreView.updateOrderSummary(state.activeProduct, state.user);
    });
    $('#qtyPlus').addEventListener('click', () => {
      $('#ordQty').value = String(Math.min(200, (Number($('#ordQty').value) || 1) + 1));
      StoreView.updateOrderSummary(state.activeProduct, state.user);
    });
    $('#ordQty').addEventListener('input', () => StoreView.updateOrderSummary(state.activeProduct, state.user));
    $('#ordDays').addEventListener('input', () => {
      $$('#dayPresets .mini-chip').forEach((c) => c.classList.toggle('active', c.dataset.days === $('#ordDays').value));
      StoreView.updateOrderSummary(state.activeProduct, state.user);
    });
    $('#dayPresets').addEventListener('click', (e) => {
      const chip = e.target.closest('.mini-chip');
      if (!chip) return;
      $('#ordDays').value = chip.dataset.days;
      $$('#dayPresets .mini-chip').forEach((c) => c.classList.toggle('active', c === chip));
      StoreView.updateOrderSummary(state.activeProduct, state.user);
    });
    $('#genCredsBtn').addEventListener('click', () => {
      const isRot = state.activeProduct && classifyProduct(state.activeProduct) === 'rotate';
      StoreView.generateCredentials(isRot);
    });
    $('#goDepositFromModal').addEventListener('click', () => {
      $('#orderModal').classList.add('hidden');
      this.switchView('deposit');
    });
    $('#viewOrderedProxiesBtn').addEventListener('click', () => {
      $('#orderModal').classList.add('hidden');
      this.switchView('proxies');
    });

    $('#orderForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const p = state.activeProduct;
      if (!p) return;
      const btn = $('#confirmOrderBtn');
      const orig = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Đang tạo đơn hàng...';
      try {
        const cls = classifyProduct(p);
        const item = {
          dayOfUse: Math.max(1, Number($('#ordDays').value) || 1),
          password: $('#ordPass').value.trim(),
          user: $('#ordUser').value.trim(),
          protocolType: $('#ordProtocol').value,
          quantity: Math.max(1, Number($('#ordQty').value) || 1),
          product: { id: p.id },
        };
        if (p.provider) item.provider = p.provider;
        const loc = $('#ordLocation').value;
        if (!$('#ordLocationGroup').classList.contains('hidden') && loc && loc !== 'RANDOM') item.location = loc;
        if (cls === 'rotate') item.rotateInterval = Number($('#ordRotateInterval').value) || 0;

        const res = await StoreModel.createOrder(item);
        state.lastOrderId = res.orderId || '';
        StoreView.showOrderSuccess(res);
        showToast('Đặt mua Proxy thành công!', 'success');
        await this.loadAuth();
        await this.loadProxies(true);
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = orig;
      }
    });

    // Proxies View Controls
    $('#proxyTypeTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.pill-tab');
      if (!btn) return;
      state.proxyTypeFilter = btn.dataset.proxyType;
      $$('#proxyTypeTabs .pill-tab').forEach((b) => b.classList.toggle('active', b === btn));
      this.loadProxies();
    });
    $('#proxySearchInput').addEventListener('input', (e) => {
      state.proxySearch = e.target.value;
      ProxyView.renderProxies(state);
    });
    $('#applyProxyFilterBtn').addEventListener('click', () => {
      state.proxyOrderFilter = $('#proxyOrderFilter').value;
      this.loadProxies();
    });
    $('#selectAllProxies').addEventListener('change', (e) => {
      const checked = e.target.checked;
      $$('.proxy-check').forEach((cb) => {
        cb.checked = checked;
        const id = Number(cb.dataset.id);
        if (checked) state.selectedProxyIds.add(id);
        else state.selectedProxyIds.delete(id);
      });
      ProxyView.updateBulkBar(state.selectedProxyIds.size);
    });
    $('#proxyTableBody').addEventListener('change', (e) => {
      const cb = e.target.closest('.proxy-check');
      if (!cb) return;
      const id = Number(cb.dataset.id);
      if (cb.checked) state.selectedProxyIds.add(id);
      else state.selectedProxyIds.delete(id);
      ProxyView.updateBulkBar(state.selectedProxyIds.size);
    });
    $('#proxyTableBody').addEventListener('click', async (e) => {
      const copyBtn = e.target.closest('.row-copy-btn');
      if (copyBtn) {
        const item = state.proxies.find((p) => String(p.id) === copyBtn.dataset.id);
        if (item) copyText(formatProxyLine(item, $('#copyFormatSelect').value), 'Đã sao chép Proxy!');
        return;
      }
      const rotBtn = e.target.closest('.row-rotate-btn');
      if (rotBtn) {
        const orig = rotBtn.textContent;
        rotBtn.disabled = true;
        rotBtn.textContent = 'Đang xoay...';
        try {
          const res = await StoreModel.rotateProxy(rotBtn.dataset.id);
          showToast(`IP mới: ${res.ip || res.proxy || 'Thành công'}`, 'success');
          if (res.proxy) copyText(res.proxy, `Đã xoay & copy: ${res.proxy}`);
          await this.loadProxies(true);
        } catch (err) {
          showToast(err.message, 'error');
        } finally {
          rotBtn.disabled = false;
          rotBtn.textContent = orig;
        }
        return;
      }
      const editBtn = e.target.closest('.row-edit-btn');
      if (editBtn) {
        const ids = [Number(editBtn.dataset.id)];
        const item = state.proxies.find((p) => Number(p.id) === ids[0]);
        this.modalTargetIds = ids;
        this.modalTargetIsRotate = item ? isProxyRotating(item, state.proxyTypeFilter) : false;
        ProxyView.openChangeInfoModal(ids, this.modalTargetIsRotate);
        return;
      }
      const renewBtn = e.target.closest('.row-renew-btn');
      if (renewBtn) {
        const ids = [Number(renewBtn.dataset.id)];
        const item = state.proxies.find((p) => Number(p.id) === ids[0]);
        this.modalTargetIds = ids;
        ProxyView.openRenewModal(ids, item ? isProxyRotating(item, state.proxyTypeFilter) : false);
      }
    });

    $('#bulkCopyBtn').addEventListener('click', () => {
      const fmt = $('#copyFormatSelect').value;
      const lines = state.proxies.filter((p) => state.selectedProxyIds.has(Number(p.id))).map((p) => formatProxyLine(p, fmt));
      if (lines.length) copyText(lines.join('\n'), `Đã sao chép ${lines.length} proxy!`);
    });
    $('#bulkExportBtn').addEventListener('click', () => {
      const fmt = $('#copyFormatSelect').value;
      const lines = state.proxies.filter((p) => state.selectedProxyIds.has(Number(p.id))).map((p) => formatProxyLine(p, fmt));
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
      if (!state.selectedProxyIds.size) return;
      const ids = Array.from(state.selectedProxyIds);
      const first = state.proxies.find((p) => Number(p.id) === ids[0]);
      this.modalTargetIds = ids;
      this.modalTargetIsRotate = first ? isProxyRotating(first, state.proxyTypeFilter) : false;
      ProxyView.openChangeInfoModal(ids, this.modalTargetIsRotate);
    });
    $('#bulkRenewBtn').addEventListener('click', () => {
      if (!state.selectedProxyIds.size) return;
      const ids = Array.from(state.selectedProxyIds);
      const first = state.proxies.find((p) => Number(p.id) === ids[0]);
      this.modalTargetIds = ids;
      ProxyView.openRenewModal(ids, first ? isProxyRotating(first, state.proxyTypeFilter) : false);
    });

    $('#changeInfoForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#ciSubmitBtn');
      btn.disabled = true;
      btn.textContent = 'Đang cập nhật...';
      try {
        const payload = { userProxyIds: this.modalTargetIds, password: $('#ciPassword').value.trim() };
        if (this.modalTargetIsRotate) payload.rotateInterval = Number($('#ciRotateInterval').value) || 0;
        else {
          if ($('#ciUsername').value.trim()) payload.username = $('#ciUsername').value.trim();
          payload.protocol = $('#ciProtocol').value;
        }
        const res = await StoreModel.changeProxyInfo(payload);
        showToast(res.message || 'Đã cập nhật thông tin proxy!', 'success');
        $('#changeInfoModal').classList.add('hidden');
        await this.loadProxies(true);
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Cập nhật thông tin';
      }
    });

    $('#renewForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#rnSubmitBtn');
      btn.disabled = true;
      btn.textContent = 'Đang gia hạn...';
      try {
        const res = await StoreModel.renewProxies({
          userProxyIds: this.modalTargetIds,
          dayOfRenewal: Math.max(1, Number($('#rnDays').value) || 1),
          categoryTypeId: Number($('#rnCategoryType').value) || 1,
        });
        showToast(res.message || 'Đã gia hạn proxy thành công!', 'success');
        $('#renewModal').classList.add('hidden');
        await this.loadProxies(true);
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Xác nhận gia hạn';
      }
    });
    $$('.rn-preset').forEach((chip) => {
      chip.addEventListener('click', () => {
        $('#rnDays').value = chip.dataset.days;
        $$('.rn-preset').forEach((c) => c.classList.toggle('active', c === chip));
      });
    });

    // Key Xoay Tool
    $('#rotateKeyInput').addEventListener('input', (e) => ProxyView.updateCodeSnippets(e.target.value));
    const runKeyRotate = async (checkOnly) => {
      const key = $('#rotateKeyInput').value.trim();
      if (!key) return showToast('Vui lòng nhập Key Xoay trước.', 'warn');
      localStorage.setItem(LS_LAST_KEY, key);
      ProxyView.updateCodeSnippets(key);
      const btn = checkOnly ? $('#checkKeyBtn') : $('#rotateKeyBtn');
      const orig = btn.innerHTML;
      btn.disabled = true;
      btn.textContent = checkOnly ? 'Đang kiểm tra...' : 'Đang xoay IP...';
      try {
        const res = await StoreModel.keyRotate(key, checkOnly);
        ProxyView.renderKeyRotateResult(res, checkOnly);
        this.startCountdown(res.timeRemaining || 0);
        showToast(res.message || 'Thành công!', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.innerHTML = orig;
      }
    };
    $('#checkKeyBtn').addEventListener('click', () => runKeyRotate(true));
    $('#rotateKeyBtn').addEventListener('click', () => runKeyRotate(false));
    $('#krCopyBtn').addEventListener('click', () => copyText($('#krProxyString').textContent, 'Đã sao chép Proxy!'));
    $$('.copy-code-btn').forEach((btn) => {
      btn.addEventListener('click', () => copyText($(`#${btn.dataset.target}`).textContent, 'Đã sao chép đoạn mã!'));
    });

    // Deposit View
    $$('.amount-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        $('#depositAmountInput').value = chip.dataset.amount;
        $$('.amount-chip').forEach((c) => c.classList.toggle('active', c === chip));
      });
    });
    $('#createDepositBtn').addEventListener('click', async () => {
      const amount = Number($('#depositAmountInput').value) || 0;
      if (amount < 10000) return showToast('Số tiền nạp tối thiểu là 10.000đ.', 'warn');
      const btn = $('#createDepositBtn');
      btn.disabled = true;
      btn.textContent = 'Đang tạo mã QR...';
      try {
        const dep = await StoreModel.createDeposit(amount);
        AccountView.renderDepositResult(dep);
        await this.loadDeposits();
        showToast('Đã tạo giao dịch nạp tiền thành công!', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Tạo mã QR chuyển khoản';
      }
    });
    $('#checkBalanceBtn').addEventListener('click', async () => {
      await Promise.all([this.loadAuth(), this.loadDeposits()]);
      showToast('Đã cập nhật số dư ví mới nhất!', 'success');
    });
    $$('.copy-mini').forEach((btn) => {
      btn.addEventListener('click', () => copyText($(`#${btn.dataset.copyEl}`).textContent, 'Đã sao chép!'));
    });

    // Account Profile & Password Forms
    $('#profileForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await StoreModel.updateProfile($('#profFullNameInput').value.trim(), $('#profPhoneInput').value.trim());
        state.user = res.user;
        AccountView.renderAuthShell(res.user);
        showToast(res.message || 'Đã lưu thông tin!', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
    $('#passwordForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const nw = $('#pwNew').value;
      if (nw !== $('#pwConfirm').value) return showToast('Mật khẩu xác nhận không khớp.', 'warn');
      try {
        const res = await StoreModel.changePassword($('#pwCurrent').value, nw);
        $('#passwordForm').reset();
        showToast(res.message || 'Đổi mật khẩu thành công!', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Admin Panel Actions
    $('#markupForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await StoreModel.updateMarkup(Number($('#markupPercentInput').value) || 0);
        showToast(res.message, 'success');
        await this.loadProducts();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
    $('#bannerForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await StoreModel.updateBanner($('#bannerUrlInput').value.trim(), $('#bannerLinkInput').value.trim());
        StoreView.renderBanner(res.bannerUrl, res.bannerLink);
        showToast(res.message, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
    $('#clearBannerBtn').addEventListener('click', async () => {
      try {
        const res = await StoreModel.updateBanner('', '');
        $('#bannerUrlInput').value = '';
        $('#bannerLinkInput').value = '';
        StoreView.renderBanner('', '');
        showToast(res.message, 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
    $('#adminPricesBody').addEventListener('click', async (e) => {
      const btn = e.target.closest('.adm-price-btn');
      if (!btn) return;
      const pid = btn.dataset.pid;
      const price = Number($(`.adm-price-input[data-pid="${pid}"]`)?.value || 0);
      const orig = Number($(`.adm-orig-input[data-pid="${pid}"]`)?.value || price);
      if (price < 1000) return showToast('Giá bán phải từ 1.000đ trở lên.', 'warn');
      btn.disabled = true;
      try {
        const res = await StoreModel.updateProductPrice(pid, price, orig);
        showToast(res.message, 'success');
        await this.loadProducts();
        await this.loadAdmin();
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });
    $('#adminDepositsBody').addEventListener('click', async (e) => {
      const btn = e.target.closest('.adm-dep-btn');
      if (!btn) return;
      btn.disabled = true;
      try {
        const res = await StoreModel.reviewDeposit(btn.dataset.id, btn.dataset.action);
        showToast(res.message, 'success');
        await Promise.all([this.loadAdmin(), this.loadAuth()]);
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    });
    $('#adminUsersBody').addEventListener('click', async (e) => {
      const btn = e.target.closest('.adm-bal-btn');
      if (!btn) return;
      const uid = btn.dataset.userId;
      const input = $(`.adm-bal-input[data-user-id="${uid}"]`);
      const delta = Number(input?.value || 0);
      if (!delta) return showToast('Vui lòng nhập số tiền cần cộng/trừ.', 'warn');
      btn.disabled = true;
      try {
        const res = await StoreModel.adjustUserBalance(uid, delta);
        if (input) input.value = '';
        showToast(res.message, 'success');
        await Promise.all([this.loadAdmin(), this.loadAuth()]);
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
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
  },
};

document.addEventListener('DOMContentLoaded', () => AppController.init());
