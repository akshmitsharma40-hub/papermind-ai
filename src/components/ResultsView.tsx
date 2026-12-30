import {
  BadgeCheck,
  ChartColumn,
  CheckCircle2,
  CircleAlert,
  Download,
  FileText,
  Flame,
  Layers3,
  LayoutDashboard,
  ListChecks,
  Plus,
  Printer,
  Repeat2,
  RotateCcw,
  ShieldCheck,
  Target,
  Upload,
} from 'lucide-react';
import { useRef } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import type { AnalysisResult } from '../types';
import type { TabId } from '../lib/nav';
import { TAB_TITLES } from '../lib/nav';
import { Logo, cn } from './ui';
import { downloadJsonFile, downloadPdfFile, safeFileStem } from '../lib/export';
import { paperToPdf } from '../lib/pdf';
import { backupErrorMessage, buildBackup, restoreBackup } from '../lib/backup';
import { SheetPage } from './pages/SheetPage';
import { OverviewPage } from './pages/OverviewPage';
import { PatternPage } from './pages/PatternPage';
import { RepeatedPage } from './pages/RepeatedPage';
import { UnitsPage } from './pages/UnitsPage';
import { PredictionsPage } from './pages/PredictionsPage';
import { ComebackPage } from './pages/ComebackPage';
import { PaperPage } from './pages/PaperPage';
import { AccuracyPage } from './pages/AccuracyPage';
import { ConfidencePage } from './pages/ConfidencePage';
import { PriorityPage } from './pages/PriorityPage';

interface NavItem {
  id: TabId;
  label: string;
  part: string;
  icon: ReactNode;
}

const NAV_GROUPS: Array<{ label: string; items: NavItem[] }> = [
  {
    label: 'Analysis',
    items: [
      { id: 'overview', label: 'Overview', part: 'Start', icon: <LayoutDashboard size={17} /> },
      { id: 'pattern', label: 'Pattern analysis', part: '1', icon: <ChartColumn size={17} /> },
      { id: 'repeated', label: 'Repeated questions', part: '2', icon: <Repeat2 size={17} /> },
      { id: 'units', label: 'Unit-wise prediction', part: '3', icon: <Layers3 size={17} /> },
    ],
  },
  {
    label: 'Predictions',
    items: [
      { id: 'predictions', label: 'Probability tiers', part: '4–5', icon: <Target size={17} /> },
      { id: 'comeback', label: 'Comeback questions', part: '6', icon: <RotateCcw size={17} /> },
      { id: 'paper', label: 'Predicted paper', part: '7', icon: <FileText size={17} /> },
    ],
  },
  {
    label: 'Report',
    items: [
      { id: 'accuracy', label: 'Accuracy report', part: '8', icon: <BadgeCheck size={17} /> },
      { id: 'confidence', label: 'Confidence scores', part: '9', icon: <ListChecks size={17} /> },
      { id: 'priority', label: 'Study priority', part: '10', icon: <Flame size={17} /> },
      { id: 'sheet', label: 'Revision sheet', part: '11', icon: <FileText size={17} /> },
    ],
  },
];


