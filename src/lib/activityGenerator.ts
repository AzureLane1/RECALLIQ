import type {
  ActivityItem,
  ActivitySet,
  ActivityType,
  AppSettings,
  DefinitionPair,
  DetectedTopic,
  Difficulty,
  FillBlankItem,
  FlashcardItem,
  MatchingItem,
  QuizQuestion,
  ShortAnswerItem,
  StudyGuideSection,
  StudyMaterial,
  TrueFalseItem,
} from '../types';

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const ACTIVITY_META: Record<
  ActivityType,
  { label: string; shortLabel: string; description: string; colorVar: string; badge: string }
> = {
  quiz: {
    label: 'Multiple Choice Quiz',
    shortLabel: 'Quiz',
    description: 'Concept checks with smart distractors and detailed explanations.',
    colorVar: 'var(--color-accent)',
    badge: 'Diagnostic',
  },
  flashcards: {
    label: 'Spaced Repetition Flashcards',
    shortLabel: 'Flashcards',
    description: 'Flip cards with Leitner rating (Again / Hard / Good / Easy).',
    colorVar: 'var(--color-violet)',
    badge: 'Retention',
  },
  true_false: {
    label: 'True / False Rapid Fire',
    shortLabel: 'True / False',
    description: 'Spot subtle misconceptions fast with instant corrections.',
    colorVar: 'var(--color-sky)',
    badge: 'Speed',
  },
  fill_blank: {
    label: 'Fill in the Blank',
    shortLabel: 'Cloze',
    description: 'Active recall from real sentences in your uploaded notes.',
    colorVar: 'var(--color-amber)',
    badge: 'Recall',
  },
  matching: {
    label: 'Matching Pairs Challenge',
    shortLabel: 'Matching',
    description: 'Connect key terms to definitions against the clock.',
    colorVar: 'var(--color-emerald)',
    badge: 'Game',
  },
  short_answer: {
    label: 'Short Answer Rubric',
    shortLabel: 'Short Answer',
    description: 'Explain concepts in your own words with keyword scoring.',
    colorVar: 'var(--color-rose)',
    badge: 'Mastery',
  },
  study_guide: {
    label: 'Smart Study Guide',
    shortLabel: 'Study Guide',
    description: 'Structured topic cheat sheet with key terms & takeaways.',
    colorVar: 'var(--color-teal)',
    badge: 'Review',
  },
};

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getAllDefs(topics: DetectedTopic[]): { def: DefinitionPair; topic: DetectedTopic }[] {
  const out: { def: DefinitionPair; topic: DetectedTopic }[] = [];
  for (const topic of topics) {
    for (const def of topic.definitions) {
      out.push({ def, topic });
    }
  }
  return out;
}

function pickDistractors(
  target: DefinitionPair,
  pool: { def: DefinitionPair; topic: DetectedTopic }[],
  mode: 'term' | 'definition',
  fallbackTerms: string[]
): string[] {
  const targetVal = mode === 'term' ? target.term.toLowerCase() : target.definition.toLowerCase();
  const sameTopic = pool.filter(
    (p) =>
      p.def.id !== target.id &&
      p.topic.id === target.topicId &&
      (mode === 'term'
        ? p.def.term.toLowerCase() !== targetVal
        : p.def.definition.toLowerCase() !== targetVal)
  );
  const otherTopic = pool.filter(
    (p) =>
      p.def.id !== target.id &&
      p.topic.id !== target.topicId &&
      (mode === 'term'
        ? p.def.term.toLowerCase() !== targetVal
        : p.def.definition.toLowerCase() !== targetVal)
  );

  const candidates = [...shuffle(sameTopic), ...shuffle(otherTopic)];
  const picks: string[] = [];
  const used = new Set<string>([targetVal]);

  for (const c of candidates) {
    const val = mode === 'term' ? c.def.term : c.def.definition;
    const key = val.toLowerCase();
    if (!used.has(key)) {
      used.add(key);
      picks.push(val);
    }
    if (picks.length === 3) break;
  }

  if (picks.length < 3 && mode === 'term') {
    for (const ft of shuffle(fallbackTerms)) {
      const cap = ft.charAt(0).toUpperCase() + ft.slice(1);
      if (!used.has(cap.toLowerCase())) {
        used.add(cap.toLowerCase());
        picks.push(cap);
      }
      if (picks.length === 3) break;
    }
  }

  while (picks.length < 3) {
    picks.push(
      mode === 'term'
        ? `Alternative concept ${picks.length + 1}`
        : `A process unrelated to ${target.term.toLowerCase()}`
    );
  }

  return picks;
}

