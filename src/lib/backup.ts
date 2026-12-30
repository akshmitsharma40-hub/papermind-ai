import type { AnalysisResult } from '../types';
import { ANALYSIS_VERSION } from './analyze';
import { loadExamDate, loadProgress, progressScope, saveExamDate, saveProgress } from './study';

export interface BackupStudy {
  done: string[];
  examDate: string;
}

export interface AnalysisBackup extends AnalysisResult {
  study?: BackupStudy;
}

export function isAnalysisBackup(value: unknown): value is AnalysisResult {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<AnalysisResult>;
  return (
    v.version === ANALYSIS_VERSION &&
    Boolean(v.meta) &&
    Array.isArray(v.papers) &&
    Array.isArray(v.predictions) &&
    Array.isArray(v.repeated) &&
    Array.isArray(v.comeback) &&
    Array.isArray(v.sections) &&
    Array.isArray(v.units) &&
    Boolean(v.paper) &&
    Boolean(v.practicePaper) &&
    Boolean(v.backtest) &&
    Boolean(v.summary)
  );
}

/** Turns a wrong file into a short, plain message for the student. */
export function backupErrorMessage(parsed: unknown): string {
  const version =
    parsed && typeof parsed === 'object' ? (parsed as { version?: unknown }).version : undefined;
  if (version !== undefined && version !== ANALYSIS_VERSION) {
    return 'This backup was made by an older version of Papermind. Upload your papers again to build a new analysis.';
  }
  return 'This file is not a Papermind backup. Choose a file that ends in _papermind_backup.json.';
}

/** The backup file holds the analysis plus the student's ticks and exam date. */
export function buildBackup(analysis: AnalysisResult): AnalysisBackup {
  return {
    ...analysis,
    study: {
      done: [...loadProgress(progressScope(analysis.meta))],
      examDate: loadExamDate(),
    },
  };
}

/**
 * Checks a backup file and puts its ticks and exam date into this browser.
 * Returns null when the file is not a valid backup for this app version.
 */
export function restoreBackup(value: unknown): { analysis: AnalysisResult; done: number } | null {
  if (!isAnalysisBackup(value)) return null;
  const analysis = value;
  const study = (value as AnalysisBackup).study;
  if (study && typeof study === 'object') {
    const known = new Set(analysis.predictions.map((p) => p.id));
    const done = Array.isArray(study.done)
      ? new Set(study.done.filter((id): id is string => typeof id === 'string' && known.has(id)))
      : new Set<string>();
    saveProgress(progressScope(analysis.meta), done);
    if (typeof study.examDate === 'string') {
      if (study.examDate === '' || /^\d{4}-\d{2}-\d{2}$/.test(study.examDate)) {
        saveExamDate(study.examDate);
      }
    }
    return { analysis, done: done.size };
  }
  return { analysis, done: 0 };
}
