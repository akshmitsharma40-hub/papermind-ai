import type { Prediction } from '../types';

export const PROGRESS_KEY = 'papermind-progress-v1';
export const EXAM_DATE_KEY = 'papermind-exam-date-v1';

export interface PlanDay {
  day: number;
  items: Prediction[];
  minutes: number;
  marks: number;
}

export function progressScope(meta: {
  subject: string;
  dateRangeLabel: string;
  totalQuestions: number;
  totalPapers: number;
  totalMarks: number;
}): string {
  return [meta.subject, meta.dateRangeLabel, meta.totalPapers, meta.totalQuestions, meta.totalMarks].join('|');
}

export function loadProgress(scope: string): Set<string> {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as { scope?: unknown; done?: unknown };
    if (parsed.scope !== scope || !Array.isArray(parsed.done)) return new Set();
    return new Set(parsed.done.filter((id): id is string => typeof id === 'string'));
  } catch {
    return new Set();
  }
}

export function saveProgress(scope: string, done: Set<string>): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ scope, done: [...done] }));
  } catch {
    // Storage can be blocked. Ticks still work for this session.
  }
}

export function loadExamDate(): string {
  try {
    const raw = localStorage.getItem(EXAM_DATE_KEY);
    return raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
  } catch {
    return '';
  }
}

export function saveExamDate(value: string): void {
  try {
    if (value) localStorage.setItem(EXAM_DATE_KEY, value);
    else localStorage.removeItem(EXAM_DATE_KEY);
  } catch {
    // Ignore blocked storage.
  }
}

/** Whole days from today to the given date. Negative means the date has passed. */
export function daysUntil(dateStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [year, month, day] = dateStr.split('-').map(Number);
  const exam = new Date(year, month - 1, day);
  if (Number.isNaN(exam.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((exam.getTime() - today.getTime()) / 86_400_000);
}

export function formatExamDate(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '';
  const [year, month, day] = dateStr.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

/** Splits the ranked study list into days of about 90 minutes, in study order. */
export function buildStudyPlan(ranked: Prediction[], daysLeft: number | null = null): PlanDay[] {
  if (!ranked.length) return [];
  const totalMinutes = ranked.reduce((sum, p) => sum + p.studyMinutes, 0);
  const defaultDays = Math.min(7, Math.max(1, Math.ceil(totalMinutes / 90)));
  const dayCount =
    daysLeft !== null && daysLeft > 0 ? Math.min(defaultDays, Math.max(1, daysLeft)) : defaultDays;
  const target = totalMinutes / dayCount;
  const days: PlanDay[] = Array.from({ length: dayCount }, (_, i) => ({
    day: i + 1,
    items: [],
    minutes: 0,
    marks: 0,
  }));
  let index = 0;
  for (const p of ranked) {
    let day = days[index];
    if (index < days.length - 1 && day.items.length > 0 && day.minutes + p.studyMinutes > target * 1.15) {
      index += 1;
      day = days[index];
    }
    day.items.push(p);
    day.minutes += p.studyMinutes;
    day.marks += p.marks;
  }
  return days;
}
