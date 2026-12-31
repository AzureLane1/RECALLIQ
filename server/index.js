import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { CONFIG } from './config.js';
import {
  db,
  insertAttempt,
  rowToActivity,
  rowToAttempt,
  rowToMaterial,
  safeParse,
  seedInitialAccounts,
  upsertActivity,
  upsertMaterial,
} from './db.js';
import {
  hashPassword,
  makeId,
  sanitizeUser,
  signToken,
  verifyPassword,
  verifyToken,
} from './security.js';

seedInitialAccounts();

const app = express();

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(
  cors({
    origin: CONFIG.corsOrigin === '*' ? true : CONFIG.corsOrigin.split(',').map((s) => s.trim()),
    credentials: false,
  })
);
app.use(express.json({ limit: '35mb' }));

// ---------- Auth Middleware ----------

function extractToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  return null;
}

function requireAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) return res.status(401).json({ error: 'Authentication required.' });

  const payload = verifyToken(token);
  if (!payload?.sub) return res.status(401).json({ error: 'Invalid or expired session.' });

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
  if (!user) return res.status(401).json({ error: 'Account no longer exists.' });
  if (user.status !== 'active') {
    return res.status(403).json({ error: 'Your account has been disabled by an administrator.' });
  }

  req.user = user;
  next();
}

function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Administrator access required.' });
    }
    next();
  });
}

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function stripSettingsSecrets(settings) {
  if (!settings || typeof settings !== 'object') return {};
  const copy = { ...settings };
  delete copy.aiApiKey; // Never persist user's private LLM API keys on the shared server
  return copy;
}

// ---------- Health ----------

app.get('/api/health', (_req, res) => {
  const usersCount = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  res.json({
    ok: true,
    service: 'RecallIQ API',
    version: '1.0.0',
    database: 'sqlite',
    usersCount,
    timestamp: Date.now(),
  });
});

// ---------- Auth Routes ----------

