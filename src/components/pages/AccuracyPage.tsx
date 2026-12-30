import { CircleAlert, FlaskConical, Info } from 'lucide-react';
import type { AnalysisResult } from '../../types';
import { PageHeader, ScoreDonut, cn } from '../ui';

const WEIGHTS = [
  { label: 'Appearance estimate', points: 'base of the score', value: 86, max: 86, text: 'Bayes-style estimate from how often the pattern appeared. Newer papers count more, and a small prior keeps short histories honest.' },
  { label: 'Recency half-life', points: '3.5 years', value: 60, max: 86, text: 'Every older paper counts less. A paper one half-life older carries half the weight of the newest paper.' },
  { label: 'Trend adjustment', points: '+3 / -3 pts', value: 3, max: 86, text: 'Compares how often it appeared in the newest papers versus the older ones.' },
  { label: 'Latest-paper bonus', points: '+8 / +4 pts', value: 8, max: 86, text: 'A boost when the question appeared in the newest paper (+8) or in the paper just before it (+4).' },
  { label: 'Return-gap boost', points: 'up to +8 pts', value: 8, max: 86, text: 'A boost for repeated patterns returning after a gap of three or more years.' },
  { label: 'Marks consistency', points: '-2 to +2 pts', value: 2, max: 86, text: 'The same mark value across appearances nudges the score up. Mixed mark values nudge it down.' },
  { label: 'Unit importance', points: '-1.5 to +1.5 pts', value: 2, max: 86, text: 'The weighted share of marks carried by the question’s unit.' },
];

function scoreTone(value: number): string {
  if (value >= 60) return 'is-good';
  if (value >= 40) return 'is-mid';
  return 'is-low';
}

