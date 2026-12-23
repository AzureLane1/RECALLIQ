import type {
  DefinitionPair,
  DetectedTopic,
  Difficulty,
  KeyFact,
  StudyMaterial,
} from '../types';

const STOP_WORDS = new Set([
  'the', 'be', 'to', 'of', 'and', 'a', 'in', 'that', 'have', 'i', 'it', 'for', 'not', 'on', 'with',
  'he', 'as', 'you', 'do', 'at', 'this', 'but', 'his', 'by', 'from', 'they', 'we', 'say', 'her',
  'she', 'or', 'an', 'will', 'my', 'one', 'all', 'would', 'there', 'their', 'what', 'so', 'up',
  'out', 'if', 'about', 'who', 'get', 'which', 'go', 'me', 'when', 'make', 'can', 'like', 'time',
  'no', 'just', 'him', 'know', 'take', 'people', 'into', 'year', 'your', 'good', 'some', 'could',
  'them', 'see', 'other', 'than', 'then', 'now', 'look', 'only', 'come', 'its', 'over', 'think',
  'also', 'back', 'after', 'use', 'two', 'how', 'our', 'work', 'first', 'well', 'way', 'even',
  'new', 'want', 'because', 'any', 'these', 'give', 'day', 'most', 'us', 'is', 'are', 'was',
  'were', 'been', 'being', 'has', 'had', 'does', 'did', 'such', 'may', 'might', 'must', 'shall',
  'should', 'very', 'more', 'much', 'many', 'each', 'every', 'both', 'few', 'between', 'during',
  'before', 'through', 'where', 'while', 'within', 'without', 'using', 'used', 'uses', 'called',
  'known', 'often', 'usually', 'including', 'includes', 'include', 'however', 'therefore', 'thus',
  'example', 'examples', 'for', 'that', 'this', 'those', 'they', 'from', 'with', 'into', 'onto',
  'upon', 'about', 'above', 'below', 'under', 'again', 'further', 'once', 'here', 'same', 'own',
  'other', 'another', 'several', 'important', 'main', 'key', 'types', 'type', 'form', 'forms',
  'part', 'parts', 'number', 'system', 'process', 'high', 'low', 'large', 'small', 'long', 'short',
  'different', 'based', 'well', 'allows', 'allow', 'make', 'makes', 'made', 'help', 'helps',
  'need', 'needs', 'needed', 'become', 'becomes', 'became', 'means', 'refer', 'refers',
  'referred', 'term', 'terms', 'unit', 'chapter', 'section', 'slide', 'page', 'note', 'notes',
  'inside', 'outside', 'across', 'around', 'against', 'toward', 'towards', 'among', 'along',
  'behind', 'beyond', 'despite', 'except', 'since', 'until', 'though', 'although', 'whether',
  'either', 'neither', 'while', 'where', 'rather', 'always', 'never', 'often', 'still', 'just',
]);

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^-+|-+$/g, ''))
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t) && !/^\d+$/.test(t));
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25 && s.length <= 360);
}

function isHeadingLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 90) return false;
  if (/^#{1,4}\s+.+/.test(trimmed)) return true;
  if (/^(chapter|unit|module|section|part|topic|lesson|lecture)\s+[\divxlc]+[:.\-\s]/i.test(trimmed)) {
    return true;
  }
  if (/^\d{1,2}(\.\d{1,2})?[.)]\s+[A-Z][^.!?]{2,70}$/.test(trimmed)) return true;
  if (/^[A-Z][A-Z0-9\s&/:-]{3,55}$/.test(trimmed) && !/[.!?]$/.test(trimmed)) return true;
  // Short standalone title-case heading without trailing period
  if (
    trimmed.split(/\s+/).length >= 2 &&
    trimmed.split(/\s+/).length <= 8 &&
    !/[.!?,;]$/.test(trimmed) &&
    !/:\s+.{25,}/.test(trimmed) &&
    /^[A-Z]/.test(trimmed) &&
    trimmed.endsWith(':')
  ) {
    return true;
  }
  return false;
}

function cleanHeading(raw: string): string {
  return raw
    .replace(/^#{1,4}\s+/, '')
    .replace(/^\d{1,2}(\.\d{1,2})?[.)]\s+/, '')
    .replace(/:+$/, '')
    .trim();
}

interface RawSection {
  title: string;
  content: string;
}

