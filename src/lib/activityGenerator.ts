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
    label: 'Multiple Choice Exam',
    shortLabel: 'Quiz',
    description: 'College-level conceptual, scenario, and comparison questions.',
    colorVar: 'var(--color-accent)',
    badge: 'Diagnostic',
  },
  flashcards: {
    label: 'Spaced Repetition Flashcards',
    shortLabel: 'Flashcards',
    description: 'Active recall deck with Leitner rating (Again / Hard / Good / Easy).',
    colorVar: 'var(--color-violet)',
    badge: 'Retention',
  },
  true_false: {
    label: 'True / False Challenge',
    shortLabel: 'True / False',
    description: 'Evaluate conceptual statements and catch subtle misconceptions.',
    colorVar: 'var(--color-sky)',
    badge: 'Speed',
  },
  fill_blank: {
    label: 'Fill in the Blank',
    shortLabel: 'Cloze',
    description: 'Complete key technical statements with typo-tolerant grading.',
    colorVar: 'var(--color-amber)',
    badge: 'Recall',
  },
  matching: {
    label: 'Matching Pairs Challenge',
    shortLabel: 'Matching',
    description: 'Pair concepts with their accurate descriptions against the clock.',
    colorVar: 'var(--color-emerald)',
    badge: 'Game',
  },
  short_answer: {
    label: 'Short Answer Response',
    shortLabel: 'Short Answer',
    description: 'Explain concepts in your own words with rubric-based feedback.',
    colorVar: 'var(--color-rose)',
    badge: 'Mastery',
  },
  study_guide: {
    label: 'Structured Study Guide',
    shortLabel: 'Study Guide',
    description: 'Topic-by-topic concept sheet with review progress tracking.',
    colorVar: 'var(--color-teal)',
    badge: 'Review',
  },
};

// ---------- Domain Detection (calibrates exam voice to the subject matter) ----------

type AcademicDomain =
  | 'medicine'
  | 'engineering'
  | 'cs'
  | 'biology'
  | 'history'
  | 'economics'
  | 'general';

function detectDomain(topics: DetectedTopic[]): AcademicDomain {
  const sample = topics
    .map((t) => `${t.title} ${t.keywords.join(' ')} ${t.content.slice(0, 600)}`)
    .join(' ')
    .toLowerCase();

  const score = (words: string[]) =>
    words.reduce((acc, w) => acc + (sample.includes(w) ? 1 : 0), 0);

  const scores: [AcademicDomain, number][] = [
    ['medicine', score(['ecg', 'ekg', 'cardiac', 'systole', 'diastole', 'murmur', 'valve', 'ventricle', 'atrial', 'patient', 'auscultation', 'clinical', 'qrs', 'artery', 'conduction', 'symptom'])],
    ['engineering', score(['arduino', 'sensor', 'actuator', 'circuit', 'voltage', 'ethernet', 'mqtt', 'node-red', 'microcontroller', 'shield', 'pin', 'baud', 'led', 'iot', 'relay', 'breadboard'])],
    ['cs', score(['process', 'thread', 'scheduling', 'deadlock', 'paging', 'kernel', 'virtual memory', 'mutex', 'semaphore', 'algorithm', 'compiler', 'cache', 'database', 'latency'])],
    ['biology', score(['cell', 'mitochondria', 'ribosome', 'photosynthesis', 'chlorophyll', 'dna', 'rna', 'mrna', 'mitosis', 'meiosis', 'chromosome', 'protein', 'enzyme', 'organelle'])],
    ['history', score(['century', 'revolution', 'industrial', 'empire', 'treaty', 'labor', 'factory', 'parliament', 'reform', 'war', 'colonial', 'enclosure', 'railroad'])],
    ['economics', score(['supply', 'demand', 'equilibrium', 'inflation', 'gdp', 'market', 'elasticity', 'monopoly', 'fiscal', 'monetary', 'price', 'marginal', 'revenue'])],
  ];

  scores.sort((a, b) => b[1] - a[1]);
  return scores[0][1] >= 3 ? scores[0][0] : 'general';
}

