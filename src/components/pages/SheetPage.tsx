import { Download, FileDown, Printer, ShieldCheck } from 'lucide-react';
import type { AnalysisResult, Priority } from '../../types';
import { PageHeader, cn } from '../ui';
import { downloadPdfFile, downloadTextFile, formatMinutes, safeFileStem } from '../../lib/export';
import { PRIORITY_LABEL as PRIORITY_SHORT, revisionSheetToPdf } from '../../lib/pdf';
import { daysUntil, formatExamDate, loadExamDate } from '../../lib/study';

const PRIORITY_ORDER: Record<Priority, number> = { red: 0, orange: 1, yellow: 2, green: 3 };

export function SheetPage({ analysis }: { analysis: AnalysisResult }) {
  const { meta, predictions, summary } = analysis;
  const examDate = loadExamDate();
  const daysLeft = examDate ? daysUntil(examDate) : null;

  const ranked = [...predictions].sort(
    (a, b) =>
      PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] ||
      b.priorityScore - a.priorityScore ||
      b.probability - a.probability,
  );
  // Keep the sheet to one or two printed pages: skip the low-priority tier first.
  const top = ranked.filter((p) => p.priority !== 'green').slice(0, 28);
  const shown = top.length ? top : ranked.slice(0, 28);

  const handlePrint = () => window.print();

  const handleDownload = () => {
    const stem = safeFileStem(`${meta.subject}_revision_sheet`);
    const lines: string[] = [];
    lines.push('PAPERMIND AI — REVISION SHEET');
    lines.push(`${meta.subject} — ${meta.university}`);
    lines.push(`${meta.semester}${meta.paperCode ? ` · ${meta.paperCode}` : ''} · Papers: ${meta.totalPapers} (${meta.dateRangeLabel})`);
    if (examDate) {
      lines.push(
        daysLeft !== null && daysLeft >= 0
          ? `Exam: ${formatExamDate(examDate)} (${daysLeft} day${daysLeft === 1 ? '' : 's'} left)`
          : `Exam date: ${formatExamDate(examDate)}`,
      );
    }
    lines.push(`Red items cover about ${summary.mustStudyMarks} marks. Red-item revision time: ${formatMinutes(summary.mustStudyMinutes)}.`);
    lines.push('');
    shown.forEach((p, i) => {
      lines.push(
        `[ ] ${String(i + 1).padStart(2, '0')}. ${p.text}\n     ${p.unit}${p.unitTitle ? ` — ${p.unitTitle}` : ''} · ${p.marks} mark${p.marks === 1 ? '' : 's'} · ${p.probability}% likely · ${PRIORITY_SHORT[p.priority]}`,
      );
    });
    lines.push('');
    lines.push('Predictions are estimates from your uploaded papers. Use this sheet as a revision guide.');
    downloadTextFile(`${stem}.txt`, lines.join('\n'));
  };

  const handleDownloadPdf = () => {
    const stem = safeFileStem(`${meta.subject}_revision_sheet`);
    downloadPdfFile(`${stem}.pdf`, revisionSheetToPdf(analysis, examDate, shown));
  };

  return (
    <div className="page sheet-page">
      <PageHeader
        part="Part 11"
        title="Revision sheet"
        description="One compact sheet of the questions to revise first. Print it and tick each item when you can answer it without notes."
        actions={
          <>
            <button type="button" className="btn btn-primary no-print" onClick={handleDownloadPdf}>
              <FileDown size={16} /> Download PDF
            </button>
            <button type="button" className="btn btn-secondary no-print" onClick={handleDownload}>
              <Download size={16} /> Download .txt
            </button>
            <button type="button" className="btn btn-secondary no-print" onClick={handlePrint}>
              <Printer size={16} /> Print revision sheet
            </button>
          </>
        }
      />

      <article className="revision-sheet" aria-label="Revision sheet">
        <header className="sheet-head">
          <div>
            <span className="sheet-eyebrow">Papermind AI · Revision sheet</span>
            <h2>{meta.subject}</h2>
            <p>
              {meta.university} · {meta.semester}
              {meta.paperCode ? ` · ${meta.paperCode}` : ''}
            </p>
          </div>
          <div className="sheet-facts">
            <div>
              <span>Papers used</span>
              <strong>
                {meta.totalPapers} ({meta.dateRangeLabel})
              </strong>
            </div>
            <div>
              <span>Red items cover</span>
              <strong>{summary.mustStudyMarks} marks</strong>
            </div>
            {examDate ? (
              <div>
                <span>{daysLeft !== null && daysLeft >= 0 ? 'Days to exam' : 'Exam date'}</span>
                <strong>
                  {daysLeft !== null && daysLeft >= 0
                    ? `${daysLeft} day${daysLeft === 1 ? '' : 's'} · ${formatExamDate(examDate)}`
                    : formatExamDate(examDate)}
                </strong>
              </div>
            ) : null}
          </div>
        </header>

        <p className="sheet-summary">
          Start with the red items. They cover about {summary.mustStudyMarks} marks in the predicted paper. Estimated
          time for all red items: {formatMinutes(summary.mustStudyMinutes)}. Tick each box when you can explain the
          topic without notes.
        </p>

        {shown.length ? (
          <div className="sheet-list">
            {shown.map((p, i) => (
              <div className={cn('sheet-row', `sheet-row-${p.priority}`)} key={p.id}>
                <span className="sheet-tick" aria-hidden="true" />
                <span className="sheet-rank">{String(i + 1).padStart(2, '0')}</span>
                <div className="sheet-copy">
                  <strong>{p.text}</strong>
                  <span>
                    {p.unit}
                    {p.unitTitle ? ` · ${p.unitTitle}` : ''} · {p.marks} mark{p.marks === 1 ? '' : 's'} ·{' '}
                    {p.probability}% likely
                  </span>
                </div>
                <span className={cn('sheet-priority', `sheet-priority-${p.priority}`)}>
                  {PRIORITY_SHORT[p.priority]}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted-note">No question patterns were found in these papers.</p>
        )}

        <footer className="sheet-foot">
          <ShieldCheck size={13} /> Predictions are estimates from your uploaded papers, not leaked exam questions.
          Use this sheet as a revision guide.
        </footer>
      </article>
    </div>
  );
}
