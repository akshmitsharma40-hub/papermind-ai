import { useState } from 'react';
import type { AnalysisResult } from './types';
import type { TabId } from './lib/nav';
import { ANALYSIS_VERSION } from './lib/analyze';
import { UploadView } from './components/UploadView';
import { ResultsView } from './components/ResultsView';

const STORAGE_KEY = 'papermind-analysis-v6';

function loadSavedAnalysis(): AnalysisResult | null {
  try {
    // Remove the old Gemini key and old AI settings. AI setup is removed from the app.
    localStorage.removeItem('papermind-ai-config-v1');
    // Drop analyses saved by older versions. They may contain garbled OCR text.
    localStorage.removeItem('papermind-analysis-v3');
    localStorage.removeItem('papermind-analysis-v4');
    localStorage.removeItem('papermind-analysis-v5');
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AnalysisResult;
    if (
      parsed &&
      parsed.version === ANALYSIS_VERSION &&
      parsed.meta &&
      Array.isArray(parsed.predictions) &&
      parsed.paper &&
      Array.isArray(parsed.sections) &&
      parsed.paper.sections?.length
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

/** Saves the analysis in this browser. Returns false when the browser storage cannot hold it. */
function saveAnalysis(result: AnalysisResult): boolean {
  try {
    const json = JSON.stringify(result);
    if (json.length < 4_500_000) {
      localStorage.setItem(STORAGE_KEY, json);
      return true;
    }
    localStorage.removeItem(STORAGE_KEY);
    return false;
  } catch {
    // Storage can be full or blocked. The analysis still works for this session.
    return false;
  }
}

export default function App() {
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(() => loadSavedAnalysis());
  const [saved, setSaved] = useState(true);
  const [tab, setTab] = useState<TabId>('overview');

  const handleComplete = (result: AnalysisResult) => {
    setSaved(saveAnalysis(result));
    setAnalysis(result);
    setTab('overview');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleRestore = (result: AnalysisResult) => {
    setSaved(saveAnalysis(result));
    setAnalysis(result);
    setTab('overview');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleReset = () => {
    if (
      !window.confirm(
        'Start a new analysis? This clears the saved analysis from this browser. Download a Backup first if you want to keep it.',
      )
    ) {
      return;
    }
    setAnalysis(null);
    setTab('overview');
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore blocked storage.
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  if (!analysis) {
    return <UploadView onComplete={handleComplete} onRestore={handleRestore} />;
  }

  return (
    <ResultsView
      analysis={analysis}
      tab={tab}
      onTabChange={setTab}
      onReset={handleReset}
      onRestore={handleRestore}
      saved={saved}
    />
  );
}
