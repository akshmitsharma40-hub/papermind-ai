export type Category = 'A' | 'B' | 'C' | 'D';
export type Confidence = 'Very High' | 'High' | 'Moderate' | 'Low';
export type Priority = 'red' | 'orange' | 'yellow' | 'green';
export type RecurrenceType =
  | 'Direct repetition'
  | 'Modified repetition'
  | 'Numerical variation'
  | 'Concept rotation'
  | 'New pattern';

export type QuestionType =
  | 'Very Short Answer'
  | 'Short Answer'
  | 'Medium Answer'
  | 'Long Answer';

export interface Question {
  id: string;
  paperId: string;
  year: number | null;
  number: string;
  text: string;
  altText?: string;
  marks: number;
  marksInferred?: boolean;
  sectionLabel: string;
  sectionTitle: string;
  unit: string;
  unitTitle?: string;
  topic?: string;
  keywords: string[];
  rawNumbers: string[];
  sourceFile: string;
}

export interface PaperSection {
  label: string;
  title: string;
  questionIds: string[];
  questionCount: number;
  marksEach: number;
  marksMin: number;
  marksMax: number;
  totalMarks: number;
  attemptAny?: number;
  internalChoice: boolean;
  patternLabel: string;
}

export interface Paper {
  id: string;
  fileName: string;
  fileType: string;
  year: number | null;
  subject: string;
  university: string;
  semester: string;
  paperCode?: string;
  examTitle: string;
  questions: Question[];
  sections: PaperSection[];
  totalMarks: number;
  unitTitles: Record<string, string>;
  extractionNote?: string;
  ocrUsed?: boolean;
}

export interface QuestionVariant {
  questionId: string;
  paperId: string;
  year: number | null;
  text: string;
  altText?: string;
  marks: number;
  sectionLabel: string;
  sectionTitle: string;
  unit: string;
  fileName: string;
}

export interface ScoreFactors {
  frequency: number;
  recency: number;
  coverage: number;
  consistency: number;
  unitImportance: number;
  trend: number;
  gap: number;
}

export interface Prediction {
  id: string;
  text: string;
  altText?: string;
  canonicalAltText?: string;
  unit: string;
  unitTitle: string;
  marks: number;
  marksMin: number;
  marksMax: number;
  probability: number;
  category: Category;
  confidence: Confidence;
  recurrenceType: RecurrenceType;
  reasons: string[];
  years: number[];
  count: number;
  papersCount: number;
  sectionLabels: string[];
  hasInternalChoice: boolean;
  variants: QuestionVariant[];
  isComeback: boolean;
  gapYears: number;
  lastYear: number | null;
  firstYear: number | null;
  factors: ScoreFactors;
  priority: Priority;
  studyMinutes: number;
  priorityScore: number;
}

export interface MarkGroup {
  marks: number;
  questionCount: number;
}

export interface SectionPattern {
  label: string;
  title: string;
  questionCount: number;
  marksEach: number;
  marksMin: number;
  marksMax: number;
  totalMarks: number;
  attemptAny?: number;
  internalChoice: boolean;
  /** Typical number of questions with an OR choice in the source papers' sections. */
  choiceQuestions?: number;
  papersWithSection: number;
  patternLabel: string;
  ruleLabel: string;
  /** Present when a section carries more than one mark value (for example 2 and 5 marks). */
  markGroups?: MarkGroup[];
}

export interface UnitAnalysis {
  unit: string;
  label: string;
  shortLabel: string;
  keywords: string[];
  importanceScore: number;
  weightedMarks: number;
  marksShare: number;
  expectedMarks: number;
  expectedMarksMin: number;
  expectedMarksMax: number;
  questionCount: number;
  predicted: Prediction[];
  colorIndex: number;
}

export interface TopicStat {
  topic: string;
  mentions: number;
  papers: number;
  weightedScore: number;
}

export interface YearlyStat {
  year: string;
  questions: number;
  marks: number;
}

export interface MarksStat {
  marks: number;
  label: string;
  questions: number;
  share: number;
}

