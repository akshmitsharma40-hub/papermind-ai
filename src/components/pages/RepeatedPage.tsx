import { useState } from 'react';
import {
  Binary,
  ChevronDown,
  GitCompareArrows,
  Layers3,
  RefreshCw,
  Repeat2,
  Search,
} from 'lucide-react';
import type { AnalysisResult, Prediction } from '../../types';
import { predictionMatches } from '../../lib/search';
import {
  CategoryBadge,
  EmptyState,
  MarksBadge,
  PageHeader,
  RECURRENCE_LABELS,
  UnitPill,
  YearChips,
  cn,
} from '../ui';

function RepeatedRow({ prediction, rank, totalPapers }: { prediction: Prediction; rank: number; totalPapers: number }) {
  const [open, setOpen] = useState(false);
  const p = prediction;
  const askedYears = new Set(p.years);
  const first = p.firstYear ?? p.years[0];
  const last = p.lastYear ?? p.years[p.years.length - 1];
  const span = first && last ? last - first : 0;
  const timelineYears = first && last ? Array.from({ length: span + 1 }, (_, i) => first + i) : p.years;

  return (
    <article className={cn('repeat-item', open && 'is-open', `cat-${p.category.toLowerCase()}`)}>
      <button
        type="button"
        className="repeat-summary"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="repeat-rank">{String(rank).padStart(2, '0')}</span>
        <span className="repeat-copy">
          <span className="pred-tags">
            <CategoryBadge category={p.category} />
            <MarksBadge marks={p.marks} />
            <UnitPill unit={p.unit} label={p.unitTitle} />
            <span className="tag recurrence-tag">{RECURRENCE_LABELS[p.recurrenceType]}</span>
          </span>
          <strong className="repeat-question">{p.text}</strong>
          <span className="repeat-meta">
            <YearChips years={p.years} />
            <span>
              {p.count} appearance{p.count === 1 ? '' : 's'} in {p.papersCount} of {totalPapers} papers
            </span>
          </span>
        </span>
        <span className="repeat-timeline" aria-label={`Seen in ${p.years.join(', ')}`}>
          {timelineYears.map((y) => (
            <span key={y} className={cn('timeline-dot', askedYears.has(y) && 'hit')} title={`${y}`}>
              <i />
              <em>{String(y).slice(2)}</em>
            </span>
          ))}
        </span>
        <span className="repeat-count">
          <strong>{p.papersCount}×</strong>
          <small>{p.probability}% likely</small>
        </span>
        <ChevronDown size={18} className={cn('repeat-chevron', open && 'flip')} />
      </button>
      {open ? (
        <div className="repeat-detail">
          <div className="repeat-detail-head">
            <span>Wording across papers</span>
            <span>{p.reasons[0]}</span>
          </div>
          <div className="variant-list">
            {p.variants.map((v, i) => (
              <div className="variant-row" key={`${v.questionId}-${i}`}>
                <span className="variant-year">{v.year ?? 'Undated'}</span>
                <div>
                  <p>{v.text}</p>
                  <span className="variant-meta">
                    Section {v.sectionLabel} · {v.marks} mark{v.marks === 1 ? '' : 's'} · {v.fileName}
                    {i === 0 ? ' · latest wording' : ''}
                  </span>
                  {v.altText ? <span className="variant-alt">OR option: {v.altText}</span> : null}
                </div>
              </div>
            ))}
          </div>
          <div className="repeat-why">
            {p.reasons.slice(1, 4).map((r, i) => (
              <span key={i}>{r}</span>
            ))}
          </div>
        </div>
      ) : null}
    </article>
  );
}