app.post('/api/auth/register', (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (name.length < 2 || name.length > 80) {
    return res.status(400).json({ error: 'Please enter your full name (2–80 characters).' });
  }
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (password.length < 6 || password.length > 128) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const now = Date.now();
  const id = makeId('usr');
  // Public registration ALWAYS creates a student account (never admin)
  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, role, status, created_at, last_login_at)
    VALUES (?, ?, ?, ?, 'student', 'active', ?, ?)
  `).run(id, name, email, hashPassword(password), now, now);

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  const token = signToken({ sub: user.id, role: user.role, email: user.email });
  res.status(201).json({ token, user: sanitizeUser(user) });
});

app.post('/api/auth/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!isValidEmail(email) || !password) {
    return res.status(400).json({ error: 'Please enter both email and password.' });
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  if (user.status !== 'active') {
    return res.status(403).json({ error: 'Your account is disabled. Contact an administrator.' });
  }

  const now = Date.now();
  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now, user.id);
  user.last_login_at = now;

  const token = signToken({ sub: user.id, role: user.role, email: user.email });
  res.json({ token, user: sanitizeUser(user) });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: sanitizeUser(req.user) });
});

app.post('/api/auth/logout', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/auth/change-password', requireAuth, (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  if (!verifyPassword(currentPassword, req.user.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect.' });
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    hashPassword(newPassword),
    req.user.id
  );
  res.json({ ok: true });
});

// ---------- Student Data Sync Routes ----------

app.get('/api/bootstrap', requireAuth, (req, res) => {
  const userId = req.user.id;
  const materials = db
    .prepare('SELECT * FROM materials WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId)
    .map(rowToMaterial);

  const activities = db
    .prepare('SELECT * FROM activities WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId)
    .map(rowToActivity);

  const attempts = db
    .prepare('SELECT * FROM attempts WHERE user_id = ? ORDER BY completed_at DESC')
    .all(userId)
    .map(rowToAttempt);

  const srsRows = db.prepare('SELECT item_key, data_json FROM srs WHERE user_id = ?').all(userId);
  const srs = {};
  for (const r of srsRows) {
    srs[r.item_key] = safeParse(r.data_json, null);
  }

  const settingsRow = db
    .prepare('SELECT settings_json FROM user_settings WHERE user_id = ?')
    .get(userId);
  const settings = settingsRow ? safeParse(settingsRow.settings_json, null) : null;

  res.json({
    user: sanitizeUser(req.user),
    materials,
    activities,
    attempts,
    srs,
    settings,
  });
});

app.put('/api/materials', requireAuth, (req, res) => {
  const mat = req.body;
  if (!mat?.id || !mat?.title) {
    return res.status(400).json({ error: 'Invalid material payload.' });
  }
  upsertMaterial(req.user.id, mat);
  res.json({ ok: true, id: mat.id });
});

app.delete('/api/materials/:id', requireAuth, (req, res) => {
  const { id } = req.params;
  db.prepare('DELETE FROM materials WHERE id = ? AND user_id = ?').run(id, req.user.id);
  db.prepare('DELETE FROM activities WHERE material_id = ? AND user_id = ?').run(id, req.user.id);
  db.prepare('DELETE FROM attempts WHERE material_id = ? AND user_id = ?').run(id, req.user.id);
  res.json({ ok: true });
});

app.put('/api/activities', requireAuth, (req, res) => {
  const act = req.body;
  if (!act?.id || !act?.materialId || !act?.type) {
    return res.status(400).json({ error: 'Invalid activity payload.' });
  }
  upsertActivity(req.user.id, act);
  res.json({ ok: true, id: act.id });
});

app.delete('/api/activities/:id', requireAuth, (req, res) => {
  db.prepare('DELETE FROM activities WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  res.json({ ok: true });
});

app.post('/api/attempts', requireAuth, (req, res) => {
  const att = req.body;
  if (!att?.id || !att?.activityId || !att?.materialId) {
    return res.status(400).json({ error: 'Invalid attempt payload.' });
  }
  insertAttempt(req.user.id, att);

  // Also keep parent activity stats synchronized on the server
  const existing = db
    .prepare('SELECT attempt_count, best_accuracy FROM activities WHERE id = ? AND user_id = ?')
    .get(att.activityId, req.user.id);
  if (existing) {
    const newBest = Math.max(existing.best_accuracy ?? 0, Number(att.accuracy || 0));
    db.prepare(`
      UPDATE activities
      SET attempt_count = attempt_count + 1,
          best_accuracy = ?,
          last_accuracy = ?,
          last_attempt_at = ?,
          updated_at = ?,
          status = 'completed'
      WHERE id = ? AND user_id = ?
    `).run(
      newBest,
      Number(att.accuracy || 0),
      Number(att.completedAt || Date.now()),
      Number(att.completedAt || Date.now()),
      att.activityId,
      req.user.id
    );
  }
  res.status(201).json({ ok: true, id: att.id });
});

app.put('/api/srs', requireAuth, (req, res) => {
  const card = req.body;
  if (!card?.itemKey) return res.status(400).json({ error: 'Invalid SRS payload.' });
  db.prepare(`
    INSERT INTO srs (user_id, item_key, data_json, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, item_key) DO UPDATE SET
      data_json = excluded.data_json,
      updated_at = excluded.updated_at
  `).run(req.user.id, String(card.itemKey), JSON.stringify(card), Date.now());
  res.json({ ok: true });
});

app.put('/api/settings', requireAuth, (req, res) => {
  const clean = stripSettingsSecrets(req.body);
  db.prepare(`
    INSERT INTO user_settings (user_id, settings_json, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      settings_json = excluded.settings_json,
      updated_at = excluded.updated_at
  `).run(req.user.id, JSON.stringify(clean), Date.now());
  res.json({ ok: true });
});

// Bulk sync / import local data into authenticated account
app.post('/api/sync/import', requireAuth, (req, res) => {
  const userId = req.user.id;
  const materials = Array.isArray(req.body?.materials) ? req.body.materials : [];
  const activities = Array.isArray(req.body?.activities) ? req.body.activities : [];
  const attempts = Array.isArray(req.body?.attempts) ? req.body.attempts : [];
  const srs = req.body?.srs && typeof req.body.srs === 'object' ? req.body.srs : {};

  db.exec('BEGIN');
  try {
    for (const m of materials) if (m?.id) upsertMaterial(userId, m);
    for (const a of activities) if (a?.id && a?.materialId) upsertActivity(userId, a);
    for (const att of attempts) if (att?.id && att?.activityId) insertAttempt(userId, att);
    for (const [k, v] of Object.entries(srs)) {
      if (v && typeof v === 'object') {
        db.prepare(`
          INSERT INTO srs (user_id, item_key, data_json, updated_at)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(user_id, item_key) DO UPDATE SET
            data_json = excluded.data_json,
            updated_at = excluded.updated_at
        `).run(userId, k, JSON.stringify(v), Date.now());
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: 'Failed to import data.', detail: String(err) });
  }

  res.json({
    ok: true,
    imported: {
      materials: materials.length,
      activities: activities.length,
      attempts: attempts.length,
    },
  });
});

// ---------- Admin Endpoints (RBAC: admin only) ----------

function computePlatformAnalytics() {
  const users = db.prepare('SELECT * FROM users').all();
  const materialsCount = db.prepare('SELECT COUNT(*) as c FROM materials').get().c;
  const activitiesCount = db.prepare('SELECT COUNT(*) as c FROM activities').get().c;
  const attempts = db.prepare('SELECT * FROM attempts ORDER BY completed_at ASC').all();
  const activities = db.prepare('SELECT type FROM activities').all();

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayMs = todayStart.getTime();

  const activeTodayUsers = new Set(
    attempts.filter((a) => a.completed_at >= todayMs).map((a) => a.user_id)
  );

  let totalScore = 0;
  let totalItems = 0;
  const topicAgg = new Map();
  const typeAgg = new Map();

  for (const act of activities) {
    const cur = typeAgg.get(act.type) || { type: act.type, created: 0, attempts: 0, totalScore: 0, totalItems: 0 };
    cur.created += 1;
    typeAgg.set(act.type, cur);
  }

  for (const att of attempts) {
    totalScore += Number(att.score || 0);
    totalItems += Number(att.total || 0);

    const tcur = typeAgg.get(att.type) || { type: att.type, created: 0, attempts: 0, totalScore: 0, totalItems: 0 };
    tcur.attempts += 1;
    tcur.totalScore += Number(att.score || 0);
    tcur.totalItems += Number(att.total || 0);
    typeAgg.set(att.type, tcur);

    const breakdown = safeParse(att.topic_breakdown_json, []);
    for (const tb of breakdown) {
      const key = `${tb.topicTitle}::${att.material_title}`;
      const existing = topicAgg.get(key) || {
        topicTitle: tb.topicTitle,
        materialTitle: att.material_title,
        correct: 0,
        total: 0,
        students: new Set(),
      };
      existing.correct += Number(tb.correct || 0);
      existing.total += Number(tb.total || 0);
      existing.students.add(att.user_id);
      topicAgg.set(key, existing);
    }
  }

  const weakTopics = Array.from(topicAgg.values())
    .map((t) => ({
      topicTitle: t.topicTitle,
      materialTitle: t.materialTitle,
      correct: Math.round(t.correct * 10) / 10,
      total: t.total,
      accuracy: t.total > 0 ? Math.round((t.correct / t.total) * 100) : 0,
      studentCount: t.students.size,
    }))
    .sort((a, b) => a.accuracy - b.accuracy)
    .slice(0, 10);

  const byActivityType = Array.from(typeAgg.values())
    .map((r) => ({
      type: r.type,
      created: r.created,
      attempts: r.attempts,
      avgAccuracy: r.totalItems > 0 ? Math.round((r.totalScore / r.totalItems) * 100) : null,
    }))
    .sort((a, b) => b.created - a.created);

  const trend = attempts.slice(-16).map((a) => ({
    label: new Date(a.completed_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    accuracy: a.accuracy,
    title: a.activity_title,
  }));

  return {
    totalUsers: users.length,
    totalStudents: users.filter((u) => u.role === 'student').length,
    totalAdmins: users.filter((u) => u.role === 'admin').length,
    disabledUsers: users.filter((u) => u.status === 'disabled').length,
    activeTodayCount: activeTodayUsers.size,
    totalMaterials: materialsCount,
    totalActivities: activitiesCount,
    totalAttempts: attempts.length,
    totalItemsAnswered: totalItems,
    platformAccuracy: totalItems > 0 ? Math.round((totalScore / totalItems) * 100) : null,
    weakTopics,
    byActivityType,
    trend,
  };
}

app.get('/api/admin/overview', requireAdmin, (_req, res) => {
  res.json(computePlatformAnalytics());
});

app.get('/api/admin/users', requireAdmin, (_req, res) => {
  const users = db.prepare('SELECT * FROM users ORDER BY created_at DESC').all();
  const statsMaterials = new Map(
    db.prepare('SELECT user_id, COUNT(*) as cnt FROM materials GROUP BY user_id').all().map((r) => [r.user_id, r.cnt])
  );
  const statsActivities = new Map(
    db.prepare('SELECT user_id, COUNT(*) as cnt FROM activities GROUP BY user_id').all().map((r) => [r.user_id, r.cnt])
  );
  const allAttempts = db.prepare('SELECT user_id, score, total, accuracy, topic_breakdown_json, completed_at FROM attempts').all();

  const attByUser = new Map();
  for (const a of allAttempts) {
    const cur = attByUser.get(a.user_id) || {
      count: 0,
      score: 0,
      total: 0,
      lastAt: 0,
      topicTotals: new Map(),
    };
    cur.count += 1;
    cur.score += Number(a.score || 0);
    cur.total += Number(a.total || 0);
    cur.lastAt = Math.max(cur.lastAt, a.completed_at);
    const tb = safeParse(a.topic_breakdown_json, []);
    for (const t of tb) {
      const prev = cur.topicTotals.get(t.topicId) || { c: 0, t: 0 };
      prev.c += Number(t.correct || 0);
      prev.t += Number(t.total || 0);
      cur.topicTotals.set(t.topicId, prev);
    }
    attByUser.set(a.user_id, cur);
  }

  const enriched = users.map((u) => {
    const st = attByUser.get(u.id);
    let weakCount = 0;
    if (st) {
      for (const v of st.topicTotals.values()) {
        if (v.t > 0 && (v.c / v.t) * 100 < 75) weakCount += 1;
      }
    }
    return {
      ...sanitizeUser(u),
      materialsCount: statsMaterials.get(u.id) || 0,
      activitiesCount: statsActivities.get(u.id) || 0,
      attemptsCount: st?.count || 0,
      avgAccuracy: st && st.total > 0 ? Math.round((st.score / st.total) * 100) : null,
      weakTopicsCount: weakCount,
      lastActivityAt: st?.lastAt || u.last_login_at || null,
    };
  });

  res.json({ users: enriched });
});

app.post('/api/admin/users', requireAdmin, (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const role = req.body?.role === 'admin' ? 'admin' : 'student';

  if (name.length < 2) return res.status(400).json({ error: 'Name must be at least 2 characters.' });
  if (!isValidEmail(email)) return res.status(400).json({ error: 'Valid email required.' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });

  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
    return res.status(409).json({ error: 'Email is already registered.' });
  }

  const id = makeId('usr');
  const now = Date.now();
  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, role, status, created_at, last_login_at)
    VALUES (?, ?, ?, ?, ?, 'active', ?, NULL)
  `).run(id, name, email, hashPassword(password), role, now);

  const created = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  res.status(201).json({ user: sanitizeUser(created) });
});