function buildQuizItems(
  topics: DetectedTopic[],
  allMaterialTopics: DetectedTopic[],
  difficultyFilter: Difficulty | 'all',
  limit: number
): QuizQuestion[] {
  const pool = getAllDefs(topics);
  const distractorPool = getAllDefs(allMaterialTopics);
  const fallbackTerms = allMaterialTopics.flatMap((t) => t.keywords);
  const items: QuizQuestion[] = [];

  for (let i = 0; i < pool.length; i++) {
    const { def, topic } = pool[i];
    if (difficultyFilter !== 'all' && def.difficulty !== difficultyFilter && pool.length >= 6) {
      continue;
    }

    const askTerm = i % 2 === 0;
    if (askTerm) {
      const distractors = pickDistractors(def, distractorPool, 'term', fallbackTerms);
      const options = shuffle([def.term, ...distractors]);
      items.push({
        id: uid('q'),
        kind: 'quiz',
        topicId: topic.id,
        topicTitle: topic.title,
        difficulty: def.difficulty,
        prompt: `Which term best matches this description?\n"${def.definition.replace(/\.$/, '')}"`,
        options,
        correctIndex: options.indexOf(def.term),
        explanation: `${def.term}: ${def.definition}`,
        hint: `Starts with "${def.term[0].toUpperCase()}" (${def.term.length} chars) — from ${topic.title}.`,
        sourceTerm: def.term,
      });
    } else {
      const distractors = pickDistractors(def, distractorPool, 'definition', fallbackTerms);
      const options = shuffle([def.definition, ...distractors]);
      items.push({
        id: uid('q'),
        kind: 'quiz',
        topicId: topic.id,
        topicTitle: topic.title,
        difficulty: def.difficulty,
        prompt: `What best describes "${def.term}"?`,
        options,
        correctIndex: options.indexOf(def.definition),
        explanation: `${def.term}: ${def.definition}`,
        hint: `Focus on its primary role inside "${topic.title}".`,
        sourceTerm: def.term,
      });
    }
  }

  // Supplement from key facts if fewer definitions than requested
  if (items.length < limit) {
    for (const topic of topics) {
      for (const fact of topic.facts) {
        if (!fact.keyTerm || fact.keyTerm.length < 3) continue;
        const regex = new RegExp(`\\b${escapeRegExp(fact.keyTerm)}\\b`, 'i');
        if (!regex.test(fact.text)) continue;
        const blanked = fact.text.replace(regex, '________');
        const target = fact.text.match(regex)?.[0] ?? fact.keyTerm;
        const distractors = shuffle(
          fallbackTerms.filter((k) => k.toLowerCase() !== target.toLowerCase())
        )
          .slice(0, 3)
          .map((k) => k.charAt(0).toUpperCase() + k.slice(1));
        if (distractors.length < 3) continue;
        const options = shuffle([target, ...distractors]);
        items.push({
          id: uid('q'),
          kind: 'quiz',
          topicId: topic.id,
          topicTitle: topic.title,
          difficulty: fact.difficulty,
          prompt: `Complete the statement from your notes:\n"${blanked}"`,
          options,
          correctIndex: options.indexOf(target),
          explanation: fact.text,
          hint: `Review "${topic.title}" concepts.`,
          sourceTerm: target,
        });
      }
    }
  }

  return shuffle(items).slice(0, limit);
}

