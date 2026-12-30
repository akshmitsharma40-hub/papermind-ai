export const GROUP_THRESHOLD = 0.62;

const STOP_WORDS = new Set(
  `a an the and or nor of to in on at for with by from into onto over under about above below
  is are was were be been being am do does did done has have had having can could should would will
  shall may might must not no yes if else than then that this these those there here it its it's
  their they them we our you your he she his her who whom whose which what when where why how
  all any each every some many much more most other another such same so too very just also only
  as via per etc etc. eg eg. ie ie. i ii iii iv v vi vii viii ix x
  using use used follows following given below above write down solve question questions answer
  answers marks mark unit units section sections part parts paper page pages please read`.split(/\s+/),
);

const EXAM_VERBS = new Set(
  `define explain describe discuss compare comparison differentiate distinguish difference differences
  state list enlist enumerate give draw show derive find calculate compute evaluate determine solve
  apply design implement develop illustrate mention outline summarize summarise brief briefly short
  note notes suitable example examples two three four five one both any each also write down
  justify prove construct perform trace analyze analyse analysis steps step procedure process
  detailed detail importance important role type types kind kinds method methods technique techniques
  advantage advantages disadvantage disadvantages limitation limitations application applications
  used using use function functions operation operations working works basic basics concept concepts
  introduction introduce overview need needs necessary explain.
  contrast tabulate elaborate significance characteristic feature benefit drawback pros cons purpose
  objective write`.split(/\s+/),
);

const IRREGULAR: Record<string, string> = {
  analyses: 'analysis',
  vertices: 'vertex',
  indices: 'index',
  matrices: 'matrix',
  children: 'child',
  data: 'data',
  buses: 'bus',
  tries: 'trie',
  dictionaries: 'dictionary',
  queries: 'query',
  entries: 'entry',
  properties: 'property',
  trees: 'tree',
  graphs: 'graph',
};

// British forms that appear in exam papers, with their American form.
// The regular endings (optimise, optimised, optimising, optimisation) are added below.
const SPELLING_BASES: Array<[string, string]> = [
  ['analyse', 'analyze'],
  ['optimise', 'optimize'],
  ['minimise', 'minimize'],
  ['maximise', 'maximize'],
  ['organise', 'organize'],
  ['recognise', 'recognize'],
  ['summarise', 'summarize'],
  ['normalise', 'normalize'],
  ['characterise', 'characterize'],
  ['emphasise', 'emphasize'],
  ['utilise', 'utilize'],
  ['generalise', 'generalize'],
  ['initialise', 'initialize'],
  ['prioritise', 'prioritize'],
  ['synchronise', 'synchronize'],
  ['visualise', 'visualize'],
  ['standardise', 'standardize'],
  ['categorise', 'categorize'],
  ['finalise', 'finalize'],
  ['customise', 'customize'],
  ['authorise', 'authorize'],
  ['realise', 'realize'],
  ['specialise', 'specialize'],
  ['memorise', 'memorize'],
  ['modernise', 'modernize'],
  ['criticise', 'criticize'],
];

const SPELLING_CANON: Record<string, string> = {
  behaviour: 'behavior',
  behavioural: 'behavior',
  colour: 'color',
  coloured: 'color',
  centre: 'center',
  centred: 'center',
  fibre: 'fiber',
  metre: 'meter',
  litre: 'liter',
  grey: 'gray',
  modelling: 'modeling',
  modelled: 'modeled',
  labelling: 'labeling',
  labelled: 'labeled',
  travelling: 'traveling',
  travelled: 'traveled',
  cancelled: 'canceled',
  fulfilment: 'fulfillment',
  fulfil: 'fulfill',
  programme: 'program',
  catalogue: 'catalog',
  licence: 'license',
  defence: 'defense',
  practising: 'practicing',
};

