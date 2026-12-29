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
  'example', 'examples', 'those', 'onto', 'upon', 'above', 'below', 'under', 'again', 'further',
  'once', 'here', 'same', 'own', 'another', 'several', 'important', 'main', 'key', 'types', 'type',
  'form', 'forms', 'part', 'parts', 'number', 'system', 'process', 'high', 'low', 'large', 'small',
  'long', 'short', 'different', 'based', 'allows', 'allow', 'makes', 'made', 'help', 'helps',
  'need', 'needs', 'needed', 'become', 'becomes', 'became', 'means', 'refer', 'refers',
  'referred', 'term', 'terms', 'unit', 'chapter', 'section', 'slide', 'page', 'note', 'notes',
  'inside', 'outside', 'across', 'around', 'against', 'toward', 'towards', 'among', 'along',
  'behind', 'beyond', 'despite', 'except', 'since', 'until', 'though', 'although', 'whether',
  'either', 'neither', 'rather', 'always', 'never', 'still', 'next', 'following', 'shown',
  'figure', 'table', 'listing', 'code', 'step', 'steps', 'click', 'select', 'open', 'connect',
  'value', 'values', 'sure', 'using', 'file', 'files', 'data', 'create', 'created',
]);

// Known technical acronyms to preserve casing when formatting titles
const ACRONYM_MAP: Record<string, string> = {
  iot: 'IoT',
  http: 'HTTP',
  https: 'HTTPS',
  mqtt: 'MQTT',
  api: 'API',
  apis: 'APIs',
  tcp: 'TCP',
  udp: 'UDP',
  ip: 'IP',
  lan: 'LAN',
  wan: 'WAN',
  wifi: 'Wi-Fi',
  'wi-fi': 'Wi-Fi',
  usb: 'USB',
  led: 'LED',
  leds: 'LEDs',
  gps: 'GPS',
  lcd: 'LCD',
  pwm: 'PWM',
  ide: 'IDE',
  sdk: 'SDK',
  html: 'HTML',
  css: 'CSS',
  js: 'JS',
  json: 'JSON',
  xml: 'XML',
  sql: 'SQL',
  rest: 'REST',
  ssh: 'SSH',
  dns: 'DNS',
  cpu: 'CPU',
  ram: 'RAM',
  rom: 'ROM',
  os: 'OS',
  pcb: 'PCB',
  rfid: 'RFID',
  ble: 'BLE',
  sms: 'SMS',
  url: 'URL',
  uri: 'URI',
  ai: 'AI',
  ml: 'ML',
  dna: 'DNA',
  rna: 'RNA',
  atp: 'ATP',
  mrna: 'mRNA',
  nadh: 'NADH',
  fadh2: 'FADH2',
  'node-red': 'Node-RED',
  nodered: 'Node-RED',
  arduino: 'Arduino',
  raspberry: 'Raspberry',
  python: 'Python',
  javascript: 'JavaScript',
  github: 'GitHub',
  firebase: 'Firebase',
  aws: 'AWS',
  azure: 'Azure',
  gcp: 'GCP',
  tls: 'TLS',
  ssl: 'SSL',
  spi: 'SPI',
  i2c: 'I2C',
  uart: 'UART',
};

const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'via', 'with']);

