import { useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, KeyboardEvent } from 'react';
import {
  ArrowRight,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronRight,
  CloudUpload,
  FileCheck2,
  FileText,
  GitCompareArrows,
  Layers3,
  Lightbulb,
  ListChecks,
  LoaderCircle,
  Mail,
  ScanText,
  ShieldCheck,
  Sparkles,
  Target,
  Upload,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import type { AnalysisResult, ExtractedFileInfo, Paper } from '../types';
import {
  ACCEPT_ATTRIBUTE,
  ACCEPTED_EXTENSIONS,
  MAX_FILE_MB,
  expandZipFile,
  extractTextFromFile,
  formatBytes,
  getExtension,
  isSupportedFile,
} from '../lib/extract';
import { TAB_TITLES } from '../lib/nav';
import { parsePaperText, unmarkedPaperError } from '../lib/parse';
import { backupErrorMessage, restoreBackup } from '../lib/backup';
import { analyzePapers } from '../lib/analyze';
import { DEMO_INFO, DEMO_PAPERS } from '../lib/demo';
import { Logo, cn } from './ui';

interface UploadItem {
  id: string;
  file: File;
  status: 'queued' | 'reading' | 'done' | 'error';
  progress: number;
  message?: string;
}

interface WorkResult {
  name: string;
  type: string;
  status: 'ok' | 'failed';
  note?: string;
  paper?: Paper;
  ocrUsed?: boolean;
}

type Phase = 'idle' | 'extracting' | 'analyzing' | 'demo';

const MAX_FILES = 20;

const DEVELOPER_LINKS = [
  { label: 'akshmitsharma40@gmail.com', href: 'mailto:akshmitsharma40@gmail.com', icon: Mail },
  { label: 'linkedin.com/in/akshmit-sharma-763a763ab', href: 'https://www.linkedin.com/in/akshmit-sharma-763a763ab', icon: Briefcase },
];

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await worker(items[current], current);
    }
  });
  await Promise.all(runners);
  return results;
}

function fileBadge(fileName: string): string {
  const ext = getExtension(fileName);
  if (ext === 'pdf') return 'PDF';
  if (ext === 'docx') return 'DOC';
  if (ext === 'xlsx' || ext === 'xls') return 'XLS';
  if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) return 'IMG';
  if (ext === 'csv' || ext === 'tsv') return 'CSV';
  return 'TXT';
}

const STEPS = [
  {
    n: '01',
    icon: <CloudUpload size={21} />,
    title: 'Upload your PYQs',
    text: 'Add five or more years. PDF, Word, Excel, text, scanned images, and ZIP files can be mixed in one batch.',
  },
  {
    n: '02',
    icon: <ScanText size={21} />,
    title: 'We read every question',
    text: 'Text is read in your browser. Every question is sorted into marks, sections, topics, and units.'
  },
  {
    n: '03',
    icon: <GitCompareArrows size={21} />,
    title: 'Patterns meet recency',
    text: 'Repeated questions are matched, older years get less weight, and units are scored by marks.',
  },
  {
    n: '04',
    icon: <FileCheck2 size={21} />,
    title: 'Get your predicted paper',
    text: 'Ranked questions, comeback signals, a confidence score for each item, and a printable paper.',
  },
];

