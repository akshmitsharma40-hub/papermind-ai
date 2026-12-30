import type { AnalysisResult, GeneratedPaper, Prediction, Priority } from '../types';
import { formatMinutes } from './export';
import { daysUntil, formatExamDate } from './study';

// Small built-in PDF writer. It uses the standard PDF fonts (Helvetica family),
// so no font files or extra libraries are needed. Text is encoded as WinAnsi.

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN_X = 56;
const MARGIN_TOP = 54;
const MARGIN_BOTTOM = 58;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const FOOTER_Y = 30;

type Align = 'left' | 'center';
type FontKey = 'F1' | 'F2' | 'F3';

export const PRIORITY_LABEL: Record<Priority, string> = {
  red: 'Must study',
  orange: 'High',
  yellow: 'Medium',
  green: 'Low',
};

// Helvetica character widths (1/1000 em) for printable ASCII, indexed from char code 32.
const HELVETICA_WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

// Unicode characters that WinAnsiEncoding can show but Latin-1 does not map directly.
const WIN_ANSI_EXTRA: Record<string, number> = {
  '\u20ac': 0x80,
  '\u201a': 0x82,
  '\u0192': 0x83,
  '\u201e': 0x84,
  '\u2026': 0x85,
  '\u2020': 0x86,
  '\u2021': 0x87,
  '\u02c6': 0x88,
  '\u2030': 0x89,
  '\u0160': 0x8a,
  '\u2039': 0x8b,
  '\u0152': 0x8c,
  '\u017d': 0x8e,
  '\u2018': 0x91,
  '\u2019': 0x92,
  '\u201c': 0x93,
  '\u201d': 0x94,
  '\u2022': 0x95,
  '\u2013': 0x96,
  '\u2014': 0x97,
  '\u02dc': 0x98,
  '\u2122': 0x99,
  '\u0161': 0x9a,
  '\u203a': 0x9b,
  '\u0153': 0x9c,
  '\u017e': 0x9e,
  '\u0178': 0x9f,
};

/** Turns text into one-byte WinAnsi characters. Unknown symbols become "?". */
function toWinAnsi(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 63;
    if (code >= 32 && code <= 126) {
      out += ch;
    } else if (code >= 160 && code <= 255) {
      out += String.fromCharCode(code);
    } else {
      out += String.fromCharCode(WIN_ANSI_EXTRA[ch] ?? 63);
    }
  }
  return out;
}

function escapePdfString(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function textWidth(text: string, size: number, bold: boolean): number {
  let sum = 0;
  for (const ch of toWinAnsi(text)) {
    const code = ch.charCodeAt(0);
    sum += code >= 32 && code <= 126 ? HELVETICA_WIDTHS[code - 32] : 556;
  }
  return (sum / 1000) * size * (bold ? 1.06 : 1);
}

/** Breaks text into lines that fit in maxWidth. Long words break by character. */
function wrapText(text: string, maxWidth: number, size: number, bold: boolean): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines.push('');
      continue;
    }
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (textWidth(candidate, size, bold) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) {
        lines.push(line);
        line = '';
      }
      if (textWidth(word, size, bold) <= maxWidth) {
        line = word;
        continue;
      }
      let chunk = '';
      for (const ch of word) {
        if (chunk && textWidth(chunk + ch, size, bold) > maxWidth) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      line = chunk;
    }
    if (line) lines.push(line);
  }
  return lines.length ? lines : [''];
}

interface ParaOptions {
  size?: number;
  bold?: boolean;
  italic?: boolean;
  align?: Align;
  indent?: number;
  gray?: number;
}

class PdfBuilder {
  private pages: string[][] = [[]];
  private y = PAGE_H - MARGIN_TOP;

  private ops(): string[] {
    return this.pages[this.pages.length - 1];
  }

  private newPage(): void {
    this.pages.push([]);
    this.y = PAGE_H - MARGIN_TOP;
  }

  private ensure(height: number): void {
    if (this.y - height < MARGIN_BOTTOM) this.newPage();
  }

