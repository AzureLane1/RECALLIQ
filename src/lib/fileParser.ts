import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import type { ExtractedFigure } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ParsedFileResult {
  title: string;
  fileName: string;
  fileType: string;
  fileSizeBytes: number;
  pageOrSlideCount?: number;
  text: string;
  figures: ExtractedFigure[];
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

const MAX_FIGURES_PER_DOC = 36;
const MAX_FIGURE_WIDTH_PX = 920;

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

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

function detectChapterHint(text: string): string | undefined {
  const m = text.match(/\b(chapter|unit|module|appendix)\s+(\d{1,2}|[a-z])\b/i);
  if (!m) return undefined;
  return `${m[1].toLowerCase()}-${m[2].toLowerCase()}`;
}

function encodeCanvasCompact(canvas: HTMLCanvasElement): string {
  // Prefer crisp WebP; fallback to JPEG if browser lacks WebP encode
  const webp = canvas.toDataURL('image/webp', 0.84);
  if (webp.startsWith('data:image/webp')) return webp;
  return canvas.toDataURL('image/jpeg', 0.84);
}

// ---------- PDF Matrix & Bounding Box Helpers ----------

type Mat6 = [number, number, number, number, number, number];

function mulMat(m1: Mat6, m2: Mat6): Mat6 {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyMat(m: Mat6, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function mergeNearbyBoxes(boxes: Box[], gapX = 56, gapY = 30): Box[] {
  const working = boxes.map((b) => ({ ...b }));
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < working.length; i++) {
      for (let j = i + 1; j < working.length; j++) {
        const a = working[i];
        const b = working[j];
        const overlapOrNearX = a.minX - gapX <= b.maxX && b.minX - gapX <= a.maxX;
        const overlapOrNearY = a.minY - gapY <= b.maxY && b.minY - gapY <= a.maxY;
        if (overlapOrNearX && overlapOrNearY) {
          working[i] = {
            minX: Math.min(a.minX, b.minX),
            minY: Math.min(a.minY, b.minY),
            maxX: Math.max(a.maxX, b.maxX),
            maxY: Math.max(a.maxY, b.maxY),
          };
          working.splice(j, 1);
          merged = true;
          break;
        }
      }
      if (merged) break;
    }
  }
  return working.sort((a, b) => a.minY - b.minY || a.minX - b.minX);
}

function extractPageImageBoxes(
  opList: { fnArray: number[]; argsArray: unknown[][] },
  viewportTransform: number[],
  canvasWidth: number,
  canvasHeight: number
): Box[] {
  const OPS = pdfjsLib.OPS;
  const imgOps = new Set([
    OPS.paintImageXObject,
    OPS.paintInlineImageXObject,
    OPS.paintImageMaskXObject,
    OPS.paintImageXObjectRepeat,
  ]);

  let ctm: Mat6 = [1, 0, 0, 1, 0, 0];
  const stack: Mat6[] = [];
  const vpMat: Mat6 = [
    viewportTransform[0],
    viewportTransform[1],
    viewportTransform[2],
    viewportTransform[3],
    viewportTransform[4],
    viewportTransform[5],
  ];

  const pageArea = canvasWidth * canvasHeight;
  const rawBoxes: Box[] = [];

  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i];
    if (fn === OPS.save) {
      stack.push([...ctm]);
    } else if (fn === OPS.restore) {
      ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    } else if (fn === OPS.transform) {
      const args = opList.argsArray[i] as number[];
      if (Array.isArray(args) && args.length >= 6) {
        ctm = mulMat(ctm, [args[0], args[1], args[2], args[3], args[4], args[5]]);
      }
    } else if (imgOps.has(fn)) {
      const fullMat = mulMat(vpMat, ctm);
      const corners = [
        applyMat(fullMat, 0, 0),
        applyMat(fullMat, 1, 0),
        applyMat(fullMat, 0, 1),
        applyMat(fullMat, 1, 1),
      ];
      const minX = Math.max(0, Math.min(...corners.map((c) => c[0])));
      const maxX = Math.min(canvasWidth, Math.max(...corners.map((c) => c[0])));
      const minY = Math.max(0, Math.min(...corners.map((c) => c[1])));
      const maxY = Math.min(canvasHeight, Math.max(...corners.map((c) => c[1])));
      const w = maxX - minX;
      const h = maxY - minY;
      const area = w * h;

      // Filter out icons, bullets, thin lines, and full-page solid backgrounds/watermarks
      const ratio = h > 0 ? w / h : 99;
      if (w < 85 || h < 52) continue;
      if (ratio > 7.5 || ratio < 0.14) continue;
      if (area > pageArea * 0.85) continue;

      rawBoxes.push({ minX, minY, maxX, maxY });
    }
  }

  return mergeNearbyBoxes(rawBoxes);
}