// Acronyms that are often standalone diagram/table labels in PDFs and must NOT trigger a new section
const BARE_LABEL_BLOCKLIST = new Set([
  'http', 'https', 'mqtt', 'json', 'html', 'css', 'xml', 'usb', 'led', 'gps', 'lcd',
  'api', 'tcp', 'udp', 'lan', 'wan', 'pwm', 'ide', 'pin', 'gnd', 'vcc', 'note', 'tip',
  'warning', 'caution', 'example', 'listing', 'table', 'figure', 'output', 'input', 'code',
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
    .filter((s) => s.length >= 28 && s.length <= 360)
    .filter((s) => !/\.{4,}/.test(s)); // Skip TOC dot-leader lines
}

function smartTitleCase(raw: string): string {
  const cleaned = raw
    .replace(/[■▪●◆►▸◄•|]+/g, ': ')
    .replace(/:\s*:/g, ':')
    .replace(/\s*:\s*/g, ': ')
    .replace(/\s+/g, ' ')
    .replace(/^[:\-\s]+|[:\-\s]+$/g, '')
    .trim();

  if (!cleaned) return '';

  // Convert words carefully, keeping known acronyms accurate
  const isAllCaps = cleaned === cleaned.toUpperCase() && /[A-Z]{3,}/.test(cleaned);
  if (!isAllCaps) {
    // Still polish obvious "CHAPTER 1" prefix if mixed
    return cleaned.replace(/^(CHAPTER|UNIT|MODULE|PART|APPENDIX)\b/i, (m) =>
      m.charAt(0).toUpperCase() + m.slice(1).toLowerCase()
    );
  }

  const words = cleaned.split(' ');
  return words
    .map((word, idx) => {
      const m = word.match(/^([^A-Za-z0-9-]*)([A-Za-z0-9-]+)([^A-Za-z0-9-]*)$/);
      if (!m) return word;
      const [, pre, core, post] = m;
      const lower = core.toLowerCase();
      if (ACRONYM_MAP[lower]) return `${pre}${ACRONYM_MAP[lower]}${post}`;
      // Preserve hyphenated words like NODE-RED or ON-DEMAND
      if (core.includes('-')) {
        const mapped = ACRONYM_MAP[lower];
        if (mapped) return `${pre}${mapped}${post}`;
        return (
          pre +
          core
            .split('-')
            .map((part) => {
              const pl = part.toLowerCase();
              return ACRONYM_MAP[pl] ?? (pl.charAt(0).toUpperCase() + pl.slice(1));
            })
            .join('-') +
          post
        );
      }
      const prevEndsColon = idx > 0 && words[idx - 1].endsWith(':');
      if (idx > 0 && !prevEndsColon && SMALL_WORDS.has(lower)) {
        return `${pre}${lower}${post}`;
      }
      return `${pre}${lower.charAt(0).toUpperCase() + lower.slice(1)}${post}`;
    })
    .join(' ');
}

function isTocLine(line: string): boolean {
  const t = line.trim();
  if (/\.{4,}\s*\d*\s*$/.test(t)) return true; // "Chapter 7: Foo ............ 138"
  if (/\bcontents\b/i.test(t) && t.length <= 40) return true;
  if (/^[■▪●◆•|]*\s*contents\b/i.test(t)) return true;
  if (/^(chapter|part|section)\s+\d+[:■▪●\s].*\s\d{1,4}\s*$/i.test(t) && t.length < 110) return true;
  if (/^(figure|table|listing)\s+\d+[-.]\d+/i.test(t) && t.length < 100) return true;
  return false;
}

function isProseSentence(line: string): boolean {
  const t = line.trim();
  if (/[,;)]$/.test(t)) return true;
  if (/\)\.$/.test(t)) return true;
  if (/[.!]$/.test(t) && t.split(/\s+/).length >= 5) return true;
  if (
    /^(as shown|make sure|once it|if this|connect|to read|to trigger|using jumper|unlike previous|therefore|similar to|now that|you need|you can|in this|note that|for example|see chapter|refer to|please|remember|first,|second,|finally,|then,|next,)/i.test(
      t
    )
  ) {
    return true;
  }
  // Ends with colon preceded by long instructional phrase (broken PDF sentence wrap)
  if (t.endsWith(':') && t.split(/\s+/).length >= 5) return true;
  // Contains lowercase instructional verbs typical of body text
  if (
    t.split(/\s+/).length >= 6 &&
    /\b(is|are|was|were|will|would|can|could|should|must|you|your|need to|connect|select|open|download|power source|jumper|cable|browser|port|value|values|sensor|cover the|introduces|process)\b/i.test(
      t
    )
  ) {
    return true;
  }
  return false;
}

interface ChapterMatch {
  key: string; // canonical e.g. "chapter-1", "chapter-12", "appendix-a"
  label: string; // e.g. "Chapter 1"
  subtitle: string; // e.g. "Arduino Basics"
  order: number;
}