app.patch('/api/admin/users/:id', requireAdmin, (req, res) => {
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  const name = req.body?.name !== undefined ? String(req.body.name).trim() : target.name;
  const role = req.body?.role !== undefined ? (req.body.role === 'admin' ? 'admin' : 'student') : target.role;
  const status = req.body?.status !== undefined ? (req.body.status === 'disabled' ? 'disabled' : 'active') : target.status;
  const newPassword = req.body?.password ? String(req.body.password) : null;

  if (target.id === req.user.id && status === 'disabled') {
    return res.status(400).json({ error: 'You cannot disable your own admin account.' });
  }
  if (target.id === req.user.id && role !== 'admin') {
    return res.status(400).json({ error: 'You cannot remove your own admin role.' });
  }

  db.prepare('UPDATE users SET name = ?, role = ?, status = ? WHERE id = ?').run(
    name,
    role,
    status,
    target.id
  );
  if (newPassword) {
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'Reset password must be at least 6 characters.' });
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashPassword(newPassword),
      target.id
    );
  }

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(target.id);
  res.json({ user: sanitizeUser(updated) });
});

app.delete('/api/admin/users/:id', requireAdmin, (req, res) => {
  if (req.params.id === req.user.id) {
    return res.status(400).json({ error: 'You cannot delete your own account.' });
  }
  const info = db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'User not found.' });
  res.json({ ok: true });
});