function findCaptionNearPage(lines: string[], figIdxOnPage: number, pageNum: number): string {
  const capRegex = /^(figure|fig\.?)\s*\d+[-.\d]*\s*[:.—–-]?\s*.+/i;
  const matches = lines.filter((l) => capRegex.test(l.trim()));
  if (matches[figIdxOnPage]) {
    return matches[figIdxOnPage].trim().slice(0, 160);
  }
  return `Figure from page ${pageNum}`;
}

function isBoxMostlyBlank(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  const sampleStepX = Math.max(1, Math.floor(w / 24));
  const sampleStepY = Math.max(1, Math.floor(h / 24));
  const data = ctx.getImageData(0, 0, w, h).data;
  let nonWhite = 0;
  let total = 0;
  for (let y = 0; y < h; y += sampleStepY) {
    for (let x = 0; x < w; x += sampleStepX) {
      const idx = (y * w + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];
      if (a > 20 && (r < 245 || g < 245 || b < 245)) nonWhite++;
      total++;
    }
  }
  return total > 0 && nonWhite / total < 0.02;
}

async function cropFiguresFromPdf(
  pdf: pdfjsLib.PDFDocumentProxy,
  pageLineMap: Map<number, { lines: string[]; chapterHint?: string }>,
  onProgress?: (msg: string) => void
): Promise<ExtractedFigure[]> {
  if (typeof document === 'undefined') return [];

  const figures: ExtractedFigure[] = [];
  const scale = 1.6;
  const renderCanvas = document.createElement('canvas');
  const renderCtx = renderCanvas.getContext('2d', { willReadFrequently: true });
  if (!renderCtx) return [];

  let activeChapterHint: string | undefined;

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const pageMeta = pageLineMap.get(pageNum);
    if (pageMeta?.chapterHint) activeChapterHint = pageMeta.chapterHint;
    if (figures.length >= MAX_FIGURES_PER_DOC) break;

    // Skip cover page (page 1) unless short doc
    if (pageNum === 1 && pdf.numPages > 6) continue;

    const page = await pdf.getPage(pageNum);
    let opList: { fnArray: number[]; argsArray: unknown[][] };
    try {
      opList = await page.getOperatorList();
    } catch {
      continue;
    }

    const viewport = page.getViewport({ scale });
    const boxes = extractPageImageBoxes(
      opList,
      viewport.transform,
      viewport.width,
      viewport.height
    );
    if (boxes.length === 0) continue;

    // Render page only when it actually contains meaningful embedded figures
    onProgress?.(`Cropping figures from page ${pageNum}/${pdf.numPages}…`);
    renderCanvas.width = Math.ceil(viewport.width);
    renderCanvas.height = Math.ceil(viewport.height);
    renderCtx.fillStyle = '#ffffff';
    renderCtx.fillRect(0, 0, renderCanvas.width, renderCanvas.height);

    try {
      await page.render({ canvasContext: renderCtx, viewport, canvas: renderCanvas } as never).promise;
    } catch {
      continue;
    }

    const pad = 12;
    for (let bIdx = 0; bIdx < boxes.length && figures.length < MAX_FIGURES_PER_DOC; bIdx++) {
      const box = boxes[bIdx];
      const sx = Math.max(0, Math.floor(box.minX - pad));
      const sy = Math.max(0, Math.floor(box.minY - pad));
      const ex = Math.min(renderCanvas.width, Math.ceil(box.maxX + pad));
      const ey = Math.min(renderCanvas.height, Math.ceil(box.maxY + pad));
      const sw = ex - sx;
      const sh = ey - sy;
      if (sw < 90 || sh < 56) continue;

      const outScale = sw > MAX_FIGURE_WIDTH_PX ? MAX_FIGURE_WIDTH_PX / sw : 1;
      const dw = Math.max(1, Math.round(sw * outScale));
      const dh = Math.max(1, Math.round(sh * outScale));

      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = dw;
      cropCanvas.height = dh;
      const cropCtx = cropCanvas.getContext('2d', { willReadFrequently: true });
      if (!cropCtx) continue;
      cropCtx.fillStyle = '#ffffff';
      cropCtx.fillRect(0, 0, dw, dh);
      cropCtx.drawImage(renderCanvas, sx, sy, sw, sh, 0, 0, dw, dh);

      if (isBoxMostlyBlank(cropCtx, dw, dh)) continue;

      const dataUrl = encodeCanvasCompact(cropCanvas);
      const caption = findCaptionNearPage(pageMeta?.lines ?? [], bIdx, pageNum);

      figures.push({
        id: uid('fig'),
        dataUrl,
        caption,
        pageOrSlide: pageNum,
        width: dw,
        height: dh,
        chapterHint: activeChapterHint,
      });
    }
  }

  return figures;
}

