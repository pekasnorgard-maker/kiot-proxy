const { AuthController } = require('../controllers/authController');
const { StoreController } = require('../controllers/storeController');
const { ProxyController } = require('../controllers/proxyController');
const { WalletController } = require('../controllers/walletController');
const { AdminController } = require('../controllers/adminController');

const ROUTES = [
  ['GET', /^\/health$/, StoreController.health],
  ['GET', /^\/products$/, StoreController.listProducts],
  ['GET', /^\/auth\/me$/, AuthController.me],
  ['POST', /^\/auth\/register$/, AuthController.register],
  ['POST', /^\/auth\/login$/, AuthController.login],
  ['POST', /^\/auth\/logout$/, AuthController.logout],
  ['POST', /^\/auth\/profile$/, AuthController.updateProfile],
  ['POST', /^\/auth\/password$/, AuthController.changePassword],
  ['GET', /^\/orders$/, StoreController.listMyOrders],
  ['POST', /^\/orders$/, StoreController.createOrder],
  ['GET', /^\/proxies$/, ProxyController.listProxies],
  ['GET', /^\/proxies\/(?<id>[^/]+)\/rotate$/, ProxyController.rotateProxy],
  ['POST', /^\/proxies\/change-info$/, ProxyController.changeInfo],
  ['POST', /^\/proxies\/renew$/, ProxyController.renew],
  ['GET', /^\/key-rotate$/, ProxyController.keyRotate],
  ['GET', /^\/deposits$/, WalletController.listDeposits],
  ['POST', /^\/deposits$/, WalletController.createDeposit],
  ['GET', /^\/admin\/overview$/, AdminController.overview],
  ['POST', /^\/admin\/deposits\/(?<id>\d+)\/review$/, AdminController.approveDeposit],
  ['POST', /^\/admin\/users\/(?<id>\d+)\/balance$/, AdminController.adjustUserBalance],
  ['POST', /^\/admin\/settings\/markup$/, AdminController.updateMarkup],
  ['POST', /^\/admin\/settings\/banner$/, AdminController.updateBanner],
  ['POST', /^\/admin\/settings\/price$/, AdminController.updateProductPrice],
];

function parseCookies(cookieHeader = '') {
  const out = {};
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
    }
  }
  return out;
}

async function dispatchApi({ method, pathname, query = {}, headers = {}, body = {} }) {
  const routePath = pathname.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
  const cookies = parseCookies(headers.cookie || headers.Cookie || '');
  const user = AuthController.getCurrentUser(cookies);

  for (const [m, regex, handler] of ROUTES) {
    if (m !== method) continue;
    const match = routePath.match(regex);
    if (match) {
      return handler({
        method,
        path: routePath,
        params: match.groups || {},
        query,
        headers,
        cookies,
        user,
        body: body && typeof body === 'object' ? body : {},
      });
    }
  }

  return { status: 404, data: { message: `Không tìm thấy endpoint: ${method} ${routePath}` } };
}

module.exports = { dispatchApi };
