import type { AcademicLevel, StudyMaterial } from '../types';

export const ACADEMIC_LEVEL_META: Record<
  AcademicLevel,
  { label: string; shortLabel: string; description: string }
> = {
  elementary: {
    label: 'Elementary (Grades 1–6 · DepEd)',
    shortLabel: 'Grade 1–6',
    description: 'Clear DepEd-style mastery checks with situational reasoning.',
  },
  high_school: {
    label: 'Junior High School (Grades 7–10 · DepEd / SciHS)',
    shortLabel: 'JHS',
    description: 'Analytical, Science High-style concept distinction and application.',
  },
  college: {
    label: 'College / Board Exam (CHED · UPCAT · PRC)',
    shortLabel: 'College / PRC',
    description: 'Rigorous Philippine college & licensure-style BEST/MOST/EXCEPT items.',
  },
  medical_school: {
    label: 'Medical School (PLE / Shifting Exam)',
    shortLabel: 'Med School (PLE)',
    description: 'Situational clinical vignettes, pathophysiology, and differentials.',
  },
  graduate: {
    label: 'Graduate / Advanced Board Review',
    shortLabel: 'Advanced',
    description: 'Deep mechanism, systems design, and multi-factor clinical/technical reasoning.',
  },
};

const MED_SCHOOL_TERMS = [
  'systole', 'diastole', 'auscultation', 'murmur', 'regurgitation', 'stenosis', 'hypertrophy',
  'hypoplastic', 'ventricle', 'ventricular', 'atrial', 'septum', 'primum', 'secundum',
  'pathologic', 'physiologic', 'congenital', 'arrhythmia', 'tachycardia', 'bradycardia',
  'fibrillation', 'depolarization', 'repolarization', 'conduction', 'ischemia', 'infarction',
  'myocardial', 'pericardial', 'hemodynamic', 'cyanotic', 'acyanotic', 'preload', 'afterload',
  'cardiomyopathy', 'endocarditis', 'thrombosis', 'embolism', 'etiology', 'pathophysiology',
  'differential', 'auscultate', 'sinoatrial', 'atrioventricular', 'qrs', 'ecg', 'ekg', 'pda',
  'vsd', 'asd', 'tof', 'rbbb', 'lbbb', 'coarctation', 'postnatal', 'fetal', 'cardiac',
  'clinical', 'diagnosis', 'syndrome', 'lesion', 'pharmacology', 'pathology', 'histology',
  'anatomy', 'neurology', 'biochemistry', 'pediatrics', 'internal medicine', 'usmle', 'ple',
  'nclex', 'pnle',
];

function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length <= 3) return 1;
  const trimmed = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const groups = trimmed.match(/[aeiouy]{1,2}/g);
  return groups ? Math.max(1, groups.length) : 1;
}

/**
 * Automatically determines the Philippine academic exam level from the uploaded file's
 * title, explicit grade markers, clinical/board vocabulary density, and reading complexity.
 */
export function detectAcademicLevel(material: Pick<StudyMaterial, 'title' | 'rawText' | 'topics'>): AcademicLevel {
  const sampleText = `${material.title} ${material.rawText.slice(0, 14000)}`;
  const lower = sampleText.toLowerCase();

  if (/\bgrade\s*[1-6]\b|\b(1st|2nd|3rd|4th|5th|6th)\s+grade\b|\belementary\b|\bprimary\s+school\b|\bdeped\s+elem/i.test(lower)) {
    return 'elementary';
  }
  if (/\bgrade\s*(7|8|9|10)\b|\b(7th|8th|9th|10th)\s+grade\b|\bjunior\s+high\b|\bjhs\b|\bhigh\s+school\b|\bsci\s*hs\b|\bncae\b/i.test(lower)) {
    return 'high_school';
  }

  let medHits = 0;
  for (const term of MED_SCHOOL_TERMS) {
    if (lower.includes(term)) medHits += 1;
  }
  if (medHits >= 5) {
    return 'medical_school';
  }

  const sentences = sampleText
    .replace(/\n+/g, '. ')
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).length >= 4);

  const words = sampleText
    .replace(/[^A-Za-z\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  if (words.length === 0 || sentences.length === 0) return 'college';

  const syllables = words.reduce((acc, w) => acc + countSyllables(w), 0);
  const wordsPerSent = words.length / Math.max(1, sentences.length);
  const sylPerWord = syllables / Math.max(1, words.length);
  const fkGrade = 0.39 * wordsPerSent + 11.8 * sylPerWord - 15.59;
  const complexRatio = words.filter((w) => countSyllables(w) >= 3).length / words.length;

  if (fkGrade <= 6.2 && complexRatio < 0.14) return 'elementary';
  if (fkGrade <= 9.8 && complexRatio < 0.22) return 'high_school';
  if (fkGrade >= 14.5 && complexRatio >= 0.30) return 'graduate';
  return 'college';
}
