import { useState } from 'react';
import { Check, ChevronDown, GitCompareArrows, History } from 'lucide-react';
import type { Prediction } from '../types';
import {
  CategoryBadge,
  ConfidenceBadge,
  MarksBadge,
  ProbabilityBar,
  RECURRENCE_LABELS,
  TypePill,
  UnitPill,
  YearChips,
  cn,
} from './ui';

export function PredictionCard({
  prediction,
  rank,
  allowVariants = true,
  className,
}: {
  prediction: Prediction;
  rank?: number;
  allowVariants?: boolean;
  className?: string;
}) {
  const [showVariants, setShowVariants] = useState(false);
  const p = prediction;
  return (
    <article className={cn('pred-card', `cat-${p.category.toLowerCase()}`, className)}>
      <div className="pred-top">
        <div className="pred-score-box">
          {rank ? <span className="pred-rank">#{rank}</span> : null}
          <strong>{p.probability}%</strong>
          <span>probability</span>
        </div>
        <div className="pred-main">
          <div className="pred-tags">
            <CategoryBadge category={p.category} long />
            <MarksBadge marks={p.marks} />
            <TypePill marks={p.marks} />
            <UnitPill unit={p.unit} label={p.unitTitle} />
            <span className="tag recurrence-tag">
              <GitCompareArrows size={12} />
              {RECURRENCE_LABELS[p.recurrenceType]}
            </span>
          </div>
          <h3 className="pred-question">{p.text}</h3>
          {p.altText && p.hasInternalChoice ? (
            <p className="pred-alt">
              <span>OR</span> {p.altText}
            </p>
          ) : null}
        </div>
        <div className="pred-confidence">
          <ConfidenceBadge confidence={p.confidence} />
        </div>
      </div>

      <ProbabilityBar value={p.probability} category={p.category} />

      <div className="pred-body">
        <div className="pred-reasons">
          {p.reasons.slice(0, 4).map((reason, i) => (
            <div key={i} className="reason-line">
              <Check size={14} strokeWidth={2.4} />
              <span>{reason}</span>
            </div>
          ))}
        </div>
        <div className="pred-facts">
          <div className="pred-fact">
            <History size={14} />
            <span>
              {p.count} appearance{p.count === 1 ? '' : 's'}
              {p.papersCount ? ` · ${p.papersCount} paper${p.papersCount === 1 ? '' : 's'}` : ''}
            </span>
          </div>
          <YearChips years={p.years} />
        </div>
      </div>

      {allowVariants && p.variants.length > 1 ? (
        <div className="pred-variants">
          <button
            type="button"
            className="link-btn"
            aria-expanded={showVariants}
            onClick={() => setShowVariants((v) => !v)}
          >
            {showVariants ? 'Hide' : 'See'} how it was worded in {p.variants.length} papers
            <ChevronDown size={15} className={showVariants ? 'flip' : undefined} />
          </button>
          {showVariants ? (
            <div className="variant-list">
              {p.variants.map((v, i) => (
                <div className="variant-row" key={`${v.questionId}-${i}`}>
                  <span className="variant-year">{v.year ?? 'Undated'}</span>
                  <div>
                    <p>{v.text}</p>
                    <span className="variant-meta">
                      Section {v.sectionLabel} · {v.marks} marks · {v.fileName}
                      {i === 0 ? ' · latest wording' : ''}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
