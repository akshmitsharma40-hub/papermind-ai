import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { cleanOcrText } from './text';
import { reconstructPdfLines, type PdfTextItem } from './pdftext';
import {
  ACCEPTED_EXTENSIONS,
  MAX_FILE_MB,
  MAX_TEXT_CHARS,
  contentError,
  getExtension,
  isSupportedFile,
  readTextContent,
} from './files';
import {
  assessTextQuality,
  looksGarbled,
  QUALITY_GOOD,
  QUALITY_USABLE,
  type TextQuality,
} from './quality';

// Heavy libraries load only when a file needs them, so the first screen stays light.
let pdfjsPromise: Promise<PdfJsModule> | null = null;

function loadPdfjs(): Promise<PdfJsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs')
      .then((mod) => {
        mod.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
        return mod;
      })
      .catch((error) => {
        pdfjsPromise = null;
        throw error;
      });
  }
  return pdfjsPromise;
}

let mammothPromise: Promise<MammothApi> | null = null;

function loadMammoth(): Promise<MammothApi> {
  if (!mammothPromise) {
    mammothPromise = import('mammoth')
      .then((mod) => {
        const typed = mod as unknown as { default?: MammothApi };
        return typed.default ?? (mod as unknown as MammothApi);
      })
      .catch((error) => {
        mammothPromise = null;
        throw error;
      });
  }
  return mammothPromise;
}

let xlsxPromise: Promise<XlsxModule> | null = null;

function loadXlsx(): Promise<XlsxModule> {
  if (!xlsxPromise) {
    xlsxPromise = import('xlsx')
      .then((mod) => {
        const checked = mod as unknown as { read?: XlsxModule['read']; default?: XlsxModule };
        return checked.read ? mod : (checked.default ?? mod);
      })
      .catch((error) => {
        xlsxPromise = null;
        throw error;
      });
  }
  return xlsxPromise;
}

let tesseractPromise: Promise<TesseractApi> | null = null;

function loadTesseract(): Promise<TesseractApi> {
  if (!tesseractPromise) {
    tesseractPromise = import('tesseract.js')
      .then((mod) => {
        const typed = mod as unknown as { default?: TesseractApi };
        return typed.default ?? (mod as unknown as TesseractApi);
      })
      .catch((error) => {
        tesseractPromise = null;
        throw error;
      });
  }
  return tesseractPromise;
}

export {
  ACCEPTED_EXTENSIONS,
  MAX_FILE_MB,
  expandZipFile,
  formatBytes,
  getExtension,
  isSupportedFile,
} from './files';

export const ACCEPT_ATTRIBUTE = ACCEPTED_EXTENSIONS.map((e) => `.${e}`).join(',');

export interface ExtractedText {
  text: string;
  ocrUsed: boolean;
  note?: string;
}

export interface ExtractProgress {
  label: string;
  progress?: number;
}

type PdfJsModule = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
type TesseractApi = typeof import('tesseract.js');
type XlsxModule = typeof import('xlsx');

interface MammothApi {
  extractRawText(input: { arrayBuffer: ArrayBuffer }): Promise<{ value?: string; messages?: unknown[] }>;
}

type OcrWorker = Awaited<ReturnType<TesseractApi['createWorker']>>;

function ocrLogger(onProgress?: (p: ExtractProgress) => void) {
  return (m: { status: string; progress: number }) => {
    const label = m.status === 'recognizing text' ? 'Reading text with OCR' : 'Preparing OCR';
    onProgress?.({ label, progress: Number.isFinite(m.progress) ? m.progress : undefined });
  };
}

// OCR files are served from this site (public/tesseract), so scanning a paper
// does not download engine or language files from a third-party CDN.
const SITE_BASE = import.meta.env.BASE_URL;
const OCR_WORKER_PATH = `${SITE_BASE}tesseract/worker.min.js`;
const OCR_CORE_PATH = `${SITE_BASE}tesseract/core`;
const OCR_LANG_PATH = `${SITE_BASE}tesseract/lang`;