export function RepeatedPage({ analysis }: { analysis: AnalysisResult }) {
  const { summary, repeated, rotations, meta, papers } = analysis;
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;
  const filtered = searching ? repeated.filter((p) => predictionMatches(p, query)) : repeated;
  const visible = searching || showAll ? filtered : filtered.slice(0, 12);
  // Long-range report: matched questions with at least one appearance before 2020 and one after 2020.
  const crossEra = analysis.predictions
    .filter((p) => p.years.some((y) => y < 2020) && p.years.some((y) => y > 2020))
    .sort((a, b) => b.papersCount - a.papersCount || b.count - a.count || b.probability - a.probability);

  const modes = [
    {
      key: 'direct',
      icon: <Repeat2 size={18} />,
      label: 'Direct repetition',
      count: summary.directCount,
      text: 'Same question returns in almost the same words.',
    },
    {
      key: 'modified',
      icon: <GitCompareArrows size={18} />,
      label: 'Modified repetition',
      count: summary.modifiedCount,
      text: 'The wording changes, but the concept stays the same.',
    },
    {
      key: 'numerical',
      icon: <Binary size={18} />,
      label: 'Numerical variation',
      count: summary.numericalCount,
      text: 'Same problem type with fresh values or expressions.',
    },
    {
      key: 'rotation',
      icon: <RefreshCw size={18} />,
      label: 'Concept rotation',
      count: summary.rotationCount,
      text: 'Related topics take turns across exam years.',
    },
  ];

  return (
    <div className="page">
      <PageHeader
        part="Part 2"
        title="Most repeated questions"
        description="Every cluster of matching questions, with the exact wording from each paper. Open a row to see how the question changed over time."
      />

      <section className="repeat-overview">
        <div className="card repeat-stat-card">
          <span className="mini-eyebrow">Repeated patterns</span>
          <strong>{summary.repeatedPatterns}</strong>
          <p>
            of {summary.uniquePatterns} total question patterns appeared in two or more papers.
          </p>
        </div>
        <div className="card repeat-stat-card">
          <span className="mini-eyebrow">Repeat share</span>
          <strong>{summary.repeatQuestionShare}%</strong>
          <p>of all parsed questions belong to a repeated pattern.</p>
        </div>
        {modes.map((mode) => (
          <div className={cn('card', 'repeat-mode-card', `mode-${mode.key}`)} key={mode.key}>
            <div className="repeat-mode-head">
              <span className="repeat-mode-icon">{mode.icon}</span>
              <strong>{mode.count}</strong>
            </div>
            <span className="repeat-mode-label">{mode.label}</span>
            <p>{mode.text}</p>
          </div>
        ))}
      </section>

      <section className="section-head-row">
        <div>
          <span className="mini-eyebrow">Ranked by frequency</span>
          <h2>Repeated question clusters</h2>
        </div>
        <span className="pill-note">
          <Layers3 size={14} /> {repeated.length} clusters
        </span>
      </section>

      <div className="search-row">
        <label className="search-box">
          <Search size={15} />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search repeated questions, units, or years"
            aria-label="Search repeated questions"
          />
        </label>
        {searching ? (
          <span className="pill-note">
            {filtered.length} match{filtered.length === 1 ? '' : 'es'} for “{query.trim()}”
          </span>
        ) : null}
      </div>

      {visible.length ? (
        <>
          <div className="repeat-list">
            {visible.map((p, i) => (
              <RepeatedRow key={p.id} prediction={p} rank={i + 1} totalPapers={meta.totalPapers} />
            ))}
          </div>
          {!searching && filtered.length > 12 ? (
            <div className="center-action">
              <button type="button" className="btn btn-secondary" onClick={() => setShowAll((v) => !v)}>
                {showAll ? 'Show top 12 only' : `Show all ${filtered.length} repeated patterns`}
                <ChevronDown size={16} className={showAll ? 'flip' : undefined} />
              </button>
            </div>
          ) : null}
        </>
      ) : searching ? (
        <EmptyState
          title="No matching questions"
          text="No repeated question matches this search. Try a shorter word or check the spelling."
          icon={<Search size={24} />}
        />
      ) : (
        <EmptyState
          title="No repeated questions yet"
          text="Each question in the uploaded papers looks unique. Add more years to reveal repeats."
          icon={<Repeat2 size={24} />}
        />
      )}

      {rotations.length ? (
        <section className="rotation-section">
          <div className="section-head-row">
            <div>
              <span className="mini-eyebrow">Concept rotation</span>
              <h2>Related concepts that take turns</h2>
              <p className="section-sub">
                These questions are not duplicates, but they test neighbouring ideas and rarely appear in the same
                year. Prepare them as a pair.
              </p>
            </div>
          </div>
          <div className="rotation-grid">
            {rotations.map((r, i) => (
              <article className="rotation-card" key={i}>
                <div className="rotation-flow">
                  <div>
                    <YearChips years={r.yearsA} />
                    <p>{r.a}</p>
                  </div>
                  <span className="rotation-vs">
                    <RefreshCw size={16} />
                    or
                  </span>
                  <div>
                    <YearChips years={r.yearsB} />
                    <p>{r.b}</p>
                  </div>
                </div>
                <span className="rotation-note">
                  <UnitPill unit={r.unit} /> {r.note}
                </span>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {crossEra.length ? (
        <section className="card pre-post-card">
          <div className="card-head">
            <div>
              <span className="mini-eyebrow">Long-range repeats</span>
              <h2>Pre-2020 vs post-2020 repetition</h2>
            </div>
            <span className="pill-note">
              {crossEra.length} question{crossEra.length === 1 ? '' : 's'}
            </span>
          </div>
          <p className="card-intro">
            These questions appeared in an uploaded paper before 2020 and again in one after 2020. Only pairs that
            pass the wording check are listed, so related ideas are not counted as exact repeats.
          </p>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Question</th>
                  <th>First year</th>
                  <th>Latest year</th>
                  <th>Verified repeats</th>
                  <th>Wording match</th>
                  <th>Marks</th>
                  <th>Unit</th>
                </tr>
              </thead>
              <tbody>
                {crossEra.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.text}</strong>
                    </td>
                    <td>{p.firstYear ?? '—'}</td>
                    <td>{p.lastYear ?? '—'}</td>
                    <td>
                      {p.papersCount} paper{p.papersCount === 1 ? '' : 's'}
                    </td>
                    <td>
                      {p.recurrenceType === 'Direct repetition'
                        ? 'Exact wording'
                        : p.recurrenceType === 'Numerical variation'
                          ? 'Same problem, new values'
                          : 'Reworded'}
                    </td>
                    <td>{p.marks}</td>
                    <td>{p.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="fine-print">
            Verified repeats count the uploaded papers that contain this question. Years come only from the uploaded
            papers.
          </p>
        </section>
      ) : null}

      <p className="fine-print">
        Across {papers.length} paper{papers.length === 1 ? '' : 's'} ({meta.dateRangeLabel}), matching combines content
        words, shared concepts, and mark value. Exam verbs such as “explain” and “define” do not count toward a match.
      </p>
    </div>
  );
}
