import { Suspense, lazy } from 'react';
import { BookOpen, CalendarDays, FileText, ShieldCheck, School } from 'lucide-react';
import type { AnalysisResult } from '../../types';
import { PageHeader, YearChips, cn } from '../ui';

// The chart library is large, so it loads only when this page opens.
const MarksChart = lazy(() => import('../MarksChart'));

export function PatternPage({ analysis }: { analysis: AnalysisResult }) {
  const { meta, sections, marksDistribution, papers, extraction } = analysis;
  const totalPatternMarks = sections.reduce((sum, s) => sum + s.totalMarks, 0) || 1;
  const sortedPapers = [...papers].sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
  const choiceSections = sections.filter((s) => s.internalChoice).map((s) => `Section ${s.label}`);
  const attemptSections = sections.filter((s) => s.attemptAny);
  const avgQuestions = meta.totalPapers ? Math.round(meta.totalQuestions / meta.totalPapers) : 0;
  const avgMarks = meta.totalPapers ? Math.round(meta.totalMarks / meta.totalPapers) : 0;

  return (
    <div className="page">
      <PageHeader
        part="Part 1"
        title="Paper pattern analysis"
        description="The structure your university repeats: sections, question counts, marks per question, rules, and how marks are spread."
      />

      <section className="meta-strip">
        <div>
          <span>Subject</span>
          <strong>{meta.subject}</strong>
        </div>
        <div>
          <span>
            <School size={13} /> University / board
          </span>
          <strong>{meta.university}</strong>
        </div>
        <div>
          <span>
            <BookOpen size={13} /> Semester
          </span>
          <strong>
            {meta.semester}
            {meta.paperCode ? ` · ${meta.paperCode}` : ''}
          </strong>
        </div>
        <div>
          <span>
            <CalendarDays size={13} /> Years covered
          </span>
          <strong>{meta.dateRangeLabel}</strong>
        </div>
        <div>
          <span>
            <FileText size={13} /> Papers read
          </span>
          <strong>
            {meta.totalPapers} · {meta.totalQuestions} questions
          </strong>
        </div>
      </section>

      <section className="section-cards">
        {sections.map((s) => {
          const share = Math.round((s.totalMarks / totalPatternMarks) * 100);
          return (
            <article className="section-card" key={s.label}>
              <div className="section-card-head">
                <span className="section-letter">Section {s.label}</span>
                <span className="section-seen">
                  in {s.papersWithSection} of {meta.totalPapers} papers
                </span>
              </div>
              <h2>{s.title}</h2>
              <div className="section-pattern">
                <strong>
                  {s.marksMin !== s.marksMax
                    ? s.patternLabel.replace(/ Marks/g, '')
                    : `${s.questionCount} × ${s.marksEach}`}
                </strong>
                <span>marks</span>
              </div>
              <div className="section-total">
                <span>{s.totalMarks} marks</span>
                <span>{share}% of the paper</span>
              </div>
              <div className="mini-bar">
                <span style={{ width: `${share}%` }} />
              </div>
              <div className="section-rules">
                <span className={cn('rule-pill', s.attemptAny ? 'rule-choice' : '')}>
                  {s.attemptAny ? `Attempt any ${s.attemptAny} of ${s.questionCount}` : 'Answer all questions'}
                </span>
                <span className={cn('rule-pill', s.internalChoice ? 'rule-choice' : '')}>
                  {s.internalChoice
                    ? s.choiceQuestions
                      ? `Internal choice · ${s.choiceQuestions} of ${s.questionCount}`
                      : 'Internal choice'
                    : 'No internal choice'}
                </span>
                {s.marksMin !== s.marksMax ? (
                  <span className="rule-pill">
                    Marks range {s.marksMin}–{s.marksMax}
                  </span>
                ) : null}
              </div>
            </article>
          );
        })}
      </section>

      <section className="split-grid">
        <div className="card">
          <div className="card-head">
            <div>
              <span className="mini-eyebrow">Marks pattern</span>
              <h2>How many questions carry each mark value</h2>
            </div>
          </div>
          {marksDistribution.length ? (
            <div className="chart-box" aria-label="Bar chart of question count by marks">
              <Suspense fallback={<div className="chart-loading" aria-hidden="true" />}>
                <MarksChart data={marksDistribution} />
              </Suspense>
            </div>
          ) : (
            <p className="muted-note">No marks data was detected.</p>
          )}
          <div className="chart-legend">
            {marksDistribution.map((m) => (
              <span key={m.marks}>
                <strong>{m.marks} marks</strong> · {m.questions} questions ({m.share}%)
              </span>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <span className="mini-eyebrow">Pattern notes</span>
              <h2>What stays the same</h2>
            </div>
          </div>
          <div className="note-list">
            <div className="note-row">
              <span className="note-icon">
                <ShieldCheck size={17} />
              </span>
              <div>
                <strong>Section structure</strong>
                <p>
                  {sections.length} section pattern{sections.length === 1 ? '' : 's'} found across{' '}
                  {meta.totalPapers} papers. Same-label sections are merged and compared.
                </p>
              </div>
            </div>
            <div className="note-row">
              <span className="note-icon">
                <FileText size={17} />
              </span>
              <div>
                <strong>Average paper load</strong>
                <p>
                  About {avgQuestions} questions and {avgMarks} marks per paper. The predicted paper uses the most
                  common count and mark value for each section.
                </p>
              </div>
            </div>
            <div className="note-row">
              <span className="note-icon">
                <CalendarDays size={17} />
              </span>
              <div>
                <strong>Internal choice</strong>
                <p>
                  {choiceSections.length
                    ? `${choiceSections.join(', ')} carr${choiceSections.length === 1 ? 'ies' : 'y'} internal choice. The predicted paper keeps an OR option for those questions.`
                    : 'No internal choice was detected in the uploaded papers.'}
                </p>
              </div>
            </div>
            <div className="note-row">
              <span className="note-icon">
                <BookOpen size={17} />
              </span>
              <div>
                <strong>Attempt rules</strong>
                <p>
                  {attemptSections.length
                    ? attemptSections
                        .map((s) => `Section ${s.label}: attempt ${s.attemptAny} of ${s.questionCount}`)
                        .join(' · ')
                    : 'Every section asks you to answer all questions, except where an internal OR choice is shown.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <span className="mini-eyebrow">Year by year</span>
            <h2>Every uploaded paper at a glance</h2>
          </div>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Exam year</th>
                <th>Subject</th>
                <th>Section structure</th>
                <th>Questions</th>
                <th>Total marks</th>
                <th>File</th>
              </tr>
            </thead>
            <tbody>
              {sortedPapers.map((p) => (
                <tr key={p.id}>
                  <td>
                    <YearChips years={p.year !== null ? [p.year] : []} />
                  </td>
                  <td>
                    <strong>{p.subject}</strong>
                    {p.semester && !/not detected/i.test(p.semester) ? (
                      <span className="cell-sub">{p.semester}</span>
                    ) : null}
                  </td>
                  <td>
                    <div className="cell-pills">
                      {p.sections.map((s) => (
                        <span className="mini-pattern-pill" key={s.label}>
                          {s.marksMin !== s.marksMax
                            ? `${s.label}: ${s.questionCount} Q · ${s.totalMarks} M`
                            : `${s.label}: ${s.questionCount}×${s.marksEach}`}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>{p.questions.length}</td>
                  <td>
                    {p.questions.some((q) => q.marksInferred) ? (
                      <span title="Some marks were estimated because the paper did not print them.">
                        ≈ {p.totalMarks}
                      </span>
                    ) : (
                      p.totalMarks
                    )}
                  </td>
                  <td>
                    <span className="cell-file">
                      {p.fileName}
                      {p.extractionNote ? <em>{p.extractionNote}</em> : null}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <span className="mini-eyebrow">Sources read</span>
            <h2>File processing notes</h2>
          </div>
        </div>
        {extraction.files.length ? (
          <div className="source-list">
            {extraction.files.map((f, i) => (
              <div className="source-row" key={`${f.name}-${i}`}>
                <span className={cn('source-status', `status-${f.status}`)}>
                  {f.status === 'ok' ? 'Read' : f.status === 'partial' ? 'Partly read' : 'Not read'}
                </span>
                <strong>{f.name}</strong>
                <span>{f.note || (f.status === 'ok' ? 'Text extracted and questions parsed.' : '')}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted-note">File notes are not available for this saved analysis.</p>
        )}
        {extraction.warnings.length ? (
          <div className="notice notice-warn">
            {extraction.warnings.map((w, i) => (
              <div key={i}>{w}</div>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}