export interface GeneratedQuestion {
  number: number;
  text: string;
  altText?: string;
  marks: number;
  unit: string;
  probability: number;
  category: Category;
  predictionId?: string;
}

export interface GeneratedPaperSection {
  label: string;
  title: string;
  patternLabel: string;
  instruction: string;
  questions: GeneratedQuestion[];
  marksTotal: number;
  marksEach: number;
  questionCount: number;
  attemptAny?: number;
  internalChoice: boolean;
}

export interface GeneratedPaper {
  title: string;
  institution: string;
  subject: string;
  paperCode?: string;
  semester: string;
  examTitle: string;
  timeAllowed: string;
  maxMarks: number;
  instructions: string[];
  sections: GeneratedPaperSection[];
  footer: string;
  generatedAt: string;
  difficulty: string;
  predictedYear: number | null;
  isPractice?: boolean;
  /** Gaps reported when there are not enough verified questions to fill the pattern. */
  notes?: string[];
}

export interface PaperCheck {
  label: string;
  ok: boolean;
  detail: string;
}

export interface PaperValidation {
  ok: boolean;
  checks: PaperCheck[];
}

export interface BacktestFold {
  testYear?: number;
  trainYears: number[];
  questionHitRate: number;
  marksHitRate: number;
  repeatCoverage: number;
  /** Share of the predicted paper's real questions that appeared in the held-out paper. */
  precision?: number;
  /** Share of the top 10 ranked patterns that appeared in the held-out paper. */
  top10HitRate?: number;
  /** Mean squared error of the predicted probabilities. Lower is better. */
  brierScore?: number;
  predictedCount: number;
  actualCount: number;
}

export interface CalibrationBand {
  band: string;
  /** Number of held-out pattern checks in this band. */
  predictions: number;
  /** Average score given to the patterns in this band. */
  meanProbability: number;
  /** Share of those patterns that appeared in the held-out paper. */
  observedRate: number;
}

export interface BacktestReport {
  available: boolean;
  testYear?: number;
  trainYears?: number[];
  foldCount: number;
  folds: BacktestFold[];
  questionHitRate: number;
  marksHitRate: number;
  repeatCoverage: number;
  precision?: number;
  top10HitRate?: number;
  brierScore?: number;
  /** Score bands compared with real held-out outcomes. Absent in analyses saved before this check existed. */
  calibration?: CalibrationBand[];
  calibrationNote?: string;
  predictedCount: number;
  actualCount: number;
  note: string;
}

export interface ExtractedFileInfo {
  name: string;
  type: string;
  status: 'ok' | 'partial' | 'failed';
  note?: string;
}

export interface AnalysisMeta {
  subject: string;
  university: string;
  semester: string;
  paperCode?: string;
  years: number[];
  latestYear: number | null;
  nextYear: number | null;
  totalPapers: number;
  totalQuestions: number;
  totalMarks: number;
  dateRangeLabel: string;
}

export interface AnalysisSummary {
  veryHighCount: number;
  highCount: number;
  comebackCount: number;
  uniquePatterns: number;
  repeatedPatterns: number;
  repeatQuestionShare: number;
  patternStability: number;
  averageTopProbability: number;
  directCount: number;
  modifiedCount: number;
  numericalCount: number;
  rotationCount: number;
  mustStudyMarks: number;
  mustStudyMinutes: number;
}

export interface ConceptRotation {
  a: string;
  b: string;
  unit: string;
  yearsA: number[];
  yearsB: number[];
  note: string;
}

export interface AnalysisResult {
  version: number;
  createdAt: string;
  meta: AnalysisMeta;
  papers: Paper[];
  predictions: Prediction[];
  categories: Record<Category, Prediction[]>;
  repeated: Prediction[];
  comeback: Prediction[];
  units: UnitAnalysis[];
  sections: SectionPattern[];
  marksDistribution: MarksStat[];
  yearly: YearlyStat[];
  topTopics: TopicStat[];
  paper: GeneratedPaper;
  practicePaper: GeneratedPaper;
  backtest: BacktestReport;
  summary: AnalysisSummary;
  rotations: ConceptRotation[];
  extraction: { files: ExtractedFileInfo[]; warnings: string[] };
}