app.get('/api/admin/users/:id/details', requireAdmin, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });

  const materials = db
    .prepare('SELECT * FROM materials WHERE user_id = ? ORDER BY updated_at DESC')
    .all(user.id)
    .map(rowToMaterial);
  const activities = db
    .prepare('SELECT * FROM activities WHERE user_id = ? ORDER BY updated_at DESC')
    .all(user.id)
    .map(rowToActivity);
  const attempts = db
    .prepare('SELECT * FROM attempts WHERE user_id = ? ORDER BY completed_at DESC')
    .all(user.id)
    .map(rowToAttempt);

  res.json({ user: sanitizeUser(user), materials, activities, attempts });
});

app.get('/api/admin/materials', requireAdmin, (_req, res) => {
  const rows = db.prepare(`
    SELECT m.id, m.user_id, m.title, m.file_name, m.file_type, m.word_count, m.topics_json,
           m.created_at, m.is_sample, u.name as owner_name, u.email as owner_email
    FROM materials m
    JOIN users u ON u.id = m.user_id
    ORDER BY m.created_at DESC
    LIMIT 200
  `).all();

  res.json({
    materials: rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      ownerName: r.owner_name,
      ownerEmail: r.owner_email,
      title: r.title,
      fileName: r.file_name,
      fileType: r.file_type,
      wordCount: r.word_count,
      topicCount: safeParse(r.topics_json, []).length,
      isSample: Boolean(r.is_sample),
      createdAt: r.created_at,
    })),
  });
});

