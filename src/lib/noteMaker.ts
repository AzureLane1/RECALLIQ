import type {
  AppSettings,
  DetectedTopic,
  ExtractedFigure,
  StudyMaterial,
  StudyNoteDocument,
  StudyNoteSection,
} from '../types';

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

function cleanLine(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/^[•\-*▪●]\s*/, '').trim();
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 26 && s.length <= 340)
    .filter((s) => !/\.{4,}/.test(s));
}

function extractChapterKeyFromTitle(title: string): string | undefined {
  const m = title.match(/\b(chapter|unit|module|appendix)\s+(\d{1,2}|[a-z])\b/i);
  return m ? `${m[1].toLowerCase()}-${m[2].toLowerCase()}` : undefined;
}

/**
 * Matches every cropped figure from the document to its exact Chapter / Topic.
 */
export function matchFiguresToTopic(
  topic: DetectedTopic,
  topicIdx: number,
  allTopicsCount: number,
  figures: ExtractedFigure[]
): ExtractedFigure[] {
  if (!figures || figures.length === 0) return [];
  const topicChapterKey = extractChapterKeyFromTitle(topic.title);

  return figures.filter((fig) => {
    // 1. Explicit match by topicId
    if (fig.topicId && fig.topicId === topic.id) return true;
    // 2. Match by chapter hint extracted from PDF header (e.g. "chapter-2")
    if (topicChapterKey && fig.chapterHint && fig.chapterHint === topicChapterKey) return true;
    // 3. Match by figure caption number (e.g. "Figure 2-3" -> chapter 2!)
    if (topicChapterKey) {
      const capM = fig.caption.match(/(?:figure|fig\.?)\s*(\d{1,2})[-.]/i);
      if (capM && `chapter-${capM[1]}` === topicChapterKey) return true;
    }
    // 4. Match by slide/topic title (PPTX)
    if (fig.topicTitle && fig.topicTitle.toLowerCase() === topic.title.toLowerCase()) return true;
    return false;
  }).length > 0
    ? figures.filter((fig) => {
        if (fig.topicId && fig.topicId === topic.id) return true;
        if (topicChapterKey && fig.chapterHint && fig.chapterHint === topicChapterKey) return true;
        if (topicChapterKey) {
          const capM = fig.caption.match(/(?:figure|fig\.?)\s*(\d{1,2})[-.]/i);
          if (capM && `chapter-${capM[1]}` === topicChapterKey) return true;
        }
        if (fig.topicTitle && fig.topicTitle.toLowerCase() === topic.title.toLowerCase()) return true;
        return false;
      })
    : // Fallback: only if NO figures carry chapter/topic metadata, distribute evenly by index order
      figures.filter((fig, idx) => {
        if (fig.topicId || fig.chapterHint || fig.topicTitle) return false;
        if (/(?:figure|fig\.?)\s*\d{1,2}[-.]/i.test(fig.caption)) return false;
        const bucket = Math.min(
          allTopicsCount - 1,
          Math.floor((idx / Math.max(1, figures.length)) * allTopicsCount)
        );
        return bucket === topicIdx;
      });
}

function extractImportantBullets(topic: DetectedTopic): string[] {
  const sentences = splitSentences(topic.content.slice(0, 32000));
  const kwSet = new Set(topic.keywords.map((k) => k.toLowerCase()));
  const defSents = new Set(topic.definitions.map((d) => d.sentence.toLowerCase()));

  const scored: { text: string; score: number }[] = [];
  const seenPrefix = new Set<string>();

  for (const s of sentences) {
    const low = s.toLowerCase();
    if (defSents.has(low)) continue;
    if (/^(figure|fig\.|table|listing)\s+\d+/i.test(s) && s.length < 75) continue;

    let score = 0;
    for (const kw of kwSet) {
      if (low.includes(kw)) score += 1.6;
    }
    // Strongly favor concrete numbers, specs, voltages, pins, IP addresses, baud rates, years, equations
    if (/\b\d+(\.\d+)?\s*(v|mv|ma|a|hz|khz|mhz|ghz|baud|bps|ms|s|kb|mb|gb|%|bits?|bytes?|pins?|ohm|w|°c|c|f)?\b/i.test(s)) {
      score += 2.1;
    }
    if (/\b(\d{1,3}\.){3}\d{1,3}\b/.test(s)) score += 2.5; // IP addresses
    if (/\b(because|therefore|allows|enables|prevents|requires|converts|produces|controls|stores|transmits|sends|receives|measures|calculates|results in|causes|used to|consists of|communicates|provides|supports|runs at|operates)\b/i.test(s)) {
      score += 1.8;
    }
    if (score < 2.2) continue;

    const prefix = low.slice(0, 42);
    if (seenPrefix.has(prefix)) continue;
    seenPrefix.add(prefix);

    scored.push({ text: cleanLine(s), score });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 9)
    .map((x) => x.text);
}

