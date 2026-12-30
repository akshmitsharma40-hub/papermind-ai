import type { Paper, PaperSection, Question } from '../types';
import { assessTextQuality, QUALITY_USABLE } from './quality';
import {
  cleanOcrText,
  cleanSpaces,
  contentKeywords,
  mode,
  rawNumbers,
  titleCase,
} from './text';

// The word boundary stops words like "party" or "partnership" from starting a section.
const SECTION_RE = /^\s*(?:section|part)\b\s*[-–—:.]?\s*([A-Z]|[IVXLC]{1,5}|\d{1,2})\b\s*(?:[-–—:|.]\s*)?(.*)$/i;
const UNIT_HEADER_RE = /^\s*(?:unit|module)\s*[-–—:]?\s*(\d+|[IVXLC]+)\b\s*(?:[:.\-–—]\s*(.*))?$/i;
const UNIT_TAG_RE = /\[\s*(?:unit|module)\s*[:\-–—]?\s*(\d+|[IVXLC]+)\b\s*(?:[:\-–—]\s*([^\]]+?))?\s*\]/gi;
const NUMERIC_QUESTION_1 = /^\(?Q\.?\s*(\d{1,2})\b\.?\s*[\):\-–—]?\s*(.+)$/i;
// The (?!\d) guard stops a decimal line like "1.5 m. ..." from starting a question.
const NUMERIC_QUESTION_2 =
  /^(\d{1,2})\s*(?:\([a-z0-9]+\)\s*|[-–—]\s*VI\s*)*[\.\)](?!\d)\s*(.+)$/i;
const NUMERIC_QUESTION_3 = /^(\d{1,2})\s*[-–—:]\s+(.+)$/;
// A question number printed alone in the margin, like "10." or "Q10)".
const MARGIN_QUESTION = /^\(?Q?\.?\s*(\d{1,2})\)?[.:]?$/i;
// Words before a number that name a label ("Class 10", "Fig. 2"), not a mark.
const BARE_MARK_LABELS = new Set([
  'no', 'fig', 'figure', 'unit', 'chapter', 'class', 'part', 'section', 'page', 'set',
  'question', 'table', 'marks', 'mark', 'total', 'eq', 'ex', 'vol', 'art', 'q',
]);
const LETTER_QUESTION = /^\(?([a-h])\)[\.:]?\s*(.+)$|^([a-h])[\.\)]\s+(.+)$/;
const ROMAN_QUESTION = /^\(?(i|ii|iii|iv|v|vi|vii|viii|ix|x)\)[\.:]?\s*(.+)$/i;

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

export function romanToNumber(raw: string): number | null {
  const s = raw.trim().toUpperCase();
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  if (!/^[IVXLC]+$/.test(s)) return null;
  const values: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };
  let total = 0;
  for (let i = 0; i < s.length; i += 1) {
    const current = values[s[i]] ?? 0;
    const next = values[s[i + 1]] ?? 0;
    total += current < next ? -current : current;
  }
  return total > 0 ? total : null;
}

function normalizeUnit(raw: string): string {
  const n = romanToNumber(raw);
  return n ? `Unit ${n}` : 'Unit 1';
}

/** Maps Part I / Part II / Part 1 headings to letter labels (A, B, C...). */
function sectionLabelFrom(raw: string): string | null {
  const s = raw.trim().toUpperCase();
  if (/^\d{1,2}$/.test(s)) {
    const n = parseInt(s, 10);
    return n >= 1 && n <= 26 ? String.fromCharCode(64 + n) : null;
  }
  if (/^[A-Z]$/.test(s)) {
    if (s === 'I' || s === 'V' || s === 'X') {
      const n = romanToNumber(s);
      return n && n <= 26 ? String.fromCharCode(64 + n) : null;
    }
    return s;
  }
  if (/^[IVXLC]+$/.test(s)) {
    const n = romanToNumber(s);
    return n && n <= 26 ? String.fromCharCode(64 + n) : null;
  }
  return null;
}

function cleanQuestion(text: string): string {
  return cleanSpaces(text)
    .replace(/^[\s.:;\-–—)]+/, '')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/^[•*-]\s*/, '')
    .trim();
}

