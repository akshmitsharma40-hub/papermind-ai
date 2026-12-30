import { analyzePapers, validateGeneratedPaper } from '../src/lib/analyze';
import { backupErrorMessage, buildBackup, isAnalysisBackup, restoreBackup } from '../src/lib/backup';
import { DEMO_PAPERS } from '../src/lib/demo';
import { parsePaperText, unmarkedPaperError } from '../src/lib/parse';
import { loadExamDate, loadProgress, progressScope, saveExamDate, saveProgress } from '../src/lib/study';
import { cleanOcrText, contentKeywords, corpusWeights, hasConfusableConflict, questionMatchScore } from '../src/lib/text';
import { contentError, expandZipFile, readTextContent } from '../src/lib/files';
import { paperToPdf } from '../src/lib/pdf';
import { reconstructPdfLines, type PdfTextItem } from '../src/lib/pdftext';
import { paperToText, predictionsToCsv } from '../src/lib/export';
import type { GeneratedPaper, Paper } from '../src/types';

let passed = 0;
const failed: string[] = [];
const asyncChecks: Array<Promise<void>> = [];

function check(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`ok   ${name}`);
  } catch (error) {
    failed.push(name);
    console.log(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function checkAsync(name: string, fn: () => Promise<void>): void {
  asyncChecks.push(
    (async () => {
      try {
        await fn();
        passed += 1;
        console.log(`ok   ${name}`);
      } catch (error) {
        failed.push(name);
        console.log(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    })(),
  );
}

function expect(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function same(actual: unknown, expected: unknown, message: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${message}. Got ${a}, expected ${e}.`);
}

const keywords = (text: string) => contentKeywords(text).join(',');
const match = (a: string, b: string) => questionMatchScore(contentKeywords(a), contentKeywords(b));

function makePaper(year: number, lines: string[], index = 0): Paper {
  return parsePaperText(
    [`Operating Systems ${year}`, ...lines].join('\n'),
    `OS_${year}.txt`,
    'text/plain',
    index,
  );
}

function analyze(papers: Paper[]) {
  return analyzePapers(papers, { files: [], warnings: [] });
}

const paperIds = (paper: GeneratedPaper) =>
  paper.sections
    .flatMap((section) => section.questions)
    .map((question) => question.predictionId)
    .filter((id): id is string => Boolean(id));

// File checks -------------------------------------------------------------

check('file checks: content must match the file extension', () => {
  const enc = new TextEncoder();
  expect(contentError('paper.pdf', enc.encode('%PDF-1.7\n')) === null, 'real PDF header passes');
  expect(contentError('paper.pdf', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) !== null, 'PNG bytes named .pdf fail');
  expect(contentError('scan.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])) === null, 'PNG passes');
  expect(contentError('notes.txt', new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x00, 0x01])) !== null, 'binary named .txt fails');
  expect(contentError('notes.csv', new Uint8Array([0xff, 0xfe, 0x51, 0x00])) === null, 'UTF-16 text passes');
  expect(contentError('doc.docx', new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14])) === null, 'ZIP container passes for DOCX');
  expect(contentError('pic.webp', enc.encode('RIFFxxxxWEBP')) === null, 'WebP passes');
  expect(contentError('pic.webp', enc.encode('RIFFxxxxAVI ')) !== null, 'other RIFF files fail');
});

checkAsync('file checks: UTF-16 text files decode correctly', async () => {
  const source = 'Q1. Explain paging. [5]\n';
  // Encode the text as UTF-16LE pairs, after the byte-order mark.
  const bytes = new Uint8Array(2 + source.length * 2);
  bytes[0] = 0xff;
  bytes[1] = 0xfe;
  for (let i = 0; i < source.length; i += 1) bytes[2 + i * 2] = source.charCodeAt(i);
  const file = new File([bytes as BlobPart], 'OS_2024.txt', { type: 'text/plain' });
  const text = await readTextContent(file);
  expect(text.startsWith('Q1. Explain paging.'), 'UTF-16LE text is read');
});

async function makeZip(
  entries: Array<{ name: string; data: string; store?: boolean; encrypt?: boolean }>,
): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = enc.encode(entry.name);
    const raw = enc.encode(entry.data);
    let body = raw;
    let method = 0;
    if (!entry.store) {
      const stream = new Blob([raw as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      body = new Uint8Array(await new Response(stream).arrayBuffer());
      method = 8;
    }
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, entry.encrypt ? 1 : 0, true);
    lv.setUint16(8, method, true);
    lv.setUint32(18, body.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    parts.push(local, body);

    const cen = new Uint8Array(46 + name.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, entry.encrypt ? 1 : 0, true);
    cv.setUint16(10, method, true);
    cv.setUint32(20, body.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cen.set(name, 46);
    central.push(cen);
    offset += local.length + body.length;
  }
  const centralSize = central.reduce((n, c) => n + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0) + centralSize + 22);
  let pos = 0;
  for (const chunk of [...parts, ...central, eocd]) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

checkAsync('file checks: ZIP archives unpack supported papers only', async () => {
  const bytes = await makeZip([
    { name: 'PYQ/OS_2023.txt', data: 'Q1. Explain paging. [5]' },
    { name: 'PYQ/OS_2024.txt', data: 'Q1. Explain deadlock. [5]', store: true },
    { name: 'PYQ/photo.heic', data: 'not supported' },
    { name: '../../notes.md', data: '# Notes' },
    { name: '__MACOSX/._OS_2024.txt', data: 'junk' },
  ]);
  const zip = new File([bytes as BlobPart], 'papers.zip', { type: 'application/zip' });
  const { files, skipped } = await expandZipFile(zip);
  same(files.map((f) => f.name), ['notes.md', 'OS_2023.txt', 'OS_2024.txt'], 'unpacked names');
  same(skipped.length, 1, 'unsupported entry is reported');
  same(await files[1].text(), 'Q1. Explain paging. [5]', 'deflated text');
  same(await files[2].text(), 'Q1. Explain deadlock. [5]', 'stored text');
  expect(files.every((f) => !f.name.includes('/') && !f.name.includes('..')), 'entry names are reduced to file names');
});

checkAsync('file checks: encrypted ZIP and renamed ZIP are refused', async () => {
  const locked = await makeZip([{ name: 'OS_2024.txt', data: 'Q1. Explain paging.', encrypt: true }]);
  let message = '';
  try {
    await expandZipFile(new File([locked as BlobPart], 'locked.zip'));
  } catch (error) {
    message = error instanceof Error ? error.message : '';
  }
  expect(/password-protected/i.test(message), 'encrypted ZIP gives a clear message');
  let renamed = '';
  try {
    await expandZipFile(new File(['%PDF-1.7 not a zip'], 'renamed.zip'));
  } catch (error) {
    renamed = error instanceof Error ? error.message : '';
  }
  expect(/not valid/i.test(renamed), 'renamed file is refused');
});

// Word mapping ------------------------------------------------------------

check('word mapping: short forms match full forms', () => {
  same(keywords('Define OS.'), keywords('Define operating system.'), 'OS');
  same(keywords('Explain DBMS.'), keywords('Explain database management system.'), 'DBMS');
  same(keywords('What is OOP?'), keywords('What is object oriented programming?'), 'OOP');
  same(match('Explain OS scheduling.', 'Explain operating system scheduling.'), 1, 'OS match score');
});

check('word mapping: spellings, spacing, and word endings', () => {
  same(keywords('Explain colour model.'), keywords('Explain color model.'), 'colour/color');
  same(keywords('Explain organisation optimisation.'), keywords('Explain organization optimization.'), 'organization/optimization');
  same(keywords('Explain database structure.'), 'database,structure', 'shown words keep normal spelling');
  same(match('Explain scheduling algorithms.', 'Explain schedule algorithms.'), 1, 'schedule/scheduling');
  same(match('Explain dead lock detection.', 'Explain deadlock detection.'), 1, 'dead lock/deadlock');
});

check('word mapping: confusable words stay apart', () => {
  expect(hasConfusableConflict('Explain principal of design.', 'Explain principle of design.'), 'principal/principle must conflict');
  expect(!hasConfusableConflict('Explain paging.', 'Explain paging with example.'), 'normal rewording must not conflict');
  const result = analyze([
    makePaper(2023, ['Q1. Explain principal of design.', 'Q2. Explain paging.'], 0),
    makePaper(2024, ['Q1. Explain principle of design.', 'Q2. Explain paging with example.'], 1),
  ]);
  const paging = result.predictions.find((p) => /paging/i.test(p.text));
  expect(Boolean(paging && paging.papersCount === 2), 'paging should merge across both papers');
  const design = result.predictions.filter((p) => /principal|principle/i.test(p.text));
  expect(design.length === 2 && design.every((p) => p.papersCount === 1), 'principal and principle must not merge');
});

check('word mapping: technical variants and filler words', () => {
  same(keywords('Explain the processor.'), keywords('Explain the CPU.'), 'processor/CPU');
  same(keywords('Explain main memory.'), keywords('Explain RAM.'), 'main memory/RAM');
  same(keywords('Draw a flow chart.'), keywords('Draw a flowchart.'), 'flow chart/flowchart');
  same(keywords('Explain paging with a suitable example.'), keywords('Explain paging.'), 'filler words are ignored');
});

check('word mapping: rare shared words carry more weight than common ones', () => {
  const corpus = [
    ['common', 'x1'],
    ['common', 'x2'],
    ['common', 'x3'],
    ['common', 'x4'],
    ['common', 'x5'],
    ['rare', 'x6'],
  ];
  const weights = corpusWeights(corpus);
  expect((weights.get('common') ?? 1) < (weights.get('rare') ?? 0), 'common word gets a lower weight');
  const plain = questionMatchScore(['common', 'shared', 'a'], ['common', 'shared', 'b']);
  const weighted = questionMatchScore(['common', 'shared', 'a'], ['common', 'shared', 'b'], weights);
  expect(weighted < plain && weighted > 0, 'shared common words count less when weights are given');
  same(questionMatchScore(['common', 'x1'], ['common', 'x1'], weights), 1, 'identical sets still score 1');
});

// Cross-mark repeats ------------------------------------------------------

check('cross-mark repeats: same wording with new marks merges, nearby topics do not', () => {
  const base = [
    'Q1. Explain process scheduling algorithms in detail. 5M',
    'Q2. Define deadlock. 2M',
    'Q3. Explain deadlock prevention methods. 10M',
    'Q4. Explain paging and segmentation. 5M',
  ];
  const next = [
    'Q1. Explain process scheduling algorithms in detail. [10]',
    'Q2. Define deadlock. [2]',
    'Q3. Explain deadlock prevention methods. [10]',
    'Q4. Explain paging and segmentation. [5]',
  ];
  const result = analyze([makePaper(2023, base, 0), makePaper(2024, next, 1)]);
  same(result.predictions.length, 4, 'pattern count');
  const merged = result.predictions.find((p) => /process scheduling/i.test(p.text));
  expect(Boolean(merged), 'scheduling pattern missing');
  same([merged?.count, merged?.marksMin, merged?.marksMax], [2, 5, 10], 'scheduling repeat');
  const deadlock = result.predictions.find((p) => /^Define deadlock/i.test(p.text));
  const prevention = result.predictions.find((p) => /prevention/i.test(p.text));
  same([deadlock?.count, prevention?.count], [2, 2], 'definition and long question stay separate');
});

check('analysis: the same question repeated inside one paper counts once', () => {
  const result = analyze([
    makePaper(
      2024,
      [
        'Q1. Explain paging and segmentation in detail. [5]',
        'Q2. Explain paging and segmentation in detail. [5]',
        'Q3. Define deadlock. [2]',
      ],
      0,
    ),
  ]);
  const paging = result.predictions.find((p) => /paging/i.test(p.text));
  same([paging?.count, paging?.papersCount], [1, 1], 'one appearance');
  same(result.meta.totalQuestions, 2, 'duplicate question is not counted');
});

check('analysis: shared instruction lead-ins do not merge separate questions', () => {
  const paper = parsePaperText(
    [
      'English 2025',
      '1. Read the following passage carefully: Rivers give water to farms and cities. How do rivers help farmers? 10',
      '2. Read the following passage carefully: Mountains block cold winds and change the weather. Why do mountains change the weather? 10',
      '3. Read the following extracts and answer the question: The wind blew hard all night. What did the wind do at night? 5',
      '4. Read the following extracts and answer the question: The sun rose over the hills at dawn. When did the sun rise? 5',
    ].join('\n'),
    'English_2025.txt',
    'text/plain',
    0,
  );
  const result = analyze([paper]);
  same(result.predictions.length, 4, 'each question must stay its own pattern');
  same(result.paper.sections.flatMap((section) => section.questions).length, 4, 'predicted paper keeps all questions');
  same(result.paper.notes, undefined, 'no short section notes');
});

check('analysis: recent repeats outrank faded repeats with the same history', () => {
  const result = analyze([
    makePaper(2021, ['Q1. Explain paging and segmentation in detail. [5]'], 0),
    makePaper(2022, ['Q1. Explain paging and segmentation in detail. [5]'], 1),
    makePaper(2023, ['Q1. Explain virtual memory mapping in detail. [5]'], 2),
    makePaper(2024, ['Q1. Define deadlock and starvation clearly. [5]'], 3),
    makePaper(2025, ['Q1. Define deadlock and starvation clearly. [5]'], 4),
  ]);
  const faded = result.predictions.find((p) => /paging/i.test(p.text));
  const recent = result.predictions.find((p) => /deadlock/i.test(p.text));
  same([faded?.count, recent?.count], [2, 2], 'both patterns appeared twice');
  expect(
    Boolean(faded && recent && recent.probability > faded.probability),
    'the recent pattern must rank above the faded pattern',
  );
});

// Parse layouts -----------------------------------------------------------

check('parse layouts: 2M marks, Part I/II headings, and sub-part marks', () => {
  const parsed = parsePaperText(
    [
      'Operating Systems 2024',
      'Part I',
      'Q1. Define process. 2M',
      'Q2. Explain paging. [5]',
      'Part II',
      'Q3. Answer the following:',
      '(a) Define deadlock. 2M',
      '(b) Explain deadlock prevention. 4M',
      'Q4. Explain file systems. 5 M',
    ].join('\n'),
    'OS_2024.txt',
    'text/plain',
    0,
  );
  same(
    parsed.sections.map((s) => [s.label, s.questionCount, s.totalMarks]),
    [
      ['A', 2, 7],
      ['B', 2, 11],
    ],
    'sections and totals',
  );
  same(
    parsed.questions.map((q) => [q.number, q.marks]),
    [
      ['1', 2],
      ['2', 5],
      ['3', 6],
      ['4', 5],
    ],
    'question marks',
  );
  expect(/\(a\) Define deadlock/.test(parsed.questions[2].text), 'sub-part text should stay inside Q3');
  const numbered = parsePaperText('Physics 2024\nPart 1\nQ1. Define force. [2]\nQ2. State Newton laws. [3]\nPart 2\nQ3. Explain momentum. [5]\n', 'P.txt', 'text/plain', 0);
  same(numbered.sections.map((s) => s.label), ['A', 'B'], 'Part 1 / Part 2 labels');
});

check('parse layouts: margin numbers, directions blocks, and bare line-end marks', () => {
  const parsed = parsePaperText(
    [
      'Science 2026',
      'SECTION - A',
      '1. Which structure in a leaf is mainly responsible for gaseous exchange ? 1',
      '(A) Xylem (B) Stomata',
      'Directions : Question numbers 2 and 3 are Assertion and Reason based',
      'questions. Select the correct answer from the codes (A), (B), (C) and (D).',
      '(A) Both, Assertion (A) and Reason (R) are true.',
      '2. Assertion (A) : Reflex actions do not involve thinking.',
      'Reason (R) : Most reflex actions are controlled by the spinal cord. 1',
      '3.',
      'What is the function of diaphragm in human respiratory system ? 2',
      'SECTION -B',
      '4. Give differences between the following : 3',
      '(a) Nephron and neuron',
      '5. (a) State two differences between chewing and salivation. 2',
      'OR',
      '(b) State two differences between pollination and fertilization. 2',
    ].join('\n'),
    'Science_2026.txt',
    'text/plain',
    0,
  );
  same(
    parsed.questions.map((q) => [q.number, q.marks]),
    [
      ['1', 1],
      ['2', 1],
      ['3', 2],
      ['4', 3],
      ['5', 2],
    ],
    'questions and marks',
  );
  expect(!/Directions/.test(parsed.questions[0].text), 'directions block must not join question 1');
  expect(/Reflex actions/.test(parsed.questions[1].text), 'assertion-reason question text');
  expect(/diaphragm/.test(parsed.questions[2].text), 'margin number question text');
  same(
    parsed.sections.map((s) => [s.label, s.questionCount, s.totalMarks]),
    [
      ['A', 3, 4],
      ['B', 2, 5],
    ],
    'sections',
  );
});

check('parse layouts: sub-part marks add up, OCR inline marks, long passage, decimals', () => {
  const passage = Array.from(
    { length: 20 },
    (_, i) => `Sentence ${i + 1} explains how a lens forms a real or virtual image of an object.`,
  );
  const parsed = parsePaperText(
    [
      'Science 2026',
      'SECTION - A',
      '1. (a) What are amphoteric oxides? 1',
      '(b) Categorise the following based on their nature: 1',
      '2. (a) Name the substance oxidised in the reaction:',
      'ZnO + C -> Zn + CO 1',
      '(b) Balance the reaction: 1',
      '(c) Give one example of electrolysis. 1',
      '3. Read the passage and answer the questions:',
      ...passage,
      '(a) Why are lens powers added? 1',
      '(b) Define power of a lens. 1',
      '(c) (i) Find the power of a lens of focal length 2 m. 2',
      'OR',
      '1.5 m. Two lenses are placed in contact. What type of lens is it? 2',
      '4. (a) The pattern depends 3',
      'upon the wire shape. Justify.',
      '(b) Find the field direction in Fig. 2',
      '5. The focal length is 1.5 m. What type of lens is it? 2',
    ].join('\n'),
    'Science_2026.txt',
    'text/plain',
    0,
  );
  same(
    parsed.questions.map((q) => [q.number, q.marks]),
    [
      ['1', 2],
      ['2', 3],
      ['3', 4],
      ['4', 3],
      ['5', 2],
    ],
    'questions and marks',
  );
  expect(parsed.questions[2].text.length > 800, 'long passage question must stay');
  expect(/1\.5 m\./.test(parsed.questions[2].altText ?? ''), 'decimal line stays as the OR text');
  expect(/Fig\. 2/.test(parsed.questions[3].text), 'Fig. 2 stays in the question text');
});

// Real-paper parser regressions ------------------------------------------

check('parse layouts: a question with quoted words keeps its text and marks', () => {
  const parsed = parsePaperText(
    [
      'Business Studies 2024',
      'Section A',
      '26. State any four functions of management. 4',
      'OR',
      '26. State any four characteristics of management. 4',
      "27. Differentiate between 'Delegation' and",
      "'Decentralisation' on any four bases. 4",
      '28. Explain the working capital requirement. 4',
    ].join('\n'),
    'Business_2024.txt',
    'text/plain',
    0,
  );
  same(parsed.questions.map((q) => q.number), ['26', '27', '28'], 'all questions kept');
  expect(
    /Delegation/.test(parsed.questions[1].text) && /Decentralisation/.test(parsed.questions[1].text),
    'quoted words stay in the question',
  );
  same(parsed.questions[1].marks, 4, 'marks kept');
});

check('parse layouts: ordinary words do not open a new section', () => {
  const parsed = parsePaperText(
    [
      'Business Studies 2025',
      'Section A',
      '1. Define management. [1]',
      '2. Explain the features of management. [1]',
      'party has to take the offer and the party should gain.',
      '3. Explain the marketing mix. [3]',
    ].join('\n'),
    'Business_2025.txt',
    'text/plain',
    0,
  );
  same(parsed.sections.map((section) => section.label), ['A'], 'only one section');
  same(parsed.questions.length, 3, 'three questions');
});

check('subject: board header and joined filename years are read correctly', () => {
  const fromHeader = parsePaperText(
    [
      'Question Paper',
      'CBSE Class 12 Physics 2024 - 55/1/1',
      'Section A',
      '1. Define force. [1]',
      '2. State the SI unit of charge. [2]',
    ].join('\n'),
    'scan_001.pdf',
    'application/pdf',
    0,
  );
  same(fromHeader.subject, 'Physics', 'subject from the board header');
  const fromFile = parsePaperText(
    ['Question Paper', 'Section A', '1. Define force. [1]', '2. State the SI unit of charge. [2]'].join('\n'),
    'physics2023.pdf',
    'application/pdf',
    0,
  );
  same(fromFile.subject, 'Physics', 'subject from a filename with a joined year');
});

check('parse layouts: instruction marks fill gaps and printed marks are kept', () => {
  const parsed = parsePaperText(
    [
      'Science 2025',
      'General Instructions: Questions 1-2 carry 1 mark each. Questions 3-4 carry 3 marks each.',
      'Section A',
      '1. Define force.',
      '2. State the SI unit of charge.',
      '3. Explain why a fuse is used in a circuit. 3',
      '4. Explain the working of an electric motor. 3',
    ].join('\n'),
    'Science_2025.txt',
    'text/plain',
    0,
  );
  same(parsed.questions.map((q) => q.marks), [1, 1, 3, 3], 'marks from rule and print');
});

check('paper name: "Conducted by" is removed from the board line', () => {
  const parsed = parsePaperText(
    [
      'Question Paper',
      'Conducted by the Central Board of Secondary Education (CBSE)',
      'Section A',
      '1. Define force. [1]',
      '2. State the SI unit of charge. [2]',
    ].join('\n'),
    'board_scan.pdf',
    'application/pdf',
    0,
  );
  same(parsed.university, 'Central Board of Secondary Education (CBSE)', 'clean board name');
});

check('paper marks: a paper with no printed marks is refused with a clear reason', () => {
  const unmarked = parsePaperText(
    [
      'Business Studies 2025',
      'Questions',
      ...Array.from(
        { length: 6 },
        (_, i) =>
          `${i + 1}. Explain the meaning and importance of concept ${i + 1} with a suitable example from business.`,
      ),
      'Section B',
      '7. Define management and state two of its features with examples.',
    ].join('\n'),
    'Business_2025.txt',
    'text/plain',
    0,
  );
  same(
    unmarked.questions.filter((q) => q.marksInferred).length,
    unmarked.questions.length,
    'all marks are marked as estimated',
  );
  const message = unmarkedPaperError(unmarked);
  expect(Boolean(message && /No question marks were found/.test(message)), 'message must name the problem');
  const marked = parsePaperText(
    ['Business Studies 2024', 'Section A', '1. Define management. [1]', '2. Explain planning. [3]'].join('\n'),
    'Business_2024.txt',
    'text/plain',
    0,
  );
  same(unmarkedPaperError(marked), null, 'a paper with real marks passes');
});

// Backtest folds ----------------------------------------------------------

check('backtest folds: one fold per testable year, trained on earlier papers only', () => {
  const questions = [
    'Q1. Define deadlock. [2]',
    'Q2. Explain paging. [5]',
    'Q3. Explain deadlock prevention methods. [5]',
    'Q4. Explain CPU scheduling algorithms. [10]',
  ];
  const papers = [2021, 2022, 2023, 2024].map((year, index) =>
    makePaper(year, index === 3 ? [...questions, 'Q5. Explain file systems. 5M'] : questions, index),
  );
  const result = analyze(papers);
  const folds = result.backtest.folds;
  same(result.backtest.foldCount, 2, 'fold count');
  same(
    folds.map((fold) => [fold.testYear, fold.trainYears]),
    [
      [2023, [2021, 2022]],
      [2024, [2021, 2022, 2023]],
    ],
    'held-out years and training years',
  );
  expect(
    folds.every((fold) => fold.trainYears.every((year) => year < (fold.testYear ?? 0))),
    'training must use earlier years only',
  );
  const average = (pick: (fold: (typeof folds)[number]) => number) =>
    Math.round(folds.reduce((sum, fold) => sum + pick(fold), 0) / folds.length);
  same(result.backtest.questionHitRate, average((f) => f.questionHitRate), 'average question hit rate');
  same(result.backtest.marksHitRate, average((f) => f.marksHitRate), 'average marks hit rate');
  same(result.backtest.repeatCoverage, average((f) => f.repeatCoverage), 'average repeat coverage');
});

check('backtest: a repeated question asked at a new mark value counts as covered', () => {
  const train = [
    makePaper(2021, ['Q1. Explain paging and segmentation in detail. [5]', 'Q2. Define deadlock. [5]', 'Q3. Explain file systems. [5]'], 0),
    makePaper(2022, ['Q1. Explain paging and segmentation in detail. [5]', 'Q2. Define deadlock. [5]', 'Q3. Explain file systems. [5]'], 1),
  ];
  const test = makePaper(
    2023,
    ['Q1. Explain paging and segmentation in detail. [10]', 'Q2. Explain scheduling algorithms. [10]'],
    2,
  );
  const fold = analyze([...train, test]).backtest.folds[0];
  same([fold?.testYear, fold?.questionHitRate, fold?.marksHitRate], [2023, 50, 50], 'one of two questions, half the marks');
});

check('backtest reports precision, top-10 hit rate, and forecast error', () => {
  const base = [
    'Q1. Define deadlock. [2]',
    'Q2. Explain paging. [5]',
    'Q3. Explain deadlock prevention methods. [5]',
    'Q4. Explain CPU scheduling algorithms. [10]',
  ];
  const papers = [2021, 2022, 2023].map((year, index) => makePaper(year, base, index));
  const result = analyze(papers);
  const fold = result.backtest.folds[0];
  same([fold?.testYear, fold?.precision, fold?.top10HitRate], [2023, 100, 100], 'every ranked pattern appeared');
  expect(
    typeof fold?.brierScore === 'number' && fold.brierScore >= 0 && fold.brierScore <= 1,
    'forecast error must be between 0 and 1',
  );
  same(result.backtest.precision, 100, 'report precision');
  same(result.backtest.top10HitRate, 100, 'report top-10 hit rate');
  same(result.backtest.brierScore, fold?.brierScore, 'report forecast error');
});

check('backtest calibration: every held-out pattern lands in one score band', () => {
  const base = [
    'Q1. Define deadlock. [2]',
    'Q2. Explain paging. [5]',
    'Q3. Explain deadlock prevention methods. [5]',
    'Q4. Explain CPU scheduling algorithms. [10]',
  ];
  const papers = [2021, 2022, 2023].map((year, index) => makePaper(year, base, index));
  const result = analyze(papers);
  const bands = result.backtest.calibration ?? [];
  expect(bands.length > 0, 'calibration bands must be present');
  same(bands.reduce((sum, band) => sum + band.predictions, 0), 4, 'four ranked patterns checked');
  expect(
    bands.every((band) => band.observedRate === 100),
    'every pattern appeared, so every band must read 100%',
  );
  expect(
    bands.every((band) => band.meanProbability >= 0 && band.meanProbability <= 100),
    'average score must be a percent',
  );
  expect(Boolean(result.backtest.calibrationNote), 'calibration note must exist');
});

check('paper pattern: internal choice is added only to the real number of questions', () => {
  const withChoice = (n: number, text: string, alt: string) => [`${n}. ${text} [1]`, 'OR', `${n}. ${alt} [1]`];
  const mk = (year: number, index: number, lines: string[]) =>
    parsePaperText(
      [`Business Studies ${year}`, 'Section A', ...lines].join('\n'),
      `Business_${year}.txt`,
      'text/plain',
      index,
    );
  const first = mk(2023, 0, [
    ...withChoice(1, 'Define management and state its importance for an organisation.', 'Define coordination and state its importance for an organisation.'),
    ...withChoice(2, 'Explain the functions of planning in a business enterprise.', 'Explain the functions of staffing in a business enterprise.'),
    '3. Describe the features of a sole proprietorship business.',
    '4. State the merits of a partnership firm with examples.',
  ]);
  const second = mk(2024, 1, [
    ...withChoice(1, 'List the steps in the selection process of employees.', 'List the steps in the recruitment process of employees.'),
    ...withChoice(2, 'Describe the importance of training to workers in an industry.', 'Describe the importance of induction to workers in an industry.'),
    '3. State the rights of consumers under the consumer protection law.',
    '4. Explain the elements of the marketing mix for a product.',
  ]);
  const result = analyze([first, second]);
  same(result.sections[0]?.internalChoice, true, 'section must have internal choice');
  same(result.sections[0]?.choiceQuestions, 2, 'two questions had internal choice in each paper');
  const setA = result.paper.sections.flatMap((section) => section.questions);
  same(setA.filter((q) => Boolean(q.altText)).length, 2, 'Set A gets two OR questions, not four');
  expect(
    setA.some((q) => Boolean(q.altText && /coordination|staffing|recruitment|induction/.test(q.altText))),
    'OR text must come from a real source paper',
  );
  const setB = result.practicePaper.sections.flatMap((section) => section.questions);
  expect(setB.every((q) => Boolean(q.predictionId)), 'Set B must contain only real questions');
  same(setB.length, 4, 'Set B uses the remaining four real questions');
  same(setB.filter((q) => Boolean(q.altText)).length, 2, 'Set B keeps two real OR questions');
  same(result.practicePaper.notes, undefined, 'a full Set B has no shortfall notes');
  expect(validateGeneratedPaper(result.paper, result.sections).ok, 'Set A must pass the pattern check');
  expect(validateGeneratedPaper(result.practicePaper, result.sections).ok, 'Set B must pass the pattern check');
});

// Set B overlap -----------------------------------------------------------

check('practice paper Set B does not reuse Set A patterns', () => {
  const demoPapers = DEMO_PAPERS.map((file, index) =>
    parsePaperText(file.rawText, file.fileName, file.fileType, index),
  );
  const result = analyze(demoPapers);
  expect(result.practicePaper.isPractice === true, 'Set B must be marked as practice');
  const practiceFlat = result.practicePaper.sections.flatMap((section) => section.questions);
  expect(practiceFlat.length > 0, 'Set B must contain real questions');
  expect(practiceFlat.every((q) => Boolean(q.predictionId)), 'Set B must not contain invented filler questions');
  same(result.practicePaper.notes, undefined, 'a complete Set B has no shortfall notes');
  same(result.practicePaper.sections.length, result.paper.sections.length, 'Set B section count');
  const main = new Set(paperIds(result.paper));
  const practice = paperIds(result.practicePaper);
  expect(main.size > 0 && practice.length > 0, 'both papers must contain patterns');
  const overlap = practice.filter((id) => main.has(id));
  same(overlap, [], 'Set B must not repeat Set A prediction ids or OR options');
});

// Backup file checks ------------------------------------------------------

// Small localStorage stand-in, so ticks and exam date can be tested in Node.
const memory = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => {
      memory.set(key, value);
    },
    removeItem: (key: string) => {
      memory.delete(key);
    },
  },
});

const demoPapers = DEMO_PAPERS.map((file, index) =>
  parsePaperText(file.rawText, file.fileName, file.fileType, index),
);
const validBackup = analyze(demoPapers);

check('backup check: a valid v8 backup passes', () => {
  same(validBackup.version, 8, 'current analysis version');
  expect(isAnalysisBackup(validBackup), 'valid v8 backup must pass');
  expect(isAnalysisBackup(JSON.parse(JSON.stringify(validBackup))), 'saved and loaded backup must pass');
});

check('paper validation: Set A matches the detected pattern', () => {
  const validation = validateGeneratedPaper(validBackup.paper, validBackup.sections);
  const bad = validation.checks
    .filter((item) => !item.ok)
    .map((item) => `${item.label}: ${item.detail}`);
  expect(validation.ok, `Set A checks must pass: ${bad.join(' | ')}`);
});

check('paper validation: both demo sets are complete and use only real questions', () => {
  for (const [name, paper] of [
    ['Set A', validBackup.paper],
    ['Set B', validBackup.practicePaper],
  ] as const) {
    const flat = paper.sections.flatMap((section) => section.questions);
    expect(flat.length > 0 && flat.every((q) => Boolean(q.predictionId)), `${name} must contain only real questions`);
    const validation = validateGeneratedPaper(paper, validBackup.sections);
    const bad = validation.checks
      .filter((item) => !item.ok)
      .map((item) => `${item.label}: ${item.detail}`);
    expect(validation.ok, `${name} checks must pass: ${bad.join(' | ')}`);
  }
});

check('paper validation: a short Set B is flagged and carries a warning in downloads', () => {
  const base = [
    'Q1. Define deadlock. [2]',
    'Q2. Explain paging. [2]',
    'Q3. Explain deadlock prevention methods. [5]',
    'Q4. Explain CPU scheduling algorithms. [5]',
  ];
  const result = analyze([2021, 2022].map((year, index) => makePaper(year, base, index)));
  expect(validateGeneratedPaper(result.paper, result.sections).ok, 'Set A must be complete');
  const flatB = result.practicePaper.sections.flatMap((section) => section.questions);
  same(flatB.length, 0, 'no unused real question remains for Set B');
  expect(Boolean(result.practicePaper.notes?.length), 'notes must explain the gap');
  const validation = validateGeneratedPaper(result.practicePaper, result.sections);
  expect(!validation.ok, 'an empty Set B must fail the pattern check');
  expect(
    validation.checks.some((item) => !item.ok && /questions and marks/.test(item.label)),
    'the short section must be flagged',
  );
  expect(
    paperToText(result.practicePaper).includes('IMPORTANT: THIS PAPER IS INCOMPLETE'),
    'downloaded text must carry the warning',
  );
});

check('backup check: an old version is rejected', () => {
  const old = { ...validBackup, version: 7 };
  expect(!isAnalysisBackup(old), 'older version must fail');
  expect(restoreBackup(old) === null, 'older version must not restore');
  expect(/older version/i.test(backupErrorMessage(old)), 'message should say the backup is from an older version');
});

check('backup check: a wrong file is rejected', () => {
  const wrongFiles: unknown[] = [null, 'text', [], { hello: 'world' }, { version: 8 }];
  for (const file of wrongFiles) {
    expect(!isAnalysisBackup(file), `wrong file must fail: ${JSON.stringify(file)}`);
    expect(
      /not a papermind backup/i.test(backupErrorMessage(file)),
      `message should say it is not a Papermind backup: ${JSON.stringify(file)}`,
    );
  }
});

check('backup file carries ticks and exam date', () => {
  memory.clear();
  const scope = progressScope(validBackup.meta);
  saveProgress(scope, new Set(['g1', 'g2']));
  saveExamDate('2027-03-15');
  const file = buildBackup(validBackup);
  same(file.study, { done: ['g1', 'g2'], examDate: '2027-03-15' }, 'study field');
  const loaded: unknown = JSON.parse(JSON.stringify(file));
  expect(isAnalysisBackup(loaded), 'backup with study data must still pass the check');
  memory.clear();
  const restored = restoreBackup(loaded);
  expect(Boolean(restored), 'backup with study data must restore');
  same([...loadProgress(scope)].sort(), ['g1', 'g2'], 'restored ticks');
  same(loadExamDate(), '2027-03-15', 'restored exam date');
});

check('backup file drops unknown tick ids and an empty exam date clears the old one', () => {
  memory.clear();
  const scope = progressScope(validBackup.meta);
  saveProgress(scope, new Set(['g9']));
  saveExamDate('2027-03-15');
  const loaded = { ...validBackup, study: { done: ['g1', 'missing-id', 42], examDate: '' } };
  const restored = restoreBackup(loaded);
  same(restored?.done, 1, 'only real prediction ids are kept');
  same([...loadProgress(scope)], ['g1'], 'restored ticks replace the old ticks');
  same(loadExamDate(), '', 'empty exam date clears the stored date');
});

check('export: predictions CSV escapes quotes and formula starts', () => {
  const csv = predictionsToCsv(validBackup.predictions);
  expect(csv.startsWith('\uFEFFRank,Question,'), 'CSV starts with a header and a byte-order mark');
  const row = { ...validBackup.predictions[0], text: '=cmd("x,y")' };
  const out = predictionsToCsv([row]);
  expect(out.includes(`"'=cmd(""x,y"")"`), 'formula start is neutralised and quotes are doubled');
});

check('export: practice paper text is labelled as practice', () => {
  const practice = paperToText(validBackup.practicePaper);
  expect(practice.startsWith('PRACTICE QUESTION PAPER — SET B'), 'practice file header');
  expect(practice.includes('— End of Practice Paper —'), 'practice file footer');
  expect(paperToText(validBackup.paper).startsWith('PREDICTED QUESTION PAPER'), 'main paper header');
});

check('export: paper PDF starts with a PDF header', () => {
  const bytes = paperToPdf(validBackup.paper);
  const head = String.fromCharCode(...bytes.slice(0, 5));
  expect(head === '%PDF-', 'PDF header missing');
  expect(bytes.length > 1000, 'PDF is too small');
});

check('parse marks: formula totals and wrapped question totals are read', () => {
  const parsed = parsePaperText(
    [
      'English 2025',
      'SECTION A',
      '1. Read the following extracts and answer the questions for any one of the',
      'given two, (a) or (b) : 5',
      '(a) Some extract text here.',
      '(i) First sub-part question? 1',
      '(ii) Second sub-part question? 2',
      '2. Complete any ten of the following twelve tasks, as directed. 10´1=10',
      '(i) Fill in the blank. 1',
      '3. Answer any four of the following five questions in 40 - 50 words',
      'each : 4×3=12',
      '4. Answer all parts:',
      '(a) Define force. [2]',
      '(b) State Newton laws. [3]',
    ].join('\n'),
    'English_2025.txt',
    'text/plain',
    0,
  );
  same(
    parsed.questions.map((q) => [q.number, q.marks, q.marksInferred]),
    [
      ['1', 5, false],
      ['2', 10, false],
      ['3', 12, false],
      ['4', 5, false],
    ],
    'question marks',
  );
  expect(!/\d\s*[´×]\s*\d\s*=/.test(parsed.questions[1].text), 'formula is removed from the question text');
});

// PDF text reading --------------------------------------------------------

check('pdf reading: split glyph runs join without false spaces', () => {
  const text = reconstructPdfLines([
    { str: 'E', transform: [10, 0, 0, 10, 56, 700], width: 6.7 },
    { str: 'xplain', transform: [10, 0, 0, 10, 62.7, 700], width: 30 },
    { str: 'paging', transform: [10, 0, 0, 10, 96, 700], width: 30 },
  ]);
  same(text, 'Explain paging', 'glyph runs are joined correctly');
});

check('pdf reading: page rotation is applied to line order', () => {
  const viewport = { width: 595, height: 842, transform: [1, 0, 0, -1, 0, 842] };
  const text = reconstructPdfLines(
    [
      { str: 'Second line', transform: [10, 0, 0, 10, 56, 680], width: 56 },
      { str: 'First line', transform: [10, 0, 0, 10, 56, 700], width: 50 },
    ],
    viewport,
  );
  same(text.split('\n'), ['First line', 'Second line'], 'top line reads first');
});

check('pdf reading: two columns are read one after the other', () => {
  const items: PdfTextItem[] = [];
  for (let i = 0; i < 9; i += 1) {
    items.push({ str: `Left ${i}`, transform: [10, 0, 0, 10, 56, 100 + i * 20], width: 40 });
    items.push({ str: `Right ${i}`, transform: [10, 0, 0, 10, 320, 100 + i * 20], width: 40 });
  }
  const lines = reconstructPdfLines(items, { width: 595, height: 842 }).split('\n');
  expect(lines.slice(0, 9).every((line) => line.startsWith('Left')), 'left column comes first');
  expect(lines.slice(9).every((line) => line.startsWith('Right')), 'right column comes second');
});

check('text reading: ligatures, hidden glyphs, and stuck numbers are fixed', () => {
  const cleaned = cleanOcrText('The \uFB01le is \uFB02exible.\u200b Data ( CS-301 ).\nQ1.Explain paging.');
  expect(cleaned.includes('file') && cleaned.includes('flexible'), 'ligatures become letters');
  expect(!cleaned.includes('\u200b'), 'hidden glyphs are removed');
  expect(cleaned.includes('(CS-301)'), 'stray spaces inside brackets are removed');
  expect(cleaned.includes('Q1. Explain paging.'), 'stuck question number gets a space');
  const spaced = cleanOcrText('Time\u00a03\u201315 hours');
  expect(spaced === 'Time 3-15 hours', 'special spaces and dashes become plain');
});

await Promise.all(asyncChecks);
console.log(`\n${passed} passed, ${failed.length} failed`);
if (failed.length) {
  console.log(`Failed tests: ${failed.join(', ')}`);
  process.exitCode = 1;
}
