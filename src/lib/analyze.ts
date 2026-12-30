import type {
  AnalysisMeta,
  AnalysisResult,
  AnalysisSummary,
  BacktestFold,
  BacktestReport,
  CalibrationBand,
  Category,
  ConceptRotation,
  Confidence,
  ExtractedFileInfo,
  GeneratedPaper,
  GeneratedPaperSection,
  GeneratedQuestion,
  MarkGroup,
  MarksStat,
  Paper,
  PaperCheck,
  PaperSection,
  PaperValidation,
  Prediction,
  Priority,
  Question,
  QuestionVariant,
  RecurrenceType,
  ScoreFactors,
  SectionPattern,
  TopicStat,
  UnitAnalysis,
  YearlyStat,
} from '../types';
import {
  GENERIC_KEYWORDS,
  GROUP_THRESHOLD,
  clamp,
  contentKeywords,
  corpusWeights,
  hasConfusableConflict,
  jaccard,
  keywordSimilarity,
  matchKey,
  mode,
  questionMatchScore,
  rawNumbers,
  rawWordSet,
  unique,
} from './text';

export const ANALYSIS_VERSION = 8;

// A repeated question can change its mark value (5 marks one year, 10 the next).
// Merge those only when the wording is almost the same, so a short definition
// does not join a long design question.
const CROSS_MARKS_THRESHOLD = 0.8;

// Each older paper carries half the weight of the paper one half-life newer.
const RECENCY_HALF_LIFE = 3.5;
// Prior belief for the Bayes-style appearance estimate (prior strength and mean).
const PRIOR_STRENGTH = 0.8;
const PRIOR_MEAN = 0.35;
// Small push when a pattern was asked in the newest uploaded paper.
const FRESH_BONUS = 8;
const FRESH_BONUS_SECOND = 4;
// Small ranking push for a pattern when it already appeared in the same section.
const SECTION_AFFINITY = 6;

const CONFIDENCE_BY_CATEGORY: Record<Category, Confidence> = {
  A: 'Very High',
  B: 'High',
  C: 'Moderate',
  D: 'Low',
};

const PRIORITY_BY_CATEGORY: Record<Category, Priority> = {
  A: 'red',
  B: 'orange',
  C: 'yellow',
  D: 'green',
};

function categoryFor(probability: number): Category {
  if (probability >= 85) return 'A';
  if (probability >= 70) return 'B';
  if (probability >= 50) return 'C';
  return 'D';
}

function studyMinutesFor(marks: number): number {
  if (marks <= 2) return 8;
  if (marks <= 5) return 15;
  if (marks <= 10) return 25;
  return 40;
}

interface YearWeights {
  byYear: Map<number, number>;
  effYears: number[];
  latestEff: number | null;
  recentYears: Set<number>;
  priorYears: Set<number>;
  recentPaperCount: number;
  priorPaperCount: number;
}

function buildYearWeights(effYearsInput: number[]): YearWeights {
  const effYears = unique(effYearsInput).sort((a, b) => a - b);
  const n = effYears.length;
  const byYear = new Map<number, number>();
  const recentYears = new Set<number>();
  const priorYears = new Set<number>();

  if (n === 0) {
    return {
      byYear,
      effYears,
      latestEff: null,
      recentYears,
      priorYears,
      recentPaperCount: 0,
      priorPaperCount: 0,
    };
  }

  // Smooth time decay: the newest year has weight 1, the year before 0.71,
  // two years before 0.5, and so on. Weights are normalized to sum to 1.
  const latest = effYears[n - 1];
  let total = 0;
  for (const y of effYears) total += Math.pow(0.5, (latest - y) / RECENCY_HALF_LIFE);
  for (const y of effYears) {
    byYear.set(y, Math.pow(0.5, (latest - y) / RECENCY_HALF_LIFE) / total);
  }

  // Bands stay only for the trend signal (recent pace versus older pace).
  let recentCount: number;
  let olderCount: number;
  if (n <= 3) {
    recentCount = 1;
    olderCount = n - 1;
  } else if (n === 4) {
    recentCount = 2;
    olderCount = 1;
  } else {
    recentCount = 3;
    olderCount = Math.max(1, Math.round(n * 0.25));
  }
  const olderYears = effYears.slice(0, olderCount);
  const middleYears = effYears.slice(olderCount, n - recentCount);
  const recent = effYears.slice(n - recentCount);
  for (const y of recent) recentYears.add(y);
  for (const y of olderYears) priorYears.add(y);
  for (const y of middleYears) priorYears.add(y);
  return {
    byYear,
    effYears,
    latestEff: latest,
    recentYears,
    priorYears,
    recentPaperCount: recent.length,
    priorPaperCount: olderYears.length + middleYears.length,
  };
}

function toVariant(q: Question): QuestionVariant {
  return {
    questionId: q.id,
    paperId: q.paperId,
    year: q.year,
    text: q.text,
    altText: q.altText,
    marks: q.marks,
    sectionLabel: q.sectionLabel,
    sectionTitle: q.sectionTitle,
    unit: q.unit,
    fileName: q.sourceFile,
  };
}

