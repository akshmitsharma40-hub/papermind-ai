import { ArrowRight, CalendarClock, RotateCcw, TimerReset } from 'lucide-react';
import type { AnalysisResult } from '../../types';
import { EmptyState, PageHeader } from '../ui';
import { PredictionCard } from '../PredictionCard';

export function ComebackPage({ analysis }: { analysis: AnalysisResult }) {
  const { comeback, meta } = analysis;
  const longestGap = comeback.length ? Math.max(...comeback.map((p) => p.gapYears)) : 0;
  const avgProb = comeback.length
    ? Math.round(comeback.reduce((sum, p) => sum + p.probability, 0) / comeback.length)
    : 0;

  return (
    <div className="page">
      <PageHeader
        part="Part 6"
        title="Comeback questions"
        description="Repeated patterns that have skipped the latest papers. These are gap candidates that historically return after a break."
      />

      <section className="comeback-rule">
        <div className="comeback-rule-icon">
          <RotateCcw size={22} />
        </div>
        <div className="comeback-rule-copy">
          <span className="mini-eyebrow">Gap analysis</span>
          <h2>How a comeback is detected</h2>
          <p>
            A pattern enters this list only when it appeared in at least two papers, was not asked in the latest two
            papers, and the gap to the next exam is three years or more.
          </p>
        </div>
        <div className="comeback-rule-facts">
          <div>
            <strong>{comeback.length}</strong>
            <span>comeback patterns</span>
          </div>
          <div>
            <strong>{longestGap ? `${longestGap} yrs` : '—'}</strong>
            <span>longest gap</span>
          </div>
          <div>
            <strong>{avgProb ? `${avgProb}%` : '—'}</strong>
            <span>average probability</span>
          </div>
        </div>
      </section>

      {comeback.length ? (
        <div className="comeback-list">
          {comeback.map((p, i) => (
            <div className="comeback-item" key={p.id}>
              <div className="gap-track" aria-label={`Last asked in ${p.lastYear}, skipped ${p.gapYears - 1} exam cycles`}>
                <span className="gap-year past">
                  <CalendarClock size={14} />
                  Last asked {p.lastYear ?? 'earlier'}
                </span>
                <span className="gap-line">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="gap-skipped">
                  <TimerReset size={14} />
                  {p.gapYears - 1} exam cycle{p.gapYears - 1 === 1 ? '' : 's'} skipped
                </span>
                <span className="gap-line">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="gap-year next">
                  Next exam {meta.nextYear ?? 'soon'} <ArrowRight size={14} />
                </span>
              </div>
              <PredictionCard prediction={p} rank={i + 1} />
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          title="No strong comeback patterns right now"
          text="Every repeated question appeared in the latest two papers, or no repeated pattern has been away long enough. Add more years to make gap analysis stronger."
          icon={<RotateCcw size={24} />}
        />
      )}

      <p className="fine-print">
        Comeback probability uses the same frequency, recency, and unit-weight model as other predictions, plus a
        bonus for a return gap after a repeated history.
      </p>
    </div>
  );
}