// ---------- Linguistic Cleanup Helpers ----------

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripTrailingPeriod(s: string): string {
  return s.trim().replace(/[.]+$/, '');
}

function lowerFirst(s: string): string {
  const t = s.trim();
  if (!t) return '';
  // Keep acronyms & proper-ish uppercase intact (e.g. "DNA", "AV", "MQTT", "S1", "Node-RED")
  if (/^[A-Z]{2,}/.test(t) || /^[A-Z]\d/.test(t) || /^Node-RED|^IoT|^Wi-Fi|^Arduino|^James|^Eli/.test(t)) {
    return t;
  }
  return t[0].toLowerCase() + t.slice(1);
}

function capitalizeFirst(s: string): string {
  const t = s.trim();
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}

function cleanDefinitionBody(def: string): string {
  return def
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^(is|are|was|were|refers to|means|describes)\s+/i, '')
    .replace(/\.+$/, '');
}

function cleanChapterLabel(title: string): string {
  return title.replace(/^chapter\s+\d+:\s*/i, '').trim() || title;
}

// Strip awkward non-factual / meta fragments from questions
function isNaturalDefinition(d: DefinitionPair): boolean {
  if (!d.term || !d.definition) return false;
  if (d.term.length < 3 || d.definition.length < 18) return false;
  if (/\.{3,}/.test(d.definition)) return false;
  if (/\b(figure|fig\.|table|listing|chapter|section)\s+\d+/i.test(d.term)) return false;
  if (/\b(in this chapter|you will|as shown|see above|see below|click here|your graph|your project|in total there are)\b/i.test(d.definition)) {
    return false;
  }
  if (/^(also|further|however|therefore|next|then|here|there|for example|this is|it is)\b/i.test(d.definition)) {
    return false;
  }
  return true;
}

// ---------- Academic Distractor Ranker (inspired by holi-lab/distractor-generator) ----------

function getAllDefs(topics: DetectedTopic[]): { def: DefinitionPair; topic: DetectedTopic }[] {
  const out: { def: DefinitionPair; topic: DetectedTopic }[] = [];
  for (const topic of topics) {
    for (const def of topic.definitions) {
      if (isNaturalDefinition(def)) out.push({ def, topic });
    }
  }
  return out;
}

/**
 * Ranks candidate distractors by:
 *  1. Same-topic proximity (harder, misconception-prone)
 *  2. Word-count & character-length parity (prevents "pick the longest/shortest" giveaways)
 *  3. Avoiding substring leaks (distractor never contains or matches target)
 */
function pickSmartDistractors(
  target: DefinitionPair,
  pool: { def: DefinitionPair; topic: DetectedTopic }[],
  mode: 'term' | 'definition',
  fallbackTerms: string[]
): string[] {
  const targetVal = mode === 'term' ? target.term : target.definition;
  const targetLower = targetVal.toLowerCase();
  const targetLen = targetVal.length;
  const targetWords = targetVal.split(/\s+/).length;

  const ranked = pool
    .filter((p) => p.def.id !== target.id)
    .map((p) => {
      const candidate = mode === 'term' ? p.def.term : p.def.definition;
      const candLower = candidate.toLowerCase();
      if (candLower === targetLower) return null;
      // Avoid obvious substring overlap
      if (candLower.includes(targetLower) || targetLower.includes(candLower)) return null;
      // Avoid leaking the target term inside a distractor definition
      if (mode === 'definition' && target.term.length >= 4 && candLower.includes(target.term.toLowerCase())) {
        return null;
      }

      const sameTopicBonus = p.topic.id === target.topicId ? 3.5 : 0;
      const lenRatio = Math.min(candidate.length, targetLen) / Math.max(candidate.length, targetLen, 1);
      const wordDiff = Math.abs(candidate.split(/\s+/).length - targetWords);
      const parityScore = lenRatio * 2.5 - wordDiff * 0.25;
      // Light jitter keeps repeated quiz generations fresh while preserving quality ranking
      const score = sameTopicBonus + parityScore + Math.random() * 0.8;
      return { value: candidate, score };
    })
    .filter((x): x is { value: string; score: number } => x !== null)
    .sort((a, b) => b.score - a.score);

  const picks: string[] = [];
  const used = new Set<string>([targetLower]);
  for (const r of ranked) {
    const k = r.value.toLowerCase();
    if (!used.has(k)) {
      used.add(k);
      picks.push(r.value);
    }
    if (picks.length === 3) break;
  }

  // Fallback for sparse short-text files: use genuine domain keywords (never placeholder text)
  if (picks.length < 3 && mode === 'term') {
    for (const ft of shuffle(fallbackTerms)) {
      const cand = capitalizeFirst(ft);
      const k = cand.toLowerCase();
      if (!used.has(k) && !targetLower.includes(k) && !k.includes(targetLower)) {
        used.add(k);
        picks.push(cand);
      }
      if (picks.length === 3) break;
    }
  }

  return picks;
}

