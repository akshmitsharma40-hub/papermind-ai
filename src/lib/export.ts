import type { GeneratedPaper, Prediction } from '../types';

export function paperToText(paper: GeneratedPaper): string {
  const lines: string[] = [];
  lines.push(paper.isPractice ? 'PRACTICE QUESTION PAPER — SET B' : 'PREDICTED QUESTION PAPER');
  lines.push(paper.institution);
  lines.push(`${paper.subject}${paper.paperCode ? ` (${paper.paperCode})` : ''} — ${paper.semester}`);
  lines.push(paper.examTitle);
  lines.push(`Time: ${paper.timeAllowed}    Maximum Marks: ${paper.maxMarks}`);
  lines.push('');
  lines.push('General Instructions:');
  paper.instructions.forEach((instruction, i) => lines.push(`${i + 1}. ${instruction}`));
  lines.push('');
  if (paper.notes?.length) {
    lines.push('IMPORTANT: THIS PAPER IS INCOMPLETE');
    paper.notes.forEach((note) => lines.push(`- ${note}`));
    lines.push('');
  }
  paper.sections.forEach((section) => {
    lines.push('='.repeat(64));
    lines.push(`SECTION ${section.label} — ${section.title}`);
    lines.push(`${section.patternLabel}  |  ${section.instruction}`);
    lines.push('='.repeat(64));
    lines.push('');
    section.questions.forEach((q) => {
      lines.push(`Q${q.number}. ${q.text}  [${q.marks}]`);
      if (q.altText) {
        lines.push('      OR');
        lines.push(`      ${q.altText}  [${q.marks}]`);
      }
      lines.push('');
    });
  });
  lines.push(`Maximum Marks: ${paper.maxMarks}`);
  lines.push('');
  lines.push(paper.isPractice ? '— End of Practice Paper —' : '— End of Predicted Paper —');
  lines.push('');
  lines.push(paper.footer);
  return lines.join('\n');
}

export function downloadTextFile(fileName: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  triggerDownload(fileName, blob);
}

export function downloadPdfFile(fileName: string, data: Uint8Array): void {
  const buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  const blob = new Blob([buffer], { type: 'application/pdf' });
  triggerDownload(fileName, blob);
}

export function downloadJsonFile(fileName: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  triggerDownload(fileName, blob);
}

/** Quotes a CSV cell and stops spreadsheet apps from reading it as a formula. */
function csvCell(value: string | number): string {
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Every prediction as CSV. The byte-order mark lets Excel show the text correctly. */
export function predictionsToCsv(predictions: Prediction[]): string {
  const header = [
    'Rank',
    'Question',
    'Probability %',
    'Tier',
    'Confidence',
    'Marks',
    'Unit',
    'Unit title',
    'Years seen',
    'Appearances',
    'Papers',
    'Recurrence',
    'Reasons',
  ];
  const rows = predictions.map((p, index) =>
    [
      index + 1,
      p.text,
      p.probability,
      p.category,
      p.confidence,
      p.marks,
      p.unit,
      p.unitTitle,
      p.years.join(' '),
      p.count,
      p.papersCount,
      p.recurrenceType,
      p.reasons.join(' '),
    ]
      .map(csvCell)
      .join(','),
  );
  return `\uFEFF${[header.join(','), ...rows].join('\r\n')}`;
}

export function downloadCsvFile(fileName: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  triggerDownload(fileName, blob);
}

function triggerDownload(fileName: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function safeFileStem(input: string): string {
  return (
    input
      .replace(/[^a-z0-9]+/gi, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'predicted_paper'
  );
}

export function formatMinutes(minutes: number): string {
  if (!minutes) return '0 min';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  if (!m) return `${h} hr`;
  return `${h} hr ${m} min`;
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
}
