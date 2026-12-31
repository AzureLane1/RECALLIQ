import type {
  AcademicLevel,
  AppSettings,
  DefinitionPair,
  DetectedTopic,
  Difficulty,
  KeyFact,
  StudyMaterial,
} from '../types';

export interface GeminiModelPreset {
  id: string;
  label: string;
  note: string;
}

export const GEMINI_MODEL_PRESETS: GeminiModelPreset[] = [
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', note: 'Fast, accurate, recommended for topic grouping & exams' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', note: 'Lowest latency & lowest cost' },
  { id: 'gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro (Preview)', note: 'Deepest reasoning for complex medical/law docs' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', note: 'Auto-routed legacy alias to 3.5 Flash-Lite' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', note: 'Auto-routed legacy alias to 3.8 Flash' },
];

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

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

function splitIntoIndexedBlocks(rawText: string): string[] {
  const paragraphs = rawText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length >= 6) return paragraphs;

  const lines = rawText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length >= 6) {
    // Group short lines cleanly so huge single-line docs stay compact for the prompt
    const groupSize = lines.length > 220 ? Math.ceil(lines.length / 180) : 1;
    const grouped: string[] = [];
    for (let i = 0; i < lines.length; i += groupSize) {
      grouped.push(lines.slice(i, i + groupSize).join('\n'));
    }
    return grouped;
  }

  return paragraphs.length > 0 ? paragraphs : [rawText.trim()].filter(Boolean);
}

function buildCompactDigest(blocks: string[], maxChars = 26000): string {
  const total = blocks.length;
  const step = total > 140 ? Math.ceil(total / 140) : 1;
  const lines: string[] = [];
  let charBudget = 0;

  for (let i = 0; i < total; i += step) {
    const snippet = blocks[i].replace(/\s+/g, ' ').trim().slice(0, 320);
    const line = `[B${i}] ${snippet}`;
    if (charBudget + line.length > maxChars) break;
    lines.push(line);
    charBudget += line.length + 1;
  }
  return lines.join('\n');
}

interface AITopicPayloadItem {
  title?: string;
  summary?: string;
  startBlock?: number;
  endBlock?: number;
  difficulty?: string;
  keywords?: string[];
  definitions?: { term?: string; definition?: string }[];
  facts?: { text?: string; keyTerm?: string }[];
}

interface AITopicPayload {
  academicLevel?: string;
  topics?: AITopicPayloadItem[];
}

export interface AITopicAnalysisResult {
  material: StudyMaterial | null;
  error?: string;
}

const VALID_LEVELS = new Set<AcademicLevel>([
  'elementary',
  'high_school',
  'college',
  'medical_school',
  'graduate',
]);

const VALID_DIFFS = new Set<Difficulty>(['foundational', 'core', 'challenge']);

/**
 * Calls the user's configured Google Gemini (or OpenAI) API to intelligently group
 * ANY uploaded document into its true main topics (e.g., 4-5 topics), extract clean
 * board-exam-quality concepts grounded strictly in the document, and keep exact
 * 100% largest-remainder weights tied to actual document blocks.
 */
