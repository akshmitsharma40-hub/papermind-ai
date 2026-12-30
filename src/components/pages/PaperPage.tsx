import { useState } from 'react';
import { BookOpenCheck, Clock, Download, FileDown, FileText, ListChecks, Printer, ShieldCheck } from 'lucide-react';
import type { AnalysisResult, Category } from '../../types';
import { PageHeader, cn } from '../ui';
import { downloadPdfFile, downloadTextFile, formatDate, paperToText, safeFileStem } from '../../lib/export';
import { validateGeneratedPaper } from '../../lib/analyze';
import { paperToPdf } from '../../lib/pdf';

const CATS: Category[] = ['A', 'B', 'C', 'D'];

export function PaperPage({ analysis }: { analysis: AnalysisResult }) {
  const { paper, practicePaper, meta, papers } = analysis;
  const [variant, setVariant] = useState<'predicted' | 'practice'>('predicted');
  const activePaper = variant === 'practice' && practicePaper ? practicePaper : paper;
  const flat = activePaper.sections.flatMap((s) => s.questions);
  const mix = CATS.map((cat) => ({
    cat,
    count: flat.filter((q) => q.category === cat).length,
  }));
  const choiceCount = activePaper.sections.reduce(
    (sum, s) => sum + s.questions.filter((q) => Boolean(q.altText)).length,
    0,
  );
  const validation = validateGeneratedPaper(activePaper, analysis.sections);

  const fileStem = () => {
    const suffix = activePaper.isPractice ? 'practice_paper' : 'paper';
    return safeFileStem(`${meta.subject}_${activePaper.predictedYear ?? 'predicted'}_${suffix}`);
  };

  const handleDownload = () => {
    downloadTextFile(`${fileStem()}.txt`, paperToText(activePaper));
  };

  const handleDownloadPdf = () => {
    downloadPdfFile(`${fileStem()}.pdf`, paperToPdf(activePaper));
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="page paper-page">
      <PageHeader
        part="Part 7"
        title="Predicted question paper"
        description="Built on the original section pattern, marks split, difficulty mix, and internal-choice structure. A pattern check lists which parts match and which parts are short."
        actions={
          <>
            <button type="button" className="btn btn-primary" onClick={handleDownloadPdf}>
              <FileDown size={16} /> Download PDF
            </button>
            <button type="button" className="btn btn-secondary" onClick={handleDownload}>
              <Download size={16} /> Download .txt
            </button>
            <button type="button" className="btn btn-secondary" onClick={handlePrint}>
              <Printer size={16} /> Print
            </button>
          </>
        }
      />

      {practicePaper && practicePaper.sections.some((s) => s.questions.length > 0) ? (
        <div className="paper-switch no-print" role="tablist" aria-label="Choose paper set">
          <button
            type="button"
            role="tab"
            aria-selected={variant === 'predicted'}
            className={cn('paper-switch-btn', variant === 'predicted' && 'active')}
            onClick={() => setVariant('predicted')}
          >
            <strong>Set A · Predicted paper</strong>
            <span>The most likely questions, ranked by probability.</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={variant === 'practice'}
            className={cn('paper-switch-btn', variant === 'practice' && 'active')}
            onClick={() => setVariant('practice')}
          >
            <strong>Set B · Practice paper</strong>
            <span>The next-ranked questions. Use it as a mock test.</span>
          </button>
        </div>
      ) : null}

      {!activePaper.sections.length ? (
        <div className="empty-state">
          <div className="empty-icon">
            <FileText size={24} />
          </div>
          <h3>No paper could be generated</h3>
          <p>The uploaded papers did not contain enough section data to build a paper.</p>
        </div>
      ) : (
        <div className="paper-layout">
          <div className="paper-wrap">
            <article className="paper-sheet" aria-label={activePaper.isPractice ? 'Practice question paper' : 'Predicted question paper'}>
              <header className="paper-head">
                <span className="paper-predicted-label">
                  {activePaper.isPractice ? 'Practice Question Paper · Set B' : 'Predicted Question Paper'}
                </span>
                <h2 className="paper-institution">{activePaper.institution}</h2>
                <p className="paper-exam">{activePaper.examTitle}</p>
                <p className="paper-subject">
                  {activePaper.subject}
                  {activePaper.paperCode ? ` (${activePaper.paperCode})` : ''}
                </p>
                <p className="paper-semester">{activePaper.semester}</p>
                <div className="paper-meta-row">
                  <span>
                    <strong>Time:</strong> {activePaper.timeAllowed}
                  </span>
                  <span>
                    <strong>Maximum Marks:</strong> {activePaper.maxMarks}
                  </span>
                </div>
              </header>

              <section className="paper-instructions">
                <h3>General Instructions</h3>
                <ol>
                  {activePaper.instructions.map((instruction, i) => (
                    <li key={i}>{instruction}</li>
                  ))}
                </ol>
              </section>

              {activePaper.notes?.length ? (
                <section className="paper-instructions paper-incomplete-note">
                  <h3>Important: this paper is incomplete</h3>
                  <ul>
                    {activePaper.notes.map((note, i) => (
                      <li key={i}>{note}</li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {activePaper.sections.map((section) => (
                <section className="paper-section" key={section.label}>
                  <div className="paper-section-head">
                    <span className="paper-section-rule" />
                    <div>
                      <h3>
                        SECTION {section.label} — {section.title}
                      </h3>
                      <p>
                        {section.patternLabel} = {section.marksTotal} Marks
                      </p>
                    </div>
                    <span className="paper-section-rule" />
                  </div>
                  <p className="paper-section-instruction">{section.instruction}</p>
                  <div className="paper-questions">
                    {section.questions.map((q) => (
                      <div className="paper-question" key={q.number}>
                        <div className="paper-q-row">
                          <span className="paper-q-no">Q{q.number}.</span>
                          <p>{q.text}</p>
                          <span className="paper-q-marks">[{q.marks}]</span>
                        </div>
                        {q.altText ? (
                          <>
                            <div className="paper-or">
                              <span>OR</span>
                            </div>
                            <div className="paper-q-row paper-q-alt">
                              <span className="paper-q-no" />
                              <p>{q.altText}</p>
                              <span className="paper-q-marks">[{q.marks}]</span>
                            </div>
                          </>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </section>
              ))}

              <footer className="paper-footer">
                <span>{activePaper.isPractice ? '— End of Practice Paper —' : '— End of Predicted Paper —'}</span>
                <p>{activePaper.footer}</p>
              </footer>
            </article>

            <p className="paper-below-note no-print">
              <ShieldCheck size={15} /> Download PDF saves this paper as a ready A4 file. Print opens your browser
              print dialog if you want to print on paper.
            </p>
          </div>

          <aside className="paper-aside no-print">
            <div className="card aside-card">
              <span className="mini-eyebrow">Exam paper facts</span>
              <h2>At a glance</h2>
              <div className="aside-facts">
                <div>
                  <span>
                    <Clock size={14} /> Time allowed
                  </span>
                  <strong>{activePaper.timeAllowed}</strong>
                </div>
                <div>
                  <span>
                    <ListChecks size={14} /> Questions
                  </span>
                  <strong>{flat.length}</strong>
                </div>
                <div>
                  <span>
                    <FileText size={14} /> Maximum marks
                  </span>
                  <strong>{activePaper.maxMarks}</strong>
                </div>
                <div>
                  <span>
                    <BookOpenCheck size={14} /> Difficulty
                  </span>
                  <strong>{activePaper.difficulty}</strong>
                </div>
                <div>
                  <span>
                    <ShieldCheck size={14} /> Internal choices
                  </span>
                  <strong>{choiceCount || 'None'}</strong>
                </div>
              </div>
            </div>

            <div className="card aside-card">
              <span className="mini-eyebrow">Pattern check</span>
              <h2>{validation.ok ? 'Matches the detected pattern' : 'Does not fully match the pattern'}</h2>
              <ul className="check-list">
                {validation.checks.map((check) => (
                  <li key={check.label} className={cn('check-row', check.ok ? 'is-ok' : 'is-bad')}>
                    <span className="check-mark" aria-hidden="true">
                      {check.ok ? '✓' : '!'}
                    </span>
                    <div>
                      <strong>{check.label}</strong>
                      <span>{check.detail}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="card aside-card">
              <span className="mini-eyebrow">Prediction mix</span>
              <h2>Question confidence in this paper</h2>
              <div className="aside-mix">
                {mix.map(({ cat, count }) => (
                  <div key={cat} className={cn('aside-mix-row', `cat-${cat.toLowerCase()}`)}>
                    <span className="aside-mix-dot" />
                    <span>Category {cat}</span>
                    <strong>
                      {count} question{count === 1 ? '' : 's'}
                    </strong>
                  </div>
                ))}
              </div>
              <p className="aside-small">Alternatives are included in the paper but not in the count above.</p>
            </div>

            <div className="card aside-card">
              <span className="mini-eyebrow">Built from</span>
              <h2>
                {papers.length} previous paper{papers.length === 1 ? '' : 's'}
              </h2>
              <div className="aside-source-list">
                {[...papers]
                  .sort((a, b) => (b.year ?? 0) - (a.year ?? 0))
                  .map((p) => (
                    <div key={p.id}>
                      <span>{p.year ?? 'Undated'}</span>
                      <strong>
                        {p.questions.length} questions · {p.totalMarks} marks
                      </strong>
                    </div>
                  ))}
              </div>
              <p className="aside-small">Generated {formatDate(activePaper.generatedAt)}</p>
            </div>

            <div className="card aside-card aside-tips">
              <span className="mini-eyebrow">Use it well</span>
              <h2>Turn this into a mock test</h2>
              <ol>
                <li>Sit with a timer and no notes.</li>
                <li>Attempt one option from each internal choice.</li>
                <li>Mark your answers and revisit red-priority items first.</li>
                <li>Use Set A and Set B as two separate mock tests.</li>
              </ol>
              <button type="button" className="btn btn-primary btn-block" onClick={handleDownloadPdf}>
                <FileDown size={16} /> Download PDF
              </button>
              <button type="button" className="btn btn-secondary btn-block" onClick={handlePrint}>
                <Printer size={16} /> Print
              </button>
              <button type="button" className="btn btn-secondary btn-block" onClick={handleDownload}>
                <Download size={16} /> Download as text
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
