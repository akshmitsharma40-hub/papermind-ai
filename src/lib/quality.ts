/**
 * Estimates how much a block of text looks like real exam-paper language.
 * It is used to catch garbled OCR output and broken PDF text layers before
 * they reach the prediction engine.
 */
export interface TextQuality {
  /** 0 to 1. Higher means cleaner, more readable text. */
  score: number;
  /** Share of non-space characters that are not letters or digits. */
  symbolRatio: number;
  /** Share of word tokens that look like garbage. */
  junkRatio: number;
  /** Tokens that contain at least one letter or digit. */
  tokens: number;
  /** Non-space characters. */
  chars: number;
  verdict: 'good' | 'weak' | 'unreadable';
}

/** At or above this score, text is treated as clean. */
export const QUALITY_GOOD = 0.74;
/** Below this score, text is treated as garbled and is not used. */
export const QUALITY_USABLE = 0.62;
/** Below this score, OCR text should be repaired by AI before it is used. */
export const QUALITY_AI_TRIGGER = 0.84;

const JUNK_SYMBOLS = /[~\\|{}`^°¬§©®]/;
const STRONG_PUNCTUATION = /[!?]{2,}|[;:,.]{2,}/;
const VOWEL = /[aeiouy]/;

function looksLikeJunkToken(token: string): boolean {
  if (JUNK_SYMBOLS.test(token) || STRONG_PUNCTUATION.test(token)) return true;
  const hasLetter = /[A-Za-z]/.test(token);
  if (!hasLetter) return false;

  // A plain word, a hyphenated word, or a word with an apostrophe.
  if (/^[A-Za-z]+(?:['’-][A-Za-z]+)*$/.test(token)) {
    if (token.length >= 4) {
      const word = token.replace(/['’-].*$/, '');
      const upper = /^[A-Z0-9.+-]+$/.test(word);
      if (!upper && !VOWEL.test(word)) return true;
      if (/[bcdfghjklmnpqrstvwxz]{5,}/i.test(word)) return true;
      if (/([a-z])\1\1/i.test(word)) return true;
    }
    return false;
  }

  // Codes, labels, and formulas that show up in real papers: Q1, CS-301, B-tree,
  // CO2, O(n), 5(a), i.e, M.Tech, 10%.
  if (/^[A-Za-z]*\d+[A-Za-z0-9+\-/%().]*$/.test(token)) return false;
  if (/^\(?[A-Za-z0-9]+\)[.,;:?]?$/.test(token)) return false;
  if (/^[A-Za-z]{1,4}(?:\.[A-Za-z]{1,4})+[.,;:?]?$/.test(token)) return false;
  if (/^[A-Za-z]+(?:[-'][A-Za-z]+)+[.,;:?]?$/.test(token)) return false;
  if (/^[+\-*/=<>^]+$/.test(token)) return false;

  // Anything else is letters glued to odd symbols, which is typical of bad OCR.
  return true;
}

/** Counts lines that start like a numbered exam question. */
export function countQuestionStarts(text: string): number {
  return (text.match(/(?:^|\n)\s*\(?(?:Q\.?\s*)?\d{1,2}\s*[.)]\s+[A-Z(]/g) ?? []).length;
}

/**
 * Counts question-like line starts more loosely. OCR often changes "Q4."
 * into "Qu.", "Qa.", "(04" or "O4.". When many lines look like questions but
 * few have a clean number, the text needs repair.
 */
export function countLooseQuestionStarts(text: string): number {
  return (text.match(/(?:^|\n)\s*\(?(?:Q[A-Za-z0-9]{0,2}|\d{1,2})\s*[.)]?\s+[A-Z(]/g) ?? []).length;
}

/**
 * Detects text that is probably bad OCR even when it still contains many
 * normal words. Long merged lines, many junk tokens, and weak scores are the
 * usual signs of a broken scan or a broken hidden PDF text layer.
 */
export function looksGarbled(text: string): boolean {
  const quality = assessTextQuality(text);
  if (quality.chars < 80) return false;
  if (quality.score < QUALITY_AI_TRIGGER) return true;
  if (quality.junkRatio > 0.035) return true;
  if (quality.symbolRatio > 0.16) return true;
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.some((line) => line.length > 240)) return true;
  if (lines.some((line) => countQuestionStarts(line) >= 2)) return true;
  const strictStarts = countQuestionStarts(text);
  const looseStarts = countLooseQuestionStarts(text);
  if (looseStarts >= 4 && strictStarts < looseStarts * 0.75) return true;
  return false;
}

export function assessTextQuality(text: string): TextQuality {
  const compact = text.replace(/\s+/g, '');
  const chars = compact.length;
  const letters = (compact.match(/[A-Za-z]/g) ?? []).length;
  const digits = (compact.match(/[0-9]/g) ?? []).length;
  const symbolRatio = chars ? 1 - (letters + digits) / chars : 1;

  const tokens = text.replace(/[‘’“”]/g, '')
    .split(/\s+/)
    .map((raw) => raw.replace(/^[("'[\-–—]+|[)"'\].,;:?!\-–—]+$/g, ''))
    .filter((token) => /[A-Za-z0-9]/.test(token));

  let junk = 0;
  let longWords = 0;
  for (const token of tokens) {
    if (looksLikeJunkToken(token)) {
      junk += 1;
    } else if (/^[A-Za-z]{5,}(?:['’-][A-Za-z]+)*$/.test(token)) {
      longWords += 1;
    }
  }

  const tokenCount = tokens.length;
  const junkRatio = tokenCount ? junk / tokenCount : 0;
  const wordRatio = 1 - junkRatio;
  // Real exam text has plenty of normal words of five or more letters.
  // OCR noise usually breaks into short fragments and stray letters.
  const longWordShare = tokenCount ? longWords / tokenCount : 0;
  const baseScore =
    wordRatio * 0.55 +
    (1 - Math.min(1, symbolRatio / 0.25)) * 0.25 +
    (1 - Math.min(1, junkRatio / 0.5)) * 0.2;
  const lengthFactor = 0.55 + 0.45 * Math.min(1, longWordShare / 0.2);
  const score = Math.max(0, Math.min(1, baseScore * lengthFactor));

  const rounded = Math.round(score * 1000) / 1000;
  let verdict: TextQuality['verdict'] = 'good';
  if (chars < 20 || rounded < QUALITY_USABLE) verdict = 'unreadable';
  else if (rounded < QUALITY_GOOD) verdict = 'weak';

  return {
    score: rounded,
    symbolRatio: Math.round(symbolRatio * 1000) / 1000,
    junkRatio: Math.round(junkRatio * 1000) / 1000,
    tokens: tokenCount,
    chars,
    verdict,
  };
}
