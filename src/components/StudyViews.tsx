import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Edit3,
  FileText,
  Flame,
  FolderOpen,
  Layers,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  UploadCloud,
} from 'lucide-react';
import type {
  ActivityAttempt,
  ActivitySet,
  ActivityType,
  StudyMaterial,
} from '../types';
import { ACTIVITY_META } from '../lib/activityGenerator';
import { getSupportedAcceptString, parseUploadedFile } from '../lib/fileParser';
import { analyzeStudyMaterial } from '../lib/analyzer';
import { ACADEMIC_LEVEL_META, detectAcademicLevel } from '../lib/levelDetector';
import { computeAnalytics, formatDuration } from '../lib/analytics';
import { AccuracyRing, TopicAccuracyBar } from './Charts';
import { ActivityBadge, ActivityIcon, WeaknessBadge } from './Icons';

const ALL_ACTIVITY_TYPES: ActivityType[] = [
  'quiz',
  'flashcards',
  'true_false',
  'fill_blank',
  'matching',
  'short_answer',
  'study_guide',
];

function timeAgo(ts: number): string {
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

export function DashboardView({
  studentName,
  dailyGoal,
  materials,
  activities,
  attempts,
  onUploadClick,
  onLoadSamples,
  onOpenMaterial,
  onOpenCreateModal,
  onPlayActivity,
  onDrillWeak,
  onOpenAnalytics,
}: {
  studentName: string;
  dailyGoal: number;
  materials: StudyMaterial[];
  activities: ActivitySet[];
  attempts: ActivityAttempt[];
  onUploadClick: () => void;
  onLoadSamples: () => void;
  onOpenMaterial: (id: string) => void;
  onOpenCreateModal: (materialId?: string, type?: ActivityType) => void;
  onPlayActivity: (activity: ActivitySet) => void;
  onDrillWeak: () => void;
  onOpenAnalytics: () => void;
}) {
  const analytics = useMemo(
    () => computeAnalytics(materials, activities, attempts),
    [materials, activities, attempts]
  );

  const recentActivities = useMemo(
    () => [...activities].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 4),
    [activities]
  );

  const goalPct = Math.min(100, Math.round((analytics.todayCompletedCount / Math.max(1, dailyGoal)) * 100));

  return (
    <div className="stack-lg">
      {/* Hero Banner */}
      <section className="card card-hero">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '1.25rem' }}>
          <div className="flex-1 stack-sm">
            <span className="badge badge-accent" style={{ alignSelf: 'flex-start' }}>
              <Sparkles size={12} aria-hidden="true" />
              Web + Android Study Studio
            </span>
            <h1 className="page-title">
              Welcome back, {studentName || 'Student'}
            </h1>
            <p className="page-subtitle">
              Upload any PDF, Word doc, PowerPoint, or notes — StudyPulse extracts every topic, builds quizzes, flashcards, and games, and pinpoints exactly where you need practice.
            </p>
            <div className="row-wrap" style={{ marginBlockStart: '0.5rem', gap: '0.6rem' }}>
              <button type="button" className="btn btn-primary" onClick={onUploadClick}>
                <UploadCloud size={17} aria-hidden="true" />
                Upload Study File
              </button>
              {materials.length > 0 ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => onOpenCreateModal(materials[0]?.id, 'quiz')}
                >
                  <Plus size={16} aria-hidden="true" />
                  New Activity
                </button>
              ) : (
                <button type="button" className="btn btn-secondary" onClick={onLoadSamples}>
                  <Layers size={16} aria-hidden="true" />
                  Try Sample Packs
                </button>
              )}
              {analytics.weakTopics.length > 0 ? (
                <button type="button" className="btn btn-danger" onClick={onDrillWeak}>
                  <Target size={16} aria-hidden="true" />
                  Drill {analytics.weakTopics.length} Weak Topic{analytics.weakTopics.length > 1 ? 's' : ''}
                </button>
              ) : null}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.9rem',
              padding: '0.9rem 1.1rem',
              borderRadius: 'var(--radius-lg)',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <AccuracyRing
              value={goalPct}
              size={84}
              stroke={8}
              label={`${analytics.todayCompletedCount}/${dailyGoal}`}
              sublabel="Today"
            />
            <div className="stack-sm" style={{ gap: '0.2rem' }}>
              <span className="fw-700 text-sm">Daily Goal</span>
              <span className="text-xs text-muted">
                {analytics.todayCompletedCount >= dailyGoal
                  ? 'Goal crushed! Keep going.'
                  : `${dailyGoal - analytics.todayCompletedCount} more session${dailyGoal - analytics.todayCompletedCount === 1 ? '' : 's'} to go`}
              </span>
              <span className="row text-xs fw-700" style={{ color: 'var(--color-amber)', gap: '0.25rem' }}>
                <Flame size={14} aria-hidden="true" />
                {analytics.streakDays} day streak
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* KPI Row */}
      <section className="grid-kpi" aria-label="Study metrics">
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Files Analyzed</span>
            <FileText size={16} aria-hidden="true" />
          </div>
          <span className="kpi-value tabular">{analytics.totalMaterials}</span>
          <span className="kpi-foot">{analytics.topicStats.length} topics detected</span>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>Activities Saved</span>
            <Layers size={16} aria-hidden="true" />
          </div>
          <span className="kpi-value tabular">{analytics.totalActivities}</span>
          <span className="kpi-foot">{analytics.totalAttempts} completed runs</span>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>Overall Accuracy</span>
            <Trophy size={16} aria-hidden="true" />
          </div>
          <span className="kpi-value tabular">
            {analytics.overallAccuracy === null ? '—' : `${analytics.overallAccuracy}%`}
          </span>
          <span className="kpi-foot">{analytics.totalItemsAnswered} questions answered</span>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span>Weak Spots</span>
            <AlertTriangle size={16} aria-hidden="true" />
          </div>
          <span
            className="kpi-value tabular"
            style={{ color: analytics.weakTopics.length > 0 ? 'var(--color-rose)' : 'var(--color-emerald)' }}
          >
            {analytics.weakTopics.length}
          </span>
          <span className="kpi-foot">
            {analytics.masteredTopics.length} mastered topics
          </span>
        </div>
      </section>

      {/* Main Asymmetric Section */}
      <div className="grid-asymmetric">
        {/* Recent Activities */}
        <section className="card stack">
          <div className="section-head" style={{ marginBlockEnd: '0.15rem' }}>
            <h2 className="section-title">Recent Activities</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenAnalytics}>
              See all <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>

          {recentActivities.length === 0 ? (
            <div className="empty-state" style={{ paddingBlock: '1.75rem' }}>
              <Layers size={28} className="text-muted" aria-hidden="true" />
              <p className="fw-600 text-sm">No activities created yet</p>
              <p className="text-xs text-muted" style={{ maxWidth: '34ch' }}>
                Upload notes or load sample packs to generate quizzes, flashcards, matching games, and more.
              </p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={materials.length > 0 ? () => onOpenCreateModal(materials[0].id, 'quiz') : onLoadSamples}
              >
                {materials.length > 0 ? 'Create First Activity' : 'Load Sample Study Packs'}
              </button>
            </div>
          ) : (
            <div className="stack-sm">
              {recentActivities.map((act) => (
                <div
                  key={act.id}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                    padding: '0.85rem 0.95rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-surface-2)',
                  }}
                >
                  <div className="flex-1 stack-sm" style={{ gap: '0.25rem' }}>
                    <div className="row-wrap">
                      <ActivityBadge type={act.type} />
                      <span className="text-xs text-muted">
                        {act.itemCount} items • {timeAgo(act.updatedAt)}
                      </span>
                    </div>
                    <span className="fw-700 text-sm truncate">{act.title}</span>
                    <span className="text-xs text-secondary">
                      {act.attemptCount === 0
                        ? 'Saved — not started yet'
                        : `Best: ${act.bestAccuracy}% • ${act.attemptCount} run${act.attemptCount > 1 ? 's' : ''}`}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onPlayActivity(act)}
                  >
                    <Play size={14} aria-hidden="true" />
                    {act.attemptCount > 0 ? 'Play Again' : 'Start'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Weak Spot Focus */}
        <section className="card stack">
          <div className="section-head" style={{ marginBlockEnd: '0.15rem' }}>
            <h2 className="section-title">Topics Needing Attention</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenAnalytics}>
              Analytics <BarChart3 size={14} aria-hidden="true" />
            </button>
          </div>

          {analytics.weakTopics.length === 0 ? (
            <div className="empty-state" style={{ paddingBlock: '1.75rem' }}>
              <CheckCircle2 size={28} className="text-emerald" aria-hidden="true" />
              <p className="fw-600 text-sm">
                {attempts.length === 0 ? 'No weak topics flagged yet' : 'Looking great!'}
              </p>
              <p className="text-xs text-muted" style={{ maxWidth: '32ch' }}>
                {attempts.length === 0
                  ? 'Finish a quiz or activity and StudyPulse will automatically diagnose where you need extra review.'
                  : 'All tested topics are at 75% accuracy or higher.'}
              </p>
            </div>
          ) : (
            <div className="stack-sm">
              {analytics.weakTopics.slice(0, 5).map((t) => (
                <div
                  key={t.topicId}
                  style={{
                    padding: '0.8rem 0.9rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-subtle)',
                  }}
                  className="stack-sm"
                >
                  <div className="row-between" style={{ flexWrap: 'wrap' }}>
                    <div className="flex-1">
                      <div className="fw-700 text-sm truncate">{t.topicTitle}</div>
                      <div className="text-xs text-muted truncate">{t.materialTitle}</div>
                    </div>
                    <div className="row" style={{ gap: '0.4rem' }}>
                      <span className="text-sm fw-700 tabular">{t.accuracy}%</span>
                      <WeaknessBadge level={t.weaknessLevel} />
                    </div>
                  </div>
                  <TopicAccuracyBar accuracy={t.accuracy} weaknessLevel={t.weaknessLevel} />
                </div>
              ))}
              <button type="button" className="btn btn-soft w-full" onClick={onDrillWeak}>
                <Target size={16} aria-hidden="true" />
                Launch Weak-Spot Drill
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Your Study Materials Preview */}
      {materials.length > 0 ? (
        <section className="stack">
          <div className="section-head" style={{ marginBlockEnd: 0 }}>
            <h2 className="section-title">Your Study Materials</h2>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onUploadClick}>
              <Plus size={15} aria-hidden="true" /> Add File
            </button>
          </div>
          <div className="grid-cards">
            {materials.slice(0, 3).map((mat) => (
              <article
                key={mat.id}
                className="card card-interactive stack"
                style={{ cursor: 'pointer' }}
                onClick={() => onOpenMaterial(mat.id)}
              >
                <div className="row-between">
                  <span className="badge badge-neutral" style={{ textTransform: 'uppercase' }}>
                    {mat.fileType}
                  </span>
                  <span className="text-xs text-muted">
                    {mat.topics.length} topics • {mat.estimatedReadMinutes} min read
                  </span>
                </div>
                <div className="stack-sm" style={{ gap: '0.3rem' }}>
                  <h3 style={{ fontSize: '1.08rem', fontWeight: 750 }}>{mat.title}</h3>
                  <p
                    className="text-sm text-secondary"
                    style={{
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'clip',
                    }}
                  >
                    {mat.summary}
                  </p>
                </div>
                <div className="chip-row">
                  {mat.tags.slice(0, 3).map((tag) => (
                    <span key={tag} className="badge badge-accent">{tag}</span>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

export function UploadView({
  onMaterialCreated,
  onLoadSamples,
  onNotify,
}: {
  onMaterialCreated: (material: StudyMaterial) => void;
  onLoadSamples: () => void;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}) {
  const [tab, setTab] = useState<'file' | 'paste'>('file');
  const [isDragging, setIsDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progressMsg, setProgressMsg] = useState('');
  const [error, setError] = useState('');
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    setError('');
    setBusy(true);
    setProgressMsg('Reading document…');
    try {
      const parsed = await parseUploadedFile(file, (msg) => setProgressMsg(msg));
      const analyzed = analyzeStudyMaterial({
        title: parsed.title,
        fileName: parsed.fileName,
        fileType: parsed.fileType,
        fileSizeBytes: parsed.fileSizeBytes,
        pageOrSlideCount: parsed.pageOrSlideCount,
        text: parsed.text,
        figures: parsed.figures,
      });
      onMaterialCreated(analyzed);
      const figNote = parsed.figures.length > 0 ? ` • ${parsed.figures.length} figures cropped` : '';
      onNotify(`Analyzed "${analyzed.title}" — ${analyzed.topics.length} topics detected${figNote}!`, 'ok');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to parse file.';
      setError(message);
      onNotify(message, 'err');
    } finally {
      setBusy(false);
      setProgressMsg('');
    }
  };

  const handlePasteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const words = pasteText.trim().split(/\s+/).filter(Boolean).length;
    if (words < 15) {
      setError('Please paste at least 15 words of notes so we can analyze topics and generate activities.');
      return;
    }
    const title = pasteTitle.trim() || 'Pasted Study Notes';
    const analyzed = analyzeStudyMaterial({
      title,
      fileName: `${title.replace(/\s+/g, '_')}.md`,
      fileType: 'paste',
      fileSizeBytes: pasteText.length,
      text: pasteText.trim(),
    });
    onMaterialCreated(analyzed);
    onNotify(`Analyzed "${analyzed.title}" — ${analyzed.topics.length} topics detected!`, 'ok');
  };

  return (
    <div className="stack-lg" style={{ maxInlineSize: '56rem', marginInline: 'auto', inlineSize: '100%' }}>
      <div>
        <h1 className="page-title">Upload & Analyze File</h1>
        <p className="page-subtitle">
          Every file is analyzed right on your device to identify topics, key definitions, difficulty, and exam-worthy facts.
        </p>
      </div>

      <div className="tab-bar" role="tablist" aria-label="Input method">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'file'}
          className={`tab-btn ${tab === 'file' ? 'is-active' : ''}`}
          onClick={() => {
            setTab('file');
            setError('');
          }}
        >
          Upload Document
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'paste'}
          className={`tab-btn ${tab === 'paste' ? 'is-active' : ''}`}
          onClick={() => {
            setTab('paste');
            setError('');
          }}
        >
          Paste Study Notes
        </button>
      </div>

      {error ? (
        <div className="feedback-box feedback-bad" role="alert">
          <AlertTriangle size={19} className="text-rose" style={{ flexShrink: 0 }} aria-hidden="true" />
          <span className="text-sm">{error}</span>
        </div>
      ) : null}

      {tab === 'file' ? (
        <div
          className={`dropzone ${isDragging ? 'is-dragging' : ''}`}
          role="button"
          tabIndex={0}
          aria-label="Drop a file here or click to browse"
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void handleFile(f);
          }}
        >
          <input
            ref={inputRef}
            type="file"
            accept={getSupportedAcceptString()}
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
              e.target.value = '';
            }}
          />
          <div className="icon-box" style={{ inlineSize: '3.5rem', blockSize: '3.5rem', borderRadius: '1rem' }}>
            <UploadCloud size={28} aria-hidden="true" />
          </div>
          <div className="stack-sm" style={{ gap: '0.25rem' }}>
            <span style={{ fontFamily: 'var(--font-display)', fontWeight: 750, fontSize: '1.15rem' }}>
              {busy ? progressMsg || 'Reading & analyzing topics…' : 'Drop your study file here, or tap to browse'}
            </span>
            <span className="text-sm text-secondary">
              Extracts chapters, concepts, and embedded figures/diagrams offline
            </span>
          </div>
          <div className="chip-row" style={{ justifyContent: 'center' }}>
            {['PDF', 'DOCX', 'PPTX', 'TXT', 'Markdown', 'CSV', 'JSON'].map((fmt) => (
              <span key={fmt} className="badge badge-neutral">{fmt}</span>
            ))}
          </div>
        </div>
      ) : (
        <form onSubmit={handlePasteSubmit} className="card stack">
          <div className="field">
            <label className="field-label" htmlFor="paste-title">
              Title
            </label>
            <input
              id="paste-title"
              className="input"
              type="text"
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
              placeholder="e.g., Microeconomics Chapter 4 Notes"
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="paste-notes">
              Notes / Lecture Content
            </label>
            <textarea
              id="paste-notes"
              className="textarea"
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              style={{ minBlockSize: '14rem' }}
              placeholder={`# Supply and Demand\nDemand: The quantity of a good consumers are willing to buy at each price level.\nSupply: The quantity producers offer at each price level.\nEquilibrium: The price where quantity demanded equals quantity supplied.`}
            />
            <span className="field-hint">
              Tip: Use `# Headings` and `Term: Definition` lines for the sharpest topic breakdowns and quiz questions.
            </span>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary">
              <Sparkles size={16} aria-hidden="true" />
              Analyze Topics & Continue
            </button>
          </div>
        </form>
      )}

      {/* Sample Packs Banner */}
      <section className="card">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '1rem' }}>
          <div className="stack-sm" style={{ gap: '0.2rem' }}>
            <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Don’t have a file handy right now?</h2>
            <p className="text-sm text-secondary">
              Load 3 complete sample packs (Cell Biology, Operating Systems, Industrial Revolution) to test every quiz, flashcard deck, game, and analytics report.
            </p>
          </div>
          <button type="button" className="btn btn-soft" onClick={onLoadSamples}>
            <Layers size={16} aria-hidden="true" />
            Load Sample Packs
          </button>
        </div>
      </section>
    </div>
  );
}

