import type {
  ActivitySet,
  ExamBankItem,
  ExamBankMeta,
  QuizQuestion,
} from '../types';
import { getApiBaseUrl } from './api';

interface FullBank extends ExamBankMeta {
  questions: ExamBankItem[];
}

let cachedStaticBank: FullBank | null = null;

async function loadStaticBank(): Promise<FullBank> {
  if (cachedStaticBank) return cachedStaticBank;
  const res = await fetch('./data/exam_bank.json');
  if (!res.ok) throw new Error('Unable to load bundled exam bank.');
  cachedStaticBank = (await res.json()) as FullBank;
  return cachedStaticBank;
}

function localFilter(
  questions: ExamBankItem[],
  opts: { level?: string; region?: string; subject?: string; search?: string }
): ExamBankItem[] {
  const level = (opts.level || 'all').toLowerCase();
  const region = (opts.region || 'all').toLowerCase();
  const subject = (opts.subject || 'all').toLowerCase();
  const search = (opts.search || '').trim().toLowerCase();

  return questions.filter((q) => {
    if (level !== 'all' && q.level.toLowerCase() !== level) return false;
    if (region !== 'all' && q.region.toLowerCase() !== region) return false;
    if (subject !== 'all' && q.subject.toLowerCase() !== subject) return false;
    if (search) {
      const hay = `${q.prompt} ${q.subject} ${q.source} ${q.options.join(' ')}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });
}

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export async function fetchExamBankMeta(): Promise<ExamBankMeta> {
  const base = getApiBaseUrl();
  try {
    const res = await fetch(`${base}/api/exam-bank/meta`);
    if (res.ok) return (await res.json()) as ExamBankMeta;
  } catch {
    // Fallback to offline bundled dataset (works on Android APK / static PWA)
  }
  const full = await loadStaticBank();
  const { questions: _omit, ...meta } = full;
  void _omit;
  return meta;
}

export async function browseExamBank(opts: {
  level?: string;
  region?: string;
  subject?: string;
  search?: string;
  offset?: number;
  limit?: number;
}): Promise<{ total: number; items: ExamBankItem[] }> {
  const base = getApiBaseUrl();
  const params = new URLSearchParams({
    level: opts.level || 'all',
    region: opts.region || 'all',
    subject: opts.subject || 'all',
    search: opts.search || '',
    offset: String(opts.offset || 0),
    limit: String(opts.limit || 20),
  });
  try {
    const res = await fetch(`${base}/api/exam-bank/browse?${params.toString()}`);
    if (res.ok) return (await res.json()) as { total: number; items: ExamBankItem[] };
  } catch {
    // Offline fallback
  }
  const full = await loadStaticBank();
  const matched = localFilter(full.questions, opts);
  const off = opts.offset || 0;
  const lim = opts.limit || 20;
  return { total: matched.length, items: matched.slice(off, off + lim) };
}

export async function drawExamBankQuestions(opts: {
  level?: string;
  region?: string;
  subject?: string;
  count: number;
}): Promise<{ available: number; items: ExamBankItem[] }> {
  const base = getApiBaseUrl();
  const params = new URLSearchParams({
    level: opts.level || 'all',
    region: opts.region || 'all',
    subject: opts.subject || 'all',
    count: String(opts.count),
  });
  try {
    const res = await fetch(`${base}/api/exam-bank/draw?${params.toString()}`);
    if (res.ok) return (await res.json()) as { available: number; items: ExamBankItem[] };
  } catch {
    // Offline fallback
  }
  const full = await loadStaticBank();
  const matched = localFilter(full.questions, opts);
  return { available: matched.length, items: shuffle(matched).slice(0, opts.count) };
}

export function buildActivityFromExamBank(
  drawn: ExamBankItem[],
  opts: { level: string; region: string; subject: string; timerMinutes?: number }
): ActivitySet {
  const now = Date.now();
  const items: QuizQuestion[] = drawn.map((q) => {
    // Shuffle option order on every run so students never memorize letter positions
    const indexed = q.options.map((text, idx) => ({ text, isCorrect: idx === q.correctIndex }));
    const shuffled = shuffle(indexed);
    const correctIndex = shuffled.findIndex((x) => x.isCorrect);
    const expl = q.explanation
      ? `${q.explanation} (Source: ${q.source})`
      : `Correct answer: ${q.options[q.correctIndex]}. (Source: ${q.source})`;

    return {
      id: `ebq_${q.id}_${Math.random().toString(36).slice(2, 6)}`,
      kind: 'quiz',
      topicId: `eb_${q.subject.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      topicTitle: q.subject,
      difficulty:
        q.level === 'medical_school'
          ? 'challenge'
          : q.level === 'college'
            ? 'core'
            : 'foundational',
      prompt: q.prompt,
      options: shuffled.map((x) => x.text),
      correctIndex,
      explanation: expl,
      hint: `${q.region} · ${q.subject} · ${q.source}`,
      sourceTerm: q.subject,
    };
  });

  const levelLabel =
    opts.level === 'elementary'
      ? 'Elementary (DepEd)'
      : opts.level === 'high_school'
        ? 'Junior High'
        : opts.level === 'college'
          ? 'College / Board'
          : opts.level === 'medical_school'
            ? 'Med School (PLE-Style)'
            : 'Mixed Levels';

  const uniqueTopicIds = Array.from(new Set(items.map((i) => i.topicId)));
  const uniqueTopicTitles = Array.from(new Set(items.map((i) => i.topicTitle)));
  const label = opts.subject !== 'all' ? opts.subject : levelLabel;

  return {
    id: `act_eb_${Math.random().toString(36).slice(2, 8)}_${now.toString(36)}`,
    materialId: `exambank_${opts.level}`,
    materialTitle: `Real Exam Bank · ${levelLabel}`,
    type: 'quiz',
    title: `Real Exam Practice — ${label} (${items.length}Q)`,
    description: `Human-written exam questions (${opts.region === 'all' ? 'PH & Open Benchmarks' : opts.region}).`,
    topicIds: uniqueTopicIds,
    topicTitles: uniqueTopicTitles,
    difficultyFilter: 'all',
    items,
    itemCount: items.length,
    timerMinutes: opts.timerMinutes && opts.timerMinutes > 0 ? opts.timerMinutes : undefined,
    createdAt: now,
    updatedAt: now,
    attemptCount: 0,
    status: 'not_started',
    origin: 'manual',
  };
}