async function parsePdf(
  buffer: ArrayBuffer,
  extractFigures: boolean,
  onProgress?: (msg: string) => void
): Promise<{ text: string; pages: number; figures: ExtractedFigure[] }> {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const pageTexts: string[] = [];
  const pageLineMap = new Map<number, { lines: string[]; chapterHint?: string }>();

  onProgress?.(`Reading ${pdf.numPages} PDF pages…`);
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    // Group text runs into visual rows sorted top-to-bottom (y desc) and left-to-right (x asc)
    // so styled/multi-column PDFs don't scramble words inside a line
    const rows: { y: number; runs: { x: number; str: string }[] }[] = [];
    for (const item of content.items) {
      if (!('str' in item) || !item.str) continue;
      const x = Array.isArray(item.transform) ? Number(item.transform[4]) || 0 : 0;
      const y = Array.isArray(item.transform) ? Number(item.transform[5]) || 0 : 0;
      let row = rows.find((r) => Math.abs(r.y - y) <= 4);
      if (!row) {
        row = { y, runs: [] };
        rows.push(row);
      }
      row.runs.push({ x, str: item.str });
    }
    rows.sort((a, b) => b.y - a.y);

    const lines: string[] = [];
    for (const row of rows) {
      row.runs.sort((a, b) => a.x - b.x);
      const line = row.runs
        .map((r) => r.str)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (line) lines.push(line);
    }

    const joined = lines.join('\n').trim();
    if (joined) pageTexts.push(joined);

    // Detect chapter header on top 3 lines of this page
    const headerHint = detectChapterHint(lines.slice(0, 4).join(' '));
    pageLineMap.set(i, { lines, chapterHint: headerHint });
  }

  const combinedText = pageTexts.join('\n\n').trim();
  const totalWords = combinedText.split(/\s+/).filter(Boolean).length;
  if (pdf.numPages >= 1 && totalWords < 20) {
    throw new Error(
      'This PDF appears to be scanned or image-only (no selectable text found). Please upload a text-based PDF, DOCX, PPTX, or paste the notes directly.'
    );
  }

  const figures = extractFigures
    ? await cropFiguresFromPdf(pdf, pageLineMap, onProgress)
    : [];

  return {
    text: combinedText,
    pages: pdf.numPages,
    figures,
  };
}

// Re-extract ONLY figures from an already-uploaded PDF file (e.g. files uploaded before figure cropping!)
export async function extractFiguresOnlyFromFile(
  file: File,
  onProgress?: (msg: string) => void
): Promise<ExtractedFigure[]> {
  const ext = getExtension(file.name);
  const buf = await file.arrayBuffer();
  if (ext === 'pdf') {
    const res = await parsePdf(buf, true, onProgress);
    return res.figures;
  }
  if (ext === 'docx') {
    return extractMediaFromZip(buf, 'word/media/', 'docx');
  }
  if (ext === 'pptx') {
    return extractMediaFromZip(buf, 'ppt/media/', 'pptx');
  }
  return [];
}

