import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_SERVER = path.join(ROOT, 'server', 'data', 'exam_bank.json');
const OUT_PUBLIC = path.join(ROOT, 'public', 'data', 'exam_bank.json');

fs.mkdirSync(path.dirname(OUT_SERVER), { recursive: true });
fs.mkdirSync(path.dirname(OUT_PUBLIC), { recursive: true });

// Repair occasional double-encoded UTF-8 mojibake (e.g. "Itoâ€™y" -> "Ito’y", "4Â°23" -> "4°23")
function fixText(str) {
  if (typeof str !== 'string') return '';
  let s = str;
  // First try proper Latin-1 -> UTF-8 decode ONLY when clear mojibake signature is present
  if (/[\u00c2\u00c3]\S|\u00e2\u20ac/.test(s)) {
    try {
      const bytes = Uint8Array.from([...s].map((ch) => ch.charCodeAt(0) & 0xff));
      const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      if (decoded && !decoded.includes('\ufffd')) s = decoded;
    } catch {
      // Fall through to targeted replacements
    }
  }
  s = s
    .replace(/\u00c2\u00b0/g, '°')
    .replace(/\u00c2\u00a0/g, ' ')
    .replace(/\u00e2\u20ac\u2122/g, '’')
    .replace(/\u00e2\u20ac\u0153/g, '“')
    .replace(/\u00e2\u20ac\u009d/g, '”')
    .replace(/\u00e2\u20ac\u201c/g, '–')
    .replace(/\u00e2\u20ac\u201d/g, '—')
    .replace(/\u00e2\u20ac\u00a6/g, '…')
    .replace(/Ã¢â‚¬â„¢/g, '’')
    .replace(/Ã¢â‚¬Å“/g, '“')
    .replace(/Ã¢â‚¬â€œ/g, '–')
    .replace(/Ã¢â‚¬â€”/g, '—')
    .replace(/Â°/g, '°')
    .replace(/Ã±/g, 'ñ')
    .replace(/Ã‘/g, 'Ñ')
    .replace(/\s+/g, ' ')
    .trim();
  return s;
}

async function fetchHfRows(dataset, config, split, offset = 0, length = 100) {
  const url = `https://datasets-server.huggingface.co/rows?dataset=${encodeURIComponent(dataset)}&config=${encodeURIComponent(config)}&split=${encodeURIComponent(split)}&offset=${offset}&length=${length}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HF ${dataset}/${config}/${split} HTTP ${res.status}`);
  }
  const data = await res.json();
  return data.rows ? data.rows.map((r) => r.row) : [];
}

function validItem(q) {
  if (!q || !q.prompt || q.prompt.length < 10) return false;
  if (!Array.isArray(q.options) || q.options.length !== 4) return false;
  const cleaned = q.options.map((o) => String(o || '').trim());
  if (cleaned.some((o) => o.length === 0)) return false;
  const uniq = new Set(cleaned.map((o) => o.toLowerCase()));
  if (uniq.size !== 4) return false;
  if (typeof q.correctIndex !== 'number' || q.correctIndex < 0 || q.correctIndex > 3) return false;
  return true;
}

function letterToIdx(ans) {
  if (typeof ans === 'number') return ans;
  const s = String(ans || '').trim().toUpperCase();
  if (['A', 'B', 'C', 'D'].includes(s)) return ['A', 'B', 'C', 'D'].indexOf(s);
  if (['0', '1', '2', '3'].includes(s)) return Number(s);
  if (['1', '2', '3', '4'].includes(s)) return Number(s) - 1;
  return -1;
}

const bank = [];
const seenPrompts = new Set();
let seq = 1;

function pushItem(item) {
  const cleaned = {
    id: `eb_${String(seq).padStart(4, '0')}`,
    level: item.level, // 'elementary' | 'high_school' | 'college' | 'medical_school'
    region: item.region, // 'Philippines' | 'Global Benchmark' | 'Asian Board Benchmark'
    subject: item.subject,
    language: item.language || 'en',
    prompt: fixText(item.prompt),
    options: item.options.map((o) => fixText(o)),
    correctIndex: item.correctIndex,
    explanation: fixText(item.explanation || ''),
    source: item.source,
    sourceDataset: item.sourceDataset,
    license: item.license || 'Open Benchmark',
  };
  if (!validItem(cleaned)) return false;
  const key = cleaned.prompt.toLowerCase().slice(0, 120);
  if (seenPrompts.has(key)) return false;
  seenPrompts.add(key);
  seq += 1;
  bank.push(cleaned);
  return true;
}