function countKeywordSets(keywords: string[][]): string[] {
  const counts = new Map<string, number>();
  const first = new Map<string, number>();
  let index = 0;
  for (const set of keywords) {
    for (const kw of set) {
      if (!counts.has(kw)) first.set(kw, index);
      index += 1;
      counts.set(kw, (counts.get(kw) ?? 0) + 1);
    }
  }
  return [...counts.keys()].sort(
    (a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || (first.get(a) ?? 0) - (first.get(b) ?? 0),
  );
}

function normalizeForEquality(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function classifyRecurrence(qs: Question[]): RecurrenceType {
  if (qs.length < 2) return 'New pattern';
  const ordered = [...qs];
  const canon = ordered[ordered.length - 1];
  const canonNumbers = rawNumbers(canon.text).join(',');
  const hasNumberChange = qs.some((q) => rawNumbers(q.text).length > 0) &&
    qs.some((q) => rawNumbers(q.text).join(',') !== canonNumbers);

  const normalized = qs.map((q) => normalizeForEquality(q.text));
  const hasExactPair = normalized.some((a, i) => normalized.some((b, j) => i < j && a === b));
  if (hasNumberChange) return 'Numerical variation';
  if (hasExactPair) return 'Direct repetition';

  const sets = qs.map((q) => rawWordSet(q.text));
  let sum = 0;
  let pairs = 0;
  for (let i = 0; i < sets.length; i += 1) {
    for (let j = i + 1; j < sets.length; j += 1) {
      const inter = sets[i].filter((w) => sets[j].includes(w)).length;
      const uni = new Set([...sets[i], ...sets[j]]).size;
      sum += uni ? inter / uni : 0;
      pairs += 1;
    }
  }
  return pairs > 0 && sum / pairs >= 0.8 ? 'Direct repetition' : 'Modified repetition';
}

interface RawGroup {
  id: string;
  qs: Question[];
  canonicalQ: Question;
  canonicalAltText?: string;
  variants: QuestionVariant[];
  keywords: string[];
  years: number[];
  paperIds: string[];
  marks: number;
  marksMin: number;
  marksMax: number;
  unit: string;
  unitTitle?: string;
  sectionLabels: string[];
  recurrenceType: RecurrenceType;
  hasInternalChoice: boolean;
}

function sharesSpecificConcept(a: string[], b: string[]): boolean {
  const setB = new Set(b.map(matchKey));
  return a.some((word) => {
    const key = matchKey(word);
    return setB.has(key) && !GENERIC_KEYWORDS.has(key);
  });
}

function clusterQuestions(questions: Question[]): RawGroup[] {
  const buckets: Array<{ qs: Question[] }> = [];
  const weights = corpusWeights(questions.map((q) => q.keywords));

  for (const q of questions) {
    const qRaw = rawWordSet(q.text);
    let bestIndex = -1;
    let bestScore = 0;
    for (let i = 0; i < buckets.length; i += 1) {
      const bucket = buckets[i];
      let bucketBest = 0;
      for (const other of bucket.qs) {
        // A pattern is the same question across papers. Two separate questions
        // in one paper are different questions, even when they share words.
        if (other.paperId === q.paperId) continue;
        // Words that look alike but mean different things must never merge.
        if (hasConfusableConflict(q.text, other.text)) continue;
        let score = questionMatchScore(q.keywords, other.keywords, weights);
        if (score === 0) {
          const rawScore = questionMatchScore(qRaw, rawWordSet(other.text));
          if (rawScore >= 0.88) score = rawScore;
        }
        // Real board papers often reword a repeated question so that only one
        // specific concept word survives. Require one shared specific concept
        // plus at least one more shared word, so common words alone do not merge
        // unrelated questions.

        // Broad words such as "system" or "method" cannot prove a match alone.
        if (
          score > 0 &&
          score < 0.86 &&
          !sharesSpecificConcept(q.keywords, other.keywords) &&
          !sharesSpecificConcept(qRaw, rawWordSet(other.text))
        ) {
          continue;
        }
        // A 2-mark definition and a 15-mark design question are different exam
        // items even when they use the same technical words. A different mark
        // value still matches when the wording is almost the same.
        if (other.marks !== q.marks && score < CROSS_MARKS_THRESHOLD) continue;
        if (score > bucketBest) bucketBest = score;
        if (bucketBest >= 0.999) break;
      }
      if (bucketBest > bestScore) {
        bestScore = bucketBest;
        bestIndex = i;
      }
    }
    if (bestIndex >= 0 && bestScore >= GROUP_THRESHOLD) {
      buckets[bestIndex].qs.push(q);
    } else {
      buckets.push({ qs: [q] });
    }
  }

  return buckets.map((bucket, index) => {
    const qs = bucket.qs;
    const canonicalQ = qs[qs.length - 1];
    const marksList = qs.map((q) => q.marks);
    const unitTitle = mode(qs.map((q) => q.unitTitle).filter((t): t is string => Boolean(t)));
    const latestWithAlt = [...qs].reverse().find((q) => q.altText);
    const years = unique(qs.map((q) => q.year).filter((y): y is number => y !== null)).sort(
      (a, b) => a - b,
    );
    const keywords = countKeywordSets(qs.map((q) => q.keywords));
    const paperIds = unique(qs.map((q) => q.paperId));
    const altCount = qs.filter((q) => Boolean(q.altText)).length;
    return {
      id: `g${index + 1}`,
      qs,
      canonicalQ,
      canonicalAltText: latestWithAlt?.altText,
      variants: [...qs].reverse().map(toVariant),
      keywords,
      years,
      paperIds,
      marks: mode(marksList) ?? 0,
      marksMin: Math.min(...marksList),
      marksMax: Math.max(...marksList),
      unit: mode(qs.map((q) => q.unit).filter(Boolean)) ?? '',
      unitTitle,
      sectionLabels: unique(qs.map((q) => q.sectionLabel)),
      recurrenceType: classifyRecurrence(qs),
      hasInternalChoice: altCount >= Math.ceil(qs.length * 0.5),
    };
  });
}

interface UnitAssignment {
  unitOrder: string[];
  unitLabels: Record<string, string>;
  unitKeywords: Record<string, string[]>;
}

function unitNumber(unit: string): number {
  const n = parseInt(unit.replace(/[^0-9]/g, ''), 10);
  return Number.isFinite(n) ? n : 999;
}

function deriveUnitLabel(topKeywords: string[]): string {
  if (!topKeywords.length) return 'Core concepts';
  return `Core ideas: ${topKeywords.slice(0, 2).join(' · ')}`;
}

function assignUnits(rawGroups: RawGroup[], papers: Paper[]): UnitAssignment {
  const paperUnitTitles: Record<string, string> = {};
  for (const p of papers) {
    for (const [unit, title] of Object.entries(p.unitTitles)) {
      if (title && !paperUnitTitles[unit]) paperUnitTitles[unit] = title;
    }
  }
  const explicitUnits = unique(rawGroups.map((g) => g.unit).filter(Boolean));

  const unitKeywords: Record<string, string[]> = {};
  const unitLabels: Record<string, string> = {};

  if (explicitUnits.length > 0) {
    const profileByUnit = new Map<string, string[]>();
    for (const unit of explicitUnits) {
      const qs = rawGroups.filter((g) => g.unit === unit).flatMap((g) => g.qs);
      const kws = countKeywordSets(qs.map((q) => q.keywords));
      profileByUnit.set(unit, kws);
      unitKeywords[unit] = kws;
    }
    const unitCounts = new Map<string, number>();
    for (const unit of explicitUnits) unitCounts.set(unit, rawGroups.filter((g) => g.unit === unit).length);

    for (const group of rawGroups) {
      if (group.unit) continue;
      let bestUnit = explicitUnits[0];
      let bestScore = -1;
      for (const unit of explicitUnits) {
        const score = keywordSimilarity(group.keywords, profileByUnit.get(unit) ?? []);
        if (score > bestScore) {
          bestScore = score;
          bestUnit = unit;
        }
      }
      if (bestScore <= 0.02) {
        bestUnit = explicitUnits.reduce((a, b) =>
          (unitCounts.get(a) ?? 0) <= (unitCounts.get(b) ?? 0) ? a : b,
        );
      }
      group.unit = bestUnit;
      group.unitTitle = paperUnitTitles[bestUnit] ?? group.unitTitle;
      unitCounts.set(bestUnit, (unitCounts.get(bestUnit) ?? 0) + 1);
      unitKeywords[bestUnit] = countKeywordSets([
        unitKeywords[bestUnit] ?? [],
        ...group.qs.map((q) => q.keywords),
      ]);
    }

    const unitOrder = unique(rawGroups.map((g) => g.unit)).sort(
      (a, b) => unitNumber(a) - unitNumber(b) || a.localeCompare(b),
    );
    for (const unit of unitOrder) {
      const title = paperUnitTitles[unit] || mode(rawGroups.filter((g) => g.unit === unit).map((g) => g.unitTitle).filter((t): t is string => Boolean(t)));
      unitLabels[unit] = title || deriveUnitLabel(unitKeywords[unit] ?? []);
    }
    return { unitOrder, unitLabels, unitKeywords };
  }

  // No unit tags in the papers: group related concepts into 3-5 data-driven units.
  const k = Math.min(rawGroups.length, Math.max(1, Math.min(5, Math.round(Math.sqrt(rawGroups.length)))));
  const clusters: Array<{ groups: RawGroup[]; profile: string[] }> = [];
  const ordered = [...rawGroups].sort(
    (a, b) => b.qs.length - a.qs.length || b.marks - a.marks || a.id.localeCompare(b.id),
  );
  for (const group of ordered) {
    let bestIndex = -1;
    let bestScore = 0;
    for (let i = 0; i < clusters.length; i += 1) {
      const score = keywordSimilarity(group.keywords, clusters[i].profile);
      if (score > bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    }
    if (bestIndex < 0 || (clusters.length < k && bestScore < 0.17)) {
      clusters.push({ groups: [group], profile: group.keywords });
    } else {
      clusters[bestIndex].groups.push(group);
      clusters[bestIndex].profile = countKeywordSets([
        clusters[bestIndex].profile,
        ...group.qs.map((q) => q.keywords),
      ]);
    }
  }

  clusters.sort(
    (a, b) =>
      b.groups.reduce((n, g) => n + g.qs.length, 0) - a.groups.reduce((n, g) => n + g.qs.length, 0),
  );
  const unitOrder: string[] = [];
  clusters.forEach((cluster, idx) => {
    const unit = `Unit ${idx + 1}`;
    unitOrder.push(unit);
    const kws = countKeywordSets(cluster.groups.flatMap((g) => g.qs.map((q) => q.keywords)));
    const label = deriveUnitLabel(kws);
    unitKeywords[unit] = kws;
    unitLabels[unit] = label;
    for (const group of cluster.groups) {
      group.unit = unit;
      group.unitTitle = label;
    }
  });
  return { unitOrder, unitLabels, unitKeywords };
}

function groupRecencyScore(group: RawGroup, weights: YearWeights, effYearByPaper: Map<string, number>): number {
  if (!weights.effYears.length) return 0.5;
  const seenYears = new Set<number>();
  for (const q of group.qs) {
    const y = effYearByPaper.get(q.paperId);
    if (y !== undefined) seenYears.add(y);
  }
  let score = 0;
  for (const y of seenYears) score += weights.byYear.get(y) ?? 0;
  return clamp(score, 0, 1);
}

interface MetricContext {
  papers: Paper[];
  weights: YearWeights;
  effYearByPaper: Map<string, number>;
  recentPaperIds: Set<string>;
  priorPaperIds: Set<string>;
  nextYear: number | null;
  latestYear: number | null;
  unitImportance: Record<string, number>;
  unitShare: Record<string, number>;
  maxMarks: number;
}

interface Metrics {
  probability: number;
  category: Category;
  confidence: Confidence;
  priority: Priority;
  priorityScore: number;
  factors: ScoreFactors;
  recencyScore: number;
  frequencyScore: number;
  coverage: number;
  consistency: number;
  gapYears: number;
  gapBoost: number;
  trendAdj: number;
  lastYear: number | null;
  firstYear: number | null;
  isComeback: boolean;
  reasons: string[];
}

function computeMetrics(group: RawGroup, ctx: MetricContext): Metrics {
  const nPapers = Math.max(1, ctx.papers.length);
  const count = group.qs.length;
  const papersCount = group.paperIds.length;
  const seenPaperIds = new Set(group.qs.map((q) => q.paperId));
  const latestEff = ctx.weights.latestEff;

  // Sum the decay weight of papers that contain this pattern. allWeight is the
  // same sum for every paper; presentWeight grows with recent appearances.
  let presentWeight = 0;
  let allWeight = 0;
  for (const p of ctx.papers) {
    const eff = ctx.effYearByPaper.get(p.id);
    const w = eff !== undefined && latestEff !== null ? Math.pow(0.5, (latestEff - eff) / RECENCY_HALF_LIFE) : 1;
    allWeight += w;
    if (seenPaperIds.has(p.id)) presentWeight += w;
  }
  const recencyScore = allWeight > 0 ? clamp(presentWeight / allWeight, 0, 1) : 0;
  const frequencyScore = clamp(papersCount / Math.max(2, Math.ceil(nPapers * 0.5)), 0, 1);
  const coverage = clamp(papersCount / nPapers, 0, 1);
  const marksCounts = group.qs.map((q) => q.marks);
  const modeMarks = mode(marksCounts) ?? 0;
  const consistency = clamp(marksCounts.filter((m) => m === modeMarks).length / Math.max(1, count), 0, 1);

  const recentHits = group.paperIds.filter((id) => ctx.recentPaperIds.has(id)).length;
  const priorHits = group.paperIds.filter((id) => ctx.priorPaperIds.has(id)).length;
  const recentRate = ctx.recentPaperIds.size ? recentHits / ctx.recentPaperIds.size : 0;
  const priorRate = ctx.priorPaperIds.size ? priorHits / ctx.priorPaperIds.size : 0;
  const trendDiff = recentRate - priorRate;
  const trendScore = clamp(50 + trendDiff * 50, 0, 100);
  const trendAdj = clamp(Math.round(trendDiff * 6), -3, 3);

  const lastYear = group.years.length ? Math.max(...group.years) : null;
  const firstYear = group.years.length ? Math.min(...group.years) : null;
  const gapYears = lastYear !== null && ctx.nextYear !== null ? ctx.nextYear - lastYear : 0;
  const freshBoost =
    lastYear !== null && lastYear === ctx.latestYear ? FRESH_BONUS : gapYears === 2 ? FRESH_BONUS_SECOND : 0;
  const gapBoost =
    lastYear !== null && papersCount >= 2 && gapYears >= 3
      ? Math.min(8, 4 + 2 * (gapYears - 3))
      : 0;

  const unitImportance = clamp(ctx.unitImportance[group.unit] ?? 0.5, 0, 1);
  const unitShare = ctx.unitShare[group.unit] ?? 0;

  // Bayes-style estimate: decay-weighted appearances, pulled toward a small
  // prior so a lucky year cannot make a pattern look certain. Two appearances
  // in the same paper add a little extra evidence.
  const samePaperExtras = Math.max(0, count - papersCount);
  const posterior = clamp(
    (presentWeight + PRIOR_STRENGTH * PRIOR_MEAN) / (allWeight + PRIOR_STRENGTH) + 0.03 * Math.min(2, samePaperExtras),
    0,
    1,
  );
  // Marks consistency, unit weight, trend, freshness and return gap nudge the
  // estimate up or down by a few points.
  const structuralAdj = (consistency - 0.5) * 4 + (unitImportance - 0.5) * 3;
  const rawProbability = posterior * 100 + structuralAdj + trendAdj + freshBoost + gapBoost;
  // Small samples are less trustworthy. Pull every score toward 50% until four
  // papers back it, and keep a one-time appearance below "very high".
  const evidenceScale = clamp(nPapers / 4, 0.5, 1);
  let calibrated = 50 + (clamp(rawProbability, 28, 98) - 50) * evidenceScale;
  if (count === 1) calibrated = Math.min(calibrated, 78);
  const probability = Math.round(clamp(calibrated, 28, 98));
  const category = categoryFor(probability);
  const confidence = CONFIDENCE_BY_CATEGORY[category];
  const priority = PRIORITY_BY_CATEGORY[category];
  const priorityScore =
    Math.round(probability * (0.72 + 0.28 * (group.marks / Math.max(1, ctx.maxMarks))) * 10) / 10;
  const isComeback = lastYear !== null && papersCount >= 2 && gapYears >= 3;

  const reasons: string[] = [];
  reasons.push(
    count === papersCount
      ? `Appeared in ${papersCount} of ${nPapers} paper${nPapers > 1 ? 's' : ''}.`
      : `Appeared ${count} times across ${papersCount} of ${nPapers} paper${nPapers > 1 ? 's' : ''}.`,
  );
  if (lastYear !== null && ctx.latestYear !== null) {
    if (lastYear === ctx.latestYear) {
      reasons.push(`Asked in the most recent paper (${lastYear}).`);
    } else if (ctx.nextYear !== null) {
      reasons.push(`Last asked in ${lastYear}, about ${gapYears} year${gapYears > 1 ? 's' : ''} before the predicted exam.`);
    }
  }
  if (isComeback) {
    reasons.push(`Absent from the latest papers; this gap fits a ${gapYears}-year return cycle.`);
  } else if (group.recurrenceType !== 'New pattern') {
    const recReason: Record<RecurrenceType, string> = {
      'Direct repetition': 'Repeats as a direct question across papers.',
      'Modified repetition': 'Repeats with changed wording around the same concept.',
      'Numerical variation': 'Same problem type appears with different values.',
      'Concept rotation': 'Related concepts rotate across papers.',
      'New pattern': 'Single appearance so far.',
    };
    reasons.push(recReason[group.recurrenceType]);
  }
  if (coverage >= 0.6) reasons.push('High-frequency pattern in this paper history.');
  else if (coverage >= 0.4) reasons.push('Regular alternate-year pattern.');
  if (unitShare >= 12) reasons.push(`${group.unit} carries about ${Math.round(unitShare)}% of weighted marks.`);
  if (category === 'D') reasons.push('Rare in this history; keep it as a surprise-risk item.');
  if (category === 'A' && count > 0) reasons.push('Scored as very high probability from frequency and recency.');

  return {
    probability,
    category,
    confidence,
    priority,
    priorityScore,
    factors: {
      frequency: Math.round(frequencyScore * 100),
      recency: Math.round(recencyScore * 100),
      coverage: Math.round(coverage * 100),
      consistency: Math.round(consistency * 100),
      unitImportance: Math.round(unitImportance * 100),
      trend: Math.round(trendScore),
      gap: Math.round((gapBoost / 8) * 100),
    },
    recencyScore,
    frequencyScore,
    coverage,
    consistency,
    gapYears,
    gapBoost,
    trendAdj,
    lastYear,
    firstYear,
    isComeback,
    reasons: reasons.slice(0, 5),
  };
}

function buildPrediction(
  group: RawGroup,
  metrics: Metrics,
  unitLabels: Record<string, string>,
): Prediction {
  const label = unitLabels[group.unit] ?? 'Core concepts';
  return {
    id: group.id,
    text: group.canonicalQ.text,
    altText: group.canonicalQ.altText,
    canonicalAltText: group.canonicalAltText,
    unit: group.unit,
    unitTitle: label,
    marks: group.marks,
    marksMin: group.marksMin,
    marksMax: group.marksMax,
    probability: metrics.probability,
    category: metrics.category,
    confidence: metrics.confidence,
    recurrenceType: group.recurrenceType,
    reasons: metrics.reasons,
    years: group.years,
    count: group.qs.length,
    papersCount: group.paperIds.length,
    sectionLabels: group.sectionLabels,
    hasInternalChoice: group.hasInternalChoice,
    variants: group.variants,
    isComeback: metrics.isComeback,
    gapYears: metrics.gapYears,
    lastYear: metrics.lastYear,
    firstYear: metrics.firstYear,
    factors: metrics.factors,
    priority: metrics.priority,
    studyMinutes: studyMinutesFor(group.marks),
    priorityScore: metrics.priorityScore,
  };
}

function aggregateSections(papers: Paper[]): SectionPattern[] {
  const map = new Map<string, Array<{ section: PaperSection; paper: Paper }>>();
  for (const p of papers) {
    for (const s of p.sections) {
      const list = map.get(s.label) ?? [];
      list.push({ section: s, paper: p });
      map.set(s.label, list);
    }
  }
  const patterns: SectionPattern[] = [];
  for (const [label, records] of map) {
    const entries = records.map((record) => record.section);
    const titles = entries.map((e) => e.title).filter((t) => t && t !== 'Questions');
    const title = mode(titles) ?? entries[0]?.title ?? 'Questions';
    const entryQuestionCount = mode(entries.map((e) => e.questionCount)) ?? entries[0]?.questionCount ?? 0;
    const marksEachRaw = mode(entries.map((e) => e.marksEach)) ?? entries[0]?.marksEach ?? 0;
    const marksEach = marksEachRaw > 0 ? marksEachRaw : 5;

    // Keep the real mark split when a section mixes 2-mark and 5-mark questions.
    // A single "mode" mark would turn every slot into the same mark value and
    // leave the other real questions unused.
    const countsByEntry = records.map(({ section, paper }) => {
      const byId = new Map(paper.questions.map((q) => [q.id, q.marks]));
      const counts = new Map<number, number>();
      for (const id of section.questionIds) {
        const marks = byId.get(id) ?? 0;
        if (marks > 0) counts.set(marks, (counts.get(marks) ?? 0) + 1);
      }
      if (!counts.size && section.questionCount > 0) {
        counts.set(section.marksEach > 0 ? section.marksEach : 5, section.questionCount);
      }
      return counts;
    });
    const allMarks = [...new Set(countsByEntry.flatMap((counts) => [...counts.keys()]))].sort((a, b) => a - b);
    const markGroups: MarkGroup[] = allMarks.map((marks) => {
      const counts = countsByEntry.map((counts) => counts.get(marks) ?? 0).filter((count) => count > 0);
      return { marks, questionCount: mode(counts) ?? counts[0] ?? 0 };
    });
    const mixed = markGroups.length > 1;

    const questionCount = mixed
      ? markGroups.reduce((sum, group) => sum + group.questionCount, 0)
      : entryQuestionCount;
    const marksMin = mixed ? markGroups[0].marks : Math.min(...entries.map((e) => e.marksMin));
    const marksMax = mixed ? markGroups[markGroups.length - 1].marks : Math.max(...entries.map((e) => e.marksMax));
    const attemptValues = entries.map((e) => e.attemptAny).filter((v): v is number => typeof v === 'number');
    let attemptAny = mixed ? undefined : mode(attemptValues);
    if (attemptAny !== undefined && attemptAny >= questionCount) attemptAny = undefined;
    const internalChoice = entries.filter((e) => e.internalChoice).length >= Math.max(1, Math.ceil(entries.length * 0.5));
    // A section usually gives internal choice to only some of its questions.
    // Keep that real count so a predicted paper does not turn every question into an OR.
    const choiceCounts = records
      .map(({ section, paper }) => {
        const byId = new Map(paper.questions.map((q) => [q.id, q]));
        return section.questionIds.filter((id) => Boolean(byId.get(id)?.altText)).length;
      })
      .filter((count) => count > 0);
    const choiceQuestions =
      internalChoice && choiceCounts.length
        ? Math.max(1, Math.min(questionCount, mode(choiceCounts) ?? choiceCounts[0]))
        : undefined;
    const effectiveAttempts = attemptAny ?? questionCount;
    const totalMarks = mixed
      ? markGroups.reduce((sum, group) => sum + group.marks * group.questionCount, 0)
      : effectiveAttempts * marksEach;
    const patternLabel = mixed
      ? markGroups.map((group) => `${group.questionCount} × ${group.marks} Marks`).join(' + ')
      : `${questionCount} × ${marksEach} Marks`;
    const ruleBits: string[] = [
      attemptAny !== undefined ? `Attempt any ${attemptAny} of ${questionCount}` : 'Answer all',
    ];
    if (internalChoice) ruleBits.push('Internal choice');
    patterns.push({
      label,
      title,
      questionCount,
      marksEach,
      marksMin,
      marksMax,
      totalMarks,
      attemptAny,
      internalChoice,
      choiceQuestions,
      papersWithSection: entries.length,
      patternLabel,
      ruleLabel: ruleBits.join(' · '),
      markGroups: mixed ? markGroups : undefined,
    });
  }
  return patterns.sort((a, b) => a.label.localeCompare(b.label));
}

function buildGeneratedPaper(
  papers: Paper[],
  meta: AnalysisMeta,
  patterns: SectionPattern[],
  predictions: Prediction[],
  options: { exclude?: Set<string>; isPractice?: boolean } = {},
): GeneratedPaper {
  const excluded = options.exclude ?? new Set<string>();
  const isPractice = Boolean(options.isPractice);
  const used = new Set<string>();
  const sections: GeneratedPaperSection[] = [];
  const notes: string[] = [];
  let questionNumber = 1;

  patterns.forEach((pattern) => {
    const groups: MarkGroup[] = pattern.markGroups ?? [
      {
        marks: pattern.marksEach > 0 ? pattern.marksEach : 5,
        questionCount: Math.max(1, pattern.questionCount),
      },
    ];
    const mixed = groups.length > 1;
    const slots = groups.reduce((sum, group) => sum + group.questionCount, 0);
    const generated: GeneratedQuestion[] = [];

    for (const group of groups) {
      const marks = group.marks;
      const groupSlots = group.questionCount;
      if (groupSlots <= 0) continue;

      const candidates = predictions.filter(
        (p) => p.marks === marks && !used.has(p.id) && !excluded.has(p.id),
      );
      // A pattern that already lived in this section gets a small ranking push,
      // so the predicted paper keeps the section habit of the real papers.
      const rankScore = (p: (typeof candidates)[number]) =>
        p.probability + (p.sectionLabels.includes(pattern.label) ? SECTION_AFFINITY : 0);
      // When two patterns have the same score, prefer the one asked more
      // recently, then the one seen in more papers. Text order is the last resort.
      const pool = [...candidates].sort(
        (a, b) =>
          rankScore(b) - rankScore(a) ||
          b.probability - a.probability ||
          (b.lastYear ?? 0) - (a.lastYear ?? 0) ||
          b.papersCount - a.papersCount ||
          b.count - a.count ||
          a.text.localeCompare(b.text),
      );

      const main = pool.slice(0, groupSlots);
      main.forEach((p) => used.add(p.id));
      if (main.length < groupSlots) {
        const missing = groupSlots - main.length;
        notes.push(
          isPractice
            ? `Section ${pattern.label} is ${missing} question${missing === 1 ? '' : 's'} short for ${marks} marks: Set B skips the questions used in Set A, and no other verified ${marks}-mark question remains. Upload more papers to fill this section.`
            : `Section ${pattern.label} is ${missing} question${missing === 1 ? '' : 's'} short for ${marks} marks: your papers do not contain ${groupSlots} verified ${marks}-mark questions. Upload more papers to fill this section.`,
        );
      }
      // Only questions that exist in the uploaded papers go into the paper.
      // No invented filler text is added when a section has gaps.
      const groupGenerated: GeneratedQuestion[] = main.map((p) => ({
        number: questionNumber++,
        text: p.text,
        marks,
        unit: p.unit,
        probability: p.probability,
        category: p.category,
        predictionId: p.id,
      }));

      const wantChoice = pattern.internalChoice || main.some((p) => p.hasInternalChoice);
      if (wantChoice) {
        // Use OR alternatives that were printed in the source papers. No OR is
        // added when history has no alternative for a pattern.
        const choiceLimit = pattern.internalChoice
          ? Math.min(pattern.choiceQuestions ?? main.length, main.length)
          : main.length;
        let choicesLeft = choiceLimit;
        const choiceOrder = main
          .map((_, i) => i)
          .sort((a, b) => Number(main[b].hasInternalChoice) - Number(main[a].hasInternalChoice) || a - b);
        for (const i of choiceOrder) {
          if (choicesLeft <= 0) break;
          const p = main[i];
          if (!pattern.internalChoice && !p.hasInternalChoice) continue;
          const alt = p.canonicalAltText || p.altText;
          if (alt && normalizeForEquality(alt) !== normalizeForEquality(p.text)) {
            groupGenerated[i].altText = alt;
            choicesLeft -= 1;
          }
        }
      }
      generated.push(...groupGenerated);
    }

    const internalChoice = generated.some((q) => Boolean(q.altText));
    const uniformMarks = groups[0].marks;
    const actualCount = generated.length;
    const rawAttempt = !mixed && pattern.attemptAny && pattern.attemptAny < slots ? pattern.attemptAny : undefined;
    // If fewer real questions exist than the attempt rule needs, the student answers all that remain.
    const attempt = rawAttempt !== undefined && rawAttempt < actualCount ? rawAttempt : undefined;
    const marksTotal =
      attempt !== undefined ? attempt * uniformMarks : generated.reduce((sum, q) => sum + q.marks, 0);
    const actualByMarks = new Map<number, number>();
    for (const q of generated) actualByMarks.set(q.marks, (actualByMarks.get(q.marks) ?? 0) + 1);
    const actualGroups = [...actualByMarks.entries()].sort((a, b) => a[0] - b[0]);
    const groupBits = actualGroups.map(
      ([groupMarks, count]) => `${count} question${count === 1 ? '' : 's'} of ${groupMarks} marks`,
    );
    let instructionBits: string[];
    if (actualCount === 0) {
      instructionBits = ['No verified question of this mark remains in your papers for this section.'];
    } else if (mixed) {
      instructionBits = [
        `${actualCount === 1 ? 'Answer the question' : `Answer all ${actualCount} questions`}: ${groupBits.join(' and ')}.`,
        internalChoice ? 'Internal choice is provided where indicated.' : null,
      ].filter((b): b is string => Boolean(b)) as string[];
    } else {
      instructionBits = [
        attempt !== undefined
          ? `Attempt any ${attempt} of ${actualCount} questions.`
          : actualCount === 1
            ? 'Answer the question.'
            : `Answer all ${actualCount} questions.`,
        internalChoice ? 'Internal choice is provided where indicated.' : null,
        `${uniformMarks} marks each.`,
      ].filter((b): b is string => Boolean(b)) as string[];
    }

    const sectionPatternLabel =
      actualCount === 0
        ? 'No verified questions'
        : actualGroups.map(([groupMarks, count]) => `${count} × ${groupMarks} Marks`).join(' + ');

    sections.push({
      label: pattern.label,
      title: pattern.title,
      patternLabel: sectionPatternLabel,
      instruction: instructionBits.join(' '),
      questions: generated,
      marksTotal,
      marksEach: mixed ? 0 : uniformMarks,
      questionCount: actualCount,
      attemptAny: attempt,
      internalChoice,
    });
  });
  const maxMarks = sections.reduce((sum, section) => sum + section.marksTotal, 0);
  const heavyMarks = sections
    .flatMap((section) => section.questions)
    .filter((q) => q.marks >= 12)
    .reduce((sum, q) => sum + q.marks, 0);

  const predictedYear = meta.nextYear ?? new Date().getFullYear();
  const baseTitle = papers[0]?.examTitle || 'End Semester Examination';
  const cleanExam = baseTitle.replace(/\b(?:19|20)\d{2}\b/g, '').trim() || 'End Semester Examination';
  const difficulty = maxMarks > 0 && heavyMarks / maxMarks > 0.36 ? 'Moderate–High' : 'Balanced';
  return {
    title: isPractice ? 'Practice Question Paper (Set B)' : 'Predicted Question Paper',
    institution: meta.university,
    subject: meta.subject,
    paperCode: meta.paperCode,
    semester: meta.semester,
    examTitle: `${cleanExam} ${predictedYear}`,
    timeAllowed: '3 Hours',
    maxMarks,
    instructions: [
      'Marks for each question are shown against it.',
      'Follow the attempt rule printed at the start of each section.',
      'Draw neat diagrams wherever necessary.',
      'Write your answers in clear, legible handwriting.',
    ],
    sections,
    footer: isPractice
      ? 'Practice paper built by Papermind from the next-ranked patterns. Use it as a mock test, not as an official paper.'
      : 'Predicted by Papermind AI from previous year trends. Use it as a study guide, not as an official paper.',
    generatedAt: new Date().toISOString(),
    difficulty,
    predictedYear: meta.nextYear,
    isPractice,
    notes: notes.length ? notes : undefined,
  };
}

/**
 * Checks a generated paper against the detected section pattern.
 * Real gaps (short sections, missing choices, repeated questions) are reported, not hidden.
 */
export function validateGeneratedPaper(paper: GeneratedPaper, patterns: SectionPattern[]): PaperValidation {
  const checks: PaperCheck[] = [];
  const labelList = (items: Array<{ label: string }>) => items.map((item) => item.label).sort().join(', ');
  const sameSections = labelList(paper.sections) === labelList(patterns);
  checks.push({
    label: 'Section structure',
    ok: sameSections,
    detail: sameSections
      ? `${paper.sections.length} section${paper.sections.length === 1 ? ' matches' : 's match'} the detected pattern.`
      : `Detected sections: ${labelList(patterns) || 'none'}. Paper sections: ${labelList(paper.sections) || 'none'}.`,
  });

  for (const pattern of patterns) {
    const section = paper.sections.find((item) => item.label === pattern.label);
    if (!section) {
      checks.push({ label: `Section ${pattern.label}`, ok: false, detail: 'This section is missing from the paper.' });
      continue;
    }
    const expectedGroups = pattern.markGroups ?? [
      {
        marks: pattern.marksEach > 0 ? pattern.marksEach : 5,
        questionCount: Math.max(1, pattern.questionCount),
      },
    ];
    const actualByMarks = new Map<number, number>();
    for (const q of section.questions) actualByMarks.set(q.marks, (actualByMarks.get(q.marks) ?? 0) + 1);
    const expectedLabel = expectedGroups.map((group) => `${group.questionCount} × ${group.marks}`).join(' + ');
    const actualLabel = [...actualByMarks.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([marks, count]) => `${count} × ${marks}`)
      .join(' + ');
    const countsOk = expectedGroups.every(
      (group) => (actualByMarks.get(group.marks) ?? 0) === group.questionCount,
    );
    checks.push({
      label: `Section ${pattern.label} questions and marks`,
      ok: countsOk,
      detail: countsOk
        ? `${actualLabel} matches the detected pattern (${expectedLabel}).`
        : `Detected ${expectedLabel}; this paper has ${actualLabel || 'no questions'}.`,
    });
    if (pattern.internalChoice && section.questions.length > 0) {
      const sourceChoices = pattern.choiceQuestions ?? 1;
      const expectedChoices = Math.min(sourceChoices, section.questions.length);
      const actualChoices = section.questions.filter((q) => Boolean(q.altText)).length;
      if (actualChoices < expectedChoices) {
        checks.push({
          label: `Section ${pattern.label} internal choice`,
          ok: false,
          detail: `Source papers gave internal choice in about ${sourceChoices} question${
            sourceChoices === 1 ? '' : 's'
          }; this paper has ${actualChoices}.`,
        });
      }
    }
    const questionMarks = section.questions.reduce((sum, q) => sum + q.marks, 0);
    if (section.attemptAny === undefined && section.marksTotal !== questionMarks) {
      checks.push({
        label: `Section ${pattern.label} marks total`,
        ok: false,
        detail: 'The section marks total does not match the marks printed on its questions.',
      });
    }
  }

  const flat = paper.sections.flatMap((section) => section.questions);
  const usedIds = flat.map((q) => q.predictionId).filter((id): id is string => Boolean(id));
  const repeatIds = usedIds.filter((id, index) => usedIds.indexOf(id) !== index);
  const textKeys = flat.map((q) => q.text.trim().toLowerCase());
  const repeatTexts = textKeys.filter((text, index) => textKeys.indexOf(text) !== index);
  const repeatCount = Math.max(new Set(repeatIds).size, new Set(repeatTexts).size);
  checks.push({
    label: 'No repeated questions',
    ok: repeatCount === 0,
    detail:
      repeatCount === 0
        ? 'Every question and OR option is used once.'
        : `${repeatCount} question${repeatCount === 1 ? ' is' : 's are'} repeated in this paper.`,
  });
  const sectionSum = paper.sections.reduce((sum, section) => sum + section.marksTotal, 0);
  checks.push({
    label: 'Maximum marks total',
    ok: paper.maxMarks === sectionSum,
    detail:
      paper.maxMarks === sectionSum
        ? `Total is ${paper.maxMarks} marks, the sum of all sections.`
        : `Header shows ${paper.maxMarks} marks, but the sections add up to ${sectionSum}.`,
  });
  const emptyCount = flat.filter((q) => !q.text.trim() || q.marks <= 0).length;
  checks.push({
    label: 'Readable questions',
    ok: emptyCount === 0,
    detail:
      emptyCount === 0
        ? 'Every question has text and a mark value.'
        : `${emptyCount} question${emptyCount === 1 ? ' has' : 's have'} no text or no marks.`,
  });
  return { ok: checks.every((check) => check.ok), checks };
}

function buildRotations(predictions: Prediction[]): ConceptRotation[] {
  const candidates: Array<ConceptRotation & { score: number }> = [];
  for (let i = 0; i < predictions.length; i += 1) {
    for (let j = i + 1; j < predictions.length; j += 1) {
      const a = predictions[i];
      const b = predictions[j];
      if (a.unit !== b.unit) continue;
      const ka = contentKeywords(a.text);
      const kb = contentKeywords(b.text);
      const jac = jaccard(ka, kb);
      if (jac < 0.2 || jac > 0.7) continue;
      const overlap = a.years.filter((y) => b.years.includes(y)).length;
      const maxOverlap = Math.min(a.years.length, b.years.length);
      if (maxOverlap > 0 && overlap >= maxOverlap) continue;
      const score = jac + (overlap === 0 ? 0.15 : 0) - overlap * 0.03;
      candidates.push({
        a: a.text,
        b: b.text,
        unit: a.unit,
        yearsA: a.years,
        yearsB: b.years,
        note:
          overlap === 0
            ? 'These related concepts appear in different years. Prepare both as a pair.'
            : 'These related concepts rotate across papers. Prepare both as a pair.',
        score,
      });
    }
  }
  return candidates
    .sort((x, y) => y.score - x.score)
    .slice(0, 4)
    .map(({ score: _score, ...rotation }) => rotation);
}

function buildTopTopics(allQuestions: Question[], weights: YearWeights, effYearByPaper: Map<string, number>): TopicStat[] {
  const stats = new Map<string, { mentions: number; papers: Set<string>; weighted: number }>();
  for (const q of allQuestions) {
    const eff = effYearByPaper.get(q.paperId);
    const weight = eff !== undefined ? (weights.byYear.get(eff) ?? 0) : 0;
    for (const kw of unique(q.keywords)) {
      const entry = stats.get(kw) ?? { mentions: 0, papers: new Set<string>(), weighted: 0 };
      entry.mentions += 1;
      entry.papers.add(q.paperId);
      entry.weighted += weight;
      stats.set(kw, entry);
    }
  }
  const sorted = [...stats.entries()].sort(
    (a, b) => b[1].weighted - a[1].weighted || b[1].mentions - a[1].mentions || a[0].localeCompare(b[0]),
  );
  const maxWeighted = sorted[0]?.[1].weighted || 1;
  return sorted.slice(0, 8).map(([topic, s]) => ({
    topic,
    mentions: s.mentions,
    papers: s.papers.size,
    weightedScore: Math.round((s.weighted / maxWeighted) * 100),
  }));
}

function buildDistribution(allQuestions: Question[]): MarksStat[] {
  const counts = new Map<number, number>();
  for (const q of allQuestions) counts.set(q.marks, (counts.get(q.marks) ?? 0) + 1);
  const total = Math.max(1, allQuestions.length);
  return [...counts.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([marks, count]) => ({
      marks,
      label: `${marks}M`,
      questions: count,
      share: Math.round((count / total) * 100),
    }));
}

function buildYearly(papers: Paper[]): YearlyStat[] {
  const map = new Map<string, { questions: number; marks: number; sort: number }>();
  for (const p of papers) {
    const label = p.year !== null ? String(p.year) : 'Undated';
    const entry = map.get(label) ?? { questions: 0, marks: 0, sort: p.year ?? 9999 };
    entry.questions += p.questions.length;
    entry.marks += p.totalMarks;
    map.set(label, entry);
  }
  return [...map.entries()]
    .sort((a, b) => a[1].sort - b[1].sort)
    .map(([year, v]) => ({ year, questions: v.questions, marks: v.marks }));
}

type CoreResult = Omit<AnalysisResult, 'version' | 'createdAt' | 'backtest' | 'extraction'>;

function buildCore(inputPapers: Paper[]): CoreResult {
  const basePapers = inputPapers.filter((p) => p.questions.length > 0);
  if (!basePapers.length) throw new Error('No parsed questions were found in these papers.');

  const knownYears = unique(basePapers.map((p) => p.year).filter((y): y is number => y !== null)).sort(
    (a, b) => a - b,
  );
  const minKnown = knownYears[0] ?? null;
  const latestYear = knownYears.length ? knownYears[knownYears.length - 1] : null;
  const nextYear = latestYear !== null ? latestYear + 1 : null;

  const effYearByPaper = new Map<string, number>();
  let unknownIndex = 0;
  basePapers.forEach((p, idx) => {
    if (p.year !== null) {
      effYearByPaper.set(p.id, p.year);
    } else if (minKnown !== null) {
      effYearByPaper.set(p.id, minKnown - 1 - unknownIndex);
      unknownIndex += 1;
    } else {
      const base = new Date().getFullYear() - basePapers.length;
      effYearByPaper.set(p.id, base + idx);
    }
  });

  // Process papers in time order so the newest wording becomes the canonical one.
  const papers = [...basePapers].sort(
    (a, b) =>
      (effYearByPaper.get(a.id) as number) - (effYearByPaper.get(b.id) as number) ||
      a.id.localeCompare(b.id),
  );
  // PDF text layers sometimes repeat a line. The same question with the same
  // marks in the same paper must count once, or it inflates the frequency score.
  const seenQuestionKeys = new Set<string>();
  const allQuestions = papers.flatMap((p) => p.questions).filter((q) => {
    const key = `${q.paperId}|${q.marks}|${normalizeForEquality(q.text)}`;
    if (seenQuestionKeys.has(key)) return false;
    seenQuestionKeys.add(key);
    return true;
  });
  const weights = buildYearWeights(papers.map((p) => effYearByPaper.get(p.id) as number));
  const recentPaperIds = new Set(
    papers.filter((p) => weights.recentYears.has(effYearByPaper.get(p.id) as number)).map((p) => p.id),
  );
  const priorPaperIds = new Set(
    papers.filter((p) => weights.priorYears.has(effYearByPaper.get(p.id) as number)).map((p) => p.id),
  );

  const rawGroups = clusterQuestions(allQuestions);
  const assignment = assignUnits(rawGroups, papers);
  const maxMarks = Math.max(1, ...rawGroups.map((g) => g.marks));

  // Unit weight pass (needs recency, but not final probabilities).
  const unitWeightedMarks: Record<string, number> = {};
  const unitPaperMarks: Record<string, Map<string, number>> = {};
  for (const unit of assignment.unitOrder) {
    unitWeightedMarks[unit] = 0;
    unitPaperMarks[unit] = new Map<string, number>();
  }
  for (const g of rawGroups) {
    const recency = groupRecencyScore(g, weights, effYearByPaper);
    unitWeightedMarks[g.unit] = (unitWeightedMarks[g.unit] ?? 0) + g.marks * recency;
    const paperMap = unitPaperMarks[g.unit] ?? new Map<string, number>();
    for (const q of g.qs) paperMap.set(q.paperId, (paperMap.get(q.paperId) ?? 0) + q.marks);
    unitPaperMarks[g.unit] = paperMap;
  }
  const totalWeightedMarks = Object.values(unitWeightedMarks).reduce((a, b) => a + b, 0) || 1;
  const maxUnitWeighted = Math.max(1, ...Object.values(unitWeightedMarks));
  const unitImportance: Record<string, number> = {};
  const unitShare: Record<string, number> = {};
  for (const unit of assignment.unitOrder) {
    unitImportance[unit] = (unitWeightedMarks[unit] ?? 0) / maxUnitWeighted;
    unitShare[unit] = ((unitWeightedMarks[unit] ?? 0) / totalWeightedMarks) * 100;
  }

  const ctx: MetricContext = {
    papers,
    weights,
    effYearByPaper,
    recentPaperIds,
    priorPaperIds,
    nextYear,
    latestYear,
    unitImportance,
    unitShare,
    maxMarks,
  };

  const predictions: Prediction[] = rawGroups.map((g) =>
    buildPrediction(g, computeMetrics(g, ctx), assignment.unitLabels),
  );
  predictions.sort(
    (a, b) =>
      b.probability - a.probability ||
      (b.lastYear ?? 0) - (a.lastYear ?? 0) ||
      b.papersCount - a.papersCount ||
      b.count - a.count ||
      b.marks - a.marks ||
      a.text.localeCompare(b.text),
  );

  const categories: Record<Category, Prediction[]> = { A: [], B: [], C: [], D: [] };
  for (const p of predictions) categories[p.category].push(p);

  const repeated = predictions
    .filter((p) => p.count >= 2)
    .sort((a, b) => b.count - a.count || b.probability - a.probability || b.marks - a.marks);
  const comeback = predictions
    .filter((p) => p.isComeback)
    .sort((a, b) => b.gapYears - a.gapYears || b.probability - a.probability || b.count - a.count);

  const patterns = aggregateSections(papers);

  const subjects = papers.map((p) => p.subject).filter(Boolean);
  const universities = papers.map((p) => p.university).filter((u) => u && !/not detected/i.test(u));
  const semesters = papers.map((p) => p.semester).filter((s) => s && !/not detected/i.test(s));
  const codes = papers.map((p) => p.paperCode).filter((c): c is string => Boolean(c));
  const dateRangeLabel = knownYears.length === 0
    ? 'Years not detected'
    : knownYears.length === 1
      ? `${knownYears[0]}`
      : `${knownYears[0]} – ${knownYears[knownYears.length - 1]}`;
  const meta: AnalysisMeta = {
    subject: mode(subjects) ?? 'Uploaded Question Paper',
    university: mode(universities) ?? papers[0].university,
    semester: mode(semesters) ?? 'Semester not detected',
    paperCode: mode(codes),
    years: knownYears,
    latestYear,
    nextYear,
    totalPapers: papers.length,
    totalQuestions: allQuestions.length,
    totalMarks: papers.reduce((sum, p) => sum + p.totalMarks, 0),
    dateRangeLabel,
  };

  // Full unit analyses with expected marks and predicted questions.
  const units: UnitAnalysis[] = assignment.unitOrder.map((unit, idx) => {
    const perPaper = [...(unitPaperMarks[unit]?.values() ?? [])].filter((v) => v > 0);
    const weighted = unitWeightedMarks[unit] ?? 0;
    const unitPreds = predictions
      .filter((p) => p.unit === unit)
      .sort(
        (a, b) =>
          b.probability - a.probability || b.count - a.count || b.marks - a.marks || a.text.localeCompare(b.text),
      );
    const unitQs = rawGroups.filter((g) => g.unit === unit).flatMap((g) => g.qs);
    const topics = countKeywordSets(unitQs.map((q) => q.keywords));
    return {
      unit,
      label: assignment.unitLabels[unit] ?? 'Core concepts',
      shortLabel: assignment.unitLabels[unit]?.startsWith('Core ideas') ? unit : (assignment.unitLabels[unit] ?? unit),
      keywords: (assignment.unitKeywords[unit] ?? topics).slice(0, 6),
      importanceScore: Math.round((unitWeightedMarks[unit] / maxUnitWeighted) * 100),
      weightedMarks: Math.round(weighted),
      marksShare: Math.round(((weighted / totalWeightedMarks) * 100 + Number.EPSILON) * 10) / 10,
      expectedMarks: Math.round(weighted),
      expectedMarksMin: perPaper.length ? Math.min(...perPaper) : 0,
      expectedMarksMax: perPaper.length ? Math.max(...perPaper) : 0,
      questionCount: unitPreds.length,
      predicted: unitPreds,
      colorIndex: idx,
    };
  });

  const paper = buildGeneratedPaper(papers, meta, patterns, predictions);
  // Set B skips every pattern already used in the predicted paper.
  const usedInPaper = new Set<string>();
  for (const q of paper.sections.flatMap((s) => s.questions)) {
    if (q.predictionId) usedInPaper.add(q.predictionId);
  }
  const practicePaper = buildGeneratedPaper(papers, meta, patterns, predictions, {
    exclude: usedInPaper,
    isPractice: true,
  });

  const rotations = buildRotations(predictions);
  const repeatedQids = new Set(rawGroups.filter((g) => g.qs.length >= 2).flatMap((g) => g.qs.map((q) => q.id)));
  const repeatQuestionShare = allQuestions.length
    ? Math.round((allQuestions.filter((q) => repeatedQids.has(q.id)).length / allQuestions.length) * 100)
    : 0;

  const paperPreds = paper.sections.flatMap((s) => s.questions);
  const predById = new Map(predictions.map((p) => [p.id, p]));
  let stableMarks = 0;
  let redMarks = 0;
  let paperMarks = 0;
  for (const q of paperPreds) {
    paperMarks += q.marks;
    const p = q.predictionId ? predById.get(q.predictionId) : undefined;
    if (!p) continue;
    if (p.count >= 2 || p.category === 'A' || p.category === 'B') stableMarks += q.marks;
    if (p.category === 'A') redMarks += q.marks;
  }
  const patternStability = paperMarks ? Math.round((stableMarks / paperMarks) * 100) : 0;
  const topForAverage = predictions.slice(0, 5);
  const averageTopProbability = topForAverage.length
    ? Math.round(topForAverage.reduce((sum, p) => sum + p.probability, 0) / topForAverage.length)
    : 0;

  const summary: AnalysisSummary = {
    veryHighCount: categories.A.length,
    highCount: categories.B.length,
    comebackCount: comeback.length,
    uniquePatterns: predictions.length,
    repeatedPatterns: repeated.length,
    repeatQuestionShare,
    patternStability,
    averageTopProbability,
    directCount: predictions.filter((p) => p.recurrenceType === 'Direct repetition').length,
    modifiedCount: predictions.filter((p) => p.recurrenceType === 'Modified repetition').length,
    numericalCount: predictions.filter((p) => p.recurrenceType === 'Numerical variation').length,
    rotationCount: rotations.length,
    mustStudyMarks: redMarks,
    mustStudyMinutes: categories.A.reduce((sum, p) => sum + p.studyMinutes, 0),
  };

  return {
    meta,
    papers,
    predictions,
    categories,
    repeated,
    comeback,
    units,
    sections: patterns,
    marksDistribution: buildDistribution(allQuestions),
    yearly: buildYearly(papers),
    topTopics: buildTopTopics(allQuestions, weights, effYearByPaper),
    paper,
    practicePaper,
    summary,
    rotations,
  };
}

/** Same rule the backtest uses to say a predicted question covers a real one. */
function coversQuestion(
  predText: string,
  predMarks: number,
  testText: string,
  testMarks: number,
  testKeywords: string[],
): boolean {
  if (hasConfusableConflict(testText, predText)) return false;
  // Same marks need a normal wording match. Different marks need almost the
  // same wording, because a moved question is still covered by study of it.
  const need = predMarks === testMarks ? GROUP_THRESHOLD : CROSS_MARKS_THRESHOLD;
  return questionMatchScore(testKeywords, contentKeywords(predText)) >= need;
}

interface CalibrationSample {
  probability: number;
  appeared: boolean;
}

interface FoldResult {
  fold: BacktestFold;
  samples: CalibrationSample[];
}

function calibrationBands(samples: CalibrationSample[]): { bands: CalibrationBand[]; note: string } {
  const bandDefs = [
    { band: '85–100%', from: 85, to: 101 },
    { band: '70–84%', from: 70, to: 85 },
    { band: '50–69%', from: 50, to: 70 },
    { band: 'Below 50%', from: 0, to: 50 },
  ];
  const bands: CalibrationBand[] = [];
  for (const def of bandDefs) {
    const inBand = samples.filter((s) => s.probability >= def.from && s.probability < def.to);
    if (!inBand.length) continue;
    bands.push({
      band: def.band,
      predictions: inBand.length,
      meanProbability: Math.round(inBand.reduce((sum, s) => sum + s.probability, 0) / inBand.length),
      observedRate: Math.round((inBand.filter((s) => s.appeared).length / inBand.length) * 100),
    });
  }
  const note =
    samples.length < 30
      ? `Only ${samples.length} held-out pattern check${samples.length === 1 ? ' is' : 's are'} available, so these bands are a rough guide. Upload more years for a stable check.`
      : 'Each band compares the average score with how often those patterns appeared in the held-out papers. High scores should appear more often than low scores. If a band breaks that order, the ranking is weaker than its score suggests.';
  return { bands, note };
}

function evaluateFold(testPaper: Paper, trainPapers: Paper[]): FoldResult | null {
  let trainCore: CoreResult;
  try {
    trainCore = buildCore(trainPapers);
  } catch {
    return null;
  }
  const predicted = trainCore.paper.sections.flatMap((s) => s.questions);
  if (!predicted.length) return null;

  const trainQuestions = trainPapers.flatMap((p) => p.questions);
  const testQuestions = testPaper.questions.map((q) => ({ q, keywords: contentKeywords(q.text) }));
  const predictedKeywords = predicted.map((p) => contentKeywords(p.text));
  const predictedAltKeywords = predicted.map((p) => (p.altText ? contentKeywords(p.altText) : null));

  let hitCount = 0;
  let hitMarks = 0;
  let repeatMarks = 0;
  let totalMarks = 0;
  for (const { q, keywords: qKeywords } of testQuestions) {
    totalMarks += q.marks;
    let isHit = false;
    for (let i = 0; i < predicted.length; i += 1) {
      if (hasConfusableConflict(q.text, predicted[i].text)) continue;
      const need = predicted[i].marks === q.marks ? GROUP_THRESHOLD : CROSS_MARKS_THRESHOLD;
      const mainMatch = questionMatchScore(qKeywords, predictedKeywords[i]) >= need;
      const altMatch =
        predictedAltKeywords[i] !== null &&
        questionMatchScore(qKeywords, predictedAltKeywords[i] as string[]) >= need;
      if (mainMatch || altMatch) {
        isHit = true;
        break;
      }
    }
    if (isHit) {
      hitCount += 1;
      hitMarks += q.marks;
    }
    const repeatedBefore = trainQuestions.some(
      (t) =>
        t.marks === q.marks &&
        !hasConfusableConflict(q.text, t.text) &&
        questionMatchScore(qKeywords, contentKeywords(t.text)) >= GROUP_THRESHOLD,
    );
    if (repeatedBefore) repeatMarks += q.marks;
  }

  // Precision: of the real pattern questions placed in the predicted paper,
  // how many actually appear in the held-out paper? Filler slots are skipped.
  let predictedReal = 0;
  let predictedHit = 0;
  for (const p of predicted) {
    if (!p.predictionId) continue;
    predictedReal += 1;
    const options = p.altText ? [p.text, p.altText] : [p.text];
    const hit = testQuestions.some(({ q, keywords }) =>
      options.some((text) => coversQuestion(text, p.marks, q.text, q.marks, keywords)),
    );
    if (hit) predictedHit += 1;
  }

  // Calibration: compare every ranked pattern's probability with what happened
  // in the held-out paper. Also check how many of the top 10 patterns appeared.
  let brierSum = 0;
  let topCount = 0;
  let topHits = 0;
  const samples: CalibrationSample[] = [];
  trainCore.predictions.forEach((p, index) => {
    const entries: Array<{ text: string; marks: number }> = [];
    for (const v of p.variants) {
      entries.push({ text: v.text, marks: v.marks });
      if (v.altText) entries.push({ text: v.altText, marks: v.marks });
    }
    if (!entries.length) entries.push({ text: p.text, marks: p.marks });
    const appeared = testQuestions.some(({ q, keywords }) =>
      entries.some((e) => coversQuestion(e.text, e.marks, q.text, q.marks, keywords)),
    );
    brierSum += Math.pow(p.probability / 100 - (appeared ? 1 : 0), 2);
    samples.push({ probability: p.probability, appeared });
    if (index < 10) {
      topCount += 1;
      if (appeared) topHits += 1;
    }
  });

  const count = testPaper.questions.length;
  const trainYears = unique(trainPapers.map((p) => p.year).filter((y): y is number => y !== null)).sort(
    (a, b) => a - b,
  );
  return {
    fold: {
      testYear: testPaper.year ?? undefined,
      trainYears,
      questionHitRate: count ? Math.round((hitCount / count) * 100) : 0,
      marksHitRate: totalMarks ? Math.round((hitMarks / totalMarks) * 100) : 0,
      repeatCoverage: totalMarks ? Math.round((repeatMarks / totalMarks) * 100) : 0,
      precision: predictedReal ? Math.round((predictedHit / predictedReal) * 100) : 0,
      top10HitRate: topCount ? Math.round((topHits / topCount) * 100) : 0,
      brierScore: trainCore.predictions.length
        ? Math.round((brierSum / trainCore.predictions.length) * 1000) / 1000
        : 0,
      predictedCount: predicted.length,
      actualCount: count,
    },
    samples,
  };
}

function runBacktest(inputPapers: Paper[]): BacktestReport {
  const papers = inputPapers.filter((p) => p.questions.length > 0);
  const unavailable = (note: string): BacktestReport => ({
    available: false,
    foldCount: 0,
    folds: [],
    questionHitRate: 0,
    marksHitRate: 0,
    repeatCoverage: 0,
    predictedCount: 0,
    actualCount: 0,
    note,
  });
  if (papers.length < 2) {
    return unavailable('Upload at least two papers to backtest the predictor on a held-out year.');
  }

  const dated = papers.filter((p) => p.year !== null).sort((a, b) => (a.year ?? 0) - (b.year ?? 0));
  const folds: BacktestFold[] = [];
  const samples: CalibrationSample[] = [];
  const addResult = (result: FoldResult | null) => {
    if (!result) return;
    folds.push(result.fold);
    samples.push(...result.samples);
  };

  // Rolling backtest: hold out each dated paper that has at least two earlier
  // papers to learn from. A fold never trains on a later paper.
  for (let i = 2; i < dated.length; i += 1) {
    const testPaper = dated[i];
    const testYear = testPaper.year as number;
    const trainPapers = papers.filter((p) => p.id !== testPaper.id && (p.year === null || p.year < testYear));
    if (trainPapers.length < 2) continue;
    addResult(evaluateFold(testPaper, trainPapers));
  }

  // With fewer dated papers, fall back to one held-out test on the latest paper.
  if (!folds.length) {
    const testPaper = dated.length >= 2 ? dated[dated.length - 1] : papers[papers.length - 1];
    const trainPapers = papers.filter((p) => p.id !== testPaper.id);
    if (trainPapers.length) {
      addResult(evaluateFold(testPaper, trainPapers));
    }
  }

  if (!folds.length) return unavailable('The earlier papers did not produce a usable training model.');

  const avg = (pick: (fold: BacktestFold) => number) =>
    Math.round(folds.reduce((sum, fold) => sum + pick(fold), 0) / folds.length);
  const calibration = calibrationBands(samples);
  const latest = folds[folds.length - 1];
  const yearsLabel =
    folds.length === 1
      ? latest.testYear !== undefined
        ? `the ${latest.testYear} paper`
        : 'the last uploaded paper'
      : `${folds.length} papers (${folds.map((fold) => fold.testYear ?? '?').join(', ')})`;
  return {
    available: true,
    testYear: latest.testYear,
    trainYears: latest.trainYears,
    foldCount: folds.length,
    folds,
    questionHitRate: avg((fold) => fold.questionHitRate),
    marksHitRate: avg((fold) => fold.marksHitRate),
    repeatCoverage: avg((fold) => fold.repeatCoverage),
    precision: avg((fold) => fold.precision ?? 0),
    top10HitRate: avg((fold) => fold.top10HitRate ?? 0),
    brierScore: Math.round((folds.reduce((sum, fold) => sum + (fold.brierScore ?? 0), 0) / folds.length) * 1000) / 1000,
    calibration: calibration.bands,
    calibrationNote: calibration.note,
    predictedCount: folds.reduce((sum, fold) => sum + fold.predictedCount, 0),
    actualCount: folds.reduce((sum, fold) => sum + fold.actualCount, 0),
    note:
      folds.length === 1
        ? `Held out ${yearsLabel} and built a fresh predicted paper from ${
            latest.trainYears.length
              ? `${latest.trainYears.length} earlier paper${latest.trainYears.length > 1 ? 's' : ''}`
              : 'the earlier papers'
          }. The scores show how often that paper covered the held-out questions.`
        : `Held out ${yearsLabel} one at a time. Each test learned only from papers before that year, then a fresh predicted paper was checked against the real paper. The scores are the average across all ${folds.length} tests.`,
  };
}

export function analyzePapers(
  papers: Paper[],
  extraction: { files: ExtractedFileInfo[]; warnings: string[] },
): AnalysisResult {
  const core = buildCore(papers);
  const backtest = runBacktest(papers);
  return {
    version: ANALYSIS_VERSION,
    createdAt: new Date().toISOString(),
    ...core,
    backtest,
    extraction,
  };
}
