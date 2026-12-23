import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));

fs.mkdirSync(DATA_DIR, { recursive: true });

function loadOrCreateJwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16) {
    return process.env.JWT_SECRET.trim();
  }
  const secretPath = path.join(DATA_DIR, '.jwt_secret');
  if (fs.existsSync(secretPath)) {
    const existing = fs.readFileSync(secretPath, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretPath, generated, { mode: 0o600 });
  return generated;
}

export const CONFIG = {
  port: Number(process.env.PORT || 3001),
  dbPath: path.resolve(process.env.DB_PATH || path.join(DATA_DIR, 'recalliq.sqlite')),
  jwtSecret: loadOrCreateJwtSecret(),
  tokenTtlSeconds: Number(process.env.TOKEN_TTL_SECONDS || 60 * 60 * 24 * 7), // 7 days
  corsOrigin: process.env.CORS_ORIGIN || '*',
  defaultAdmin: {
    name: process.env.ADMIN_NAME || 'RecallIQ Admin',
    email: (process.env.ADMIN_EMAIL || 'admin@recalliq.local').toLowerCase(),
    password: process.env.ADMIN_PASSWORD || 'Admin123!',
  },
  defaultStudent: {
    name: process.env.DEMO_STUDENT_NAME || 'Alex Rivera',
    email: (process.env.DEMO_STUDENT_EMAIL || 'student@recalliq.local').toLowerCase(),
    password: process.env.DEMO_STUDENT_PASSWORD || 'Student123!',
  },
  distDir: path.join(ROOT_DIR, 'dist'),
};
