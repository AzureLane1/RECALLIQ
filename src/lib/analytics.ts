import type {
  ActivityAttempt,
  ActivitySet,
  ActivityType,
  FlashcardSRS,
  ItemResult,
  StudyMaterial,
  TopicAttemptStat,
  WeaknessLevel,
} from '../types';

export function getWeaknessLevel(accuracy: number | null, total: number): WeaknessLevel {
  if (total === 0 || accuracy === null) return 'untested';
  if (accuracy < 50) return 'critical';
  if (accuracy < 75) return 'needs_work';
  if (accuracy < 90) return 'developing';
  return 'mastered';
}

export const WEAKNESS_META: Record<
  WeaknessLevel,
  { label: string; shortLabel: string; description: string }
> = {
  critical: {
    label: 'Critical Gap',
    shortLabel: 'Critical',
    description: 'Immediate review recommended — below 50% accuracy.',
  },
  needs_work: {
    label: 'Needs Work',
    shortLabel: 'Needs Work',
    description: 'Revisit core definitions and try a focused drill.',
  },
  developing: {
    label: 'Developing',
    shortLabel: 'Developing',
    description: 'Solid foundation — one more session to reach mastery.',
  },
  mastered: {
    label: 'Mastered',
    shortLabel: 'Mastered',
    description: 'Strong retention! Keep fresh with spaced repetition.',
  },
  untested: {
    label: 'Not Tested Yet',
    shortLabel: 'Untested',
    description: 'Create or finish an activity to measure this topic.',
  },
};

export function buildAttemptFromResults(input: {
  activity: ActivitySet;
  startedAt: number;
  itemResults: ItemResult[];
}): ActivityAttempt {
  const completedAt = Date.now();
  const durationMs = Math.max(1000, completedAt - input.startedAt);
  const total = input.itemResults.length;
  const score = input.itemResults.reduce(
    (sum, r) => sum + (typeof r.partialScore === 'number' ? r.partialScore : r.isCorrect ? 1 : 0),
    0
  );
  const roundedScore = Math.round(score * 10) / 10;
  const accuracy = total > 0 ? Math.round((score / total) * 100) : 0;

  const byTopic = new Map<string, { title: string; correct: number; total: number }>();
  for (const res of input.itemResults) {
    const cur = byTopic.get(res.topicId) ?? {
      title: res.topicTitle,
      correct: 0,
      total: 0,
    };
    cur.total += 1;
    cur.correct += typeof res.partialScore === 'number' ? res.partialScore : res.isCorrect ? 1 : 0;
    byTopic.set(res.topicId, cur);
  }

  const topicBreakdown: TopicAttemptStat[] = Array.from(byTopic.entries())
    .map(([topicId, stat]) => {
      const acc = Math.round((stat.correct / stat.total) * 100);
      return {
        topicId,
        topicTitle: stat.title,
        correct: Math.round(stat.correct * 10) / 10,
        total: stat.total,
        accuracy: acc,
        weaknessLevel: getWeaknessLevel(acc, stat.total),
      };
    })
    .sort((a, b) => a.accuracy - b.accuracy); // Weakest first!

  const xpEarned = Math.max(
    15,
    Math.round(score * 12 + (accuracy >= 85 ? 25 : 0) + (total >= 8 ? 15 : 0))
  );

  return {
    id: `att_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`,
    activityId: input.activity.id,
    activityTitle: input.activity.title,
    materialId: input.activity.materialId,
    materialTitle: input.activity.materialTitle,
    type: input.activity.type,
    startedAt: input.startedAt,
    completedAt,
    durationMs,
    score: roundedScore,
    total,
    accuracy,
    itemResults: input.itemResults,
    topicBreakdown,
    xpEarned,
    previousBestAccuracy: input.activity.bestAccuracy,
  };
}

export function updateSRSCard(
  existing: FlashcardSRS | undefined,
  itemKey: string,
  rating: 'again' | 'hard' | 'good' | 'easy'
): FlashcardSRS {
  const now = Date.now();
  const base: FlashcardSRS = existing ?? {
    itemKey,
    box: 1,
    ease: 2.5,
    intervalDays: 0,
    dueAt: now,
    reviews: 0,
    lapses: 0,
    lastReviewedAt: now,
  };

  let { box, ease, intervalDays, lapses } = base;
  if (rating === 'again') {
    box = 1;
    intervalDays = 0.01; // ~15 minutes
    ease = Math.max(1.3, ease - 0.2);
    lapses += 1;
  } else if (rating === 'hard') {
    box = Math.max(1, box);
    intervalDays = Math.max(1, Math.round((intervalDays || 1) * 1.2));
    ease = Math.max(1.3, ease - 0.15);
  } else if (rating === 'good') {
    box = Math.min(5, box + 1);
    intervalDays = box <= 1 ? 1 : box === 2 ? 3 : Math.round((intervalDays || 3) * ease);
  } else {
    box = Math.min(5, box + 2);
    intervalDays = Math.max(4, Math.round((intervalDays || 2) * ease * 1.35));
    ease = Math.min(3.2, ease + 0.15);
  }

  return {
    itemKey,
    box,
    ease,
    intervalDays,
    dueAt: now + intervalDays * 24 * 60 * 60 * 1000,
    reviews: base.reviews + 1,
    lapses,
    lastReviewedAt: now,
  };
}