  private draw(text: string, x: number, baseline: number, size: number, font: FontKey, gray: number): void {
    const literal = escapePdfString(toWinAnsi(text));
    this.ops().push(
      `BT /${font} ${size} Tf ${gray} g 1 0 0 1 ${x.toFixed(2)} ${baseline.toFixed(2)} Tm (${literal}) Tj ET`,
    );
  }

  spacer(height: number): void {
    this.y -= height;
  }

  rule(gapBefore = 8, gapAfter = 8): void {
    this.spacer(gapBefore);
    this.ensure(2);
    const lineY = this.y - 0.5;
    this.ops().push(
      `q 0.7 G 0.6 w ${MARGIN_X} ${lineY.toFixed(2)} m ${(PAGE_W - MARGIN_X).toFixed(2)} ${lineY.toFixed(2)} l S Q`,
    );
    this.y -= 1 + gapAfter;
  }

  paragraph(text: string, opts: ParaOptions = {}): void {
    const size = opts.size ?? 10;
    const bold = Boolean(opts.bold);
    const align = opts.align ?? 'left';
    const indent = opts.indent ?? 0;
    const lineHeight = size * 1.38;
    const maxWidth = CONTENT_W - indent;
    const font: FontKey = bold ? 'F2' : opts.italic ? 'F3' : 'F1';
    for (const line of wrapText(text, maxWidth, size, bold)) {
      this.ensure(lineHeight);
      const baseline = this.y - size;
      const width = textWidth(line, size, bold);
      const x =
        align === 'center'
          ? MARGIN_X + indent + (maxWidth - width) / 2
          : MARGIN_X + indent;
      this.draw(line, x, baseline, size, font, opts.gray ?? 0);
      this.y -= lineHeight;
    }
  }

  /** One line with a label on the left and a value on the right. */
  keyValueRow(left: string, right: string, size = 10): void {
    const lineHeight = size * 1.5;
    this.ensure(lineHeight);
    const baseline = this.y - size;
    this.draw(left, MARGIN_X, baseline, size, 'F1', 0);
    this.draw(right, PAGE_W - MARGIN_X - textWidth(right, size, false), baseline, size, 'F1', 0);
    this.y -= lineHeight;
  }

  /**
   * A numbered question with a hanging indent. The marks label sits at the right
   * edge of the first line. Pass an empty label for an OR alternative.
   */
  question(label: string, text: string, marks: string): void {
    const size = 9.8;
    const lineHeight = 13.6;
    const labelWidth = 30;
    const labelW = label ? Math.max(labelWidth, textWidth(`${label}  `, size, false)) : labelWidth;
    const marksWidth = marks ? textWidth(marks, size, false) + 12 : 0;
    const lines = wrapText(text, CONTENT_W - labelW - marksWidth, size, false);
    lines.forEach((line, i) => {
      this.ensure(lineHeight);
      const baseline = this.y - size;
      if (i === 0 && label) this.draw(label, MARGIN_X, baseline, size, 'F1', 0);
      this.draw(line, MARGIN_X + labelW, baseline, size, 'F1', 0);
      if (i === 0 && marks) {
        this.draw(marks, PAGE_W - MARGIN_X - textWidth(marks, size, false), baseline, size, 'F1', 0);
      }
      this.y -= lineHeight;
    });
  }

