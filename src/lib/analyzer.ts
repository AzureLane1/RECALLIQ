import type {
  DefinitionPair,
  DetectedTopic,
  Difficulty,
  KeyFact,
  StudyMaterial,
} from '../types';
import { detectAcademicLevel } from './levelDetector';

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
  'required', 'normal', 'common', 'present', 'due', 'secondary', 'increased', 'decreased',
  'reduced', 'start', 'end', 'left', 'right', 'upper', 'lower', 'mild', 'severe', 'acute',
  'chronic', 'total', 'based', 'shows', 'causes', 'associated', 'related', 'sided', 'wide',
  'narrow', 'deep', 'high', 'low', 'good', 'bad', 'true', 'false', 'center', 'middle',
  'regular', 'irregular', 'falling', 'rising', 'early', 'late', 'absent', 'present',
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
  ecg: 'ECG',
  ekg: 'EKG',
  qrs: 'QRS',
  av: 'AV',
  sa: 'SA',
  svt: 'SVT',
  vt: 'VT',
  vf: 'VF',
  af: 'AF',
  afib: 'AFib',
  chf: 'CHF',
  mi: 'MI',
  pda: 'PDA',
  vsd: 'VSD',
  asd: 'ASD',
  tof: 'TOF',
  rbb: 'RBBB',
  lbb: 'LBBB',
  rbbb: 'RBBB',
  lbbb: 'LBBB',
  hlhs: 'HLHS',
  tga: 'TGA',
  bp: 'BP',
  hr: 'HR',
  co: 'CO',
  lv: 'LV',
  rv: 'RV',
  la: 'LA',
  ra: 'RA',
  s1: 'S1',
  s2: 'S2',
  s3: 'S3',
  s4: 'S4',
  pvc: 'PVC',
  pac: 'PAC',
  mvp: 'MVP',
  st: 'ST',
  pr: 'PR',
  qt: 'QT',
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

  // Reject coordinate/lead/code key-value pairs like "II: V1", "V1: W", "A: B", "QRS: PR"
  if (/^[A-Za-z0-9]{1,4}\s*[:/|-]\s*[A-Za-z0-9]{1,4}$/.test(t)) return false;

  // Markdown headings (skip tiny code/symbol-only or standalone adjective/table-cell headings like "# II: V1" or "# Prolonged")
  if (/^#{1,4}\s+.+/.test(t)) {
    const body = t.replace(/^#{1,4}\s+/, '').trim();
    if (/^[A-Za-z0-9]{1,4}\s*[:/|-]\s*[A-Za-z0-9]{1,4}$/.test(body)) return false;
    if (body.length < 4 || !/[a-zA-Z]{3,}/.test(body)) return false;
    if (isAmbiguousOrIncompleteTerm(body)) return false;
    if (/^(prolonged|shortened|elevated|depressed|widened|narrowed|inverted|flattened|peaked|absent|present|normal|abnormal|benign|serious|onset|recent|stable|unstable|high grade avb)$/i.test(body)) {
      return false;
    }
    return true;
  }
  // Numbered headings like "1. Introduction" or "2.3 Memory Allocation"
  if (/^\d{1,2}(\.\d{1,2})?[.)]\s+[A-Z][^.!?]{2,64}$/.test(t)) {
    const body = t.replace(/^\d{1,2}(\.\d{1,2})?[.)]\s+/, '');
    if (body.split(/\s+/).length <= 8 && !isProseSentence(body)) return true;
  }
  // Explicit Section / Lesson / Lecture / Topic / Part
  if (/^(section|lesson|lecture|topic|part)\s+[\divxlc]+(?:\s*[:■▪●◆►|–—-]\s*.+)?$/i.test(t)) {
    if (t.split(/\s+/).length <= 10) return true;
  }
  // Standalone ALL-CAPS multi-word heading (skip short single acronyms, ECG leads, Roman numerals, or table label pairs)
  if (
    /^[A-Z][A-Z0-9\s&/:■-]{4,58}$/.test(t) &&
    !/[.!?,;]$/.test(t) &&
    !BARE_LABEL_BLOCKLIST.has(t.toLowerCase())
  ) {
    const words = t.split(/\s+/).filter(Boolean);
    // Reject if EVERY token is tiny (<=3 chars) or looks like a lead/roman numeral/code (e.g. "II: V1", "AVF AVL", "S1 S2")
    const substantiveWords = words.filter((w) => w.replace(/[^A-Z]/g, '').length >= 4);
    if (substantiveWords.length === 0) return false;
    if (t.includes(':') && substantiveWords.length < 2) return false;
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
 * Domain-agnostic detector for table column-header rows exported by DOCX/CSV/MD as:
 *   "Topic: Column A; Column B; Column C"
 * Accepts multi-word nominal phrases (e.g. "Abnormal structure", "Normal balance", "Legal basis")
 * while rejecting data-row sentences, numeric cells, nested "key: val" cells, and status sentinels.
 */
function isColumnHeaderRow(right: string): boolean {
  const cols = right.split(';').map((c) => c.trim()).filter(Boolean);
  if (cols.length < 1 || cols.length > 6) return false;
  return cols.every((col) => {
    if (col.length < 2 || col.length > 52) return false;
    const words = col.split(/\s+/).filter(Boolean);
    if (words.length > 6) return false;
    if (col.includes(':')) return false; // data rows contain nested "Label: value"
    if (/\d/.test(col)) return false; // data rows contain numbers/measurements
    // Reject single-word data-row sentinels/adjectives across ANY field
    if (words.length === 1 && /^(yes|no|true|false|none|null|na|n\/a|present|absent|positive|negative|normal|abnormal|regular|irregular|required|optional|conditional|high|low|mild|severe|acute|chronic|early|late|tall|deep|wide|narrow|flat|sharp|minor|major|good|bad|pass|fail|open|closed|active|inactive|valid|invalid)$/i.test(col)) {
      return false;
    }
    // Reject phrases that clearly state data values/verbs rather than column names
    if (/^(not required|not usually|no additional|due to|secondary to|caused by|results? in|leads? to|failure of|incomplete|complete|excessive|occluded|narrowed|narrowing|increased|decreased|reduced|prolonged|shortened|widened)\b/i.test(col)) {
      return false;
    }
    if (/\b(is|are|was|were|will|would|can|could|should|must|have|has|had|does|did|prevents?|produces?|allows?|enables?|causes?|results?|leads?|occurs?|requires?|affects?)\b/i.test(col)) {
      return false;
    }
    return /^[A-Za-z][A-Za-z0-9\s/()'-]*$/.test(col);
  });
}

function parseTableHeaderRow(line: string): { title: string; schema: string } | null {
  const t = line.trim();
  const colonIdx = t.indexOf(':');
  if (colonIdx < 4 || colonIdx > 68) return null;
  if (t.startsWith('#')) return null;

  const left = t.slice(0, colonIdx).trim();
  const right = t.slice(colonIdx + 1).trim();
  if (!right || /[.!?]$/.test(right)) return null;
  if (left.split(/\s+/).length > 8) return null;
  if (isAmbiguousOrIncompleteTerm(left)) return null;
  if (/^(look at|note|example|warning|caution|tip|required|conditional|step\s*\d+|figure|table|listing|see\s+)/i.test(left)) {
    return null;
  }
  // Reject short code/alphanumeric labels ("S1", "Q1", "V1") or entity rows with inline acronyms ("Foo Bar (ABC): ...")
  if (/^[A-Za-z]\d+$/.test(left)) return null;
  if (/\([A-Z0-9-]{2,8}\)/.test(left)) return null;

  const cols = right.split(';').map((c) => c.trim()).filter(Boolean);
  if (!isColumnHeaderRow(right)) return null;
  // Require at least 2 right-side columns OR a multi-word header pair (never solitary "Term: ShortValue")
  if (cols.length === 1) {
    if (!/^[A-Z]/.test(left) || left.split(/\s+/).length < 2) return null;
    if (cols[0].split(/\s+/).length < 2) return null;
  }
  const schema = cols.map((c) => c.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()).join('|');
  return { title: left, schema };
}

/**
 * Checks whether a standalone line is a real section title immediately introducing a table
 * (works across ANY discipline: medicine, law, accounting, CS, history, biology, engineering).
 */
function isStandaloneSectionTitleBeforeTable(line: string, nextNonEmpty: string): boolean {
  const t = line.trim();
  if (t.length < 6 || t.length > 68) return false;
  if (/[.!?,;:]$/.test(t)) return false;
  if (t.includes('|') || t.includes(';')) return false;
  if (isPureNoiseLine(t) || isProseSentence(t)) return false;
  if (isAmbiguousOrIncompleteTerm(t)) return false;
  if (/^(look at|note|example|figure|table|listing|chapter|part|section)\b/i.test(t)) {
    return false;
  }
  const words = t.split(/\s+/);
  if (words.length < 2 || words.length > 8) return false;
  return parseTableHeaderRow(nextNonEmpty) !== null;
}

/**
 * Priority 2: General structural heading & table-section segmentation.
 * Works across ANY subject's Markdown, PPTX slides, Word/Google Docs tables, and numbered outlines.
 * Automatically ignores stray single-cell table noise, keeps sub-tables sharing the same schema
 * grouped under their parent main topic, and merges duplicate or tiny sub-sections.
 */
function segmentByGenericHeadings(lines: string[]): RawSection[] {
  const cleanLines = lines
    .map((l) => l.trim())
    .filter((l) => !isPureNoiseLine(l));

  const hasRealTableHeaders = cleanLines.some((l) => parseTableHeaderRow(l) !== null);
  const rawSections: RawSection[] = [];
  const byNormTitle = new Map<string, RawSection>();
  let currentTitle = '';
  let currentSchema = '';
  let buffer: string[] = [];

  const getNextNonEmpty = (startIdx: number): string => {
    for (let j = startIdx + 1; j < cleanLines.length; j++) {
      if (cleanLines[j]) return cleanLines[j];
    }
    return '';
  };

  const flush = () => {
    const content = buffer.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    const wc = content.split(/\s+/).filter(Boolean).length;
    if (wc >= 10) {
      const title = currentTitle || 'Overview';
      // Deduplicate singular/plural matching headings (e.g. "Principle" + "Principles" -> one topic)
      const norm = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .split(' ')
        .map((w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
        .join(' ');
      const existing = byNormTitle.get(norm);
      if (existing) {
        existing.content += '\n\n' + content;
      } else {
        const entry: RawSection = {
          key: norm || `sec-${rawSections.length + 1}`,
          title,
          content,
          order: rawSections.length,
        };
        byNormTitle.set(norm, entry);
        rawSections.push(entry);
      }
    }
    buffer = [];
  };

  const isGenericColumn0 = (title: string) =>
    /^(disease|disorder|condition|term|concept|name|item|topic|parameter|feature|metric|category|class|type|mechanism|mechanisms|method|example|description|entry|record|field|stage|phase|step|element|component|factor|process|structure|function|case|case study|subgroup|subtype|subcategory|group|sequalae|sequelae|result|results|outcome|outcomes|onset)$/i.test(
      title.trim()
    );

  const isRepeatedSchema = (a: string, b: string) => {
    if (!a || !b) return false;
    if (a === b) return true;
    const setA = new Set(a.split('|').filter(Boolean));
    const setB = new Set(b.split('|').filter(Boolean));
    if (setA.size < 2 || setB.size < 2) return false;
    let overlap = 0;
    for (const x of setA) {
      if (setB.has(x)) overlap++;
      else {
        // Fuzzy token overlap for minor phrasing shifts like "ECG findings" vs "Electrocardiogram (ECG) findings"
        const tokensX = x.split(' ').filter((w) => w.length >= 4);
        if (tokensX.length > 0 && [...setB].some((y) => tokensX.some((tok) => y.includes(tok)))) overlap++;
      }
    }
    return overlap / Math.min(setA.size, setB.size) >= 0.67;
  };

  for (let i = 0; i < cleanLines.length; i++) {
    const trimmed = cleanLines[i];
    if (!trimmed) {
      if (buffer.length > 0 && buffer[buffer.length - 1] !== '') buffer.push('');
      continue;
    }

    const nextLine = getNextNonEmpty(i);

    // 1. Standalone section title immediately introducing a table
    if (isStandaloneSectionTitleBeforeTable(trimmed, nextLine)) {
      if (buffer.length > 0) flush();
      currentTitle = smartTitleCase(trimmed);
      const nextHdr = parseTableHeaderRow(nextLine);
      currentSchema = nextHdr?.schema ?? '';
      // Skip the generic column-header line directly below the standalone section title
      if (nextHdr) {
        let j = i + 1;
        while (j < cleanLines.length && !cleanLines[j]) j++;
        i = j;
      }
      continue;
    }

    // 2. Table column-header row ("Topic: Col A; Col B; Col C")
    const tableHdr = parseTableHeaderRow(trimmed);
    if (tableHdr) {
      const wordsInCurrent = buffer.join(' ').split(/\s+/).filter(Boolean).length;
      const isMinorSubTable =
        isGenericColumn0(tableHdr.title) ||
        (currentSchema && isRepeatedSchema(currentSchema, tableHdr.schema) && wordsInCurrent < 35);
      // Sub-table with generic col-0 label (e.g. "Subgroup:", "Disease:") or tiny repeated-schema fragment -> keep in parent topic
      if (isMinorSubTable && buffer.length > 0) {
        buffer.push(trimmed);
        continue;
      }
      // Generic col-0 label with empty buffer just updates schema without replacing currentTitle
      if (isGenericColumn0(tableHdr.title)) {
        currentSchema = tableHdr.schema;
        continue;
      }
      if (buffer.length > 0) flush();
      currentTitle = smartTitleCase(tableHdr.title);
      currentSchema = tableHdr.schema;
      continue;
    }

    // 3. Explicit Markdown / numbered / ALL-CAPS heading
    // When a document is table-structured, ignore stray short/abbreviated "# ..." markers
    // that come from single-cell labels inside old table exports
    if (isLikelyGenericHeading(trimmed)) {
      const cleaned = cleanGenericHeading(trimmed);
      const words = cleaned.split(/\s+/).filter(Boolean);
      const looksLikeStrayLabel =
        hasRealTableHeaders &&
        /^#\s+/.test(trimmed) &&
        !isStandaloneSectionTitleBeforeTable(cleaned, nextLine) &&
        (words.length <= 3 && !/(introduction|overview|summary|conclusion|appendix|references|glossary|methods|results|discussion|background|chapter|unit|module|lesson|part)/i.test(cleaned)
          && words.some((w) => w.length <= 3 || /^(high|low|mild|severe|acute|chronic|early|late|prolonged|shortened|elevated|depressed)$/i.test(w)));
      if (looksLikeStrayLabel) {
        continue;
      }
      if (buffer.length > 0) flush();
      currentTitle = cleaned;
      currentSchema = '';
      continue;
    }

    buffer.push(trimmed);
  }
  flush();

  // Merge tiny sub-sections (< 32 words) into the adjacent main section so only real MAIN parts remain
  const merged: RawSection[] = [];
  for (const sec of rawSections) {
    const wc = sec.content.split(/\s+/).filter(Boolean).length;
    if (merged.length > 0 && wc < 32) {
      merged[merged.length - 1].content += '\n\n' + sec.title + '\n' + sec.content;
    } else if (merged.length === 0 && wc < 32 && rawSections.length > 1) {
      merged.push(sec);
    } else {
      merged.push(sec);
    }
  }
  if (merged.length >= 2 && merged[0].content.split(/\s+/).filter(Boolean).length < 32) {
    merged[1].content = merged[0].title + '\n' + merged[0].content + '\n\n' + merged[1].content;
    merged.shift();
  }

  // Cap runaway non-chapter docs (keep max 16 main parts by merging smallest adjacent pair)
  while (merged.length > 16) {
    let minIdx = 1;
    let minWc = Infinity;
    for (let i = 1; i < merged.length; i++) {
      const wc = merged[i].content.split(/\s+/).filter(Boolean).length;
      if (wc < minWc) {
        minWc = wc;
        minIdx = i;
      }
    }
    merged[minIdx - 1].content += '\n\n' + merged[minIdx].content;
    merged.splice(minIdx, 1);
  }

  // Replace generic "Overview" title on the first section with descriptive keywords from its actual content
  const df = buildDocumentFrequency(merged);
  for (const sec of merged) {
    if (/^(Overview|Section\s+\d+)$/i.test(sec.title)) {
      const kws = extractKeywordsFromText(sec.content, df, 2, merged.length);
      if (kws.length > 0) {
        sec.title = kws
          .map((k) => ACRONYM_MAP[k.toLowerCase()] ?? (k.charAt(0).toUpperCase() + k.slice(1)))
          .join(' & ');
      }
    }
  }

  return merged;
}

/**
 * Priority 3: Smart topic segmentation for headingless prose OR flattened DOCX tables.
 * Detects real subject transitions (e.g. Auscultation -> ECG -> Arrhythmias -> Congenital defects),
 * NEVER drops short table cells, and guarantees UNIQUE, descriptive topic titles.
 */
function segmentPlainProse(text: string): RawSection[] {
  const blocks = text
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 0);

  const totalWords = text.split(/\s+/).filter(Boolean).length;
  const avgBlockWords = blocks.length > 0 ? totalWords / blocks.length : totalWords;
  const isFlattenedTable = avgBlockWords < 8 && blocks.length > 12;

  // For flattened DOCX tables, group into cohesive mini-paragraphs at natural header/table-start boundaries
  let units: string[];
  if (isFlattenedTable) {
    const rawLines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    const tableHeaderCue = /^(auscultation|ecg|ekg|arrhythmia|tachycardia|bradycardia|congenital|valvular|murmur|bundle branch|av block|heart block|ischemia|infarction|cardiomyopathy|pericard|introduction|overview|summary|definition|classification|etiology|pathophysiology|diagnosis|management|treatment|complication|formula|theorem|chapter|unit|lesson|topic|part)\b/i;
    units = [];
    let cur: string[] = [];
    for (const line of rawLines) {
      const startsNewTable =
        cur.length >= 10 &&
        line.length <= 42 &&
        !/[.,;]$/.test(line) &&
        tableHeaderCue.test(line);
      if (startsNewTable || cur.length >= 18) {
        units.push(cur.join('. '));
        cur = [line];
      } else {
        cur.push(line);
      }
    }
    if (cur.length > 0) units.push(cur.join('. '));
  } else {
    units = blocks;
  }

  if (units.length >= 3) {
    const targetGroups = Math.min(8, Math.max(2, Math.ceil(units.length / (isFlattenedTable ? 3 : 4))));
    const perGroup = Math.ceil(units.length / targetGroups);
    const rawChunks: string[] = [];
    for (let i = 0; i < units.length; i += perGroup) {
      rawChunks.push(units.slice(i, i + perGroup).join('\n\n'));
    }

    // Build TF-IDF across chunks so each topic gets its DISTINCT signature keywords (zero duplicate words across titles!)
    const chunkDf = new Map<string, number>();
    for (const chunk of rawChunks) {
      for (const tok of new Set(tokenize(chunk))) {
        chunkDf.set(tok, (chunkDf.get(tok) ?? 0) + 1);
      }
    }

    const usedTitleTokens = new Set<string>();
    const titleStem = (word: string): string => {
      const w = word.toLowerCase();
      if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
      if (w.length > 4 && w.endsWith('es') && /(ch|sh|ss|x|z)es$/.test(w)) return w.slice(0, -2);
      if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
      return w;
    };
    const genericTitleWords = new Set(['wave', 'waves', 'lead', 'leads', 'rate', 'rates', 'line', 'lines', 'beat', 'beats', 'node', 'nodes', 'area', 'areas', 'side', 'sides']);
    const autoSections: RawSection[] = rawChunks.map((chunk, idx) => {
      const candidates = extractKeywordsFromText(chunk, chunkDf, 12, rawChunks.length);
      const uniquePick: string[] = [];
      for (const kw of candidates) {
        const stem = titleStem(kw);
        if (!usedTitleTokens.has(stem) && !genericTitleWords.has(kw.toLowerCase())) {
          uniquePick.push(kw);
          usedTitleTokens.add(stem);
        }
        if (uniquePick.length === 2) break;
      }
      if (uniquePick.length < 2) {
        for (const kw of candidates) {
          const stem = titleStem(kw);
          if (!usedTitleTokens.has(stem)) {
            uniquePick.push(kw);
            usedTitleTokens.add(stem);
          }
          if (uniquePick.length === 2) break;
        }
      }
      const chosen = uniquePick.length > 0 ? uniquePick : candidates.slice(0, 2);
      const derivedTitle =
        chosen.length > 0
          ? chosen
              .map((k) => ACRONYM_MAP[k.toLowerCase()] ?? (k.charAt(0).toUpperCase() + k.slice(1)))
              .join(' & ')
          : `Section ${idx + 1}`;
      return {
        key: `auto-${idx + 1}`,
        title: derivedTitle,
        content: chunk,
        order: idx,
      };
    });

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
  if (genericSections.length >= 2) {
    const totalWords = genericSections.reduce(
      (sum, s) => sum + s.content.split(/\s+/).filter(Boolean).length,
      0
    );
    const maxPct = Math.max(
      ...genericSections.map((s) => s.content.split(/\s+/).filter(Boolean).length / Math.max(1, totalWords))
    );
    // Reject degenerate splits (e.g. one stray label splitting a long doc into 23% + 77%)
    const isDegenerateSplit =
      genericSections.length === 2 && totalWords >= 600 && maxPct > 0.72;
    if (!isDegenerateSplit) return genericSections;
  }

  // 3. Fallback: auto-group plain prose paragraphs / table sections cleanly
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

const TERM_BAD_START = /^(if|when|while|since|next|then|finally|now|here|there|once|after|before|because|although|though|however|therefore|thus|hence|moreover|furthermore|instead|meanwhile|otherwise|unless|until|whether|as|so|also|just|even|only|both|each|every|some|many|most|several|all|any|no|none|one|two|three|for|from|into|with|without|within|under|over|between|through|during|around|against|about|above|below|across|behind|beyond|make|take|give|keep|put|let|set|get|use|using|click|select|open|connect|disconnect|download|install|upload|check|uncheck|verify|ensure|avoid|run|press|hold|drag|drop|look|notice|remember|note|tip|warning|caution|important|example|figure|fig|listing|table|step|chapter|section|contents|part|unit|page|slide|you|your|yours|we|our|ours|they|their|he|she|it|its|this|that|these|those|what|which|who|whom|whose|where|why|how|such|like|unlike|similar|different|another|other|center|left|right|top|bottom|yes|true|false|details|detail|description|overview|summary|result|results|output|input|code|understanding|initiating|continue|whenever|schedule|view|specify|disorder|condition|disease|problem|issue|item|thing|stuff|not|never|always|already|almost|often|usually|changes|change|update|updates|previous|completely|partially|narrowed|narrowing|occluded|discontinuity|communication|single common|aortic narrowing|hypoplastic left ventricle|both great|all pulmonary|screen requirements|data coming|trigger)\b/i;

const TERM_BAD_INTERNAL = /\b(you|your|yours|will|would|could|should|shall|must|might|can|may|does|did|have|has|had|been|being|was|were|isn't|aren't|don't|doesn't|didn't|won't|if|when|while|because|although|though|however|therefore|that|which|where|whose|who|make sure|need to|want to|going to|able to|try to|in this|this section|this app|this project|for this|all other|same as|listing|figure|chapter|action|reminding|coming from|options|uncheck|requirements)\b/i;

const TERM_BAD_END = /\b(is|are|was|were|be|been|to|of|in|on|at|by|for|with|from|the|a|an|and|or|but|as|that|this|these|those|it|its|they|them|he|she|we|us|if|then|than|not|no|unless|until|every|each|data|section|process|code|app|project|options)\b$/i;

function dedupeRepeatedWords(phrase: string): string {
  const words = phrase.trim().split(/\s+/);
  // Collapse exact consecutive duplicates: "MQTT MQTT" -> "MQTT"
  const noAdj = words.filter((w, i) => i === 0 || w.toLowerCase() !== words[i - 1].toLowerCase());
  // Collapse trailing repeat of first word: "Effektif Workflow Effektif" -> "Effektif Workflow"
  if (noAdj.length >= 3 && noAdj[noAdj.length - 1].toLowerCase() === noAdj[0].toLowerCase()) {
    noAdj.pop();
  }
  return noAdj.join(' ');
}

function fixPdfLineWrapArtifacts(text: string): string {
  return text
    .replace(/([a-zA-Z])-\s+([a-z]{2,})/g, '$1-$2') // "location- aware" -> "location-aware"
    .replace(/[\u2600-\u27BF\u{1F300}-\u{1FAFF}]|\uFE0E|\uFE0F/gu, '') // strip emojis & variation selectors
    .replace(/\.{2,}/g, '.') // collapse ".." or stray ellipses inside sentences
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

const WEAK_STANDALONE_TERMS = new Set([
  'absence', 'presence', 'vibration', 'vibrations', 'delay', 'expedite', 'failure', 'loss', 'gain',
  'depression', 'elevation', 'inversion', 'change', 'changes', 'finding', 'findings', 'result',
  'results', 'outcome', 'outcomes', 'effect', 'effects', 'mechanism', 'mechanisms', 'function',
  'functions', 'purpose', 'benefit', 'benefits', 'advantage', 'disadvantage', 'feature', 'features',
  'factor', 'factors', 'cause', 'causes', 'reason', 'reasons', 'response', 'condition', 'conditions',
  'problem', 'problems', 'issue', 'issues', 'action', 'actions', 'method', 'methods', 'technique',
  'approach', 'pattern', 'patterns', 'sequence', 'structure', 'structures', 'component', 'components',
  'element', 'elements', 'stage', 'stages', 'phase', 'phases', 'level', 'levels', 'point', 'points',
  'rate', 'rates', 'lead', 'leads', 'wave', 'waves', 'topic', 'topics', 'broker', 'schedule',
  'parking', 'script', 'scripts', 'provides', 'provide', 'longitude', 'latitude', 'sensor', 'sensors',
  'device', 'devices', 'button', 'buttons', 'message', 'messages', 'string', 'strings', 'array',
  'object', 'server', 'client', 'folder', 'project', 'tutorial', 'widget', 'widgets', 'chart',
  'graph', 'screen', 'icon', 'link', 'site', 'line', 'lines', 'port', 'ports', 'loop', 'setup',
  'flow', 'flows', 'role', 'roles', 'task', 'tasks', 'item', 'items', 'area', 'areas', 'side',
  'sides', 'block', 'pause', 'onset', 'sequalae', 'sequelae', 'disease', 'syndrome', 'disorder',
  'valve', 'valves', 'murmur', 'murmurs', 'sound', 'sounds', 'complex', 'interval', 'segment',
  'pulmonary', 'cardiac', 'ventricular', 'atrial', 'arterial', 'venous', 'systemic', 'sinus',
  'physiologically', 'clinical', 'normal', 'abnormal', 'isolated', 'required', 'conditional',
  'complete', 'partial', 'severe', 'mild', 'acute', 'chronic', 'primary', 'secondary', 'initial',
  'final', 'early', 'late', 'increase', 'decrease', 'increased', 'decreased', 'reduced', 'high',
  'low', 'wide', 'narrow', 'deep', 'tall', 'sharp', 'flat', 'slow', 'fast', 'regular', 'irregular',
  'look', 'note', 'check', 'view', 'click', 'select', 'open', 'type', 'types', 'name', 'list',
]);

function isGoodKeyTerm(raw: string, knownDefTerms?: Set<string>): boolean {
  const t = raw.trim().replace(/[.,;:!?]+$/, '');
  if (t.length < 3 || t.length > 48) return false;
  const lower = t.toLowerCase();
  // Always allow terms that came from validated DefinitionPairs
  if (knownDefTerms?.has(lower)) return true;
  if (STOP_WORDS.has(lower) || WEAK_STANDALONE_TERMS.has(lower)) return false;
  if (/^[a-z]+(ly|ing|ed|es|ize|ify)$/i.test(t) && t.split(/\s+/).length === 1) return false;
  if (TERM_BAD_START.test(t) || TERM_BAD_END.test(t)) return false;
  if (/[<>{}[\]=;$@#%^&*+~`"'\\|!?]/.test(t)) return false;
  // Require either a known acronym/proper term or a multi-word noun phrase
  const words = t.split(/\s+/);
  if (words.length === 1) {
    if (ACRONYM_MAP[lower]) return true;
    if (/^[A-Z]{2,6}$/.test(t)) return true; // TOF, VSD, ASD, PDA, HLHS, QRS, ECG, MQTT, SQL
    // Reject vague standalone lowercase nouns
    if (/^[a-z]+$/.test(t) && t.length < 7) return false;
    // Even longer single lowercase words must not be generic adjectives/abstract nouns
    if (/(tion|sion|ment|ness|ity|ance|ence|able|ible|ical|ous|ive)$/i.test(t) && !/^[A-Z]/.test(t)) {
      return false;
    }
  }
  return /[a-zA-Z]{2,}/.test(t);
}

function normalizeReviewerGrammar(text: string): string {
  return text
    .replace(/\bresult\s+to\b/gi, 'results in')
    .replace(/\bresults\s+to\b/gi, 'results in')
    .replace(/\bresulting\s+to\b/gi, 'resulting in')
    .replace(/\bresulted\s+to\b/gi, 'resulted in')
    .replace(/\s*\u2B50\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const AMBIGUOUS_SINGLE_TERMS = new Set([
  'normal', 'abnormal', 'recent', 'initial', 'early', 'late', 'onset', 'mild', 'moderate',
  'severe', 'acute', 'chronic', 'primary', 'secondary', 'standing', 'squatting', 'inspiration',
  'expiration', 'regular', 'irregular', 'benign', 'serious', 'positive', 'negative', 'present',
  'absent', 'high', 'low', 'left', 'right', 'upper', 'lower', 'anterior', 'posterior', 'inferior',
  'lateral', 'septal', 'trigger', 'action', 'input', 'output', 'overview', 'summary', 'comparison',
  'example', 'details', 'description', 'sequence', 'baseline', 'classic', 'typical', 'atypical',
  'acute onset', 'chronic phase', 'early stage', 'late stage', 'other', 'unknown', 'mixed',
]);

function isAmbiguousOrIncompleteTerm(raw: string): boolean {
  const t = raw.trim().replace(/[.,;:!?()[\]]+$/g, '').trim();
  if (!t) return true;
  if (AMBIGUOUS_SINGLE_TERMS.has(t.toLowerCase())) return true;
  // Reject bare qualifiers with no subject noun: "Type 2", "Type 1", "Stage 3", "Phase II", "Grade 1", "Class A", "Second Degree", "Third Degree"
  if (
    /^(type|stage|phase|class|grade|level|group|tier|form|mode|step|case|part|degree|order|series|version|variant|subtype|category|model|method|option|choice|item|table|figure|section|chapter)\s+(\d+[a-z]?|[ivxlcdm]+|[a-z]|one|two|three|four|five)$/i.test(
      t
    )
  ) {
    return true;
  }
  if (
    /^(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th)\s*(degree|stage|phase|type|class|grade|level|order|tier|step|part|form|line|choice)?$/i.test(
      t
    )
  ) {
    return true;
  }
  return false;
}

function cleanTableDefinitionText(raw: string): string {
  return raw
    .replace(/\u2B50/g, '')
    .replace(/\u2705|\u2713|\u2714/g, 'Present')
    .replace(/\u26D4\uFE0F?|\u274C|\u2717|\u2718/g, 'Absent')
    .replace(/([a-z0-9)])([‘“])/gi, '$1 $2')
    .replace(/\bnonconductionwith\b/gi, 'non-conduction with')
    .replace(/[A-Za-z][A-Za-z0-9\s/-]{0,24}:\s*(?=;|$)/g, '') // strip empty "QRS complex:;"
    .replace(/\s*;\s*;+/g, '; ')
    .replace(/^\s*[;:,]+\s*/, '')
    .replace(/\s*[;:,]+\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isGoodTerm(raw: string): boolean {
  const cleaned = dedupeRepeatedWords(
    raw
      .trim()
      .replace(/^[\u2B50•\-*\d.)\s]+/, '')
      .replace(/[*:_]+$/g, '')
  );
  if (cleaned.length < 3 || cleaned.length > 56) return false;
  const words = cleaned.split(/\s+/);
  if (words.length > 7) return false;
  if (!/^[A-Z]/.test(cleaned) && !/^(mRNA|tRNA|rRNA|iOS|iPhone|iPad|pH|cDNA|eMMC)\b/.test(cleaned)) {
    return false;
  }
  if (isAmbiguousOrIncompleteTerm(cleaned)) return false;
  if (TERM_BAD_START.test(cleaned)) return false;
  if (TERM_BAD_INTERNAL.test(cleaned)) return false;
  if (TERM_BAD_END.test(cleaned)) return false;
  if (/[<>{}[\]=;$@#%^&*+~`"'\\|!?]/.test(cleaned)) return false;
  if (/\d{3,}/.test(cleaned)) return false;
  if (words.length === 1 && WEAK_STANDALONE_TERMS.has(cleaned.toLowerCase())) return false;
  if (STOP_WORDS.has(cleaned.toLowerCase())) return false;
  return /[a-zA-Z]{2,}/.test(cleaned);
}

function cleanTerm(raw: string): string {
  return dedupeRepeatedWords(
    raw
      .trim()
      .replace(/^[\u2B50•\-*]\s*/, '')
      .replace(/^\*\*|\*\*$/g, '')
      .replace(/\s+/g, ' ')
      .replace(/[:.,;]+$/, '')
  );
}

function isCompleteCleanDefinition(def: string): boolean {
  const d = def.trim();
  if (d.length < 18 || d.length > 260) return false;
  // Reject bare column-header rows like "P wave pattern; Physiology." or "Description; ECG Findings."
  if (/^(p wave pattern|ecg findings|clinical manifestation|abnormal structure|embryologic basis|description|physiology|pr interval|qrs complex|st segment|t wave|u wave)\b[;\s,:a-z]*\.?$/i.test(d) && d.split(/\s+/).length <= 5) {
    return false;
  }
  if (/\.{3,}/.test(d)) return false; // TOC dot-leaders
  if (/[,;:]\s*\.?$/.test(d)) return false; // Cut off mid-clause ("suggest,.")
  if (/:\s*;|;;|\bType:\s*Tachyarrhythmias\b/i.test(d)) return false; // Raw broken spreadsheet row dump
  if ((d.match(/;/g) || []).length >= 4) return false; // Unreadable raw table dump with 5+ cells
  if (/\b[a-z]{5,}[A-Z][a-z]{3,}\b/.test(d) && !/\b(digitalWrite|analogRead|MainActivity|ImageView|JavaScript|TypeScript|NodeRED|TinyGPS|Serial|ArrayList|HashMap|WebSocket|localStorage|sessionStorage)\b/.test(d)) {
    return false; // Stuck DOCX cells like "preloadIncreased" or "conductionAtrial"
  }
  if (/^(what|when|where|why|how|which|who|should|could|would|do|does|did|is|are|can)\b/i.test(d)) {
    return false; // It's a question, not a definition
  }
  if (/\b(listing\s+\d|figure\s+\d|fig\.\s*\d|table\s+\d|chapter\s+\d|section\s+\d|this section|in later sections|in earlier sections|you will see|in this case|the same as|see above|see below|click here|already an|as well\b|view a list|specify what|next three buttons|in arduino code only|look at lead|create table sql)\b/i.test(d)) {
    return false;
  }
  if (/[\u2600-\u27BF\u{1F300}-\u{1FAFF}\u2B50]/gu.test(d)) return false;
  if (/<[a-z/!][^>]*>|<\?php/i.test(d)) return false;
  // Reject sentences clearly cut off at a PDF line wrap (ending in dangling article/prep/adj)
  if (/\b(the|a|an|of|to|in|on|at|by|for|with|from|and|or|but|that|which|who|whom|whose|this|these|those|their|your|its|through|across|during|within|without|between|under|over|into|onto|upon|about|as|per|via|than|then|standard|custom|human|different|various|certain|new|old|other|each|every|all|any|some|many|more|most|not|be|is|are|was|were|will|would|can|should|must|remote|local|global|external|internal|digital|analog|primary|secondary|required|following)\.?$/i.test(d)) {
    return false;
  }
  // Reject broken dangling gerund fragments, positional lead-ins, or UI imperative instructions
  if (/^(always|also|just|even|still|only|actually|basically|simply|usually|normally|typically|often|sometimes|expediting|including|using|being|seen in|done in|the next|in arduino code|select how|click |tap |press |uncheck |check |enter |type |not required for|very simple|in string format)\b/i.test(d)) {
    return false;
  }
  if (d.split(/\s+/).length < 4) return false;
  return true;
}

function extractDefinitions(content: string, topicId: string): DefinitionPair[] {
  const defs: DefinitionPair[] = [];
  const seen = new Set<string>();

  const addDef = (rawTerm: string, rawDef: string, sentence: string) => {
    const term = cleanTerm(rawTerm);
    const definition = cleanTableDefinitionText(
      normalizeReviewerGrammar(fixPdfLineWrapArtifacts(rawDef.replace(/^[—\-:]+\s*/, '')))
    );
    if (!isGoodTerm(term)) return;
    if (!isCompleteCleanDefinition(definition)) return;
    if (/\b(figure|listing|table|look at)\s+\d?/i.test(term)) return;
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
      sentence: normalizeReviewerGrammar(sentence.trim()),
      difficulty: diff,
    });
  };

  // Limit line scan on massive chapters while keeping strong coverage
  const lines = content.split('\n');
  for (const line of lines) {
    if (defs.length >= 22) break;
    const trimmed = line.trim().replace(/^[\u2B50•\-*]\s*/, '');
    if (isTocLine(trimmed)) continue;
    const colonMatch = trimmed.match(/^([A-Za-z0-9()/\s'-]{2,54}):\s+(.{12,260})$/);
    if (colonMatch) {
      addDef(colonMatch[1], colonMatch[2], trimmed);
      continue;
    }
    const dashMatch = trimmed.match(/^([A-Za-z0-9()/\s'-]{2,54})\s+[—–-]\s+(.{12,260})$/);
    if (dashMatch) {
      addDef(dashMatch[1], dashMatch[2], trimmed);
    }
  }

  // Pattern 1b: Structured flattened-table pairs (e.g. congenital disease / bradycardia rows)
  // Detects "Disease/Condition. Description. Basis/Embryology. Required: ..." produced when DOCX tables flatten
  if (defs.length < 22) {
    const rawClauses = content
      .replace(/[\u2B50]/g, '\n')
      .split(/\n+/)
      .flatMap((line) => line.split(/\.\s+(?=[A-Z])/))
      .map((c) => c.trim().replace(/\.$/, ''))
      .filter((c) => c.length >= 3);

    const looksLikeEmbryologyOrCause = /^(failure of|abnormal |impaired |unequal |anterosuperior |inability of |alternating patterns |depolarizes |all pulmonary |complete |completely occluded |occluded |narrowed |narrowing |discontinuity |hypoplastic |two aortic |both great |ventricular septal defect,|transposition|tricuspid|mitral)/i;
    const isRowDescriptionCell = /^(completely occluded|occluded|narrowed|narrowing|discontinuity|hypoplastic left ventricle|both great|all pulmonary|two aortic|single common|communication between|aortic narrowing|ventricular septal defect,|failure of|abnormal|impaired|unequal|anterosuperior|inability of|alternating patterns|depolarizes|required|conditional|not required|not usually|abnormal structure|embryologic basis|communication necessary|clinical manifestation|ecg findings|description|heart rhythms|infarction stages|disorder in|obstructive congenital|cyanotic|acyanotic|pr interval|qrs complex|p waves|st segment|t wave|u wave|look at|note)\b/i;

    for (let i = 0; i < rawClauses.length - 1; i++) {
      if (defs.length >= 22) break;
      const head = rawClauses[i].replace(/^[\u2B50•\-*]\s*/, '').trim();
      const next = rawClauses[i + 1].trim();
      const next2 = (rawClauses[i + 2] || '').trim();
      if (
        /^[A-Z][A-Za-z0-9()/\s-]{3,56}$/.test(head) &&
        head.split(/\s+/).length >= 2 &&
        head.split(/\s+/).length <= 7 &&
        !isRowDescriptionCell.test(head) &&
        !/\b(is|are|was|were|due to|secondary to|results?|leads?|required|not required)\b/i.test(head) &&
        looksLikeEmbryologyOrCause.test(next) &&
        next.length >= 18
      ) {
        const useNext2 =
          Boolean(next2) &&
          !/^[A-Z][A-Za-z0-9()/\s-]{3,42}$/.test(next2) &&
          (looksLikeEmbryologyOrCause.test(next2) || /^(required|conditional|not usually|failure to reach)/i.test(next2)) &&
          next.length + next2.length <= 210;
        const combined = useNext2 ? `${next}. ${next2}` : next;
        addDef(head, combined, `${head}: ${combined}.`);
        // Advance past consumed description cells so cell 2 is never misread as the next disease name!
        i += useNext2 ? 2 : 1;
      }
    }
  }

  // Pattern 2: Inline prose definitions & cause-effect / clinical pairs
  if (defs.length < 22) {
    const sample = content.length > 32000 ? content.slice(0, 32000) : content;
    const sentences = splitSentences(sample);
    const patterns: RegExp[] = [
      /^([A-Z][A-Za-z0-9\s()/-]{1,48}?)\s+(?:is|are|refers to|means|represents|describes|is defined as|can be defined as)\s+(?:the\s+|a\s+|an\s+)?(.{18,220})\.?$/i,
      /^The\s+([a-zA-Z][A-Za-z0-9\s-]{2,42}?)\s+(?:is|are|refers to|acts as|functions as|serves as)\s+(.{18,220})\.?$/i,
    ];

    for (const sentence of sentences) {
      if (defs.length >= 22) break;
      let matched = false;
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
          matched = true;
          break;
        }
      }
      if (matched) continue;

      // Pattern 3: Clinical / scientific cause-effect & association pairs
      // Also handles Philippine reviewer phrasing "result to" / "resulting to"
      const relMatch = sentence.match(
        /^([A-Z][A-Za-z0-9\s()/-]{1,46}?)\s+(due to|secondary to|caused by|results? from|results? in|results? to|resulting (?:in|to)|leads? to|associated with|characterized by|seen in|presents? with)\s+(.{10,200})\.?$/i
      );
      if (relMatch) {
        const term = relMatch[1].trim();
        const relation = normalizeReviewerGrammar(relMatch[2].toLowerCase());
        const body = relMatch[3].trim().replace(/\.$/, '');
        addDef(term, `${relation} ${body}`, sentence);
      }
    }
  }

  // Also extract embedded clinical/table clauses separated by ". " (e.g. "S1 ... Loud S1 due to ...")
  if (defs.length < 22) {
    const relInline = content.slice(0, 32000).matchAll(
      /\b([A-Z][A-Za-z0-9()/-]+(?:\s+[A-Za-z0-9()/-]+){0,3})\s+(due to|secondary to|caused by|results? in|results? to|resulting (?:in|to)|leads? to|characterized by|associated with)\s+([^.;\n]{10,160})/g
    );
    for (const m of relInline) {
      if (defs.length >= 22) break;
      const term = m[1].trim();
      const relation = normalizeReviewerGrammar(m[2].toLowerCase());
      const body = m[3].trim().replace(/\.$/, '');
      addDef(term, `${relation} ${body}`, m[0]);
    }
  }

  return defs.slice(0, 22);
}

function isCodeOrPromoSentence(s: string): boolean {
  if (/https?:\/\/|www\.|\/\/[a-z0-9.-]+\.[a-z]{2,}/i.test(s)) return true;
  if (/<[a-z/!][^>]*>|<\?php|\bcreate table\b|\bselect\s+.+\s+from\b|\binsert into\b|\bupdate\s+\w+\s+set\b/i.test(s)) {
    return true;
  }
  if (/\$[a-zA-Z_]\w*|\\n|\{\s*\$|\}\s*else|;\s*\}|==\s*"|!=\s*"|\bvoid\s+\w+\(|\bSerial\.|\bdigitalWrite|\banalogRead|\bfunction\s+\w+\(\)|#include|\bscript tag\b|\bcode \(arduino\)\b/i.test(s)) {
    return true;
  }
  if (/[\u2B50\u2705\u26D4]/.test(s)) return true;
  if (/[<≤≥>]\s*\d+\s*:/.test(s)) return true;
  if (/^(look at|you want the|as soon as you|not required in|conditional:|in addition to create)\b/i.test(s.trim())) {
    return true;
  }
  if (/\b(in this book|example in this book|complete url|query string|download from|downloaded from|hosted at|listing\s+\d|figure\s+\d|fig\.\s*\d|table\s+\d|chapter\s+\d|in later sections|in earlier sections|you will see)\b/i.test(s)) {
    return true;
  }
  if (/[<>{}[\];]{2,}/.test(s)) return true;
  return false;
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
  const knownDefTerms = new Set(defs.map((d) => d.term.toLowerCase()));
  const kwSet = new Set(keywords.map((k) => k.toLowerCase()));
  const scored: { s: string; score: number; keyTerm: string }[] = [];

  for (const rawS of sentences) {
    const s = normalizeReviewerGrammar(fixPdfLineWrapArtifacts(rawS));
    if (isCodeOrPromoSentence(s)) continue;
    const words = s.split(/\s+/);
    if (words.length < 7 || words.length > 40) continue;
    const lower = s.toLowerCase();
    // Skip fragments that don't have a clear verb (incomplete table rows)
    if (!/\b(is|are|was|were|has|have|had|can|will|does|do|causes?|produces?|results?|leads?|occurs?|prevents?|allows?|enables?|generates?|synthesizes?|uses?|carries?|stores?|controls?|regulates?|contains?|divides?|executes?|absorbs?|makes?|grows?|transmits?|communicates?|provides?|measures?|converts?|builds?|splits?|reduces?|increases?|lowers?|decreases?|modifies|breaks?|operates?|connects?|supports?|requires?|consists?)\b/i.test(s)) {
      continue;
    }
    let score = 0;
    let bestKw = '';

    // Prefer exact validated definition terms appearing in the sentence
    for (const def of defs) {
      if (lower.includes(def.term.toLowerCase()) && def.term.length > bestKw.length) {
        bestKw = def.term;
        score += 3;
      }
    }
    for (const kw of kwSet) {
      if (lower.includes(kw)) {
        score += 2;
        if (!bestKw && isGoodKeyTerm(kw, knownDefTerms)) {
          bestKw = ACRONYM_MAP[kw] ?? kw;
        }
      }
    }
    if (/\d+/.test(s)) score += 1.5;
    if (/\b(because|therefore|causes|results in|leads to|enables|prevents|increases|decreases|converts|produces|requires|consists of|known as|discovered|invented|established|controls|regulates|stores|executes|schedules|transmits|communicates|provides)\b/i.test(s)) {
      score += 2.2;
    }
    if (!defSentences.has(lower)) score += 0.5;

    // Last resort: ONLY accept a strong proper/acronym/multi-word concept (never random filler words like "absence" or "provides"!)
    if (!bestKw) {
      const capPhrase = s.match(/\b([A-Z][a-zA-Z0-9-]+(?:\s+[A-Z][a-zA-Z0-9-]+){0,2})\b/);
      if (capPhrase && isGoodKeyTerm(capPhrase[1], knownDefTerms)) {
        bestKw = capPhrase[1];
      }
    }
    if (!isAmbiguousOrIncompleteTerm(bestKw) && isGoodKeyTerm(bestKw, knownDefTerms) && score >= 2) {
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

  const academicLevel = detectAcademicLevel({
    title: input.title,
    rawText: input.text,
    topics,
  });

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
    academicLevel,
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