for (const [uk, us] of SPELLING_BASES) {
  const ukStem = uk.slice(0, -1);
  const usStem = us.slice(0, -1);
  SPELLING_CANON[uk] = us;
  SPELLING_CANON[`${uk}s`] = `${us}s`;
  SPELLING_CANON[`${uk}d`] = `${us}d`;
  SPELLING_CANON[`${ukStem}ing`] = `${usStem}ing`;
  SPELLING_CANON[`${ukStem}ation`] = `${usStem}ation`;
  SPELLING_CANON[`${ukStem}ations`] = `${usStem}ations`;
}

const ABBREVIATIONS: Record<string, string> = {
  os: 'operatingsystem',
  oses: 'operatingsystem',
};

// Full forms that mean the same as a common short form.
const PHRASES: Array<[RegExp, string]> = [
  [/\brelational\s+database\s+management\s+systems?\b/g, 'rdbms'],
  [/\boperating\s+systems?\b/g, 'operatingsystem'],
  [/\bcentral\s+processing\s+units?\b/g, 'cpu'],
  [/\barithmetic\s+logic\s+units?\b/g, 'alu'],
  [/\bdatabase\s+management\s+systems?\b/g, 'dbms'],
  [/\bobject[\s-]+oriented\s+programming\b/g, 'oop'],
  [/\bstructured\s+query\s+language\b/g, 'sql'],
  [/\bgraphical\s+user\s+interfaces?\b/g, 'gui'],
  [/\bartificial\s+intelligence\b/g, 'ai'],
  [/\btheory\s+of\s+computation\b/g, 'toc'],
  [/\blocal\s+area\s+networks?\b/g, 'lan'],
  [/\bwide\s+area\s+networks?\b/g, 'wan'],
  [/\bvirtual\s+private\s+networks?\b/g, 'vpn'],
  [/\binternet\s+of\s+things\b/g, 'iot'],
  [/\bdomain\s+name\s+systems?\b/g, 'dns'],
  [/\brandom\s+access\s+memory\b/g, 'ram'],
  [/\bread\s+only\s+memory\b/g, 'rom'],
  [/\bdead[\s-]*locks?\b/g, 'deadlock'],
  [/\bdata[\s-]*bases?\b/g, 'database'],
  [/\bfile\s+systems?\b/g, 'filesystem'],
  [/\breal[\s-]*time\b/g, 'realtime'],
  [/\btime[\s-]*sharing\b/g, 'timesharing'],
  [/\btime[\s-]*slic(?:e|es|ing)\b/g, 'timeslice'],
  [/\bmulti[\s-]*programming\b/g, 'multiprogramming'],
  [/\bmulti[\s-]*tasking\b/g, 'multitasking'],
  [/\bmulti[\s-]*threading\b/g, 'multithreading'],
  [/\bmulti[\s-]*processing\b/g, 'multiprocessing'],
  [/\bclient[\s-]*server\b/g, 'clientserver'],
  [/\bpeer[\s-]*to[\s-]*peer\b/g, 'peertopeer'],
  [/\bobject[\s-]*oriented\b/g, 'objectoriented'],
  [/\b(?:micro)?processors?\b/g, 'cpu'],
  [/\b(?:main|primary)\s+memory\b/g, 'ram'],
  [/\b(?:secondary|auxiliary)\s+(?:memory|storage)\b/g, 'secondarystorage'],
  [/\bhard\s*(?:disk|drive)(?:\s+drive)?\b/g, 'harddisk'],
  [/\bsolid[\s-]*state\s+(?:drive|disk)\b/g, 'ssd'],
  [/\bflow[\s-]*charts?\b/g, 'flowchart'],
  [/\bpseudo[\s-]*codes?\b/g, 'pseudocode'],
  [/\bworld\s+wide\s+web\b/g, 'www'],
  [/\bhyper\s*text\s+markup\s+language\b/g, 'html'],
  [/\bextensible\s+markup\s+language\b/g, 'xml'],
  [/\bunified\s+model(?:l)?ing\s+language\b/g, 'uml'],
  [/\bapplication\s+programming\s+interfaces?\b/g, 'api'],
  [/\bgraphics\s+processing\s+units?\b/g, 'gpu'],
  [/\bopen\s+systems?\s+interconnection\b/g, 'osi'],
  [/\bbasic\s+input[\s/-]*output\s+system\b/g, 'bios'],
  [/\btransmission\s+control\s+protocol\b/g, 'tcp'],
];