// Many Indian board PDFs print the English and Hindi versions in one file. Old
// Hindi fonts decode into Latin letters with symbols ("H$mo", "h¡", "Am¡a").
const LEGACY_SCRIPT_TOKEN = /[$~`\\]|[À-ÿ]|[«¬§¨©ª¥¤¦]/;

function isLegacyScriptLine(line: string): boolean {
  const tokens = line.split(/\s+/).filter(Boolean);
  if (tokens.length < 3 || line.length < 12) return false;
  const odd = tokens.filter((token) => LEGACY_SCRIPT_TOKEN.test(token)).length;
  return odd / tokens.length >= 0.2;
}

function isNoiseLine(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  if (/^[-–—=_*.]{3,}$/.test(t) || /^\d{1,2}$/.test(t)) return true;
  if (/^page\s+\d+\s*(?:of\s+\d+)?$/i.test(t)) return true;
  if (/\bpage\s+\d+\s+of\s+\d+\b/i.test(t)) return true;
  if (/^(?:p\.?\s*t\.?\s*o\.?|(?:please\s+)?turn\s+over)\b/i.test(t)) return true;
  if (isLegacyScriptLine(t)) return true;
  return false;
}

function extractUnitTag(input: string): { text: string; unit?: string; unitTitle?: string } {
  let unit: string | undefined;
  let unitTitle: string | undefined;
  const text = input.replace(UNIT_TAG_RE, (_m, rawUnit: string, rawTitle?: string) => {
    unit = normalizeUnit(rawUnit);
    if (rawTitle && rawTitle.trim().length > 1) unitTitle = cleanSpaces(rawTitle);
    return ' ';
  });
  return { text, unit, unitTitle };
}

// Mark styles found at the end of a line. The mark is in group 1.
const MARK_PATTERNS: RegExp[] = [
  // Printed totals like "10 × 1 = 10" or "4´3=12". The total is after "=".
  /(?:^|[\s,;:.(])\d{1,2}\s*[×x*´]\s*\d{1,2}\s*=\s*(\d{1,2})\s*(?:marks?)?[.:]?\s*$/i,
  /[\(\[]\s*(\d{1,2})\s*(?:marks?|m)?\s*[\)\]]\s*[.:]?\s*$/i,
  /(?:^|[\s,;:\-])(\d{1,2})\s*marks?\s*[.:]?\s*$/i,
  // Short mark style used on many papers: "2M", "5 M.".
  /(?:^|[\s,;:\-])(\d{1,2})\s*M\s*[.:]?\s*$/,
  /\b(?:marks?|m)\s*[:=\-]\s*(\d{1,2})\s*[.:]?\s*$/i,
];

function extractMarks(input: string): { text: string; marks: number } {
  for (const re of MARK_PATTERNS) {
    const m = input.match(re);
    if (!m) continue;
    const marks = parseInt(m[1], 10);
    if (marks < 1 || marks > 100) continue;
    const start = m.index ?? 0;
    const text = `${input.slice(0, start)} ${input.slice(start + m[0].length)}`;
    return { text: text.trim(), marks };
  }
  // Board papers print marks as a bare number at the end of a line:
  // "... gaseous exchange? 1". OCR can also pull the right-margin mark onto
  // the end of the text line, after a word or comma ("... cross-section of a 5").
  const bare = input.match(/^(.*\S)\s+(\d{1,2})\s*$/);
  if (bare) {
    const marks = parseInt(bare[2], 10);
    const before = bare[1].trimEnd();
    const lastWord = before.match(/([A-Za-z]+)[.?!:;]?$/)?.[1]?.toLowerCase() ?? '';
    if (
      marks >= 1 &&
      marks <= 20 &&
      /[A-Za-z]{2,}/.test(before) &&
      /\b[A-Za-z]{2,}\b[^A-Za-z0-9]*\b[A-Za-z]{2,}\b/.test(before) &&
      !/\d$/.test(before) &&
      !/[\(\[]\s*[A-Za-z0-9]{1,2}\s*[\)\]]$/.test(before) &&
      !/[=+\-*/^<>×÷]$/.test(before) &&
      !BARE_MARK_LABELS.has(lastWord)
    ) {
      return { text: before, marks };
    }
  }
  return { text: input, marks: 0 };
}

/** True when a question opens with a sub-part label like "(a)" or "(i)". */
function startsWithSubPart(text: string): boolean {
  return LETTER_QUESTION.test(text) || ROMAN_QUESTION.test(text);
}

function parseAttemptAny(text: string): number | undefined {
  const m = text.match(/attempt\s+any\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)/i);
  if (!m) return undefined;
  const raw = m[1].toLowerCase();
  return NUMBER_WORDS[raw] ?? (Number.isFinite(parseInt(raw, 10)) ? parseInt(raw, 10) : undefined);
}

function cleanSectionTitle(rest: string): string {
  let t = rest.replace(/^[\s\-–—:|.]+/, '');
  t = t.replace(/\(?\s*\d{1,2}\s*(?:questions?\s*)?[x×]\s*\d{1,2}\s*(?:marks?)?[^)]*\)?/gi, ' ');
  t = t.replace(/\b(?:attempt|answer)\s+any\s+[^.;]*[.;]?/gi, ' ');
  t = t.replace(/\beach\s+question[^.;]*[.;]?/gi, ' ');
  t = t.replace(/\ball\s+questions\s+are\s+compulsory[^.;]*[.;]?/gi, ' ');
  t = t.replace(/\binternal\s+choice[^.;]*[.;]?/gi, ' ');
  t = t.replace(/\b\d+\s*marks?\b/gi, ' ');
  t = cleanSpaces(t).replace(/^[\-–—:|.\s]+|[\-–—:|.\s]+$/g, '');
  if (!t || /^[\d\sx×=().,;:-]+$/i.test(t)) return 'Questions';
  if (t === t.toUpperCase() && /[A-Z]{4,}/.test(t)) t = titleCase(t);
  return t.length > 64 ? `${t.slice(0, 61).trim()}...` : t;
}

function parseSectionHeader(rest: string): {
  title: string;
  marksEach?: number;
  attemptAny?: number;
  internalChoice: boolean;
} {
  let marksEach: number | undefined;
  const cm = rest.match(/(\d{1,2})\s*(?:questions?\s*)?[x×]\s*(\d{1,2})\s*(?:marks?)?/i);
  if (cm) marksEach = parseInt(cm[2], 10);
  if (!marksEach) {
    const each = rest.match(
      /each\s+question\s+(?:carries|is\s+of|has)?\s*(\d{1,2})\s*marks?|(\d{1,2})\s*marks?\s+each/i,
    );
    if (each) marksEach = parseInt(each[1] ?? each[2], 10);
  }
  if (!marksEach) {
    const pair = rest.match(/(\d{1,2})\s*questions?\s*[,;·\-]?\s*(\d{1,2})\s*marks?\s+each/i);
    if (pair) marksEach = parseInt(pair[2], 10);
  }
  if (marksEach && (marksEach < 1 || marksEach > 100)) marksEach = undefined;
  return {
    title: cleanSectionTitle(rest),
    marksEach,
    attemptAny: parseAttemptAny(rest),
    internalChoice: /internal\s+choice/i.test(rest),
  };
}

function parseNumericStart(line: string): { number: string; rest: string } | null {
  const m1 = line.match(NUMERIC_QUESTION_1);
  if (m1) return { number: m1[1], rest: m1[2] };
  const m2 = line.match(NUMERIC_QUESTION_2) ?? line.match(NUMERIC_QUESTION_3);
  if (m2) return { number: m2[1], rest: m2[2] };
  return null;
}

function parseLetterStart(line: string): { number: string; rest: string } | null {
  const m = line.match(LETTER_QUESTION);
  if (m) {
    const num = m[1] ?? m[3];
    const rest = m[2] ?? m[4];
    if (num && rest) return { number: num, rest };
  }
  const r = line.match(ROMAN_QUESTION);
  if (r) return { number: r[1].toLowerCase(), rest: r[2] };
  return null;
}

// Adds a wrapped line to the current question and returns the new
// hasTotalMark state (true when the question has a printed total mark).
function appendContinuation(
  current: Question,
  rawLine: string,
  altMode: boolean,
  hasTotalMark: boolean,
): boolean {
  const marks = extractMarks(rawLine.trim());
  const piece = cleanQuestion(extractUnitTag(marks.text).text);
  if (!piece) return hasTotalMark;
  if (altMode) {
    current.altText = current.altText ? `${current.altText} ${piece}` : piece;
    return hasTotalMark;
  }
  current.text = `${current.text} ${piece}`.trim();
  if (marks.marks <= 0) return hasTotalMark;
  // Sub-part marks add up until a question total is printed. A question that
  // opens with a sub-part, or a line that opens with one, lists sub-parts.
  const subPartList = startsWithSubPart(current.text) || startsWithSubPart(rawLine);
  if (subPartList && !hasTotalMark) {
    current.marks += marks.marks;
    current.marksInferred = false;
    return false;
  }
  if (!hasTotalMark) {
    current.marks = marks.marks;
    current.marksInferred = false;
  }
  return true;
}

interface ParsedRun {
  questions: Question[];
  sectionMeta: Map<
    string,
    { title: string; attemptAny?: number; internalChoice: boolean; headerMarksEach?: number }
  >;
  unitTitles: Record<string, string>;
}

function runParse(
  lines: string[],
  mode: 'numeric' | 'letters',
  paperId: string,
  fileName: string,
  unitTitlesSeed: Record<string, string>,
): ParsedRun {
  const questions: Question[] = [];
  const unitTitles: Record<string, string> = { ...unitTitlesSeed };
  const sectionMeta = new Map<
    string,
    { title: string; attemptAny?: number; internalChoice: boolean; headerMarksEach?: number }
  >();

  const defaultSection = {
    label: 'A',
    title: 'Questions',
    attemptAny: undefined as number | undefined,
    internalChoice: false,
    headerMarksEach: undefined as number | undefined,
  };
  let section = { ...defaultSection };
  let sectionSeen = false;
  let currentUnit = '';
  let currentUnitTitle = '';
  let current: Question | null = null;
  let altMode = false;
  // True while the current question has a printed total mark. Its sub-part
  // marks are then already included and must not add to it.
  let hasTotalMark = false;
  let seq = 0;
  // Question numbers that OCR pulled out of the margin onto their own lines.
  let marginNumbers: string[] = [];
  // Lines under a "Directions:" note explain the next questions; never join them.
  let skipGuidance = false;

  const ensureSectionMeta = () => {
    const existing = sectionMeta.get(section.label);
    if (!existing) {
      sectionMeta.set(section.label, {
        title: section.title,
        attemptAny: section.attemptAny,
        internalChoice: section.internalChoice,
        headerMarksEach: section.headerMarksEach,
      });
    } else {
      if (section.title && section.title !== 'Questions') existing.title = section.title;
      if (section.attemptAny !== undefined) existing.attemptAny = section.attemptAny;
      if (section.internalChoice) existing.internalChoice = true;
      if (section.headerMarksEach) existing.headerMarksEach = section.headerMarksEach;
    }
  };
  ensureSectionMeta();

  const finishQuestion = () => {
    current = null;
    altMode = false;
    hasTotalMark = false;
  };

  for (const rawLine of lines) {
    const line = rawLine.replace(/\t/g, ' ').trim();
    if (isNoiseLine(line)) continue;

    const sectionMatch = line.match(SECTION_RE);
    const sectionLabel = sectionMatch ? sectionLabelFrom(sectionMatch[1]) : null;
    const marginMatch = line.match(MARGIN_QUESTION);

    if (skipGuidance) {
      const nextStart = mode === 'numeric' ? parseNumericStart(line) : parseLetterStart(line);
      if (!sectionLabel && !marginMatch && !nextStart) continue;
      skipGuidance = false;
    }

    if (marginMatch) {
      marginNumbers.push(marginMatch[1]);
      finishQuestion();
      continue;
    }

    if (sectionMatch && sectionLabel) {
      const label = sectionLabel;
      const info = parseSectionHeader(sectionMatch[2] ?? '');
      const existing = sectionMeta.get(label);
      section = {
        label,
        title: info.title !== 'Questions' ? info.title : existing?.title ?? 'Questions',
        attemptAny: info.attemptAny ?? existing?.attemptAny,
        internalChoice: info.internalChoice || existing?.internalChoice || false,
        headerMarksEach: info.marksEach ?? existing?.headerMarksEach,
      };
      ensureSectionMeta();
      sectionSeen = true;
      marginNumbers = [];
      finishQuestion();
      continue;
    }

    const unitMatch = line.match(UNIT_HEADER_RE);
    if (unitMatch && line.length < 100 && !/[?]/.test(line)) {
      const n = romanToNumber(unitMatch[1]);
      if (n) {
        currentUnit = `Unit ${n}`;
        const t = unitMatch[2] ? cleanSpaces(unitMatch[2]) : '';
        currentUnitTitle = t;
        if (t) unitTitles[currentUnit] = t;
        finishQuestion();
        continue;
      }
    }

    if (!parseNumericStart(line) && !parseLetterStart(line)) {
      const isInstruction =
        /(?:attempt\s+any|internal\s+choice|all\s+questions\s+are\s+compulsory|answer\s+all\s+(?:questions|parts)|each\s+question\s+(?:carries|is\s+of|has))/i.test(
          line,
        ) && !/[?]/.test(line) && line.length < 240;
      if (isInstruction) {
        if (sectionSeen || current) {
          const attempt = parseAttemptAny(line);
          if (attempt !== undefined) section.attemptAny = attempt;
          if (/internal\s+choice/i.test(line)) section.internalChoice = true;
          ensureSectionMeta();
          continue;
        }
      }
    }

    let start = mode === 'numeric' ? parseNumericStart(line) : parseLetterStart(line);
    if (!start && mode === 'numeric' && marginNumbers.length === 1) {
      // A lone margin number belongs to the text on this line. A block of
      // several numbers no longer shows which question each one belongs to.
      start = { number: marginNumbers[0], rest: line };
    }
    marginNumbers = [];

    if (!start && /^directions?\b\s*[:\-]/i.test(line)) {
      skipGuidance = true;
      continue;
    }

    if (start) {
      const tag = extractUnitTag(start.rest);
      const marks = extractMarks(tag.text);
      const text = cleanQuestion(marks.text);
      if (!text) continue;
      const providedMarks = marks.marks > 0 ? marks.marks : section.headerMarksEach;
      const unit = tag.unit ?? currentUnit;
      const qUnitTitle =
        tag.unitTitle ?? (tag.unit ? unitTitles[tag.unit] : currentUnitTitle) ?? undefined;
      if (unit && qUnitTitle) unitTitles[unit] = qUnitTitle;
      const q: Question = {
        id: `${paperId}-q${seq + 1}`,
        paperId,
        year: null,
        number: start.number,
        text,
        marks: providedMarks ?? 0,
        marksInferred: !providedMarks,
        sectionLabel: section.label,
        sectionTitle: section.title,
        unit,
        unitTitle: qUnitTitle || undefined,
        keywords: contentKeywords(text),
        rawNumbers: rawNumbers(text),
        sourceFile: fileName,
      };
      seq += 1;
      questions.push(q);
      current = q;
      altMode = false;
      // When a question opens with "(a) ... 1", that mark is for the sub-part,
      // so later sub-part marks must add up to the question total.
      const subPartMark = startsWithSubPart(text) && marks.marks > 0;
      hasTotalMark = providedMarks !== undefined && !subPartMark;
      continue;
    }

    if (!current) continue;

    const orOnly = line.match(/^\s*or\s*[:.\-–—]?\s*$/i);
    if (orOnly) {
      altMode = true;
      continue;
    }
    const orStart = line.match(/^\s*or\s*[:\-–—]?\s+(.+)$/i);
    if (orStart && line.length < 500) {
      altMode = true;
      const clean = extractMarks(extractUnitTag(orStart[1]).text).text;
      const piece = cleanQuestion(clean);
      if (piece) current.altText = current.altText ? `${current.altText} ${piece}` : piece;
      continue;
    }

    hasTotalMark = appendContinuation(current, line, altMode, hasTotalMark);
  }

  return { questions, sectionMeta, unitTitles };
}

/**
 * Reads mark rules printed in the general instructions, such as
 * "Questions 1–20 carry 1 mark each" or "20 Multiple Choice questions. Each
 * question carries 1 mark.". Real board papers often state marks only there.
 */
export function parseInstructionMarks(text: string): Map<number, number> {
  const marks = new Map<number, number>();
  const addRange = (from: number, to: number, mark: number) => {
    if (mark < 1 || mark > 100 || from < 1 || to < from || to > 60) return;
    for (let n = from; n <= to; n += 1) marks.set(n, mark);
  };
  const flat = cleanSpaces(text.replace(/\r?\n/g, ' '));
  const rangeRe =
    /questions?\s+(?:nos?\.?\s*|numbers?\s*)?(\d{1,2})\s*(?:[-–—]|to|and|&)\s*(\d{1,2})\b[^;]{0,90}?\b(?:carries|carry|of)\s+(\d{1,2})\s*marks?\b/gi;
  for (const m of flat.matchAll(rangeRe)) {
    addRange(parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10));
  }
  if (marks.size > 0) return marks;
  // Count style: "20 Multiple Choice questions. Each question carries 1 mark."
  // or "20 Multiple Choice Questions Type questions of 1 mark each."
  const head = flat.slice(0, 8000);
  const countPatterns = [
    /(\d{1,2})\s+[A-Za-z][^.;]{0,60}?questions?\.?\s*each\s+question\s+carries\s+(\d{1,2})\s*marks?/gi,
    /(\d{1,2})\s+[A-Za-z][^.;]{0,90}?\bquestions?\s+of\s+(\d{1,2})\s*marks?\s+each/gi,
  ];
  const hits: Array<{ index: number; count: number; mark: number }> = [];
  for (const re of countPatterns) {
    for (const m of head.matchAll(re)) {
      const count = parseInt(m[1], 10);
      const mark = parseInt(m[2], 10);
      if (count < 1 || count > 60 || mark < 1 || mark > 100) continue;
      hits.push({ index: m.index ?? 0, count, mark });
    }
  }
  hits.sort((a, b) => a.index - b.index);
  let next = 1;
  for (const hit of hits) {
    addRange(next, next + hit.count - 1, hit.mark);
    next += hit.count;
  }
  return marks;
}

/** Folds "23(b)." OR alternatives into the question with the same number. */
function mergeChoiceQuestions(questions: Question[]): Question[] {
  const out: Question[] = [];
  for (const q of questions) {
    const prev = out[out.length - 1];
    if (prev && prev.number === q.number && prev.sectionLabel === q.sectionLabel) {
      prev.altText = prev.altText ? `${prev.altText} ${q.text}` : q.text;
      continue;
    }
    out.push(q);
  }
  return out;
}

function fillMissingMarks(
  questions: Question[],
  sectionMeta: Map<string, { headerMarksEach?: number }>,
  instructionMarks?: Map<number, number>,
): void {
  const explicit = questions.filter((q) => q.marks > 0).map((q) => q.marks);
  const globalMode = mode(explicit) ?? 5;
  const bySection = new Map<string, Question[]>();
  for (const q of questions) {
    const list = bySection.get(q.sectionLabel) ?? [];
    list.push(q);
    bySection.set(q.sectionLabel, list);
  }
  for (const [label, qs] of bySection) {
    const secExplicit = qs.filter((q) => q.marks > 0).map((q) => q.marks);
    const fallback = sectionMeta.get(label)?.headerMarksEach ?? mode(secExplicit) ?? globalMode;
    for (const q of qs) {
      // A mark rule printed in the general instructions is the most reliable
      // source on board papers, where margin marks read poorly. It fills gaps
      // and corrects marks that were not printed with the question.
      const fromRule = instructionMarks?.get(parseInt(q.number, 10));
      if (fromRule) {
        q.marks = fromRule;
        q.marksInferred = false;
        continue;
      }
      if (q.marks > 0) continue;
      q.marks = fallback;
      q.marksInferred = true;
    }
  }
}

export function buildSections(
  questions: Question[],
  sectionMeta: Map<string, { title: string; attemptAny?: number; internalChoice: boolean }>,
): PaperSection[] {
  const byLabel = new Map<string, Question[]>();
  for (const q of questions) {
    const list = byLabel.get(q.sectionLabel) ?? [];
    list.push(q);
    byLabel.set(q.sectionLabel, list);
  }
  const sections: PaperSection[] = [];
  for (const [label, qs] of byLabel) {
    if (!qs.length) continue;
    const marks = qs.map((q) => q.marks);
    const marksEach = mode(marks) ?? 0;
    const marksMin = Math.min(...marks);
    const marksMax = Math.max(...marks);
    const uniform = marksMin === marksMax;
    const meta = sectionMeta.get(label);
    const attemptAny = meta?.attemptAny;
    const attempted = attemptAny !== undefined && attemptAny < qs.length ? attemptAny : undefined;
    const totalMarks = attempted !== undefined && uniform ? attempted * marksEach : marks.reduce((a, b) => a + b, 0);
    const title = (meta?.title && meta.title !== 'Questions' ? meta.title : qs[0].sectionTitle) || 'Questions';
    const internalChoice = Boolean(meta?.internalChoice) || qs.some((q) => Boolean(q.altText));
    sections.push({
      label,
      title,
      questionIds: qs.map((q) => q.id),
      questionCount: qs.length,
      marksEach,
      marksMin,
      marksMax,
      totalMarks,
      attemptAny: attempted,
      internalChoice,
      patternLabel: uniform
        ? `${qs.length} × ${marksEach} Marks`
        : `${qs.length} Questions · ${totalMarks} Marks`,
    });
  }
  return sections;
}

function breakInlineQuestions(text: string): string {
  let out = text.replace(/([.?!;])\s+(?=(?:Q\.?\s*)?\d{1,2}\s*[\.\)]\s+[A-Z(])/g, '$1\n');
  // OCR often joins questions without punctuation before "Q.2" or "Q2.".
  out = out.replace(/\s+(?=Q\.?\s*\d{1,2}\b)/gi, '\n');
  // Split section and unit headings that are stuck to the previous question.
  out = out.replace(/\s+(?=(?:SECTION|PART)\s+[A-Z]\b)/g, '\n');
  out = out.replace(/\s+(?=UNIT\s+(?:\d+|[IVXLC]+)\b)/gi, '\n');
  return out;
}

/** Drops single questions whose own text is clearly garbled or merged. */
function isUnreadableQuestion(text: string): boolean {
  const cleaned = cleanSpaces(text);
  // Long passage (case-based) questions can pass 1,000 characters.
  if (cleaned.length > 3000) return true;
  if (cleaned.length < 30) return false;
  const quality = assessTextQuality(cleaned);
  if (quality.score < QUALITY_USABLE) return true;
  if (quality.junkRatio > 0.34) return true;
  return false;
}

function titleCaseSmart(input: string): string {
  return input
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => {
      if (/^[A-Z0-9&+]{2,5}$/.test(token)) return token;
      return token.length ? token[0].toUpperCase() + token.slice(1).toLowerCase() : token;
    })
    .join(' ');
}

function subjectFromFileName(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ');
  const cleaned = base
    // Split a year stuck to a word, like "physics2023".
    .replace(/([A-Za-z])((?:19|20)\d{2})\b/g, '$1 $2')
    .replace(/\b(?:19|20)\d{2}\b/g, ' ')
    .replace(/\b(?:cbse|icse|isc)\b/gi, ' ')
    .replace(/\b(?:class|std|standard|grade)\s*\d{1,2}\b/gi, ' ')
    .replace(
      /\b(?:previous|prev|year|years|question|questions|paper|papers|pyq|pyqs|qpaper|solved|end|sem|semester|exam|examination|mid|annual|main|file|final|old|upload|scan|pdf|docx|txt|part|set|code)\b/gi,
      ' ',
    )
    .replace(/[^a-zA-Z0-9&+\- ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length >= 3 ? titleCaseSmart(cleaned).slice(0, 70) : 'Uploaded Question Paper';
}

/** Reads the subject from a board header such as "CBSE Class 12 Physics 2024 - 55/1/1". */
function subjectFromHeader(headerLines: string[]): string | null {
  for (const line of headerLines) {
    if (!/\bclass\s+(?:10|12)\b/i.test(line)) continue;
    if (/subject|instruction|time\s+allowed|maximum\s+marks|contains\s+\d+\s+questions/i.test(line)) continue;
    const cleaned = cleanSubject(
      line
        .replace(/\b(?:cbse|icse|isc)\b/gi, ' ')
        .replace(/\bclass\s+\d{1,2}\b/gi, ' ')
        .replace(/\b(?:19|20)\d{2}\b/g, ' ')
        .replace(/\b\d{1,3}\s*\/\s*\d{1,3}\s*\/\s*\d{1,3}\b.*$/i, ' ')
        .replace(/\b(?:set|series|code)\b.*$/i, ' ')
        .replace(/\b(?:question\s+paper|theory|sample)\b/gi, ' ')
        .replace(/\s*[-–—|]\s*$/g, ' '),
    );
    if (cleaned.length >= 3 && cleaned !== 'Uploaded Question Paper' && !/^\d+$/.test(cleaned)) {
      return cleaned;
    }
  }
  return null;
}

function cleanSubject(raw: string): string {
  let s = cleanSpaces(raw)
    .replace(/^[\-–—:\s]+/, '')
    .replace(/\s*\([A-Z]{2,5}[-\s]?\d{2,4}[A-Z]?\)\s*$/i, '')
    .replace(/\s*[-–—|,]\s*(?:paper|subject|course)\s*code.*$/i, '')
    .replace(/[.;]+$/, '')
    .trim();
  if (s.length > 85) s = `${s.slice(0, 82).trim()}...`;
  if (s === s.toUpperCase() && /[A-Z]{4,}/.test(s)) s = titleCase(s);
  return s || 'Uploaded Question Paper';
}

function detectYear(headerLines: string[], fileName: string): number | null {
  const header = headerLines.join('\n');
  const explicit = header.match(
    /\b(?:exam(?:ination)?\s+year|year\s+of\s+exam(?:ination)?|session)\s*[:\-–—]\s*((?:19|20)\d{2})\b/i,
  );
  if (explicit) return parseInt(explicit[1], 10);
  for (const line of headerLines) {
    if (!/(?:examination|exam|semester|session|paper)\b/i.test(line)) continue;
    const m = line.match(/\b((?:19|20)\d{2})\b/);
    if (m) return parseInt(m[1], 10);
  }
  const firstChunk = headerLines.slice(0, 20).join('\n');
  const loose = firstChunk.match(/\b((?:19|20)\d{2})\b/);
  if (loose) return parseInt(loose[1], 10);
  const fileYear = fileName.match(/(?:^|[^0-9])((?:19|20)\d{2})(?:[^0-9]|$)/);
  return fileYear ? parseInt(fileYear[1], 10) : null;
}

function detectSemester(headerLines: string[]): string {
  const header = headerLines.join('\n');
  const m = header.match(/semester\s*[:\-–—.]?\s*([IVXLC]+|\d+\s*(?:st|nd|rd|th)?)/i);
  const n = m ?? header.match(/\b([IVXLC]+|\d+\s*(?:st|nd|rd|th))\s+sem(?:ester)?\b/i);
  if (!n) return 'Semester not detected';
  const raw = n[1].trim();
  if (/^\d/.test(raw)) return `Semester ${parseInt(raw, 10)}`;
  return `Semester ${raw.toUpperCase()}`;
}

function detectExamTitle(headerLines: string[]): string {
  for (const line of headerLines) {
    if (/subject|course|paper\s*code/i.test(line)) continue;
    const m = line.match(
      /((?:end|mid)[- ]semester\s+examination|annual\s+examination|university\s+examination|supplementary\s+examination)/i,
    );
    if (m) return titleCase(m[1].replace(/[-]+/g, ' '));
  }
  return 'End Semester Examination';
}

export function parsePaperText(
  rawInput: string,
  fileName: string,
  fileType: string,
  paperIndex: number,
): Paper {
  const text = breakInlineQuestions(cleanOcrText(rawInput));
  const lines = text.split('\n').map((l) => l.replace(/\t/g, ' ').trimEnd());
  const headerLines = lines
    .slice(0, 30)
    .map((l) => cleanSpaces(l))
    .filter(Boolean);
  const paperId = `paper-${paperIndex + 1}`;

  let parsed = runParse(lines, 'numeric', paperId, fileName, {});
  if (parsed.questions.length < 2) {
    const letters = runParse(lines, 'letters', paperId, fileName, {});
    if (letters.questions.length > parsed.questions.length) parsed = letters;
  }
  parsed.questions = parsed.questions.filter((q) => !isUnreadableQuestion(q.text));
  for (const q of parsed.questions) {
    if (q.altText && isUnreadableQuestion(q.altText)) q.altText = undefined;
  }
  parsed.questions = mergeChoiceQuestions(parsed.questions);
  // Keywords must come from the whole question, not only its first line.
  // Many papers open each question with the same instruction, such as
  // "Read the following passage carefully:", and shared lead-in words alone
  // would make different questions look like one pattern.
  for (const q of parsed.questions) q.keywords = contentKeywords(q.text);
  fillMissingMarks(parsed.questions, parsed.sectionMeta, parseInstructionMarks(text));

  const year = detectYear(headerLines, fileName);
  for (const q of parsed.questions) q.year = year;

  const subjectLine = headerLines.find((l) =>
    /^\s*(?:subject(?:\s+name)?|paper\s+title|course\s+title)\s*[:\-–—]/i.test(l),
  );
  let subject = subjectLine
    ? cleanSubject(subjectLine.replace(/^\s*(?:subject(?:\s+name)?|paper\s+title|course\s+title)\s*[:\-–—]\s*/i, ''))
    : subjectFromHeader(headerLines) ?? subjectFromFileName(fileName);

  let paperCodeLine = headerLines.find((l) =>
    /^\s*(?:paper\s*code|course\s*code|subject\s*code|paper\s*no\.?|code)\s*[:\-–—]/i.test(l),
  );
  if (paperCodeLine) {
    paperCodeLine = paperCodeLine.replace(/^\s*[^:–—-]+[:\-–—]\s*/, '').trim();
  }
  let paperCode = paperCodeLine ? paperCodeLine.split(/\s+/)[0] : undefined;
  if (subjectLine) {
    const codeInSubject = subjectLine.match(/\(([A-Z]{2,5}[-\s]?\d{2,4}[A-Z]?)\)\s*$/i);
    if (codeInSubject && !paperCode) paperCode = codeInSubject[1].replace(/\s+/g, '-');
    if (codeInSubject) {
      subject = cleanSubject(subjectLine.replace(/^\s*[^:–—-]+[:\-–—]\s*/, '').replace(/\([^)]*\)\s*$/, ''));
    }
  }
  if (!paperCode) {
    const codeMatch = headerLines.join(' ').match(/\b([A-Z]{2,4}[- ]\d{3})\b/);
    if (codeMatch) paperCode = codeMatch[1].replace(/\s+/g, '-');
  }

  let university = 'University / Board not detected';
  for (const line of headerLines) {
    if (!/(?:university|institute|college|board|polytechnic|academy)/i.test(line)) continue;
    if (/subject|course|paper\s*code|instruction|question/i.test(line)) continue;
    const cleaned = cleanSpaces(
      line
        .replace(/^conducted\s+by\s+(?:the\s+)?/i, '')
        .replace(/\b(?:end|mid)[- ]semester.*$/i, '')
        .replace(/\b(?:annual|university)\s+examination.*$/i, '')
        .replace(/[|•].*$/, '')
        .replace(/^[\-–—\s]+|[\-–—\s]+$/g, ''),
    );
    if (cleaned.length >= 4) {
      university = cleaned.length > 85 ? `${cleaned.slice(0, 82).trim()}...` : cleaned;
      break;
    }
  }

  const sections = buildSections(parsed.questions, parsed.sectionMeta);
  const totalMarks = sections.reduce((sum, s) => sum + s.totalMarks, 0);
  const inferredMarks = parsed.questions.filter((q) => q.marksInferred).length;


  return {
    id: paperId,
    fileName,
    fileType,
    year,
    subject,
    university,
    semester: detectSemester(headerLines),
    paperCode,
    examTitle: detectExamTitle(headerLines),
    questions: parsed.questions,
    sections,
    totalMarks,
    unitTitles: parsed.unitTitles,
    extractionNote: inferredMarks
      ? `Marks were not detected for ${inferredMarks} of ${parsed.questions.length} questions. They were estimated; check the pattern and marks totals.`
      : undefined,
  };
}

/**
 * A paper with no usable marks cannot give a real section pattern or mark split.
 * Refuse it with a clear reason instead of inventing mark values.
 */
export function unmarkedPaperError(paper: Paper): string | null {
  if (paper.questions.length < 4) return null;
  const inferred = paper.questions.filter((q) => q.marksInferred).length;
  if (inferred <= paper.questions.length / 2) return null;
  return inferred === paper.questions.length
    ? `No question marks were found in this paper (0 of ${paper.questions.length} questions have marks). The section pattern and predicted paper need real marks, so this file was not used. Upload a version that prints the marks.`
    : `Most question marks are missing in this paper (${inferred} of ${paper.questions.length} questions have no marks). The section pattern and predicted paper need real marks, so this file was not used. Upload a version that prints the marks.`;
}