function buildFlashcardItems(
  topics: DetectedTopic[],
  difficultyFilter: Difficulty | 'all',
  limit: number
): FlashcardItem[] {
  const pool = getAllDefs(topics);
  const items: FlashcardItem[] = [];

  for (const { def, topic } of pool) {
    if (difficultyFilter !== 'all' && def.difficulty !== difficultyFilter && pool.length >= 6) {
      continue;
    }
    items.push({
      id: uid('fc'),
      kind: 'flashcards',
      topicId: topic.id,
      topicTitle: topic.title,
      difficulty: def.difficulty,
      front: def.term,
      back: def.definition,
      hint: `Topic: ${topic.title} • Starts with "${def.term[0].toUpperCase()}"`,
      example: def.sentence !== `${def.term}: ${def.definition}` ? def.sentence : undefined,
      sourceTerm: def.term,
    });
  }

  if (items.length < limit) {
    for (const topic of topics) {
      for (const fact of topic.facts) {
        items.push({
          id: uid('fc'),
          kind: 'flashcards',
          topicId: topic.id,
          topicTitle: topic.title,
          difficulty: fact.difficulty,
          front: `Key concept in ${topic.title}: explain "${fact.keyTerm}"`,
          back: fact.text,
          hint: `Related keywords: ${topic.keywords.slice(0, 3).join(', ')}`,
          sourceTerm: fact.keyTerm,
        });
      }
    }
  }

  return shuffle(items).slice(0, limit);
}

function buildTrueFalseItems(
  topics: DetectedTopic[],
  allMaterialTopics: DetectedTopic[],
  limit: number
): TrueFalseItem[] {
  const pool = getAllDefs(topics);
  const globalPool = getAllDefs(allMaterialTopics);
  const items: TrueFalseItem[] = [];

  pool.forEach(({ def, topic }, idx) => {
    const makeFalse = idx % 2 === 1 && globalPool.length >= 2;
    if (makeFalse) {
      const others = globalPool.filter((g) => g.def.id !== def.id);
      const swapped = others[Math.floor(Math.random() * others.length)].def;
      items.push({
        id: uid('tf'),
        kind: 'true_false',
        topicId: topic.id,
        topicTitle: topic.title,
        difficulty: def.difficulty,
        statement: `${def.term} is defined as: ${swapped.definition}`,
        isTrue: false,
        explanation: `False. That actually describes ${swapped.term}.`,
        correction: `${def.term}: ${def.definition}`,
        sourceTerm: def.term,
      });
    } else {
      items.push({
        id: uid('tf'),
        kind: 'true_false',
        topicId: topic.id,
        topicTitle: topic.title,
        difficulty: def.difficulty,
        statement: `${def.term} is defined as: ${def.definition}`,
        isTrue: true,
        explanation: `True! This matches your notes on ${topic.title}.`,
        sourceTerm: def.term,
      });
    }
  });

  // Also add fact-based T/F statements if needed
  if (items.length < limit) {
    for (const topic of topics) {
      for (const fact of topic.facts) {
        items.push({
          id: uid('tf'),
          kind: 'true_false',
          topicId: topic.id,
          topicTitle: topic.title,
          difficulty: fact.difficulty,
          statement: fact.text,
          isTrue: true,
          explanation: `True — taken directly from ${topic.title}.`,
          sourceTerm: fact.keyTerm,
        });
      }
    }
  }

  return shuffle(items).slice(0, limit);
}

function buildFillBlankItems(topics: DetectedTopic[], limit: number): FillBlankItem[] {
  const pool = getAllDefs(topics);
  const items: FillBlankItem[] = [];

  for (const { def, topic } of pool) {
    const cleanDef = def.definition.replace(/\.$/, '');
    const wordHint = def.term
      .split(/\s+/)
      .map((w) => `${w[0]}${'_'.repeat(Math.max(1, w.length - 1))}`)
      .join(' ');
    items.push({
      id: uid('fb'),
      kind: 'fill_blank',
      topicId: topic.id,
      topicTitle: topic.title,
      difficulty: def.difficulty,
      sentenceWithBlank: `________ : ${cleanDef}.`,
      answer: def.term,
      acceptableAnswers: [def.term.toLowerCase()],
      hint: `Pattern: ${wordHint} (${topic.title})`,
      explanation: `${def.term}: ${def.definition}`,
      sourceTerm: def.term,
    });
  }

  if (items.length < limit) {
    for (const topic of topics) {
      for (const fact of topic.facts) {
        if (!fact.keyTerm || fact.keyTerm.length < 3) continue;
        const re = new RegExp(`\\b${escapeRegExp(fact.keyTerm)}\\b`, 'i');
        const match = fact.text.match(re);
        if (!match) continue;
        const answer = match[0];
        items.push({
          id: uid('fb'),
          kind: 'fill_blank',
          topicId: topic.id,
          topicTitle: topic.title,
          difficulty: fact.difficulty,
          sentenceWithBlank: fact.text.replace(re, '________'),
          answer,
          acceptableAnswers: [answer.toLowerCase()],
          hint: `Starts with "${answer[0].toUpperCase()}", ${answer.length} letters (${topic.title})`,
          explanation: fact.text,
          sourceTerm: answer,
        });
      }
    }
  }

  return shuffle(items).slice(0, limit);
}

