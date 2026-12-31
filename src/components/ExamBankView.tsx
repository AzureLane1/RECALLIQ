import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Database,
  Globe2,
  Play,
  Search,
  Shuffle,
} from 'lucide-react';
import type { ActivitySet, ExamBankItem, ExamBankMeta } from '../types';
import {
  browseExamBank,
  buildActivityFromExamBank,
  drawExamBankQuestions,
  fetchExamBankMeta,
} from '../lib/examBank';

const LEVEL_TABS = [
  { id: 'all', label: 'All Levels' },
  { id: 'elementary', label: 'Elementary (DepEd)' },
  { id: 'high_school', label: 'Junior High' },
  { id: 'college', label: 'College / Board' },
  { id: 'medical_school', label: 'Med School (PLE-style)' },
];

export function ExamBankView({
  onStartExam,
  onNotify,
}: {
  onStartExam: (activity: ActivitySet) => void;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}) {
  const [meta, setMeta] = useState<ExamBankMeta | null>(null);
  const [level, setLevel] = useState('all');
  const [region, setRegion] = useState('all');
  const [subject, setSubject] = useState('all');
  const [count, setCount] = useState(10);
  const [timerMinutes, setTimerMinutes] = useState(0);
  const [search, setSearch] = useState('');

  const [browseTotal, setBrowseTotal] = useState(0);
  const [browseItems, setBrowseItems] = useState<ExamBankItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    let active = true;
    fetchExamBankMeta()
      .then((m) => {
        if (active) setMeta(m);
      })
      .catch(() => {
        if (active) onNotify('Could not load Exam Bank metadata.', 'err');
      });
    return () => {
      active = false;
    };
  }, [onNotify]);

  useEffect(() => {
    let active = true;
    browseExamBank({ level, region, subject, search, limit: 15, offset: 0 })
      .then((res) => {
        if (!active) return;
        setBrowseTotal(res.total);
        setBrowseItems(res.items);
      })
      .catch(() => {
        if (active) setBrowseItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [level, region, subject, search]);

  const availableSubjects = useMemo(() => {
    return meta?.subjects ?? [];
  }, [meta]);

  const handleStart = async () => {
    setStarting(true);
    try {
      const drawn = await drawExamBankQuestions({ level, region, subject, count });
      if (drawn.items.length === 0) {
        onNotify('No questions match those filters. Try widening the filter.', 'err');
        return;
      }
      const act = buildActivityFromExamBank(drawn.items, {
        level,
        region,
        subject,
        timerMinutes: timerMinutes > 0 ? timerMinutes : undefined,
      });
      onStartExam(act);
      onNotify(`Started ${act.itemCount}-question real exam — saved to Analytics!`, 'ok');
    } catch {
      onNotify('Failed to draw questions.', 'err');
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="stack-lg">
      {/* Header Hero */}
      <section className="card card-hero stack">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '1rem' }}>
          <div className="stack-sm flex-1">
            <span className="badge badge-accent" style={{ alignSelf: 'flex-start' }}>
              <Award size={12} aria-hidden="true" />
              Real Human-Written Exam Bank
            </span>
            <h1 className="page-title">
              {meta ? `${meta.totalQuestions.toLocaleString()} Real Exam Questions` : 'Real Exam Question Bank'}
            </h1>
            <p className="page-subtitle">
              Curated open-licensed Philippine DepEd periodical exams, LTO professional items, Asian medical board exams (MedMCQA), clinical vignettes (MedQA), and standardized science/college exams — zero AI-generated questions.
            </p>
          </div>
        </div>

        {meta ? (
          <div className="grid-kpi">
            <div className="kpi-card">
              <div className="kpi-top"><span>Philippines Exams</span><Globe2 size={15} aria-hidden="true" /></div>
              <span className="kpi-value tabular">{(meta.byRegion['Philippines'] ?? 0).toLocaleString()}</span>
              <span className="kpi-foot">DepEd & LTO open exams</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top"><span>Med School (PLE-style)</span><Award size={15} aria-hidden="true" /></div>
              <span className="kpi-value tabular">{(meta.byLevel['medical_school'] ?? 0).toLocaleString()}</span>
              <span className="kpi-foot">MedMCQA + clinical vignettes</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top"><span>College / Board</span><Database size={15} aria-hidden="true" /></div>
              <span className="kpi-value tabular">{(meta.byLevel['college'] ?? 0).toLocaleString()}</span>
              <span className="kpi-foot">STEM, CS, Econ, Anatomy</span>
            </div>
            <div className="kpi-card">
              <div className="kpi-top"><span>JHS + Elementary</span><CheckCircle2 size={15} aria-hidden="true" /></div>
              <span className="kpi-value tabular">
                {((meta.byLevel['high_school'] ?? 0) + (meta.byLevel['elementary'] ?? 0)).toLocaleString()}
              </span>
              <span className="kpi-foot">Grades 1–10 exams</span>
            </div>
          </div>
        ) : null}
      </section>

      {/* Configure & Launch Practice Exam */}
      <section className="card stack">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
          <h2 className="section-title">Build Random Practice Exam</h2>
          <span className="badge badge-neutral tabular">
            {browseTotal.toLocaleString()} matching questions
          </span>
        </div>

        {/* Level Chips */}
        <div className="chip-row">
          {LEVEL_TABS.map((t) => {
            const active = level === t.id;
            const cnt = t.id === 'all' ? meta?.totalQuestions : meta?.byLevel[t.id];
            return (
              <button
                key={t.id}
                type="button"
                className={`chip-toggle ${active ? 'is-selected' : ''}`}
                onClick={() => {
                  setLevel(t.id);
                  setSubject('all');
                }}
              >
                <span>{t.label}</span>
                {typeof cnt === 'number' ? <span className="text-xs text-muted tabular">{cnt}</span> : null}
              </button>
            );
          })}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '0.75rem',
          }}
        >
          <div className="field">
            <label className="field-label" htmlFor="eb-region">Region / Benchmark</label>
            <select
              id="eb-region"
              className="select"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
            >
              <option value="all">All Sources</option>
              <option value="Philippines">Philippines Only (DepEd / LTO)</option>
              <option value="Asian Board Benchmark">Asian Medical Boards (MedMCQA)</option>
              <option value="Global Benchmark">Global Benchmarks (MedQA / MMLU / ARC)</option>
            </select>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="eb-subject">Subject</label>
            <select
              id="eb-subject"
              className="select"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            >
              <option value="all">All Subjects (Random Mix)</option>
              {availableSubjects.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name} ({s.count})
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="eb-count">Questions</label>
            <select
              id="eb-count"
              className="select"
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
            >
              <option value={5}>5 items (Quick)</option>
              <option value={10}>10 items (Standard)</option>
              <option value={15}>15 items (Drill)</option>
              <option value={20}>20 items (Mock Quiz)</option>
              <option value={30}>30 items (Board Prep)</option>
            </select>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="eb-timer">Timer</label>
            <select
              id="eb-timer"
              className="select"
              value={timerMinutes}
              onChange={(e) => setTimerMinutes(Number(e.target.value))}
            >
              <option value={0}>Untimed</option>
              <option value={5}>5 minutes</option>
              <option value={10}>10 minutes</option>
              <option value={20}>20 minutes</option>
              <option value={30}>30 minutes</option>
            </select>
          </div>
        </div>

        <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={starting || browseTotal === 0}
            onClick={() => void handleStart()}
          >
            <Shuffle size={17} aria-hidden="true" />
            <Play size={15} aria-hidden="true" />
            {starting ? 'Preparing Random Draw…' : `Start ${Math.min(count, browseTotal || count)}-Question Exam`}
          </button>
        </div>
      </section>

      {/* Browse Real Questions */}
      <section className="card stack">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
          <h2 className="section-title">Preview Dataset Questions</h2>
          <div style={{ position: 'relative', inlineSize: 'min(100%, 20rem)' }}>
            <Search
              size={15}
              className="text-muted"
              style={{ position: 'absolute', insetInlineStart: '0.8rem', insetBlockStart: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
              aria-hidden="true"
            />
            <input
              className="input"
              type="search"
              placeholder="Search questions or subjects..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ paddingInlineStart: '2.3rem', minBlockSize: '2.3rem' }}
            />
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-muted">Loading real exam items…</p>
        ) : browseItems.length === 0 ? (
          <p className="text-sm text-muted">No questions match this filter.</p>
        ) : (
          <div className="stack-sm">
            {browseItems.map((q) => (
              <details key={q.id} className="notes-details">
                <summary style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', listStyle: 'none' }}>
                  <div className="row-wrap">
                    <span className={`badge ${q.region === 'Philippines' ? 'badge-mastered' : 'badge-neutral'}`}>
                      {q.region}
                    </span>
                    <span className="badge badge-accent">{q.subject}</span>
                    <span className="text-xs text-muted">{q.license}</span>
                  </div>
                  <span style={{ fontSize: '0.92rem', lineHeight: 1.45, marginBlockStart: '0.2rem' }}>
                    {q.prompt}
                  </span>
                </summary>
                <div className="stack-sm" style={{ marginBlockStart: '0.65rem', paddingBlockStart: '0.6rem', borderBlockStart: '1px solid var(--border-subtle)' }}>
                  <ul style={{ margin: 0, paddingInlineStart: '1.2rem', display: 'grid', gap: '0.25rem' }}>
                    {q.options.map((opt, idx) => (
                      <li
                        key={idx}
                        className="text-sm"
                        style={{
                          fontWeight: idx === q.correctIndex ? 700 : 400,
                          color: idx === q.correctIndex ? 'var(--color-emerald)' : 'var(--text-secondary)',
                        }}
                      >
                        {opt} {idx === q.correctIndex ? '✓' : ''}
                      </li>
                    ))}
                  </ul>
                  {q.explanation ? (
                    <p className="text-xs text-muted">{q.explanation}</p>
                  ) : null}
                  <p className="text-xs text-muted">Source: {q.source} ({q.sourceDataset})</p>
                </div>
              </details>
            ))}
            {browseTotal > browseItems.length ? (
              <p className="text-xs text-muted" style={{ textAlign: 'center', paddingBlockStart: '0.4rem' }}>
                Showing first {browseItems.length} of {browseTotal.toLocaleString()} matching questions. Start a random exam to pull from the full pool.
              </p>
            ) : null}
          </div>
        )}
      </section>

      {/* Transparent Attribution & Licenses */}
      {meta ? (
        <section className="card stack-sm">
          <details className="notes-details">
            <summary>Dataset Sources & Open Licenses ({meta.attribution.length} repositories)</summary>
            <div className="table-wrap" style={{ marginBlockStart: '0.75rem' }}>
              <table className="sp-table">
                <thead>
                  <tr>
                    <th>Dataset</th>
                    <th>License</th>
                    <th>Description</th>
                  </tr>
                </thead>
                <tbody>
                  {meta.attribution.map((a) => (
                    <tr key={a.dataset}>
                      <td><code className="text-xs">{a.dataset}</code></td>
                      <td><span className="badge badge-neutral">{a.license}</span></td>
                      <td className="text-xs text-secondary">{a.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>
      ) : null}
    </div>
  );
}
