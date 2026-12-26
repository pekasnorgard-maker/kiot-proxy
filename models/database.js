const fs = require('fs');
const path = require('path');
const { Config } = require('../config/env');

function resolveStorePath() {
  const localDir = path.join(Config.BASE_DIR, 'data');
  try {
    fs.mkdirSync(localDir, { recursive: true });
    return path.join(localDir, 'naproxy.json');
  } catch {
    // Fallback for read-only serverless environments (e.g. Vercel)
    return '/tmp/naproxy.json';
  }
}

const STORE_PATH = resolveStorePath();

function defaultState() {
  return {
    seq: { users: 0, orders: 0, deposits: 0 },
    users: [],
    orders: [],
    ownedProxies: [],
    deposits: [],
    settings: { markup_percent: String(Config.DEFAULT_MARKUP_PERCENT) },
  };
}

function readDb() {
  try {
    if (!fs.existsSync(STORE_PATH)) return defaultState();
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return { ...defaultState(), ...parsed };
  } catch {
    return defaultState();
  }
}

function writeDb(state) {
  try {
    fs.writeFileSync(STORE_PATH, JSON.stringify(state, null, 2), 'utf8');
  } catch {
    // Ignore write failures on ephemeral FS
  }
}

function getSetting(key, fallback = '') {
  const state = readDb();
  return state.settings?.[key] ?? fallback;
}

function setSetting(key, value) {
  const state = readDb();
  state.settings[key] = String(value);
  writeDb(state);
}

module.exports = { readDb, writeDb, getSetting, setSetting };