function buildMatchingItems(topics: DetectedTopic[], limit: number): MatchingItem[] {
  const pool = getAllDefs(topics);
  const clamped = Math.min(limit, 12);
  const items: MatchingItem[] = pool.map(({ def, topic }) => ({
    id: uid('mt'),
    kind: 'matching',
    topicId: topic.id,
    topicTitle: topic.title,
    difficulty: def.difficulty,
    term: def.term,
    definition: def.definition,
    sourceTerm: def.term,
  }));
  return shuffle(items).slice(0, Math.max(4, clamped));
}

function extractImportantWords(sentence: string, exclude: string): string[] {
  const stop = new Set([
    'the', 'and', 'for', 'that', 'with', 'from', 'into', 'this', 'are', 'was', 'were', 'have',
    'has', 'had', 'their', 'which', 'when', 'where', 'while', 'about', 'through', 'during',
    'most', 'more', 'other', 'such', 'also', 'can', 'will', 'uses', 'used', 'using', 'allows',
    'causes', 'makes', 'inside', 'between', 'under', 'over', 'within', 'without', 'its', 'one',
  ]);
  const ex = exclude.toLowerCase();
  return Array.from(
    new Set(
      sentence
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !stop.has(w) && !ex.includes(w))
    )
  ).slice(0, 6);
}

function buildShortAnswerItems(topics: DetectedTopic[], limit: number): ShortAnswerItem[] {
  const pool = getAllDefs(topics);
  const items: ShortAnswerItem[] = pool.map(({ def, topic }) => ({
    id: uid('sa'),
    kind: 'short_answer',
    topicId: topic.id,
    topicTitle: topic.title,
    difficulty: def.difficulty,
    prompt: `In your own words, define or explain "${def.term}" and its role in ${topic.title}.`,
    referenceAnswer: def.definition,
    requiredKeywords: extractImportantWords(def.definition, def.term),
    explanation: `${def.term}: ${def.definition}`,
    sourceTerm: def.term,
  }));
  return shuffle(items).slice(0, limit);
}

function buildStudyGuideItems(topics: DetectedTopic[]): StudyGuideSection[] {
  return topics.map((topic) => ({
    id: uid('sg'),
    kind: 'study_guide',
    topicId: topic.id,
    topicTitle: topic.title,
    difficulty: topic.difficulty,
    summary: topic.summary,
    keyTakeaways: topic.facts.slice(0, 4).map((f) => f.text),
    terms: topic.definitions.map((d) => ({ term: d.term, definition: d.definition })),
    keywords: topic.keywords,
    weightPct: topic.weightPct,
  }));
}

export interface GenerateActivityOptions {
  material: StudyMaterial;
  type: ActivityType;
  topicIds?: string[];
  itemCount?: number;
  difficultyFilter?: Difficulty | 'all';
  timerMinutes?: number;
  title?: string;
  origin?: ActivitySet['origin'];
}