async function blobToCompactDataUrl(blob: Blob): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    if (img.naturalWidth < 80 || img.naturalHeight < 50) return null;
    const scale = img.naturalWidth > MAX_FIGURE_WIDTH_PX ? MAX_FIGURE_WIDTH_PX / img.naturalWidth : 1;
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return encodeCanvasCompact(canvas);
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function extractMediaFromZip(
  buffer: ArrayBuffer,
  prefix: string,
  kind: 'docx' | 'pptx'
): Promise<ExtractedFigure[]> {
  const zip = await JSZip.loadAsync(buffer);
  const mediaFiles = Object.keys(zip.files)
    .filter((n) => n.startsWith(prefix) && /\.(png|jpe?g|webp|gif)$/i.test(n))
    .sort()
    .slice(0, MAX_FIGURES_PER_DOC);

  const figures: ExtractedFigure[] = [];
  for (let i = 0; i < mediaFiles.length; i++) {
    const name = mediaFiles[i];
    const ext = name.split('.').pop()?.toLowerCase() || 'png';
    const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext}`;
    const bytes = await zip.files[name].async('uint8array');
    if (bytes.byteLength < 6000) continue; // skip tiny icons/bullets
    const dataUrl = await blobToCompactDataUrl(new Blob([bytes.buffer as ArrayBuffer], { type: mime }));
    if (!dataUrl) continue;
    figures.push({
      id: uid('fig'),
      dataUrl,
      caption: kind === 'pptx' ? `Slide Figure ${i + 1}` : `Document Figure ${i + 1}`,
      pageOrSlide: i + 1,
    });
  }
  return figures;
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
      if (row[0] && row[1]) formatted.push(`${row[0]}: ${row[1]}`);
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
      if (typeof entry === 'string') lines.push(entry);
      else if (entry && typeof entry === 'object') {
        const obj = entry as Record<string, unknown>;
        const term = obj.term ?? obj.question ?? obj.front ?? obj.title ?? obj.name;
        const def = obj.definition ?? obj.answer ?? obj.back ?? obj.content ?? obj.description;
        if (term && def) lines.push(`${String(term)}: ${String(def)}`);
        else lines.push(Object.values(obj).filter(Boolean).join(': '));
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

function extractCellText(el: Element): string {
  const parts: string[] = [];
  const walkNode = (node: Node) => {
    if (node.nodeType === 3) {
      const txt = (node.textContent || '').replace(/\u00a0/g, ' ');
      if (txt) parts.push(txt);
      return;
    }
    if (node.nodeType !== 1) return;
    const elem = node as Element;
    const tag = elem.tagName.toLowerCase();
    if (tag === 'br') {
      parts.push(' ');
      return;
    }
    const isBlock = /^(p|div|li|tr|h[1-6])$/.test(tag);
    if (isBlock && parts.length > 0 && !/\s$/.test(parts[parts.length - 1])) {
      parts.push(' ');
    }
    for (const child of Array.from(elem.childNodes)) {
      walkNode(child);
    }
    if (isBlock) parts.push(' ');
  };
  walkNode(el);

  return parts
    .join('')
    .replace(/\u2B50/g, '')
    .replace(/\u2705|\u2713|\u2714/g, ' Present ')
    .replace(/\u26D4\uFE0F?|\u274C|\u2717|\u2718/g, ' Absent ')
    .replace(/([a-z0-9)])([‘“])/gi, '$1 $2')
    .replace(/\s*\(\s*/g, ' (')
    .replace(/\s+/g, ' ')
    .trim();
}

async function parseDocx(buffer: ArrayBuffer): Promise<{ text: string; figures: ExtractedFigure[] }> {
  // Convert to HTML first so headings AND table rows stay intact (instead of flattening table cells!)
  const htmlResult = await mammoth.convertToHtml({ arrayBuffer: buffer });
  const figures = await extractMediaFromZip(buffer, 'word/media/', 'docx');

  if (typeof DOMParser !== 'undefined' && htmlResult.value) {
    const doc = new DOMParser().parseFromString(htmlResult.value, 'text/html');
    const blocks: string[] = [];

    const walk = (el: Element) => {
      const tag = el.tagName.toLowerCase();
      if (/^h[1-4]$/.test(tag)) {
        const heading = extractCellText(el);
        if (heading) blocks.push(`# ${heading}`);
        return;
      }
      if (tag === 'table') {
        const rows = Array.from(el.querySelectorAll('tr'));
        if (rows.length > 0) {
          const getCells = (tr: Element) =>
            Array.from(tr.querySelectorAll('td, th')).map((c) => extractCellText(c));

          const isShortCodePair = (cells: string[]) => {
            const ne = cells.filter(Boolean);
            return (
              ne.length >= 2 &&
              ne.every((c) => c.length <= 5 || /^[IVXLCDM]+$/i.test(c) || /^(av[FLR]|V[1-6]|S[1-4]|P\d|A\d|QRS|PR|ST|QT|RR|PP|W|M)$/i.test(c))
            );
          };

          const row0Cells = getCells(rows[0]);
          const row0NonEmpty = row0Cells.filter(Boolean);
          const hasExplicitTh = rows[0].querySelectorAll('th').length > 0;
          // Many Word/Google Docs tables style headers in <td> instead of <th>
          const looksLikeTdHeaderRow =
            rows.length >= 2 &&
            row0NonEmpty.length >= 2 &&
            row0NonEmpty.every((c) => c.length <= 28 && !/[.!?]$/.test(c)) &&
            getCells(rows[1]).some((c) => c.length > 18 || /[.!?]$/.test(c));

          let headers = hasExplicitTh || looksLikeTdHeaderRow ? row0Cells : [];
          let startIdx = hasExplicitTh || looksLikeTdHeaderRow ? 1 : 0;

          // If row 0 is a single-cell merged banner title, emit it as a real heading and inspect row 1 as headers
          if (row0NonEmpty.length === 1 && row0NonEmpty[0].length >= 4 && row0NonEmpty[0].length <= 68 && !/[.!?]$/.test(row0NonEmpty[0])) {
            blocks.push(`# ${row0NonEmpty[0]}`);
            startIdx = 1;
            if (rows.length >= 2) {
              const row1Cells = getCells(rows[1]);
              if (row1Cells.filter(Boolean).length >= 2 && row1Cells.filter(Boolean).every((c) => c.length <= 28 && !/[.!?]$/.test(c))) {
                headers = row1Cells;
                startIdx = 2;
              }
            }
          }

          for (let r = startIdx; r < rows.length; r++) {
            const cells = getCells(rows[r]);
            const nonEmpty = cells.filter(Boolean);
            if (nonEmpty.length === 0) continue;

            // Skip bare table sub-header coordinate grids (e.g., "II | V1", "V1 | V6", "W | M")
            if (isShortCodePair(cells)) continue;

            // If this is a real table starting with a descriptive column header in row 0,
            // emit a single clean section heading once (skip if a # heading was just emitted above)
            if (r === startIdx && headers.length >= 2 && headers[0]) {
              const firstHeader = headers[0].trim();
              const prevBlock = blocks[blocks.length - 1] || '';
              if (
                firstHeader.length >= 4 &&
                firstHeader.length <= 68 &&
                !/^(disease|term|name|item|no\.?|#|s\.?no\.?|id|code|column\s*\d+|feature|category|parameter|metric)$/i.test(firstHeader) &&
                !/^#\s+/.test(prevBlock)
              ) {
                blocks.push(`# ${firstHeader}`);
              }
            }

            if (nonEmpty.length === 1) {
              // Single-cell rows INSIDE a multi-column table are sub-labels / continuations,
              // NEVER document headings (prevents stray "# High Grade AVB" / "# Prolonged" splits!)
              blocks.push(nonEmpty[0]);
            } else if (headers.length === cells.length && headers[0]) {
              const term = cells[0];
              const details = cells
                .slice(1)
                .map((v, idx) => (v ? `${headers[idx + 1] ? headers[idx + 1] + ': ' : ''}${v}` : ''))
                .filter(Boolean)
                .join('; ');
              if (term && details && term.length >= 2 && !isShortCodePair([term, ...cells.slice(1)])) {
                blocks.push(`${term}: ${details}`);
              } else if (term && details) {
                blocks.push(nonEmpty.join(' — '));
              }
            } else if (nonEmpty[0].length <= 3 && nonEmpty.length >= 2) {
              // Avoid emitting "II: V1" style key-value lines
              blocks.push(nonEmpty.join(' | '));
            } else {
              blocks.push(`${nonEmpty[0]}: ${nonEmpty.slice(1).join('; ')}`);
            }
          }
        }
        return;
      }
      if (tag === 'ul' || tag === 'ol') {
        for (const li of Array.from(el.querySelectorAll(':scope > li'))) {
          const t = extractCellText(li);
          if (t) blocks.push(`- ${t}`);
        }
        return;
      }
      if (tag === 'p') {
        const t = extractCellText(el);
        if (t) blocks.push(t);
        return;
      }
      for (const child of Array.from(el.children)) {
        walk(child);
      }
    };

    walk(doc.body);
    const structured = blocks.join('\n\n').trim();
    if (structured.split(/\s+/).filter(Boolean).length >= 15) {
      return { text: structured, figures };
    }
  }

  const fallback = await mammoth.extractRawText({ arrayBuffer: buffer });
  return { text: fallback.value ?? '', figures };
}