async function createOcrWorker(onProgress?: (p: ExtractProgress) => void): Promise<OcrWorker> {
  const Tesseract = await loadTesseract();
  const worker = await Tesseract.createWorker('eng', Tesseract.OEM.LSTM_ONLY, {
    workerPath: OCR_WORKER_PATH,
    corePath: OCR_CORE_PATH,
    langPath: OCR_LANG_PATH,
    logger: ocrLogger(onProgress),
  });
  await worker.setParameters({
    user_defined_dpi: '300',
    preserve_interword_spaces: '1',
  });
  return worker;
}

const OCR_MIN_WIDTH = 1600;
const OCR_MAX_WIDTH = 2400;
const OCR_MAX_PIXELS = 7_500_000;
const OCR_PADDING = 24;
/** OCR text below this Tesseract confidence (0-100) is not trusted. */
const OCR_MIN_CONFIDENCE = 55;
/** A result at or above this confidence and quality needs no second pass. */
const OCR_GOOD_CONFIDENCE = 78;

function fitForOcr(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const scale = Math.min(OCR_MAX_WIDTH / width, Math.max(1, OCR_MIN_WIDTH / width));
  let targetW = Math.max(1, Math.round(width * scale));
  let targetH = Math.max(1, Math.round(height * scale));
  const pixels = targetW * targetH;
  if (pixels > OCR_MAX_PIXELS) {
    const shrink = Math.sqrt(OCR_MAX_PIXELS / pixels);
    targetW = Math.max(1, Math.round(targetW * shrink));
    targetH = Math.max(1, Math.round(targetH * shrink));
  }
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not prepare this image for OCR.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, targetW, targetH);
  return canvas;
}

/**
 * Builds a black-and-white copy of a page for a second OCR attempt when the
 * first attempt reads poorly. It converts the page to grayscale and applies
 * adaptive thresholding (Sauvola): each area is compared with the brightness
 * of its own neighbourhood. This removes paper colour, shadows, uneven light,
 * and most grain while keeping thin letters. A white border is added last.
 */