async function run() {
  // 1. REAL PHILIPPINE ELEMENTARY PERIODICAL EXAMS (DepEd Tambayan / DepEd Club via josephimperial)
  const phDatasets = [
    { ds: 'josephimperial/philippine_history_elementary_periodical_exams', subject: 'Araling Panlipunan (PH History)', level: 'elementary', region: 'Philippines', max: 120 },
    { ds: 'josephimperial/filipino_elementary_periodical_exams', subject: 'Filipino', level: 'elementary', region: 'Philippines', max: 100 },
    { ds: 'josephimperial/filipino_morals_culture_elementary_periodical_exams', subject: 'Edukasyon sa Pagpapakatao (Values)', level: 'elementary', region: 'Philippines', max: 100 },
    { ds: 'josephimperial/philippine_driving_professional_exam_2023', subject: 'Philippine LTO Professional Exam', level: 'college', region: 'Philippines', max: 60 },
  ];

  for (const cfg of phDatasets) {
    try {
      let added = 0;
      for (let off = 0; off < cfg.max; off += 100) {
        const rows = await fetchHfRows(cfg.ds, 'default', 'train', off, Math.min(100, cfg.max - off));
        if (rows.length === 0) break;
        for (const r of rows) {
          const opts = Array.isArray(r.options) ? r.options : [];
          let ansIdx = -1;
          if (r.answer !== undefined) {
            if (typeof r.answer === 'number') ansIdx = r.answer;
            else if (typeof r.answer === 'string') {
              const direct = opts.findIndex((o) => fixText(o).toLowerCase() === fixText(r.answer).toLowerCase());
              ansIdx = direct >= 0 ? direct : letterToIdx(r.answer);
            }
          } else if (r.gold !== undefined) {
            ansIdx = letterToIdx(r.gold);
          } else if (r.correct_answer !== undefined) {
            const direct = opts.findIndex((o) => fixText(o).toLowerCase() === fixText(r.correct_answer).toLowerCase());
            ansIdx = direct >= 0 ? direct : letterToIdx(r.correct_answer);
          }
          if (opts.length >= 4 && ansIdx >= 0 && ansIdx < 4) {
            if (pushItem({
              level: cfg.level,
              region: cfg.region,
              subject: cfg.subject,
              language: r.language || 'tl',
              prompt: r.question,
              options: opts.slice(0, 4),
              correctIndex: ansIdx,
              explanation: r.file_name ? `Reference: ${r.file_name}` : '',
              source: r.source || 'DepEd / Philippine Public Exam',
              sourceDataset: cfg.ds,
              license: r.license || 'open',
            })) added += 1;
          }
        }
      }
      console.log(`PH ${cfg.ds}: +${added}`);
    } catch (e) {
      console.warn(`SKIP ${cfg.ds}:`, e.message);
    }
  }

  // 2. ELEMENTARY ENGLISH SCIENCE (ARC-Easy + OpenBookQA) -> ~120 items
  try {
    const rows = await fetchHfRows('allenai/ai2_arc', 'ARC-Easy', 'test', 0, 100);
    let added = 0;
    for (const r of rows) {
      const texts = r.choices?.text || [];
      const labels = r.choices?.label || [];
      const ansIdx = labels.indexOf(r.answerKey);
      if (texts.length === 4 && ansIdx >= 0) {
        if (pushItem({
          level: 'elementary',
          region: 'Global Benchmark',
          subject: 'Science (Elementary)',
          prompt: r.question,
          options: texts,
          correctIndex: ansIdx,
          explanation: '',
          source: 'AI2 ARC-Easy (Grade 3–5 Science)',
          sourceDataset: 'allenai/ai2_arc',
          license: 'CC-BY-SA-4.0',
        })) added += 1;
      }
    }
    console.log(`ARC-Easy: +${added}`);
  } catch (e) { console.warn('ARC-Easy failed:', e.message); }

  // 3. JUNIOR HIGH SCHOOL (ARC-Challenge + MMLU high_school_biology / chemistry / physics / mathematics / world_history) -> ~300 items
  try {
    let added = 0;
    for (let off = 0; off < 100; off += 100) {
      const rows = await fetchHfRows('allenai/ai2_arc', 'ARC-Challenge', 'test', off, 100);
      for (const r of rows) {
        const texts = r.choices?.text || [];
        const labels = r.choices?.label || [];
        const ansIdx = labels.indexOf(r.answerKey);
        if (texts.length === 4 && ansIdx >= 0) {
          if (pushItem({
            level: 'high_school',
            region: 'Global Benchmark',
            subject: 'Science (JHS)',
            prompt: r.question,
            options: texts,
            correctIndex: ansIdx,
            explanation: '',
            source: 'AI2 ARC-Challenge (Grade 7–9 Science)',
            sourceDataset: 'allenai/ai2_arc',
            license: 'CC-BY-SA-4.0',
          })) added += 1;
        }
      }
    }
    console.log(`ARC-Challenge: +${added}`);
  } catch (e) { console.warn('ARC-Challenge failed:', e.message); }

  const jhsMmlu = [
    ['high_school_biology', 'Biology (JHS)', 55],
    ['high_school_chemistry', 'Chemistry (JHS)', 45],
    ['high_school_physics', 'Physics (JHS)', 40],
    ['high_school_mathematics', 'Mathematics (JHS)', 40],
    ['high_school_world_history', 'World History (JHS)', 45],
  ];
  for (const [cfg, subject, count] of jhsMmlu) {
    try {
      const rows = await fetchHfRows('cais/mmlu', cfg, 'test', 0, count);
      let added = 0;
      for (const r of rows) {
        if (pushItem({
          level: 'high_school',
          region: 'Global Benchmark',
          subject,
          prompt: r.question,
          options: r.choices,
          correctIndex: letterToIdx(r.answer),
          explanation: '',
          source: `MMLU (${cfg})`,
          sourceDataset: 'cais/mmlu',
          license: 'MIT',
        })) added += 1;
      }
      console.log(`MMLU JHS ${cfg}: +${added}`);
    } catch (e) { console.warn(`MMLU ${cfg} failed:`, e.message); }
  }

  // 4. COLLEGE / BOARD EXAM (MMLU college_* + anatomy + clinical_knowledge) -> ~280 items
  const collegeMmlu = [
    ['college_biology', 'College Biology', 60],
    ['college_chemistry', 'College Chemistry', 45],
    ['college_computer_science', 'Computer Science', 50],
    ['college_mathematics', 'College Mathematics', 40],
    ['college_physics', 'College Physics', 40],
    ['econometrics', 'Economics & Stats', 35],
    ['anatomy', 'Anatomy & Physiology', 50],
  ];
  for (const [cfg, subject, count] of collegeMmlu) {
    try {
      const rows = await fetchHfRows('cais/mmlu', cfg, 'test', 0, count);
      let added = 0;
      for (const r of rows) {
        if (pushItem({
          level: 'college',
          region: 'Global Benchmark',
          subject,
          prompt: r.question,
          options: r.choices,
          correctIndex: letterToIdx(r.answer),
          explanation: '',
          source: `MMLU (${cfg})`,
          sourceDataset: 'cais/mmlu',
          license: 'MIT',
        })) added += 1;
      }
      console.log(`MMLU College ${cfg}: +${added}`);
    } catch (e) { console.warn(`MMLU ${cfg} failed:`, e.message); }
  }

  // 5. MEDICAL SCHOOL (PLE-caliber): MedMCQA (Asian Board AIIMS/NEET-PG w/ real explanations!) + MedQA (long clinical vignettes!) -> ~320 items
  try {
    let added = 0;
    for (const off of [0, 100]) {
      const rows = await fetchHfRows('openlifescienceai/medmcqa', 'default', 'validation', off, 100);
      for (const r of rows) {
        const opts = [r.opa, r.opb, r.opc, r.opd];
        const cop = typeof r.cop === 'number' ? r.cop : letterToIdx(r.cop);
        if (opts.every((o) => typeof o === 'string' && o.trim()) && cop >= 0 && cop < 4) {
          if (pushItem({
            level: 'medical_school',
            region: 'Asian Board Benchmark',
            subject: r.subject_name ? `Medicine · ${r.subject_name}` : 'Medicine (Board)',
            prompt: r.question,
            options: opts,
            correctIndex: cop,
            explanation: r.exp || '',
            source: 'MedMCQA (AIIMS / NEET-PG Real Medical Boards)',
            sourceDataset: 'openlifescienceai/medmcqa',
            license: 'Apache-2.0',
          })) added += 1;
        }
      }
    }
    console.log(`MedMCQA: +${added}`);
  } catch (e) { console.warn('MedMCQA failed:', e.message); }

  try {
    let added = 0;
    for (const off of [0, 60]) {
      const rows = await fetchHfRows('GBaker/MedQA-USMLE-4-options', 'default', 'test', off, 60);
      for (const r of rows) {
        const optObj = r.options || {};
        const keys = ['A', 'B', 'C', 'D'];
        const opts = keys.map((k) => optObj[k]);
        const ansIdx = letterToIdx(r.answer_idx);
        if (opts.every((o) => typeof o === 'string' && o.trim()) && ansIdx >= 0 && ansIdx < 4) {
          if (pushItem({
            level: 'medical_school',
            region: 'Global Benchmark',
            subject: 'Clinical Vignettes (Medicine)',
            prompt: r.question,
            options: opts,
            correctIndex: ansIdx,
            explanation: '',
            source: 'MedQA (Clinical Case Vignettes)',
            sourceDataset: 'GBaker/MedQA-USMLE-4-options',
            license: 'MIT',
          })) added += 1;
        }
      }
    }
    console.log(`MedQA Vignettes: +${added}`);
  } catch (e) { console.warn('MedQA failed:', e.message); }

  // Build metadata summary
  const byLevel = {};
  const byRegion = {};
  const bySubject = {};
  for (const q of bank) {
    byLevel[q.level] = (byLevel[q.level] || 0) + 1;
    byRegion[q.region] = (byRegion[q.region] || 0) + 1;
    bySubject[q.subject] = (bySubject[q.subject] || 0) + 1;
  }

  const payload = {
    version: 1,
    generatedAt: new Date().toISOString(),
    totalQuestions: bank.length,
    byLevel,
    byRegion,
    subjects: Object.entries(bySubject)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    attribution: [
      { dataset: 'josephimperial/philippine_history_elementary_periodical_exams', license: 'open', note: 'Authentic Philippine DepEd Araling Panlipunan periodical exams' },
      { dataset: 'josephimperial/filipino_elementary_periodical_exams', license: 'open', note: 'Authentic Philippine DepEd Filipino periodical exams' },
      { dataset: 'josephimperial/filipino_morals_culture_elementary_periodical_exams', license: 'open', note: 'Authentic Philippine DepEd EsP / Values periodical exams' },
      { dataset: 'josephimperial/philippine_driving_professional_exam_2023', license: 'open', note: 'Philippine LTO Professional Driver Exam' },
      { dataset: 'openlifescienceai/medmcqa', license: 'Apache-2.0', note: 'Real Asian medical board exams (AIIMS/NEET-PG) comparable in rigor to PLE' },
      { dataset: 'GBaker/MedQA-USMLE-4-options', license: 'MIT', note: 'Real situational clinical case vignettes' },
      { dataset: 'cais/mmlu', license: 'MIT', note: 'High school & college exam questions across STEM & humanities' },
      { dataset: 'allenai/ai2_arc', license: 'CC-BY-SA-4.0', note: 'Grade 3–9 standardized science assessments' },
    ],
    questions: bank,
  };

  const json = JSON.stringify(payload);
  fs.writeFileSync(OUT_SERVER, json, 'utf8');
  fs.writeFileSync(OUT_PUBLIC, json, 'utf8');
  console.log('\n=== EXAM BANK COMPLETE ===');
  console.log('Total questions:', bank.length);
  console.log('By level:', byLevel);
  console.log('By region:', byRegion);
  console.log('File size:', Math.round(json.length / 1024), 'KB');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