async function parsePptx(buffer: ArrayBuffer): Promise<{ text: string; slides: number; figures: ExtractedFigure[] }> {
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
  const figures: ExtractedFigure[] = [];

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

    const slideTitle = lines[0] && lines[0].length <= 80 ? lines[0] : `Slide ${i + 1}`;
    if (lines.length > 0) {
      const body = lines[0].length <= 80 ? lines.slice(1) : lines;
      slidesOut.push([`# ${slideTitle}`, ...body].join('\n'));
    }

    // Link slide relationships -> embedded media images for this exact slide!
    const relsPath = slideFiles[i].replace('ppt/slides/', 'ppt/slides/_rels/') + '.rels';
    if (zip.files[relsPath] && figures.length < MAX_FIGURES_PER_DOC) {
      const relsXml = await zip.files[relsPath].async('string');
      const relsDoc = parser.parseFromString(relsXml, 'application/xml');
      const rels = Array.from(relsDoc.getElementsByTagName('Relationship'));
      for (const rel of rels) {
        if (figures.length >= MAX_FIGURES_PER_DOC) break;
        const target = rel.getAttribute('Target') || '';
        if (!/media\/.+\.(png|jpe?g|webp|gif)$/i.test(target)) continue;
        const mediaPath = `ppt/${target.replace(/^(\.\.\/)+/, '')}`;
        if (!zip.files[mediaPath]) continue;
        const bytes = await zip.files[mediaPath].async('uint8array');
        if (bytes.byteLength < 6000) continue;
        const ext = mediaPath.split('.').pop()?.toLowerCase() || 'png';
        const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext}`;
        const dataUrl = await blobToCompactDataUrl(new Blob([bytes.buffer as ArrayBuffer], { type: mime }));
        if (!dataUrl) continue;
        figures.push({
          id: uid('fig'),
          dataUrl,
          caption: `${slideTitle} — Figure`,
          pageOrSlide: i + 1,
          topicTitle: slideTitle,
        });
      }
    }
  }

  return { text: slidesOut.join('\n\n'), slides: slideFiles.length, figures };
}

export async function parseUploadedFile(
  file: File,
  onProgress?: (msg: string) => void
): Promise<ParsedFileResult> {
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
  let figures: ExtractedFigure[] = [];

  if (ext === 'pdf') {
    const buf = await file.arrayBuffer();
    const res = await parsePdf(buf, true, onProgress);
    text = res.text;
    pageOrSlideCount = res.pages;
    figures = res.figures;
  } else if (ext === 'docx') {
    const buf = await file.arrayBuffer();
    onProgress?.('Extracting DOCX text & embedded figures…');
    const res = await parseDocx(buf);
    text = res.text;
    figures = res.figures;
  } else if (ext === 'pptx') {
    const buf = await file.arrayBuffer();
    onProgress?.('Extracting PPTX slides & embedded figures…');
    const res = await parsePptx(buf);
    text = res.text;
    pageOrSlideCount = res.slides;
    figures = res.figures;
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
    figures,
  };
}