function parseChapterHeader(line: string): ChapterMatch | null {
  let t = line.trim();
  if (!t || t.length > 96) return null;
  if (isTocLine(t)) return null;
  if (isProseSentence(t)) return null;

  // Strip leading PDF page number if stuck onto running header: "24 CHAPTER 2 ■ INTERNET CONNECTIVITY"
  t = t.replace(/^\d{1,4}\s+(?=(?:chapter|unit|module|appendix)\b)/i, '').trim();
  // Strip trailing page number if stuck onto running header: "CHAPTER 2 ■ INTERNET CONNECTIVITY 25"
  t = t.replace(/\s+\d{1,4}$/, '').trim();

  // Reject plurals or prose ranges like "Chapters 1-3 cover..."
  if (/^chapters\b/i.test(t)) return null;
  if (/^chapter\s+\d+\s*[-–to]+\s*\d+/i.test(t)) return null;

  // Match strict chapter/unit/module header:
  // e.g. "CHAPTER 1 ■ ARDUINO BASICS"
  //      "Chapter 4: Complex Flows: Node-RED"
  //      "CHAPTER 5"
  //      "UNIT 3 - Networking"
  //      "APPENDIX A ■ Reference"
  const m = t.match(
    /^(chapter|unit|module|appendix)\s+(\d{1,2}|[ivxlc]{1,5}|[a-z])(?:\s*(?:[■▪●◆►•|:–—-]|\s{2,})\s*(.+))?$/i
  );
  if (!m) return null;

  const kind = m[1].toLowerCase();
  const numToken = m[2].toUpperCase();
  const rawSub = (m[3] || '').replace(/^[■▪●◆►•|:\-\s]+/, '').trim();

  // Reject prose continuations after "Chapter N ..."
  if (rawSub && /\b(for the|in the|introduces|covers|shows|explains|describes|will|you|is|are|was|were|has|have|had)\b/i.test(rawSub)) {
    return null;
  }
  if (rawSub && (/[.?!]$/.test(rawSub) || rawSub.endsWith(',') || rawSub.endsWith(';'))) {
    // Allow trailing period ONLY if there's no space before it? No, real chapter titles rarely end in sentence period
    if (rawSub.split(/\s+/).length >= 4) return null;
  }
  if (rawSub.length > 68) return null;

  const kindTitle = kind.charAt(0).toUpperCase() + kind.slice(1);
  const numericOrder = /^\d+$/.test(numToken)
    ? parseInt(numToken, 10)
    : kind === 'appendix'
      ? 1000 + numToken.charCodeAt(0)
      : 500;

  return {
    key: `${kind}-${numToken.toLowerCase()}`,
    label: `${kindTitle} ${numToken}`,
    subtitle: rawSub ? smartTitleCase(rawSub.replace(/\.$/, '')) : '',
    order: numericOrder,
  };
}

function isPureNoiseLine(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  if (/^\d{1,4}$/.test(t)) return true; // standalone page number
  if (/^[ivxlcdm]{1,6}$/i.test(t) && t.length <= 5) return true; // roman numeral page
  if (/^page\s+\d+(\s+of\s+\d+)?$/i.test(t)) return true;
  if (/^www\.[^\s]+$/i.test(t)) return true;
  if (isTocLine(t)) return true;
  return false;
}

function isLikelyGenericHeading(line: string): boolean {
  const t = line.trim();
  if (!t || t.length < 3 || t.length > 82) return false;
  if (isPureNoiseLine(t)) return false;
  if (isProseSentence(t)) return false;

  // Markdown headings
  if (/^#{1,4}\s+.+/.test(t)) return true;
  // Numbered headings like "1. Introduction" or "2.3 Memory Allocation"
  if (/^\d{1,2}(\.\d{1,2})?[.)]\s+[A-Z][^.!?]{2,64}$/.test(t)) {
    const body = t.replace(/^\d{1,2}(\.\d{1,2})?[.)]\s+/, '');
    if (body.split(/\s+/).length <= 8 && !isProseSentence(body)) return true;
  }
  // Explicit Section / Lesson / Lecture / Topic / Part
  if (/^(section|lesson|lecture|topic|part)\s+[\divxlc]+(?:\s*[:■▪●◆►|–—-]\s*.+)?$/i.test(t)) {
    if (t.split(/\s+/).length <= 10) return true;
  }
  // Standalone ALL-CAPS multi-word heading (skip short single acronyms like HTTP / MQTT / LED)
  if (
    /^[A-Z][A-Z0-9\s&/:■-]{4,58}$/.test(t) &&
    !/[.!?,;]$/.test(t) &&
    !BARE_LABEL_BLOCKLIST.has(t.toLowerCase())
  ) {
    const words = t.split(/\s+/).filter(Boolean);
    if (words.length >= 2 && words.length <= 8) return true;
    if (words.length === 1 && /^(overview|summary|conclusion|introduction|preface|glossary|references|background|architecture|methodology)$/.test(t.toLowerCase())) {
      return true;
    }
  }
  return false;
}

