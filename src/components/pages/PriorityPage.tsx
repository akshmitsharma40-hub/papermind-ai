import { useState } from 'react';
import { CalendarDays, CheckCircle2, Circle, Clock, Flame, Target } from 'lucide-react';
import type { AnalysisResult, Priority } from '../../types';
import {
  CategoryBadge,
  MarksBadge,
  PageHeader,
  PRIORITY_INFO,
  ProbabilityBar,
  UnitPill,
  cn,
} from '../ui';
import { formatMinutes } from '../../lib/export';
import {
  buildStudyPlan,
  daysUntil,
  formatExamDate,
  loadExamDate,
  loadProgress,
  progressScope,
  saveExamDate,
  saveProgress,
} from '../../lib/study';

const PRIORITY_ORDER: Priority[] = ['red', 'orange', 'yellow', 'green'];

export function PriorityPage({ analysis }: { analysis: AnalysisResult }) {
  const [filter, setFilter] = useState<'all' | Priority>('all');
  const [onlyLeft, setOnlyLeft] = useState(false);
  const { predictions, summary, meta } = analysis;
  const scope = progressScope(meta);
  const [done, setDone] = useState<Set<string>>(() => loadProgress(scope));
  const [examDate, setExamDate] = useState<string>(() => loadExamDate());

  const orderIndex: Record<Priority, number> = { red: 0, orange: 1, yellow: 2, green: 3 };
  const ranked = [...predictions].sort(
    (a, b) =>
      orderIndex[a.priority] - orderIndex[b.priority] ||
      b.priorityScore - a.priorityScore ||
      b.probability - a.probability,
  );
  const rankedWithRank = ranked.map((p, i) => ({ p, rank: i + 1 }));
  const studiedCount = ranked.filter((p) => done.has(p.id)).length;
  const leftCount = ranked.length - studiedCount;
  const visible = rankedWithRank.filter(
    ({ p }) => (filter === 'all' || p.priority === filter) && (!onlyLeft || !done.has(p.id)),
  );
  const remainingDays = examDate ? daysUntil(examDate) : null;
  const remainingItems = ranked.filter((p) => !done.has(p.id));
  const plan = buildStudyPlan(remainingItems, remainingDays !== null && remainingDays > 0 ? remainingDays : null);
  const totalMinutes = remainingItems.reduce((sum, p) => sum + p.studyMinutes, 0);

  const toggleDone = (id: string) => {
    setDone((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveProgress(scope, next);
      return next;
    });
  };

  const onChangeExamDate = (value: string) => {
    setExamDate(value);
    saveExamDate(value);
  };

  const resetProgress = () => {
    if (!studiedCount) return;
    if (!window.confirm('Clear all studied ticks? Your exam date will stay.')) return;
    const empty = new Set<string>();
    setDone(empty);
    saveProgress(scope, empty);
  };

  return (
    <div className="page">
      <PageHeader
        part="Part 10"
        title="Study priority ranking"
        description="The full study plan in order: red first, then orange, yellow, and green. Every item shows its probability and an estimated revision time. Tick items as you finish them."
      />

      <section className="priority-cards" aria-label="Priority groups">
        {PRIORITY_ORDER.map((priority) => {
          const info = PRIORITY_INFO[priority];
          const list = predictions.filter((p) => p.priority === priority);
          const minutes = list.reduce((sum, p) => sum + p.studyMinutes, 0);
          const active = filter === priority;
          return (
            <button
              type="button"
              key={priority}
              className={cn('priority-card', `priority-card-${priority}`, active && 'active')}
              aria-pressed={active}
              onClick={() => setFilter((f) => (f === priority ? 'all' : priority))}
            >
              <span className="priority-card-top">
                <span className="priority-badge">
                  <span className="priority-dot" />
                  {info.label}
                </span>
                <span className="priority-count">{list.length}</span>
              </span>
              <strong>{info.title}</strong>
              <span className="priority-range">{info.range}</span>
              <p>{info.description}</p>
              <span className="priority-time">
                <Clock size={14} /> {formatMinutes(minutes)} estimated
              </span>
            </button>
          );
        })}
      </section>

      <section className="focus-banner">
        <div className="focus-icon">
          <Flame size={22} />
        </div>
        <div>
          <span className="mini-eyebrow">Start here</span>
          <h2>
            Begin with the {summary.veryHighCount} red-priority item
            {summary.veryHighCount === 1 ? '' : 's'}.
          </h2>
          <p>
            They cover about {summary.mustStudyMarks} marks in your predicted paper. Estimated revision time for all
            red items is {formatMinutes(summary.mustStudyMinutes)}. Move to orange once these feel secure.
          </p>
        </div>
        <Target size={44} className="focus-watermark" />
      </section>

      {ranked.length ? (
        <section className="card plan-section" aria-label="Suggested revision plan">
          <div className="card-head">
            <div>
              <span className="mini-eyebrow">Suggested revision plan</span>
              <h2>
                {remainingItems.length
                  ? `${remainingItems.length} item${remainingItems.length === 1 ? '' : 's'} left in ${plan.length} study day${plan.length === 1 ? '' : 's'}`
                  : 'All items are studied'}
              </h2>
            </div>
            <div className="plan-tools">
              <label className="exam-date-field">
                <span>Exam date</span>
                <input
                  type="date"
                  value={examDate}
                  onChange={(event) => onChangeExamDate(event.target.value)}
                  aria-label="Exam date"
                />
              </label>
              {examDate ? (
                <span
                  className={cn(
                    'pill-note',
                    'exam-countdown',
                    remainingDays !== null && remainingDays < 0 && 'is-past',
                    remainingDays !== null && remainingDays >= 0 && remainingDays <= 7 && 'is-soon',
                  )}
                >
                  <CalendarDays size={14} />
                  {remainingDays === null
                    ? formatExamDate(examDate)
                    : remainingDays > 0
                      ? `${remainingDays} day${remainingDays === 1 ? '' : 's'} left · ${formatExamDate(examDate)}`
                      : remainingDays === 0
                        ? `Exam is today · ${formatExamDate(examDate)}`
                        : `Exam date passed · ${formatExamDate(examDate)}`}
                </span>
              ) : remainingItems.length ? (
                <span className="pill-note">
                  <Clock size={14} /> about {formatMinutes(totalMinutes)} left
                </span>
              ) : null}
            </div>
          </div>
          {plan.length ? (
            <div className="plan-grid">
              {plan.map((d) => (
                <article className="plan-day" key={d.day}>
                  <div className="plan-day-head">
                    <span className="plan-day-num">Day {d.day}</span>
                    <span className="plan-day-meta">
                      {formatMinutes(d.minutes)} · {d.items.length} item{d.items.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <ol className="plan-day-list">
                    {d.items.slice(0, 4).map((p) => (
                      <li key={p.id}>
                        <span className={cn('plan-dot', `plan-dot-${p.priority}`)} />
                        <span className="plan-item-text">{p.text}</span>
                      </li>
                    ))}
                  </ol>
                  {d.items.length > 4 ? (
                    <span className="plan-more">+{d.items.length - 4} more in the ranked list below</span>
                  ) : null}
                  <span className="plan-day-marks">{d.marks} marks across these items</span>
                </article>
              ))}
            </div>
          ) : (
            <p className="muted-note">Every item is ticked. Untick an item to add it back to the plan.</p>
          )}
        </section>
      ) : null}

      <div className="section-head-row">
        <div>
          <span className="mini-eyebrow">Ranked study list</span>
          <h2>
            {onlyLeft || filter !== 'all'
              ? 'Filtered study items'
              : `All ${ranked.length} patterns, in study order`}
          </h2>
        </div>
        <div className="head-tools">
          <span className="pill-note">
            <CheckCircle2 size={14} /> {studiedCount} of {ranked.length} studied · {leftCount} left
          </span>
          <button
            type="button"
            className={cn('btn btn-tiny', onlyLeft && 'is-active')}
            aria-pressed={onlyLeft}
            onClick={() => setOnlyLeft((v) => !v)}
          >
            {onlyLeft ? 'Show all items' : `Show not studied (${leftCount})`}
          </button>
          <button type="button" className="btn btn-tiny" onClick={resetProgress} disabled={!studiedCount}>
            Reset progress
          </button>
          {filter !== 'all' ? (
            <button type="button" className="btn btn-tiny" onClick={() => setFilter('all')}>
              Clear priority filter
            </button>
          ) : null}
        </div>
      </div>

      {visible.length ? (
        <div className="priority-list">
          {visible.map(({ p, rank }) => {
            const isDone = done.has(p.id);
            return (
              <article
                className={cn('priority-row', `priority-row-${p.priority}`, isDone && 'is-done')}
                key={p.id}
              >
                <button
                  type="button"
                  className={cn('study-check', isDone && 'is-done')}
                  aria-pressed={isDone}
                  aria-label={`${isDone ? 'Mark as not studied' : 'Mark as studied'}: ${p.text}`}
                  onClick={() => toggleDone(p.id)}
                >
                  {isDone ? <CheckCircle2 size={22} /> : <Circle size={22} />}
                </button>
                <span className="priority-rank">{String(rank).padStart(2, '0')}</span>
                <div className="priority-copy">
                  <div className="pred-tags">
                    <CategoryBadge category={p.category} long />
                    <MarksBadge marks={p.marks} />
                    <UnitPill unit={p.unit} label={p.unitTitle} />
                  </div>
                  <h3>{p.text}</h3>
                  <p className="priority-reason">
                    {p.reasons[0]} {p.reasons[1] ?? ''}
                  </p>
                </div>
                <div className="priority-side">
                  <div className="priority-prob">
                    <span>
                      Probability <strong>{p.probability}%</strong>
                    </span>
                    <ProbabilityBar value={p.probability} category={p.category} />
                  </div>
                  <div className="priority-minutes">
                    <Clock size={14} />
                    <span>{p.studyMinutes} min</span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="empty-state">
          <div className="empty-icon">
            <Target size={24} />
          </div>
          <h3>{onlyLeft ? 'All items are studied' : 'No items match this filter'}</h3>
          <p>
            {onlyLeft
              ? 'Every item is ticked. Show all items to review the full list.'
              : 'There are no predictions in this group. Clear the filters to see the full plan.'}
          </p>
        </div>
      )}

      <p className="fine-print">
        Time estimates are a guide: 2-mark items ≈ 8 min, 5-mark items ≈ 15 min, 10-mark items ≈ 25 min, and
        15-mark items ≈ 40 min.
        Red = 85%+, orange = 70–84%, yellow = 50–69%, green = below 50%. Your ticks and exam date stay in this
        browser.
      </p>
    </div>
  );
}
