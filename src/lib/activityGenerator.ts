import type {
  AcademicLevel,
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
import { ACADEMIC_LEVEL_META, detectAcademicLevel } from './levelDetector';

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
  if (!t) return '';
  if (/^(mRNA|tRNA|rRNA|iOS|iPhone|iPad|pH|cDNA|eMMC)\b/.test(t)) return t;
  return t[0].toUpperCase() + t.slice(1);
}

function fixWrapAndNoise(s: string): string {
  return s
    .replace(/([a-zA-Z])-\s+([a-z]{2,})/g, '$1-$2')
    .replace(/\u2B50/g, '')
    .replace(/\u2705|\u2713|\u2714/g, 'Present')
    .replace(/\u26D4\uFE0F?|\u274C|\u2717|\u2718/g, 'Absent')
    .replace(/[\u2600-\u27BF\u{1F300}-\u{1FAFF}]|\uFE0E|\uFE0F/gu, '')
    .replace(/([a-z0-9)])([‘“])/gi, '$1 $2')
    .replace(/\bnonconductionwith\b/gi, 'non-conduction with')
    .replace(/\bresult\s+to\b/gi, 'results in')
    .replace(/\bresults\s+to\b/gi, 'results in')
    .replace(/\bresulting\s+to\b/gi, 'resulting in')
    .replace(/[A-Za-z][A-Za-z0-9\s/-]{0,24}:\s*(?=;|$)/g, '')
    .replace(/\s*;\s*;+/g, '; ')
    .replace(/^\s*[;:,]+\s*/, '')
    .replace(/\s*[;:,]+\s*$/, '')
    .replace(/\s+and can be downloaded from\s+https?:\/\/\S+/gi, '')
    .replace(/\s+hosted at\s+https?:\/\/\S+/gi, '')
    .replace(/\.{2,}/g, '.')
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function isPluralSubject(term: string): boolean {
  const t = term.trim();
  if (!t) return false;
  // Known plural academic terms vs singular words ending in -s (e.g. meiosis, mitosis, glycolysis, osmosis, diagnosis, stenosis, analysis, process, class, bypass)
  if (/(sis|tis|us|ss|is|x|us|as|os)$/i.test(t) && !/^(canals|seeds|roots|leaves|ribosomes|lysosomes|railroads|acts|unions|pins|valves|leads|waves|sensors|buttons|variables|constants)$/i.test(t)) {
    return false;
  }
  if (/\b(leaves|mice|teeth|feet|children|bacteria|fungi|stimuli|criteria|phenomena)\b$/i.test(t)) {
    return true;
  }
  const last = t.split(/\s+/).pop() || '';
  return last.length >= 4 && /s$/i.test(last) && !/^(os|dns|gps|sms|tls|ssl|aws|gas|bus|ios|vsd|asd|pda|rbbb|lbbb|qrs|ac|dc|pc|tv)$/i.test(last);
}

function isGenericTopicTitle(title: string): boolean {
  return /^(core overview|overview|section\s+\d+|topic\s+\d+)$/i.test(title.trim());
}

function containsCodeOrUrl(text: string): boolean {
  return /https?:\/\/|www\.|\/\/[a-z0-9.-]+\.[a-z]{2,}|<[a-z/!][^>]*>|<\?php|\bcreate table\b|\bselect\s+.+\s+from\b|\binsert into\b|\$[a-zA-Z_]\w*|\\n|;\s*\}|==\s*"|!=\s*"|\bvoid\s+\w+\(|\bSerial\.|\bdigitalWrite|\banalogRead|\bfunction\s+\w+\(\)|#include|\bin this book\b|\bcomplete url\b|\bquery string\b|\bhosted at\b|\bscript tag\b|\bcode \(arduino\)\b|\bgoogleapis\b|[\u2B50\u2705\u26D4]|\blook at lead\b|[<≤≥>]\s*\d+\s*:/i.test(
    text
  );
}