function cleanGenericHeading(raw: string): string {
  return smartTitleCase(
    raw
      .replace(/^#{1,4}\s+/, '')
      .replace(/^\d{1,2}(\.\d{1,2})?[.)]\s+/, '')
      .replace(/:+$/, '')
      .trim()
  );
}

interface RawSection {
  key: string;
  title: string;
  content: string;
  order: number;
}

/**
 * Strip Table-of-Contents blocks that commonly appear in the first 10% of PDF textbooks.
 * Detects dense runs of dot-leaders or "Chapter N ... <page>".
 */
function stripFrontMatterNoise(lines: string[]): string[] {
  const maxFrontScan = Math.min(lines.length, 1600);
  let tocStart = -1;
  let tocEnd = -1;
  let inContents = false;
  let nonTocStreak = 0;

  for (let i = 0; i < maxFrontScan; i++) {
    const t = lines[i].trim();
    if (!inContents && /^(■\s*)?(table of\s+)?contents$/i.test(t)) {
      inContents = true;
      tocStart = i;
      nonTocStreak = 0;
      continue;
    }
    if (inContents) {
      const looksLikeTocEntry =
        /\.{3,}/.test(t) ||
        /\s\d{1,4}$/.test(t) ||
        /^(chapter|part|section|appendix|index|preface|about|introduction|foreword|acknowledg)/i.test(t) ||
        /^[ivxlc]+$/i.test(t) ||
        !t;
      if (looksLikeTocEntry) {
        tocEnd = i;
        nonTocStreak = 0;
      } else {
        nonTocStreak++;
        if (nonTocStreak >= 8) {
          inContents = false;
        }
      }
    }
  }

  if (tocStart >= 0 && tocEnd > tocStart) {
    return [...lines.slice(0, tocStart), ...lines.slice(tocEnd + 1)];
  }
  return lines;
}

/**
 * Priority 1: Textbook / Multi-Chapter mode.
 * Consolidates repeated PDF running headers (e.g. "CHAPTER 4 ■ COMPLEX FLOWS: NODE-RED" on 25 pages)
 * into ONE canonical chapter topic per real chapter!
 */