function segmentIntoSections(text: string): RawSection[] {
  const lines = text.split('\n');
  const sections: RawSection[] = [];
  let currentTitle = '';
  let buffer: string[] = [];

  const flush = () => {
    const content = buffer.join('\n').trim();
    if (content.split(/\s+/).filter(Boolean).length >= 12) {
      sections.push({
        title: currentTitle || `Section ${sections.length + 1}`,
        content,
      });
    }
    buffer = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (buffer.length > 0 && buffer[buffer.length - 1] !== '') buffer.push('');
      continue;
    }
    if (isHeadingLine(trimmed)) {
      const cleaned = cleanHeading(trimmed);
      if (buffer.length > 0) flush();
      currentTitle = cleaned;
    } else {
      buffer.push(trimmed);
    }
  }
  flush();

  // Merge tiny sections into adjacent section so topics stay meaningful
  const merged: RawSection[] = [];
  for (const sec of sections) {
    const wc = sec.content.split(/\s+/).filter(Boolean).length;
    if (merged.length > 0 && wc < 28) {
      merged[merged.length - 1].content += '\n\n' + sec.title + ' — ' + sec.content;
    } else {
      merged.push(sec);
    }
  }

  // If document had no headings (0-1 sections) and enough length, auto-split by paragraph chunks
  if (merged.length <= 1) {
    const paras = text
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter((p) => p.split(/\s+/).filter(Boolean).length >= 12);
    if (paras.length >= 3) {
      const targetGroups = Math.min(6, Math.max(2, Math.ceil(paras.length / 2)));
      const perGroup = Math.ceil(paras.length / targetGroups);
      const autoSections: RawSection[] = [];
      for (let i = 0; i < paras.length; i += perGroup) {
        const chunk = paras.slice(i, i + perGroup).join('\n\n');
        const kws = extractKeywordsFromText(chunk, new Map(), 2);
        const derivedTitle =
          kws.length > 0
            ? kws.map((k) => k.charAt(0).toUpperCase() + k.slice(1)).join(' & ')
            : `Topic ${autoSections.length + 1}`;
        autoSections.push({ title: derivedTitle, content: chunk });
      }
      return autoSections;
    }
  }

  return merged.length > 0 ? merged : [{ title: 'Core Overview', content: text }];
}

function buildDocumentFrequency(sections: RawSection[]): Map<string, number> {
  const df = new Map<string, number>();
  for (const sec of sections) {
    const unique = new Set(tokenize(sec.content));
    for (const token of unique) {
      df.set(token, (df.get(token) ?? 0) + 1);
    }
  }
  return df;
}

function extractKeywordsFromText(
  text: string,
  df: Map<string, number>,
  limit = 6,
  totalDocs = 1
): string[] {
  const tokens = tokenize(text);
  const tf = new Map<string, number>();
  for (const t of tokens) {
    tf.set(t, (tf.get(t) ?? 0) + 1);
  }

  // Also lightly boost capitalized multi-word terms / acronyms
  const scores = new Map<string, number>();
  for (const [term, count] of tf.entries()) {
    const docFreq = df.get(term) ?? 1;
    const idf = totalDocs > 1 ? Math.log((totalDocs + 1) / (docFreq + 0.5)) + 1 : 1;
    const lengthBoost = term.length >= 7 ? 1.15 : 1;
    scores.set(term, count * idf * lengthBoost);
  }

  return Array.from(scores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([t]) => t);
}

function estimateDifficulty(text: string): Difficulty {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'core';
  const longWords = words.filter((w) => w.replace(/[^a-zA-Z]/g, '').length >= 9).length;
  const sentences = Math.max(1, splitSentences(text).length);
  const avgSentLen = words.length / sentences;
  const complexityScore = (longWords / words.length) * 100 + avgSentLen * 0.6;
  if (complexityScore >= 26) return 'challenge';
  if (complexityScore >= 17) return 'core';
  return 'foundational';
}

function isGoodTerm(raw: string): boolean {
  const cleaned = raw.trim().replace(/^[•\-*\d.)\s]+/, '').replace(/[*:_]+$/g, '');
  if (cleaned.length < 2 || cleaned.length > 52) return false;
  const words = cleaned.split(/\s+/);
  if (words.length > 5) return false;
  if (/^(it|this|that|these|those|they|he|she|we|you|there|here|in|on|at|for|when|while|if|however|therefore|note|example|figure|table)$/i.test(cleaned)) {
    return false;
  }
  return /[a-zA-Z]{2,}/.test(cleaned);
}