export function ResultsView({
  analysis,
  tab,
  onTabChange,
  onReset,
  onRestore,
  saved,
}: {
  analysis: AnalysisResult;
  tab: TabId;
  onTabChange: (tab: TabId) => void;
  onReset: () => void;
  onRestore: (result: AnalysisResult) => void;
  saved: boolean;
}) {
  const restoreInputRef = useRef<HTMLInputElement>(null);
  const jumpToTop = () => {
    const root = document.documentElement;
    const previous = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    window.scrollTo(0, 0);
    root.style.scrollBehavior = previous;
  };

  const navigate = (next: TabId) => {
    onTabChange(next);
    jumpToTop();
  };

  const handleDownload = () => {
    const stem = safeFileStem(`${analysis.meta.subject}_${analysis.paper.predictedYear ?? 'predicted'}_paper`);
    downloadPdfFile(`${stem}.pdf`, paperToPdf(analysis.paper));
  };

  const handleBackup = () => {
    const stem = safeFileStem(`${analysis.meta.subject}_${analysis.paper.predictedYear ?? 'predicted'}`);
    downloadJsonFile(`${stem}_papermind_backup.json`, buildBackup(analysis));
  };

  const handleRestoreFile = async (event: ChangeEvent<HTMLInputElement>) => {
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

  const handlePrint = () => {
    if (tab !== 'paper') {
      onTabChange('paper');
      jumpToTop();
      window.setTimeout(() => window.print(), 280);
    } else {
      window.print();
    }
  };

  const renderPage = () => {
    switch (tab) {
      case 'overview':
        return <OverviewPage analysis={analysis} onNavigate={navigate} />;
      case 'pattern':
        return <PatternPage analysis={analysis} />;
      case 'repeated':
        return <RepeatedPage analysis={analysis} />;
      case 'units':
        return <UnitsPage analysis={analysis} />;
      case 'predictions':
        return <PredictionsPage analysis={analysis} />;
      case 'comeback':
        return <ComebackPage analysis={analysis} />;
      case 'paper':
        return <PaperPage analysis={analysis} />;
      case 'accuracy':
        return <AccuracyPage analysis={analysis} />;
      case 'confidence':
        return <ConfidencePage analysis={analysis} />;
      case 'priority':
        return <PriorityPage analysis={analysis} />;
      case 'sheet':
        return <SheetPage analysis={analysis} />;
      default:
        return <OverviewPage analysis={analysis} onNavigate={navigate} />;
    }
  };

  const currentItem = NAV_GROUPS.flatMap((g) => g.items).find((item) => item.id === tab);

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Analysis sections">
        <div className="sidebar-top">
          <Logo light small onClick={() => navigate('overview')} />
          <p className="sidebar-tagline">Question paper intelligence</p>
        </div>

        <nav className="sidebar-nav">
          {NAV_GROUPS.map((group) => (
            <div className="nav-group" key={group.label}>
              <span className="nav-group-label">{group.label}</span>
              {group.items.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className={cn('nav-item', tab === item.id && 'active')}
                  aria-current={tab === item.id ? 'page' : undefined}
                  onClick={() => navigate(item.id)}
                >
                  <span className="nav-icon">{item.icon}</span>
                  <span className="nav-label">{item.label}</span>
                  <span className="nav-part">{item.part}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="sidebar-privacy">
            <span className="privacy-icon">
              <ShieldCheck size={18} />
            </span>
            <div>
              <strong>Private by design</strong>
              <p>Papers are read on this device. Your files never leave this browser.</p>
            </div>
          </div>
          <div className={cn('sidebar-saved', !saved && 'is-unsaved')}>
            {saved ? <CheckCircle2 size={14} /> : <CircleAlert size={14} />}
            {saved
              ? `Saved locally · ${analysis.meta.totalPapers} paper${analysis.meta.totalPapers === 1 ? '' : 's'}`
              : 'Too large to save here · download a Backup'}
          </div>
        </div>
      </aside>

      <div className="content-col">
        <header className="topbar no-print">
          <div className="topbar-left">
            <span className="topbar-crumb">
              Workspace <span>/</span> {currentItem?.label ?? TAB_TITLES[tab]}
            </span>
            <span className="topbar-status">
              <span className="status-dot" /> Analysis ready
            </span>
          </div>
          <div className="topbar-actions">
            <button type="button" className="btn btn-ghost btn-small" onClick={onReset}>
              <Plus size={16} />
              <span className="btn-label">New analysis</span>
            </button>
            <button type="button" className="btn btn-ghost btn-small" onClick={handleBackup} title="Download a backup file of this analysis">
              <Download size={16} />
              <span className="btn-label">Backup</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-small"
              onClick={() => restoreInputRef.current?.click()}
              title="Load a saved backup file"
            >
              <Upload size={16} />
              <span className="btn-label">Restore</span>
            </button>
            <input
              ref={restoreInputRef}
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={handleRestoreFile}
              aria-label="Restore analysis backup"
            />
            <button type="button" className="btn btn-secondary btn-small" onClick={handleDownload}>
              <Download size={16} />
              <span className="btn-label">Download paper</span>
            </button>
            <button type="button" className="btn btn-primary btn-small" onClick={handlePrint}>
              <Printer size={16} />
              <span className="btn-label">Print paper</span>
            </button>
          </div>
        </header>

        <main className="results-main" key={tab}>
          {renderPage()}
        </main>
      </div>
    </div>
  );
}