function segmentByChapters(lines: string[]): RawSection[] | null {
  const cleanedLines = stripFrontMatterNoise(lines);

  // Count distinct chapter keys appearing in non-TOC lines
  const foundKeys = new Map<string, { label: string; subtitle: string; order: number; count: number; firstIdx: number }>();
  for (let i = 0; i < cleanedLines.length; i++) {
    const ch = parseChapterHeader(cleanedLines[i]);
    if (!ch) continue;
    const existing = foundKeys.get(ch.key);
    if (existing) {
      existing.count += 1;
      if (ch.subtitle.length > existing.subtitle.length) {
        existing.subtitle = ch.subtitle;
      }
    } else {
      foundKeys.set(ch.key, {
        label: ch.label,
        subtitle: ch.subtitle,
        order: ch.order,
        count: 1,
        firstIdx: i,
      });
    }
  }

  // Require at least 2 distinct real chapters to activate textbook chapter mode
  if (foundKeys.size < 2) return null;

  // Group content by canonical chapter key, merging repeated page headers cleanly!
  const chapters = new Map<string, { title: string; order: number; lines: string[] }>();
  for (const [key, meta] of foundKeys.entries()) {
    const title = meta.subtitle ? `${meta.label}: ${meta.subtitle}` : meta.label;
    chapters.set(key, { title, order: meta.order, lines: [] });
  }

  let currentKey: string | null = null;
  const preambleLines: string[] = [];

  for (let i = 0; i < cleanedLines.length; i++) {
    const raw = cleanedLines[i];
    const ch = parseChapterHeader(raw);
    if (ch && chapters.has(ch.key)) {
      currentKey = ch.key;
      // Don't append the repeated running header itself into the chapter body
      continue;
    }
    if (isPureNoiseLine(raw)) continue;

    if (currentKey) {
      chapters.get(currentKey)!.lines.push(raw.trim());
    } else {
      preambleLines.push(raw.trim());
    }
  }

  const sections: RawSection[] = [];
  const sorted = Array.from(chapters.entries())
    .map(([key, val]) => ({
      key,
      title: val.title,
      order: val.order,
      content: val.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
    }))
    .sort((a, b) => a.order - b.order);

  for (const sec of sorted) {
    const wc = sec.content.split(/\s+/).filter(Boolean).length;
    if (wc >= 30) {
      sections.push({
        key: sec.key,
        title: sec.title,
        order: sec.order,
        content: sec.content,
      });
    }
  }

  // If meaningful prose exists before Chapter 1 (not just copyright/TOC), include once as Introduction
  const preambleText = preambleLines.join('\n').trim();
  const preambleWc = preambleText.split(/\s+/).filter(Boolean).length;
  const looksLikeRealIntro =
    preambleWc >= 180 &&
    !/copyright|all rights reserved|isbn|springer|apress|o'reilly|pdfdrive/i.test(preambleText.slice(0, 600));
  if (looksLikeRealIntro && sections.length > 0) {
    sections.unshift({
      key: 'intro-front',
      title: 'Introduction & Overview',
      order: 0,
      content: preambleText,
    });
  }

  return sections.length >= 2 ? sections : null;
}

/**
 * Priority 2: Standard Markdown / Numbered / Structural Headings (DOCX, PPTX, MD, lecture notes).
 * Deduplicates matching headings so repeated slide/page headers merge cleanly into ONE topic!
 */
function segmentByGenericHeadings(lines: string[]): RawSection[] {
  const sections: RawSection[] = [];
  const byNormTitle = new Map<string, RawSection>();
  let currentTitle = '';
  let buffer: string[] = [];

  const flush = () => {
    const content = buffer.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const wc = content.split(/\s+/).filter(Boolean).length;
    if (wc >= 14) {
      const title = currentTitle || `Section ${sections.length + 1}`;
      const norm = title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const existing = byNormTitle.get(norm);
      if (existing) {
        existing.content += '\n\n' + content;
      } else {
        const entry: RawSection = {
          key: norm || `sec-${sections.length + 1}`,
          title,
          content,
          order: sections.length,
        };
        byNormTitle.set(norm, entry);
        sections.push(entry);
      }
    }
    buffer = [];
  };

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (buffer.length > 0 && buffer[buffer.length - 1] !== '') buffer.push('');
      continue;
    }
    if (isPureNoiseLine(trimmed)) continue;

    if (isLikelyGenericHeading(trimmed)) {
      const cleaned = cleanGenericHeading(trimmed);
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
    if (merged.length > 0 && wc < 32) {
      merged[merged.length - 1].content += '\n\n' + sec.title + ' — ' + sec.content;
    } else {
      merged.push(sec);
    }
  }

  // Cap runaway non-chapter docs (keep max ~24 topics by merging smallest neighbors)
  while (merged.length > 24) {
    let minIdx = 1;
    let minWc = Infinity;
    for (let i = 1; i < merged.length; i++) {
      const wc = merged[i].content.split(/\s+/).filter(Boolean).length;
      if (wc < minWc) {
        minWc = wc;
        minIdx = i;
      }
    }
    const target = minIdx - 1;
    merged[target].content += '\n\n' + merged[minIdx].content;
    merged.splice(minIdx, 1);
  }

  return merged;
}

/**
 * Priority 3: Fallback auto-split for headingless plain prose notes.
 */
function segmentPlainProse(text: string): RawSection[] {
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
          ? kws.map((k) => ACRONYM_MAP[k] ?? (k.charAt(0).toUpperCase() + k.slice(1))).join(' & ')
          : `Topic ${autoSections.length + 1}`;
      autoSections.push({
        key: `auto-${autoSections.length + 1}`,
        title: derivedTitle,
        content: chunk,
        order: autoSections.length,
      });
    }
    return autoSections;
  }

  return [{ key: 'overview', title: 'Core Overview', content: text, order: 0 }];
}

