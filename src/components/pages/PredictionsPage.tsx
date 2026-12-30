import { useState } from 'react';
import { Download, Search, Target } from 'lucide-react';
import type { AnalysisResult, Category } from '../../types';
import { PageHeader, CATEGORY_INFO, cn } from '../ui';
import { PredictionCard } from '../PredictionCard';
import { predictionMatches } from '../../lib/search';
import { downloadCsvFile, predictionsToCsv, safeFileStem } from '../../lib/export';

const ORDER: Category[] = ['A', 'B', 'C', 'D'];
const PART_BY_CATEGORY: Record<Category, string> = {
  A: 'Part 4',
  B: 'Part 5',
  C: 'Extended',
  D: 'Extended',
};

export function PredictionsPage({ analysis }: { analysis: AnalysisResult }) {
  const [active, setActive] = useState<Category>('A');
  const [query, setQuery] = useState('');
  const allInTier = analysis.categories[active];
  const rankById = new Map(analysis.predictions.map((p, index) => [p.id, index + 1]));
  const searching = query.trim().length > 0;
  // A search looks at every tier, so a student does not have to guess the tier first.
  const list = searching ? analysis.predictions.filter((p) => predictionMatches(p, query)) : allInTier;
  const avg = allInTier.length
    ? Math.round(allInTier.reduce((sum, p) => sum + p.probability, 0) / allInTier.length)
    : 0;

  const handleExport = () => {
    const stem = safeFileStem(`${analysis.meta.subject}_predictions`);
    downloadCsvFile(`${stem}.csv`, predictionsToCsv(analysis.predictions));
  };

  return (
    <div className="page">
      <PageHeader
        part="Parts 4 & 5"
        title="Probability-ranked predictions"
        description="Questions are sorted by probability. Each score blends how often the question appeared, how recent it is, its marks, and the weight of its unit."
        actions={
          <button type="button" className="btn btn-secondary btn-small" onClick={handleExport}>
            <Download size={16} /> Export CSV
          </button>
        }
      />

      <div className="tier-tabs" role="tablist" aria-label="Probability categories">
        {ORDER.map((cat) => {
          const cInfo = CATEGORY_INFO[cat];
          const count = analysis.categories[cat].length;
          return (
            <button
              type="button"
              key={cat}
              role="tab"
              aria-selected={active === cat}
              className={cn('tier-tab', `cat-${cat.toLowerCase()}`, active === cat && 'active')}
              onClick={() => setActive(cat)}
            >
              <span className="tier-tab-top">
                <span className="tier-tab-name">{cInfo.label}</span>
                <span className="tier-tab-count">{count}</span>
              </span>
              <span className="tier-tab-bottom">
                <span>{cInfo.range}</span>
                <span>{PART_BY_CATEGORY[cat]}</span>
              </span>
            </button>
          );
        })}
      </div>

      <section className={cn('tier-intro', `cat-${active.toLowerCase()}`)}>
        <div className="tier-intro-icon">
          <Target size={20} />
        </div>
        <div>
          <span className="mini-eyebrow">
            {CATEGORY_INFO[active].label} · {CATEGORY_INFO[active].range}
          </span>
          <h2>
            {allInTier.length} question pattern{allInTier.length === 1 ? '' : 's'} in this tier
            {avg ? ` · ${avg}% average probability` : ''}
          </h2>
          <p>{CATEGORY_INFO[active].description}</p>
        </div>
      </section>

      <div className="search-row">
        <label className="search-box">
          <Search size={15} />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search all predictions by text, unit, year, or file"
            aria-label="Search all predictions"
          />
        </label>
        {searching ? (
          <span className="pill-note">
            {list.length} match{list.length === 1 ? '' : 'es'} across all tiers
          </span>
        ) : null}
      </div>

      {list.length ? (
        <div className="pred-list">
          {list.map((p, i) => (
            <PredictionCard key={p.id} prediction={p} rank={rankById.get(p.id) ?? i + 1} />
          ))}
        </div>
      ) : searching ? (
        <div className="empty-state">
          <div className="empty-icon">
            <Search size={24} />
          </div>
          <h3>No matching predictions</h3>
          <p>Search looks at every tier, including unit, year, and the original paper text. Try a shorter word.</p>
        </div>
      ) : (
        <div className="empty-state">
          <div className="empty-icon">
            <Target size={24} />
          </div>
          <h3>No questions in this tier</h3>
          <p>
            The predictor did not assign any question pattern to {CATEGORY_INFO[active].label.toLowerCase()}. Other
            tiers still have predictions.
          </p>
        </div>
      )}

      <p className="fine-print">
        Probability is a relative score from {analysis.meta.totalPapers} paper
        {analysis.meta.totalPapers === 1 ? '' : 's'}. It is not a guarantee that the question will appear.
      </p>
    </div>
  );
}