// ---------- Varied College Entry-Level Question Stems (Bloom's Taxonomy) ----------

function scenarioLead(domain: AcademicDomain, subjectLabel: string): string {
  const leads: Record<AcademicDomain, string[]> = {
    medicine: [
      'During a clinical assessment, a patient displays findings linked to',
      'On a physical exam, a clinician notes characteristics of',
      'While evaluating cardiovascular physiology, a student encounters',
    ],
    engineering: [
      'While prototyping a system in the lab, an engineer works with',
      'During hardware debugging, a technician investigates',
      'In an embedded project involving ' + subjectLabel + ', the design relies on',
    ],
    cs: [
      'When designing a multi-user system, a developer deals with',
      'During systems analysis, a programmer encounters',
      'When evaluating runtime performance, an engineer observes',
    ],
    biology: [
      'During an introductory lab investigation, students observe',
      'At the cellular level, a researcher studies',
      'When tracing molecular processes in living organisms, students examine',
    ],
    history: [
      'When examining historical change, historians highlight',
      'During the era of ' + subjectLabel + ', society experienced',
      'In analyzing the causes of major economic shifts, scholars point to',
    ],
    economics: [
      'When evaluating market behavior, an economist observes',
      'In a competitive market model, analysts track',
      'As incentives shift across producers and consumers, markets exhibit',
    ],
    general: [
      'In the study of ' + subjectLabel + ', learners encounter',
      'When applying core principles of ' + subjectLabel + ', students analyze',
      'In a real-world case involving ' + subjectLabel + ', one observes',
    ],
  };
  const list = leads[domain];
  return list[Math.floor(Math.random() * list.length)];
}