export interface GlobalTopicStat {
  topicId: string;
  topicTitle: string;
  materialId: string;
  materialTitle: string;
  correct: number;
  total: number;
  accuracy: number | null;
  attemptsCount: number;
  weaknessLevel: WeaknessLevel;
  lastPracticedAt?: number;
  trend: 'up' | 'down' | 'flat';
}

export interface DashboardAnalytics {
  totalMaterials: number;
  totalActivities: number;
  completedActivities: number;
  totalAttempts: number;
  totalItemsAnswered: number;
  overallAccuracy: number | null;
  totalStudyMs: number;
  totalXp: number;
  streakDays: number;
  todayCompletedCount: number;
  topicStats: GlobalTopicStat[];
  weakTopics: GlobalTopicStat[];
  masteredTopics: GlobalTopicStat[];
  byActivityType: {
    type: ActivityType;
    created: number;
    attempts: number;
    avgAccuracy: number | null;
  }[];
  recentTrend: {
    label: string;
    accuracy: number;
    date: number;
    title: string;
  }[];
}

function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function computeStreak(attempts: ActivityAttempt[]): number {
  if (attempts.length === 0) return 0;
  const days = new Set(attempts.map((a) => dayKey(a.completedAt)));
  let streak = 0;
  const cursor = new Date();
  // Allow streak to continue if user studied yesterday even if not yet today
  if (!days.has(dayKey(cursor.getTime()))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (days.has(dayKey(cursor.getTime()))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function computeAnalytics(
  materials: StudyMaterial[],
  activities: ActivitySet[],
  attempts: ActivityAttempt[],
  filterMaterialId?: string
): DashboardAnalytics {
  const scopedMaterials = filterMaterialId
    ? materials.filter((m) => m.id === filterMaterialId)
    : materials;
  const scopedActivities = filterMaterialId
    ? activities.filter((a) => a.materialId === filterMaterialId)
    : activities;
  const scopedAttempts = filterMaterialId
    ? attempts.filter((a) => a.materialId === filterMaterialId)
    : attempts;

  const sortedAttempts = [...scopedAttempts].sort((a, b) => a.completedAt - b.completedAt);

  const totalItemsAnswered = sortedAttempts.reduce((sum, a) => sum + a.total, 0);
  const totalScore = sortedAttempts.reduce((sum, a) => sum + a.score, 0);
  const overallAccuracy =
    totalItemsAnswered > 0 ? Math.round((totalScore / totalItemsAnswered) * 100) : null;
  const totalStudyMs = sortedAttempts.reduce((sum, a) => sum + a.durationMs, 0);
  const totalXp = sortedAttempts.reduce((sum, a) => sum + a.xpEarned, 0);

  const today = dayKey(Date.now());
  const todayCompletedCount = attempts.filter((a) => dayKey(a.completedAt) === today).length;

  // Build per-topic stats covering ALL topics across materials (even untested!)
  const topicMap = new Map<
    string,
    {
      topicId: string;
      topicTitle: string;
      materialId: string;
      materialTitle: string;
      correct: number;
      total: number;
      attemptsSet: Set<string>;
      lastPracticedAt?: number;
      history: number[];
    }
  >();

  for (const mat of scopedMaterials) {
    for (const topic of mat.topics) {
      topicMap.set(topic.id, {
        topicId: topic.id,
        topicTitle: topic.title,
        materialId: mat.id,
        materialTitle: mat.title,
        correct: 0,
        total: 0,
        attemptsSet: new Set(),
        history: [],
      });
    }
  }

  for (const att of sortedAttempts) {
    const perAtt = new Map<string, { c: number; t: number }>();
    for (const res of att.itemResults) {
      const existing = topicMap.get(res.topicId);
      const entry = existing ?? {
        topicId: res.topicId,
        topicTitle: res.topicTitle,
        materialId: att.materialId,
        materialTitle: att.materialTitle,
        correct: 0,
        total: 0,
        attemptsSet: new Set<string>(),
        history: [],
      };
      const val = typeof res.partialScore === 'number' ? res.partialScore : res.isCorrect ? 1 : 0;
      entry.correct += val;
      entry.total += 1;
      entry.attemptsSet.add(att.id);
      entry.lastPracticedAt = Math.max(entry.lastPracticedAt ?? 0, att.completedAt);
      topicMap.set(res.topicId, entry);

      const p = perAtt.get(res.topicId) ?? { c: 0, t: 0 };
      p.c += val;
      p.t += 1;
      perAtt.set(res.topicId, p);
    }
    for (const [tid, p] of perAtt.entries()) {
      topicMap.get(tid)?.history.push(Math.round((p.c / p.t) * 100));
    }
  }

  const topicStats: GlobalTopicStat[] = Array.from(topicMap.values())
    .map((entry) => {
      const accuracy = entry.total > 0 ? Math.round((entry.correct / entry.total) * 100) : null;
      let trend: 'up' | 'down' | 'flat' = 'flat';
      if (entry.history.length >= 2) {
        const prev = entry.history[entry.history.length - 2];
        const curr = entry.history[entry.history.length - 1];
        if (curr - prev >= 5) trend = 'up';
        else if (prev - curr >= 5) trend = 'down';
      }
      return {
        topicId: entry.topicId,
        topicTitle: entry.topicTitle,
        materialId: entry.materialId,
        materialTitle: entry.materialTitle,
        correct: Math.round(entry.correct * 10) / 10,
        total: entry.total,
        accuracy,
        attemptsCount: entry.attemptsSet.size,
        weaknessLevel: getWeaknessLevel(accuracy, entry.total),
        lastPracticedAt: entry.lastPracticedAt,
        trend,
      };
    })
    .sort((a, b) => {
      // Tested weakest first, then untested
      if (a.accuracy === null && b.accuracy !== null) return 1;
      if (a.accuracy !== null && b.accuracy === null) return -1;
      if (a.accuracy !== null && b.accuracy !== null) return a.accuracy - b.accuracy;
      return a.topicTitle.localeCompare(b.topicTitle);
    });

  const weakTopics = topicStats.filter(
    (t) => t.weaknessLevel === 'critical' || t.weaknessLevel === 'needs_work'
  );
  const masteredTopics = topicStats.filter((t) => t.weaknessLevel === 'mastered');

  const types: ActivityType[] = [
    'quiz',
    'flashcards',
    'true_false',
    'fill_blank',
    'matching',
    'short_answer',
    'study_guide',
  ];

  const byActivityType = types.map((type) => {
    const created = scopedActivities.filter((a) => a.type === type).length;
    const typeAttempts = sortedAttempts.filter((a) => a.type === type);
    const total = typeAttempts.reduce((s, a) => s + a.total, 0);
    const score = typeAttempts.reduce((s, a) => s + a.score, 0);
    return {
      type,
      created,
      attempts: typeAttempts.length,
      avgAccuracy: total > 0 ? Math.round((score / total) * 100) : null,
    };
  });

  const recentTrend = sortedAttempts.slice(-14).map((a) => ({
    label: new Date(a.completedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    accuracy: a.accuracy,
    date: a.completedAt,
    title: a.activityTitle,
  }));

  return {
    totalMaterials: scopedMaterials.length,
    totalActivities: scopedActivities.length,
    completedActivities: scopedActivities.filter((a) => a.status === 'completed').length,
    totalAttempts: scopedAttempts.length,
    totalItemsAnswered,
    overallAccuracy,
    totalStudyMs,
    totalXp,
    streakDays: computeStreak(attempts),
    todayCompletedCount,
    topicStats,
    weakTopics,
    masteredTopics,
    byActivityType,
    recentTrend,
  };
}

export function formatDuration(ms: number): string {
  const secs = Math.max(0, Math.round(ms / 1000));
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  if (mins < 60) return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remM = mins % 60;
  return `${hrs}h ${remM}m`;
}

export function exportAnalyticsCsv(attempts: ActivityAttempt[]): string {
  const header = [
    'Date',
    'Activity Title',
    'Material',
    'Type',
    'Score',
    'Total',
    'Accuracy %',
    'Duration (s)',
    'Weak Topics',
  ];
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const rows = attempts.map((a) => {
    const weak = a.topicBreakdown
      .filter((t) => t.accuracy < 75)
      .map((t) => `${t.topicTitle} (${t.accuracy}%)`)
      .join('; ');
    return [
      new Date(a.completedAt).toISOString(),
      a.activityTitle,
      a.materialTitle,
      a.type,
      a.score,
      a.total,
      a.accuracy,
      Math.round(a.durationMs / 1000),
      weak || 'None',
    ]
      .map(esc)
      .join(',');
  });
  return [header.join(','), ...rows].join('\n');
}
