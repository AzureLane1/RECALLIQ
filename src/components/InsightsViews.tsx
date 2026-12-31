import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Clock,
  Download,
  Eye,
  Flame,
  Layers,
  LogOut,
  Monitor,
  Moon,
  Play,
  Server,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Target,
  Trash2,
  Trophy,
  Upload,
} from 'lucide-react';
import type {
  ActivityAttempt,
  ActivitySet,
  AppDatabase,
  AppSettings,
  AuthUser,
  StudyMaterial,
  ThemePreference,
} from '../types';
import { api, getApiBaseUrl, setApiBaseUrl } from '../lib/api';
import { AI_PROVIDER_META, callConfiguredAI, isAIConfigured } from '../lib/aiClient';
import {
  computeAnalytics,
  exportAnalyticsCsv,
  formatDuration,
} from '../lib/analytics';
import { exportDatabaseJson, parseImportedDatabase } from '../lib/storage';
import { ActivityTypeBars, TopicAccuracyBar, TrendLineChart } from './Charts';
import { ActivityBadge, WeaknessBadge } from './Icons';

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AnalyticsView({
  materials,
  activities,
  attempts,
  initialMaterialFilter = 'all',
  onInspectAttempt,
  onPlayActivity,
  onDrillWeakTopic,
  onDrillAllWeak,
  onNotify,
}: {
  materials: StudyMaterial[];
  activities: ActivitySet[];
  attempts: ActivityAttempt[];
  initialMaterialFilter?: string;
  onInspectAttempt: (attempt: ActivityAttempt) => void;
  onPlayActivity: (activity: ActivitySet) => void;
  onDrillWeakTopic: (materialId: string, topicId: string) => void;
  onDrillAllWeak: () => void;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}) {
  const [materialFilter, setMaterialFilter] = useState(initialMaterialFilter);
  const [historyTab, setHistoryTab] = useState<'attempts' | 'activities'>('attempts');

  const analytics = useMemo(
    () =>
      computeAnalytics(
        materials,
        activities,
        attempts,
        materialFilter === 'all' ? undefined : materialFilter
      ),
    [materials, activities, attempts, materialFilter]
  );

  const scopedAttempts = useMemo(
    () =>
      [...attempts]
        .filter((a) => materialFilter === 'all' || a.materialId === materialFilter)
        .sort((a, b) => b.completedAt - a.completedAt),
    [attempts, materialFilter]
  );

  const scopedActivities = useMemo(
    () =>
      [...activities]
        .filter((a) => materialFilter === 'all' || a.materialId === materialFilter)
        .sort((a, b) => b.createdAt - a.createdAt),
    [activities, materialFilter]
  );

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Analytics & Weak-Spot Diagnostics</h1>
          <p className="page-subtitle">
            Every activity created and every completed answer is saved here so you can spot exact knowledge gaps.
          </p>
        </div>

        <div className="row-wrap">
          <select
            className="select"
            value={materialFilter}
            onChange={(e) => setMaterialFilter(e.target.value)}
            style={{ maxInlineSize: '15rem' }}
            aria-label="Filter analytics by study file"
          >
            <option value="all">All Study Files</option>
            {materials.map((m) => (
              <option key={m.id} value={m.id}>{m.title}</option>
            ))}
          </select>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={scopedAttempts.length === 0}
            onClick={() => {
              downloadTextFile(
                `studypulse-analytics-${new Date().toISOString().slice(0, 10)}.csv`,
                exportAnalyticsCsv(scopedAttempts),
                'text/csv;charset=utf-8'
              );
              onNotify('Exported analytics CSV.', 'ok');
            }}
          >
            <Download size={15} aria-hidden="true" />
            Export CSV
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <section className="grid-kpi">
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Activities Saved</span>
            <Layers size={16} aria-hidden="true" />
          </div>
          <span className="kpi-value tabular">{analytics.totalActivities}</span>
          <span className="kpi-foot">{analytics.completedActivities} with runs</span>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>Completed Runs</span>
            <BarChart3 size={16} aria-hidden="true" />
          </div>
          <span className="kpi-value tabular">{analytics.totalAttempts}</span>
          <span className="kpi-foot">{analytics.totalItemsAnswered} answers graded</span>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>Overall Accuracy</span>
            <Trophy size={16} aria-hidden="true" />
          </div>
          <span className="kpi-value tabular">
            {analytics.overallAccuracy === null ? '—' : `${analytics.overallAccuracy}%`}
          </span>
          <span className="kpi-foot">{analytics.totalXp} XP earned</span>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>Study Time</span>
            <Clock size={16} aria-hidden="true" />
          </div>
          <span className="kpi-value tabular">{formatDuration(analytics.totalStudyMs)}</span>
          <span className="kpi-foot row" style={{ gap: '0.25rem' }}>
            <Flame size={13} aria-hidden="true" />
            {analytics.streakDays} day streak
          </span>
        </div>
      </section>

      {/* Trend & Breakdown */}
      <div className="grid-asymmetric">
        <section className="card stack">
          <div className="section-head" style={{ marginBlockEnd: 0 }}>
            <div>
              <h2 className="section-title">Accuracy Trend</h2>
              <p className="text-xs text-muted">Dashed line shows 75% proficiency threshold</p>
            </div>
          </div>
          <TrendLineChart data={analytics.recentTrend} />
        </section>

        <section className="card stack">
          <h2 className="section-title">Activity Format Breakdown</h2>
          <ActivityTypeBars rows={analytics.byActivityType} />
        </section>
      </div>

      {/* Topic Mastery & Gaps */}
      <section className="card stack">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h2 className="section-title">Topic Mastery & Where You’re Lacking</h2>
            <p className="text-xs text-muted">
              Sorted weakest-first so you always know what to review next
            </p>
          </div>
          {analytics.weakTopics.length > 0 ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={onDrillAllWeak}>
              <Target size={15} aria-hidden="true" />
              Drill Weak Topics ({analytics.weakTopics.length})
            </button>
          ) : null}
        </div>

        {analytics.topicStats.length === 0 ? (
          <div className="empty-state" style={{ paddingBlock: '2rem' }}>
            <AlertTriangle size={28} className="text-muted" aria-hidden="true" />
            <p className="text-sm text-secondary">
              Upload a study file and finish any activity to populate topic mastery scores.
            </p>
          </div>
        ) : (
          <div className="stack-sm">
            {analytics.topicStats.map((t) => (
              <div
                key={t.topicId}
                style={{
                  padding: '0.85rem 1rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-subtle)',
                  background: 'var(--bg-surface)',
                }}
                className="stack-sm"
              >
                <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div className="flex-1">
                    <span className="fw-700 text-sm">{t.topicTitle}</span>
                    <span className="text-xs text-muted" style={{ marginInlineStart: '0.5rem' }}>
                      {t.materialTitle}
                    </span>
                  </div>
                  <div className="row-wrap">
                    <span className="text-sm fw-700 tabular">
                      {t.accuracy === null ? '—' : `${t.accuracy}%`}
                    </span>
                    <WeaknessBadge level={t.weaknessLevel} />
                    <button
                      type="button"
                      className="btn btn-soft btn-sm"
                      onClick={() => onDrillWeakTopic(t.materialId, t.topicId)}
                    >
                      Practice
                    </button>
                  </div>
                </div>
                <TopicAccuracyBar accuracy={t.accuracy} weaknessLevel={t.weaknessLevel} />
                <div className="row-between text-xs text-muted">
                  <span>
                    {t.total === 0
                      ? 'Not tested yet — click Practice to diagnose'
                      : `${t.correct} / ${t.total} correct across ${t.attemptsCount} session${t.attemptsCount > 1 ? 's' : ''}`}
                  </span>
                  {t.lastPracticedAt ? (
                    <span>Last practiced {new Date(t.lastPracticedAt).toLocaleDateString()}</span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Complete Saved Log */}
      <section className="card stack">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
          <h2 className="section-title">Complete Saved Activity Log</h2>
          <div className="tab-bar" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={historyTab === 'attempts'}
              className={`tab-btn ${historyTab === 'attempts' ? 'is-active' : ''}`}
              onClick={() => setHistoryTab('attempts')}
            >
              Completed Runs ({scopedAttempts.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={historyTab === 'activities'}
              className={`tab-btn ${historyTab === 'activities' ? 'is-active' : ''}`}
              onClick={() => setHistoryTab('activities')}
            >
              All Created Activities ({scopedActivities.length})
            </button>
          </div>
        </div>

        {historyTab === 'attempts' ? (
          scopedAttempts.length === 0 ? (
            <p className="text-sm text-muted" style={{ textAlign: 'center', paddingBlock: '1.5rem' }}>
              No completed runs recorded yet.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="sp-table">
                <thead>
                  <tr>
                    <th>Activity</th>
                    <th>Format</th>
                    <th>Score</th>
                    <th>Weak Spots</th>
                    <th>Time</th>
                    <th>Date</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {scopedAttempts.map((att) => {
                    const weakCount = att.topicBreakdown.filter((t) => t.accuracy < 75).length;
                    return (
                      <tr key={att.id}>
                        <td>
                          <div className="fw-600">{att.activityTitle}</div>
                          <div className="text-xs text-muted">{att.materialTitle}</div>
                        </td>
                        <td><ActivityBadge type={att.type} /></td>
                        <td className="tabular fw-700">
                          {att.accuracy}%
                          <span className="text-xs text-muted" style={{ marginInlineStart: '0.3rem' }}>
                            ({att.score}/{att.total})
                          </span>
                        </td>
                        <td>
                          {weakCount > 0 ? (
                            <span className="badge badge-critical">{weakCount} weak</span>
                          ) : (
                            <span className="badge badge-mastered">None</span>
                          )}
                        </td>
                        <td className="tabular text-secondary">{formatDuration(att.durationMs)}</td>
                        <td className="text-secondary text-xs">
                          {new Date(att.completedAt).toLocaleString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: 'numeric',
                            minute: '2-digit',
                          })}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => onInspectAttempt(att)}
                          >
                            <Eye size={14} aria-hidden="true" />
                            View
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : scopedActivities.length === 0 ? (
          <p className="text-sm text-muted" style={{ textAlign: 'center', paddingBlock: '1.5rem' }}>
            No activities created yet.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="sp-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Format</th>
                  <th>Items</th>
                  <th>Status</th>
                  <th>Best Score</th>
                  <th>Created</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {scopedActivities.map((act) => (
                  <tr key={act.id}>
                    <td>
                      <div className="fw-600">{act.title}</div>
                      <div className="text-xs text-muted">{act.materialTitle}</div>
                    </td>
                    <td><ActivityBadge type={act.type} /></td>
                    <td className="tabular">{act.itemCount}</td>
                    <td>
                      <span className={`badge ${act.attemptCount > 0 ? 'badge-mastered' : 'badge-untested'}`}>
                        {act.attemptCount > 0 ? `Completed (${act.attemptCount}×)` : 'Saved'}
                      </span>
                    </td>
                    <td className="tabular fw-700">
                      {typeof act.bestAccuracy === 'number' ? `${act.bestAccuracy}%` : '—'}
                    </td>
                    <td className="text-xs text-secondary">
                      {new Date(act.createdAt).toLocaleDateString()}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => onPlayActivity(act)}
                      >
                        <Play size={14} aria-hidden="true" />
                        {act.attemptCount > 0 ? 'Retry' : 'Start'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export function SettingsView({
  db,
  currentUser,
  backendOnline,
  canInstallPwa,
  onInstallPwa,
  onUpdateSettings,
  onImportDb,
  onResetDb,
  onSignOut,
  onSyncLocalToServer,
  onNotify,
}: {
  db: AppDatabase;
  currentUser: AuthUser | null;
  backendOnline: boolean;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onImportDb: (next: AppDatabase) => void;
  onResetDb: () => void;
  onSignOut: () => void;
  onSyncLocalToServer: () => void;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [serverUrl, setServerUrl] = useState(() => getApiBaseUrl());
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const { settings } = db;

  const themes: { id: ThemePreference; label: string; icon: typeof Sun }[] = [
    { id: 'system', label: 'System', icon: Monitor },
    { id: 'light', label: 'Light', icon: Sun },
    { id: 'dark', label: 'Dark', icon: Moon },
  ];

  const handleImport = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseImportedDatabase(text);
      onImportDb(parsed);
      onNotify('Backup imported successfully!', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to import backup.', 'err');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.changePassword({ currentPassword: curPw, newPassword: newPw });
      setCurPw('');
      setNewPw('');
      onNotify('Password updated successfully.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update password.', 'err');
    }
  };

  return (
    <div className="stack-lg" style={{ maxInlineSize: '50rem', marginInline: 'auto', inlineSize: '100%' }}>
      <div>
        <h1 className="page-title">Settings, Account & Android</h1>
        <p className="page-subtitle">
          Manage your RecallIQ account, backend connection, Android app installation, and backups.
        </p>
      </div>

      {/* Account & Sync */}
      <section className="card stack">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
          <div className="stack-sm" style={{ gap: '0.2rem' }}>
            <div className="row-wrap">
              <h2 className="section-title">
                {currentUser ? currentUser.name : 'Offline Local Mode'}
              </h2>
              {currentUser ? (
                <span className={`badge ${currentUser.role === 'admin' ? 'badge-accent' : 'badge-neutral'}`} style={{ textTransform: 'capitalize' }}>
                  {currentUser.role === 'admin' ? <ShieldCheck size={12} aria-hidden="true" /> : null}
                  {currentUser.role}
                </span>
              ) : null}
              <span className={`badge ${backendOnline ? 'badge-mastered' : 'badge-needs_work'}`}>
                {backendOnline ? 'Backend Online' : 'Offline Mode'}
              </span>
            </div>
            <p className="text-sm text-secondary">
              {currentUser
                ? `${currentUser.email} • Files, activities, and analytics sync directly to SQLite backend.`
                : 'Working on device storage only. Sign in when connected to sync across Web and Android.'}
            </p>
          </div>
          <div className="row-wrap">
            {currentUser && backendOnline ? (
              <button type="button" className="btn btn-soft btn-sm" onClick={onSyncLocalToServer}>
                Sync Now
              </button>
            ) : null}
            <button type="button" className="btn btn-secondary btn-sm" onClick={onSignOut}>
              <LogOut size={15} aria-hidden="true" />
              {currentUser ? 'Sign Out' : 'Sign In'}
            </button>
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="set-api-url">
            <Server size={14} style={{ display: 'inline', verticalAlign: '-2px', marginInlineEnd: '0.35rem' }} aria-hidden="true" />
            Backend API Server URL (optional — for Android APK / custom host)
          </label>
          <div className="row">
            <input
              id="set-api-url"
              className="input flex-1"
              type="url"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="Leave blank for same-origin (/api), or e.g. https://your-api.onrender.com"
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setApiBaseUrl(serverUrl);
                onNotify('Saved backend server URL. Refresh to reconnect.', 'ok');
              }}
            >
              Save
            </button>
          </div>
        </div>

        {currentUser ? (
          <form onSubmit={handleChangePassword} className="stack-sm" style={{ paddingBlockStart: '0.5rem', borderBlockStart: '1px solid var(--border-subtle)' }}>
            <span className="field-label">Change Password</span>
            <div className="grid-2">
              <input
                className="input"
                type="password"
                required
                value={curPw}
                onChange={(e) => setCurPw(e.target.value)}
                placeholder="Current password"
              />
              <input
                className="input"
                type="password"
                required
                minLength={6}
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                placeholder="New password (min 6 chars)"
              />
            </div>
            <button type="submit" className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }}>
              Update Password
            </button>
          </form>
        ) : null}
      </section>

      {/* Android & PWA */}
      <section className="card card-hero stack">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '1rem' }}>
          <div className="row" style={{ gap: '0.75rem' }}>
            <div className="icon-box">
              <Smartphone size={22} aria-hidden="true" />
            </div>
            <div>
              <h2 style={{ fontSize: '1.08rem', fontWeight: 750 }}>Android App & Offline Web</h2>
              <p className="text-sm text-secondary">
                Install as a standalone app right from Chrome on Android, or build the native APK via the included Capacitor project.
              </p>
            </div>
          </div>
          {canInstallPwa ? (
            <button type="button" className="btn btn-primary" onClick={onInstallPwa}>
              <Download size={16} aria-hidden="true" />
              Install App
            </button>
          ) : (
            <span className="badge badge-mastered">PWA Ready</span>
          )}
        </div>
        <div className="feedback-box feedback-info text-sm">
          <span>
            <strong>Android APK Build:</strong> StudyPulse ships with a configured <code>capacitor.config.ts</code> and <code>android/</code> native wrapper. Run <code>npm run build && npx cap sync android</code> then open in Android Studio to sign and install the APK.
          </span>
        </div>
      </section>

      {/* Profile & Preferences */}
      <section className="card stack">
        <h2 className="section-title">Preferences</h2>

        <div className="grid-2">
          <div className="field">
            <label className="field-label" htmlFor="set-name">Student Name</label>
            <input
              id="set-name"
              className="input"
              value={settings.studentName}
              onChange={(e) => onUpdateSettings({ studentName: e.target.value })}
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="set-goal">Daily Goal (completed activities)</label>
            <input
              id="set-goal"
              className="input"
              type="number"
              min={1}
              max={20}
              value={settings.dailyGoalActivities}
              onChange={(e) =>
                onUpdateSettings({ dailyGoalActivities: Math.max(1, Math.min(20, Number(e.target.value) || 3)) })
              }
            />
          </div>
        </div>

        <div className="field">
          <span className="field-label">Appearance</span>
          <div className="tab-bar">
            {themes.map((t) => {
              const Icon = t.icon;
              const active = settings.theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`tab-btn row ${active ? 'is-active' : ''}`}
                  style={{ gap: '0.4rem' }}
                  onClick={() => onUpdateSettings({ theme: t.id })}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <label className="row" style={{ cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={settings.showHints}
            onChange={(e) => onUpdateSettings({ showHints: e.target.checked })}
          />
          <span className="text-sm fw-600">Show optional hint buttons during activities</span>
        </label>

        <label className="row" style={{ cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={settings.reduceMotionOverride}
            onChange={(e) => onUpdateSettings({ reduceMotionOverride: e.target.checked })}
          />
          <span className="text-sm fw-600">Reduce animations & 3D card flip motion</span>
        </label>
      </section>

      {/* Optional AI Integration */}
      <section className="card stack">
        <div className="row" style={{ gap: '0.5rem' }}>
          <Sparkles size={18} className="text-accent" aria-hidden="true" />
          <h2 className="section-title">AI Integration (Topics, Notes & Questions)</h2>
        </div>
        <p className="text-sm text-secondary">
          RecallIQ works 100% locally with zero API keys. For AI-powered main-topic grouping (e.g., exact 4–5 topics), sharper notes, and deeper exam questions, connect a free-tier provider — API keys stay strictly on this device and are never saved to the shared server.
        </p>

        <div className="grid-2">
          <div className="field">
            <label className="field-label" htmlFor="set-ai-provider">Provider</label>
            <select
              id="set-ai-provider"
              className="select"
              value={settings.aiProvider}
              onChange={(e) => {
                const nextProvider = e.target.value as AppSettings['aiProvider'];
                if (nextProvider === 'local') {
                  onUpdateSettings({ aiProvider: 'local' });
                } else {
                  const meta = AI_PROVIDER_META[nextProvider];
                  onUpdateSettings({
                    aiProvider: nextProvider,
                    aiModel: meta.defaultModel,
                    aiBaseUrl: nextProvider === 'custom' ? (settings.aiBaseUrl || meta.baseUrl || 'http://127.0.0.1:31415/v1') : settings.aiBaseUrl,
                  });
                }
              }}
            >
              <option value="local">Local Built-In Engine (Offline, Free)</option>
              <option value="gemini">Google Gemini API (Free Tier)</option>
              <option value="groq">Groq API (Free Tier — Ultra-Fast)</option>
              <option value="openrouter">OpenRouter API (Free :free Models)</option>
              <option value="openai">OpenAI API</option>
              <option value="custom">Custom / FreeLLMAPI (OpenAI-Compatible)</option>
            </select>
          </div>

          {settings.aiProvider !== 'local' ? (
            <div className="field">
              <label className="field-label" htmlFor="set-ai-model">Model ID</label>
              <input
                id="set-ai-model"
                className="input"
                list="recalliq-ai-model-presets"
                value={settings.aiModel}
                onChange={(e) => onUpdateSettings({ aiModel: e.target.value })}
                placeholder={AI_PROVIDER_META[settings.aiProvider].defaultModel}
              />
              <datalist id="recalliq-ai-model-presets">
                {AI_PROVIDER_META[settings.aiProvider].presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} — {p.note}
                  </option>
                ))}
              </datalist>
            </div>
          ) : null}
        </div>

        {settings.aiProvider === 'custom' ? (
          <div className="field">
            <label className="field-label" htmlFor="set-ai-base-url">OpenAI-Compatible Base URL</label>
            <input
              id="set-ai-base-url"
              className="input"
              type="url"
              value={settings.aiBaseUrl ?? ''}
              onChange={(e) => onUpdateSettings({ aiBaseUrl: e.target.value })}
              placeholder="http://127.0.0.1:31415/v1"
            />
          </div>
        ) : null}

        <div className="grid-2">
          <div className="field">
            <label className="field-label" htmlFor="set-ai-topic-target">AI Topic Count Target</label>
            <select
              id="set-ai-topic-target"
              className="select"
              value={settings.aiTopicTarget ?? 0}
              onChange={(e) => onUpdateSettings({ aiTopicTarget: Number(e.target.value) })}
            >
              <option value={0}>Auto (4–6 main topics for reviewers)</option>
              <option value={4}>4 main topics</option>
              <option value={5}>5 main topics</option>
              <option value={6}>6 main topics</option>
              <option value={8}>8 main topics</option>
              <option value={10}>10 main topics</option>
              <option value={12}>12 main topics</option>
            </select>
          </div>

          {settings.aiProvider !== 'local' ? (
            <div className="field">
              <label className="field-label" htmlFor="set-ai-key">
                API Key {AI_PROVIDER_META[settings.aiProvider].requiresKey ? '(local device only)' : '(optional for local proxies)'}
              </label>
              <input
                id="set-ai-key"
                className="input"
                type="password"
                value={settings.aiApiKey}
                onChange={(e) => onUpdateSettings({ aiApiKey: e.target.value })}
                placeholder={AI_PROVIDER_META[settings.aiProvider].keyPlaceholder}
                autoComplete="off"
              />
            </div>
          ) : null}
        </div>

        {settings.aiProvider !== 'local' ? (
          <div className="stack-sm">
            <div className="row-wrap" style={{ alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={async () => {
                  if (!isAIConfigured(settings)) {
                    onNotify('Enter your API key (or Base URL for Custom / FreeLLMAPI) first.', 'info');
                    return;
                  }
                  onNotify(`Testing ${AI_PROVIDER_META[settings.aiProvider as Exclude<AppSettings['aiProvider'], 'local'>].shortName} connection…`, 'info');
                  const res = await callConfiguredAI('Reply with the single JSON object {"ok":true}', settings, {
                    jsonObject: true,
                    temperature: 0,
                  });
                  if (res.text) {
                    onNotify(`Connected to ${AI_PROVIDER_META[settings.aiProvider as Exclude<AppSettings['aiProvider'], 'local'>].shortName} successfully!`, 'ok');
                  } else {
                    onNotify(res.error || 'Connection test failed.', 'err');
                  }
                }}
              >
                <Sparkles size={14} aria-hidden="true" />
                Test Connection
              </button>
            </div>
            <p className="text-xs text-muted">
              {AI_PROVIDER_META[settings.aiProvider].note}
              {AI_PROVIDER_META[settings.aiProvider].keyUrl ? (
                <>
                  {' '}Get a key:{' '}
                  <a
                    href={AI_PROVIDER_META[settings.aiProvider].keyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-accent"
                  >
                    {AI_PROVIDER_META[settings.aiProvider].keyUrl}
                  </a>
                </>
              ) : null}
            </p>
          </div>
        ) : null}
      </section>

      {/* Data Backup & Reset */}
      <section className="card stack">
        <h2 className="section-title">Backup & Data Management</h2>
        <p className="text-sm text-secondary">
          Currently storing <strong>{db.materials.length}</strong> files, <strong>{db.activities.length}</strong> saved activities, and <strong>{db.attempts.length}</strong> completed attempts on this device.
        </p>

        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              downloadTextFile(
                `studypulse-backup-${new Date().toISOString().slice(0, 10)}.json`,
                exportDatabaseJson(db),
                'application/json'
              );
              onNotify('Full backup JSON downloaded.', 'ok');
            }}
          >
            <Download size={16} aria-hidden="true" />
            Export Backup (JSON)
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={16} aria-hidden="true" />
            Import Backup
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImport(f);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              if (window.confirm('Clear all uploaded files, saved activities, and analytics from this device?')) {
                onResetDb();
              }
            }}
          >
            <Trash2 size={16} aria-hidden="true" />
            Reset All Data
          </button>
        </div>
      </section>
    </div>
  );
}