// Words that look like each other but mean different things. Two questions
// that use opposite members of a pair are never merged.
const CONFUSABLE_PAIRS: Array<[string, string]> = [
  ['principal', 'principle'],
  ['affect', 'effect'],
  ['loose', 'lose'],
  ['device', 'devise'],
  ['advice', 'advise'],
  ['adapt', 'adopt'],
  ['complement', 'compliment'],
  ['discrete', 'discreet'],
  ['stationary', 'stationery'],
  ['ensure', 'insure'],
  ['accept', 'except'],
  ['access', 'excess'],
  ['personal', 'personnel'],
  ['basis', 'base'],
];

function canonicalizePhrases(input: string): string {
  let s = input.toLowerCase();
  for (const [pattern, replacement] of PHRASES) s = s.replace(pattern, replacement);
  return s;
}

function canonicalToken(token: string): string {
  return SPELLING_CANON[token] ?? ABBREVIATIONS[token] ?? token;
}

export function hasConfusableConflict(textA: string, textB: string): boolean {
  const a = new Set(allTokens(textA.toLowerCase()));
  const b = new Set(allTokens(textB.toLowerCase()));
  for (const [x, y] of CONFUSABLE_PAIRS) {
    const onlyA = a.has(x) && !a.has(y);
    const onlyB = b.has(x) && !b.has(y);
    if ((onlyA && b.has(y) && !b.has(x)) || (onlyB && a.has(y) && !a.has(x))) return true;
  }
  return false;
}

const GENERIC_WORDS = [
  'system',
  'process',
  'method',
  'type',
  'model',
  'approach',
  'function',
  'structure',
  'operation',
  'application',
  'data',
  'problem',
  'step',
  'role',
  'basic',
  'general',
  'computer',
  'program',
  'information',
  'value',
];

/** Broad words that never prove two questions are the same on their own. */
export const GENERIC_KEYWORDS = new Set(GENERIC_WORDS.map((word) => matchKey(stemWord(word))));