  /** A revision-sheet row with a tick box, rank, question text, and meta line. */
  checkItem(rank: string, text: string, meta: string, priority: string): void {
    const size = 9.8;
    const lineHeight = 13.4;
    const textX = MARGIN_X + 38;
    const lines = wrapText(text, CONTENT_W - 38, size, true);
    this.ensure(lineHeight * 2 + 14);
    const checkbox = 8;
    const boxY = this.y - size + 1.0;
    this.ops().push(
      `q 0.25 G 0.8 w ${MARGIN_X.toFixed(2)} ${boxY.toFixed(2)} ${checkbox} ${checkbox} re S Q`,
    );
    const firstBaseline = this.y - size;
    this.draw(rank, MARGIN_X + 15, firstBaseline, size, 'F2', 0.35);
    lines.forEach((line) => {
      this.ensure(lineHeight);
      this.draw(line, textX, this.y - size, size, 'F2', 0);
      this.y -= lineHeight;
    });
    // Meta line: unit, marks, chance, and priority.
    const metaSize = 8.5;
    const metaLine = meta;
    const priorityW = textWidth(priority, metaSize, true);
    const maxMeta = CONTENT_W - 38 - priorityW - 8;
    const metaWrapped = wrapText(metaLine, maxMeta, metaSize, false);
    metaWrapped.forEach((line, i) => {
      this.ensure(metaSize * 1.4);
      const baseline = this.y - metaSize;
      this.draw(line, MARGIN_X + 38, baseline, metaSize, 'F1', 0.35);
      if (i === 0) {
        this.draw(priority, PAGE_W - MARGIN_X - priorityW, baseline, metaSize, 'F2', 0.2);
      }
      this.y -= metaSize * 1.4;
    });
    this.spacer(6);
  }

  private addPageNumbers(): void {
    const total = this.pages.length;
    this.pages.forEach((ops, index) => {
      const label = `Page ${index + 1} of ${total}`;
      const size = 8.5;
      const x = (PAGE_W - textWidth(label, size, false)) / 2;
      const literal = escapePdfString(toWinAnsi(label));
      ops.push(`BT /F1 ${size} Tf 0.45 g 1 0 0 1 ${x.toFixed(2)} ${FOOTER_Y} Tm (${literal}) Tj ET`);
    });
  }