export function preprocessForOcr(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const work = fitForOcr(source, width, height);
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not prepare this image for OCR.');
  const w = work.width;
  const h = work.height;
  const image = ctx.getImageData(0, 0, w, h);
  const data = image.data;
  const count = w * h;
  const gray = new Uint8ClampedArray(count);
  for (let i = 0, p = 0; i < count; i += 1, p += 4) {
    gray[i] = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
  }

  // Integral images hold the running totals of brightness and squared
  // brightness, so any window's mean and spread can be read in one step.
  const stride = w + 1;
  const integral = new Uint32Array(stride * (h + 1));
  const integralSq = new Float64Array(stride * (h + 1));
  for (let y = 1; y <= h; y += 1) {
    let rowSum = 0;
    let rowSumSq = 0;
    const srcRow = (y - 1) * w;
    for (let x = 1; x <= w; x += 1) {
      const v = gray[srcRow + x - 1];
      rowSum += v;
      rowSumSq += v * v;
      integral[y * stride + x] = integral[(y - 1) * stride + x] + rowSum;
      integralSq[y * stride + x] = integralSq[(y - 1) * stride + x] + rowSumSq;
    }
  }

  const radius = Math.max(14, Math.min(24, Math.round(w / 95)));
  const k = 0.2;
  const R = 128;
  for (let y = 0; y < h; y += 1) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    for (let x = 0; x < w; x += 1) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      const n = (y1 - y0 + 1) * (x1 - x0 + 1);
      const a = (y1 + 1) * stride + (x1 + 1);
      const b = y0 * stride + (x1 + 1);
      const c = (y1 + 1) * stride + x0;
      const d = y0 * stride + x0;
      const sum = integral[a] - integral[b] - integral[c] + integral[d];
      const sumSq = integralSq[a] - integralSq[b] - integralSq[c] + integralSq[d];
      const mean = sum / n;
      const variance = Math.max(0, sumSq / n - mean * mean);
      const threshold = mean * (1 + k * (Math.sqrt(variance) / R - 1));
      const value = gray[y * w + x] > threshold ? 255 : 0;
      const p = (y * w + x) * 4;
      data[p] = value;
      data[p + 1] = value;
      data[p + 2] = value;
      data[p + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  const canvas = document.createElement('canvas');
  canvas.width = w + OCR_PADDING * 2;
  canvas.height = h + OCR_PADDING * 2;
  const outCtx = canvas.getContext('2d');
  if (!outCtx) throw new Error('Could not prepare this image for OCR.');
  outCtx.fillStyle = '#ffffff';
  outCtx.fillRect(0, 0, canvas.width, canvas.height);
  outCtx.drawImage(work, OCR_PADDING, OCR_PADDING);
  work.width = 0;
  work.height = 0;
  return canvas;
}

interface OcrResult {
  text: string;
  quality: TextQuality;
  confidence: number;
  /** Combined measure used to compare OCR passes and text layers. */
  effective: number;
  usable: boolean;
}

async function recognizePage(worker: OcrWorker, canvas: HTMLCanvasElement): Promise<OcrResult> {
  const Tesseract = await loadTesseract();
  // One top-to-bottom block keeps margin question numbers with their question text.
  await worker.setParameters({ tessedit_pageseg_mode: Tesseract.PSM.SINGLE_BLOCK });
  const result = await worker.recognize(canvas);
  const text = cleanOcrText(result.data.text ?? '');
  const quality = assessTextQuality(text);
  const confidence = Number.isFinite(result.data.confidence) ? result.data.confidence : 0;
  return {
    text,
    quality,
    confidence,
    effective: quality.score * 0.75 + (Math.min(100, Math.max(0, confidence)) / 100) * 0.25,
    usable: quality.score >= QUALITY_USABLE && confidence >= OCR_MIN_CONFIDENCE,
  };
}

/**
 * Reads one page with OCR. The plain enlarged page is tried first. If that
 * result is weak, a cleaned and sharpened copy is tried, and the better
 * result wins.
 */
async function ocrCanvas(
  worker: OcrWorker,
  source: CanvasImageSource,
  width: number,
  height: number,
): Promise<OcrResult> {
  const fitted = fitForOcr(source, width, height);
  const first = await recognizePage(worker, fitted);
  if (first.usable && first.confidence >= OCR_GOOD_CONFIDENCE && first.quality.verdict === 'good') {
    fitted.width = 0;
    fitted.height = 0;
    return first;
  }
  let second: OcrResult | null = null;
  try {
    const enhanced = preprocessForOcr(fitted, fitted.width, fitted.height);
    second = await recognizePage(worker, enhanced);
    enhanced.width = 0;
    enhanced.height = 0;
  } catch {
    second = null;
  } finally {
    fitted.width = 0;
    fitted.height = 0;
  }
  if (second && second.usable && (!first.usable || second.effective > first.effective)) return second;
  return first;
}

const UNREADABLE_PDF_MESSAGE =
  'The text in this PDF is too blurred or garbled to read reliably. Upload a sharper scan or the original digital PDF.';

async function extractPdf(
  file: File,
  onProgress?: (p: ExtractProgress) => void,
): Promise<ExtractedText> {
  const pdfjsLib = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const pageTexts: string[] = [];
  const skippedPages: number[] = [];
  let ocrPages = 0;
  let lowQuality = false;
  let worker: OcrWorker | null = null;

  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      onProgress?.({
        label: `Reading page ${pageNumber} of ${pdf.numPages}`,
        progress: (pageNumber - 1) / Math.max(1, pdf.numPages),
      });
      const page = await pdf.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const items = content.items as PdfTextItem[];
      const layerText = cleanOcrText(reconstructPdfLines(items, baseViewport).trim());
      const layerQuality = assessTextQuality(layerText);
      const layerOk = layerQuality.chars >= 20 && layerQuality.score >= QUALITY_USABLE;
      const layerLooksBad =
        looksGarbled(layerText) || layerQuality.score < 0.86 || layerQuality.junkRatio > 0.03;
      let bestText = layerOk ? layerText : '';
      let bestScore = layerOk ? layerQuality.score : 0;
      let bestUsable = layerOk;
      let usedOcr = false;
      let pageLowQuality = layerOk && layerQuality.score < QUALITY_GOOD;

      // OCR when a page has no text layer, or when its text layer is broken
      // (common in scanned PDFs that carry a garbled hidden text layer) or weak.
      if (layerQuality.verdict !== 'good' || layerLooksBad) {
        const scale = Math.min(3.0, Math.max(2.2, 1700 / Math.max(1, baseViewport.width)));
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const canvasContext = canvas.getContext('2d', { willReadFrequently: true });
        if (!canvasContext) throw new Error('Could not prepare this PDF page for OCR.');
        await page.render({ canvas, canvasContext, viewport }).promise;
        if (!worker) worker = await createOcrWorker(onProgress);
        const ocr = await ocrCanvas(worker, canvas, canvas.width, canvas.height);
        canvas.width = 0;
        canvas.height = 0;
        if (ocr.usable && (!bestUsable || ocr.effective > bestScore)) {
          bestText = ocr.text;
          bestScore = ocr.effective;
          bestUsable = true;
          usedOcr = true;
          pageLowQuality = ocr.quality.score < QUALITY_GOOD || ocr.confidence < 75;
        }
      }

      if (bestUsable && bestText) {
        pageTexts.push(bestText);
        if (usedOcr) ocrPages += 1;
        if (pageLowQuality) lowQuality = true;
      } else if (layerText.replace(/\s/g, '').length >= 40) {
        // Do not pass garbled page text into the predictor.
        skippedPages.push(pageNumber);
      }
    }
  } finally {
    if (worker) await worker.terminate();
  }

  const text = cleanOcrText(pageTexts.join('\n\n'));
  if (text.replace(/\s/g, '').length < 20) {
    if (skippedPages.length) throw new Error(UNREADABLE_PDF_MESSAGE);
    throw new Error('No readable text found. The PDF may be password-protected or too blurred.');
  }
  if (assessTextQuality(text).score < QUALITY_USABLE) {
    throw new Error(UNREADABLE_PDF_MESSAGE);
  }

  const notes: string[] = [];
  if (ocrPages > 0) notes.push(`OCR applied to ${ocrPages} scanned page${ocrPages > 1 ? 's' : ''}.`);
  if (lowQuality) notes.push('Some text was read with low confidence; check key questions against the original paper.');
  if (skippedPages.length) {
    notes.push(
      `Skipped ${skippedPages.length} unclear page${skippedPages.length > 1 ? 's' : ''} (page ${skippedPages.join(', ')}).`,
    );
  }
  return {
    text,
    ocrUsed: ocrPages > 0,
    note: notes.join(' ') || undefined,
  };
}

