import { ArrowUpRight, Layers3, Target } from 'lucide-react';
import type { AnalysisResult } from '../../types';
import {
  CategoryBadge,
  EmptyState,
  MarksBadge,
  PageHeader,
  ProbabilityBar,
  cn,
} from '../ui';

export function UnitsPage({ analysis }: { analysis: AnalysisResult }) {
  const { units, meta } = analysis;
  const sortedByWeight = [...units].sort(
    (a, b) => b.weightedMarks - a.weightedMarks || b.importanceScore - a.importanceScore,
  );
  const maxWeight = Math.max(1, ...units.map((u) => u.weightedMarks));

  return (
    <div className="page">
      <PageHeader
        part="Part 3"
        title="Unit-wise prediction"
        description="Which units carry the most marks, how often each appears, and the top predicted questions inside each unit."
      />

      {!units.length ? (
        <EmptyState
          title="No units to show"
          text="No questions were available to map into units."
          icon={<Layers3 size={24} />}
        />
      ) : (
        <>
          <section className="two-col unit-layout">
            <div className="card unit-weight-card">
              <div className="card-head">
                <div>
                  <span className="mini-eyebrow">Weighted marks</span>
                  <h2>Where the marks live</h2>
                </div>
                <span className="pill-note">
                  <Target size={14} /> Recency weighted
                </span>
              </div>
              <p className="card-intro">
                Each unit gets a weighted mark score. Recent papers count more, so a unit asked often in the latest
                papers ranks higher.
              </p>
              <div className="unit-weight-list">
                {sortedByWeight.map((u) => (
                  <div className="unit-weight-row" key={u.unit}>
                    <div className="unit-weight-label">
                      <span className={cn('unit-dot', `unit-c${u.colorIndex % 5}`)} />
                      <div>
                        <strong>{u.unit}</strong>
                        <span>{u.label}</span>
                      </div>
                    </div>
                    <div className="unit-weight-bar-wrap">
                      <div className="unit-weight-bar">
                        <span
                          className={cn('unit-fill', `unit-bg-c${u.colorIndex % 5}`)}
                          style={{ width: `${Math.max(4, Math.round((u.weightedMarks / maxWeight) * 100))}%` }}
                        />
                      </div>
                      <span className="unit-weight-meta">
                        {u.marksShare}% share · {u.weightedMarks} weighted marks
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="unit-weight-foot">
                <span>
                  <strong>{units.length}</strong> units mapped across {meta.totalQuestions} questions
                </span>
                <span>
                  Total weighted marks: <strong>{units.reduce((sum, u) => sum + u.weightedMarks, 0)}</strong>
                </span>
              </div>
            </div>

            <div className="unit-summary-panel">
              <div className="card unit-summary-card">
                <span className="mini-eyebrow">Quick read</span>
                <h2>What to revise first</h2>
                <p>
                  {sortedByWeight[0]?.label} ({sortedByWeight[0]?.unit}) has the highest weighted score, with{' '}
                  {sortedByWeight[0]?.weightedMarks} recency-weighted marks across your papers.
                </p>
                <div className="unit-summary-list">
                  {sortedByWeight.slice(0, 3).map((u, i) => (
                    <div key={u.unit}>
                      <span className={cn('summary-rank', `unit-c${u.colorIndex % 5}`)}>{i + 1}</span>
                      <div>
                        <strong>
                          {u.unit} · {u.label}
                        </strong>
                        <span>
                          {u.marksShare}% of weighted marks · {u.predicted.length} predicted pattern
                          {u.predicted.length === 1 ? '' : 's'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="card unit-summary-card tip">
                <div className="tip-icon">
                  <ArrowUpRight size={17} />
                </div>
                <div>
                  <strong>How to read expected marks</strong>
                  <p>
                    Weighted marks give recent papers more say. The range shows the lowest and highest marks this
                    unit carried in any one uploaded paper.
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section className="section-head-row">
            <div>
              <span className="mini-eyebrow">Unit cards</span>
              <h2>Top predicted questions in each unit</h2>
            </div>
            <span className="pill-note">Sorted by unit number</span>
          </section>

          <div className="unit-grid">
            {units.map((u) => {
              const top = u.predicted.slice(0, 4);
              const rangeText =
                u.expectedMarksMin || u.expectedMarksMax
                  ? `${u.expectedMarksMin}–${u.expectedMarksMax} marks seen across papers`
                  : 'No marks history';
              return (
                <article className={cn('unit-card', `unit-card-c${u.colorIndex % 5}`)} key={u.unit}>
                  <div className="unit-card-head">
                    <span className="unit-number">{u.unit.replace('Unit ', '')}</span>
                    <div className="unit-card-title">
                      <span className="mini-eyebrow">{u.unit}</span>
                      <h3>{u.label}</h3>
                    </div>
                    <span className="unit-score">
                      <strong>{u.importanceScore}</strong>
                      <span>weight score</span>
                    </span>
                  </div>
                  <div className="unit-facts">
                    <div>
                      <span>Weighted marks</span>
                      <strong>{u.weightedMarks}</strong>
                    </div>
                    <div>
                      <span>Share of paper</span>
                      <strong>{u.marksShare}%</strong>
                    </div>
                    <div>
                      <span>Predicted patterns</span>
                      <strong>{u.predicted.length}</strong>
                    </div>
                  </div>
                  <div className="unit-range">
                    <div className="mini-bar">
                      <span
                        className={cn('unit-fill', `unit-bg-c${u.colorIndex % 5}`)}
                        style={{ width: `${Math.max(6, u.importanceScore)}%` }}
                      />
                    </div>
                    <span>{rangeText}</span>
                  </div>

                  <div className="unit-topics">
                    {u.keywords.slice(0, 5).map((k) => (
                      <span className="topic-chip" key={k}>
                        {k}
                      </span>
                    ))}
                  </div>

                  {top.length ? (
                    <div className="unit-pred-list">
                      {top.map((p) => (
                        <div className="unit-pred-row" key={p.id}>
                          <div className="unit-pred-top">
                            <span className="unit-pred-prob">{p.probability}%</span>
                            <CategoryBadge category={p.category} />
                            <MarksBadge marks={p.marks} />
                          </div>
                          <p>{p.text}</p>
                          <ProbabilityBar value={p.probability} category={p.category} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="muted-note">No predicted questions were assigned to this unit.</p>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
