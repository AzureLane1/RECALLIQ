import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import mammoth from 'mammoth';
import JSZip from 'jszip';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ParsedFileResult {
  title: string;
  fileName: string;
  fileType: string;
  fileSizeBytes: number;
  pageOrSlideCount?: number;
  text: string;
}

const SUPPORTED_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'pdf',
  'docx',
  'pptx',
  'csv',
  'json',
]);

export function getSupportedAcceptString(): string {
  return '.pdf,.docx,.pptx,.txt,.md,.markdown,.csv,.json,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation';
}

export function cleanFileTitle(fileName: string): string {
  return fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase()) || 'Untitled Notes';
}

function getExtension(fileName: string): string {
  const parts = fileName.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : 'txt';
}

function normalizeExtractedText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function parseCsvToReadableText(csv: string): string {
  const lines = csv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return '';

  const splitRow = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitRow(lines[0]);
  const rows = lines.slice(1).map(splitRow);
  const formatted: string[] = [];

  if (headers.length === 2) {
    formatted.push('# Study Terms');
    for (const row of rows) {
      if (row[0] && row[1]) {
        formatted.push(`${row[0]}: ${row[1]}`);
      }
    }
  } else {
    formatted.push('# Imported Data Notes');
    for (const row of rows) {
      const pairs = headers
        .map((h, i) => (row[i] ? `${h}: ${row[i]}` : ''))
        .filter(Boolean);
      if (pairs.length > 0) formatted.push(pairs.join('. ') + '.');
    }
  }
  return formatted.join('\n');
}

function parseJsonToReadableText(jsonText: string): string {
  const parsed = JSON.parse(jsonText) as unknown;
  if (Array.isArray(parsed)) {
    const lines: string[] = ['# Imported Study Deck'];
    for (const entry of parsed) {
      if (typeof entry === 'string') {
        lines.push(entry);
      } else if (entry && typeof entry === 'object') {
        const obj = entry as Record<string, unknown>;
        const term = obj.term ?? obj.question ?? obj.front ?? obj.title ?? obj.name;
        const def = obj.definition ?? obj.answer ?? obj.back ?? obj.content ?? obj.description;
        if (term && def) {
          lines.push(`${String(term)}: ${String(def)}`);
        } else {
          lines.push(Object.values(obj).filter(Boolean).join(': '));
        }
      }
    }
    return lines.join('\n');
  }

  if (parsed && typeof parsed === 'object') {
    const lines: string[] = [];
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      lines.push(`# ${key}`);
      if (typeof val === 'string') lines.push(val);
      else lines.push(JSON.stringify(val, null, 2));
    }
    return lines.join('\n');
  }
  return String(parsed);
}

async function parsePdf(buffer: ArrayBuffer): Promise<{ text: string; pages: number }> {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const pageTexts: string[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    let lastY: number | null = null;
    let line = '';
    const lines: string[] = [];

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
        if (line.trim()) lines.push(line.trim());
        line = item.str;
      } else {
        line += (line && !line.endsWith(' ') && item.str ? ' ' : '') + item.str;
      }
      lastY = y;
    }
    if (line.trim()) lines.push(line.trim());
    const joined = lines.join('\n').trim();
    if (joined) {
      pageTexts.push(joined);
    }
  }

  return {
    text: pageTexts.join('\n\n'),
    pages: pdf.numPages,
  };
}

async function parseDocx(buffer: ArrayBuffer): Promise<string> {
  const result = await mammoth.extractRawText({ arrayBuffer: buffer });
  return result.value ?? '';
}

async function parsePptx(buffer: ArrayBuffer): Promise<{ text: string; slides: number }> {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] ?? '0', 10);
      const numB = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] ?? '0', 10);
      return numA - numB;
    });

  const parser = new DOMParser();
  const slidesOut: string[] = [];

  for (let i = 0; i < slideFiles.length; i++) {
    const xmlStr = await zip.files[slideFiles[i]].async('string');
    const doc = parser.parseFromString(xmlStr, 'application/xml');
    const paragraphs = Array.from(doc.getElementsByTagName('a:p'));
    const lines: string[] = [];

    for (const p of paragraphs) {
      const runs = Array.from(p.getElementsByTagName('a:t'))
        .map((t) => t.textContent ?? '')
        .join('')
        .trim();
      if (runs) lines.push(runs);
    }

    if (lines.length > 0) {
      const heading = lines[0].length <= 80 ? `# ${lines[0]}` : `# Slide ${i + 1}`;
      const body = lines[0].length <= 80 ? lines.slice(1) : lines;
      slidesOut.push([heading, ...body].join('\n'));
    }
  }

  return {
    text: slidesOut.join('\n\n'),
    slides: slideFiles.length,
  };
}

export async function parseUploadedFile(file: File): Promise<ParsedFileResult> {
  const ext = getExtension(file.name);
  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    throw new Error(
      `Unsupported file format (.${ext}). Please upload PDF, DOCX, PPTX, TXT, Markdown, CSV, or JSON.`
    );
  }

  if (file.size === 0) {
    throw new Error('This file appears to be empty.');
  }

  let text = '';
  let pageOrSlideCount: number | undefined;

  if (ext === 'pdf') {
    const buf = await file.arrayBuffer();
    const res = await parsePdf(buf);
    text = res.text;
    pageOrSlideCount = res.pages;
  } else if (ext === 'docx') {
    const buf = await file.arrayBuffer();
    text = await parseDocx(buf);
  } else if (ext === 'pptx') {
    const buf = await file.arrayBuffer();
    const res = await parsePptx(buf);
    text = res.text;
    pageOrSlideCount = res.slides;
  } else if (ext === 'csv') {
    text = parseCsvToReadableText(await file.text());
  } else if (ext === 'json') {
    text = parseJsonToReadableText(await file.text());
  } else {
    text = await file.text();
  }

  const normalized = normalizeExtractedText(text);
  if (normalized.split(/\s+/).filter(Boolean).length < 15) {
    throw new Error(
      'Not enough readable text found in this file (scanned image PDFs without OCR cannot be parsed locally). Try pasting your notes or uploading a text-based file.'
    );
  }

  return {
    title: cleanFileTitle(file.name),
    fileName: file.name,
    fileType: ext === 'markdown' ? 'md' : ext,
    fileSizeBytes: file.size,
    pageOrSlideCount,
    text: normalized,
  };
}