function buildQuizItems(
  topics: DetectedTopic[],
  allMaterialTopics: DetectedTopic[],
  difficultyFilter: Difficulty | 'all',
  limit: number
): QuizQuestion[] {
  const pool = getAllDefs(topics);
  const distractorPool = getAllDefs(allMaterialTopics);
  const fallbackTerms = Array.from(new Set(allMaterialTopics.flatMap((t) => t.keywords)));
  const domain = detectDomain(allMaterialTopics);
  const items: QuizQuestion[] = [];

  for (let i = 0; i < pool.length; i++) {
    const { def, topic } = pool[i];
    if (difficultyFilter !== 'all' && def.difficulty !== difficultyFilter && pool.length >= 6) {
      continue;
    }

    const subj = cleanChapterLabel(topic.title);
    const body = lowerFirst(cleanDefinitionBody(def.definition));
    const style = i % 4; // Rotate Bloom's levels: Remember / Understand / Apply / Analyze

    if (style === 0) {
      // Style A: Concept Identification (natural wording)
      const distractors = pickSmartDistractors(def, distractorPool, 'term', fallbackTerms);
      if (distractors.length < 3) continue;
      const options = shuffle([def.term, ...distractors]);
      items.push({
        id: uid('q'),
        kind: 'quiz',
        topicId: topic.id,
        topicTitle: topic.title,
        difficulty: def.difficulty,
        prompt: `Which term correctly describes ${body}?`,
        options,
        correctIndex: options.indexOf(def.term),
        explanation: `${def.term} refers to ${body}.`,
        hint: `Consider the core concepts of ${subj}.`,
        sourceTerm: def.term,
      });
    } else if (style === 1) {
      // Style B: Understanding / Function
      const distractors = pickSmartDistractors(def, distractorPool, 'definition', fallbackTerms);
      if (distractors.length < 3) continue;
      const options = shuffle([def.definition, ...distractors]);
      const stems = [
        `What is the primary role or characteristic of ${def.term}?`,
        `Which statement accurately describes ${def.term}?`,
        `How is ${def.term} best characterized?`,
      ];
      items.push({
        id: uid('q'),
        kind: 'quiz',
        topicId: topic.id,
        topicTitle: topic.title,
        difficulty: def.difficulty,
        prompt: stems[i % stems.length],
        options,
        correctIndex: options.indexOf(def.definition),
        explanation: `${def.term}: ${def.definition}`,
        hint: `Think about what distinguishes ${def.term} from closely related terms in ${subj}.`,
        sourceTerm: def.term,
      });
    } else if (style === 2) {
      // Style C: Applied / Scenario-Based (Bloom's Apply)
      const distractors = pickSmartDistractors(def, distractorPool, 'term', fallbackTerms);
      if (distractors.length < 3) continue;
      const options = shuffle([def.term, ...distractors]);
      const lead = scenarioLead(domain, subj);
      items.push({
        id: uid('q'),
        kind: 'quiz',
        topicId: topic.id,
        topicTitle: topic.title,
        difficulty: def.difficulty === 'foundational' ? 'core' : def.difficulty,
        prompt: `${lead} ${body}. Which concept applies here?`,
        options,
        correctIndex: options.indexOf(def.term),
        explanation: `That scenario directly illustrates ${def.term} — ${body}.`,
        hint: `Match the behavior described to its technical term.`,
        sourceTerm: def.term,
      });
    } else {
      // Style D: Comparative Distinction (Bloom's Analyze)
      const sibling = distractorPool.find(
        (p) =>
          p.def.id !== def.id &&
          p.topic.id === topic.id &&
          p.def.term.toLowerCase() !== def.term.toLowerCase()
      );
      const distractors = pickSmartDistractors(def, distractorPool, 'definition', fallbackTerms);
      if (distractors.length < 3) continue;
      const options = shuffle([def.definition, ...distractors]);
      const prompt = sibling
        ? `Compared with ${sibling.def.term}, which description specifically applies to ${def.term}?`
        : `Which description most precisely identifies ${def.term} rather than related concepts in ${subj}?`;
      items.push({
        id: uid('q'),
        kind: 'quiz',
        topicId: topic.id,
        topicTitle: topic.title,
        difficulty: 'challenge',
        prompt,
        options,
        correctIndex: options.indexOf(def.definition),
        explanation: sibling
          ? `${def.term} is characterized by: ${def.definition} By contrast, ${sibling.def.term}: ${sibling.def.definition}`
          : `${def.term}: ${def.definition}`,
        hint: sibling
          ? `Eliminate the option that describes ${sibling.def.term} instead.`
          : `Focus on the defining feature unique to ${def.term}.`,
        sourceTerm: def.term,
      });
    }
  }

  // Supplement naturally from key facts ONLY when fewer definition-based questions exist
  if (items.length < limit) {
    for (const topic of topics) {
      for (const fact of topic.facts) {
        if (!fact.keyTerm || fact.keyTerm.length < 3) continue;
        if (/\.{3,}|\b(figure|table|listing|chapter)\s+\d+/i.test(fact.text)) continue;
        const regex = new RegExp(`\\b${escapeRegExp(fact.keyTerm)}\\b`, 'i');
        const match = fact.text.match(regex);
        if (!match) continue;
        const target = match[0];
        const blanked = fact.text.replace(regex, '________');
        const targetNorm = target.toLowerCase().replace(/s$/, '');
        const distractors = shuffle(
          fallbackTerms.filter((k) => {
            const kn = k.toLowerCase().replace(/s$/, '');
            return k.length >= 3 && kn !== targetNorm && !kn.includes(targetNorm) && !targetNorm.includes(kn);
          })
        )
          .filter((k, idx, arr) => arr.findIndex((x) => x.toLowerCase().replace(/s$/, '') === k.toLowerCase().replace(/s$/, '')) === idx)
          .slice(0, 3)
          .map((k) => capitalizeFirst(k));
        if (distractors.length < 3) continue;
        const options = shuffle([target, ...distractors]);
        items.push({
          id: uid('q'),
          kind: 'quiz',
          topicId: topic.id,
          topicTitle: topic.title,
          difficulty: fact.difficulty,
          prompt: `Which term best completes the following statement?\n"${blanked}"`,
          options,
          correctIndex: options.indexOf(target),
          explanation: fact.text,
          hint: `Look at the context clues around the blank.`,
          sourceTerm: target,
        });
      }
    }
  }

  // QA self-check: ensure 4 unique, non-empty options on every question
  const verified = items.filter((q) => {
    const uniq = new Set(q.options.map((o) => o.trim().toLowerCase()));
    return q.options.length === 4 && uniq.size === 4 && q.correctIndex >= 0 && q.correctIndex < 4;
  });

  return shuffle(verified).slice(0, limit);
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
    const subj = cleanChapterLabel(topic.title);
    items.push({
      id: uid('fc'),
      kind: 'flashcards',
      topicId: topic.id,
      topicTitle: topic.title,
      difficulty: def.difficulty,
      front: def.term,
      back: def.definition,
      hint: `Topic: ${subj} · Starts with "${def.term[0].toUpperCase()}"`,
      example:
        def.sentence && def.sentence.length > def.definition.length + 10
          ? def.sentence
          : undefined,
      sourceTerm: def.term,
    });
  }

  if (items.length < limit) {
    for (const topic of topics) {
      for (const fact of topic.facts) {
        if (/\.{3,}|\b(figure|table|listing)\s+\d+/i.test(fact.text)) continue;
        items.push({
          id: uid('fc'),
          kind: 'flashcards',
          topicId: topic.id,
          topicTitle: topic.title,
          difficulty: fact.difficulty,
          front: `Explain the role or significance of ${fact.keyTerm}.`,
          back: fact.text,
          hint: `Think about how it connects to ${cleanChapterLabel(topic.title)}.`,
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
    const sameTopicOthers = globalPool.filter(
      (g) => g.def.id !== def.id && g.topic.id === topic.id
    );
    const candidates = sameTopicOthers.length > 0 ? sameTopicOthers : globalPool.filter((g) => g.def.id !== def.id);

    if (makeFalse && candidates.length > 0) {
      const swapped = candidates[Math.floor(Math.random() * candidates.length)].def;
      const swappedBody = lowerFirst(cleanDefinitionBody(swapped.definition));
      items.push({
        id: uid('tf'),
        kind: 'true_false',
        topicId: topic.id,
        topicTitle: topic.title,
        difficulty: def.difficulty,
        statement: `${def.term} is primarily responsible for ${swappedBody}.`,
        isTrue: false,
        explanation: `That describes ${swapped.term}, not ${def.term}.`,
        correction: `${def.term}: ${def.definition}`,
        sourceTerm: def.term,
      });
    } else {
      const body = lowerFirst(cleanDefinitionBody(def.definition));
      items.push({
        id: uid('tf'),
        kind: 'true_false',
        topicId: topic.id,
        topicTitle: topic.title,
        difficulty: def.difficulty,
        statement: `${def.term} ${/^(a|an|the)\b/i.test(body) ? 'refers to' : 'is characterized by'} ${body}.`,
        isTrue: true,
        explanation: `Correct. ${def.term}: ${def.definition}`,
        sourceTerm: def.term,
      });
    }
  });

  if (items.length < limit) {
    for (const topic of topics) {
      for (const fact of topic.facts) {
        if (/\.{3,}|\b(figure|table|listing)\s+\d+/i.test(fact.text)) continue;
        items.push({
          id: uid('tf'),
          kind: 'true_false',
          topicId: topic.id,
          topicTitle: topic.title,
          difficulty: fact.difficulty,
          statement: fact.text,
          isTrue: true,
          explanation: `True. ${fact.text}`,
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
    const body = lowerFirst(stripTrailingPeriod(cleanDefinitionBody(def.definition)));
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
      sentenceWithBlank: `The term ________ describes ${body}.`,
      answer: def.term,
      acceptableAnswers: [def.term.toLowerCase()],
      hint: `Hint: ${wordHint} (${cleanChapterLabel(topic.title)})`,
      explanation: `${def.term}: ${def.definition}`,
      sourceTerm: def.term,
    });
  }

  if (items.length < limit) {
    for (const topic of topics) {
      for (const fact of topic.facts) {
        if (!fact.keyTerm || fact.keyTerm.length < 3) continue;
        if (/\.{3,}|\b(figure|table|listing)\s+\d+/i.test(fact.text)) continue;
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
          hint: `Starts with "${answer[0].toUpperCase()}" (${answer.length} letters).`,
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
  const items: ShortAnswerItem[] = pool.map(({ def, topic }, i) => {
    const subj = cleanChapterLabel(topic.title);
    const prompts = [
      `Briefly explain what ${def.term} is and how it works in ${subj}.`,
      `In one or two sentences, describe the function of ${def.term}.`,
      `How would you explain ${def.term} to a classmate studying ${subj}?`,
    ];
    return {
      id: uid('sa'),
      kind: 'short_answer',
      topicId: topic.id,
      topicTitle: topic.title,
      difficulty: def.difficulty,
      prompt: prompts[i % prompts.length],
      referenceAnswer: def.definition,
      requiredKeywords: extractImportantWords(def.definition, def.term),
      explanation: `${def.term}: ${def.definition}`,
      sourceTerm: def.term,
    };
  });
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
        ? cleanChapterLabel(activeTopics[0].title)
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
    hint: `Review topic: ${cleanChapterLabel(m.topicTitle)}`,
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
    description: 'Targeted recall flashcards built from questions you missed.',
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

/**
 * Optional LLM-enhanced exam question generator (user supplies their own Gemini/OpenAI key).
 * Enforces college entry-level Bloom's Taxonomy & strictly bans robotic/meta wording.
 */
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
  const domain = detectDomain(active);
  const excerpt = active
    .map((t) => `## ${t.title} [id:${t.id}]\n${t.content.slice(0, 1400)}`)
    .join('\n\n')
    .slice(0, 9000);

  const prompt = `You are a college professor writing an entry-level (100-level) midterm exam for a ${domain} course.
Generate ${itemCount} natural, human-written multiple choice questions based on the concepts below.

STRICT RULES:
- NEVER write phrases like "from your notes", "in the text", "according to the passage", "according to the document", or "from the uploaded file". Write standalone exam questions!
- Mix Bloom's Taxonomy levels: Understand, Apply (realistic short scenarios), and Analyze (compare/distinguish sibling concepts).
- All 4 options must be plausible, similar in length, and free of obvious giveaways. Every distractor should represent a realistic student misconception.
- Explanations must be direct and factual (1-2 sentences, no filler).
- Return ONLY a valid JSON array with objects:
{"topicId":"...","prompt":"...","options":["A","B","C","D"],"correctIndex":0,"explanation":"...","difficulty":"foundational|core|challenge","sourceTerm":"..."}

CONCEPT MATERIAL:
${excerpt}`;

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
          temperature: 0.45,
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
      .filter((q) => q.prompt && Array.isArray(q.options) && q.options.length >= 4)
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
          correctIndex: Math.min(Math.max(0, q.correctIndex), 3),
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
      title: `${material.title} — Practice Exam (${active.length} Topics)`,
      description: 'College-level conceptual and applied multiple choice exam.',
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