async function extractDocx(file: File): Promise<ExtractedText> {
  const mammoth = await loadMammoth();
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  const text = cleanOcrText(result.value ?? '');
  if (text.replace(/\s/g, '').length < 20) {
    throw new Error('This DOCX file has no readable text.');
  }
  const note = result.messages?.length
    ? `Extracted with ${result.messages.length} minor converter warning${result.messages.length > 1 ? 's' : ''}.`
    : undefined;
  return { text, ocrUsed: false, note };
}

async function extractSpreadsheet(file: File): Promise<ExtractedText> {
  const XLSX = await loadXlsx();
  const data = new Uint8Array(await file.arrayBuffer());
  const workbook = XLSX.read(data, { type: 'array' });
  const chunks: string[] = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      blankrows: false,
      defval: '',
    });
    const lines = rows
      .map((row) =>
        row
          .map((cell) => String(cell ?? '').replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .join('   '),
      )
      .filter(Boolean);
    if (lines.length) chunks.push(lines.join('\n'));
  }
  const text = chunks.join('\n\n');
  if (text.replace(/\s/g, '').length < 20) {
    throw new Error('This spreadsheet has no readable text.');
  }
  if (text.length > MAX_TEXT_CHARS) {
    throw new Error('This spreadsheet is too large to analyze. Split it into smaller files.');
  }
  return {
    text,
    ocrUsed: false,
    note: 'Rows were read as question lines.',
  };
}

