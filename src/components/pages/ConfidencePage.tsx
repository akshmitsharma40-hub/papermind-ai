import { useState } from 'react';
import { ChevronDown, Gauge } from 'lucide-react';
import type { AnalysisResult, Category, Prediction } from '../../types';
import {
  CATEGORY_INFO,
  CategoryBadge,
  ConfidenceBadge,
  EmptyState,
  MarksBadge,
  PageHeader,
  RECURRENCE_LABELS,
  UnitPill,
  YearChips,
  cn,
} from '../ui';

type Filter = 'all' | Category | 'comeback';

const FACTORS: Array<{ key: keyof Prediction['factors']; label: string; hint: string }> = [
  { key: 'frequency', label: 'Frequency', hint: 'How often it appears' },
  { key: 'recency', label: 'Recency weight', hint: 'Share of recent-year weight covered' },
  { key: 'coverage', label: 'Year coverage', hint: 'Papers containing this pattern' },
  { key: 'consistency', label: 'Marks consistency', hint: 'Same mark value across appearances' },
  { key: 'unitImportance', label: 'Unit importance', hint: 'Weight of the unit in the paper' },
  { key: 'trend', label: 'Trend', hint: 'Recent pace versus older pace' },
  { key: 'gap', label: 'Return-gap boost', hint: 'Strength of a comeback gap' },
];

function factorTone(value: number, key: keyof Prediction['factors']): string {
  if (key === 'trend') return value >= 60 ? 'good' : value <= 40 ? 'low' : 'mid';
  if (value >= 70) return 'good';
  if (value >= 40) return 'mid';
  return 'low';
}

function ConfidenceRow({ prediction, rank }: { prediction: Prediction; rank: number }) {
  const [open, setOpen] = useState(false);
  const p = prediction;
  return (
    <article className={cn('confidence-row', `cat-${p.category.toLowerCase()}`, open && 'is-open')}>
      <div className="confidence-main">
        <div className="confidence-prob">
          <span className="confidence-rank">#{rank}</span>
          <strong>{p.probability}%</strong>
          <span className="confidence-level">{p.confidence}</span>
        </div>
        <div className="confidence-copy">
          <div className="pred-tags">
            <CategoryBadge category={p.category} long />
            <MarksBadge marks={p.marks} />
            <UnitPill unit={p.unit} label={p.unitTitle} />
            <span className="tag recurrence-tag">{RECURRENCE_LABELS[p.recurrenceType]}</span>
          </div>
          <h3>{p.text}</h3>
          <p className="confidence-reason">{p.reasons.slice(0, 3).join(' ')}</p>
          <div className="confidence-meta">
            <YearChips years={p.years} />
            <span>
              {p.count} appearance{p.count === 1 ? '' : 's'} · seen in {p.papersCount} paper
              {p.papersCount === 1 ? '' : 's'}
            </span>
            <ConfidenceBadge confidence={p.confidence} />
          </div>
        </div>
        <button
          type="button"
          className="btn btn-tiny"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <Gauge size={15} />
          {open ? 'Hide' : 'Score'} breakdown
          <ChevronDown size={15} className={open ? 'flip' : undefined} />
        </button>
      </div>
      {open ? (
        <div className="factor-panel">
          <div className="factor-grid">
            {FACTORS.map((f) => {
              const value = p.factors[f.key];
              return (
                <div className="factor-item" key={f.key}>
                  <div className="factor-head">
                    <span>{f.label}</span>
                    <strong>{value}</strong>
                  </div>
                  <div className={cn('mini-bar', `factor-${factorTone(value, f.key)}`)}>
                    <span style={{ width: `${Math.max(3, value)}%` }} />
                  </div>
                  <small>{f.hint}</small>
                </div>
              );
            })}
          </div>
          <p className="factor-note">
            Factor values are normalized to 0–100. The final probability comes from the time-decay appearance
            estimate plus small trend, freshness, gap, consistency, and unit adjustments. It is rounded and clamped
            to 28–98%.
          </p>
        </div>
      ) : null}
    </article>
  );
}

export function ConfidencePage({ analysis }: { analysis: AnalysisResult }) {
  const [filter, setFilter] = useState<Filter>('all');
  const rankById = new Map(analysis.predictions.map((p, i) => [p.id, i + 1]));
  const comebackIds = new Set(analysis.comeback.map((p) => p.id));
  const filters: Array<{ id: Filter; label: string; count: number }> = [
    { id: 'all', label: 'All predictions', count: analysis.predictions.length },
    { id: 'A', label: 'Very high', count: analysis.categories.A.length },
    { id: 'B', label: 'High', count: analysis.categories.B.length },
    { id: 'C', label: 'Moderate', count: analysis.categories.C.length },
    { id: 'D', label: 'Surprise', count: analysis.categories.D.length },
    { id: 'comeback', label: 'Comebacks', count: analysis.comeback.length },
  ];
  const filtered =
    filter === 'all'
      ? analysis.predictions
      : filter === 'comeback'
        ? analysis.predictions.filter((p) => comebackIds.has(p.id))
        : analysis.predictions.filter((p) => p.category === filter);

  return (
    <div className="page">
      <PageHeader
        part="Part 9"
        title="Confidence scores"
        description="Every prediction with its probability, confidence label, reason, and the factors behind the score."
      />

      <section className="confidence-legend">
        {(['A', 'B', 'C', 'D'] as Category[]).map((cat) => (
          <div className={cn('confidence-legend-card', `cat-${cat.toLowerCase()}`)} key={cat}>
            <div>
              <CategoryBadge category={cat} long />
              <strong>{CATEGORY_INFO[cat].range}</strong>
            </div>
            <p>{CATEGORY_INFO[cat].description}</p>
          </div>
        ))}
      </section>

      <div className="filter-row" role="tablist" aria-label="Filter confidence scores">
        {filters.map((f) => (
          <button
            type="button"
            key={f.id}
            role="tab"
            aria-selected={filter === f.id}
            className={cn('filter-pill', filter === f.id && 'active')}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
            <span>{f.count}</span>
          </button>
        ))}
      </div>

      {filtered.length ? (
        <div className="confidence-list">
          {filtered.map((p) => (
            <ConfidenceRow key={p.id} prediction={p} rank={rankById.get(p.id) ?? 0} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Gauge size={24} />}
          title="Nothing in this filter"
          text="There are no predictions for this confidence filter. Try another filter."
        />
      )}

      <p className="fine-print">
        Confidence labels: Very High = 85–100%, High = 70–84%, Moderate = 50–69%, Low = below 50%. Open “Score
        breakdown” on any row to see which factors pushed the probability up or down.
      </p>
    </div>
  );
}
