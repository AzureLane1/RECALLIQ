import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  HelpCircle,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Volume2,
  XCircle,
} from 'lucide-react';
import type {
  ActivitySet,
  AppSettings,
  FillBlankItem,
  FlashcardItem,
  ItemResult,
  MatchingItem,
  QuizQuestion,
  ShortAnswerItem,
  StudyGuideSection,
  TrueFalseItem,
} from '../types';
import {
  ACTIVITY_META,
  evaluateShortAnswer,
  isCloseTextMatch,
} from '../lib/activityGenerator';
import { ActivityBadge } from './Icons';

function formatClock(seconds: number): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function ActivityPlayer({
  activity,
  settings,
  reviewedTopicIds,
  onToggleTopicReviewed,
  onComplete,
  onExit,
  onSrsRate,
  onLaunchTopicQuiz,
}: {
  activity: ActivitySet;
  settings: AppSettings;
  reviewedTopicIds: string[];
  onToggleTopicReviewed: (topicId: string) => void;
  onComplete: (results: ItemResult[], startedAt: number) => void;
  onExit: () => void;
  onSrsRate: (itemKey: string, rating: 'again' | 'hard' | 'good' | 'easy') => void;
  onLaunchTopicQuiz: (topicId: string) => void;
}) {
  const startedAtRef = useRef<number>(0);
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<ItemResult[]>([]);
  const [showHint, setShowHint] = useState(false);

  // Per-question transient state
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [tfChoice, setTfChoice] = useState<boolean | null>(null);
  const [textInput, setTextInput] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [isFlipped, setIsFlipped] = useState(false);
  const [shortEval, setShortEval] = useState<{
    score: number;
    hitKeywords: string[];
    missedKeywords: string[];
    isCorrect: boolean;
  } | null>(null);

  // Matching game state (initialized lazily; component is keyed per run in App.tsx)
  const matchingItems = useMemo(
    () => (activity.type === 'matching' ? (activity.items as MatchingItem[]) : []),
    [activity]
  );
  const [shuffledDefs] = useState<MatchingItem[]>(() => {
    if (activity.type !== 'matching') return [];
    const copy = [...(activity.items as MatchingItem[])];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  });
  const [selectedTermId, setSelectedTermId] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [errorPair, setErrorPair] = useState<{ termId: string; defId: string } | null>(null);
  const [mistakeCounts, setMistakeCounts] = useState<Record<string, number>>({});
  const [matchStreak, setMatchStreak] = useState(0);

  // Optional countdown timer
  const totalTimerSec = activity.timerMinutes ? activity.timerMinutes * 60 : 0;
  const [remainingSec, setRemainingSec] = useState(totalTimerSec);

  useEffect(() => {
    startedAtRef.current = Date.now();
  }, []);

  const finishWith = useCallback(
    (finalResults: ItemResult[]) => {
      onComplete(finalResults, startedAtRef.current);
    },
    [onComplete]
  );

  // Timer tick
  useEffect(() => {
    if (totalTimerSec <= 0 || activity.type === 'study_guide') return;
    const id = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [totalTimerSec, activity.type]);

  // Auto-submit when timer expires
  useEffect(() => {
    if (totalTimerSec > 0 && remainingSec === 0 && results.length < activity.items.length) {
      const remaining: ItemResult[] = [];
      for (let i = results.length; i < activity.items.length; i++) {
        const it = activity.items[i];
        if (it.kind === 'quiz') {
          remaining.push({
            itemId: it.id,
            topicId: it.topicId,
            topicTitle: it.topicTitle,
            prompt: it.prompt,
            userAnswer: '(Timed out)',
            correctAnswer: it.options[it.correctIndex],
            isCorrect: false,
            explanation: it.explanation,
            sourceTerm: it.sourceTerm,
          });
        } else if (it.kind === 'true_false') {
          remaining.push({
            itemId: it.id,
            topicId: it.topicId,
            topicTitle: it.topicTitle,
            prompt: it.statement,
            userAnswer: '(Timed out)',
            correctAnswer: it.isTrue ? 'True' : 'False',
            isCorrect: false,
            explanation: it.explanation,
            sourceTerm: it.sourceTerm,
          });
        } else if (it.kind === 'fill_blank') {
          remaining.push({
            itemId: it.id,
            topicId: it.topicId,
            topicTitle: it.topicTitle,
            prompt: it.sentenceWithBlank,
            userAnswer: '(Timed out)',
            correctAnswer: it.answer,
            isCorrect: false,
            explanation: it.explanation,
            sourceTerm: it.sourceTerm,
          });
        }
      }
      finishWith([...results, ...remaining]);
    }
  }, [totalTimerSec, remainingSec, results, activity.items, finishWith]);

  const speakText = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.96;
    window.speechSynthesis.speak(utter);
  };

  const items = activity.items;
  const currentItem = items[index];
  const progressPct =
    activity.type === 'matching'
      ? Math.round((matchedIds.length / Math.max(1, matchingItems.length)) * 100)
      : Math.round(((submitted ? index + 1 : index) / Math.max(1, items.length)) * 100);

  const resetForNext = (nextResults: ItemResult[]) => {
    if (index + 1 >= items.length) {
      finishWith(nextResults);
      return;
    }
    setIndex((i) => i + 1);
    setShowHint(false);
    setSelectedOption(null);
    setTfChoice(null);
    setTextInput('');
    setSubmitted(false);
    setIsFlipped(false);
    setShortEval(null);
  };

  const handleQuizPick = (optIdx: number) => {
    if (submitted || currentItem?.kind !== 'quiz') return;
    const q = currentItem as QuizQuestion;
    const isCorrect = optIdx === q.correctIndex;
    setSelectedOption(optIdx);
    setSubmitted(true);
    const res: ItemResult = {
      itemId: q.id,
      topicId: q.topicId,
      topicTitle: q.topicTitle,
      prompt: q.prompt,
      userAnswer: q.options[optIdx],
      correctAnswer: q.options[q.correctIndex],
      isCorrect,
      explanation: q.explanation,
      sourceTerm: q.sourceTerm,
    };
    setResults((prev) => [...prev, res]);
  };

  const handleTrueFalsePick = (choice: boolean) => {
    if (submitted || currentItem?.kind !== 'true_false') return;
    const item = currentItem as TrueFalseItem;
    const isCorrect = choice === item.isTrue;
    setTfChoice(choice);
    setSubmitted(true);
    const res: ItemResult = {
      itemId: item.id,
      topicId: item.topicId,
      topicTitle: item.topicTitle,
      prompt: item.statement,
      userAnswer: choice ? 'True' : 'False',
      correctAnswer: item.isTrue ? 'True' : 'False',
      isCorrect,
      explanation: item.correction ? `${item.explanation} Correct: ${item.correction}` : item.explanation,
      sourceTerm: item.sourceTerm,
    };
    setResults((prev) => [...prev, res]);
  };

  const handleFillSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitted || currentItem?.kind !== 'fill_blank') return;
    const item = currentItem as FillBlankItem;
    const ok = isCloseTextMatch(textInput, [item.answer, ...item.acceptableAnswers]);
    setSubmitted(true);
    const res: ItemResult = {
      itemId: item.id,
      topicId: item.topicId,
      topicTitle: item.topicTitle,
      prompt: item.sentenceWithBlank,
      userAnswer: textInput.trim() || '(Blank)',
      correctAnswer: item.answer,
      isCorrect: ok,
      explanation: item.explanation,
      sourceTerm: item.sourceTerm,
    };
    setResults((prev) => [...prev, res]);
  };

  const handleFlashcardRate = (rating: 'again' | 'hard' | 'good' | 'easy') => {
    if (currentItem?.kind !== 'flashcards') return;
    const card = currentItem as FlashcardItem;
    const partial = rating === 'again' ? 0 : rating === 'hard' ? 0.5 : rating === 'good' ? 0.85 : 1;
    const isCorrect = rating === 'good' || rating === 'easy';
    const itemKey = `${activity.materialId}::${(card.sourceTerm || card.front).toLowerCase()}`;
    onSrsRate(itemKey, rating);

    const res: ItemResult = {
      itemId: card.id,
      topicId: card.topicId,
      topicTitle: card.topicTitle,
      prompt: card.front,
      userAnswer: `Self-rated: ${rating.charAt(0).toUpperCase() + rating.slice(1)}`,
      correctAnswer: card.back,
      isCorrect,
      partialScore: partial,
      rating,
      explanation: card.example ?? card.back,
      sourceTerm: card.sourceTerm,
    };
    const updated = [...results, res];
    setResults(updated);
    resetForNext(updated);
  };

  const handleShortAnswerCheck = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitted || currentItem?.kind !== 'short_answer') return;
    const item = currentItem as ShortAnswerItem;
    const evaluated = evaluateShortAnswer(textInput, item.requiredKeywords);
    setShortEval(evaluated);
    setSubmitted(true);
    const res: ItemResult = {
      itemId: item.id,
      topicId: item.topicId,
      topicTitle: item.topicTitle,
      prompt: item.prompt,
      userAnswer: textInput.trim() || '(No answer)',
      correctAnswer: item.referenceAnswer,
      isCorrect: evaluated.isCorrect,
      partialScore: evaluated.score,
      explanation: item.explanation,
      sourceTerm: item.sourceTerm,
    };
    setResults((prev) => [...prev, res]);
  };

  const overrideLastShortGrade = (newScore: number, isCorrect: boolean) => {
    setResults((prev) => {
      if (prev.length === 0) return prev;
      const copy = [...prev];
      copy[copy.length - 1] = {
        ...copy[copy.length - 1],
        partialScore: newScore,
        isCorrect,
      };
      return copy;
    });
    setShortEval((prev) => (prev ? { ...prev, score: newScore, isCorrect } : prev));
  };

  const handleMatchDefClick = (defItem: MatchingItem) => {
    if (!selectedTermId || matchedIds.includes(defItem.id)) return;
    const termItem = matchingItems.find((m) => m.id === selectedTermId);
    if (!termItem) return;

    if (selectedTermId === defItem.id) {
      const nextMatched = [...matchedIds, defItem.id];
      setMatchedIds(nextMatched);
      setSelectedTermId(null);
      setMatchStreak((s) => s + 1);
      setErrorPair(null);

      if (nextMatched.length === matchingItems.length) {
        const finalResults: ItemResult[] = matchingItems.map((m) => {
          const errs = mistakeCounts[m.id] ?? 0;
          return {
            itemId: m.id,
            topicId: m.topicId,
            topicTitle: m.topicTitle,
            prompt: m.term,
            userAnswer: errs === 0 ? 'Matched on 1st try' : `Matched (${errs} wrong attempt${errs > 1 ? 's' : ''})`,
            correctAnswer: m.definition,
            isCorrect: errs === 0,
            partialScore: errs === 0 ? 1 : errs === 1 ? 0.5 : 0.25,
            explanation: `${m.term}: ${m.definition}`,
            sourceTerm: m.sourceTerm,
          };
        });
        window.setTimeout(() => finishWith(finalResults), 350);
      }
    } else {
      setMatchStreak(0);
      setErrorPair({ termId: selectedTermId, defId: defItem.id });
      setMistakeCounts((prev) => ({
        ...prev,
        [selectedTermId]: (prev[selectedTermId] ?? 0) + 1,
      }));
      window.setTimeout(() => setErrorPair(null), 500);
    }
  };

  // Keyboard shortcuts for quiz / flashcards / true-false
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (activity.type === 'flashcards') {
        if (e.code === 'Space') {
          e.preventDefault();
          setIsFlipped((f) => !f);
        } else if (isFlipped) {
          if (e.key === '1') handleFlashcardRate('again');
          if (e.key === '2') handleFlashcardRate('hard');
          if (e.key === '3') handleFlashcardRate('good');
          if (e.key === '4') handleFlashcardRate('easy');
        }
      } else if (activity.type === 'quiz') {
        if (!submitted && ['1', '2', '3', '4'].includes(e.key)) {
          const i = Number(e.key) - 1;
          const q = currentItem as QuizQuestion | undefined;
          if (q && q.options[i]) handleQuizPick(i);
        } else if (submitted && e.key === 'Enter') {
          resetForNext(results);
        }
      } else if (activity.type === 'true_false') {
        if (!submitted && e.key.toLowerCase() === 't') handleTrueFalsePick(true);
        if (!submitted && e.key.toLowerCase() === 'f') handleTrueFalsePick(false);
        if (submitted && e.key === 'Enter') resetForNext(results);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (items.length === 0) {
    return (
      <div className="empty-state">
        <HelpCircle size={34} className="text-muted" aria-hidden="true" />
        <h2 style={{ fontSize: '1.15rem' }}>Not enough structured concepts yet</h2>
        <p className="text-secondary text-sm" style={{ maxWidth: '46ch' }}>
          This activity needs at least a few key terms or definitions in your notes. Try adding bulleted definitions like “Term: Definition” or uploading fuller lecture notes.
        </p>
        <button className="btn btn-primary" onClick={onExit}>
          Back to Activities
        </button>
      </div>
    );
  }

  // Study Guide Mode (Interactive Reading & Topic Checklist)
  if (activity.type === 'study_guide') {
    const sections = items as StudyGuideSection[];
    const reviewedCount = sections.filter((s) => reviewedTopicIds.includes(s.topicId)).length;
    return (
      <div className="stack-lg">
        <div className="card">
          <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
            <div className="row" style={{ gap: '0.7rem' }}>
              <button className="btn btn-ghost btn-sm" onClick={onExit}>
                <ArrowLeft size={16} aria-hidden="true" /> Back
              </button>
              <div>
                <div className="row-wrap">
                  <ActivityBadge type="study_guide" />
                  <span className="badge badge-neutral">
                    {reviewedCount}/{sections.length} reviewed
                  </span>
                </div>
                <h1 style={{ fontSize: '1.35rem', marginBlockStart: '0.35rem' }}>{activity.title}</h1>
              </div>
            </div>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => {
                const guideResults: ItemResult[] = sections.map((s) => {
                  const done = reviewedTopicIds.includes(s.topicId);
                  return {
                    itemId: s.id,
                    topicId: s.topicId,
                    topicTitle: s.topicTitle,
                    prompt: `Reviewed ${s.topicTitle}`,
                    userAnswer: done ? 'Reviewed' : 'Skimmed',
                    correctAnswer: 'Reviewed',
                    isCorrect: done,
                    partialScore: done ? 1 : 0.6,
                    explanation: s.summary,
                  };
                });
                finishWith(guideResults);
              }}
            >
              Finish & Log Study Session
            </button>
          </div>
          <div className="progress-track" style={{ marginBlockStart: '1rem' }}>
            <div
              className="progress-fill"
              style={{
                inlineSize: `${Math.round((reviewedCount / Math.max(1, sections.length)) * 100)}%`,
                background: 'var(--color-teal)',
              }}
            />
          </div>
        </div>

        <div className="stack-lg">
          {sections.map((sec, idx) => {
            const done = reviewedTopicIds.includes(sec.topicId);
            return (
              <article key={sec.id} className="card stack">
                <div className="row-between" style={{ flexWrap: 'wrap' }}>
                  <div className="row-wrap">
                    <span className="badge badge-neutral">Topic {idx + 1} • {sec.weightPct}%</span>
                    <h2 style={{ fontSize: '1.2rem' }}>{sec.topicTitle}</h2>
                  </div>
                  <div className="row-wrap">
                    <button
                      type="button"
                      className={`btn btn-sm ${done ? 'btn-soft' : 'btn-secondary'}`}
                      onClick={() => onToggleTopicReviewed(sec.topicId)}
                    >
                      <CheckCircle2 size={15} aria-hidden="true" />
                      {done ? 'Reviewed' : 'Mark Reviewed'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => onLaunchTopicQuiz(sec.topicId)}
                    >
                      Quiz This Topic
                    </button>
                  </div>
                </div>

                <p className="text-secondary" style={{ maxWidth: '72ch' }}>{sec.summary}</p>

                {sec.keyTakeaways.length > 0 ? (
                  <div className="stack-sm">
                    <h3 style={{ fontSize: '0.92rem' }}>Key Takeaways</h3>
                    <ul style={{ margin: 0, paddingInlineStart: '1.25rem', display: 'grid', gap: '0.35rem' }}>
                      {sec.keyTakeaways.map((kt, i) => (
                        <li key={i} className="text-sm" style={{ color: 'var(--text-primary)' }}>
                          {kt}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {sec.terms.length > 0 ? (
                  <div className="stack-sm">
                    <h3 style={{ fontSize: '0.92rem' }}>Essential Terms & Definitions</h3>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
                        gap: '0.65rem',
                      }}
                    >
                      {sec.terms.map((t, i) => (
                        <div
                          key={i}
                          style={{
                            padding: '0.75rem 0.9rem',
                            borderRadius: 'var(--radius-md)',
                            background: 'var(--bg-surface-2)',
                            border: '1px solid var(--border-subtle)',
                          }}
                        >
                          <div className="fw-700 text-sm">{t.term}</div>
                          <div className="text-xs text-secondary" style={{ marginBlockStart: '0.25rem' }}>
                            {t.definition}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="stack-lg" style={{ maxInlineSize: '54rem', marginInline: 'auto', inlineSize: '100%' }}>
      {/* Player Header */}
      <div className="card" style={{ paddingBlock: '0.95rem' }}>
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.6rem' }}>
          <div className="row" style={{ gap: '0.55rem' }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onExit}>
              <ArrowLeft size={16} aria-hidden="true" />
              Exit
            </button>
            <ActivityBadge type={activity.type} />
          </div>

          <div className="row" style={{ gap: '0.65rem' }}>
            {totalTimerSec > 0 ? (
              <span
                className={`badge tabular ${remainingSec <= 30 ? 'badge-critical' : 'badge-neutral'}`}
                aria-live="polite"
              >
                <Clock size={13} aria-hidden="true" />
                {formatClock(remainingSec)}
              </span>
            ) : null}
            <span className="text-sm fw-700 tabular text-secondary">
              {activity.type === 'matching'
                ? `${matchedIds.length} / ${matchingItems.length} matched`
                : `${Math.min(index + 1, items.length)} / ${items.length}`}
            </span>
          </div>
        </div>
        <div className="progress-track" style={{ marginBlockStart: '0.8rem' }}>
          <div className="progress-fill" style={{ inlineSize: `${progressPct}%` }} />
        </div>
      </div>

      {/* Matching Pairs Game */}
      {activity.type === 'matching' ? (
        <div className="card stack">
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <div>
              <h1 style={{ fontSize: '1.25rem' }}>{ACTIVITY_META.matching.label}</h1>
              <p className="text-sm text-muted">
                Tap a term on the left, then tap its matching definition on the right.
              </p>
            </div>
            <div className="row-wrap">
              <span className="badge badge-accent">Streak: {matchStreak}</span>
              <span className="badge badge-neutral">
                Mistakes: {Object.values(mistakeCounts).reduce((a, b) => a + b, 0)}
              </span>
            </div>
          </div>

          <div className="match-grid">
            <div className="stack-sm">
              <span className="text-xs fw-700 text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Terms
              </span>
              {matchingItems.map((m) => {
                const matched = matchedIds.includes(m.id);
                const selected = selectedTermId === m.id;
                const isErr = errorPair?.termId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={matched}
                    className={`match-tile fw-600 ${matched ? 'is-matched' : ''} ${selected ? 'is-selected' : ''} ${isErr ? 'is-error' : ''}`}
                    onClick={() => setSelectedTermId(selected ? null : m.id)}
                  >
                    {matched ? <CheckCircle2 size={16} aria-hidden="true" /> : null}
                    <span>{m.term}</span>
                  </button>
                );
              })}
            </div>

            <div className="stack-sm">
              <span className="text-xs fw-700 text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Definitions
              </span>
              {shuffledDefs.map((d) => {
                const matched = matchedIds.includes(d.id);
                const isErr = errorPair?.defId === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    disabled={matched}
                    className={`match-tile ${matched ? 'is-matched' : ''} ${isErr ? 'is-error' : ''}`}
                    onClick={() => handleMatchDefClick(d)}
                  >
                    {matched ? <CheckCircle2 size={16} aria-hidden="true" /> : null}
                    <span className="text-sm">{d.definition}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {/* Quiz Question */}
      {currentItem?.kind === 'quiz' ? (() => {
        const q = currentItem as QuizQuestion;
        const letters = ['A', 'B', 'C', 'D'];
        return (
          <div className="card stack-lg">
            <div className="stack-sm">
              <div className="row-between" style={{ flexWrap: 'wrap' }}>
                <span className="badge badge-neutral">{q.topicTitle}</span>
                <div className="row" style={{ gap: '0.3rem' }}>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => speakText(q.prompt)}
                    aria-label="Read question aloud"
                    title="Read aloud"
                  >
                    <Volume2 size={17} />
                  </button>
                  {settings.showHints && q.hint && !submitted ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setShowHint((h) => !h)}
                    >
                      <Lightbulb size={15} aria-hidden="true" /> Hint
                    </button>
                  ) : null}
                </div>
              </div>
              <h1 style={{ fontSize: 'clamp(1.1rem, 1rem + 0.55vw, 1.38rem)', whiteSpace: 'pre-line', lineHeight: 1.4 }}>
                {q.prompt}
              </h1>
              {showHint && q.hint ? (
                <div className="feedback-box feedback-info">
                  <Lightbulb size={18} style={{ flexShrink: 0, marginBlockStart: '2px' }} aria-hidden="true" />
                  <span className="text-sm">{q.hint}</span>
                </div>
              ) : null}
            </div>

            <div className="stack-sm">
              {q.options.map((opt, i) => {
                let cls = 'option-card';
                if (submitted) {
                  if (i === q.correctIndex) cls += ' is-correct';
                  else if (i === selectedOption) cls += ' is-wrong';
                }
                return (
                  <button
                    key={i}
                    type="button"
                    className={cls}
                    disabled={submitted}
                    onClick={() => handleQuizPick(i)}
                  >
                    <span className="option-key">{letters[i] ?? i + 1}</span>
                    <span className="flex-1" style={{ alignSelf: 'center' }}>{opt}</span>
                    {submitted && i === q.correctIndex ? (
                      <CheckCircle2 size={20} className="text-emerald" style={{ alignSelf: 'center', flexShrink: 0 }} aria-hidden="true" />
                    ) : null}
                    {submitted && i === selectedOption && i !== q.correctIndex ? (
                      <XCircle size={20} className="text-rose" style={{ alignSelf: 'center', flexShrink: 0 }} aria-hidden="true" />
                    ) : null}
                  </button>
                );
              })}
            </div>

            {submitted ? (
              <div className="stack">
                <div className={`feedback-box ${selectedOption === q.correctIndex ? 'feedback-ok' : 'feedback-bad'}`}>
                  {selectedOption === q.correctIndex ? (
                    <CheckCircle2 size={20} className="text-emerald" style={{ flexShrink: 0, marginBlockStart: '2px' }} aria-hidden="true" />
                  ) : (
                    <XCircle size={20} className="text-rose" style={{ flexShrink: 0, marginBlockStart: '2px' }} aria-hidden="true" />
                  )}
                  <div className="stack-sm" style={{ gap: '0.2rem' }}>
                    <span className="fw-700">
                      {selectedOption === q.correctIndex ? 'Correct!' : 'Not quite right'}
                    </span>
                    <span className="text-sm text-secondary">{q.explanation}</span>
                  </div>
                </div>
                <div className="row-between">
                  <span className="text-xs text-muted">Tip: Press Enter for next</span>
                  <button type="button" className="btn btn-primary" onClick={() => resetForNext(results)}>
                    {index + 1 >= items.length ? 'View End Analytics' : 'Next Question'}
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        );
      })() : null}

      {/* Flashcards (3D Flip + Leitner Rating) */}
      {currentItem?.kind === 'flashcards' ? (() => {
        const card = currentItem as FlashcardItem;
        return (
          <div className="stack-lg">
            <div className="flashcard-scene">
              <div
                className={`flashcard-inner ${isFlipped ? 'is-flipped' : ''}`}
                role="button"
                tabIndex={0}
                aria-label={isFlipped ? 'Flashcard answer side. Press to flip back.' : 'Flashcard front side. Press to reveal answer.'}
                onClick={() => setIsFlipped((f) => !f)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setIsFlipped((f) => !f);
                  }
                }}
              >
                <div className="flashcard-face">
                  <div className="row-between w-full">
                    <span className="badge badge-neutral">{card.topicTitle}</span>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        speakText(card.front);
                      }}
                      aria-label="Read card front aloud"
                    >
                      <Volume2 size={17} />
                    </button>
                  </div>
                  <div className="stack-sm" style={{ paddingBlock: '1rem' }}>
                    <span className="text-xs text-muted fw-700" style={{ textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      Front • Term / Prompt
                    </span>
                    <p style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(1.25rem, 1rem + 1vw, 1.75rem)', fontWeight: 750 }}>
                      {card.front}
                    </p>
                  </div>
                  <span className="text-xs text-muted">
                    Tap card or press Space to flip
                  </span>
                </div>

                <div className="flashcard-face flashcard-face-back">
                  <div className="row-between w-full">
                    <span className="badge badge-accent">Answer</span>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        speakText(card.back);
                      }}
                      aria-label="Read card answer aloud"
                    >
                      <Volume2 size={17} />
                    </button>
                  </div>
                  <div className="stack-sm" style={{ paddingBlock: '0.75rem' }}>
                    <p style={{ fontSize: 'clamp(1.02rem, 0.95rem + 0.35vw, 1.2rem)', fontWeight: 600, maxWidth: '46ch' }}>
                      {card.back}
                    </p>
                    {card.example ? (
                      <p className="text-sm text-muted" style={{ fontStyle: 'italic' }}>
                        {card.example}
                      </p>
                    ) : null}
                  </div>
                  <span className="text-xs text-muted">Rate how well you remembered it below</span>
                </div>
              </div>
            </div>

            {!isFlipped ? (
              <div className="row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
                {settings.showHints && card.hint ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowHint((h) => !h)}
                  >
                    <Lightbulb size={16} aria-hidden="true" />
                    {showHint ? 'Hide Hint' : 'Show Hint'}
                  </button>
                ) : null}
                <button type="button" className="btn btn-primary btn-lg" onClick={() => setIsFlipped(true)}>
                  <RotateCcw size={17} aria-hidden="true" />
                  Reveal Answer
                </button>
              </div>
            ) : (
              <div className="stack-sm" style={{ maxInlineSize: '40rem', marginInline: 'auto', inlineSize: '100%' }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(4, 1fr)',
                    gap: '0.55rem',
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-danger"
                    style={{ flexDirection: 'column', minBlockSize: '3.6rem', gap: '0.15rem' }}
                    onClick={() => handleFlashcardRate('again')}
                  >
                    <span>Again</span>
                    <span className="text-xs" style={{ opacity: 0.8 }}>15 min • 1</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ flexDirection: 'column', minBlockSize: '3.6rem', gap: '0.15rem', borderColor: 'var(--color-amber)' }}
                    onClick={() => handleFlashcardRate('hard')}
                  >
                    <span>Hard</span>
                    <span className="text-xs text-muted">1 day • 2</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-soft"
                    style={{ flexDirection: 'column', minBlockSize: '3.6rem', gap: '0.15rem' }}
                    onClick={() => handleFlashcardRate('good')}
                  >
                    <span>Good</span>
                    <span className="text-xs" style={{ opacity: 0.85 }}>3 days • 3</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flexDirection: 'column', minBlockSize: '3.6rem', gap: '0.15rem', background: 'var(--color-emerald)' }}
                    onClick={() => handleFlashcardRate('easy')}
                  >
                    <span>Easy</span>
                    <span className="text-xs" style={{ opacity: 0.9 }}>5+ days • 4</span>
                  </button>
                </div>
              </div>
            )}

            {showHint && !isFlipped && card.hint ? (
              <div className="feedback-box feedback-info" style={{ maxInlineSize: '40rem', marginInline: 'auto', inlineSize: '100%' }}>
                <Lightbulb size={18} style={{ flexShrink: 0 }} aria-hidden="true" />
                <span className="text-sm">{card.hint}</span>
              </div>
            ) : null}
          </div>
        );
      })() : null}

      {/* True / False */}
      {currentItem?.kind === 'true_false' ? (() => {
        const tf = currentItem as TrueFalseItem;
        return (
          <div className="card stack-lg">
            <div className="stack-sm">
              <span className="badge badge-neutral" style={{ alignSelf: 'flex-start' }}>
                {tf.topicTitle}
              </span>
              <h1 style={{ fontSize: 'clamp(1.12rem, 1rem + 0.55vw, 1.4rem)', lineHeight: 1.4 }}>
                {tf.statement}
              </h1>
            </div>

            <div className="grid-2">
              <button
                type="button"
                className={`option-card ${submitted ? (tf.isTrue ? 'is-correct' : tfChoice === true ? 'is-wrong' : '') : ''}`}
                disabled={submitted}
                onClick={() => handleTrueFalsePick(true)}
                style={{ justifyContent: 'center', fontWeight: 750, fontSize: '1.05rem', minBlockSize: '4.5rem' }}
              >
                <CheckCircle2 size={22} className="text-emerald" aria-hidden="true" />
                True (T)
              </button>
              <button
                type="button"
                className={`option-card ${submitted ? (!tf.isTrue ? 'is-correct' : tfChoice === false ? 'is-wrong' : '') : ''}`}
                disabled={submitted}
                onClick={() => handleTrueFalsePick(false)}
                style={{ justifyContent: 'center', fontWeight: 750, fontSize: '1.05rem', minBlockSize: '4.5rem' }}
              >
                <XCircle size={22} className="text-rose" aria-hidden="true" />
                False (F)
              </button>
            </div>

            {submitted ? (
              <div className="stack">
                <div className={`feedback-box ${tfChoice === tf.isTrue ? 'feedback-ok' : 'feedback-bad'}`}>
                  {tfChoice === tf.isTrue ? (
                    <CheckCircle2 size={20} className="text-emerald" style={{ flexShrink: 0 }} aria-hidden="true" />
                  ) : (
                    <XCircle size={20} className="text-rose" style={{ flexShrink: 0 }} aria-hidden="true" />
                  )}
                  <div className="stack-sm" style={{ gap: '0.2rem' }}>
                    <span className="fw-700">
                      {tfChoice === tf.isTrue ? 'Correct!' : 'Incorrect'}
                    </span>
                    <span className="text-sm text-secondary">{tf.explanation}</span>
                    {tf.correction ? (
                      <span className="text-sm fw-600">Correction: {tf.correction}</span>
                    ) : null}
                  </div>
                </div>
                <div className="row" style={{ justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-primary" onClick={() => resetForNext(results)}>
                    {index + 1 >= items.length ? 'View End Analytics' : 'Next Statement'}
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        );
      })() : null}

      {/* Fill in the Blank */}
      {currentItem?.kind === 'fill_blank' ? (() => {
        const fb = currentItem as FillBlankItem;
        const lastOk = submitted ? results[results.length - 1]?.isCorrect : false;
        return (
          <div className="card stack-lg">
            <div className="row-between" style={{ flexWrap: 'wrap' }}>
              <span className="badge badge-neutral">{fb.topicTitle}</span>
              {settings.showHints && !submitted ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowHint((h) => !h)}>
                  <Lightbulb size={15} aria-hidden="true" /> Hint
                </button>
              ) : null}
            </div>
            <h1 style={{ fontSize: 'clamp(1.08rem, 1rem + 0.5vw, 1.32rem)', lineHeight: 1.5 }}>
              {fb.sentenceWithBlank}
            </h1>
            {showHint ? (
              <div className="feedback-box feedback-info">
                <Lightbulb size={18} style={{ flexShrink: 0 }} aria-hidden="true" />
                <span className="text-sm">{fb.hint}</span>
              </div>
            ) : null}

            <form onSubmit={handleFillSubmit} className="stack">
              <div className="field">
                <label className="field-label" htmlFor="cloze-input">
                  Type the missing term
                </label>
                <input
                  id="cloze-input"
                  className="input"
                  type="text"
                  autoComplete="off"
                  autoFocus
                  disabled={submitted}
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder="Enter your answer..."
                />
              </div>
              {!submitted ? (
                <div className="row" style={{ justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-primary" disabled={!textInput.trim()}>
                    Check Answer
                  </button>
                </div>
              ) : null}
            </form>

            {submitted ? (
              <div className="stack">
                <div className={`feedback-box ${lastOk ? 'feedback-ok' : 'feedback-bad'}`}>
                  {lastOk ? (
                    <CheckCircle2 size={20} className="text-emerald" style={{ flexShrink: 0 }} aria-hidden="true" />
                  ) : (
                    <XCircle size={20} className="text-rose" style={{ flexShrink: 0 }} aria-hidden="true" />
                  )}
                  <div className="stack-sm" style={{ gap: '0.2rem' }}>
                    <span className="fw-700">
                      {lastOk ? 'Great recall!' : `Expected: ${fb.answer}`}
                    </span>
                    <span className="text-sm text-secondary">{fb.explanation}</span>
                  </div>
                </div>
                <div className="row" style={{ justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-primary" onClick={() => resetForNext(results)}>
                    {index + 1 >= items.length ? 'View End Analytics' : 'Next Item'}
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        );
      })() : null}

      {/* Short Answer */}
      {currentItem?.kind === 'short_answer' ? (() => {
        const sa = currentItem as ShortAnswerItem;
        return (
          <div className="card stack-lg">
            <span className="badge badge-neutral" style={{ alignSelf: 'flex-start' }}>
              {sa.topicTitle}
            </span>
            <h1 style={{ fontSize: 'clamp(1.08rem, 1rem + 0.5vw, 1.32rem)', lineHeight: 1.4 }}>
              {sa.prompt}
            </h1>

            <form onSubmit={handleShortAnswerCheck} className="stack">
              <div className="field">
                <label className="field-label" htmlFor="sa-input">
                  Your explanation
                </label>
                <textarea
                  id="sa-input"
                  className="textarea"
                  disabled={submitted}
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder="Write your answer in your own words..."
                  style={{ minBlockSize: '7.5rem' }}
                />
              </div>
              {!submitted ? (
                <div className="row" style={{ justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-primary" disabled={!textInput.trim()}>
                    <Sparkles size={16} aria-hidden="true" />
                    Evaluate Answer
                  </button>
                </div>
              ) : null}
            </form>

            {submitted && shortEval ? (
              <div className="stack">
                <div className={`feedback-box ${shortEval.isCorrect ? 'feedback-ok' : 'feedback-bad'}`}>
                  <div className="stack-sm w-full">
                    <div className="row-between" style={{ flexWrap: 'wrap' }}>
                      <span className="fw-700">
                        Rubric Match: {Math.round(shortEval.score * 100)}%
                      </span>
                      <div className="row-wrap">
                        <span className="text-xs text-muted">Override:</span>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => overrideLastShortGrade(1, true)}
                        >
                          I got it right
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => overrideLastShortGrade(0, false)}
                        >
                          Mark missed
                        </button>
                      </div>
                    </div>
                    <p className="text-sm text-secondary">
                      <strong>Reference:</strong> {sa.referenceAnswer}
                    </p>
                    {shortEval.hitKeywords.length > 0 || shortEval.missedKeywords.length > 0 ? (
                      <div className="chip-row" style={{ marginBlockStart: '0.25rem' }}>
                        {shortEval.hitKeywords.map((kw) => (
                          <span key={kw} className="badge badge-mastered">✓ {kw}</span>
                        ))}
                        {shortEval.missedKeywords.map((kw) => (
                          <span key={kw} className="badge badge-critical">Missing: {kw}</span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
                <div className="row" style={{ justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-primary" onClick={() => resetForNext(results)}>
                    {index + 1 >= items.length ? 'View End Analytics' : 'Next Prompt'}
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        );
      })() : null}
    </div>
  );
}
