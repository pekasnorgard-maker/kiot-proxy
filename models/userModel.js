const crypto = require('crypto');
const { Config } = require('../config/env');
const { readDb, writeDb } = require('./database');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const dk = crypto.pbkdf2Sync(password, salt, 120000, 32, 'sha256').toString('hex');
  return `pbkdf2_sha256$${salt}$${dk}`;
}

function verifyPassword(password, storedHash) {
  try {
    const [scheme, salt, digestHex] = String(storedHash || '').split('$');
    if (scheme !== 'pbkdf2_sha256' || !salt || !digestHex) return false;
    const dk = crypto.pbkdf2Sync(password, salt, 120000, 32, 'sha256').toString('hex');
    return crypto.timingSafeEqual(Buffer.from(dk), Buffer.from(digestHex));
  } catch {
    return false;
  }
}

function createSessionToken(userId, role) {
  const payload = {
    uid: Number(userId),
    role,
    exp: Math.floor(Date.now() / 1000) + Config.SESSION_TTL_SECONDS,
  };
  const b64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', Config.SESSION_SECRET).update(b64).digest('hex');
  return `${b64}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || !token.includes('.')) return null;
  try {
    const [b64, sig] = token.split('.', 2);
    const expected = crypto.createHmac('sha256', Config.SESSION_SECRET).update(b64).digest('hex');
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const payload = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
    if (Number(payload.exp || 0) < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function serialize(u) {
  if (!u) return null;
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    fullName: u.fullName,
    phone: u.phone,
    role: u.role,
    balance: Number(u.balance) || 0,
    totalDeposit: Number(u.totalDeposit) || 0,
    status: u.status,
    createdAt: u.createdAt,
  };
}

function ensureDefaultAdmin() {
  const state = readDb();
  if (state.users.some((u) => u.role === 'admin')) return;
  const now = new Date().toISOString();
  state.seq.users += 1;
  state.users.push({
    id: state.seq.users,
    username: Config.ADMIN_USERNAME,
    email: Config.ADMIN_EMAIL,
    fullName: Config.ADMIN_FULLNAME,
    phone: '',
    passwordHash: hashPassword(Config.ADMIN_PASSWORD),
    role: 'admin',
    balance: 0,
    totalDeposit: 0,
    status: 'ACTIVE',
    createdAt: now,
    updatedAt: now,
  });
  writeDb(state);
}

const UserModel = {
  serialize,
  ensureDefaultAdmin,
  findById(id) {
    ensureDefaultAdmin();
    const state = readDb();
    return serialize(state.users.find((u) => u.id === Number(id)));
  },
  findByLogin(identifier) {
    ensureDefaultAdmin();
    const ident = String(identifier || '').trim().toLowerCase();
    const state = readDb();
    return state.users.find((u) => u.username.toLowerCase() === ident || u.email.toLowerCase() === ident) || null;
  },
  create({ username, email, password, fullName = '', phone = '', role = 'user' }) {
    ensureDefaultAdmin();
    const state = readDb();
    const uname = username.trim().toLowerCase();
    const mail = email.trim().toLowerCase();
    if (state.users.some((u) => u.username.toLowerCase() === uname || u.email.toLowerCase() === mail)) {
      return null;
    }
    const now = new Date().toISOString();
    state.seq.users += 1;
    const user = {
      id: state.seq.users,
      username: uname,
      email: mail,
      fullName: fullName.trim() || uname,
      phone: phone.trim(),
      passwordHash: hashPassword(password),
      role,
      balance: 0,
      totalDeposit: 0,
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    };
    state.users.push(user);
    writeDb(state);
    return serialize(user);
  },
  updateProfile(userId, fullName, phone) {
    const state = readDb();
    const u = state.users.find((x) => x.id === Number(userId));
    if (!u) return null;
    u.fullName = fullName.trim();
    u.phone = phone.trim();
    u.updatedAt = new Date().toISOString();
    writeDb(state);
    return serialize(u);
  },
  updatePassword(userId, newPassword) {
    const state = readDb();
    const u = state.users.find((x) => x.id === Number(userId));
    if (!u) return;
    u.passwordHash = hashPassword(newPassword);
    u.updatedAt = new Date().toISOString();
    writeDb(state);
  },
  adjustBalance(userId, delta, countAsDeposit = false) {
    const state = readDb();
    const u = state.users.find((x) => x.id === Number(userId));
    if (!u) return null;
    const next = (Number(u.balance) || 0) + Math.round(delta);
    if (next < 0) return false;
    u.balance = next;
    if (countAsDeposit && delta > 0) {
      u.totalDeposit = (Number(u.totalDeposit) || 0) + Math.round(delta);
    }
    u.updatedAt = new Date().toISOString();
    writeDb(state);
    return serialize(u);
  },
  listAll() {
    ensureDefaultAdmin();
    const state = readDb();
    return [...state.users].sort((a, b) => b.id - a.id).map(serialize);
  },
};

ensureDefaultAdmin();

module.exports = {
  UserModel,
  hashPassword,
  verifyPassword,
  createSessionToken,
  verifySessionToken,
};
