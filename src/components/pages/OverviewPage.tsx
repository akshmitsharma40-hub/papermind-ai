import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BookOpen,
  CalendarDays,
  ChartColumn,
  FileText,
  Layers3,
  ListChecks,
  Repeat2,
  School,
  ShieldCheck,
  Sparkles,
  Target,
} from 'lucide-react';
import type { AnalysisResult } from '../../types';
import type { TabId } from '../../lib/nav';
import {
  CategoryBadge,
  PageHeader,
  ProbabilityBar,
  ScoreDonut,
  UnitPill,
  cn,
} from '../ui';

export function OverviewPage({
  analysis,
  onNavigate,
}: {
  analysis: AnalysisResult;
  onNavigate: (tab: TabId) => void;
}) {
  const { meta, summary, paper, backtest, categories, sections } = analysis;
  const topPicks = [...categories.A, ...categories.B].slice(0, 5);
  const totalPatternMarks = sections.reduce((sum, s) => sum + s.totalMarks, 0) || paper.maxMarks || 1;
  const backtestValue = backtest.available ? backtest.marksHitRate : null;
  const warningFiles = analysis.extraction.files.filter((f) => f.status !== 'ok');

  return (
    <div className="page">
      <PageHeader
        part="Overview"
        title="Here is what your papers reveal."
        description={`A complete read on ${meta.subject}, built from ${meta.totalPapers} previous year paper${meta.totalPapers > 1 ? 's' : ''}. Start with the blueprint, then study the red items.`}
      />

      {warningFiles.length || analysis.extraction.warnings.length ? (
        <div className="notice notice-warn no-print">
          <strong>Some files need attention.</strong>{' '}
          {warningFiles.length
            ? `${warningFiles.length} file${warningFiles.length > 1 ? 's were' : ' was'} skipped or partly read.`
            : analysis.extraction.warnings.join(' ')}
        </div>
      ) : null}

      <section className="overview-hero">
        <div className="overview-hero-copy">
          <div className="hero-kicker">
            <Sparkles size={14} />
            {meta.nextYear ? `Next exam · ${meta.nextYear}` : 'Prediction workspace'}
          </div>
          <h2>{meta.subject}</h2>
          <div className="hero-meta">
            <span>
              <School size={15} /> {meta.university}
            </span>
            <span>
              <BookOpen size={15} /> {meta.semester}
              {meta.paperCode ? ` · ${meta.paperCode}` : ''}
            </span>
            <span>
              <CalendarDays size={15} /> {meta.dateRangeLabel}
            </span>
          </div>
          <p>
            {summary.repeatedPatterns} repeated patterns surfaced from {meta.totalQuestions} parsed questions.
            Your predicted paper keeps the original section pattern and adds internal choices where the source
            papers had them.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn btn-light" onClick={() => onNavigate('paper')}>
              <FileText size={17} />
              Open predicted paper
            </button>
            <button type="button" className="btn btn-ghost-light" onClick={() => onNavigate('priority')}>
              See study plan
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
        <div className="overview-hero-score">
          <ScoreDonut
            value={summary.averageTopProbability}
            size={132}
            stroke={10}
            color="#f4b860"
            label="top-5 average"
            onDark
          />
          <div className="hero-score-facts">
            <div>
              <span>Highest probability</span>
              <strong>{analysis.predictions[0]?.probability ?? 0}%</strong>
            </div>
            <div>
              <span>Red-priority marks</span>
              <strong>{summary.mustStudyMarks}</strong>
            </div>
            <div>
              <span>Pattern stability</span>
              <strong>{summary.patternStability}%</strong>
            </div>
          </div>
        </div>
      </section>

      <section className="kpi-grid" aria-label="Analysis summary">
        <div className="kpi-card">
          <div className="kpi-icon">
            <FileText size={19} />
          </div>
          <span className="kpi-label">Papers analyzed</span>
          <strong>{meta.totalPapers}</strong>
          <span className="kpi-sub">{meta.dateRangeLabel}</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon">
            <ListChecks size={19} />
          </div>
          <span className="kpi-label">Questions parsed</span>
          <strong>{meta.totalQuestions}</strong>
          <span className="kpi-sub">{sections.length} section patterns found</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon">
            <Target size={19} />
          </div>
          <span className="kpi-label">Very high probability</span>
          <strong>{summary.veryHighCount}</strong>
          <span className="kpi-sub">+ {summary.highCount} high-probability items</span>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon">
            <BadgeCheck size={19} />
          </div>
          <span className="kpi-label">Backtest marks hit</span>
          <strong>{backtestValue !== null ? `${backtestValue}%` : '—'}</strong>
          <span className="kpi-sub">
            {backtest.available ? `${backtest.testYear ?? 'Latest'} paper held out` : 'Needs 2+ papers'}
          </span>
        </div>
      </section>

      <section className="two-col wide-left">
        <div className="card">
          <div className="card-head">
            <div>
              <span className="mini-eyebrow">Paper blueprint</span>
              <h2>Structure at a glance</h2>
            </div>
            <button type="button" className="link-btn" onClick={() => onNavigate('pattern')}>
              Full pattern analysis <ArrowUpRight size={15} />
            </button>
          </div>
          <div className="blueprint-list">
            {sections.map((s) => {
              const share = Math.round((s.totalMarks / totalPatternMarks) * 100);
              return (
                <div className="blueprint-row" key={s.label}>
                  <span className="blueprint-letter">{s.label}</span>
                  <div className="blueprint-main">
                    <strong>{s.title}</strong>
                    <span>
                      {s.patternLabel} · {s.ruleLabel}
                    </span>
                  </div>
                  <div className="blueprint-bar">
                    <div className="mini-bar">
                      <span style={{ width: `${share}%` }} />
                    </div>
                    <span>{share}%</span>
                  </div>
                  <div className="blueprint-total">
                    <strong>{s.totalMarks}</strong>
                    <span>marks</span>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="blueprint-foot">
            <span>
              <ShieldCheck size={15} /> Total marks in predicted paper: <strong>{paper.maxMarks}</strong>
            </span>
            <span>
              <CalendarDays size={15} /> Internal choice:{' '}
              <strong>{sections.some((s) => s.internalChoice) ? 'Yes, where shown' : 'Not detected'}</strong>
            </span>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <span className="mini-eyebrow">Study first</span>
              <h2>Top must-study picks</h2>
            </div>
            <button type="button" className="link-btn" onClick={() => onNavigate('priority')}>
              All priorities <ArrowUpRight size={15} />
            </button>
          </div>
          {topPicks.length ? (
            <div className="pick-list">
              {topPicks.map((p, idx) => (
                <button
                  type="button"
                  className="pick-row"
                  key={p.id}
                  onClick={() => onNavigate('predictions')}
                >
                  <span className="pick-rank">{String(idx + 1).padStart(2, '0')}</span>
                  <span className="pick-copy">
                    <span className="pick-text">{p.text}</span>
                    <span className="pick-meta">
                      <UnitPill unit={p.unit} label={p.unitTitle} />
                      <span>{p.marks} marks</span>
                      <span>Seen in {p.papersCount} of {meta.totalPapers} papers</span>
                    </span>
                  </span>
                  <span className="pick-score">
                    <strong>{p.probability}%</strong>
                    <ProbabilityBar value={p.probability} category={p.category} />
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="muted-note">No repeated question reached the top tier yet. Upload more papers.</p>
          )}
        </div>
      </section>

      <section className="quick-grid">
        <button type="button" className="quick-card" onClick={() => onNavigate('pattern')}>
          <span className="quick-icon">
            <ChartColumn size={20} />
          </span>
          <span className="mini-eyebrow">Part 1</span>
          <strong>Pattern analysis</strong>
          <p>See the exact marks split, section rules, and year-by-year structure.</p>
          <span className="quick-stat">{sections.length} section patterns</span>
        </button>
        <button type="button" className="quick-card" onClick={() => onNavigate('repeated')}>
          <span className="quick-icon">
            <Repeat2 size={20} />
          </span>
          <span className="mini-eyebrow">Part 2</span>
          <strong>Repeated questions</strong>
          <p>Compare the wording of repeats, numerical changes, and concept rotations.</p>
          <span className="quick-stat">{summary.repeatedPatterns} repeating patterns</span>
        </button>
        <button type="button" className="quick-card" onClick={() => onNavigate('units')}>
          <span className="quick-icon">
            <Layers3 size={20} />
          </span>
          <span className="mini-eyebrow">Part 3</span>
          <strong>Unit-wise prediction</strong>
          <p>Find which units carry the most marks and the top questions inside each unit.</p>
          <span className="quick-stat">{analysis.units.length} units mapped</span>
        </button>
        <button type="button" className="quick-card" onClick={() => onNavigate('accuracy')}>
          <span className="quick-icon">
            <BadgeCheck size={20} />
          </span>
          <span className="mini-eyebrow">Part 8</span>
          <strong>Accuracy report</strong>
          <p>Review the held-out backtest and the limits behind every confidence score.</p>
          <span className="quick-stat">
            {backtest.available ? `${backtest.questionHitRate}% holdout question hit` : 'Backtest pending'}
          </span>
        </button>
      </section>

      <div className={cn('fine-print', 'no-print')}>
        <CategoryBadge category="A" long /> Predictions are weighted estimates from your uploaded papers, not leaked
        exam questions. Use the predicted paper as a structured revision tool.
      </div>
    </div>
  );
}
