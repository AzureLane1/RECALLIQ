import { DatabaseSync } from 'node:sqlite';
import { CONFIG } from './config.js';
import { hashPassword, makeId } from './security.js';

export const db = new DatabaseSync(CONFIG.dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'student')),
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'disabled')),
    created_at INTEGER NOT NULL,
    last_login_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS materials (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    file_name TEXT NOT NULL,
    file_type TEXT NOT NULL,
    file_size_bytes INTEGER NOT NULL DEFAULT 0,
    page_or_slide_count INTEGER,
    raw_text TEXT NOT NULL,
    word_count INTEGER NOT NULL DEFAULT 0,
    estimated_read_minutes INTEGER NOT NULL DEFAULT 1,
    topics_json TEXT NOT NULL,
    figures_json TEXT NOT NULL DEFAULT '[]',
    notes_json TEXT,
    summary TEXT NOT NULL DEFAULT '',
    tags_json TEXT NOT NULL DEFAULT '[]',
    reviewed_topic_ids_json TEXT NOT NULL DEFAULT '[]',
    is_sample INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    last_analyzed_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS activities (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    material_id TEXT NOT NULL,
    material_title TEXT NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    topic_ids_json TEXT NOT NULL DEFAULT '[]',
    topic_titles_json TEXT NOT NULL DEFAULT '[]',
    difficulty_filter TEXT NOT NULL DEFAULT 'all',
    items_json TEXT NOT NULL DEFAULT '[]',
    item_count INTEGER NOT NULL DEFAULT 0,
    timer_minutes INTEGER,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    best_accuracy INTEGER,
    last_accuracy INTEGER,
    last_attempt_at INTEGER,
    status TEXT NOT NULL DEFAULT 'not_started',
    origin TEXT NOT NULL DEFAULT 'manual',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS attempts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    activity_id TEXT NOT NULL,
    activity_title TEXT NOT NULL,
    material_id TEXT NOT NULL,
    material_title TEXT NOT NULL,
    type TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    completed_at INTEGER NOT NULL,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    score REAL NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    accuracy INTEGER NOT NULL DEFAULT 0,
    item_results_json TEXT NOT NULL DEFAULT '[]',
    topic_breakdown_json TEXT NOT NULL DEFAULT '[]',
    xp_earned INTEGER NOT NULL DEFAULT 0,
    previous_best_accuracy INTEGER,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS srs (
    user_id TEXT NOT NULL,
    item_key TEXT NOT NULL,
    data_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, item_key),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_settings (
    user_id TEXT PRIMARY KEY,
    settings_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_materials_user ON materials(user_id);
  CREATE INDEX IF NOT EXISTS idx_activities_user ON activities(user_id);
  CREATE INDEX IF NOT EXISTS idx_attempts_user ON attempts(user_id);
  CREATE INDEX IF NOT EXISTS idx_attempts_completed ON attempts(completed_at DESC);
  CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
`);

// Safe migrations for existing SQLite databases created before figures/notes were added
const matCols = new Set(db.prepare('PRAGMA table_info(materials)').all().map((c) => c.name));
if (!matCols.has('figures_json')) {
  db.exec("ALTER TABLE materials ADD COLUMN figures_json TEXT NOT NULL DEFAULT '[]';");
}
if (!matCols.has('notes_json')) {
  db.exec('ALTER TABLE materials ADD COLUMN notes_json TEXT;');
}

export function seedInitialAccounts() {
  const now = Date.now();
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get();
  if (countRow && countRow.cnt > 0) return;

  const insertUser = db.prepare(`
    INSERT INTO users (id, name, email, password_hash, role, status, created_at, last_login_at)
    VALUES (?, ?, ?, ?, ?, 'active', ?, NULL)
  `);

  insertUser.run(
    makeId('usr'),
    CONFIG.defaultAdmin.name,
    CONFIG.defaultAdmin.email,
    hashPassword(CONFIG.defaultAdmin.password),
    'admin',
    now
  );

  insertUser.run(
    makeId('usr'),
    CONFIG.defaultStudent.name,
    CONFIG.defaultStudent.email,
    hashPassword(CONFIG.defaultStudent.password),
    'student',
    now
  );

  console.log('[RecallIQ] Seeded initial accounts:');
  console.log(`  Admin:   ${CONFIG.defaultAdmin.email} (set ADMIN_PASSWORD env var in production)`);
  console.log(`  Student: ${CONFIG.defaultStudent.email} (set DEMO_STUDENT_PASSWORD env var in production)`);
}

export function rowToMaterial(row) {
  return {
    id: row.id,
    title: row.title,
    fileName: row.file_name,
    fileType: row.file_type,
    fileSizeBytes: row.file_size_bytes,
    pageOrSlideCount: row.page_or_slide_count ?? undefined,
    rawText: row.raw_text,
    wordCount: row.word_count,
    estimatedReadMinutes: row.estimated_read_minutes,
    topics: safeParse(row.topics_json, []),
    figures: safeParse(row.figures_json, []),
    notes: row.notes_json ? safeParse(row.notes_json, undefined) : undefined,
    summary: row.summary,
    tags: safeParse(row.tags_json, []),
    reviewedTopicIds: safeParse(row.reviewed_topic_ids_json, []),
    isSample: Boolean(row.is_sample),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastAnalyzedAt: row.last_analyzed_at,
  };
}

export function rowToActivity(row) {
  return {
    id: row.id,
    materialId: row.material_id,
    materialTitle: row.material_title,
    type: row.type,
    title: row.title,
    description: row.description,
    topicIds: safeParse(row.topic_ids_json, []),
    topicTitles: safeParse(row.topic_titles_json, []),
    difficultyFilter: row.difficulty_filter,
    items: safeParse(row.items_json, []),
    itemCount: row.item_count,
    timerMinutes: row.timer_minutes ?? undefined,
    attemptCount: row.attempt_count,
    bestAccuracy: row.best_accuracy ?? undefined,
    lastAccuracy: row.last_accuracy ?? undefined,
    lastAttemptAt: row.last_attempt_at ?? undefined,
    status: row.status,
    origin: row.origin,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function rowToAttempt(row) {
  return {
    id: row.id,
    activityId: row.activity_id,
    activityTitle: row.activity_title,
    materialId: row.material_id,
    materialTitle: row.material_title,
    type: row.type,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    durationMs: row.duration_ms,
    score: row.score,
    total: row.total,
    accuracy: row.accuracy,
    itemResults: safeParse(row.item_results_json, []),
    topicBreakdown: safeParse(row.topic_breakdown_json, []),
    xpEarned: row.xp_earned,
    previousBestAccuracy: row.previous_best_accuracy ?? undefined,
  };
}

export function safeParse(str, fallback) {
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

export function upsertMaterial(userId, mat) {
  const now = Date.now();
  db.prepare(`
    INSERT INTO materials (
      id, user_id, title, file_name, file_type, file_size_bytes, page_or_slide_count,
      raw_text, word_count, estimated_read_minutes, topics_json, figures_json, notes_json,
      summary, tags_json, reviewed_topic_ids_json, is_sample, created_at, updated_at, last_analyzed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      word_count = excluded.word_count,
      estimated_read_minutes = excluded.estimated_read_minutes,
      topics_json = excluded.topics_json,
      figures_json = excluded.figures_json,
      notes_json = excluded.notes_json,
      summary = excluded.summary,
      tags_json = excluded.tags_json,
      reviewed_topic_ids_json = excluded.reviewed_topic_ids_json,
      updated_at = excluded.updated_at,
      last_analyzed_at = excluded.last_analyzed_at
    WHERE materials.user_id = excluded.user_id
  `).run(
    String(mat.id),
    userId,
    String(mat.title || 'Untitled'),
    String(mat.fileName || 'notes.txt'),
    String(mat.fileType || 'txt'),
    Number(mat.fileSizeBytes || 0),
    mat.pageOrSlideCount ?? null,
    String(mat.rawText || ''),
    Number(mat.wordCount || 0),
    Number(mat.estimatedReadMinutes || 1),
    JSON.stringify(mat.topics || []),
    JSON.stringify(mat.figures || []),
    mat.notes ? JSON.stringify(mat.notes) : null,
    String(mat.summary || ''),
    JSON.stringify(mat.tags || []),
    JSON.stringify(mat.reviewedTopicIds || []),
    mat.isSample ? 1 : 0,
    Number(mat.createdAt || now),
    Number(mat.updatedAt || now),
    Number(mat.lastAnalyzedAt || now)
  );
}

export function upsertActivity(userId, act) {
  const now = Date.now();
  db.prepare(`
    INSERT INTO activities (
      id, user_id, material_id, material_title, type, title, description,
      topic_ids_json, topic_titles_json, difficulty_filter, items_json, item_count,
      timer_minutes, attempt_count, best_accuracy, last_accuracy, last_attempt_at,
      status, origin, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      attempt_count = excluded.attempt_count,
      best_accuracy = excluded.best_accuracy,
      last_accuracy = excluded.last_accuracy,
      last_attempt_at = excluded.last_attempt_at,
      status = excluded.status,
      updated_at = excluded.updated_at
    WHERE activities.user_id = excluded.user_id
  `).run(
    String(act.id),
    userId,
    String(act.materialId),
    String(act.materialTitle || ''),
    String(act.type),
    String(act.title || 'Activity'),
    String(act.description || ''),
    JSON.stringify(act.topicIds || []),
    JSON.stringify(act.topicTitles || []),
    String(act.difficultyFilter || 'all'),
    JSON.stringify(act.items || []),
    Number(act.itemCount || 0),
    act.timerMinutes ?? null,
    Number(act.attemptCount || 0),
    act.bestAccuracy ?? null,
    act.lastAccuracy ?? null,
    act.lastAttemptAt ?? null,
    String(act.status || 'not_started'),
    String(act.origin || 'manual'),
    Number(act.createdAt || now),
    Number(act.updatedAt || now)
  );
}

export function insertAttempt(userId, att) {
  const now = Date.now();
  db.prepare(`
    INSERT OR IGNORE INTO attempts (
      id, user_id, activity_id, activity_title, material_id, material_title, type,
      started_at, completed_at, duration_ms, score, total, accuracy,
      item_results_json, topic_breakdown_json, xp_earned, previous_best_accuracy
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(att.id),
    userId,
    String(att.activityId),
    String(att.activityTitle || ''),
    String(att.materialId),
    String(att.materialTitle || ''),
    String(att.type),
    Number(att.startedAt || now),
    Number(att.completedAt || now),
    Number(att.durationMs || 0),
    Number(att.score || 0),
    Number(att.total || 0),
    Number(att.accuracy || 0),
    JSON.stringify(att.itemResults || []),
    JSON.stringify(att.topicBreakdown || []),
    Number(att.xpEarned || 0),
    att.previousBestAccuracy ?? null
  );
}