export function LibraryView({
  materials,
  activities,
  attempts,
  onOpenMaterial,
  onDeleteMaterial,
  onUploadClick,
  onLoadSamples,
}: {
  materials: StudyMaterial[];
  activities: ActivitySet[];
  attempts: ActivityAttempt[];
  onOpenMaterial: (id: string) => void;
  onDeleteMaterial: (id: string) => void;
  onUploadClick: () => void;
  onLoadSamples: () => void;
}) {
  const [query, setQuery] = useState('');
  const filtered = materials.filter((m) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      m.title.toLowerCase().includes(q) ||
      m.tags.some((t) => t.toLowerCase().includes(q)) ||
      m.topics.some((t) => t.title.toLowerCase().includes(q))
    );
  });

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Study Library</h1>
          <p className="page-subtitle">
            All uploaded files, detected topics, and linked study activities.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={onUploadClick}>
          <UploadCloud size={17} aria-hidden="true" />
          Upload File
        </button>
      </div>

      {materials.length > 0 ? (
        <div className="row" style={{ maxInlineSize: '26rem', position: 'relative' }}>
          <Search
            size={16}
            className="text-muted"
            style={{ position: 'absolute', insetInlineStart: '0.85rem', pointerEvents: 'none' }}
            aria-hidden="true"
          />
          <input
            className="input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search files or topics..."
            style={{ paddingInlineStart: '2.4rem' }}
          />
        </div>
      ) : null}

      {materials.length === 0 ? (
        <div className="empty-state">
          <FolderOpen size={34} className="text-muted" aria-hidden="true" />
          <h2 style={{ fontSize: '1.15rem' }}>Your library is empty</h2>
          <p className="text-sm text-secondary" style={{ maxWidth: '42ch' }}>
            Upload your first lecture file or try our built-in sample study packs to explore topic analysis and activities.
          </p>
          <div className="row-wrap" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn btn-primary" onClick={onUploadClick}>
              Upload File
            </button>
            <button type="button" className="btn btn-secondary" onClick={onLoadSamples}>
              Load Sample Packs
            </button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-secondary text-sm">No files match “{query}”.</p>
      ) : (
        <div className="grid-cards">
          {filtered.map((mat) => {
            const matActs = activities.filter((a) => a.materialId === mat.id).length;
            const matAtts = attempts.filter((a) => a.materialId === mat.id);
            const avgAcc =
              matAtts.length > 0
                ? Math.round(matAtts.reduce((s, a) => s + a.accuracy, 0) / matAtts.length)
                : null;
            return (
              <article key={mat.id} className="card card-interactive stack">
                <div className="row-between">
                  <span className="badge badge-neutral" style={{ textTransform: 'uppercase' }}>
                    {mat.fileType}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ inlineSize: '2rem', blockSize: '2rem' }}
                    aria-label={`Delete ${mat.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (window.confirm(`Delete "${mat.title}" and its saved activities/attempts?`)) {
                        onDeleteMaterial(mat.id);
                      }
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>

                <div
                  className="stack-sm"
                  style={{ cursor: 'pointer', flex: 1 }}
                  onClick={() => onOpenMaterial(mat.id)}
                >
                  <h2 style={{ fontSize: '1.12rem', fontWeight: 750 }}>{mat.title}</h2>
                  <p className="text-xs text-muted">
                    {mat.topics.length} topics • {mat.wordCount.toLocaleString()} words • {mat.estimatedReadMinutes} min read
                    {mat.pageOrSlideCount ? ` • ${mat.pageOrSlideCount} pages/slides` : ''}
                  </p>
                  <p
                    className="text-sm text-secondary"
                    style={{
                      display: '-webkit-box',
                      WebkitLineClamp: 3,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'clip',
                    }}
                  >
                    {mat.summary}
                  </p>
                  <div className="chip-row" style={{ marginBlockStart: '0.2rem' }}>
                    {mat.tags.map((tag) => (
                      <span key={tag} className="badge badge-accent">{tag}</span>
                    ))}
                  </div>
                </div>

                <div
                  className="row-between text-xs text-muted"
                  style={{ paddingBlockStart: '0.65rem', borderBlockStart: '1px solid var(--border-subtle)' }}
                >
                  <span>
                    {matActs} activities {avgAcc !== null ? `• ${avgAcc}% avg` : ''}
                  </span>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() => onOpenMaterial(mat.id)}
                  >
                    Analyze & Study
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function MaterialDetailView({
  material,
  activities,
  attempts,
  onBack,
  onRenameTopic,
  onReanalyze,
  onReanalyzeWithAI,
  aiReanalyzing,
  aiConfigured,
  onOpenNotes,
  onQuickCreateActivity,
  onOpenCreateModal,
  onPlayActivity,
  onOpenAnalyticsForMaterial,
}: {
  material: StudyMaterial;
  activities: ActivitySet[];
  attempts: ActivityAttempt[];
  onBack: () => void;
  onRenameTopic: (topicId: string, newTitle: string) => void;
  onReanalyze: () => void;
  onReanalyzeWithAI: () => void;
  aiReanalyzing: boolean;
  aiConfigured: boolean;
  onOpenNotes: () => void;
  onQuickCreateActivity: (type: ActivityType, topicIds?: string[]) => void;
  onOpenCreateModal: (type: ActivityType, topicIds?: string[]) => void;
  onPlayActivity: (act: ActivitySet) => void;
  onOpenAnalyticsForMaterial: () => void;
}) {
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const matAnalytics = useMemo(
    () => computeAnalytics([material], activities, attempts, material.id),
    [material, activities, attempts]
  );

  const matActivities = useMemo(
    () => activities.filter((a) => a.materialId === material.id).sort((a, b) => b.createdAt - a.createdAt),
    [activities, material.id]
  );

  const topicColors = [
    'var(--topic-0)',
    'var(--topic-1)',
    'var(--topic-2)',
    'var(--topic-3)',
    'var(--topic-4)',
    'var(--topic-5)',
  ];

  // Detect old/fragmented scans OR dropped text (e.g. flattened DOCX tables where <55% words survived!)
  const totalSectionWords = Math.max(
    1,
    material.topics.reduce((sum, t) => sum + Math.max(1, t.wordCount), 0)
  );
  const looksFragmented = useMemo(() => {
    if (material.topics.length > 25) return true;
    if (material.wordCount >= 400 && totalSectionWords < material.wordCount * 0.5) return true;
    const seen = new Set<string>();
    for (const t of material.topics) {
      const k = t.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (seen.has(k)) return true;
      seen.add(k);
    }
    return false;
  }, [material.topics, material.wordCount, totalSectionWords]);
  const isChapterBased = material.topics.some((t) => /^chapter\s+\d+/i.test(t.title));

  return (
    <div className="stack-lg">
      {/* Header */}
      <div className="card card-hero stack">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
            <ArrowLeft size={16} aria-hidden="true" />
            Library
          </button>
          <div className="row-wrap">
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenNotes}>
              <BookOpen size={14} aria-hidden="true" />
              AI Study Notes{(material.figures?.length ?? 0) > 0 ? ` (${material.figures!.length} figs)` : ''}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onReanalyze} disabled={aiReanalyzing}>
              <RefreshCw size={14} aria-hidden="true" />
              Re-analyze Topics
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onReanalyzeWithAI}
              disabled={aiReanalyzing}
              title={aiConfigured ? 'Re-group into exact main topics using your configured AI provider' : 'Configure Gemini/OpenAI API key in Settings to enable AI topic grouping'}
            >
              <Sparkles size={14} className={aiConfigured ? 'text-accent' : undefined} aria-hidden="true" />
              {aiReanalyzing ? 'Analyzing with AI…' : 'AI Re-analyze'}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenAnalyticsForMaterial}>
              <BarChart3 size={15} aria-hidden="true" />
              Material Analytics
            </button>
          </div>
        </div>

        {looksFragmented ? (
          <div className="feedback-box feedback-info" style={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <span className="text-sm">
              <strong>Older scan detected:</strong> This file has {material.topics.length} fragmented or duplicate topics. Click Re-analyze to consolidate it cleanly into true chapters.
            </span>
            <button type="button" className="btn btn-primary btn-sm" onClick={onReanalyze}>
              <RefreshCw size={14} aria-hidden="true" />
              Fix Composition
            </button>
          </div>
        ) : null}

        <div className="stack-sm">
          <div className="row-wrap">
            <span className="badge badge-neutral" style={{ textTransform: 'uppercase' }}>
              {material.fileType}
            </span>
            <span className="badge badge-accent">
              {ACADEMIC_LEVEL_META[material.academicLevel ?? detectAcademicLevel(material)].label}
            </span>
            <span className="text-xs text-muted">
              {material.topics.length} {isChapterBased ? 'chapters' : 'topics'} detected • {material.wordCount.toLocaleString()} words •{' '}
              {material.topics.reduce((s, t) => s + t.definitions.length, 0)} key concepts
            </span>
          </div>
          <h1 className="page-title">{material.title}</h1>
          <p className="text-secondary" style={{ maxWidth: '72ch' }}>{material.summary}</p>
        </div>

        {/* Exact Proportional Topic Composition */}
        <div className="stack" style={{ gap: '0.75rem' }}>
          <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.4rem' }}>
            <span className="text-xs fw-700 text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Document Topic Composition ({material.topics.length} {isChapterBased ? 'Chapters' : 'Topics'} • 100%)
            </span>
            <span className="text-xs text-muted tabular">
              {totalSectionWords.toLocaleString()} analyzed words
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              inlineSize: '100%',
              blockSize: '1.05rem',
              borderRadius: 'var(--radius-pill)',
              overflow: 'clip',
              gap: '2px',
              background: 'var(--bg-surface-2)',
            }}
            role="img"
            aria-label="Proportional topic composition bar across the uploaded file"
          >
            {material.topics.map((t) => (
              <div
                key={t.id}
                title={`${t.title} — ${t.weightPct}% (${t.wordCount.toLocaleString()} words)`}
                style={{
                  flexGrow: Math.max(1, t.wordCount),
                  flexBasis: 0,
                  background: topicColors[t.colorIndex % topicColors.length],
                }}
              />
            ))}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
              gap: '0.55rem',
            }}
          >
            {material.topics.map((t) => {
              const color = topicColors[t.colorIndex % topicColors.length];
              return (
                <div
                  key={t.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.35rem',
                    padding: '0.65rem 0.8rem',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div className="row-between" style={{ gap: '0.5rem' }}>
                    <div className="row flex-1" style={{ gap: '0.45rem', minInlineSize: 0 }}>
                      <span
                        style={{
                          inlineSize: '0.65rem',
                          blockSize: '0.65rem',
                          borderRadius: '50%',
                          background: color,
                          flexShrink: 0,
                        }}
                      />
                      <span className="fw-600 text-xs truncate" title={t.title}>
                        {t.title}
                      </span>
                    </div>
                    <span className="fw-700 text-xs tabular" style={{ flexShrink: 0 }}>
                      {t.weightPct}%
                    </span>
                  </div>
                  <div className="progress-track" style={{ blockSize: '0.32rem' }}>
                    <div
                      className="progress-fill"
                      style={{
                        inlineSize: `${Math.max(3, (t.wordCount / totalSectionWords) * 100)}%`,
                        background: color,
                      }}
                    />
                  </div>
                  <div className="row-between text-xs text-muted">
                    <span className="tabular">{t.wordCount.toLocaleString()} words • {t.readingMinutes}m</span>
                    <span className="truncate" style={{ maxInlineSize: '9rem' }}>
                      {t.keywords[0] ?? ''}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Generate Any Activity Suite */}
      <section className="stack">
        <div className="section-head" style={{ marginBlockEnd: 0 }}>
          <h2 className="section-title">Generate Study Activity</h2>
          <span className="text-xs text-muted">Every activity created is auto-saved to Analytics</span>
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
            gap: '0.75rem',
          }}
        >
          {ALL_ACTIVITY_TYPES.map((type) => {
            const meta = ACTIVITY_META[type];
            return (
              <div key={type} className="card card-interactive stack" style={{ padding: '1rem', gap: '0.65rem' }}>
                <div className="row-between">
                  <div
                    className="icon-box icon-box-sm"
                    style={{
                      background: `color-mix(in oklab, ${meta.colorVar} 14%, transparent)`,
                      color: meta.colorVar,
                    }}
                  >
                    <ActivityIcon type={type} size={18} />
                  </div>
                  <span className="badge badge-neutral">{meta.badge}</span>
                </div>
                <div className="stack-sm" style={{ gap: '0.2rem', flex: 1 }}>
                  <h3 style={{ fontSize: '0.98rem', fontWeight: 700 }}>{meta.label}</h3>
                  <p className="text-xs text-secondary">{meta.description}</p>
                </div>
                <div className="row" style={{ gap: '0.4rem' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm flex-1"
                    onClick={() => onQuickCreateActivity(type)}
                  >
                    Start Now
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onOpenCreateModal(type)}
                    aria-label={`Customize ${meta.label}`}
                  >
                    Customize
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Topic-by-Topic Analysis */}
      <section className="stack">
        <h2 className="section-title">Detected Topics Analysis ({material.topics.length})</h2>
        <div className="stack">
          {material.topics.map((topic) => {
            const stat = matAnalytics.topicStats.find((s) => s.topicId === topic.id);
            const isEditing = editingTopicId === topic.id;
            return (
              <article key={topic.id} className="card stack">
                <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.6rem' }}>
                  <div className="flex-1 row" style={{ gap: '0.55rem', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        inlineSize: '0.75rem',
                        blockSize: '0.75rem',
                        borderRadius: '50%',
                        background: topicColors[topic.colorIndex % topicColors.length],
                        flexShrink: 0,
                      }}
                    />
                    {isEditing ? (
                      <form
                        className="row"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (draftTitle.trim()) onRenameTopic(topic.id, draftTitle.trim());
                          setEditingTopicId(null);
                        }}
                      >
                        <input
                          className="input"
                          style={{ minBlockSize: '2.1rem', paddingBlock: '0.2rem', maxInlineSize: '18rem' }}
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          autoFocus
                        />
                        <button type="submit" className="btn btn-primary btn-sm">Save</button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingTopicId(null)}>
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <>
                        <h3 style={{ fontSize: '1.1rem', fontWeight: 750 }}>{topic.title}</h3>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ inlineSize: '1.9rem', blockSize: '1.9rem' }}
                          aria-label={`Rename topic ${topic.title}`}
                          onClick={() => {
                            setDraftTitle(topic.title);
                            setEditingTopicId(topic.id);
                          }}
                        >
                          <Edit3 size={13} />
                        </button>
                      </>
                    )}
                  </div>

                  <div className="row-wrap">
                    <span className="badge badge-neutral">{topic.weightPct}% of file</span>
                    <span className="badge badge-neutral" style={{ textTransform: 'capitalize' }}>
                      {topic.difficulty}
                    </span>
                    <WeaknessBadge level={stat?.weaknessLevel ?? 'untested'} />
                  </div>
                </div>

                <p className="text-sm text-secondary" style={{ maxWidth: '76ch' }}>{topic.summary}</p>

                {stat && stat.accuracy !== null ? (
                  <div className="stack-sm" style={{ gap: '0.25rem' }}>
                    <div className="row-between text-xs">
                      <span className="text-muted">Topic Mastery</span>
                      <span className="fw-700 tabular">{stat.accuracy}% ({stat.correct}/{stat.total})</span>
                    </div>
                    <TopicAccuracyBar accuracy={stat.accuracy} weaknessLevel={stat.weaknessLevel} />
                  </div>
                ) : null}

                <div className="chip-row">
                  {topic.keywords.map((kw) => (
                    <span key={kw} className="badge badge-accent">{kw}</span>
                  ))}
                  <span className="text-xs text-muted" style={{ alignSelf: 'center', marginInlineStart: '0.35rem' }}>
                    {topic.definitions.length} definitions • {topic.facts.length} key facts •{' '}
                    <Clock size={12} style={{ display: 'inline', verticalAlign: '-2px' }} aria-hidden="true" />{' '}
                    {topic.readingMinutes}m read
                  </span>
                </div>

                <div className="row-wrap" style={{ paddingBlockStart: '0.5rem', borderBlockStart: '1px solid var(--border-subtle)' }}>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={() => onQuickCreateActivity('quiz', [topic.id])}
                  >
                    Quiz Topic
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onQuickCreateActivity('flashcards', [topic.id])}
                  >
                    Flashcards
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onQuickCreateActivity('true_false', [topic.id])}
                  >
                    True/False
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onQuickCreateActivity('fill_blank', [topic.id])}
                  >
                    Cloze
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Saved Activities for this Material */}
      {matActivities.length > 0 ? (
        <section className="card stack">
          <h2 className="section-title">Saved Activities for This File ({matActivities.length})</h2>
          <div className="stack-sm">
            {matActivities.map((act) => (
              <div
                key={act.id}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  padding: '0.75rem 0.9rem',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-surface-2)',
                }}
              >
                <div className="flex-1 stack-sm" style={{ gap: '0.2rem' }}>
                  <div className="row-wrap">
                    <ActivityBadge type={act.type} />
                    <span className="text-xs text-muted">{act.itemCount} items</span>
                  </div>
                  <span className="fw-600 text-sm">{act.title}</span>
                  <span className="text-xs text-secondary">
                    {act.attemptCount === 0
                      ? 'Not started yet'
                      : `Best ${act.bestAccuracy}% • ${act.attemptCount} completed run${act.attemptCount > 1 ? 's' : ''}`}
                  </span>
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onPlayActivity(act)}>
                  <Play size={14} aria-hidden="true" />
                  {act.attemptCount > 0 ? 'Retry' : 'Start'}
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

export function ActivitiesView({
  materials,
  activities,
  attempts,
  onOpenCreateModal,
  onPlayActivity,
  onDeleteActivity,
  onInspectAttempt,
  onDrillWeak,
}: {
  materials: StudyMaterial[];
  activities: ActivitySet[];
  attempts: ActivityAttempt[];
  onOpenCreateModal: (materialId?: string, type?: ActivityType) => void;
  onPlayActivity: (act: ActivitySet) => void;
  onDeleteActivity: (id: string) => void;
  onInspectAttempt: (att: ActivityAttempt) => void;
  onDrillWeak: () => void;
}) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<ActivityType | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'not_started' | 'completed'>('all');

  const filtered = useMemo(() => {
    return [...activities]
      .filter((a) => {
        if (typeFilter !== 'all' && a.type !== typeFilter) return false;
        if (statusFilter === 'not_started' && a.attemptCount > 0) return false;
        if (statusFilter === 'completed' && a.attemptCount === 0) return false;
        const q = query.trim().toLowerCase();
        if (q && !a.title.toLowerCase().includes(q) && !a.materialTitle.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [activities, query, typeFilter, statusFilter]);

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Saved Activities</h1>
          <p className="page-subtitle">
            Every quiz, flashcard deck, matching game, and study guide you create is saved here and tracked in Analytics.
          </p>
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-secondary" onClick={onDrillWeak} disabled={materials.length === 0}>
            <Target size={16} aria-hidden="true" />
            Weak-Spot Drill
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onOpenCreateModal(materials[0]?.id, 'quiz')}
            disabled={materials.length === 0}
          >
            <Plus size={16} aria-hidden="true" />
            Create Activity
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="row-wrap" style={{ gap: '0.65rem' }}>
        <input
          className="input"
          type="search"
          placeholder="Search activities..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ maxInlineSize: '18rem' }}
        />
        <select
          className="select"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as ActivityType | 'all')}
          style={{ maxInlineSize: '13rem' }}
          aria-label="Filter by activity type"
        >
          <option value="all">All Formats</option>
          {ALL_ACTIVITY_TYPES.map((t) => (
            <option key={t} value={t}>{ACTIVITY_META[t].shortLabel}</option>
          ))}
        </select>
        <select
          className="select"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'not_started' | 'completed')}
          style={{ maxInlineSize: '12rem' }}
          aria-label="Filter by status"
        >
          <option value="all">All Statuses</option>
          <option value="not_started">Not Started</option>
          <option value="completed">Completed</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <BookOpen size={32} className="text-muted" aria-hidden="true" />
          <h2 style={{ fontSize: '1.1rem' }}>
            {activities.length === 0 ? 'No activities created yet' : 'No activities match your filters'}
          </h2>
          <p className="text-sm text-secondary">
            {materials.length === 0
              ? 'Upload a file or load sample packs first.'
              : 'Create a quiz, flashcard deck, or matching game to start studying.'}
          </p>
        </div>
      ) : (
        <div className="grid-cards">
          {filtered.map((act) => {
            const lastAttempt = attempts
              .filter((a) => a.activityId === act.id)
              .sort((a, b) => b.completedAt - a.completedAt)[0];
            return (
              <article key={act.id} className="card stack">
                <div className="row-between">
                  <div className="row-wrap">
                    <ActivityBadge type={act.type} />
                    {act.origin === 'weak_spot_drill' ? (
                      <span className="badge badge-critical">Weak Drill</span>
                    ) : act.origin === 'missed_items' ? (
                      <span className="badge badge-needs_work">Missed Review</span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ inlineSize: '2rem', blockSize: '2rem' }}
                    aria-label={`Delete ${act.title}`}
                    onClick={() => {
                      if (window.confirm(`Delete "${act.title}"? Past attempts will remain in Analytics.`)) {
                        onDeleteActivity(act.id);
                      }
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>

                <div className="stack-sm" style={{ flex: 1, gap: '0.25rem' }}>
                  <h3 style={{ fontSize: '1rem', fontWeight: 750 }}>{act.title}</h3>
                  <p className="text-xs text-muted">
                    {act.materialTitle} • {act.itemCount} items • {act.topicIds.length} topic{act.topicIds.length === 1 ? '' : 's'}
                  </p>
                  <p className="text-xs text-secondary">
                    Created {timeAgo(act.createdAt)} •{' '}
                    {act.attemptCount === 0
                      ? 'Not attempted yet'
                      : `Completed ${act.attemptCount}× • Best ${act.bestAccuracy}%`}
                    {lastAttempt ? ` • ${formatDuration(lastAttempt.durationMs)}` : ''}
                  </p>
                </div>

                <div className="row" style={{ gap: '0.5rem' }}>
                  <button type="button" className="btn btn-primary btn-sm flex-1" onClick={() => onPlayActivity(act)}>
                    <Play size={14} aria-hidden="true" />
                    {act.attemptCount > 0 ? 'Play Again' : 'Start'}
                  </button>
                  {lastAttempt ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onInspectAttempt(lastAttempt)}
                    >
                      Report
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