export function cleanSpaces(input: string): string {
  return input
    .replace(/\u00a0/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

const LIGATURES: Record<string, string> = {
  '\uFB00': 'ff',
  '\uFB01': 'fi',
  '\uFB02': 'fl',
  '\uFB03': 'ffi',
  '\uFB04': 'ffl',
  '\uFB05': 'st',
  '\uFB06': 'st',
  '\u0132': 'IJ',
  '\u0133': 'ij',
};

/**
 * Fixes characters that PDF fonts and OCR often return instead of plain text:
 * ligature glyphs, hidden joiners, soft hyphens, and special spaces.
 */
function normalizeGlyphs(input: string): string {
  return input
    .replace(/[\uFB00-\uFB06\u0132\u0133]/g, (ch) => LIGATURES[ch] ?? ch)
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '')
    .replace(/\u00AD/g, '')
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"');
}

/** Clean text produced by OCR or a PDF text layer. Only safe fixes are applied. */
export function cleanOcrText(input: string): string {
  let text = normalizeGlyphs(input)
    .replace(/\r\n?/g, '\n')
    .replace(/\f/g, '\n')
    .replace(/[|]/g, 'I')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n');

  // Join words broken across lines with a hyphen: "algo-\nrithm" -> "algorithm".
  text = text.replace(/([A-Za-z])-\n([a-z])/g, '$1$2');

  // Common OCR substitutions inside words.
  text = text.replace(/\b0f\b/g, 'of');
  text = text.replace(/\b([A-Za-z]{2,})0([a-z]{2,})\b/g, '$1o$2');
  text = text.replace(/\b([A-Za-z]{2,})1([a-z]{2,})\b/g, '$1l$2');
  text = text.replace(/\b([a-z]+)5([a-z]+)\b/g, '$1s$2');
  text = text.replace(/\btbe\b/gi, 'the');
  text = text.replace(/\bteh\b/gi, 'the');
  text = text.replace(/\bwh1ch\b/gi, 'which');

  // Remove stray spaces inside brackets and before common punctuation.
  text = text.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');
  text = text.replace(/\s+([,.;:!?])/g, '$1');

  // A question number stuck to its text ("Q1.Explain") needs a space to parse.
  text = text.replace(/\bQ\.?\s*(\d{1,2})\s*[.)]\s*(?=[A-Za-z(])/gi, 'Q$1. ');
  text = text.replace(/(^|\n)(\s*\d{1,2})\s*[.)]\s*(?=[A-Za-z(])/g, '$1$2. ');
  return text.replace(/[ \t]{2,}/g, ' ').trim();
}

export function stemWord(word: string): string {
  let w = word.toLowerCase();
  if (IRREGULAR[w]) return IRREGULAR[w];
  if (w.length <= 3) return w;
  // Keep nouns that end in -sis (analysis, basis, thesis).
  if (w.endsWith('sis')) return w;
  if (w.endsWith('ies') && w.length > 4) return `${w.slice(0, -3)}y`;
  if (w.endsWith('sses')) return w.slice(0, -2);
  if (w.endsWith('ing') && w.length > 5) {
    const base = w.slice(0, -3);
    // Do not cut real words down to 3 letters: "string" must not become "str".
    if (base.length >= 4) {
      w = base;
      if (/([b-df-hj-np-tv-z])\1$/.test(w)) w = w.slice(0, -1);
    }
  } else if (w.endsWith('ied') && w.length > 4) {
    w = `${w.slice(0, -3)}y`;
  } else if (w.endsWith('ed') && w.length > 4) {
    const base = w.slice(0, -2);
    if (base.length >= 3) {
      w = base;
      if (/([b-df-hj-np-tv-z])\1$/.test(w)) w = w.slice(0, -1);
    }
  } else if (w.endsWith('es') && w.length > 4 && /(?:s|x|z|ch|sh)es$/.test(w)) {
    w = w.slice(0, -2);
  } else if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) {
    w = w.slice(0, -1);
  }
  return w;
}

/**
 * Comparison key used only when matching words. A silent final e is dropped,
 * so "schedule" and "scheduling" match while displayed topic words keep their
 * normal spelling ("database", not "databas").
 */
export function matchKey(word: string): string {
  const w = word.toLowerCase();
  return w.length > 4 && w.endsWith('e') && !/(?:ee|ie|oe|ye|ue)$/.test(w) ? w.slice(0, -1) : w;
}

export function allTokens(text: string): string[] {
  return text.toLowerCase().replace(/[^a-z0-9+\-*/^=<>().]+/g, ' ').match(/[a-z0-9]+/g) ?? [];
}

/** Content words used for similarity, topic detection and unit clustering. */
export function contentKeywords(text: string): string[] {
  const tokens = allTokens(canonicalizePhrases(text));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of tokens) {
    const token = canonicalToken(raw.trim());
    if (token.length < 2) continue;
    if (/^\d+$/.test(token)) continue;
    if (STOP_WORDS.has(token) || EXAM_VERBS.has(token)) continue;
    const stem = stemWord(token);
    if (stem.length < 2) continue;
    if (STOP_WORDS.has(stem) || EXAM_VERBS.has(stem)) continue;
    const key = matchKey(stem);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(stem);
    }
  }
  return out;
}

/** Words kept with exam verbs, used to tell direct from modified repetition. */
export function rawWordSet(text: string): string[] {
  const tokens = allTokens(canonicalizePhrases(text));
  const seen = new Set<string>();
  for (const rawToken of tokens) {
    const token = canonicalToken(rawToken);
    if (token.length < 2 || /^\d+$/.test(token)) continue;
    if (STOP_WORDS.has(token)) continue;
    seen.add(matchKey(stemWord(token)));
  }
  return [...seen];
}

