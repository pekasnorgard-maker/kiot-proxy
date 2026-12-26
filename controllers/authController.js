const { Config } = require('../config/env');
const { UserModel, createSessionToken, verifyPassword, verifySessionToken } = require('../models/userModel');

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const USER_RE = /^[a-zA-Z0-9_.-]{3,32}$/;

function buildSessionCookie(token, maxAge = Config.SESSION_TTL_SECONDS) {
  return `${Config.SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

const AuthController = {
  getCurrentUser(cookies = {}) {
    const token = cookies[Config.SESSION_COOKIE] || '';
    const payload = verifySessionToken(token);
    if (!payload) return null;
    return UserModel.findById(payload.uid);
  },

  async me(ctx) {
    if (!ctx.user) return { status: 200, data: { authenticated: false, user: null } };
    return { status: 200, data: { authenticated: true, user: ctx.user } };
  },

  async register(ctx) {
    const body = ctx.body || {};
    const username = String(body.username || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const fullName = String(body.fullName || '').trim();
    const phone = String(body.phone || '').trim();

    if (!USER_RE.test(username)) {
      return { status: 422, data: { message: 'Tên đăng nhập phải từ 3-32 ký tự (chữ, số, _, ., -).' } };
    }
    if (!EMAIL_RE.test(email)) {
      return { status: 422, data: { message: 'Địa chỉ email không hợp lệ.' } };
    }
    if (password.length < 6) {
      return { status: 422, data: { message: 'Mật khẩu phải có ít nhất 6 ký tự.' } };
    }

    const user = UserModel.create({ username, email, password, fullName: fullName || username, phone, role: 'user' });
    if (!user) {
      return { status: 409, data: { message: 'Tên đăng nhập hoặc email đã được sử dụng.' } };
    }
    const token = createSessionToken(user.id, user.role);
    return {
      status: 201,
      data: { message: 'Đăng ký tài khoản thành công!', user },
      headers: { 'Set-Cookie': buildSessionCookie(token) },
    };
  },

  async login(ctx) {
    const body = ctx.body || {};
    const identifier = String(body.identifier || body.email || body.username || '').trim();
    const password = String(body.password || '');
    if (!identifier || !password) {
      return { status: 422, data: { message: 'Vui lòng nhập tài khoản và mật khẩu.' } };
    }
    const row = UserModel.findByLogin(identifier);
    if (!row || !verifyPassword(password, row.passwordHash)) {
      return { status: 401, data: { message: 'Tài khoản hoặc mật khẩu không chính xác.' } };
    }
    if (row.status !== 'ACTIVE') {
      return { status: 403, data: { message: 'Tài khoản đang bị tạm khóa. Vui lòng liên hệ hỗ trợ.' } };
    }
    const user = UserModel.serialize(row);
    const token = createSessionToken(user.id, user.role);
    return {
      status: 200,
      data: { message: 'Đăng nhập thành công!', user },
      headers: { 'Set-Cookie': buildSessionCookie(token) },
    };
  },

  async logout() {
    return {
      status: 200,
      data: { message: 'Đã đăng xuất.' },
      headers: { 'Set-Cookie': buildSessionCookie('', 0) },
    };
  },

  async updateProfile(ctx) {
    if (!ctx.user) return { status: 401, data: { message: 'Vui lòng đăng nhập.' } };
    const body = ctx.body || {};
    const updated = UserModel.updateProfile(ctx.user.id, String(body.fullName || ctx.user.fullName), String(body.phone || ''));
    return { status: 200, data: { message: 'Đã cập nhật thông tin tài khoản.', user: updated } };
  },

  async changePassword(ctx) {
    if (!ctx.user) return { status: 401, data: { message: 'Vui lòng đăng nhập.' } };
    const body = ctx.body || {};
    const currentPw = String(body.currentPassword || '');
    const newPw = String(body.newPassword || '');
    if (newPw.length < 6) {
      return { status: 422, data: { message: 'Mật khẩu mới phải có ít nhất 6 ký tự.' } };
    }
    const row = UserModel.findByLogin(ctx.user.username);
    if (!row || !verifyPassword(currentPw, row.passwordHash)) {
      return { status: 400, data: { message: 'Mật khẩu hiện tại không đúng.' } };
    }
    UserModel.updatePassword(ctx.user.id, newPw);
    return { status: 200, data: { message: 'Đổi mật khẩu thành công!' } };
  },
};

module.exports = { AuthController };