function normalizeForDedupe(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function areNearDuplicates(a: string, b: string): boolean {
  const na = normalizeForDedupe(a);
  const nb = normalizeForDedupe(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;
  const maxLen = Math.max(na.length, nb.length);
  if (maxLen >= 10 && Math.abs(na.length - nb.length) <= 3) {
    // Catches typos like "increased automaticity" vs "Increased Automacity"!
    if (levenshtein(na, nb) <= 3) return true;
  }
  return false;
}

const AMBIGUOUS_EXAM_TERMS = new Set([
  'normal', 'abnormal', 'recent', 'initial', 'early', 'late', 'onset', 'mild', 'moderate',
  'severe', 'acute', 'chronic', 'primary', 'secondary', 'standing', 'squatting', 'inspiration',
  'expiration', 'regular', 'irregular', 'benign', 'serious', 'positive', 'negative', 'present',
  'absent', 'high', 'low', 'left', 'right', 'upper', 'lower', 'anterior', 'posterior', 'inferior',
  'lateral', 'septal', 'trigger', 'action', 'input', 'output', 'overview', 'summary', 'comparison',
  'example', 'details', 'description', 'sequence', 'baseline',
]);

function isAmbiguousExamTerm(term: string): boolean {
  const t = term.trim().replace(/[.,;:!?()[\]]+$/g, '').trim();
  if (!t || t.length < 3) return true;
  if (AMBIGUOUS_EXAM_TERMS.has(t.toLowerCase())) return true;
  if (WEAK_FLASHCARD_TERMS.has(t.toLowerCase())) return true;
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

function isNaturalDefinition(d: DefinitionPair): boolean {
  if (!d.term || !d.definition) return false;
  const term = d.term.trim();
  const def = fixWrapAndNoise(d.definition);
  if (isAmbiguousExamTerm(term)) return false;
  if (term.length < 3 || def.length < 18) return false;
  // Reject bare column-header rows like "Enlargements -> P wave pattern; Physiology."
  if (/^(p wave pattern|ecg findings|clinical manifestation|abnormal structure|embryologic basis|description|physiology|pr interval|qrs complex|st segment|t wave|u wave)\b[;\s,:a-z]*\.?$/i.test(def) && def.split(/\s+/).length <= 5) {
    return false;
  }
  if (containsCodeOrUrl(term + ' ' + def)) return false;
  if (/\.{3,}/.test(def)) return false;
  if (/[,;:]\s*\.?$/.test(def)) return false;
  // Reject malformed table-cell dumps (":;", ";;", 4+ semicolons, stuck camelCase words like "nonconductionwith" / "preloadIncreased")
  if (/:\s*;|;;|::/.test(def)) return false;
  if ((def.match(/;/g) || []).length >= 4) return false;
  if (/\bnonconductionwith\b|‘\s*serious\s*’|’[A-Za-z]|[a-z]{5,}[A-Z][a-z]{3,}/.test(d.definition)) {
    const allowedCamel = /\b(digitalWrite|analogRead|MainActivity|ImageView|JavaScript|TypeScript|NodeRED|TinyGPS|Serial|ArrayList|HashMap|WebSocket|localStorage|sessionStorage)\b/;
    if (!allowedCamel.test(d.definition)) return false;
  }
  if (/\b(figure|fig\.|table|listing|chapter|section|this section|in later sections|in earlier sections|you will see|in this case|same as|already an|as well\b|view a list|specify what|next three buttons|in arduino code only)\b/i.test(term + ' ' + def)) {
    return false;
  }
  if (/^(what|when|where|why|how|which|who|should|could|would|always|also|further|however|therefore|next|then|here|there|for example|this is|it is|expediting|seen in|done in|the next|in this|you will|as shown|see above|see below|click here|your graph|your project|in total there are)\b/i.test(def)) {
    return false;
  }
  if (/^(disorder|details|detail|description|overview|summary|code in|understanding|initiating|continue|whenever|schedule|view|specify|changes|change)\b/i.test(term)) {
    return false;
  }
  if (term.length >= 6 && def.toLowerCase().includes(term.toLowerCase()) && def.split(/\s+/).length <= 8) {
    return false;
  }
  if (/\b(the|a|an|of|to|in|on|at|by|for|with|from|and|or|but|that|which|who|this|these|those|their|your|its|through|across|during|within|without|between|under|over|into|onto|upon|about|as|per|via|than|then|standard|custom|human|different|various|certain|remote|local|global|external|internal|digital|analog|primary|secondary|required|following)\.?$/i.test(def)) {
    return false;
  }
  const tw = term.split(/\s+/);
  if (tw.length >= 2 && tw[tw.length - 1].toLowerCase() === tw[0].toLowerCase()) return false;
  return true;
}

type DefGrammar = 'cause' | 'passive' | 'verb' | 'adj' | 'clause' | 'noun';

function classifyDefinitionGrammar(body: string): DefGrammar {
  const t = body.trim();
  if (/^(due to|secondary to|caused by|results from|results in|leads to|associated with|characterized by|seen in|presents with)\b/i.test(t)) {
    return 'cause';
  }
  if (/^(invented|patented|improved|discovered|built|created|developed|founded|established|proposed|designed|authored|coined|written|engineered|introduced|formed|adopted|enacted|passed)\s+(by|in|during|for|to|with|under)\b/i.test(t)) {
    return 'passive';
  }
  if (/^(categorized|used|designed|intended|built|stored|defined|useful|essential|responsible|available|helpful|ideal|suited|located|placed|configured)\b/i.test(t)) {
    return 'adj';
  }
  if (/^(produces?|synthesizes?|generates?|stores?|contains?|breaks?|converts?|uses?|modifies|modify|unwinds?|copies|copy|oxidizes?|builds?|moves?|divides?|executes?|selects?|assigns?|maps?|regulates?|controls?|coordinates?|prevents?|enables?|allows?|provides?|creates?|sends?|receives?|measures?|captures?|transmits?|schedules?|interrupts?|eliminates?|improves?|lowers?|accelerates?|separates?|absorbs?|fixes|fix|pumps?|collects?|monitors?|tracks?|processes|process|protects?|supports?|handles?|runs?|operates?|lets?|helps?|carries|carry|makes?|grows?|keeps?|holds?|gives?|takes?|forms?|causes?|works?|anchors?|feeds?|fights?|digests?|filters?|introduced|engineered|established|founded|developed|improved|patented|invented|discovered)\b/i.test(t)) {
    return 'verb';
  }
  if (/^(plants|animals|humans|cells|it|they|this|these|there|you|we|the\s+[a-z]+\s+(is|are|was|were|uses|has|have|makes|keeps|helps|runs|moves|carries|sends|absorbs|produces))\b/i.test(t)) {
    return 'clause';
  }
  return 'noun';
}

const WEAK_FLASHCARD_TERMS = new Set([
  'absence', 'presence', 'vibration', 'vibrations', 'delay', 'expedite', 'failure', 'loss', 'gain',
  'depression', 'elevation', 'change', 'changes', 'finding', 'findings', 'result', 'results',
  'lead', 'leads', 'rate', 'rates', 'topic', 'topics', 'broker', 'schedule', 'parking', 'script',
  'provides', 'provide', 'longitude', 'latitude', 'physiologically', 'pulmonary', 'cardiac',
  'ventricular', 'atrial', 'systemic', 'sinus', 'normal', 'abnormal', 'required', 'conditional',
  'isolated', 'complete', 'partial', 'severe', 'mild', 'acute', 'chronic', 'block', 'pause',
  'node', 'valve', 'valves', 'wave', 'waves', 'sound', 'sounds', 'sensor', 'device', 'button',
  'message', 'string', 'array', 'object', 'server', 'client', 'folder', 'project', 'widget',
  'remote', 'local', 'global', 'custom', 'standard', 'digital', 'analog', 'internal', 'external',
  'upper', 'lower', 'mobile', 'static', 'dynamic', 'public', 'private', 'simple', 'basic', 'main',
]);

function singularizeLeadingVerb(body: string): string {
  return body
    .replace(/^synthesizes\b/i, 'synthesize')
    .replace(/^produces\b/i, 'produce')
    .replace(/^generates\b/i, 'generate')
    .replace(/^contains\b/i, 'contain')
    .replace(/^breaks\b/i, 'break')
    .replace(/^converts\b/i, 'convert')
    .replace(/^modifies\b/i, 'modify')
    .replace(/^unwinds\b/i, 'unwind')
    .replace(/^copies\b/i, 'copy')
    .replace(/^oxidizes\b/i, 'oxidize')
    .replace(/^builds\b/i, 'build')
    .replace(/^moves\b/i, 'move')
    .replace(/^divides\b/i, 'divide')
    .replace(/^executes\b/i, 'execute')
    .replace(/^selects\b/i, 'select')
    .replace(/^assigns\b/i, 'assign')
    .replace(/^maps\b/i, 'map')
    .replace(/^regulates\b/i, 'regulate')
    .replace(/^controls\b/i, 'control')
    .replace(/^coordinates\b/i, 'coordinate')
    .replace(/^prevents\b/i, 'prevent')
    .replace(/^enables\b/i, 'enable')
    .replace(/^allows\b/i, 'allow')
    .replace(/^provides\b/i, 'provide')
    .replace(/^creates\b/i, 'create')
    .replace(/^sends\b/i, 'send')
    .replace(/^receives\b/i, 'receive')
    .replace(/^measures\b/i, 'measure')
    .replace(/^captures\b/i, 'capture')
    .replace(/^transmits\b/i, 'transmit')
    .replace(/^schedules\b/i, 'schedule')
    .replace(/^interrupts\b/i, 'interrupt')
    .replace(/^eliminates\b/i, 'eliminate')
    .replace(/^improves\b/i, 'improve')
    .replace(/^lowers\b/i, 'lower')
    .replace(/^accelerates\b/i, 'accelerate')
    .replace(/^separates\b/i, 'separate')
    .replace(/^absorbs\b/i, 'absorb')
    .replace(/^fixes\b/i, 'fix')
    .replace(/^pumps\b/i, 'pump')
    .replace(/^collects\b/i, 'collect')
    .replace(/^monitors\b/i, 'monitor')
    .replace(/^tracks\b/i, 'track')
    .replace(/^processes\b/i, 'process')
    .replace(/^protects\b/i, 'protect')
    .replace(/^supports\b/i, 'support')
    .replace(/^handles\b/i, 'handle')
    .replace(/^runs\b/i, 'run')
    .replace(/^operates\b/i, 'operate')
    .replace(/^helps\b/i, 'help')
    .replace(/^carries\b/i, 'carry')
    .replace(/^makes\b/i, 'make')
    .replace(/^grows\b/i, 'grow')
    .replace(/^keeps\b/i, 'keep')
    .replace(/^holds\b/i, 'hold')
    .replace(/^gives\b/i, 'give')
    .replace(/^takes\b/i, 'take')
    .replace(/^forms\b/i, 'form')
    .replace(/^causes\b/i, 'cause')
    .replace(/^works\b/i, 'work')
    .replace(/^anchors\b/i, 'anchor')
    .replace(/^feeds\b/i, 'feed')
    .replace(/^fights\b/i, 'fight')
    .replace(/^digests\b/i, 'digest')
    .replace(/^filters\b/i, 'filter')
    .replace(/^uses\b/i, 'use')
    .replace(/^stores\b/i, 'store');
}

function buildGrammaticalStatement(term: string, rawDef: string): string {
  const body = lowerFirst(stripTrailingPeriod(cleanDefinitionBody(rawDef)))
    .replace(/^resulting\s+(?:in|to)\b/i, isPluralSubject(term) ? 'result in' : 'results in')
    .replace(/^leading\s+to\b/i, isPluralSubject(term) ? 'lead to' : 'leads to')
    .replace(/^causing\b/i, isPluralSubject(term) ? 'cause' : 'causes');
  const grammar = classifyDefinitionGrammar(body);
  const plural = isPluralSubject(term);
  const be = plural ? 'are' : 'is';
  const wasWere = plural ? 'were' : 'was';
  const ref = plural ? 'refer to' : 'refers to';
  const verbBody = plural
    ? singularizeLeadingVerb(body)
    : body.replace(/^capture\b/i, 'captures').replace(/^select\b/i, 'selects');

  if (grammar === 'verb' || /^results?\s+in\b|^leads?\s+to\b/i.test(body)) return `${term} ${verbBody}.`;
  if (grammar === 'passive') return `${term} ${wasWere} ${body}.`;
  if (grammar === 'cause' || grammar === 'adj') return `${term} ${be} ${body}.`;
  if (grammar === 'clause') return `${term}: ${capitalizeFirst(body)}.`;
  return `${term} ${ref} ${body}.`;
}

function cleanDefinitionBody(def: string): string {
  return fixWrapAndNoise(def)
    .replace(/^(is|are|was|were|refers to|means|describes)\s+/i, '')
    .replace(/\.+$/, '');
}

function cleanChapterLabel(title: string): string {
  return title.replace(/^chapter\s+\d+:\s*/i, '').trim() || title;
}

function formatDisplayOption(val: string, mode: 'term' | 'definition'): string {
  const cleaned = fixWrapAndNoise(val);
  if (mode === 'term') return cleaned;
  // Always capitalize sentence start cleanly and end with a single period
  const cap = capitalizeFirst(cleaned);
  return /[.!?]$/.test(cap) ? cap : `${cap}.`;
}

// ---------- Academic Distractor Ranker (inspired by holi-lab/distractor-generator) ----------

function getAllDefs(topics: DetectedTopic[]): { def: DefinitionPair; topic: DetectedTopic }[] {
  const out: { def: DefinitionPair; topic: DetectedTopic }[] = [];
  for (const topic of topics) {
    for (const def of topic.definitions) {
      if (isNaturalDefinition(def)) {
        out.push({
          def: { ...def, definition: fixWrapAndNoise(def.definition) },
          topic,
        });
      }
    }
  }
  return out;
}

/**
 * Ranks candidate distractors by:
 *  1. Same-topic proximity (harder, misconception-prone)
 *  2. Word-count & character-length parity (prevents "pick the longest/shortest" giveaways)
 *  3. Near-duplicate & typo-variant rejection (never shows two versions of the same answer!)
 */
function pickSmartDistractors(
  target: DefinitionPair,
  pool: { def: DefinitionPair; topic: DetectedTopic }[],
  mode: 'term' | 'definition',
  fallbackTerms: string[]
): string[] {
  const targetVal = mode === 'term' ? target.term : target.definition;
  const targetLen = targetVal.length;
  const targetWords = targetVal.split(/\s+/).length;

  const ranked = pool
    .filter((p) => p.def.id !== target.id)
    .map((p) => {
      const candidate = mode === 'term' ? p.def.term : p.def.definition;
      if (areNearDuplicates(candidate, targetVal)) return null;
      if (
        mode === 'definition' &&
        target.term.length >= 4 &&
        candidate.toLowerCase().includes(target.term.toLowerCase())
      ) {
        return null;
      }

      const sameTopicBonus = p.topic.id === target.topicId ? 3.5 : 0;
      const lenRatio = Math.min(candidate.length, targetLen) / Math.max(candidate.length, targetLen, 1);
      const wordDiff = Math.abs(candidate.split(/\s+/).length - targetWords);
      const parityScore = lenRatio * 2.5 - wordDiff * 0.25;
      const score = sameTopicBonus + parityScore + Math.random() * 0.8;
      return { value: candidate, score };
    })
    .filter((x): x is { value: string; score: number } => x !== null)
    .sort((a, b) => b.score - a.score);

  const picks: string[] = [];
  for (const r of ranked) {
    if (!picks.some((p) => areNearDuplicates(p, r.value)) && !areNearDuplicates(targetVal, r.value)) {
      picks.push(r.value);
    }
    if (picks.length === 3) break;
  }

  if (picks.length < 3 && mode === 'term') {
    for (const ft of shuffle(fallbackTerms)) {
      const cand = capitalizeFirst(ft);
      if (!areNearDuplicates(cand, targetVal) && !picks.some((p) => areNearDuplicates(p, cand))) {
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

function pickOne<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

/**
 * Shuffles items within each topic, shuffles topic order, and interleaves round-robin
 * so quizzes/flashcards NEVER start sequentially at Topic 1 and always cover random chapters.
 * Also pushes recently asked `excludeKeys` to the back so new activities feel fresh!
 */
function sampleRandomAcrossTopics<T extends { topic: DetectedTopic }>(
  entries: T[],
  getKey: (e: T) => string,
  excludeKeys?: Set<string>
): T[] {
  const fresh = excludeKeys?.size
    ? entries.filter((e) => !excludeKeys.has(getKey(e).toLowerCase()))
    : entries;
  const seen = excludeKeys?.size
    ? entries.filter((e) => excludeKeys.has(getKey(e).toLowerCase()))
    : [];

  const interleave = (group: T[]): T[] => {
    const byTopic = new Map<string, T[]>();
    for (const item of group) {
      const tid = item.topic.id;
      const arr = byTopic.get(tid) ?? [];
      arr.push(item);
      byTopic.set(tid, arr);
    }
    const buckets = shuffle(Array.from(byTopic.values()).map((b) => shuffle(b)));
    const result: T[] = [];
    let added = true;
    while (added) {
      added = false;
      for (const bucket of buckets) {
        const next = bucket.pop();
        if (next) {
          result.push(next);
          added = true;
        }
      }
    }
    return result;
  };

  return [...interleave(fresh), ...interleave(seen)];
}

// Realistic Philippine clinical vignette openers for Med School (PLE / Shifting Exam) style
function pickMedVignetteOpener(body: string): string {
  const isPediatric = /\b(fetal|postnatal|infant|child|congenital|ductus|primum|secundum|cyanotic|acyanotic|pda|vsd|asd|tof|tetralogy|hypoplastic)\b/i.test(body);
  if (isPediatric) {
    return pickOne([
      'A 6-month-old infant is brought to the pediatrics outpatient clinic for evaluation',
      'A 2-year-old child is examined at a pediatric clinic for a routine cardiac workup',
      'A newborn admitted to the nursery undergoes evaluation',
      'A 4-year-old patient seen during pediatric rounds is evaluated',
    ]);
  }
  return pickOne([
    'A 54-year-old male is brought to the emergency department for evaluation',
    'A 42-year-old female is seen at the internal medicine OPD for evaluation',
    'A 63-year-old patient admitted to the ward is examined during rounds',
    'A 29-year-old patient presents to the clinic and is assessed on physical exam',
    'A 48-year-old male is evaluated at a tertiary hospital in Manila',
  ]);
}

function formatQuizStem(
  level: AcademicLevel,
  style: number,
  domain: AcademicDomain,
  term: string,
  body: string,
  subj: string,
  siblingTerm?: string
): { prompt: string; askMode: 'term' | 'definition' } {
  const grammar = classifyDefinitionGrammar(body);
  // Normalize bare imperative/plural verbs for singular "Which X ___?" stems
  const safeVerbBody = body
    .replace(/^capture\b/i, 'captures')
    .replace(/^select\b/i, 'selects')
    .replace(/^grow\b/i, 'grows')
    .replace(/^absorb\b/i, 'absorbs')
    .replace(/^carry\b/i, 'carries')
    .replace(/^make\b/i, 'makes')
    .replace(/^help\b/i, 'helps')
    .replace(/^store\b/i, 'stores')
    .replace(/^break\b/i, 'breaks')
    .replace(/^produce\b/i, 'produces')
    .replace(/^convert\b/i, 'converts')
    .replace(/^anchor\b/i, 'anchors')
    .replace(/^keep\b/i, 'keeps')
    .replace(/^hold\b/i, 'holds')
    .replace(/^use\b/i, 'uses');

  if (level === 'elementary') {
    if (style === 0) {
      if (grammar === 'verb') return { prompt: `Which of the following ${safeVerbBody}?`, askMode: 'term' };
      if (grammar === 'cause') return { prompt: `Which of the following happens ${body}?`, askMode: 'term' };
      if (grammar === 'clause') return { prompt: `Which term matches this clue? ${capitalizeFirst(body)}.`, askMode: 'term' };
      return { prompt: `What do you call ${body}?`, askMode: 'term' };
    }
    if (style === 1) {
      return {
        prompt: pickOne([
          `Which of the following best describes ${term}?`,
          `What is the main role of ${term}?`,
        ]),
        askMode: 'definition',
      };
    }
    if (style === 2) {
      if (grammar === 'verb') return { prompt: `Which part or item ${safeVerbBody}?`, askMode: 'term' };
      if (grammar === 'cause') return { prompt: `Which result is ${body}?`, askMode: 'term' };
      if (grammar === 'clause') return { prompt: `${capitalizeFirst(body)}. What is being described?`, askMode: 'term' };
      return { prompt: `Which answer refers to ${body}?`, askMode: 'term' };
    }
    return {
      prompt: siblingTerm
        ? `Which statement correctly describes ${term} rather than ${siblingTerm}?`
        : `Which statement about ${term} is correct?`,
      askMode: 'definition',
    };
  }

  if (level === 'high_school') {
    if (style === 0) {
      if (grammar === 'verb') return { prompt: `Which of the following ${safeVerbBody}?`, askMode: 'term' };
      if (grammar === 'adj') return { prompt: `Which of the following is ${body}?`, askMode: 'term' };
      if (grammar === 'cause') return { prompt: `Which of the following occurs ${body}?`, askMode: 'term' };
      if (grammar === 'clause') return { prompt: `${capitalizeFirst(body)}. Which concept does this illustrate?`, askMode: 'term' };
      return { prompt: `Which of the following refers to ${body}?`, askMode: 'term' };
    }
    if (style === 1) {
      return {
        prompt: pickOne([
          `Which of the following statements best describes ${term}?`,
          `What is the primary function of ${term}?`,
        ]),
        askMode: 'definition',
      };
    }
    if (style === 2) {
      if (grammar === 'verb') return { prompt: `Which structure, term, or process ${safeVerbBody}?`, askMode: 'term' };
      if (grammar === 'adj') return { prompt: `Which option is best characterized as ${body}?`, askMode: 'term' };
      if (grammar === 'cause') return { prompt: `Which condition or effect is ${body}?`, askMode: 'term' };
      if (grammar === 'clause') return { prompt: `Which concept best explains the following: "${capitalizeFirst(body)}."?`, askMode: 'term' };
      return { prompt: `Which concept best fits ${body}?`, askMode: 'term' };
    }
    return {
      prompt: siblingTerm
        ? `How does ${term} differ from ${siblingTerm}?`
        : `Which statement about ${term} is true?`,
      askMode: 'definition',
    };
  }

  if (level === 'medical_school') {
    const vignette = pickMedVignetteOpener(body + ' ' + term);
    const isSoundPhenom = /\b(s1|s2|s3|s4|splitting|inspiratory|vibration|delay|expedite|click|snap|rub)\b/i.test(term);
    if (style === 0) {
      if (grammar === 'cause') {
        return {
          prompt: isSoundPhenom
            ? `On cardiac auscultation, which of the following findings is ${body}?`
            : `${vignette}. Which of the following clinical findings is ${body}?`,
          askMode: 'term',
        };
      }
      if (grammar === 'verb') {
        return {
          prompt: `${vignette}. Which of the following mechanisms or structures ${safeVerbBody}?`,
          askMode: 'term',
        };
      }
      if (grammar === 'clause') {
        return {
          prompt: `${vignette}. ${capitalizeFirst(body)}. Which of the following is the most likely diagnosis or concept?`,
          askMode: 'term',
        };
      }
      return {
        prompt: `${vignette}. Physical examination reveals ${body}. Which of the following is the most likely identification?`,
        askMode: 'term',
      };
    }
    if (style === 1) {
      const hasMechanism = /\b(due to|secondary to|caused by|results? in|leads? to|failure of|abnormal|impaired|increased|decreased|inability|reentry|automaticity|triggered|block|occlusion|narrowing|deficiency|mutation|enzyme|receptor|pathway|displacement|fusion)\b/i.test(body);
      const hasEcg = /\b(p wave|p waves|qrs|st segment|t wave|pr interval|u wave|ecg|ekg|rhythm|fibrillatory|slurred)\b/i.test(body);
      const options1 = hasMechanism
        ? [
            `Which of the following mechanisms is most likely involved in ${term}?`,
            `${term} is primarily driven by which of the following?`,
          ]
        : hasEcg
          ? [
              `Which of the following ECG findings is most characteristic of ${term}?`,
              `In a patient with ${term}, which of the following patterns is expected?`,
            ]
          : [
              `Which of the following is most commonly associated with ${term}?`,
              `${term} is characterized by which of the following?`,
            ];
      return {
        prompt: pickOne(options1),
        askMode: 'definition',
      };
    }
    if (style === 2) {
      if (grammar === 'cause') {
        return {
          prompt: isSoundPhenom
            ? `Which of the following heart sound findings is ${body}?`
            : `Which of the following clinical findings is most commonly ${body}?`,
          askMode: 'term',
        };
      }
      if (grammar === 'verb') {
        return {
          prompt: `Which of the following structures, enzymes, or pathways ${safeVerbBody}?`,
          askMode: 'term',
        };
      }
      if (grammar === 'clause') {
        return {
          prompt: `${capitalizeFirst(body)}. Which of the following best identifies this clinical concept?`,
          askMode: 'term',
        };
      }
      return {
        prompt: `${vignette}, demonstrating ${body}. Which of the following best accounts for this finding?`,
        askMode: 'term',
      };
    }
    return {
      prompt: siblingTerm
        ? `${vignette}. When differentiating ${term} from ${siblingTerm}, which of the following most specifically favors ${term}?`
        : `Which of the following statements regarding ${term} is most accurate?`,
      askMode: 'definition',
    };
  }

  if (level === 'graduate') {
    if (style === 0 || style === 2) {
      if (grammar === 'verb') return { prompt: `Which of the following mechanisms or components ${safeVerbBody}?`, askMode: 'term' };
      if (grammar === 'adj') return { prompt: `Which of the following is best characterized as ${body}?`, askMode: 'term' };
      if (grammar === 'cause') return { prompt: `Which of the following occurs ${body}?`, askMode: 'term' };
      if (grammar === 'clause') return { prompt: `${capitalizeFirst(body)}. Which underlying principle explains this?`, askMode: 'term' };
      const lead = scenarioLead(domain, subj);
      return { prompt: `${lead} ${body}. Which of the following best governs this behavior?`, askMode: 'term' };
    }
    if (style === 1) return { prompt: `Which of the following statements most accurately characterizes ${term}?`, askMode: 'definition' };
    return {
      prompt: siblingTerm
        ? `Compared with ${siblingTerm}, which of the following uniquely distinguishes ${term}?`
        : `Which of the following best captures the primary role of ${term}?`,
      askMode: 'definition',
    };
  }

  // College / PRC Board-Exam style (crisp MMLU / PRC structure — zero fluff)
  if (style === 0) {
    if (grammar === 'verb') return { prompt: `Which of the following ${safeVerbBody}?`, askMode: 'term' };
    if (grammar === 'adj') return { prompt: `Which of the following is ${body}?`, askMode: 'term' };
    if (grammar === 'cause') return { prompt: `Which of the following occurs ${body}?`, askMode: 'term' };
    if (grammar === 'clause') return { prompt: `${capitalizeFirst(body)}. Which of the following concepts does this describe?`, askMode: 'term' };
    return { prompt: `Which of the following refers to ${body}?`, askMode: 'term' };
  }
  if (style === 1) {
    return {
      prompt: pickOne([
        `Which of the following best describes ${term}?`,
        `Which of the following statements about ${term} is true?`,
        `${term} ${isPluralSubject(term) ? 'are' : 'is'} best characterized as which of the following?`,
      ]),
      askMode: 'definition',
    };
  }
  if (style === 2) {
    if (grammar === 'verb') {
      return { prompt: `In ${subj}, which component or process ${safeVerbBody}?`, askMode: 'term' };
    }
    if (grammar === 'adj') {
      return { prompt: `Which of the following is best suited when a system must be ${body}?`, askMode: 'term' };
    }
    if (grammar === 'cause') {
      return { prompt: `Which of the following outcomes is most directly ${body}?`, askMode: 'term' };
    }
    if (grammar === 'clause') {
      return { prompt: `${capitalizeFirst(body)}. Which of the following best identifies this concept?`, askMode: 'term' };
    }
    const lead = scenarioLead(domain, subj);
    return { prompt: `${lead} ${body}. Which of the following applies?`, askMode: 'term' };
  }
  return {
    prompt: siblingTerm
      ? `${term} ${isPluralSubject(term) ? 'differ' : 'differs'} from ${siblingTerm} in that ${isPluralSubject(term) ? 'they' : 'it'}:`
      : `Which of the following statements most accurately characterizes ${term}?`,
    askMode: 'definition',
  };
}

function buildQuizItems(
  topics: DetectedTopic[],
  allMaterialTopics: DetectedTopic[],
  difficultyFilter: Difficulty | 'all',
  limit: number,
  level: AcademicLevel,
  excludeSourceTerms?: Set<string>
): QuizQuestion[] {
  const rawPool = getAllDefs(topics);
  // Randomize topics AND items BEFORE picking so quizzes NEVER start at Topic 1!
  const pool = sampleRandomAcrossTopics(rawPool, (e) => e.def.term, excludeSourceTerms);
  const distractorPool = getAllDefs(allMaterialTopics);
  const fallbackTerms = Array.from(new Set(allMaterialTopics.flatMap((t) => t.keywords)));
  const domain = detectDomain(allMaterialTopics);
  const items: QuizQuestion[] = [];
  const maxNegativeItems = Math.max(1, Math.floor(limit * 0.2));
  let negativeItemsAdded = 0;

  for (let i = 0; i < pool.length; i++) {
    const { def, topic } = pool[i];
    if (difficultyFilter !== 'all' && def.difficulty !== difficultyFilter && pool.length >= 6) {
      continue;
    }

    const subj = cleanChapterLabel(topic.title);
    const body = lowerFirst(cleanDefinitionBody(def.definition));
    const siblings = distractorPool.filter(
      (p) =>
        p.def.id !== def.id &&
        p.topic.id === topic.id &&
        p.def.term.toLowerCase() !== def.term.toLowerCase()
    );
    const sibling = siblings.length > 0 ? pickOne(siblings) : undefined;
    // Authentic MedMCQA / PRC / MMLU "Which of the following statements is NOT true?" (capped at ~20% of quiz)
    // Uses 3 verified TRUE statements from sibling concepts + 1 deliberately SWAPPED FALSE statement — 100% unambiguous key!
    if (
      level !== 'elementary' &&
      negativeItemsAdded < maxNegativeItems &&
      distractorPool.length >= 4 &&
      Math.random() < 0.22
    ) {
      const truePeers = shuffle(
        distractorPool.filter(
          (p) => p.def.id !== def.id && !areNearDuplicates(p.def.term, def.term)
        )
      ).slice(0, 4);
      if (truePeers.length === 4) {
        const swappedDef = truePeers[3].def;
        const falseStatement = buildGrammaticalStatement(def.term, swappedDef.definition);
        const trueStatements = truePeers
          .slice(0, 3)
          .map((p) => buildGrammaticalStatement(p.def.term, p.def.definition));
        const options = shuffle([falseStatement, ...trueStatements]);
        items.push({
          id: uid('q'),
          kind: 'quiz',
          topicId: topic.id,
          topicTitle: topic.title,
          difficulty: 'challenge',
          prompt:
            level === 'medical_school'
              ? 'Which of the following statements is NOT true?'
              : 'Which of the following statements is FALSE?',
          options,
          correctIndex: options.indexOf(falseStatement),
          explanation: `False: ${falseStatement} That description actually belongs to ${swappedDef.term}. Correctly, ${buildGrammaticalStatement(def.term, def.definition)}`,
          hint: 'Evaluate each statement individually for a mismatched term and description.',
          sourceTerm: def.term,
        });
        negativeItemsAdded += 1;
        continue;
      }
    }

    // Randomize Bloom question angle on EVERY generation (never locked to i % 4)
    const style = Math.floor(Math.random() * 4);
    const { prompt, askMode } = formatQuizStem(
      level,
      style,
      domain,
      def.term,
      body,
      subj,
      sibling?.def.term
    );

    const distractors = pickSmartDistractors(def, distractorPool, askMode, fallbackTerms);
    if (distractors.length < 3) continue;
    const rawCorrect = askMode === 'term' ? def.term : def.definition;
    const formattedCorrect = formatDisplayOption(rawCorrect, askMode);
    const formattedDistractors = distractors.map((d) => formatDisplayOption(d, askMode));
    const options = shuffle([formattedCorrect, ...formattedDistractors]);

    const explanation =
      style === 3 && sibling
        ? `${def.term}: ${formatDisplayOption(def.definition, 'definition')} By contrast, ${sibling.def.term}: ${formatDisplayOption(sibling.def.definition, 'definition')}`
        : `${def.term}: ${formatDisplayOption(def.definition, 'definition')}`;

    const hint =
      level === 'elementary'
        ? `Think about what ${def.term} does.`
        : level === 'medical_school'
          ? sibling && style === 3
            ? `Rule out the finding associated with ${sibling.def.term}.`
            : `Focus on the underlying mechanism or hallmark clinical feature.`
          : `Eliminate options tied to closely related concepts in ${subj}.`;

    items.push({
      id: uid('q'),
      kind: 'quiz',
      topicId: topic.id,
      topicTitle: topic.title,
      difficulty: style === 3 && level !== 'elementary' ? 'challenge' : def.difficulty,
      prompt,
      options,
      correctIndex: options.indexOf(formattedCorrect),
      explanation,
      hint,
      sourceTerm: def.term,
    });
  }

  // Fallback for fact-heavy topics WITHOUT using fill-in-the-blank ("________") inside MCQs!
  if (items.length < limit) {
    const allFacts = topics.flatMap((t) =>
      t.facts
        .filter((f) => {
          const txt = fixWrapAndNoise(f.text);
          if (txt.length < 34 || txt.length > 210) return false;
          if (containsCodeOrUrl(txt)) return false;
          if (/\.{3,}|[,;:]\s*\.?$|\b(figure|table|listing|chapter|section|this section|in later sections|you will see)\b/i.test(txt)) return false;
          if (/\b(the|a|an|of|to|in|on|at|by|for|with|from|and|or|through|standard|remote|custom|digital|analog)\.?$/i.test(txt)) return false;
          return true;
        })
        .map((f) => ({ fact: { ...f, text: fixWrapAndNoise(f.text) }, topic: t }))
    );

    for (const { fact, topic } of allFacts) {
      if (items.length >= limit * 2) break;
      const otherFacts = shuffle(
        allFacts.filter(
          (x) =>
            x.fact.id !== fact.id &&
            x.fact.text.toLowerCase() !== fact.text.toLowerCase() &&
            Math.abs(x.fact.text.length - fact.text.length) < 110
        )
      ).slice(0, 3);
      if (otherFacts.length < 3) continue;

      const options = shuffle([fact.text, ...otherFacts.map((o) => o.fact.text)]);
      const subj = cleanChapterLabel(topic.title);
      const stem =
        level === 'elementary'
          ? `Which sentence is true about ${subj}?`
          : level === 'medical_school'
            ? `Which clinical or physiologic statement specifically applies to ${subj}?`
            : `Which statement accurately characterizes ${subj}?`;

      items.push({
        id: uid('q'),
        kind: 'quiz',
        topicId: topic.id,
        topicTitle: topic.title,
        difficulty: fact.difficulty,
        prompt: stem,
        options,
        correctIndex: options.indexOf(fact.text),
        explanation: fact.text,
        hint: `Look closely for the detail specific to ${subj}.`,
        sourceTerm: fact.keyTerm,
      });
    }
  }

  // QA self-check: ensure 4 unique, non-empty options and NO blank ("________") prompts in MCQs
  const verified = items.filter((q) => {
    const uniq = new Set(q.options.map((o) => o.trim().toLowerCase()));
    return (
      !q.prompt.includes('________') &&
      q.options.length === 4 &&
      uniq.size === 4 &&
      q.correctIndex >= 0 &&
      q.correctIndex < 4
    );
  });

  // Keep fresh (unseen) items prioritized strictly ahead of previously asked items!
  const freshVerified = excludeSourceTerms?.size
    ? verified.filter((q) => !excludeSourceTerms.has((q.sourceTerm || '').toLowerCase()))
    : verified;
  const seenVerified = excludeSourceTerms?.size
    ? verified.filter((q) => excludeSourceTerms.has((q.sourceTerm || '').toLowerCase()))
    : [];

  return [...shuffle(freshVerified), ...shuffle(seenVerified)].slice(0, limit);
}

function buildFlashcardItems(
  topics: DetectedTopic[],
  difficultyFilter: Difficulty | 'all',
  limit: number,
  excludeSourceTerms?: Set<string>
): FlashcardItem[] {
  const pool = sampleRandomAcrossTopics(getAllDefs(topics), (e) => e.def.term, excludeSourceTerms);
  const items: FlashcardItem[] = [];

  for (const { def, topic } of pool) {
    if (difficultyFilter !== 'all' && def.difficulty !== difficultyFilter && pool.length >= 6) {
      continue;
    }
    if (WEAK_FLASHCARD_TERMS.has(def.term.toLowerCase())) continue;
    const subj = cleanChapterLabel(topic.title);
    const body = lowerFirst(stripTrailingPeriod(cleanDefinitionBody(def.definition)));
    const grammar = classifyDefinitionGrammar(body);
    const isMedCause =
      grammar === 'cause' &&
      /^(due to|secondary to|caused by)/i.test(body);
    const isConGen =
      /\b(defect|atresia|stenosis|coarctation|tetralogy|tapvr|dorv|hlhs|arch|valve|syndrome|block|arrhythmia|tachycardia|bradycardia|arrest|pause|hyperkalemia|hypokalemia|pericarditis)\b/i.test(
        def.term
      );
    const front = isMedCause
      ? `What is the underlying mechanism or cause of ${def.term}?`
      : isConGen
        ? `${def.term}: describe its defining features, pathophysiology, or key defect.`
        : def.term;
    items.push({
      id: uid('fc'),
      kind: 'flashcards',
      topicId: topic.id,
      topicTitle: topic.title,
      difficulty: def.difficulty,
      front,
      back: formatDisplayOption(def.definition, 'definition'),
      hint: `Topic: ${subj} · Starts with "${def.term[0].toUpperCase()}"`,
      example:
        def.sentence && def.sentence.length > def.definition.length + 10
          ? def.sentence
          : undefined,
      sourceTerm: def.term,
    });
  }

  if (items.length < limit) {
    const seenFronts = new Set(items.map((it) => it.front.toLowerCase()));
    for (const topic of shuffle(topics)) {
      for (const fact of shuffle(topic.facts)) {
        const cleanFact = fixWrapAndNoise(fact.text);
        if (cleanFact.length < 28 || cleanFact.length > 220) continue;
        if (containsCodeOrUrl(cleanFact)) continue;
        if (/\.{3,}|\b(figure|table|listing|chapter|section)\s+\d+|\blook at\b|\bnot required in\b|\bconditional:/i.test(cleanFact)) {
          continue;
        }
        // Build meaningful active-recall Q&A cards from real Subject -> Relation/Verb -> Predicate structure
        // NEVER emit generic "Explain the role or significance of <random word>."!
        const relCard = cleanFact.match(
          /^([A-Z][A-Za-z0-9()/\s'-]{2,48}?)\s+(results? in|leads? to|causes?|prevents?|enables?|allows?|produces?|converts?|regulates?|controls?|requires?|consists? of|occurs? when|is caused by|is due to|is secondary to|is characterized by)\s+(.{10,180})\.?$/
        );
        if (!relCard) continue;
        const subject = relCard[1].trim();
        const verb = relCard[2].toLowerCase();
        const predicate = capitalizeFirst(relCard[3].trim().replace(/\.$/, '')) + '.';
        if (WEAK_FLASHCARD_TERMS.has(subject.toLowerCase())) continue;
        if (/^(this|that|these|those|it|they|there|here|in|on|at|for|with|as|when|if|you|we|the\s+first|the\s+second|the\s+next|one|some|many|most)\b/i.test(subject)) {
          continue;
        }
        const front =
          /results? in|leads? to/i.test(verb)
            ? `What does ${subject} result in?`
            : /causes?/i.test(verb)
              ? `What does ${subject} cause?`
              : /is caused by|is due to|is secondary to/i.test(verb)
                ? `What is the underlying cause of ${subject}?`
                : /is characterized by/i.test(verb)
                  ? `What characterizes ${subject}?`
                  : /consists? of/i.test(verb)
                    ? `What components make up ${subject}?`
                    : /requires?/i.test(verb)
                      ? `What is required for ${subject}?`
                      : `How does ${subject} act, and what is its key effect?`;

        const key = front.toLowerCase();
        if (seenFronts.has(key)) continue;
        seenFronts.add(key);

        items.push({
          id: uid('fc'),
          kind: 'flashcards',
          topicId: topic.id,
          topicTitle: topic.title,
          difficulty: fact.difficulty,
          front,
          back: predicate,
          hint: `Think about how ${subject} behaves in ${cleanChapterLabel(topic.title)}.`,
          example: cleanFact,
          sourceTerm: subject,
        });
        if (items.length >= limit) break;
      }
      if (items.length >= limit) break;
    }
  }

  return shuffle(items).slice(0, limit);
}

function buildTrueFalseItems(
  topics: DetectedTopic[],
  allMaterialTopics: DetectedTopic[],
  limit: number,
  excludeSourceTerms?: Set<string>
): TrueFalseItem[] {
  const pool = sampleRandomAcrossTopics(getAllDefs(topics), (e) => e.def.term, excludeSourceTerms);
  const globalPool = getAllDefs(allMaterialTopics);
  const items: TrueFalseItem[] = [];

  pool.forEach(({ def, topic }) => {
    const makeFalse = Math.random() < 0.5 && globalPool.length >= 2;
    const sameTopicOthers = globalPool.filter(
      (g) => g.def.id !== def.id && g.topic.id === topic.id
    );
    const candidates = sameTopicOthers.length > 0 ? sameTopicOthers : globalPool.filter((g) => g.def.id !== def.id);

    if (makeFalse && candidates.length > 0) {
      const swapped = pickOne(candidates).def;
      const statement = buildGrammaticalStatement(def.term, swapped.definition);
      items.push({
        id: uid('tf'),
        kind: 'true_false',
        topicId: topic.id,
        topicTitle: topic.title,
        difficulty: def.difficulty,
        statement,
        isTrue: false,
        explanation: `That describes ${swapped.term}, not ${def.term}.`,
        correction: `${def.term}: ${formatDisplayOption(def.definition, 'definition')}`,
        sourceTerm: def.term,
      });
    } else {
      const statement = buildGrammaticalStatement(def.term, def.definition);
      items.push({
        id: uid('tf'),
        kind: 'true_false',
        topicId: topic.id,
        topicTitle: topic.title,
        difficulty: def.difficulty,
        statement,
        isTrue: true,
        explanation: `Correct. ${def.term}: ${formatDisplayOption(def.definition, 'definition')}`,
        sourceTerm: def.term,
      });
    }
  });

  if (items.length < limit) {
    for (const topic of shuffle(topics)) {
      for (const fact of shuffle(topic.facts)) {
        const cleanFact = fixWrapAndNoise(fact.text);
        if (containsCodeOrUrl(cleanFact)) continue;
        if (/\.{3,}|•|\b(figure|table|listing|chapter|section)\s+\d+|\b(you can|you will|you are|you have|your |make sure|ensure that|once the|next you|this script|finally,|code\s*\()/i.test(cleanFact)) continue;
        if (!/\b(is|are|was|were|has|have|had|can|will|causes?|produces?|results?|leads?|occurs?|prevents?|allows?|enables?|generates?|synthesizes?|uses?|carries?|stores?|controls?|regulates?|contains?|divides?|executes?|absorbs?|makes?|grows?)\b/i.test(cleanFact)) continue;
        items.push({
          id: uid('tf'),
          kind: 'true_false',
          topicId: topic.id,
          topicTitle: topic.title,
          difficulty: fact.difficulty,
          statement: cleanFact,
          isTrue: true,
          explanation: `True. ${cleanFact}`,
          sourceTerm: fact.keyTerm,
        });
      }
    }
  }

  return shuffle(items).slice(0, limit);
}

function buildFillBlankItems(
  topics: DetectedTopic[],
  limit: number,
  excludeSourceTerms?: Set<string>
): FillBlankItem[] {
  const pool = sampleRandomAcrossTopics(getAllDefs(topics), (e) => e.def.term, excludeSourceTerms);
  const items: FillBlankItem[] = [];

  for (const { def, topic } of pool) {
    const body = lowerFirst(stripTrailingPeriod(cleanDefinitionBody(def.definition)));
    const grammar = classifyDefinitionGrammar(body);
    const plural = isPluralSubject(def.term);
    const wordHint = def.term
      .split(/\s+/)
      .map((w) => `${w[0]}${'_'.repeat(Math.max(1, w.length - 1))}`)
      .join(' ');
    const safeVerb = body.replace(/^capture\b/i, 'captures').replace(/^select\b/i, 'selects');
    const sentenceWithBlank =
      grammar === 'verb'
        ? `________ ${safeVerb}.`
        : grammar === 'passive'
          ? `________ ${plural ? 'were' : 'was'} ${body}.`
          : grammar === 'cause' || grammar === 'adj'
            ? `________ ${plural ? 'are' : 'is'} ${body}.`
            : grammar === 'clause'
              ? `________: ${capitalizeFirst(body)}.`
              : `The term ________ refers to ${body}.`;
    items.push({
      id: uid('fb'),
      kind: 'fill_blank',
      topicId: topic.id,
      topicTitle: topic.title,
      difficulty: def.difficulty,
      sentenceWithBlank,
      answer: def.term,
      acceptableAnswers: [def.term.toLowerCase()],
      hint: `Hint: ${wordHint} (${cleanChapterLabel(topic.title)})`,
      explanation: `${def.term}: ${formatDisplayOption(def.definition, 'definition')}`,
      sourceTerm: def.term,
    });
  }

  if (items.length < limit) {
    for (const topic of shuffle(topics)) {
      for (const fact of shuffle(topic.facts)) {
        const cleanFact = fixWrapAndNoise(fact.text);
        if (!fact.keyTerm || fact.keyTerm.length < 3) continue;
        if (containsCodeOrUrl(cleanFact)) continue;
        if (/\.{3,}|•|\b(figure|table|listing|chapter|section)\s+\d+|\b(you can|you will|you are|you have|your |make sure|ensure that|once the|next you|this script|finally,|code\s*\()/i.test(cleanFact)) continue;
        const re = new RegExp(`(?<![./\\-])\\b${escapeRegExp(fact.keyTerm)}\\b(?![./\\-])`, 'i');
        const match = cleanFact.match(re);
        if (!match) continue;
        const answer = match[0];
        items.push({
          id: uid('fb'),
          kind: 'fill_blank',
          topicId: topic.id,
          topicTitle: topic.title,
          difficulty: fact.difficulty,
          sentenceWithBlank: cleanFact.replace(re, '________'),
          answer,
          acceptableAnswers: [answer.toLowerCase()],
          hint: `Starts with "${answer[0].toUpperCase()}" (${answer.length} letters).`,
          explanation: cleanFact,
          sourceTerm: answer,
        });
      }
    }
  }

  return shuffle(items).slice(0, limit);
}

function buildMatchingItems(
  topics: DetectedTopic[],
  limit: number,
  excludeSourceTerms?: Set<string>
): MatchingItem[] {
  const pool = sampleRandomAcrossTopics(getAllDefs(topics), (e) => e.def.term, excludeSourceTerms);
  const clamped = Math.min(limit, 12);
  const items: MatchingItem[] = pool.map(({ def, topic }) => ({
    id: uid('mt'),
    kind: 'matching',
    topicId: topic.id,
    topicTitle: topic.title,
    difficulty: def.difficulty,
    term: def.term,
    definition: formatDisplayOption(def.definition, 'definition'),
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

function buildShortAnswerItems(
  topics: DetectedTopic[],
  limit: number,
  excludeSourceTerms?: Set<string>
): ShortAnswerItem[] {
  const pool = sampleRandomAcrossTopics(getAllDefs(topics), (e) => e.def.term, excludeSourceTerms);
  const items: ShortAnswerItem[] = pool.map(({ def, topic }) => {
    const subj = cleanChapterLabel(topic.title);
    const plural = isPluralSubject(def.term);
    const be = plural ? 'are' : 'is';
    const inSubj = isGenericTopicTitle(subj) ? '' : ` in ${subj}`;
    const prompts = [
      `Briefly explain what ${def.term} ${be} and how ${plural ? 'they function' : 'it functions'}${inSubj}.`,
      `In one or two concise sentences, explain the significance of ${def.term}.`,
      `How would you distinguish ${def.term} from closely related concepts${inSubj}?`,
    ];
    return {
      id: uid('sa'),
      kind: 'short_answer',
      topicId: topic.id,
      topicTitle: topic.title,
      difficulty: def.difficulty,
      prompt: pickOne(prompts),
      referenceAnswer: formatDisplayOption(def.definition, 'definition'),
      requiredKeywords: extractImportantWords(def.definition, def.term),
      explanation: `${def.term}: ${formatDisplayOption(def.definition, 'definition')}`,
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
  academicLevel?: AcademicLevel;
  excludeSourceTerms?: string[];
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

  const resolvedLevel: AcademicLevel =
    opts.academicLevel ?? material.academicLevel ?? detectAcademicLevel(material);

  const excludeSet = opts.excludeSourceTerms?.length
    ? new Set(opts.excludeSourceTerms.map((t) => t.toLowerCase()))
    : undefined;

  const selectedTopics =
    opts.topicIds && opts.topicIds.length > 0
      ? material.topics.filter((t) => opts.topicIds!.includes(t.id))
      : material.topics;
  const activeTopics = selectedTopics.length > 0 ? selectedTopics : material.topics;

  let items: ActivityItem[] = [];
  if (type === 'quiz') {
    items = buildQuizItems(activeTopics, material.topics, difficultyFilter, itemCount, resolvedLevel, excludeSet);
  } else if (type === 'flashcards') {
    items = buildFlashcardItems(activeTopics, difficultyFilter, itemCount, excludeSet);
  } else if (type === 'true_false') {
    items = buildTrueFalseItems(activeTopics, material.topics, itemCount, excludeSet);
  } else if (type === 'fill_blank') {
    items = buildFillBlankItems(activeTopics, itemCount, excludeSet);
  } else if (type === 'matching') {
    items = buildMatchingItems(activeTopics, itemCount, excludeSet);
  } else if (type === 'short_answer') {
    items = buildShortAnswerItems(activeTopics, itemCount, excludeSet);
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
  settings: AppSettings,
  academicLevel?: AcademicLevel
): Promise<ActivitySet | null> {
  if (settings.aiProvider === 'local' || !settings.aiApiKey.trim()) {
    return null;
  }

  const selectedTopics = material.topics.filter((t) => topicIds.includes(t.id));
  // Shuffle topics randomly so LLM questions don't always start sequentially at Chapter 1
  const active = shuffle(selectedTopics.length > 0 ? selectedTopics : material.topics);
  const level: AcademicLevel =
    academicLevel ?? material.academicLevel ?? detectAcademicLevel(material);
  const levelMeta = ACADEMIC_LEVEL_META[level];
  const domain = detectDomain(active);
  const excerpt = active
    .map((t) => `## ${t.title} [id:${t.id}]\n${t.content.slice(0, 1400)}`)
    .join('\n\n')
    .slice(0, 9500);

  const phRubric =
    level === 'medical_school'
      ? 'Philippine Medical School / Physician Licensure Examination (PLE) standard: write realistic SITUATIONAL CLINICAL VIGNETTES (patient age, sex, setting such as OPD/ER/pediatric clinic/ward, chief complaint, PE or ECG/auscultation findings) asking for the MOST likely diagnosis, underlying pathophysiology, or differential feature.'
      : level === 'elementary'
        ? 'Philippine DepEd Elementary (Grades 1–6) standard: clear, grammatically flawless, moderately challenging comprehension and simple everyday situational questions.'
        : level === 'high_school'
          ? 'Philippine Junior High School (DepEd / Science High School) standard: analytical, situational, and concept-distinction questions.'
          : 'Philippine College / CHED / UPCAT / PRC Board Exam standard: rigorous, higher-order, situational and BEST/MOST discrimination questions — noticeably more challenging than basic US recall tests.';

  const prompt = `You are a senior Philippine educator writing a rigorous exam calibrated to: ${levelMeta.label}.
${phRubric}
Subject domain: ${domain}. Generate ${itemCount} FRESH, grammatically flawless multiple choice questions sampled RANDOMLY across all provided topics (do NOT go sequentially starting from the 1st topic).

STRICT RULES:
- Use natural, publication-grade English grammar on every stem, option, and explanation.
- NEVER write fill-in-the-blank ("________") questions inside Multiple Choice.
- NEVER write phrases like "from your notes", "in the text", "according to the passage", "according to the document", or "from the uploaded file".
- All 4 options must be plausible, similar in length, distinct (no near-duplicates), and free of obvious giveaways.
- Explanations must be direct and factual (1–2 sentences, zero filler).
- Return ONLY a valid JSON array:
[{"topicId":"...","prompt":"...","options":["A","B","C","D"],"correctIndex":0,"explanation":"...","difficulty":"foundational|core|challenge","sourceTerm":"..."}]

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
