import type { ReactNode } from 'react';
import { CheckCircle2, Inbox, Sparkles } from 'lucide-react';
import type { Category, Confidence, Priority, QuestionType, RecurrenceType } from '../types';
import { clamp } from '../lib/text';

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export const CATEGORY_INFO: Record<
  Category,
  { label: string; short: string; range: string; confidence: Confidence; description: string }
> = {
  A: {
    label: 'Very high probability',
    short: 'Very high',
    range: '85–100%',
    confidence: 'Very High',
    description: 'Questions that repeat often and appeared recently. Study these first.',
  },
  B: {
    label: 'High probability',
    short: 'High',
    range: '70–85%',
    confidence: 'High',
    description: 'Regular alternate-year questions and strong repeats with good recency.',
  },
  C: {
    label: 'Moderate probability',
    short: 'Moderate',
    range: '50–70%',
    confidence: 'Moderate',
    description: 'Important concepts that appeared once or not very recently. Worth a solid revision.',
  },
  D: {
    label: 'Surprise questions',
    short: 'Surprise',
    range: '30–50%',
    confidence: 'Low',
    description: 'Rare or old questions that still fit the syllabus. Keep these for the final pass.',
  },
};

export const PRIORITY_INFO: Record<
  Priority,
  { label: string; title: string; description: string; range: string }
> = {
  red: {
    label: 'Red priority',
    title: 'Must study',
    description: 'Very high probability. Learn these first.',
    range: '85–100%',
  },
  orange: {
    label: 'Orange priority',
    title: 'Highly recommended',
    description: 'Strong alternate-year and recency signals.',
    range: '70–85%',
  },
  yellow: {
    label: 'Yellow priority',
    title: 'Moderately important',
    description: 'Good to revise after the red and orange items.',
    range: '50–70%',
  },
  green: {
    label: 'Green priority',
    title: 'Optional',
    description: 'Low probability. Read only if you have extra time.',
    range: 'Below 50%',
  },
};

export const RECURRENCE_LABELS: Record<RecurrenceType, string> = {
  'Direct repetition': 'Direct repeat',
  'Modified repetition': 'Modified wording',
  'Numerical variation': 'Numerical variation',
  'Concept rotation': 'Concept rotation',
  'New pattern': 'New pattern',
};

export function questionTypeForMarks(marks: number): QuestionType {
  if (marks <= 2) return 'Very Short Answer';
  if (marks <= 5) return 'Short Answer';
  if (marks <= 10) return 'Medium Answer';
  return 'Long Answer';
}

export function categoryClass(category: Category): string {
  return `cat-${category.toLowerCase()}`;
}

export function PageHeader({
  part,
  title,
  description,
  actions,
}: {
  part: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div className="page-head-copy">
        <div className="eyebrow">
          <span className="eyebrow-dot" />
          {part}
        </div>
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="page-head-actions no-print">{actions}</div> : null}
    </header>
  );
}

export function ProbabilityBar({ value, category }: { value: number; category?: Category }) {
  return (
    <div
      className={cn('prob-bar', category && categoryClass(category))}
      role="img"
      aria-label={`Probability ${value} percent`}
    >
      <span style={{ width: `${clamp(value, 0, 100)}%` }} />
    </div>
  );
}

export function ScoreDonut({
  value,
  size = 104,
  stroke = 9,
  color = 'var(--brand)',
  label,
  sublabel,
  onDark = false,
}: {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  label?: string;
  sublabel?: string;
  onDark?: boolean;
}) {
  const safe = clamp(value, 0, 100);
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - safe / 100);
  return (
    <div
      className={cn('donut', onDark && 'on-dark')}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${label ?? 'Score'}: ${value}%${sublabel ? `, ${sublabel}` : ''}`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--donut-track)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="donut-center">
        <strong style={{ fontSize: Math.max(18, size * 0.24) }}>{value}%</strong>
        {label ? <span>{label}</span> : null}
      </div>
    </div>
  );
}

export function CategoryBadge({ category, long = false }: { category: Category; long?: boolean }) {
  const info = CATEGORY_INFO[category];
  return (
    <span className={cn('tag', 'category-tag', categoryClass(category))}>
      <span className="tag-dot" />
      {long ? info.label : `${info.short}`}
    </span>
  );
}

export function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  const tone =
    confidence === 'Very High'
      ? 'confidence-very-high'
      : confidence === 'High'
        ? 'confidence-high'
        : confidence === 'Moderate'
          ? 'confidence-moderate'
          : 'confidence-low';
  return <span className={cn('confidence-badge', tone)}>{confidence} confidence</span>;
}

export function MarksBadge({ marks }: { marks: number }) {
  return <span className="tag marks-tag">{marks} marks</span>;
}

export function TypePill({ marks }: { marks: number }) {
  return <span className="tag subtle-tag">{questionTypeForMarks(marks)}</span>;
}

export function UnitPill({ unit, label }: { unit: string; label?: string }) {
  return (
    <span className="tag unit-tag" title={label}>
      {unit}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const info = PRIORITY_INFO[priority];
  return (
    <span className={`priority-badge priority-${priority}`}>
      <span className="priority-dot" />
      {info.title}
    </span>
  );
}

export function YearChips({ years, emptyLabel = 'Undated' }: { years: number[]; emptyLabel?: string }) {
  if (!years.length) return <span className="year-chip muted">{emptyLabel}</span>;
  return (
    <span className="year-chips">
      {[...years]
        .sort((a, b) => a - b)
        .map((year) => (
          <span key={year} className="year-chip">
            {year}
          </span>
        ))}
    </span>
  );
}

export function InfoBanner({
  tone = 'info',
  icon,
  title,
  children,
}: {
  tone?: 'info' | 'warn' | 'good';
  icon?: ReactNode;
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('info-banner', `tone-${tone}`)}>
      <div className="info-banner-icon">{icon ?? <CheckCircle2 size={18} />}</div>
      <div>
        {title ? <strong>{title}</strong> : null}
        <div className="info-banner-text">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  text,
  icon,
  action,
}: {
  title: string;
  text: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon ?? <Inbox size={24} />}</div>
      <h3>{title}</h3>
      <p>{text}</p>
      {action ? <div className="empty-action">{action}</div> : null}
    </div>
  );
}

export function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="legend-item">
      <span className="legend-dot" style={{ background: color }} />
      {label}
    </span>
  );
}

export function BrandMark({ small = false }: { small?: boolean }) {
  return (
    <span className={cn('brand-mark', small && 'brand-mark-small')} aria-hidden="true">
      <Sparkles size={small ? 15 : 18} />
    </span>
  );
}

export function Logo({
  onClick,
  light = false,
  small = false,
}: {
  onClick?: () => void;
  light?: boolean;
  small?: boolean;
}) {
  const content = (
    <>
      <BrandMark small={small} />
      <span className="brand-name">
        papermind<span>.ai</span>
      </span>
    </>
  );
  if (onClick) {
    return (
      <button type="button" className={cn('brand', light && 'light')} onClick={onClick} aria-label="Papermind AI home">
        {content}
      </button>
    );
  }
  return <div className={cn('brand', light && 'light')}>{content}</div>;
}