export async function tryAnalyzeTopicsWithAI(
  material: StudyMaterial,
  settings: AppSettings,
  targetTopicOverride?: number
): Promise<AITopicAnalysisResult> {
  if (settings.aiProvider === 'local') {
    return {
      material: null,
      error: 'Select Google Gemini API or OpenAI API in Settings first.',
    };
  }
  const apiKey = settings.aiApiKey.trim();
  if (!apiKey) {
    return {
      material: null,
      error: 'Add your Gemini or OpenAI API key in Settings (stored strictly on this device).',
    };
  }

  const blocks = splitIntoIndexedBlocks(material.rawText);
  if (blocks.length === 0) {
    return { material: null, error: 'This document has no readable text to analyze.' };
  }

  const targetCount = targetTopicOverride ?? settings.aiTopicTarget ?? 0;
  const countInstruction =
    targetCount >= 2 && targetCount <= 16
      ? `Group the document into EXACTLY ${targetCount} main, high-level topics.`
      : `Group the document into its true MAIN high-level topics (typically 4 to 6 main topics for standard reviewers/notes, or up to 12 only for full multi-chapter textbooks). Never split small sub-tables or single lines into separate topics.`;

  const digest = buildCompactDigest(blocks);
  const lastIdx = blocks.length - 1;

  const prompt = `You are an expert curriculum designer analyzing an uploaded study document.
Document Title: "${material.title}"
File Type: ${material.fileType.toUpperCase()}
Total Indexed Blocks: ${blocks.length} (from B0 through B${lastIdx})

TASK:
${countInstruction}
Assign every block contiguously from B0 to B${lastIdx} with NO gaps and NO overlapping ranges.

QUALITY RULES:
1. Topic titles must be crisp, human-readable main subject headings (2-6 words). NEVER use column labels, stray abbreviations, "Section 1", or sub-table fragment names.
2. Detect the true academicLevel: one of "elementary", "high_school", "college", "medical_school", "graduate".
3. For each topic, extract 3 to 8 high-yield, COMPLETE, unambiguous definitions/concepts strictly grounded in the text.
   - NEVER use bare contextless qualifiers like "Type 2", "First Degree", "Normal", "Recent", or "Absence". Include the full noun (e.g., "Mobitz Type 2 AV Block", "Type 2 Diabetes Mellitus").
   - Fix spacing/grammar glitches from table exports (no ";;", no ":;", no "result to" -> use "results in").
4. Extract 2 to 5 concise, complete factual statements ("facts") strictly from the source.
5. Do NOT fabricate numbers, diagnoses, or concepts not supported by the source.

Return ONLY valid JSON matching this exact schema:
{
  "academicLevel": "college",
  "topics": [
    {
      "title": "Main Topic Title",
      "summary": "1-2 direct sentences summarizing what this main topic covers.",
      "startBlock": 0,
      "endBlock": 10,
      "difficulty": "core",
      "keywords": ["term1", "term2", "term3"],
      "definitions": [
        { "term": "Complete Unambiguous Term", "definition": "Clean, complete explanation grounded in the document." }
      ],
      "facts": [
        { "text": "Complete factual sentence from the document.", "keyTerm": "Main Concept" }
      ]
    }
  ]
}

DOCUMENT BLOCKS:
${digest}`;

  try {
    let rawJson = '';
    if (settings.aiProvider === 'gemini') {
      const model = (settings.aiModel || 'gemini-3.8-flash').trim();
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.2,
            },
          }),
        }
      );
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        return {
          material: null,
          error: `Gemini API returned HTTP ${res.status}. ${errBody.slice(0, 140)}`,
        };
      }
      const data = await res.json();
      rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    } else {
      const model = (settings.aiModel || 'gpt-4o-mini').trim();
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.2,
          response_format: { type: 'json_object' },
        }),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        return {
          material: null,
          error: `OpenAI API returned HTTP ${res.status}. ${errBody.slice(0, 140)}`,
        };
      }
      const data = await res.json();
      rawJson = data?.choices?.[0]?.message?.content ?? '';
    }

    const cleaned = rawJson.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
    const parsed = JSON.parse(cleaned) as AITopicPayload;

    if (!Array.isArray(parsed.topics) || parsed.topics.length === 0) {
      return { material: null, error: 'AI response did not contain any valid topics.' };
    }

    const normalizedRanges = parsed.topics
      .map((item, idx) => {
        const start = Math.max(0, Math.min(lastIdx, Math.floor(Number(item.startBlock ?? 0))));
        const end = Math.max(start, Math.min(lastIdx, Math.floor(Number(item.endBlock ?? lastIdx))));
        return { item, idx, start, end };
      })
      .sort((a, b) => a.start - b.start);

    // Ensure full contiguous coverage with zero dropped blocks at start/gaps/end
    if (normalizedRanges.length > 0) {
      normalizedRanges[0].start = 0;
      for (let i = 1; i < normalizedRanges.length; i++) {
        normalizedRanges[i].start = Math.min(lastIdx, Math.max(normalizedRanges[i].start, normalizedRanges[i - 1].end + 1));
        if (normalizedRanges[i - 1].end < normalizedRanges[i].start - 1) {
          normalizedRanges[i - 1].end = normalizedRanges[i].start - 1;
        }
        normalizedRanges[i].end = Math.max(normalizedRanges[i].start, normalizedRanges[i].end);
      }
      normalizedRanges[normalizedRanges.length - 1].end = lastIdx;
    }

    const wordCounts = normalizedRanges.map(({ start, end }) =>
      blocks.slice(start, end + 1).join('\n\n').split(/\s+/).filter(Boolean).length
    );
    const exactWeights = computeExactPercentages(wordCounts.map((w) => Math.max(1, w)));

    const topics: DetectedTopic[] = normalizedRanges.map(({ item, start, end }, idx) => {
      const topicId = uid('topic');
      const content = blocks.slice(start, end + 1).join('\n\n').trim();
      const wordCount = Math.max(1, wordCounts[idx]);
      const diffRaw = String(item.difficulty || '').toLowerCase() as Difficulty;
      const difficulty: Difficulty = VALID_DIFFS.has(diffRaw) ? diffRaw : 'core';

      const definitions: DefinitionPair[] = (Array.isArray(item.definitions) ? item.definitions : [])
        .map((d) => ({
          term: String(d?.term || '').trim(),
          definition: String(d?.definition || '').trim(),
        }))
        .filter((d) => d.term.length >= 2 && d.definition.length >= 12)
        .map((d) => ({
          id: uid('def'),
          term: d.term,
          definition: /[.!?]$/.test(d.definition) ? d.definition : `${d.definition}.`,
          topicId,
          sentence: `${d.term}: ${d.definition}`,
          difficulty,
        }));

      const facts: KeyFact[] = (Array.isArray(item.facts) ? item.facts : [])
        .map((f) => ({
          text: String(f?.text || '').trim(),
          keyTerm: String(f?.keyTerm || '').trim(),
        }))
        .filter((f) => f.text.length >= 18)
        .map((f) => ({
          id: uid('fact'),
          text: /[.!?]$/.test(f.text) ? f.text : `${f.text}.`,
          topicId,
          keyTerm: f.keyTerm || item.keywords?.[0] || item.title || 'Concept',
          difficulty,
        }));

      const keywords = Array.isArray(item.keywords)
        ? item.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 6)
        : [];

      return {
        id: topicId,
        title: String(item.title || `Topic ${idx + 1}`).trim(),
        summary: String(item.summary || content.slice(0, 200)).trim(),
        content,
        wordCount,
        weightPct: exactWeights[idx],
        readingMinutes: Math.max(1, Math.ceil(wordCount / 200)),
        difficulty,
        keywords,
        definitions,
        facts,
        colorIndex: idx % 6,
      };
    });

    const detectedLevelRaw = String(parsed.academicLevel || '').toLowerCase() as AcademicLevel;
    const academicLevel = VALID_LEVELS.has(detectedLevelRaw)
      ? detectedLevelRaw
      : material.academicLevel;

    const topSummary = [...topics]
      .sort((a, b) => b.weightPct - a.weightPct)
      .slice(0, 3)
      .map((t) => `${t.title} (${t.weightPct}%)`)
      .join(', ');

    const now = Date.now();
    const updated: StudyMaterial = {
      ...material,
      academicLevel,
      topics,
      summary: `Covers ${topics.length} main topics. Largest sections: ${topSummary}.`,
      tags: Array.from(new Set(topics.flatMap((t) => t.keywords))).slice(0, 6),
      reviewedTopicIds: [],
      notes: undefined,
      updatedAt: now,
      lastAnalyzedAt: now,
    };

    return { material: updated };
  } catch (err) {
    return {
      material: null,
      error: `AI topic analysis failed: ${err instanceof Error ? err.message : 'unknown error'}`,
    };
  }
}
