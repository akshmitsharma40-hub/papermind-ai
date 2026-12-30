import type { Prediction } from '../types';

/** True when every word of the query appears in the prediction text, unit, or variants. */
export function predictionMatches(p: Prediction, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    p.text,
    p.altText ?? '',
    p.canonicalAltText ?? '',
    p.unit,
    p.unitTitle,
    `${p.marks} marks`,
    p.years.join(' '),
    p.recurrenceType,
    ...p.variants.flatMap((v) => [v.text, v.altText ?? '', v.unit, v.fileName]),
  ]
    .join(' ')
    .toLowerCase();
  return q.split(/\s+/).every((token) => haystack.includes(token));
}