export function generateActivitySet(opts: GenerateActivityOptions): ActivitySet {
  const {
    material,
    type,
    itemCount = type === 'matching' ? 8 : 10,
    difficultyFilter = 'all',
    timerMinutes,
    origin = 'manual',
  } = opts;

  const selectedTopics =
    opts.topicIds && opts.topicIds.length > 0
      ? material.topics.filter((t) => opts.topicIds!.includes(t.id))
      : material.topics;
  const activeTopics = selectedTopics.length > 0 ? selectedTopics : material.topics;

  let items: ActivityItem[] = [];
  if (type === 'quiz') {
    items = buildQuizItems(activeTopics, material.topics, difficultyFilter, itemCount);
  } else if (type === 'flashcards') {
    items = buildFlashcardItems(activeTopics, difficultyFilter, itemCount);
  } else if (type === 'true_false') {
    items = buildTrueFalseItems(activeTopics, material.topics, itemCount);
  } else if (type === 'fill_blank') {
    items = buildFillBlankItems(activeTopics, itemCount);
  } else if (type === 'matching') {
    items = buildMatchingItems(activeTopics, itemCount);
  } else if (type === 'short_answer') {
    items = buildShortAnswerItems(activeTopics, itemCount);
  } else if (type === 'study_guide') {
    items = buildStudyGuideItems(activeTopics);
  }

  const now = Date.now();
  const meta = ACTIVITY_META[type];
  const scopeLabel =
    activeTopics.length === material.topics.length
      ? 'All Topics'
      : activeTopics.length === 1
        ? activeTopics[0].title
        : `${activeTopics.length} Topics`;

  return {
    id: uid('act'),
    materialId: material.id,
    materialTitle: material.title,
    type,
    title: opts.title ?? `${material.title} — ${meta.shortLabel} (${scopeLabel})`,
    description: meta.description,
    topicIds: activeTopics.map((t) => t.id),
    topicTitles: activeTopics.map((t) => t.title),
    difficultyFilter,
    items,
    itemCount: items.length,
    timerMinutes,
    createdAt: now,
    updatedAt: now,
    attemptCount: 0,
    status: 'not_started',
    origin,
  };
}

export function generateMissedItemsFlashcards(
  material: StudyMaterial,
  missed: { prompt: string; correctAnswer: string; topicId: string; topicTitle: string; explanation?: string; sourceTerm?: string }[],
  sourceActivityTitle: string
): ActivitySet {
  const now = Date.now();
  const items: FlashcardItem[] = missed.map((m) => ({
    id: uid('fc'),
    kind: 'flashcards',
    topicId: m.topicId,
    topicTitle: m.topicTitle,
    difficulty: 'core',
    front: m.sourceTerm || m.prompt,
    back: m.explanation || m.correctAnswer,
    hint: `Missed from ${sourceActivityTitle} • Topic: ${m.topicTitle}`,
    sourceTerm: m.sourceTerm,
  }));

  const uniqueTopicIds = Array.from(new Set(missed.map((m) => m.topicId)));
  const uniqueTopicTitles = Array.from(new Set(missed.map((m) => m.topicTitle)));

  return {
    id: uid('act'),
    materialId: material.id,
    materialTitle: material.title,
    type: 'flashcards',
    title: `Review Deck — Missed Items (${sourceActivityTitle.slice(0, 28)})`,
    description: 'Targeted flashcards created automatically from items you missed.',
    topicIds: uniqueTopicIds,
    topicTitles: uniqueTopicTitles,
    difficultyFilter: 'all',
    items,
    itemCount: items.length,
    createdAt: now,
    updatedAt: now,
    attemptCount: 0,
    status: 'not_started',
    origin: 'missed_items',
  };
}