async function extractImage(
  file: File,
  onProgress?: (p: ExtractProgress) => void,
): Promise<ExtractedText> {
  onProgress?.({ label: 'Preparing image for OCR', progress: 0.04 });
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('This image could not be opened. Try a PNG or JPG photo of the paper.');
  }

  onProgress?.({ label: 'Starting OCR', progress: 0.1 });
  let worker: OcrWorker | null = null;
  try {
    worker = await createOcrWorker(onProgress);
    const result = await ocrCanvas(worker, bitmap, bitmap.width, bitmap.height);
    if (result.text.replace(/\s/g, '').length < 20) {
      throw new Error('No readable text was found in this image. Upload a sharper, well-lit photo or the original PDF.');
    }
    if (!result.usable && result.quality.score < 0.5) {
      throw new Error(
        'This image is too blurred or unclear to read reliably. Upload a sharper, well-lit photo or the original PDF.',
      );
    }
    const notes = ['OCR applied.'];
    if (result.quality.score < QUALITY_GOOD || result.confidence < 75) {
      notes.push('Text quality is low. Check the questions against the original paper.');
    }
    return {
      text: result.text,
      ocrUsed: true,
      note: notes.join(' '),
    };
  } finally {
    if (worker) await worker.terminate();
    bitmap.close();
  }
}

function stripBom(text: string): string {
  return text.replace(/^\uFEFF/, '');
}

export async function extractTextFromFile(
  file: File,
  onProgress?: (p: ExtractProgress) => void,
): Promise<ExtractedText> {
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    throw new Error(`File is larger than ${MAX_FILE_MB} MB.`);
  }
  if (file.size === 0) {
    throw new Error('This file is empty.');
  }
  const ext = getExtension(file.name);
  if (!ACCEPTED_EXTENSIONS.includes(ext)) {
    throw new Error(`.${ext || 'unknown'} files are not supported.`);
  }
  // Check the first bytes, so a renamed file cannot reach the wrong reader.
  const mismatch = contentError(file.name, new Uint8Array(await file.slice(0, 4096).arrayBuffer()));
  if (mismatch) throw new Error(mismatch);

  try {
    switch (ext) {
      case 'pdf':
        return await extractPdf(file, onProgress);
      case 'docx':
        return await extractDocx(file);
      case 'xlsx':
      case 'xls':
        return await extractSpreadsheet(file);
      case 'png':
      case 'jpg':
      case 'jpeg':
      case 'webp':
        return await extractImage(file, onProgress);
      case 'zip':
        throw new Error('ZIP files are unpacked into separate papers before reading.');
      case 'txt':
      case 'md':
      case 'csv':
      case 'tsv': {
        const text = stripBom(await readTextContent(file));
        if (text.replace(/\s/g, '').length < 20) {
          throw new Error('This text file is empty or too short.');
        }
        if (text.length > MAX_TEXT_CHARS) {
          throw new Error('This text file is too large to analyze. Split it into smaller files.');
        }
        return { text, ocrUsed: false };
      }
      default:
        throw new Error(`.${ext} files are not supported.`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not read this file.';
    if (/password/i.test(message)) throw new Error('This file is password-protected. Remove the password and try again.');
    if (/Invalid PDF|PDF structure|Missing PDF/i.test(message)) {
      throw new Error('This PDF could not be opened. It may be damaged or password-protected.');
    }
    throw new Error(message);
  }
}
