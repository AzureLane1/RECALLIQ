import { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Layers,
  RotateCcw,
  Target,
  TrendingUp,
  Trophy,
  XCircle,
} from 'lucide-react';
import type { ActivityAttempt, ItemResult } from '../types';
import { formatDuration } from '../lib/analytics';
import { AccuracyRing, TopicAccuracyBar } from './Charts';
import { ActivityBadge, WeaknessBadge } from './Icons';

export function EndReportView({
  attempt,
  onRetry,
  onDrillWeakTopics,
  onCreateMissedFlashcards,
  onOpenAnalytics,
  onBackToMaterial,
}: {
  attempt: ActivityAttempt;
  onRetry: () => void;
  onDrillWeakTopics: (topicIds: string[]) => void;
  onCreateMissedFlashcards: (missed: ItemResult[]) => void;
  onOpenAnalytics: () => void;
  onBackToMaterial: () => void;
}) {
  const [filter, setFilter] = useState<'all' | 'missed' | 'correct'>('all');

  const weakTopics = attempt.topicBreakdown.filter((t) => t.accuracy < 75);
  const strongTopics = attempt.topicBreakdown.filter((t) => t.accuracy >= 75);
  const missedItems = attempt.itemResults.filter((r) => !r.isCorrect);
  const delta =
    typeof attempt.previousBestAccuracy === 'number'
      ? attempt.accuracy - attempt.previousBestAccuracy
      : null;

  const filteredResults = attempt.itemResults.filter((r) => {
    if (filter === 'missed') return !r.isCorrect;
    if (filter === 'correct') return r.isCorrect;
    return true;
  });

  const headline =
    attempt.accuracy >= 90
      ? 'Outstanding mastery!'
      : attempt.accuracy >= 75
        ? 'Solid progress — almost mastered!'
        : attempt.accuracy >= 50
          ? 'Good effort — target your weak spots below'
          : 'Great diagnostic — now you know exactly what to focus on';

  return (
    <div className="stack-lg">
      {/* Hero Summary */}
      <section className="card card-hero">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '1.5rem',
          }}
        >
          <AccuracyRing
            value={attempt.accuracy}
            size={132}
            stroke={12}
            sublabel="Accuracy"
          />

          <div className="flex-1 stack-sm">
            <div className="row-wrap">
              <ActivityBadge type={attempt.type} />
              <span className="badge badge-accent">
                <Trophy size={12} aria-hidden="true" />
                +{attempt.xpEarned} XP saved
              </span>
              {delta !== null ? (
                <span className={`badge ${delta >= 0 ? 'badge-mastered' : 'badge-needs_work'}`}>
                  <TrendingUp size={12} aria-hidden="true" />
                  {delta >= 0 ? `+${delta}%` : `${delta}%`} vs best
                </span>
              ) : null}
            </div>
            <h1 style={{ fontSize: 'clamp(1.35rem, 1.1rem + 0.9vw, 1.85rem)', fontWeight: 800 }}>
              {headline}
            </h1>
            <p className="text-secondary text-sm">
              {attempt.activityTitle} • Saved automatically to your Analytics history
            </p>
            <div className="row-wrap" style={{ marginBlockStart: '0.35rem', gap: '1rem' }}>
              <span className="text-sm fw-600 tabular">
                Score: {attempt.score} / {attempt.total}
              </span>
              <span className="text-sm text-secondary row" style={{ gap: '0.3rem' }}>
                <Clock size={14} aria-hidden="true" />
                {formatDuration(attempt.durationMs)}
              </span>
              <span className="text-sm text-secondary">
                {weakTopics.length} weak topic{weakTopics.length === 1 ? '' : 's'} detected
              </span>
            </div>
          </div>
        </div>

        {/* Action CTAs */}
        <div className="row-wrap" style={{ marginBlockStart: '1.25rem', gap: '0.6rem' }}>
          {weakTopics.length > 0 ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onDrillWeakTopics(weakTopics.map((t) => t.topicId))}
            >
              <Target size={16} aria-hidden="true" />
              Drill Weak Topics ({weakTopics.length})
            </button>
          ) : null}
          {missedItems.length > 0 ? (
            <button
              type="button"
              className="btn btn-soft"
              onClick={() => onCreateMissedFlashcards(missedItems)}
            >
              <Layers size={16} aria-hidden="true" />
              Flashcards from Missed ({missedItems.length})
            </button>
          ) : null}
          <button type="button" className="btn btn-secondary" onClick={onRetry}>
            <RotateCcw size={16} aria-hidden="true" />
            Retry Activity
          </button>
          <button type="button" className="btn btn-secondary" onClick={onOpenAnalytics}>
            <BarChart3 size={16} aria-hidden="true" />
            Full Analytics
          </button>
          <button type="button" className="btn btn-ghost" onClick={onBackToMaterial}>
            Back to Material
          </button>
        </div>
      </section>

      {/* Diagnostic Topic Breakdown */}
      <div className="grid-2">
        <section className="card stack">
          <div className="section-head" style={{ marginBlockEnd: '0.2rem' }}>
            <h2 className="section-title row" style={{ gap: '0.45rem' }}>
              <AlertTriangle size={18} className="text-rose" aria-hidden="true" />
              Where You’re Lacking
            </h2>
            <span className="badge badge-critical">{weakTopics.length} flagged</span>
          </div>

          {weakTopics.length === 0 ? (
            <div className="feedback-box feedback-ok">
              <CheckCircle2 size={18} className="text-emerald" style={{ flexShrink: 0 }} aria-hidden="true" />
              <span className="text-sm">
                No weak topics in this session! You scored 75% or higher on every topic tested.
              </span>
            </div>
          ) : (
            <div className="stack">
              {weakTopics.map((t) => (
                <div
                  key={t.topicId}
                  style={{
                    padding: '0.85rem',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-surface-2)',
                    border: '1px solid var(--border-subtle)',
                  }}
                  className="stack-sm"
                >
                  <div className="row-between" style={{ flexWrap: 'wrap' }}>
                    <span className="fw-700 text-sm">{t.topicTitle}</span>
                    <div className="row" style={{ gap: '0.4rem' }}>
                      <span className="text-sm fw-700 tabular">{t.accuracy}%</span>
                      <WeaknessBadge level={t.weaknessLevel} />
                    </div>
                  </div>
                  <TopicAccuracyBar accuracy={t.accuracy} weaknessLevel={t.weaknessLevel} />
                  <div className="row-between text-xs text-muted">
                    <span>{t.correct} / {t.total} correct</span>
                    <button
                      type="button"
                      className="fw-600 text-accent"
                      style={{ fontSize: '0.78rem' }}
                      onClick={() => onDrillWeakTopics([t.topicId])}
                    >
                      Practice this topic →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card stack">
          <div className="section-head" style={{ marginBlockEnd: '0.2rem' }}>
            <h2 className="section-title row" style={{ gap: '0.45rem' }}>
              <CheckCircle2 size={18} className="text-emerald" aria-hidden="true" />
              Strong Topics
            </h2>
            <span className="badge badge-mastered">{strongTopics.length} solid</span>
          </div>

          {strongTopics.length === 0 ? (
            <div className="feedback-box feedback-info">
              <span className="text-sm text-secondary">
                Keep practicing — review the explanations below and try a targeted drill to push topics above 75%.
              </span>
            </div>
          ) : (
            <div className="stack">
              {strongTopics.map((t) => (
                <div
                  key={t.topicId}
                  style={{
                    padding: '0.85rem',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-surface-2)',
                    border: '1px solid var(--border-subtle)',
                  }}
                  className="stack-sm"
                >
                  <div className="row-between" style={{ flexWrap: 'wrap' }}>
                    <span className="fw-700 text-sm">{t.topicTitle}</span>
                    <div className="row" style={{ gap: '0.4rem' }}>
                      <span className="text-sm fw-700 tabular">{t.accuracy}%</span>
                      <WeaknessBadge level={t.weaknessLevel} />
                    </div>
                  </div>
                  <TopicAccuracyBar accuracy={t.accuracy} weaknessLevel={t.weaknessLevel} />
                  <span className="text-xs text-muted">{t.correct} / {t.total} correct</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Question-by-Question Review */}
      <section className="card stack">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
          <h2 className="section-title">Answer Review ({attempt.itemResults.length})</h2>
          <div className="tab-bar" role="tablist" aria-label="Filter answers">
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              className={`tab-btn ${filter === 'all' ? 'is-active' : ''}`}
              onClick={() => setFilter('all')}
            >
              All ({attempt.itemResults.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'missed'}
              className={`tab-btn ${filter === 'missed' ? 'is-active' : ''}`}
              onClick={() => setFilter('missed')}
            >
              Missed ({missedItems.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'correct'}
              className={`tab-btn ${filter === 'correct' ? 'is-active' : ''}`}
              onClick={() => setFilter('correct')}
            >
              Correct ({attempt.itemResults.length - missedItems.length})
            </button>
          </div>
        </div>

        <div className="stack-sm">
          {filteredResults.length === 0 ? (
            <p className="text-sm text-muted" style={{ paddingBlock: '1rem', textAlign: 'center' }}>
              No items match this filter.
            </p>
          ) : (
            filteredResults.map((r, i) => (
              <div
                key={`${r.itemId}-${i}`}
                style={{
                  padding: '0.95rem 1rem',
                  borderRadius: 'var(--radius-md)',
                  border: `1px solid ${r.isCorrect ? 'color-mix(in oklab, var(--color-emerald) 26%, var(--border-subtle))' : 'color-mix(in oklab, var(--color-rose) 30%, var(--border-subtle))'}`,
                  background: 'var(--bg-surface)',
                }}
                className="stack-sm"
              >
                <div className="row-between" style={{ flexWrap: 'wrap' }}>
                  <div className="row" style={{ gap: '0.45rem' }}>
                    {r.isCorrect ? (
                      <CheckCircle2 size={17} className="text-emerald" aria-hidden="true" />
                    ) : (
                      <XCircle size={17} className="text-rose" aria-hidden="true" />
                    )}
                    <span className="badge badge-neutral">{r.topicTitle}</span>
                  </div>
                  <span className={`badge ${r.isCorrect ? 'badge-mastered' : 'badge-critical'}`}>
                    {r.isCorrect ? 'Correct' : 'Missed'}
                  </span>
                </div>
                <p className="fw-600 text-sm" style={{ whiteSpace: 'pre-line' }}>{r.prompt}</p>
                <div className="row-wrap text-sm" style={{ gap: '1rem' }}>
                  <span className="text-secondary">
                    <strong>Your answer:</strong> {r.userAnswer}
                  </span>
                  {!r.isCorrect ? (
                    <span className="text-emerald">
                      <strong>Correct:</strong> {r.correctAnswer}
                    </span>
                  ) : null}
                </div>
                {r.explanation ? (
                  <p className="text-xs text-muted">{r.explanation}</p>
                ) : null}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