function segmentIntoSections(text: string): RawSection[] {
  const lines = text.split('\n');

  // 1. Try true textbook Chapter detection (merges repeated page headers!)
  const chapterSections = segmentByChapters(lines);
  if (chapterSections) return chapterSections;

  // 2. Try clean Markdown / numbered / structural headings
  const genericSections = segmentByGenericHeadings(lines);
  if (genericSections.length >= 2) return genericSections;

  // 3. Fallback: auto-group plain prose paragraphs
  return segmentPlainProse(text);
}

/**
 * Largest-remainder percentage rounding so topic weights ALWAYS sum to EXACTLY 100%!
 */
function computeExactPercentages(counts: number[]): number[] {
  const total = counts.reduce((a, b) => a + b, 0);
  if (counts.length === 0 || total <= 0) return counts.map(() => 0);

  const exact = counts.map((c) => (c / total) * 100);
  const floored = exact.map((v) => Math.floor(v));
  let remainder = 100 - floored.reduce((a, b) => a + b, 0);

  const indices = exact
    .map((v, idx) => ({ idx, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < indices.length && remainder > 0; i++) {
    floored[indices[i].idx] += 1;
    remainder -= 1;
  }

  return floored;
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
  // Sample evenly on very large chapters to keep analysis instant
  const sample = text.length > 24000 ? text.slice(0, 12000) + ' ' + text.slice(-12000) : text;
  const tokens = tokenize(sample);
  const tf = new Map<string, number>();
  for (const t of tokens) {
    tf.set(t, (tf.get(t) ?? 0) + 1);
  }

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
    .map(([t]) => ACRONYM_MAP[t] ?? t);
}

function estimateDifficulty(text: string): Difficulty {
  const sample = text.length > 15000 ? text.slice(0, 15000) : text;
  const words = sample.split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'core';
  const longWords = words.filter((w) => w.replace(/[^a-zA-Z]/g, '').length >= 9).length;
  const sentences = Math.max(1, splitSentences(sample).length);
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
  if (
    /^(it|this|that|these|those|they|he|she|we|you|there|here|in|on|at|for|when|while|if|however|therefore|note|tip|warning|example|figure|table|listing|chapter|section|contents|step|output|input)$/i.test(
      cleaned
    )
  ) {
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
    if (/\.{4,}/.test(definition)) return; // skip TOC entries
    if (/\b(figure|listing|table)\s+\d+/i.test(term)) return;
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

  // Limit line scan on massive chapters while keeping strong coverage
  const lines = content.split('\n');
  for (const line of lines) {
    if (defs.length >= 18) break;
    const trimmed = line.trim().replace(/^[•\-*]\s*/, '');
    if (isTocLine(trimmed)) continue;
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

  if (defs.length < 18) {
    const sample = content.length > 28000 ? content.slice(0, 28000) : content;
    const sentences = splitSentences(sample);
    const patterns: RegExp[] = [
      /^([A-Z][A-Za-z0-9\s()/-]{1,42}?)\s+(?:is|are|refers to|means|represents|describes|is defined as|can be defined as)\s+(?:the\s+|a\s+|an\s+)?(.{18,220})\.?$/i,
      /^The\s+([a-zA-Z][A-Za-z0-9\s-]{2,38}?)\s+(?:is|are|refers to|acts as|functions as|serves as)\s+(.{18,220})\.?$/i,
    ];

    for (const sentence of sentences) {
      if (defs.length >= 18) break;
      for (const pat of patterns) {
        const m = sentence.match(pat);
        if (m) {
          const term = m[1].replace(/^(a|an|the)\s+/i, '');
          const defBody = m[2];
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
  }

  return defs.slice(0, 18);
}

function extractFacts(
  content: string,
  topicId: string,
  keywords: string[],
  defs: DefinitionPair[]
): KeyFact[] {
  const sample = content.length > 28000 ? content.slice(0, 28000) : content;
  const sentences = splitSentences(sample);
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
    if (/\d+/.test(s)) score += 1.5;
    if (/\b(because|therefore|causes|results in|leads to|enables|prevents|increases|decreases|converts|produces|requires|consists of|known as|discovered|invented|established|controls|regulates|stores|executes|schedules|transmits|communicates|provides)\b/i.test(s)) {
      score += 2.2;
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
    .slice(0, 14)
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
  // Focus on intro/overview sentences first while scoring by topic relevance
  const pool = sentences.slice(0, 35);
  const ranked = pool.map((s, idx) => {
    const lower = s.toLowerCase();
    let score = idx < 4 ? 1.8 : 0;
    for (const kw of kwSet) {
      if (lower.includes(kw)) score += 1;
    }
    if (/\b(you will learn|this chapter|introduces|overview|covers|presents)\b/i.test(s)) {
      score += 2.2;
    }
    return { s, idx, score };
  });
  return ranked
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .sort((a, b) => a.idx - b.idx)
    .map((r) => r.s)
    .join(' ');
}

export function analyzeStudyMaterial(input: {
  id?: string;
  title: string;
  fileName: string;
  fileType: string;
  fileSizeBytes: number;
  pageOrSlideCount?: number;
  text: string;
  figures?: StudyMaterial['figures'];
  isSample?: boolean;
}): StudyMaterial {
  const now = Date.now();
  const rawSections = segmentIntoSections(input.text);
  const df = buildDocumentFrequency(rawSections);

  const sectionWordCounts = rawSections.map((sec) => sec.content.split(/\s+/).filter(Boolean).length);
  const totalSectionWords = Math.max(1, sectionWordCounts.reduce((a, b) => a + b, 0));
  const exactWeights = computeExactPercentages(sectionWordCounts);
  const totalWords = Math.max(1, input.text.split(/\s+/).filter(Boolean).length);

  const topics: DetectedTopic[] = rawSections.map((sec, idx) => {
    const topicId = uid('topic');
    const wordCount = sectionWordCounts[idx];
    const keywords = extractKeywordsFromText(sec.content, df, 6, rawSections.length);
    const definitions = extractDefinitions(sec.content, topicId);
    const facts = extractFacts(sec.content, topicId, keywords, definitions);
    const sentences = splitSentences(sec.content.slice(0, 24000));
    const summary = buildTopicSummary(sentences, keywords);

    return {
      id: topicId,
      title: sec.title,
      summary: summary || sec.content.slice(0, 220),
      content: sec.content,
      wordCount,
      weightPct: exactWeights[idx],
      readingMinutes: Math.max(1, Math.ceil(wordCount / 200)),
      difficulty: estimateDifficulty(sec.content),
      keywords,
      definitions,
      facts,
      colorIndex: idx % 6,
    };
  });

  const allKeywords = extractKeywordsFromText(input.text, df, 6, 1);
  const topTopics = [...topics].sort((a, b) => b.weightPct - a.weightPct);
  const summaryParts = topTopics.slice(0, 3).map((t) => `${t.title} (${t.weightPct}%)`);

  return {
    id: input.id ?? uid('mat'),
    title: input.title,
    fileName: input.fileName,
    fileType: input.fileType,
    fileSizeBytes: input.fileSizeBytes,
    pageOrSlideCount: input.pageOrSlideCount,
    rawText: input.text,
    wordCount: totalSectionWords > 0 ? totalWords : 1,
    estimatedReadMinutes: Math.max(1, Math.ceil(totalWords / 200)),
    topics,
    figures: input.figures ?? [],
    summary:
      topics.length >= 2
        ? `Covers ${topics.length} distinct ${/^chapter\s+\d+/i.test(topics[0].title) ? 'chapters' : 'topics'}. Largest sections: ${summaryParts.join(', ')}.`
        : topics[0]?.summary || `Covers ${topics.length} core topic centered on ${allKeywords.slice(0, 3).join(', ')}.`,
    tags: allKeywords.slice(0, 4).map((k) => ACRONYM_MAP[k.toLowerCase()] ?? (k.charAt(0).toUpperCase() + k.slice(1))),
    createdAt: now,
    updatedAt: now,
    lastAnalyzedAt: now,
    reviewedTopicIds: [],
    isSample: input.isSample,
  };
}