// Optional AI enhancement hook (uses user's own API key when configured; falls back gracefully)
export async function tryGenerateAIEnhancedQuiz(
  material: StudyMaterial,
  topicIds: string[],
  itemCount: number,
  settings: AppSettings
): Promise<ActivitySet | null> {
  if (settings.aiProvider === 'local' || !settings.aiApiKey.trim()) {
    return null;
  }

  const selectedTopics = material.topics.filter((t) => topicIds.includes(t.id));
  const active = selectedTopics.length > 0 ? selectedTopics : material.topics;
  const excerpt = active
    .map((t) => `## ${t.title} [id:${t.id}]\n${t.content.slice(0, 1200)}`)
    .join('\n\n')
    .slice(0, 7500);

  const prompt = `Create ${itemCount} high-quality multiple choice quiz questions strictly from these study notes. Return ONLY valid JSON array with objects: {"topicId":"...","prompt":"...","options":["A","B","C","D"],"correctIndex":0,"explanation":"...","difficulty":"foundational|core|challenge","sourceTerm":"..."}.\n\nNOTES:\n${excerpt}`;

  try {
    let rawJson = '';
    if (settings.aiProvider === 'gemini') {
      const model = settings.aiModel || 'gemini-2.5-flash';
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(settings.aiApiKey.trim())}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        }
      );
      if (!res.ok) return null;
      const data = await res.json();
      rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    } else if (settings.aiProvider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${settings.aiApiKey.trim()}`,
        },
        body: JSON.stringify({
          model: settings.aiModel || 'gpt-4o-mini',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.4,
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      rawJson = data?.choices?.[0]?.message?.content ?? '';
    }

    const cleaned = rawJson.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
    const parsed = JSON.parse(cleaned) as Array<{
      topicId: string;
      prompt: string;
      options: string[];
      correctIndex: number;
      explanation: string;
      difficulty?: Difficulty;
      sourceTerm?: string;
    }>;

    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const topicMap = new Map(active.map((t) => [t.id, t]));
    const items: QuizQuestion[] = parsed
      .filter((q) => q.prompt && Array.isArray(q.options) && q.options.length >= 2)
      .map((q) => {
        const topic = topicMap.get(q.topicId) ?? active[0];
        return {
          id: uid('q'),
          kind: 'quiz',
          topicId: topic.id,
          topicTitle: topic.title,
          difficulty: q.difficulty ?? 'core',
          prompt: q.prompt,
          options: q.options.slice(0, 4),
          correctIndex: Math.min(Math.max(0, q.correctIndex), Math.min(3, q.options.length - 1)),
          explanation: q.explanation || '',
          sourceTerm: q.sourceTerm,
        };
      });

    if (items.length === 0) return null;
    const now = Date.now();
    return {
      id: uid('act'),
      materialId: material.id,
      materialTitle: material.title,
      type: 'quiz',
      title: `${material.title} — AI Quiz (${active.length} Topics)`,
      description: 'AI-enhanced multiple choice quiz grounded directly in your uploaded notes.',
      topicIds: active.map((t) => t.id),
      topicTitles: active.map((t) => t.title),
      difficultyFilter: 'all',
      items,
      itemCount: items.length,
      createdAt: now,
      updatedAt: now,
      attemptCount: 0,
      status: 'not_started',
      origin: 'ai_enhanced',
    };
  } catch {
    return null;
  }
}

// Fuzzy string matching for Fill in the Blank (handles minor spelling slips)
export function isCloseTextMatch(userInput: string, acceptable: string[]): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  const a = norm(userInput);
  if (!a) return false;

  for (const rawTarget of acceptable) {
    const b = norm(rawTarget);
    if (a === b) return true;
    if (b.length >= 6) {
      const dist = levenshtein(a, b);
      if (dist <= (b.length >= 10 ? 2 : 1)) return true;
    }
  }
  return false;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

// Keyword rubric evaluation for Short Answer
export function evaluateShortAnswer(
  userText: string,
  requiredKeywords: string[]
): { score: number; hitKeywords: string[]; missedKeywords: string[]; isCorrect: boolean } {
  const normalized = userText.toLowerCase();
  if (requiredKeywords.length === 0) {
    const hasSubstance = normalized.trim().split(/\s+/).length >= 4;
    return {
      score: hasSubstance ? 1 : 0,
      hitKeywords: [],
      missedKeywords: [],
      isCorrect: hasSubstance,
    };
  }

  const hit: string[] = [];
  const missed: string[] = [];
  for (const kw of requiredKeywords) {
    const stem = kw.length >= 5 ? kw.slice(0, kw.length - 1) : kw;
    if (normalized.includes(kw) || (stem.length >= 4 && normalized.includes(stem))) {
      hit.push(kw);
    } else {
      missed.push(kw);
    }
  }
  const ratio = hit.length / requiredKeywords.length;
  return {
    score: ratio,
    hitKeywords: hit,
    missedKeywords: missed,
    isCorrect: ratio >= 0.5,
  };
}