app.delete('/api/admin/materials/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM materials WHERE id = ?').run(req.params.id);
  db.prepare('DELETE FROM activities WHERE material_id = ?').run(req.params.id);
  db.prepare('DELETE FROM attempts WHERE material_id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.get('/api/admin/activities', requireAdmin, (_req, res) => {
  const rows = db.prepare(`
    SELECT a.id, a.user_id, a.title, a.material_title, a.type, a.item_count,
           a.attempt_count, a.best_accuracy, a.status, a.origin, a.created_at,
           u.name as owner_name, u.email as owner_email
    FROM activities a
    JOIN users u ON u.id = a.user_id
    ORDER BY a.created_at DESC
    LIMIT 250
  `).all();

  res.json({
    activities: rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      ownerName: r.owner_name,
      ownerEmail: r.owner_email,
      title: r.title,
      materialTitle: r.material_title,
      type: r.type,
      itemCount: r.item_count,
      attemptCount: r.attempt_count,
      bestAccuracy: r.best_accuracy,
      status: r.status,
      origin: r.origin,
      createdAt: r.created_at,
    })),
  });
});

app.delete('/api/admin/activities/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM activities WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.get('/api/admin/attempts', requireAdmin, (_req, res) => {
  const rows = db.prepare(`
    SELECT t.*, u.name as owner_name, u.email as owner_email
    FROM attempts t
    JOIN users u ON u.id = t.user_id
    ORDER BY t.completed_at DESC
    LIMIT 300
  `).all();

  res.json({
    attempts: rows.map((r) => ({
      ...rowToAttempt(r),
      ownerName: r.owner_name,
      ownerEmail: r.owner_email,
    })),
  });
});