  toBytes(): Uint8Array {
    this.addPageNumbers();
    const objects: string[] = [];
    const kids = this.pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ');
    objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objects[2] = `<< /Type /Pages /Kids [${kids}] /Count ${this.pages.length} >>`;
    objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    objects[5] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>';
    this.pages.forEach((ops, i) => {
      const pageObj = 6 + i * 2;
      const contentObj = pageObj + 1;
      const content = ops.join('\n');
      objects[pageObj] =
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentObj} 0 R >>`;
      objects[contentObj] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
    });

    let out = `%PDF-1.4\n%${String.fromCharCode(0xe2, 0xe3, 0xcf, 0xd3)}\n`;
    const offsets: number[] = [];
    for (let i = 1; i < objects.length; i += 1) {
      offsets[i] = out.length;
      out += `${i} 0 obj\n${objects[i]}\nendobj\n`;
    }
    const xrefPos = out.length;
    out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
    for (let i = 1; i < objects.length; i += 1) {
      out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    out += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i += 1) bytes[i] = out.charCodeAt(i) & 0xff;
    return bytes;
  }
}

/** Builds a clean, printable PDF of a predicted or practice question paper. */
export function paperToPdf(paper: GeneratedPaper): Uint8Array {
  const pdf = new PdfBuilder();
  pdf.paragraph(paper.isPractice ? 'PRACTICE QUESTION PAPER — SET B' : 'PREDICTED QUESTION PAPER', {
    size: 9,
    bold: true,
    align: 'center',
    gray: 0.35,
  });
  pdf.spacer(4);
  pdf.paragraph(paper.institution, { size: 16, bold: true, align: 'center' });
  pdf.paragraph(paper.examTitle, { size: 11, align: 'center' });
  pdf.paragraph(
    `${paper.subject}${paper.paperCode ? ` (${paper.paperCode})` : ''} — ${paper.semester}`,
    { size: 11, align: 'center' },
  );
  pdf.spacer(8);
  pdf.keyValueRow(`Time: ${paper.timeAllowed}`, `Maximum Marks: ${paper.maxMarks}`);
  pdf.rule(4, 8);
  pdf.paragraph('General Instructions', { size: 10, bold: true });
  paper.instructions.forEach((instruction, i) => {
    pdf.paragraph(`${i + 1}. ${instruction}`, { size: 9.5, indent: 10 });
  });
  if (paper.notes?.length) {
    pdf.spacer(6);
    pdf.paragraph('IMPORTANT: THIS PAPER IS INCOMPLETE', { size: 10, bold: true });
    paper.notes.forEach((note) => pdf.paragraph(`- ${note}`, { size: 9.5, indent: 10 }));
  }
  paper.sections.forEach((section) => {
    pdf.spacer(10);
    pdf.rule(0, 8);
    pdf.paragraph(`SECTION ${section.label} — ${section.title}`, { size: 11, bold: true, align: 'center' });
    pdf.paragraph(`${section.patternLabel} = ${section.marksTotal} Marks`, {
      size: 9.5,
      align: 'center',
      gray: 0.35,
    });
    pdf.paragraph(section.instruction, { size: 9.5, italic: true, align: 'center', gray: 0.25 });
    pdf.spacer(4);
    section.questions.forEach((q) => {
      pdf.question(`Q${q.number}.`, q.text, `[${q.marks}]`);
      if (q.altText) {
        pdf.paragraph('OR', { size: 8.5, bold: true, align: 'center', gray: 0.4 });
        pdf.question('', q.altText, `[${q.marks}]`);
      }
      pdf.spacer(5);
    });
  });
  pdf.spacer(10);
  pdf.rule(0, 8);
  pdf.paragraph(`Maximum Marks: ${paper.maxMarks}`, { size: 10, bold: true });
  pdf.paragraph(paper.isPractice ? '— End of Practice Paper —' : '— End of Predicted Paper —', {
    size: 9.5,
    align: 'center',
    gray: 0.35,
  });
  pdf.spacer(4);
  pdf.paragraph(paper.footer, { size: 8.5, align: 'center', gray: 0.4 });
  return pdf.toBytes();
}

/** Builds a clean, printable PDF of the revision sheet. */
export function revisionSheetToPdf(
  analysis: Pick<AnalysisResult, 'meta' | 'summary'>,
  examDate: string,
  shown: Prediction[],
): Uint8Array {
  const { meta, summary } = analysis;
  const daysLeft = examDate ? daysUntil(examDate) : null;
  const pdf = new PdfBuilder();
  pdf.paragraph('PAPERMIND AI — REVISION SHEET', { size: 9, bold: true, gray: 0.35 });
  pdf.spacer(4);
  pdf.paragraph(meta.subject, { size: 18, bold: true });
  pdf.paragraph(
    `${meta.university} — ${meta.semester}${meta.paperCode ? ` — ${meta.paperCode}` : ''}`,
    { size: 10, gray: 0.25 },
  );
  pdf.spacer(6);
  pdf.paragraph(
    `Papers used: ${meta.totalPapers} (${meta.dateRangeLabel})    Red items cover: ${summary.mustStudyMarks} marks`,
    { size: 9.5 },
  );
  if (examDate) {
    pdf.paragraph(
      daysLeft !== null && daysLeft >= 0
        ? `Exam: ${formatExamDate(examDate)} (${daysLeft} day${daysLeft === 1 ? '' : 's'} left)`
        : `Exam date: ${formatExamDate(examDate)}`,
      { size: 9.5 },
    );
  }
  pdf.rule(8, 8);
  pdf.paragraph(
    `Start with the red items. They cover about ${summary.mustStudyMarks} marks in the predicted paper. ` +
      `Estimated time for all red items: ${formatMinutes(summary.mustStudyMinutes)}. ` +
      'Tick each box when you can explain the topic without notes.',
    { size: 9.8 },
  );
  pdf.spacer(8);
  if (!shown.length) {
    pdf.paragraph('No question patterns were found in these papers.', { size: 10, gray: 0.35 });
  }
  shown.forEach((p, i) => {
    const metaLine =
      `${p.unit}${p.unitTitle ? ` · ${p.unitTitle}` : ''} · ${p.marks} mark${p.marks === 1 ? '' : 's'} · ` +
      `${p.probability}% likely`;
    pdf.checkItem(String(i + 1).padStart(2, '0'), p.text, metaLine, PRIORITY_LABEL[p.priority]);
  });
  pdf.spacer(6);
  pdf.rule(0, 8);
  pdf.paragraph(
    'Predictions are estimates from your uploaded papers, not leaked exam questions. Use this sheet as a revision guide.',
    { size: 8.5, align: 'center', gray: 0.4 },
  );
  return pdf.toBytes();
}
