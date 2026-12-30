/**
 * Rebuilds readable text lines from PDF text items.
 * This file has no browser or bundler imports, so it can be tested in Node.
 */

export interface PdfTextItem {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
  hasEOL?: boolean;
  dir?: string;
}

export interface PdfPageGeometry {
  width?: number;
  height?: number;
  transform?: number[];
}

interface PdfTextRow {
  x: number;
  y: number;
  width: number;
  height: number;
  str: string;
}

/** Multiplies two PDF matrices [a, b, c, d, e, f]. */
function multiplyMatrix(m1: number[], m2: number[]): number[] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

/**
 * Turns raw text items into rows in page display space. The page viewport
 * transform makes rotated pages read in the right direction.
 */
function textRows(items: PdfTextItem[], geometry?: PdfPageGeometry): PdfTextRow[] {
  const rows: PdfTextRow[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (typeof item.str !== 'string' || !item.str.trim()) continue;
    const tr = item.transform;
    if (!tr || tr.length < 6) continue;
    const display = geometry?.transform ? multiplyMatrix(geometry.transform, tr) : tr;
    const x = display[4];
    const y = display[5];
    const height = Math.max(
      1,
      Math.hypot(tr[2], tr[3]) || Math.hypot(tr[0], tr[1]) || item.height || 10,
    );
    const width =
      typeof item.width === 'number' && item.width > 0
        ? item.width
        : item.str.length * height * 0.5;
    // Some PDFs draw the same run twice (for example, a fake bold effect).
    const key = `${Math.round(x * 2)}|${Math.round(y * 2)}|${item.str}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ x, y, width, height, str: item.str });
  }
  return rows;
}

/**
 * Joins rows into lines. Rows on one line are ordered by x. A space is added
 * only when the gap between two runs is wider than a normal letter gap, so
 * words split by kerning stay together.
 */
function joinPdfLines(rows: PdfTextRow[]): string {
  const sorted = [...rows].sort((a, b) => a.y - b.y || a.x - b.x);
  const groups: PdfTextRow[][] = [];
  for (const row of sorted) {
    const last = groups[groups.length - 1];
    const anchor = last?.[0];
    const tolerance = anchor ? Math.max(2.5, Math.min(anchor.height, row.height) * 0.4) : 0;
    if (last && Math.abs(row.y - anchor.y) <= tolerance) {
      last.push(row);
    } else {
      groups.push([row]);
    }
  }
  const lines: string[] = [];
  for (const group of groups) {
    group.sort((a, b) => a.x - b.x);
    let line = '';
    let prevEnd = 0;
    let prevHeight = group[0]?.height ?? 10;
    for (const row of group) {
      const piece = row.str;
      if (!line) {
        line = piece;
      } else if (/\s$/.test(line) || /^\s/.test(piece)) {
        line += piece;
      } else {
        const gap = row.x - prevEnd;
        const threshold = Math.max(0.75, Math.min(prevHeight, row.height) * 0.16);
        line += gap > threshold ? ` ${piece}` : piece;
      }
      prevEnd = row.x + row.width;
      prevHeight = row.height;
    }
    const clean = line.replace(/\s+/g, ' ').trim();
    if (clean) lines.push(clean);
  }
  return lines.join('\n');
}

/** Finds an empty vertical band in the middle of the page that can split columns. */
function findColumnGutter(rows: PdfTextRow[], pageWidth: number): number | null {
  if (rows.length < 12) return null;
  const start = pageWidth * 0.3;
  const end = pageWidth * 0.7;
  const step = Math.max(1, pageWidth / 400);
  let bestStart = start;
  let bestEnd = start;
  let runStart: number | null = null;
  for (let g = start; g <= end; g += step) {
    const covered = rows.some((r) => g >= r.x && g <= r.x + r.width);
    if (!covered) {
      if (runStart === null) runStart = g;
      if (g - runStart > bestEnd - bestStart) {
        bestStart = runStart;
        bestEnd = g;
      }
    } else {
      runStart = null;
    }
  }
  const minGap = Math.max(12, pageWidth * 0.03);
  if (bestEnd - bestStart < minGap) return null;
  return (bestStart + bestEnd) / 2;
}

/**
 * Rebuilds text lines from PDF text items. Two-column pages are read column by
 * column (left first, then right), so questions from the two columns never mix.
 * A split needs a clear empty gutter and real text on both sides, so marks and
 * page numbers on a single-column page do not start a false second column.
 */
export function reconstructPdfLines(
  items: PdfTextItem[],
  geometry?: PdfPageGeometry,
): string {
  const rows = textRows(items, geometry);
  const pageWidth = geometry?.width;
  if (pageWidth) {
    const gutter = findColumnGutter(rows, pageWidth);
    if (gutter !== null) {
      const left = rows.filter((r) => r.x + r.width <= gutter);
      const right = rows.filter((r) => r.x >= gutter);
      const leftChars = left.reduce((n, r) => n + r.str.replace(/\s/g, '').length, 0);
      const rightChars = right.reduce((n, r) => n + r.str.replace(/\s/g, '').length, 0);
      const totalChars = leftChars + rightChars;
      if (
        left.length >= 6 &&
        right.length >= 6 &&
        totalChars > 0 &&
        leftChars / totalChars >= 0.25 &&
        rightChars / totalChars >= 0.25
      ) {
        return `${joinPdfLines(left)}\n${joinPdfLines(right)}`;
      }
    }
  }
  return joinPdfLines(rows);
}