function extractProcedures(content: string): string[] {
  const lines = content.split('\n').map((l) => l.trim());
  const steps: string[] = [];
  for (const line of lines) {
    const m = line.match(/^(?:step\s*\d+[:.)-]\s*|\d{1,2}[.)]\s+)(.{18,220})$/i);
    if (!m) continue;
    const stepText = cleanLine(m[1]);
    if (!/\.{4,}/.test(stepText) && !/^(figure|table|listing|chapter)\b/i.test(stepText)) {
      steps.push(stepText);
    }
    if (steps.length >= 8) break;
  }
  return steps;
}

function extractCautions(content: string): string[] {
  const sentences = splitSentences(content.slice(0, 32000));
  const out: string[] = [];
  for (const s of sentences) {
    if (
      /^(make sure|warning|caution|important|note:|do not|don't|never|avoid|be careful|unlike)/i.test(s) ||
      /\b(make sure|do not connect|be careful not to|avoid damaging|must not|important to note)\b/i.test(s)
    ) {
      out.push(cleanLine(s));
      if (out.length >= 4) break;
    }
  }
  return out;
}

function extractCodeOrTerminalSnippets(content: string): string[] {
  const lines = content.split('\n');
  const blocks: string[] = [];
  let buf: string[] = [];

  const looksLikeCode = (line: string): boolean => {
    const t = line.trim();
    if (!t) return false;
    return (
      /^\[info\]|^\[error\]|^\[warn\]/i.test(t) ||
      /^(#include|void\s+\w+\(|int\s+\w+|const\s+\w+|Serial\.|digitalWrite|analogRead|pinMode|Ethernet\.|WiFi\.|curl\s+|npm\s+|git\s+|sudo\s+|pip\s+|SELECT\s+|CREATE\s+TABLE)/i.test(
        t
      ) ||
      /^\/dev\/(cu|tty)\./.test(t) ||
      (/[{};=]$/.test(t) && t.length <= 90 && !/\.{3,}/.test(t))
    );
  };

  for (const raw of lines) {
    if (looksLikeCode(raw)) {
      buf.push(raw.trim());
    } else {
      if (buf.length >= 2) {
        blocks.push(buf.slice(0, 12).join('\n'));
      }
      buf = [];
    }
    if (blocks.length >= 3) break;
  }
  if (buf.length >= 2 && blocks.length < 3) {
    blocks.push(buf.slice(0, 12).join('\n'));
  }
  return blocks;
}

function buildSelfCheck(topic: DetectedTopic): { question: string; answer: string }[] {
  const items: { question: string; answer: string }[] = [];
  for (const d of topic.definitions.slice(0, 3)) {
    items.push({
      question: `What is ${d.term}, and why does it matter in ${topic.title}?`,
      answer: d.definition,
    });
  }
  if (items.length < 2 && topic.facts[0]) {
    items.push({
      question: `Summarize the key point about "${topic.facts[0].keyTerm}" in ${topic.title}.`,
      answer: topic.facts[0].text,
    });
  }
  return items.slice(0, 3);
}

/**
 * Generates clean, textbook-grade, anti-slop structured study notes directly from
 * the uploaded material AND links every extracted document figure to its exact topic.
 */
export function generateStructuredNotes(material: StudyMaterial): StudyNoteDocument {
  const now = Date.now();
  const figures = material.figures ?? [];

  const sections: StudyNoteSection[] = material.topics.map((topic, idx) => {
    const matchedFigs = matchFiguresToTopic(topic, idx, material.topics.length, figures);
    return {
      id: uid('nsec'),
      topicId: topic.id,
      topicTitle: topic.title,
      weightPct: topic.weightPct,
      readingMinutes: topic.readingMinutes,
      coreIdea: topic.summary,
      keyPoints: extractImportantBullets(topic),
      definitions: topic.definitions.slice(0, 10).map((d) => ({
        term: d.term,
        definition: d.definition,
      })),
      steps: extractProcedures(topic.content),
      cautions: extractCautions(topic.content),
      codeBlocks: extractCodeOrTerminalSnippets(topic.content),
      figureIds: matchedFigs.map((f) => f.id),
      selfCheck: buildSelfCheck(topic),
      personalNote: material.notes?.sections.find((s) => s.topicId === topic.id)?.personalNote ?? '',
    };
  });

  return {
    id: material.notes?.id ?? uid('note'),
    materialId: material.id,
    title: `${material.title} — Study Notes`,
    generatedAt: now,
    updatedAt: now,
    origin: 'local',
    sections,
  };
}

/**
 * Optional AI-enhanced note synthesis using user's own Gemini/OpenAI API key.
 * Uses strict anti-slop instructions so output reads like crisp lecture notes, never fluff.
 */
export async function tryGenerateAINotes(
  material: StudyMaterial,
  settings: AppSettings
): Promise<StudyNoteDocument | null> {
  if (settings.aiProvider === 'local' || !settings.aiApiKey.trim()) return null;

  const base = generateStructuredNotes(material);
  const digest = material.topics
    .slice(0, 12)
    .map(
      (t) =>
        `## ${t.title} [topicId:${t.id}]\n${t.content.slice(0, 2200)}`
    )
    .join('\n\n')
    .slice(0, 18000);

  const prompt = `Write crisp, high-density textbook study notes for a student from the source material below.
STRICT STYLE RULES:
- ZERO fluff, ZERO emojis, ZERO generic intros like "In this section we explore..." or "Understanding X is crucial".
- Direct, factual, scannable notes written like a top engineering student's exam sheet.
- Preserve every exact number, pin number, voltage, baud rate, IP address, formula, date, and technical name verbatim.
- Return ONLY a valid JSON array with one entry per topic:
[{"topicId":"...","coreIdea":"1-2 direct sentences","keyPoints":["concise fact"],"steps":["optional step"],"cautions":["optional warning/pitfall"],"selfCheck":[{"question":"...","answer":"..."}]}]

SOURCE:
${digest}`;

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
          temperature: 0.25,
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      rawJson = data?.choices?.[0]?.message?.content ?? '';
    }

    const cleaned = rawJson.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
    const parsed = JSON.parse(cleaned) as Array<{
      topicId: string;
      coreIdea?: string;
      keyPoints?: string[];
      steps?: string[];
      cautions?: string[];
      selfCheck?: { question: string; answer: string }[];
    }>;

    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const byId = new Map(parsed.map((p) => [p.topicId, p]));

    const enhancedSections = base.sections.map((sec) => {
      const ai = byId.get(sec.topicId);
      if (!ai) return sec;
      return {
        ...sec,
        coreIdea: ai.coreIdea?.trim() || sec.coreIdea,
        keyPoints: Array.isArray(ai.keyPoints) && ai.keyPoints.length > 0 ? ai.keyPoints : sec.keyPoints,
        steps: Array.isArray(ai.steps) && ai.steps.length > 0 ? ai.steps : sec.steps,
        cautions: Array.isArray(ai.cautions) && ai.cautions.length > 0 ? ai.cautions : sec.cautions,
        selfCheck: Array.isArray(ai.selfCheck) && ai.selfCheck.length > 0 ? ai.selfCheck : sec.selfCheck,
      };
    });

    return {
      ...base,
      origin: 'ai_enhanced',
      updatedAt: Date.now(),
      sections: enhancedSections,
    };
  } catch {
    return null;
  }
}