export function rawNumbers(text: string): string[] {
  return (text.match(/\d+(?:\.\d+)?/g) ?? []).filter((n) => !/^(?:19|20)\d{2}$/.test(n));
}

function setOverlap(a: string[], b: string[]): { inter: number; min: number; union: number } {
  if (!a.length || !b.length) return { inter: 0, min: 0, union: 0 };
  const sa = new Set(a.map(matchKey));
  const sb = new Set(b.map(matchKey));
  let inter = 0;
  for (const x of sb) if (sa.has(x)) inter += 1;
  return { inter, min: Math.min(sa.size, sb.size), union: sa.size + sb.size - inter };
}

export function keywordSimilarity(a: string[], b: string[]): number {
  const { inter, min, union } = setOverlap(a, b);
  if (!min || !union) return 0;
  const dice = (2 * inter) / (new Set(a).size + new Set(b).size);
  const jaccard = inter / union;
  return 0.6 * dice + 0.4 * jaccard;
}

/**
 * Strict match used to group the same exam question across papers.
 * Dice weighting stops a short definition from joining a long question that
 * only repeats one or two common words. Unrelated questions need at least two
 * shared content words before they can match. When corpus weights are given,
 * shared rare words count more than shared course-wide words.
 */
export function questionMatchScore(a: string[], b: string[], weights?: Map<string, number>): number {
  const sa = new Set(a.map(matchKey));
  const sb = new Set(b.map(matchKey));
  if (!sa.size || !sb.size) return 0;
  let inter = 0;
  let interWeight = 0;
  let totalA = 0;
  let totalB = 0;
  for (const w of sa) {
    const weight = weights?.get(w) ?? 1;
    totalA += weight;
    if (sb.has(w)) {
      inter += 1;
      interWeight += weight;
    }
  }
  if (inter < 2 && Math.min(sa.size, sb.size) > 1) return 0;
  if (inter < 1) return 0;
  for (const w of sb) totalB += weights?.get(w) ?? 1;
  const dice = (2 * interWeight) / (totalA + totalB);
  const jaccard = interWeight / (totalA + totalB - interWeight);
  return 0.6 * dice + 0.4 * jaccard;
}

/**
 * Learned word weights for one set of papers. A word that appears in almost
 * every question says little about which question it is; a rare word is a
 * strong signal. Weights stay in 0.5 to 1 so normal matches keep the same scale.
 */
export function corpusWeights(keywordSets: string[][]): Map<string, number> {
  const total = keywordSets.length;
  const counts = new Map<string, number>();
  for (const set of keywordSets) {
    for (const key of new Set(set.map(matchKey))) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const max = Math.log(1 + total);
  const weights = new Map<string, number>();
  if (total < 2 || max <= 0) return weights;
  for (const [key, count] of counts) {
    weights.set(key, clamp(0.5 + (0.5 * Math.log(1 + total / count)) / max, 0.5, 1));
  }
  return weights;
}

export function similarity(textA: string, textB: string): number {
  const ka = contentKeywords(textA);
  const kb = contentKeywords(textB);
  const primary = keywordSimilarity(ka, kb);
  if (primary > 0) return primary;
  const { inter, min, union } = setOverlap(rawWordSet(textA), rawWordSet(textB));
  return inter && min && union ? 0.6 * (inter / min) + 0.4 * (inter / union) : 0;
}

export function jaccard(a: string[], b: string[]): number {
  const { inter, union } = setOverlap(a, b);
  return union ? inter / union : 0;
}

export function mode<T extends string | number>(values: T[]): T | undefined {
  if (!values.length) return undefined;
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best = values[0];
  let bestCount = -1;
  for (const v of values) {
    const c = counts.get(v) ?? 0;
    if (c > bestCount) {
      best = v;
      bestCount = c;
    }
  }
  return best;
}

export function titleCase(input: string): string {
  return input
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}

export function humanList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}
