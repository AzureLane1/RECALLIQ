import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  KeyRound,
  Layers,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import type {
  AdminActivityRow,
  AdminAttemptRow,
  AdminMaterialRow,
  AdminOverview,
  AdminUserDetails,
  AdminUserSummary,
  AuthUser,
  UserRole,
} from '../types';
import { api } from '../lib/api';
import { exportAnalyticsCsv, formatDuration, getWeaknessLevel } from '../lib/analytics';
import { ActivityTypeBars, TopicAccuracyBar, TrendLineChart } from './Charts';
import { ActivityBadge, WeaknessBadge } from './Icons';

function downloadCsv(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AdminConsoleView({
  currentUser,
  onNotify,
}: {
  currentUser: AuthUser;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}) {
  const [tab, setTab] = useState<'overview' | 'users' | 'content' | 'attempts'>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [materials, setMaterials] = useState<AdminMaterialRow[]>([]);
  const [activities, setActivities] = useState<AdminActivityRow[]>([]);
  const [attempts, setAttempts] = useState<AdminAttemptRow[]>([]);

  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'student' | 'admin'>('all');
  const [contentMode, setContentMode] = useState<'materials' | 'activities'>('materials');

  // Create User Modal
  const createDlgRef = useRef<HTMLDialogElement>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('student');
  const [creating, setCreating] = useState(false);

  // Inspect Student Modal
  const inspectDlgRef = useRef<HTMLDialogElement>(null);
  const [inspected, setInspected] = useState<AdminUserDetails | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ov, us, ms, ac, at] = await Promise.all([
        api.adminOverview(),
        api.adminUsers(),
        api.adminMaterials(),
        api.adminActivities(),
        api.adminAttempts(),
      ]);
      setOverview(ov);
      setUsers(us.users);
      setMaterials(ms.materials);
      setActivities(ac.activities);
      setAttempts(at.attempts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin console data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.adminOverview(),
      api.adminUsers(),
      api.adminMaterials(),
      api.adminActivities(),
      api.adminAttempts(),
    ])
      .then(([ov, us, ms, ac, at]) => {
        if (!active) return;
        setOverview(ov);
        setUsers(us.users);
        setMaterials(ms.materials);
        setActivities(ac.activities);
        setAttempts(at.attempts);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load admin console data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const dlg = createDlgRef.current;
    if (!dlg) return;
    if (createOpen && !dlg.open) dlg.showModal();
    if (!createOpen && dlg.open) dlg.close();
  }, [createOpen]);

  useEffect(() => {
    const dlg = inspectDlgRef.current;
    if (!dlg) return;
    if (inspected && !dlg.open) dlg.showModal();
    if (!inspected && dlg.open) dlg.close();
  }, [inspected]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (q && !u.name.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [users, userSearch, roleFilter]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await api.adminCreateUser({
        name: newName.trim(),
        email: newEmail.trim(),
        password: newPassword,
        role: newRole,
      });
      setCreateOpen(false);
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewRole('student');
      onNotify(`Created ${newRole} account successfully.`, 'ok');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create user.', 'err');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStatus = async (u: AdminUserSummary) => {
    const next = u.status === 'active' ? 'disabled' : 'active';
    try {
      await api.adminUpdateUser(u.id, { status: next });
      onNotify(`${u.name} is now ${next}.`, 'ok');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed.', 'err');
    }
  };

  const handleToggleRole = async (u: AdminUserSummary) => {
    const next: UserRole = u.role === 'admin' ? 'student' : 'admin';
    if (!window.confirm(`Change ${u.name}'s role to ${next}?`)) return;
    try {
      await api.adminUpdateUser(u.id, { role: next });
      onNotify(`${u.name} role updated to ${next}.`, 'ok');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Role update failed.', 'err');
    }
  };

  const handleResetPassword = async (u: AdminUserSummary) => {
    const pw = window.prompt(`Enter a new temporary password (min 6 chars) for ${u.name}:`);
    if (!pw) return;
    if (pw.length < 6) {
      onNotify('Password must be at least 6 characters.', 'err');
      return;
    }
    try {
      await api.adminUpdateUser(u.id, { password: pw });
      onNotify(`Password reset for ${u.name}.`, 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Password reset failed.', 'err');
    }
  };

  const handleDeleteUser = async (u: AdminUserSummary) => {
    if (!window.confirm(`Permanently delete "${u.name}" (${u.email}) and all their files, activities, and attempts?`)) {
      return;
    }
    try {
      await api.adminDeleteUser(u.id);
      onNotify(`Deleted user ${u.email}.`, 'info');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'err');
    }
  };

  const handleInspectStudent = async (u: AdminUserSummary) => {
    try {
      const details = await api.adminUserDetails(u.id);
      setInspected(details);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load student details.', 'err');
    }
  };

  const handleDeleteMaterial = async (id: string, title: string) => {
    if (!window.confirm(`Delete material "${title}" and its linked activities?`)) return;
    try {
      await api.adminDeleteMaterial(id);
      onNotify(`Removed "${title}".`, 'info');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'err');
    }
  };

  const handleDeleteActivity = async (id: string, title: string) => {
    if (!window.confirm(`Delete activity "${title}"?`)) return;
    try {
      await api.adminDeleteActivity(id);
      onNotify(`Removed "${title}".`, 'info');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'err');
    }
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <span className="badge badge-accent" style={{ marginBlockEnd: '0.45rem' }}>
            <ShieldCheck size={12} aria-hidden="true" />
            Administrator Control Center
          </span>
          <h1 className="page-title">RecallIQ Admin Console</h1>
          <p className="page-subtitle">
            Manage Student & Admin accounts, monitor platform-wide weak topics, and inspect every saved activity across all users.
          </p>
        </div>

        <div className="row-wrap">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw size={15} aria-hidden="true" />
            Refresh
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreateOpen(true)}>
            <UserPlus size={15} aria-hidden="true" />
            Create User
          </button>
        </div>
      </div>

      {error ? (
        <div className="feedback-box feedback-bad" role="alert">
          <AlertTriangle size={18} className="text-rose" style={{ flexShrink: 0 }} aria-hidden="true" />
          <span className="text-sm">{error}</span>
        </div>
      ) : null}

      <div className="tab-bar" role="tablist" aria-label="Admin sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'overview'}
          className={`tab-btn ${tab === 'overview' ? 'is-active' : ''}`}
          onClick={() => setTab('overview')}
        >
          Overview
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'users'}
          className={`tab-btn ${tab === 'users' ? 'is-active' : ''}`}
          onClick={() => setTab('users')}
        >
          Users ({users.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'content'}
          className={`tab-btn ${tab === 'content' ? 'is-active' : ''}`}
          onClick={() => setTab('content')}
        >
          Files & Activities ({materials.length + activities.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'attempts'}
          className={`tab-btn ${tab === 'attempts' ? 'is-active' : ''}`}
          onClick={() => setTab('attempts')}
        >
          All Runs ({attempts.length})
        </button>
      </div>

      {loading && !overview ? (
        <div className="card" style={{ textAlign: 'center', paddingBlock: '2.5rem' }}>
          <p className="text-secondary text-sm">Loading platform data from SQLite backend…</p>
        </div>
      ) : null}

      {/* Overview Tab */}
      {tab === 'overview' && overview ? (
        <div className="stack-lg">
          <section className="grid-kpi">
            <div className="kpi-card">
              <div className="kpi-top">
                <span>Students</span>
                <Users size={16} aria-hidden="true" />
              </div>
              <span className="kpi-value tabular">{overview.totalStudents}</span>
              <span className="kpi-foot">{overview.totalAdmins} admin • {overview.activeTodayCount} active today</span>
            </div>

            <div className="kpi-card">
              <div className="kpi-top">
                <span>Files Uploaded</span>
                <FileText size={16} aria-hidden="true" />
              </div>
              <span className="kpi-value tabular">{overview.totalMaterials}</span>
              <span className="kpi-foot">Analyzed across all accounts</span>
            </div>

            <div className="kpi-card">
              <div className="kpi-top">
                <span>Activities Saved</span>
                <Layers size={16} aria-hidden="true" />
              </div>
              <span className="kpi-value tabular">{overview.totalActivities}</span>
              <span className="kpi-foot">{overview.totalAttempts} completed runs</span>
            </div>

            <div className="kpi-card">
              <div className="kpi-top">
                <span>Platform Accuracy</span>
                <Trophy size={16} aria-hidden="true" />
              </div>
              <span className="kpi-value tabular">
                {overview.platformAccuracy === null ? '—' : `${overview.platformAccuracy}%`}
              </span>
              <span className="kpi-foot">{overview.totalItemsAnswered} answers graded</span>
            </div>
          </section>

          <div className="grid-asymmetric">
            <section className="card stack">
              <h2 className="section-title">Platform Accuracy Trend</h2>
              <TrendLineChart data={overview.trend} />
            </section>

            <section className="card stack">
              <h2 className="section-title">Activity Format Usage</h2>
              {overview.byActivityType.length === 0 ? (
                <p className="text-sm text-muted">No activities created across the platform yet.</p>
              ) : (
                <ActivityTypeBars rows={overview.byActivityType} />
              )}
            </section>
          </div>

          <section className="card stack">
            <div className="row-between">
              <h2 className="section-title row" style={{ gap: '0.45rem' }}>
                <BarChart3 size={18} className="text-rose" aria-hidden="true" />
                Weakest Topics Across All Students
              </h2>
              <span className="badge badge-neutral">Sorted weakest first</span>
            </div>

            {overview.weakTopics.length === 0 ? (
              <p className="text-sm text-muted">
                No completed runs yet. Once students finish quizzes or activities, platform-wide weak topics appear here.
              </p>
            ) : (
              <div className="stack-sm">
                {overview.weakTopics.map((t, i) => {
                  const level = getWeaknessLevel(t.accuracy, t.total);
                  return (
                    <div
                      key={`${t.topicTitle}-${t.materialTitle}-${i}`}
                      style={{
                        padding: '0.85rem 1rem',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--border-subtle)',
                      }}
                      className="stack-sm"
                    >
                      <div className="row-between" style={{ flexWrap: 'wrap' }}>
                        <div>
                          <span className="fw-700 text-sm">{t.topicTitle}</span>
                          <span className="text-xs text-muted" style={{ marginInlineStart: '0.5rem' }}>
                            {t.materialTitle} • {t.studentCount} student{t.studentCount > 1 ? 's' : ''}
                          </span>
                        </div>
                        <div className="row" style={{ gap: '0.4rem' }}>
                          <span className="text-sm fw-700 tabular">{t.accuracy}%</span>
                          <WeaknessBadge level={level} />
                        </div>
                      </div>
                      <TopicAccuracyBar accuracy={t.accuracy} weaknessLevel={level} />
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : null}

      {/* Users Management Tab */}
      {tab === 'users' ? (
        <section className="card stack">
          <div className="row-wrap" style={{ gap: '0.65rem' }}>
            <input
              className="input"
              type="search"
              placeholder="Search name or email..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              style={{ maxInlineSize: '20rem' }}
            />
            <select
              className="select"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'all' | 'student' | 'admin')}
              style={{ maxInlineSize: '12rem' }}
              aria-label="Filter users by role"
            >
              <option value="all">All Roles</option>
              <option value="student">Students Only</option>
              <option value="admin">Admins Only</option>
            </select>
          </div>

          <div className="table-wrap">
            <table className="sp-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Files</th>
                  <th>Activities</th>
                  <th>Accuracy</th>
                  <th>Weak Topics</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => {
                  const isSelf = u.id === currentUser.id;
                  return (
                    <tr key={u.id}>
                      <td>
                        <div className="fw-600">
                          {u.name} {isSelf ? <span className="text-xs text-accent">(You)</span> : null}
                        </div>
                        <div className="text-xs text-muted">{u.email}</div>
                      </td>
                      <td>
                        <span className={`badge ${u.role === 'admin' ? 'badge-accent' : 'badge-neutral'}`} style={{ textTransform: 'capitalize' }}>
                          {u.role}
                        </span>
                      </td>
                      <td>
                        <span className={`badge ${u.status === 'active' ? 'badge-mastered' : 'badge-critical'}`}>
                          {u.status === 'active' ? (
                            <><CheckCircle2 size={12} aria-hidden="true" /> Active</>
                          ) : (
                            <><UserX size={12} aria-hidden="true" /> Disabled</>
                          )}
                        </span>
                      </td>
                      <td className="tabular">{u.materialsCount}</td>
                      <td className="tabular">
                        {u.activitiesCount}
                        <span className="text-xs text-muted"> ({u.attemptsCount} runs)</span>
                      </td>
                      <td className="tabular fw-700">
                        {u.avgAccuracy === null ? '—' : `${u.avgAccuracy}%`}
                      </td>
                      <td>
                        {u.weakTopicsCount > 0 ? (
                          <span className="badge badge-critical">{u.weakTopicsCount} weak</span>
                        ) : (
                          <span className="text-xs text-muted">—</span>
                        )}
                      </td>
                      <td>
                        <div className="row" style={{ gap: '0.25rem' }}>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ inlineSize: '2rem', blockSize: '2rem' }}
                            title="Inspect student analytics"
                            aria-label={`Inspect ${u.name}`}
                            onClick={() => void handleInspectStudent(u)}
                          >
                            <Eye size={15} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ inlineSize: '2rem', blockSize: '2rem' }}
                            title="Reset password"
                            aria-label={`Reset password for ${u.name}`}
                            onClick={() => void handleResetPassword(u)}
                          >
                            <KeyRound size={15} />
                          </button>
                          {!isSelf ? (
                            <>
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ inlineSize: '2rem', blockSize: '2rem' }}
                                title={u.role === 'admin' ? 'Make Student' : 'Promote to Admin'}
                                aria-label={`Toggle role for ${u.name}`}
                                onClick={() => void handleToggleRole(u)}
                              >
                                <ShieldCheck size={15} />
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ inlineSize: '2rem', blockSize: '2rem' }}
                                title={u.status === 'active' ? 'Disable account' : 'Enable account'}
                                aria-label={`Toggle status for ${u.name}`}
                                onClick={() => void handleToggleStatus(u)}
                              >
                                {u.status === 'active' ? <UserX size={15} /> : <UserCheck size={15} />}
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ inlineSize: '2rem', blockSize: '2rem', color: 'var(--color-rose)' }}
                                title="Delete user"
                                aria-label={`Delete ${u.name}`}
                                onClick={() => void handleDeleteUser(u)}
                              >
                                <Trash2 size={15} />
                              </button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* Content Moderation Tab */}
      {tab === 'content' ? (
        <section className="card stack">
          <div className="tab-bar" style={{ alignSelf: 'flex-start' }}>
            <button
              type="button"
              className={`tab-btn ${contentMode === 'materials' ? 'is-active' : ''}`}
              onClick={() => setContentMode('materials')}
            >
              Uploaded Files ({materials.length})
            </button>
            <button
              type="button"
              className={`tab-btn ${contentMode === 'activities' ? 'is-active' : ''}`}
              onClick={() => setContentMode('activities')}
            >
              Created Activities ({activities.length})
            </button>
          </div>

          {contentMode === 'materials' ? (
            <div className="table-wrap">
              <table className="sp-table">
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Owner</th>
                    <th>Type</th>
                    <th>Topics</th>
                    <th>Words</th>
                    <th>Uploaded</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {materials.length === 0 ? (
                    <tr><td colSpan={7} className="text-muted" style={{ textAlign: 'center' }}>No files uploaded yet.</td></tr>
                  ) : materials.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <div className="fw-600">{m.title}</div>
                        <div className="text-xs text-muted">{m.fileName}</div>
                      </td>
                      <td>
                        <div className="text-sm">{m.ownerName}</div>
                        <div className="text-xs text-muted">{m.ownerEmail}</div>
                      </td>
                      <td><span className="badge badge-neutral" style={{ textTransform: 'uppercase' }}>{m.fileType}</span></td>
                      <td className="tabular">{m.topicCount}</td>
                      <td className="tabular">{m.wordCount.toLocaleString()}</td>
                      <td className="text-xs text-secondary">{new Date(m.createdAt).toLocaleDateString()}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => void handleDeleteMaterial(m.id, m.title)}
                        >
                          <Trash2 size={14} aria-hidden="true" /> Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="sp-table">
                <thead>
                  <tr>
                    <th>Activity</th>
                    <th>Owner</th>
                    <th>Format</th>
                    <th>Items</th>
                    <th>Runs</th>
                    <th>Best</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {activities.length === 0 ? (
                    <tr><td colSpan={7} className="text-muted" style={{ textAlign: 'center' }}>No activities created yet.</td></tr>
                  ) : activities.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <div className="fw-600">{a.title}</div>
                        <div className="text-xs text-muted">{a.materialTitle}</div>
                      </td>
                      <td>
                        <div className="text-sm">{a.ownerName}</div>
                        <div className="text-xs text-muted">{a.ownerEmail}</div>
                      </td>
                      <td><ActivityBadge type={a.type} /></td>
                      <td className="tabular">{a.itemCount}</td>
                      <td className="tabular">{a.attemptCount}</td>
                      <td className="tabular fw-700">{a.bestAccuracy === null ? '—' : `${a.bestAccuracy}%`}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => void handleDeleteActivity(a.id, a.title)}
                        >
                          <Trash2 size={14} aria-hidden="true" /> Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {/* All Platform Attempts Tab */}
      {tab === 'attempts' ? (
        <section className="card stack">
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <h2 className="section-title">All Student Completed Runs ({attempts.length})</h2>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={attempts.length === 0}
              onClick={() => {
                downloadCsv(
                  `recalliq-platform-attempts-${new Date().toISOString().slice(0, 10)}.csv`,
                  exportAnalyticsCsv(attempts)
                );
                onNotify('Exported platform attempts CSV.', 'ok');
              }}
            >
              <Download size={14} aria-hidden="true" />
              Export CSV
            </button>
          </div>

          <div className="table-wrap">
            <table className="sp-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Activity</th>
                  <th>Format</th>
                  <th>Score</th>
                  <th>Weak Spots</th>
                  <th>Duration</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {attempts.length === 0 ? (
                  <tr><td colSpan={7} className="text-muted" style={{ textAlign: 'center' }}>No attempts completed yet.</td></tr>
                ) : attempts.map((att) => {
                  const weak = att.topicBreakdown.filter((t) => t.accuracy < 75);
                  return (
                    <tr key={att.id}>
                      <td>
                        <div className="fw-600">{att.ownerName}</div>
                        <div className="text-xs text-muted">{att.ownerEmail}</div>
                      </td>
                      <td>
                        <div className="fw-600 text-sm">{att.activityTitle}</div>
                        <div className="text-xs text-muted">{att.materialTitle}</div>
                      </td>
                      <td><ActivityBadge type={att.type} /></td>
                      <td className="tabular fw-700">
                        {att.accuracy}%
                        <span className="text-xs text-muted"> ({att.score}/{att.total})</span>
                      </td>
                      <td>
                        {weak.length > 0 ? (
                          <span className="badge badge-critical">{weak.map((w) => w.topicTitle).slice(0, 2).join(', ')}</span>
                        ) : (
                          <span className="badge badge-mastered">None</span>
                        )}
                      </td>
                      <td className="tabular text-secondary">{formatDuration(att.durationMs)}</td>
                      <td className="text-xs text-secondary">{new Date(att.completedAt).toLocaleString()}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* Create User Native Dialog */}
      <dialog
        ref={createDlgRef}
        className="sp-dialog"
        onCancel={(e) => {
          e.preventDefault();
          setCreateOpen(false);
        }}
        onClick={(e) => {
          if (e.target === createDlgRef.current) setCreateOpen(false);
        }}
      >
        <div className="dialog-head">
          <h2 style={{ fontSize: '1.12rem', fontWeight: 750 }}>Create New Account</h2>
          <button type="button" className="icon-btn" onClick={() => setCreateOpen(false)} aria-label="Close">
            <X size={19} />
          </button>
        </div>
        <form onSubmit={handleCreateUser}>
          <div className="dialog-body">
            <div className="field">
              <label className="field-label" htmlFor="adm-name">Full Name</label>
              <input id="adm-name" className="input" required value={newName} onChange={(e) => setNewName(e.target.value)} />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="adm-email">Email</label>
              <input id="adm-email" className="input" type="email" required value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="adm-pw">Temporary Password</label>
              <input id="adm-pw" className="input" type="password" required minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="adm-role">Account Role</label>
              <select id="adm-role" className="select" value={newRole} onChange={(e) => setNewRole(e.target.value as UserRole)}>
                <option value="student">Student</option>
                <option value="admin">Admin</option>
              </select>
            </div>
          </div>
          <div className="dialog-foot">
            <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? 'Creating…' : 'Create Account'}
            </button>
          </div>
        </form>
      </dialog>

      {/* Inspect Student Details Dialog */}
      <dialog
        ref={inspectDlgRef}
        className="sp-dialog"
        style={{ inlineSize: 'min(94vw, 46rem)' }}
        onCancel={(e) => {
          e.preventDefault();
          setInspected(null);
        }}
        onClick={(e) => {
          if (e.target === inspectDlgRef.current) setInspected(null);
        }}
      >
        {inspected ? (
          <>
            <div className="dialog-head">
              <div>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 750 }}>{inspected.user.name}</h2>
                <p className="text-xs text-muted">{inspected.user.email} • Role: {inspected.user.role}</p>
              </div>
              <button type="button" className="icon-btn" onClick={() => setInspected(null)} aria-label="Close">
                <X size={19} />
              </button>
            </div>
            <div className="dialog-body">
              <div className="grid-kpi" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                <div className="kpi-card">
                  <span className="text-xs text-muted">Files</span>
                  <span className="kpi-value tabular">{inspected.materials.length}</span>
                </div>
                <div className="kpi-card">
                  <span className="text-xs text-muted">Activities</span>
                  <span className="kpi-value tabular">{inspected.activities.length}</span>
                </div>
                <div className="kpi-card">
                  <span className="text-xs text-muted">Runs</span>
                  <span className="kpi-value tabular">{inspected.attempts.length}</span>
                </div>
              </div>

              <div className="stack-sm">
                <h3 style={{ fontSize: '0.96rem', fontWeight: 700 }}>Recent Completed Runs</h3>
                {inspected.attempts.length === 0 ? (
                  <p className="text-sm text-muted">No completed runs yet.</p>
                ) : inspected.attempts.slice(0, 8).map((att) => (
                  <div
                    key={att.id}
                    style={{
                      padding: '0.7rem 0.85rem',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--bg-surface-2)',
                    }}
                    className="row-between"
                  >
                    <div>
                      <div className="fw-600 text-sm">{att.activityTitle}</div>
                      <div className="text-xs text-muted">
                        Weak: {att.topicBreakdown.filter((t) => t.accuracy < 75).map((t) => t.topicTitle).join(', ') || 'None'}
                      </div>
                    </div>
                    <span className="badge badge-accent tabular">{att.accuracy}%</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="dialog-foot">
              <button type="button" className="btn btn-primary" onClick={() => setInspected(null)}>Close</button>
            </div>
          </>
        ) : null}
      </dialog>
    </div>
  );
}