export function exportNotesToMarkdown(
  notes: StudyNoteDocument,
  figures: ExtractedFigure[]
): string {
  const figMap = new Map(figures.map((f) => [f.id, f]));
  const lines: string[] = [`# ${notes.title}`, ''];

  for (const sec of notes.sections) {
    lines.push(`## ${sec.topicTitle} (${sec.weightPct}%)`, '');
    if (sec.coreIdea) lines.push(sec.coreIdea, '');

    if (sec.keyPoints.length > 0) {
      lines.push('### Key Details');
      for (const kp of sec.keyPoints) lines.push(`- ${kp}`);
      lines.push('');
    }

    if (sec.definitions.length > 0) {
      lines.push('### Terms & Definitions', '', '| Term | Definition |', '| :--- | :--- |');
      for (const d of sec.definitions) {
        lines.push(`| **${d.term}** | ${d.definition.replace(/\|/g, '\\|')} |`);
      }
      lines.push('');
    }

    if (sec.figureIds.length > 0) {
      lines.push('### Figures');
      for (const fid of sec.figureIds) {
        const fig = figMap.get(fid);
        if (fig) lines.push(`- **${fig.caption}**${fig.pageOrSlide ? ` (p. ${fig.pageOrSlide})` : ''}`);
      }
      lines.push('');
    }

    if (sec.steps.length > 0) {
      lines.push('### Procedure');
      sec.steps.forEach((st, i) => lines.push(`${i + 1}. ${st}`));
      lines.push('');
    }

    if (sec.cautions.length > 0) {
      lines.push('### Cautions & Pitfalls');
      for (const c of sec.cautions) lines.push(`> ${c}`);
      lines.push('');
    }

    if (sec.codeBlocks.length > 0) {
      lines.push('### Output / Code');
      for (const cb of sec.codeBlocks) {
        lines.push('```', cb, '```', '');
      }
    }

    if (sec.personalNote?.trim()) {
      lines.push('### My Margin Note', sec.personalNote.trim(), '');
    }

    if (sec.selfCheck.length > 0) {
      lines.push('### Self-Check');
      for (const sc of sec.selfCheck) {
        lines.push(`- **Q:** ${sc.question}`);
        lines.push(`  - **A:** ${sc.answer}`);
      }
      lines.push('');
    }
    lines.push('---', '');
  }

  return lines.join('\n');
}