export function UploadView({
  onComplete,
  onRestore,
}: {
  onComplete: (result: AnalysisResult) => void;
  onRestore: (result: AnalysisResult) => void;
}) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [expanding, setExpanding] = useState(false);
  const [stage, setStage] = useState('');
  const [progress, setProgress] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const restoreRef = useRef<HTMLInputElement>(null);
  const uploadCardRef = useRef<HTMLDivElement>(null);
  const idCounter = useRef(0);

  const busy = phase !== 'idle' || expanding;
  const extractingProgress = items.length
    ? Math.round((items.reduce((sum, item) => sum + item.progress, 0) / items.length) * 100)
    : 0;
  const shownProgress = phase === 'extracting' ? Math.max(4, extractingProgress) : progress;
  const doneCount = items.filter((item) => item.status === 'done' || item.status === 'error').length;

  const addFiles = async (fileList: FileList | File[]) => {
    if (busy) return;
    const incoming = Array.from(fileList);
    if (!incoming.length) return;
    const problems: string[] = [];
    const candidates: File[] = [];
    const zipCount = incoming.filter((file) => getExtension(file.name) === 'zip').length;
    if (zipCount) setExpanding(true);
    try {
      for (const file of incoming) {
        if (!isSupportedFile(file)) {
          problems.push(`${file.name}: unsupported file type`);
          continue;
        }
        if (file.size > MAX_FILE_MB * 1024 * 1024) {
          problems.push(`${file.name}: larger than ${MAX_FILE_MB} MB`);
          continue;
        }
        if (file.size === 0) {
          problems.push(`${file.name}: empty file`);
          continue;
        }
        if (getExtension(file.name) !== 'zip') {
          candidates.push(file);
          continue;
        }
        // A ZIP archive is unpacked here, so each paper gets its own review row.
        try {
          const { files: inner, skipped } = await expandZipFile(file);
          candidates.push(...inner);
          if (!inner.length) problems.push(`${file.name}: no supported papers inside the ZIP`);
          if (skipped.length) {
            problems.push(
              `${file.name}: skipped ${skipped[0]}${skipped.length > 1 ? ` and ${skipped.length - 1} more` : ''}`,
            );
          }
        } catch (err) {
          problems.push(`${file.name}: ${err instanceof Error ? err.message : 'could not open the ZIP'}`);
        }
      }
    } finally {
      if (zipCount) setExpanding(false);
    }

    const next: UploadItem[] = [];
    const existing = new Set(items.map((it) => `${it.file.name}-${it.file.size}`));
    let room = MAX_FILES - items.length;

    for (const file of candidates) {
      const key = `${file.name}-${file.size}`;
      if (existing.has(key)) {
        problems.push(`${file.name}: already added`);
        continue;
      }
      if (room <= 0) {
        problems.push(`Only ${MAX_FILES} files can be analyzed at once`);
        break;
      }
      existing.add(key);
      room -= 1;
      idCounter.current += 1;
      next.push({
        id: `upload-${Date.now()}-${idCounter.current}`,
        file,
        status: 'queued',
        progress: 0,
      });
    }

    if (next.length) setItems((prev) => [...prev, ...next]);
    setError(
      problems.length
        ? `${problems.slice(0, 3).join(' · ')}${problems.length > 3 ? ` · +${problems.length - 3} more` : ''}`
        : null,
    );
  };

  const onInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    void addFiles(files);
  };

  const onRestoreChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      window.alert('This backup file is too large. Choose a Papermind backup under 20 MB.');
      return;
    }
    try {
      const parsed: unknown = JSON.parse(await file.text());
      const restored = restoreBackup(parsed);
      if (!restored) {
        window.alert(backupErrorMessage(parsed));
        return;
      }
      onRestore(restored.analysis);
    } catch {
      window.alert('Could not read this file. Choose a Papermind backup .json file.');
    }
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    if (event.dataTransfer.files) void addFiles(event.dataTransfer.files);
  };

  const onDropzoneKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!busy) inputRef.current?.click();
    }
  };

  const removeItem = (id: string) => {
    if (busy) return;
    setItems((prev) => prev.filter((item) => item.id !== id));
    setError(null);
  };

  const scrollToUpload = () => {
    uploadCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 350);
  };

  const handleAnalyze = async () => {
    if (busy || !items.length) return;
    setError(null);
    const snapshot = items.map((item) => ({ ...item, status: 'queued' as const, progress: 0.02, message: undefined }));
    setItems(snapshot);
    setPhase('extracting');
    setStage('Reading your papers');
    setProgress(0);

    const results = await mapWithConcurrency(snapshot, 2, async (item, index): Promise<WorkResult> => {
      const ext = getExtension(item.file.name);
      const typeLabel = ext.toUpperCase();
      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id ? { ...it, status: 'reading', progress: 0.06, message: 'Opening file' } : it,
        ),
      );
      try {
        const extracted = await extractTextFromFile(item.file, (p) => {
          setItems((prev) =>
            prev.map((it) =>
              it.id === item.id
                ? {
                    ...it,
                    status: 'reading',
                    progress: 0.08 + (p.progress ?? 0.35) * 0.82,
                    message: p.label,
                  }
                : it,
            ),
          );
        });
        const paper = parsePaperText(extracted.text, item.file.name, item.file.type || ext, index);
        if (paper.questions.length < 2) {
          throw new Error('Could not find at least two readable numbered questions. Check that this is a question paper.');
        }
        const marksError = unmarkedPaperError(paper);
        if (marksError) throw new Error(marksError);

        const note = [extracted.note, `Extracted ${paper.questions.length} questions · ${paper.totalMarks} marks`]
          .filter(Boolean)
          .join(' ');
        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id ? { ...it, status: 'done', progress: 1, message: note } : it,
          ),
        );
        return {
          name: item.file.name,
          type: typeLabel,
          status: 'ok',
          note,
          paper,
          ocrUsed: extracted.ocrUsed,
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Could not read this file.';
        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id ? { ...it, status: 'error', progress: 1, message } : it,
          ),
        );
        return { name: item.file.name, type: typeLabel, status: 'failed', note: message };
      }
    });

    const papers = results.map((r) => r.paper).filter((p): p is Paper => Boolean(p));
    const fileInfos: ExtractedFileInfo[] = results.map((r) => ({
      name: r.name,
      type: r.type,
      status: r.status === 'ok' ? 'ok' : 'failed',
      note: r.note,
    }));

    if (!papers.length) {
      setPhase('idle');
      setStage('');
      setError(
        'None of the files could be turned into a question paper. Open the file errors above, fix the files, and try again.',
      );
      return;
    }

    const warnings: string[] = [];
    const failedCount = results.filter((r) => r.status === 'failed').length;
    if (failedCount) {
      warnings.push(
        `${failedCount} file${failedCount > 1 ? 's were' : ' was'} skipped. Check the file notes on the Pattern analysis page.`,
      );
    }
    const undated = papers.filter((p) => p.year === null).map((p) => p.fileName);
    if (undated.length) {
      warnings.push(
        `Exam year was not detected for ${undated.join(', ')}. These papers are treated as older for recency weighting.`,
      );
    }
    const ocrCount = results.filter((r) => r.ocrUsed).length;
    if (ocrCount) {
      warnings.push(`OCR was used on ${ocrCount} file${ocrCount > 1 ? 's' : ''}. Check key questions against the original papers if a scan was unclear.`);
    }
    const estimated = papers
      .map((p) => ({ name: p.fileName, count: p.questions.filter((q) => q.marksInferred).length }))
      .filter((item) => item.count > 0);
    if (estimated.length) {
      const total = estimated.reduce((sum, item) => sum + item.count, 0);
      warnings.push(
        `Marks were estimated for ${total} question${total === 1 ? '' : 's'} in ${estimated.map((item) => item.name).join(', ')} because the paper did not print them. Check the total marks on the pattern page.`,
      );
    }
    setPhase('analyzing');
    setStage('Recalculating sections, repeats, and unit weights');
    setProgress(35);
    await delay(220);
    try {
      setStage('Scoring probabilities and building your paper');
      setProgress(76);
      await delay(260);
      const result = analyzePapers(papers, { files: fileInfos, warnings });
      setProgress(100);
      setPhase('idle');
      setStage('');
      onComplete(result);
    } catch (err) {
      setPhase('idle');
      setStage('');
      setProgress(0);
      setError(err instanceof Error ? err.message : 'The analysis could not be completed. Try adding more papers.');
    }
  };

  const handleDemo = async () => {
    if (busy) return;
    setError(null);
    setPhase('demo');
    setStage('Loading five sample papers');
    setProgress(18);
    try {
      await delay(220);
      setStage('Scoring repeats and recency weights');
      setProgress(54);
      const papers = DEMO_PAPERS.map((f, i) => parsePaperText(f.rawText, f.fileName, f.fileType, i));
      await delay(280);
      setStage('Building your predicted paper');
      setProgress(84);
      await delay(240);
      const result = analyzePapers(papers, {
        files: DEMO_PAPERS.map((f) => ({
          name: f.fileName,
          type: 'TXT',
          status: 'ok' as const,
          note: 'Sample paper · 18 questions · 100 marks',
        })),
        warnings: [],
      });
      setProgress(100);
      await delay(140);
      setPhase('idle');
      onComplete(result);
    } catch (err) {
      setPhase('idle');
      setStage('');
      setError(err instanceof Error ? err.message : 'The sample analysis could not be loaded.');
    }
  };

  return (
    <div className="landing">
      <header className="landing-nav">
        <Logo onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} />
        <nav className="landing-links" aria-label="Main navigation">
          <a href="#how-it-works">How it works</a>
          <a href="#sample">Sample analysis</a>
          <span className="nav-private">
            <ShieldCheck size={15} /> Files stay on this device
          </span>
          <button type="button" className="btn btn-dark btn-small" onClick={handleDemo} disabled={busy}>
            Try the sample
            <ArrowRight size={15} />
          </button>
        </nav>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <span className="hero-pill">
              <Sparkles size={14} />
              Data-driven question paper predictor
            </span>
            <h1>
              Stop guessing <em>what</em> will be on the exam.
            </h1>
            <p className="hero-lede">
              Upload your previous year question papers. Papermind finds the repeats, weighs recent trends, maps
              every unit, and builds a high-confidence predicted paper with clear reasons.
            </p>
            <div className="hero-actions">
              <button type="button" className="btn btn-primary btn-large" onClick={scrollToUpload}>
                Analyze my papers
                <ArrowRight size={18} />
              </button>
              <button type="button" className="btn btn-secondary btn-large" onClick={handleDemo} disabled={busy}>
                {phase === 'demo' ? <LoaderCircle size={18} className="spin" /> : <Sparkles size={17} />}
                {phase === 'demo' ? 'Building sample…' : 'See a sample prediction'}
              </button>
            </div>
            <div className="hero-proof">
              <span>
                <Check size={15} /> No sign-up
              </span>
              <span>
                <Check size={15} /> Runs in your browser
              </span>
              <span>
                <Check size={15} /> Free to use
              </span>
            </div>
            <div className="hero-preview-row">
              <div className="hero-preview-card">
                <span className="hero-preview-num">{ACCEPTED_EXTENSIONS.length}</span>
                <span>File types</span>
              </div>
              <div className="hero-preview-card">
                <span className="hero-preview-num">{Object.keys(TAB_TITLES).length}</span>
                <span>Report sections</span>
              </div>
              <div className="hero-preview-card">
                <span className="hero-preview-num">0</span>
                <span>Files sent to a server</span>
              </div>
            </div>
          </div>

          <div className="upload-shell">
            <div className="upload-tab">New analysis</div>
            <div className="upload-card" ref={uploadCardRef}>
              <div className="upload-card-head">
                <div>
                  <span className="mini-eyebrow">Step 1 · Add papers</span>
                  <h2>Upload previous year papers</h2>
                </div>
                <span className="private-chip">
                  <ShieldCheck size={14} /> Private
                </span>
              </div>

              <div
                className={cn('dropzone', dragActive && 'is-dragging', busy && 'is-busy')}
                role="button"
                tabIndex={0}
                aria-label="Upload previous year question papers"
                aria-disabled={busy}
                onClick={() => {
                  if (!busy) inputRef.current?.click();
                }}
                onKeyDown={onDropzoneKey}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!busy) setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={onDrop}
              >
                <input
                  ref={inputRef}
                  type="file"
                  multiple
                  accept={ACCEPT_ATTRIBUTE}
                  className="sr-only"
                  onClick={(e) => e.stopPropagation()}
                  onChange={onInputChange}
                  tabIndex={-1}
                />
                <span className="dropzone-icon">
                  <CloudUpload size={28} />
                </span>
                <strong>
                  {expanding ? 'Opening ZIP…' : dragActive ? 'Drop your papers here' : 'Drop your PYQs here'}
                </strong>
                <p>
                  or <span className="browse-link">browse files</span> from your computer
                </p>
                <div className="dropzone-types">
                  <span>PDF</span>
                  <span>DOCX</span>
                  <span>TXT</span>
                  <span>Excel</span>
                  <span>JPG / PNG scan</span>
                  <span>ZIP</span>
                </div>
              </div>

              {items.length ? (
                <div className="upload-list" aria-label="Selected files">
                  {items.map((item) => (
                    <div className={cn('upload-item', `state-${item.status}`)} key={item.id}>
                      <span className="file-badge">{fileBadge(item.file.name)}</span>
                      <div className="upload-item-copy">
                        <strong>{item.file.name}</strong>
                        <span>
                          {formatBytes(item.file.size)}
                          {item.message ? ` · ${item.message}` : ''}
                        </span>
                      </div>
                      <span className="upload-item-status" aria-label={item.status}>
                        {item.status === 'reading' ? <LoaderCircle size={17} className="spin" /> : null}
                        {item.status === 'done' ? <CheckCircle2 size={17} /> : null}
                        {item.status === 'error' ? <XCircle size={17} /> : null}
                        {item.status === 'queued' ? <span className="queued-dot" /> : null}
                      </span>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Remove ${item.file.name}`}
                        onClick={() => removeItem(item.id)}
                        disabled={busy}
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}

              {error ? (
                <div className="form-error" role="alert">
                  <XCircle size={16} />
                  <span>{error}</span>
                </div>
              ) : null}

              {busy && phase !== 'idle' ? (
                <div className="progress-box" aria-live="polite">
                  <div className="progress-top">
                    <span>
                      <LoaderCircle size={15} className="spin" /> {phase === 'demo' ? stage : stage || 'Working…'}
                    </span>
                    <strong>{Math.round(shownProgress)}%</strong>
                  </div>
                  <div className="progress-track">
                    <span style={{ width: `${Math.min(100, Math.max(4, shownProgress))}%` }} />
                  </div>
                  <p>
                    {phase === 'demo'
                      ? 'Reading 5 sample papers, finding repeats, and building a 100-mark paper.'
                      : phase === 'extracting'
                        ? `${doneCount} of ${items.length} file${items.length === 1 ? '' : 's'} processed. Scans can take longer.`
                        : 'Almost done. Scoring probabilities and writing the predicted paper.'}
                  </p>
                </div>
              ) : null}

              <div className="upload-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-block btn-large"
                  onClick={handleAnalyze}
                  disabled={busy || !items.length}
                >
                  {busy && phase !== 'demo' ? (
                    <>
                      <LoaderCircle size={18} className="spin" /> {phase === 'idle' ? 'Opening ZIP…' : 'Analyzing…'}
                    </>
                  ) : (
                    <>
                      <Sparkles size={18} />
                      Analyze {items.length || ''} paper{items.length === 1 ? '' : 's'}
                      <ArrowRight size={18} />
                    </>
                  )}
                </button>
                <div className="upload-secondary">
                  <span>Up to {MAX_FILES} files · {MAX_FILE_MB} MB each</span>
                  <button type="button" className="link-btn" onClick={handleDemo} disabled={busy}>
                    No papers? Try the 5-year sample <ChevronRight size={14} />
                  </button>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => restoreRef.current?.click()}
                    disabled={busy}
                  >
                    <Upload size={14} /> Restore a backup
                  </button>
                  <input
                    ref={restoreRef}
                    type="file"
                    accept=".json,application/json"
                    className="sr-only"
                    onChange={onRestoreChange}
                    aria-label="Restore analysis backup from the upload page"
                  />
                </div>
                <div className="upload-note" role="note" aria-label="Tips for accurate results">
                  <span className="upload-note-icon">
                    <Lightbulb size={17} aria-hidden="true" />
                  </span>
                  <div>
                    <strong>For very accurate results</strong>
                    <ul>
                      <li>Upload a PDF that contains previous year question papers of the same subject.</li>
                      <li>Add 3 to 5 years of papers so the app can find repeated questions.</li>
                      <li>Use papers from the same exam board, class, and subject.</li>
                      <li>Pick a clear, text-based PDF. Blurry scans and photos can lose words.</li>
                      <li>Upload one paper per year. Do not mix subjects.</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>
            <div className="upload-float-note" aria-hidden="true">
              <span className="float-dot" />
              Runs in your browser
            </div>
          </div>
        </section>

        <section className="format-strip" aria-label="Supported file types">
          <span>Built for real exam papers</span>
          <div>
            <span>
              <FileText size={15} /> PDF question papers
            </span>
            <span>
              <ScanText size={15} /> Scanned pages with OCR
            </span>
            <span>
              <Layers3 size={15} /> Word, Excel, CSV
            </span>
            <span>
              <ListChecks size={15} /> Multiple years at once
            </span>
          </div>
        </section>

        <section className="how-section" id="how-it-works">
          <div className="section-intro">
            <span className="eyebrow">
              <span className="eyebrow-dot" /> How it works
            </span>
            <h2>From a pile of PYQs to a study plan.</h2>
            <p>
              No black box. Every prediction shows its frequency, recency weight, and reason. You can check the
              backtest on your own latest paper.
            </p>
          </div>
          <div className="steps-grid">
            {STEPS.map((step) => (
              <article className="step-card" key={step.n}>
                <div className="step-card-top">
                  <span className="step-card-icon">{step.icon}</span>
                  <span className="step-card-num">{step.n}</span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="how-section proof-section" aria-label="Why the prediction works">
          <div className="section-intro">
            <span className="eyebrow">
              <span className="eyebrow-dot" /> The prediction engine
            </span>
            <h2>A predictor you can check, not just trust.</h2>
            <p>
              Papermind does not guess. It reads your past papers, finds the real repeats, weighs recent years, and
              shows the reason behind every ranked question. Then it tests itself on your own papers.
            </p>
          </div>
          <div className="steps-grid">
            <article className="step-card">
              <div className="step-card-top">
                <span className="step-card-icon">
                  <GitCompareArrows size={20} />
                </span>
              </div>
              <h3>Finds real repeats</h3>
              <p>Matches wording across years, even when marks or numbers change. True repeats rise to the top.</p>
            </article>
            <article className="step-card">
              <div className="step-card-top">
                <span className="step-card-icon">
                  <Target size={20} />
                </span>
              </div>
              <h3>Weighs recent years</h3>
              <p>Newer papers count more. Fresh repeats and returning patterns get a small, clear boost.</p>
            </article>
            <article className="step-card">
              <div className="step-card-top">
                <span className="step-card-icon">
                  <ListChecks size={20} />
                </span>
              </div>
              <h3>Shows its work</h3>
              <p>Every ranked question lists its score, the years it appeared, and the reasons. No black box.</p>
            </article>
            <article className="step-card">
              <div className="step-card-top">
                <span className="step-card-icon">
                  <FileCheck2 size={20} />
                </span>
              </div>
              <h3>Tests itself on your papers</h3>
              <p>
                A held-out backtest hides a real paper, predicts it from earlier years, and measures how much it
                covered. Calibration bands compare scores with real results.
              </p>
            </article>
          </div>
          <p className="proof-note">
            <strong>Accuracy is measured, not promised.</strong> Your report shows the real hit rates and score bands
            from your own papers. Use the scores as study priorities, not guarantees.
          </p>
        </section>

        <section className="sample-band" id="sample">
          <div className="sample-band-copy">
            <span className="eyebrow light">
              <span className="eyebrow-dot coral" /> See it with real structure
            </span>
            <h2>Explore a complete five-year sample.</h2>
            <p>
              {DEMO_INFO.subject} ({DEMO_INFO.code}) from {DEMO_INFO.university}, {DEMO_INFO.years}.{' '}
              {DEMO_INFO.description}
            </p>
            <div className="sample-chips">
              <span>90 parsed questions</span>
              <span>Internal choices</span>
              <span>40 patterns</span>
              <span>Printable paper</span>
            </div>
          </div>
          <div className="sample-band-action">
            <div className="sample-stack" aria-hidden="true">
              {[2025, 2024, 2023].map((year) => (
                <div className="sample-sheet" key={year}>
                  <span>END SEM</span>
                  <strong>{year}</strong>
                  <i />
                  <i />
                  <i />
                </div>
              ))}
            </div>
            <button type="button" className="btn btn-light btn-large" onClick={handleDemo} disabled={busy}>
              {phase === 'demo' ? <LoaderCircle size={18} className="spin" /> : <Sparkles size={17} />}
              {phase === 'demo' ? 'Building sample…' : 'Open sample analysis'}
              <ArrowRight size={17} />
            </button>
          </div>
        </section>

        <section className="promise-row">
          <div>
            <ShieldCheck size={19} />
            <strong>Your files stay private.</strong>
            <span>Reading, OCR, and prediction run in your browser. Your files never leave this device.</span>
          </div>
          <div>
            <Zap size={19} />
            <strong>Fast by design.</strong>
            <span>Text is extracted once, then reused for pattern, unit, and probability analysis.</span>
          </div>
          <div>
            <Target size={19} />
            <strong>Honest confidence.</strong>
            <span>Scores are backtested on your latest paper and clearly marked as estimates.</span>
          </div>
        </section>
      </main>

      <section className="developer-row" aria-label="About the developer">
        <div className="developer-card">
          <span className="developer-avatar" aria-hidden="true">AS</span>
          <div>
            <span className="eyebrow">About the developer</span>
            <h2>Akshmit Sharma</h2>
            <p>
              Papermind AI is designed and built by Akshmit Sharma. He made it so students can study from real
              past-paper patterns instead of guesswork. Every score shows its reasons, and every file stays on the
              student&apos;s device.
            </p>
            <div className="developer-links">
              {DEVELOPER_LINKS.map(({ label, href, icon: Icon }) => (
                <a
                  key={href}
                  className="developer-link"
                  href={href}
                  target={href.startsWith('mailto:') ? undefined : '_blank'}
                  rel={href.startsWith('mailto:') ? undefined : 'noreferrer'}
                >
                  <Icon size={14} />
                  <span>{label}</span>
                </a>
              ))}
            </div>
          </div>
        </div>
      </section>

      <footer className="landing-footer">
        <Logo />
        <p>Question paper intelligence for students. Files stay in your browser.</p>
        <span>Supported: PDF · DOCX · XLSX · TXT · CSV · JPG · PNG · WEBP · ZIP</span>
        <div className="footer-contact">
          <span>Contact the developer:</span>
          {DEVELOPER_LINKS.map(({ label, href, icon: Icon }) => (
            <a
              key={href}
              className="developer-link"
              href={href}
              target={href.startsWith('mailto:') ? undefined : '_blank'}
              rel={href.startsWith('mailto:') ? undefined : 'noreferrer'}
            >
              <Icon size={13} />
              <span>{label}</span>
            </a>
          ))}
        </div>
      </footer>
    </div>
  );
}
