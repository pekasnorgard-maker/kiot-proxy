const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BASE_DIR = path.resolve(__dirname, '..');
const VIEWS_DIR = path.join(BASE_DIR, 'views');

function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.join(BASE_DIR, '.env'));

const env = (k, fallback = '') => String(process.env[k] ?? fallback).trim();

const HOMEPROXY_API_TOKEN = env('HOMEPROXY_API_TOKEN');

const Config = {
  BASE_DIR,
  VIEWS_DIR,
  PORT: Number(env('PORT', '3000')) || 3000,
  HOMEPROXY_API_TOKEN,
  HOMEPROXY_MERCHANT_ID: env('HOMEPROXY_MERCHANT_ID'),
  HOMEPROXY_API_BASE: env('HOMEPROXY_API_BASE', 'https://api.homeproxy.vn/api/v1').replace(/\/+$/, ''),
  HOMEPROXY_ROTATE_BASE: env('HOMEPROXY_ROTATE_BASE', 'https://api-proxy.homeproxy.vn/v3').replace(/\/+$/, ''),
  SESSION_SECRET:
    env('SESSION_SECRET') || (HOMEPROXY_API_TOKEN ? HOMEPROXY_API_TOKEN.slice(0, 32) : crypto.randomBytes(32).toString('hex')),
  SESSION_COOKIE: 'naproxy_session',
  SESSION_TTL_SECONDS: 60 * 60 * 24 * 7,
  ADMIN_EMAIL: env('ADMIN_EMAIL', 'admin@naproxy.vn').toLowerCase(),
  ADMIN_USERNAME: env('ADMIN_USERNAME', 'admin').toLowerCase(),
  ADMIN_PASSWORD: env('ADMIN_PASSWORD', 'Admin@123456'),
  ADMIN_FULLNAME: env('ADMIN_FULLNAME', 'Quản trị viên N/A proxy'),
  DEFAULT_MARKUP_PERCENT: Number(env('MARKUP_PERCENT', '0')) || 0,
  BANK_CODE: env('BANK_CODE'),
  BANK_NAME: env('BANK_NAME'),
  BANK_ACCOUNT: env('BANK_ACCOUNT'),
  BANK_OWNER: env('BANK_OWNER'),
};

module.exports = { Config };