function cleanTerm(raw: string): string {
  return raw
    .trim()
    .replace(/^[•\-*]\s*/, '')
    .replace(/^\*\*|\*\*$/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[:.,;]+$/, '');
}

function extractDefinitions(content: string, topicId: string): DefinitionPair[] {
  const defs: DefinitionPair[] = [];
  const seen = new Set<string>();

  const addDef = (rawTerm: string, rawDef: string, sentence: string) => {
    const term = cleanTerm(rawTerm);
    const definition = rawDef.trim().replace(/\s+/g, ' ').replace(/^[—\-:]+\s*/, '');
    if (!isGoodTerm(term)) return;
    if (definition.length < 18 || definition.length > 280) return;
    const key = term.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);

    const defWithPeriod = /[.!?]$/.test(definition) ? definition : `${definition}.`;
    const diff: Difficulty =
      term.length >= 14 || definition.split(/\s+/).length >= 22
        ? 'challenge'
        : definition.split(/\s+/).length >= 13
          ? 'core'
          : 'foundational';

    defs.push({
      id: uid('def'),
      term,
      definition: defWithPeriod,
      topicId,
      sentence: sentence.trim(),
      difficulty: diff,
    });
  };

  // Pattern 1: Bullet or line definitions: "Term: definition..." or "Term - definition..."
  const lines = content.split('\n');
  for (const line of lines) {
    const trimmed = line.trim().replace(/^[•\-*]\s*/, '');
    const colonMatch = trimmed.match(/^([A-Za-z0-9()/\s'-]{2,48}):\s+(.{18,260})$/);
    if (colonMatch) {
      addDef(colonMatch[1], colonMatch[2], trimmed);
      continue;
    }
    const dashMatch = trimmed.match(/^([A-Za-z0-9()/\s'-]{2,48})\s+[—–-]\s+(.{18,260})$/);
    if (dashMatch) {
      addDef(dashMatch[1], dashMatch[2], trimmed);
    }
  }

  // Pattern 2: Inline prose definitions
  const sentences = splitSentences(content);
  const patterns: RegExp[] = [
    /^([A-Z][A-Za-z0-9\s()/-]{1,42}?)\s+(?:is|are|refers to|means|represents|describes|is defined as|can be defined as)\s+(?:the\s+|a\s+|an\s+)?(.{18,220})\.?$/i,
    /^The\s+([a-zA-Z][A-Za-z0-9\s-]{2,38}?)\s+(?:is|are|refers to|acts as|functions as|serves as)\s+(.{18,220})\.?$/i,
  ];

  for (const sentence of sentences) {
    for (const pat of patterns) {
      const m = sentence.match(pat);
      if (m) {
        const term = m[1].replace(/^(a|an|the)\s+/i, '');
        const defBody = m[2];
        // Re-prepend article if natural
        if (!/^(a|an|the|to|when|where|how|using|made)\b/i.test(defBody) && /is\s+(a|an|the)\s+/i.test(sentence)) {
          const artMatch = sentence.match(/\b(?:is|are)\s+(a|an|the)\s+/i);
          addDef(term, artMatch ? `${artMatch[1]} ${defBody}` : defBody, sentence);
        } else {
          addDef(term, defBody, sentence);
        }
        break;
      }
    }
  }

  return defs.slice(0, 12);
}

function extractFacts(
  content: string,
  topicId: string,
  keywords: string[],
  defs: DefinitionPair[]
): KeyFact[] {
  const sentences = splitSentences(content);
  const defSentences = new Set(defs.map((d) => d.sentence.toLowerCase()));
  const kwSet = new Set(keywords.map((k) => k.toLowerCase()));
  const scored: { s: string; score: number; keyTerm: string }[] = [];

  for (const s of sentences) {
    const words = s.split(/\s+/);
    if (words.length < 7 || words.length > 42) continue;
    const lower = s.toLowerCase();
    let score = 0;
    let bestKw = '';

    for (const kw of kwSet) {
      if (lower.includes(kw)) {
        score += 2;
        if (!bestKw || kw.length > bestKw.length) bestKw = kw;
      }
    }
    if (/\d+/.test(s)) score += 2.2;
    if (/\b(because|therefore|causes|results in|leads to|enables|prevents|increases|decreases|converts|produces|requires|consists of|known as|discovered|invented|established|controls|regulates|stores|executes|schedules)\b/i.test(s)) {
      score += 2;
    }
    if (!defSentences.has(lower)) score += 0.5;
    if (!bestKw) {
      const candidateTokens = tokenize(s).sort((a, b) => b.length - a.length);
      bestKw = candidateTokens[0] ?? '';
    }
    if (bestKw && score >= 2) {
      scored.push({ s, score, keyTerm: bestKw });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)
    .map((item) => ({
      id: uid('fact'),
      text: item.s,
      topicId,
      keyTerm: item.keyTerm,
      difficulty: item.s.split(/\s+/).length > 22 ? 'challenge' : 'core',
    }));
}

function buildTopicSummary(sentences: string[], keywords: string[]): string {
  if (sentences.length === 0) return '';
  if (sentences.length <= 2) return sentences.join(' ');
  const kwSet = new Set(keywords.map((k) => k.toLowerCase()));
  const ranked = sentences.map((s, idx) => {
    const lower = s.toLowerCase();
    let score = idx === 0 ? 1.5 : 0;
    for (const kw of kwSet) {
      if (lower.includes(kw)) score += 1;
    }
    return { s, idx, score };
  });
  const top = ranked
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .sort((a, b) => a.idx - b.idx)
    .map((r) => r.s);
  return top.join(' ');
}

export function analyzeStudyMaterial(input: {
  id?: string;
  title: string;
  fileName: string;
  fileType: string;
  fileSizeBytes: number;
  pageOrSlideCount?: number;
  text: string;
  isSample?: boolean;
}): StudyMaterial {
  const now = Date.now();
  const rawSections = segmentIntoSections(input.text);
  const df = buildDocumentFrequency(rawSections);
  const totalWords = Math.max(1, input.text.split(/\s+/).filter(Boolean).length);

  const topics: DetectedTopic[] = rawSections.map((sec, idx) => {
    const topicId = uid('topic');
    const wordCount = sec.content.split(/\s+/).filter(Boolean).length;
    const keywords = extractKeywordsFromText(sec.content, df, 6, rawSections.length);
    const definitions = extractDefinitions(sec.content, topicId);
    const facts = extractFacts(sec.content, topicId, keywords, definitions);
    const sentences = splitSentences(sec.content);
    const summary = buildTopicSummary(sentences, keywords);

    return {
      id: topicId,
      title: sec.title,
      summary: summary || sec.content.slice(0, 200),
      content: sec.content,
      wordCount,
      weightPct: Math.max(1, Math.round((wordCount / totalWords) * 100)),
      readingMinutes: Math.max(1, Math.ceil(wordCount / 200)),
      difficulty: estimateDifficulty(sec.content),
      keywords,
      definitions,
      facts,
      colorIndex: idx % 6,
    };
  });

  // Normalize weights to sum nicely to 100
  const sumW = topics.reduce((acc, t) => acc + t.weightPct, 0);
  if (topics.length > 0 && sumW !== 100) {
    topics[0].weightPct = Math.max(1, topics[0].weightPct + (100 - sumW));
  }

  const allKeywords = extractKeywordsFromText(input.text, df, 6, 1);
  const summaryParts = topics
    .slice(0, 3)
    .map((t) => `${t.title}: ${t.summary.split(/(?<=[.!?])\s+/)[0]}`);

  return {
    id: input.id ?? uid('mat'),
    title: input.title,
    fileName: input.fileName,
    fileType: input.fileType,
    fileSizeBytes: input.fileSizeBytes,
    pageOrSlideCount: input.pageOrSlideCount,
    rawText: input.text,
    wordCount: totalWords,
    estimatedReadMinutes: Math.max(1, Math.ceil(totalWords / 200)),
    topics,
    summary:
      summaryParts.join(' ') ||
      `Covers ${topics.length} core topics centered on ${allKeywords.slice(0, 3).join(', ')}.`,
    tags: allKeywords.slice(0, 4).map((k) => k.charAt(0).toUpperCase() + k.slice(1)),
    createdAt: now,
    updatedAt: now,
    lastAnalyzedAt: now,
    reviewedTopicIds: [],
    isSample: input.isSample,
  };
}