export function AccuracyPage({ analysis }: { analysis: AnalysisResult }) {
  const { backtest, summary, meta } = analysis;

  return (
    <div className="page">
      <PageHeader
        part="Part 8"
        title="Prediction accuracy report"
        description="Backtests on every paper that has enough earlier years, plus the exact scoring weights behind every prediction. No model can know the real exam, so treat these as measured signals, not guarantees."
      />

      <section className="card accuracy-hero">
        <div className="accuracy-donut-wrap">
          {backtest.available ? (
            <ScoreDonut
              value={backtest.marksHitRate}
              size={172}
              stroke={13}
              color="#1d6b58"
              label="marks covered"
            />
          ) : (
            <div className="accuracy-donut-empty">
              <FlaskConical size={30} />
              <span>Backtest pending</span>
            </div>
          )}
        </div>
        <div className="accuracy-hero-copy">
          <span className="mini-eyebrow">Held-out backtest</span>
          <h2>
            {backtest.available
              ? `${backtest.marksHitRate}% of marks were covered on average across ${backtest.foldCount} held-out ${
                  backtest.foldCount === 1 ? 'paper' : 'papers'
                }.`
              : 'Upload at least two papers to run a backtest.'}
          </h2>
          <p>{backtest.note}</p>
          {backtest.available ? (
            <div className="accuracy-hero-facts">
              <div>
                <strong>{backtest.questionHitRate}%</strong>
                <span>average held-out questions covered</span>
              </div>
              <div>
                <strong>{backtest.repeatCoverage}%</strong>
                <span>held-out marks that repeated earlier patterns</span>
              </div>
              <div>
                <strong>{backtest.precision !== undefined ? `${backtest.precision}%` : '—'}</strong>
                <span>predicted questions that appeared in the held-out paper</span>
              </div>
              <div>
                <strong>{backtest.top10HitRate !== undefined ? `${backtest.top10HitRate}%` : '—'}</strong>
                <span>top 10 ranked patterns that appeared in the held-out paper</span>
              </div>
              <div>
                <strong>
                  {backtest.brierScore !== undefined ? backtest.brierScore.toFixed(2) : '—'}
                </strong>
                <span>forecast error (lower is better)</span>
              </div>
              <div>
                <strong>{summary.patternStability}%</strong>
                <span>predicted marks backed by a repeated or A/B-tier pattern</span>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {backtest.folds.length ? (
        <section className="card folds-card">
          <div className="card-head">
            <div>
              <span className="mini-eyebrow">Test by test</span>
              <h2>
                {backtest.foldCount} held-out test{backtest.foldCount === 1 ? '' : 's'}
              </h2>
            </div>
            <span className="pill-note">Scores above are the average</span>
          </div>
          <div className="table-scroll">
            <table className="data-table folds-table">
              <thead>
                <tr>
                  <th>Held-out paper</th>
                  <th>Learned only from</th>
                  <th>Questions hit</th>
                  <th>Marks hit</th>
                </tr>
              </thead>
              <tbody>
                {backtest.folds.map((fold, index) => {
                  const latest = index === backtest.folds.length - 1;
                  return (
                    <tr key={index} className={cn(latest && 'is-latest')}>
                      <td data-label="Held-out paper">
                        <strong>{fold.testYear ?? `Paper ${index + 1}`}</strong>
                        <span className="cell-sub">{latest ? 'Newest test' : `Test ${index + 1}`}</span>
                      </td>
                      <td data-label="Learned only from">
                        {fold.trainYears.length ? fold.trainYears.join(', ') : 'Earlier papers'}
                      </td>
                      <td data-label="Questions hit">
                        <strong className={cn('fold-score', scoreTone(fold.questionHitRate))}>
                          {fold.questionHitRate}%
                        </strong>
                        <span className="cell-sub">
                          {Math.round((fold.questionHitRate / 100) * fold.actualCount)} of {fold.actualCount}{' '}
                          questions
                        </span>
                      </td>
                      <td data-label="Marks hit">
                        <strong className={cn('fold-score', scoreTone(fold.marksHitRate))}>
                          {fold.marksHitRate}%
                        </strong>
                        <div className="fold-bar" aria-hidden="true">
                          <span style={{ width: `${fold.marksHitRate}%` }} />
                        </div>
                        <span className="cell-sub">
                          {fold.predictedCount} predicted / {fold.actualCount} actual
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="fine-print">
            Each test removes one real paper, builds a new prediction from earlier papers only, and checks how many
            of the real questions and marks were covered.
          </p>
        </section>
      ) : null}

      {backtest.available && backtest.calibration ? (
        <section className="card calibration-card">
          <div className="card-head">
            <div>
              <span className="mini-eyebrow">Calibration check</span>
              <h2>Did high scores appear more often?</h2>
            </div>
            <span className="pill-note">
              {backtest.calibration.reduce((sum, band) => sum + band.predictions, 0)} held-out pattern checks
            </span>
          </div>
          {backtest.calibration.length ? (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Score band</th>
                    <th>Patterns checked</th>
                    <th>Average score</th>
                    <th>Appeared in held-out paper</th>
                  </tr>
                </thead>
                <tbody>
                  {backtest.calibration.map((band) => (
                    <tr key={band.band}>
                      <td data-label="Score band">
                        <strong>{band.band}</strong>
                      </td>
                      <td data-label="Patterns checked">{band.predictions}</td>
                      <td data-label="Average score">{band.meanProbability}%</td>
                      <td data-label="Appeared in held-out paper">
                        <strong>{band.observedRate}%</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="fine-print">No held-out pattern checks were available to group into bands.</p>
          )}
          <p className="fine-print">
            {backtest.calibrationNote} A small band can move a lot from one held-out paper, so read the counts next
            to each rate. A score is a priority signal, not a guarantee.
          </p>
        </section>
      ) : backtest.available ? (
        <section className="card calibration-card">
          <p className="fine-print">
            This analysis was saved before the calibration check existed. Run a new analysis to compare score bands
            with real held-out results.
          </p>
        </section>
      ) : null}

      <section className="split-grid accuracy-split">
        <div className="card">
          <div className="card-head">
            <div>
              <span className="mini-eyebrow">Method</span>
              <h2>What the backtest did</h2>
            </div>
          </div>
          <div className="step-list">
            <div className="step-row">
              <span className="step-number">1</span>
              <div>
                <strong>Held out every testable paper</strong>
                <p>
                  {backtest.available && backtest.foldCount > 1
                    ? `Each of ${backtest.foldCount} papers was removed from training in turn.`
                    : backtest.available && backtest.testYear
                      ? `The ${backtest.testYear} paper was removed from training.`
                      : 'The most recent dated paper is removed from training.'}{' '}
                  A paper is tested only when at least two earlier papers can train the model. The model never sees
                  the held-out paper during that test.
                </p>
              </div>
            </div>
            <div className="step-row">
              <span className="step-number">2</span>
              <div>
                <strong>Built a fresh predicted paper for each test</strong>
                <p>
                  Only papers before the held-out year were used to score patterns and generate a paper with the same
                  section structure. The scores above are the average of all tests.
                </p>
              </div>
            </div>
            <div className="step-row">
              <span className="step-number">3</span>
              <div>
                <strong>Compared question concepts and marks</strong>
                <p>
                  Each held-out question was checked against the predicted paper. A match needs the same mark value and
                  a strong content-word match, or almost the same wording at a new mark value. OR alternatives count
                  as coverage.
                </p>
              </div>
            </div>
            <div className="step-row">
              <span className="step-number">4</span>
              <div>
                <strong>Measured ranking quality</strong>
                <p>
                  Precision checks how many predicted questions were in the real paper. Top-10 hit rate checks the ten
                  highest-ranked patterns. Forecast error compares each predicted probability with what happened; a
                  lower number is better. The calibration check groups every ranked pattern by score band and shows
                  how often each band really appeared.
                </p>
              </div>
            </div>
          </div>
          <div className="accuracy-span">
            <strong>History reviewed:</strong> {meta.totalPapers} papers · {meta.totalQuestions} questions ·{' '}
            {meta.dateRangeLabel}
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <span className="mini-eyebrow">Read this first</span>
              <h2>Limits of any prediction</h2>
            </div>
          </div>
          <div className="limit-list">
            <div>
              <CircleAlert size={17} />
              <p>
                <strong>A new syllabus topic can appear.</strong> The model only knows what is in your uploaded
                papers.
              </p>
            </div>
            <div>
              <CircleAlert size={17} />
              <p>
                <strong>Wording can change a lot.</strong> A concept may return in a form that shares few words with
                past questions.
              </p>
            </div>
            <div>
              <CircleAlert size={17} />
              <p>
                <strong>Backtest samples are small.</strong> One held-out paper is a useful check, not a scientific
                guarantee.
              </p>
            </div>
            <div>
              <CircleAlert size={17} />
              <p>
                <strong>OCR is best-effort.</strong> Blurred scans and handwriting can lose words. Check file notes
                on the Pattern analysis page.
              </p>
            </div>
          </div>
          <div className="info-banner tone-info">
            <div className="info-banner-icon">
              <Info size={18} />
            </div>
            <div className="info-banner-text">
              More years give the model more history. Five or more papers with clear exam years produce the most
              reliable ranking.
            </div>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <span className="mini-eyebrow">Scoring model</span>
            <h2>How every probability is built</h2>
          </div>
          <span className="pill-note">Clamped to 98%</span>
        </div>
        <div className="weight-list">
          {WEIGHTS.map((w) => (
            <div className={cn('weight-row', w.points.includes('-') && 'is-adjust')} key={w.label}>
              <div className="weight-label">
                <strong>{w.label}</strong>
                <span>{w.text}</span>
              </div>
              <div className="weight-bar-wrap">
                <div className="mini-bar">
                  <span style={{ width: `${Math.round((w.value / w.max) * 100)}%` }} />
                </div>
              </div>
              <span className={cn('weight-points', w.points.includes('-') && 'negative')}>{w.points}</span>
            </div>
          ))}
        </div>
        <p className="fine-print">
          Every pattern starts from a Bayes-style estimate: appearances are weighted by time decay (half-life 3.5
          years), then pulled toward a 35% prior so a short history cannot look certain. Trend, latest-paper,
          return-gap, marks-consistency, and unit terms add or subtract a few points. With fewer than four papers,
          every score moves toward 50% so one paper cannot look certain. A question seen only once is capped at
          78%. Two questions with almost the same words merge into one pattern even when their marks differ.
          Scores are estimates from your documents, not official exam information.
        </p>
      </section>
    </div>
  );
}