// Same-origin AI proxy for OpenAI-compatible endpoints (fixes browser CORS errors on FreeLLMAPI, Ollama, LM Studio, etc.)
// Never logs or persists user API keys; rejects self-port loops and cloud metadata / private LAN IPs.
app.post('/api/ai/proxy', requireAuth, async (req, res) => {
  const { endpoint, apiKey, payload } = req.body || {};
  if (typeof endpoint !== 'string' || !payload || typeof payload !== 'object') {
    return res.status(400).json({ error: 'Invalid AI proxy request payload.' });
  }

  let target;
  try {
    target = new URL(endpoint);
  } catch {
    return res.status(400).json({ error: `Invalid endpoint URL: ${endpoint}` });
  }

  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    return res.status(400).json({ error: 'Only http:// and https:// endpoints are allowed.' });
  }

  const host = target.hostname.toLowerCase();
  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  const targetPort = Number(target.port || (target.protocol === 'https:' ? 443 : 80));

  // Prevent looping back onto RecallIQ's own server
  if (isLoopback && targetPort === Number(CONFIG.port)) {
    return res.status(400).json({
      error: `RecallIQ itself runs on port ${CONFIG.port}. Run FreeLLMAPI / your local router on a different port (e.g. http://localhost:3002/v1) and update Base URL in Settings.`,
    });
  }

  // Block SSRF to private LAN / link-local metadata ranges on non-loopback hosts
  if (!isLoopback) {
    if (
      target.protocol !== 'https:' ||
      /^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
    ) {
      return res.status(400).json({ error: 'External AI endpoints must use HTTPS and a public host.' });
    }
  }

  const headers = { 'Content-Type': 'application/json' };
  if (typeof apiKey === 'string' && apiKey.trim()) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }
  if (host === 'openrouter.ai') {
    headers['X-Title'] = 'RecallIQ';
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
  try {
    const upstream = await fetch(target.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const text = await upstream.text();
    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: `Upstream HTTP ${upstream.status}: ${text.slice(0, 220)}`,
      });
    }
    res.type('application/json').send(text);
  } catch (err) {
    const code = err?.cause?.code || err?.code || '';
    const msg =
      err?.name === 'AbortError'
        ? `Request timed out after 45s waiting for ${target.origin}.`
        : code === 'ECONNREFUSED'
          ? `Nothing is running at ${target.origin} (connection refused). Start FreeLLMAPI / Ollama on that port, or switch to Google Gemini / Groq directly in Settings.`
          : `Could not reach ${target.origin}: ${err instanceof Error ? err.message : 'network error'}`;
    return res.status(502).json({ error: msg });
  } finally {
    clearTimeout(timeout);
  }
});

// Unknown API route handler
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Serve built frontend in production
if (fs.existsSync(CONFIG.distDir)) {
  app.use(express.static(CONFIG.distDir));
  app.use((_req, res) => {
    res.sendFile(path.join(CONFIG.distDir, 'index.html'));
  });
}

app.listen(CONFIG.port, () => {
  console.log(`[RecallIQ] Server running at http://localhost:${CONFIG.port}`);
  console.log(`[RecallIQ] SQLite DB: ${CONFIG.dbPath}`);
});
