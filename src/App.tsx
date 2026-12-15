import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Eye,
  FileText,
  Layers,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import {
  LayoutSettings,
  PracticalItem,
  PracticalSection,
  SubmissionMeta,
} from './types';
import {
  clearWorkspaceDraft,
  loadLayoutSettings,
  loadSubmissionMeta,
  purgeAllLocalCaches,
} from './lib/storage';
import { classifyScreenshot } from './lib/classifier';
import { autoMatchAndSort } from './lib/matcher';
import { buildPlannedPages } from './lib/layoutEngine';
import {
  createPracticalItemFromFile,
  formatBytes,
  generateSampleLabFiles,
} from './lib/imageUtils';
import { recognizeScreenshotText } from './lib/ocrWorker';
import { generateSubmissionPdf } from './lib/pdfExporter';
import { TopBar } from './components/TopBar';
import { SubmissionForm } from './components/SubmissionForm';
import { IntakeZone } from './components/IntakeZone';
import { PracticalList } from './components/PracticalList';
import { LivePreview } from './components/LivePreview';
import { CropModal } from './components/CropModal';

export function App() {
  const [meta, setMeta] = useState<SubmissionMeta>(() => loadSubmissionMeta());
  const [settings, setSettings] = useState<LayoutSettings>(() => loadLayoutSettings());
  const [items, setItems] = useState<PracticalItem[]>([]);
  const [sections, setSections] = useState<PracticalSection[]>([]);

  const [toast, setToast] = useState<string | null>(null);
  const [cropTarget, setCropTarget] = useState<PracticalItem | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isLoadingSample, setIsLoadingSample] = useState(false);
  const [isOrganizing, setIsOrganizing] = useState(false);
  const [lastExportSize, setLastExportSize] = useState<number | null>(null);
  const [mobileTab, setMobileTab] = useState<'edit' | 'preview'>('edit');
  const [showDetails, setShowDetails] = useState(false);

  const autoMatchAfterOcrRef = useRef(false);
  const ocrRunningRef = useRef(false);
  const itemsRef = useRef(items);
  const sectionsRef = useRef(sections);
  const settingsRef = useRef(settings);

  itemsRef.current = items;
  sectionsRef.current = sections;
  settingsRef.current = settings;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  // Nothing in this app is cached: every field, screenshot and setting
  // lives only in memory for the current tab. On first mount, also wipe
  // anything a pre-privacy version of the app may have already saved to
  // localStorage/IndexedDB on this browser, so no old data lingers.
  useEffect(() => {
    purgeAllLocalCaches();
  }, []);

  // Progressive local OCR queue
  const ocrStats = useMemo(() => {
    const scanningOrIdle = items.filter(
      (i) => i.ocrStatus === 'idle' || i.ocrStatus === 'scanning'
    ).length;
    const total = items.length;
    return {
      active: settings.smartOcrEnabled && scanningOrIdle > 0,
      done: total - scanningOrIdle,
      total,
    };
  }, [items, settings.smartOcrEnabled]);

  useEffect(() => {
    if (!settings.smartOcrEnabled || ocrRunningRef.current) return;
    const nextIdle = items.find((i) => i.ocrStatus === 'idle');
    if (!nextIdle) {
      // If a batch just finished OCR, auto-match & sort once
      if (
        autoMatchAfterOcrRef.current &&
        items.length > 0 &&
        !items.some((i) => i.ocrStatus === 'scanning' || i.ocrStatus === 'idle')
      ) {
        autoMatchAfterOcrRef.current = false;
        const result = autoMatchAndSort(
          itemsRef.current,
          sectionsRef.current,
          settingsRef.current.sortMode,
          settingsRef.current.startingPracticalNumber
        );
        setItems(result.items);
        setSections(result.sections);
        showToast(result.summary);
        // Let the "Organizing..." overlay hold for a beat so the reveal
        // reads as a deliberate transition rather than a flash.
        setTimeout(() => setIsOrganizing(false), 350);
      }
      return;
    }

    ocrRunningRef.current = true;
    const targetId = nextIdle.id;
    setItems((prev) =>
      prev.map((it) => (it.id === targetId ? { ...it, ocrStatus: 'scanning' } : it))
    );

    recognizeScreenshotText(nextIdle.dataUrl).then((text) => {
      ocrRunningRef.current = false;
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== targetId) return it;
          if (text === null) {
            return { ...it, ocrStatus: 'skipped' };
          }
          const updatedCls = classifyScreenshot({
            fileName: it.fileName,
            ocrText: text,
            visual:
              it.avgLuminance !== undefined && it.hueDiversity !== undefined
                ? {
                    avgLuminance: it.avgLuminance,
                    hueDiversity: it.hueDiversity,
                    edgeSharpness: 0.2,
                    indentVariance: 0.25,
                  }
                : undefined,
            width: it.width,
            height: it.height,
          });
          return {
            ...it,
            ocrText: text,
            ocrStatus: 'done',
            kind:
              it.detectionReason === 'Manual selection' ? it.kind : updatedCls.kind,
            confidence:
              it.detectionReason === 'Manual selection'
                ? it.confidence
                : updatedCls.confidence,
            detectionReason:
              it.detectionReason === 'Manual selection'
                ? it.detectionReason
                : updatedCls.reason,
            detectedGroupNumber:
              updatedCls.detectedGroupNumber ?? it.detectedGroupNumber,
          };
        })
      );
    });
  }, [items, settings.smartOcrEnabled, showToast]);

  const ingestBlobs = useCallback(
    async (entries: Array<{ blob: Blob; fileName: string }>) => {
      const imageEntries = entries.filter((e) => e.blob.type.startsWith('image/'));
      if (imageEntries.length === 0) return;

      const baseSecId = sectionsRef.current[0]?.id ?? 'sec-temp-1';
      const now = Date.now();
      const newItems: PracticalItem[] = [];

      for (let i = 0; i < imageEntries.length; i++) {
        try {
          const item = await createPracticalItemFromFile(
            imageEntries[i].blob,
            imageEntries[i].fileName,
            baseSecId,
            now + i
          );
          if (!settingsRef.current.smartOcrEnabled) {
            item.ocrStatus = 'skipped';
          }
          newItems.push(item);
        } catch (err) {
          console.error('Failed to ingest image:', err);
        }
      }

      if (newItems.length === 0) return;

      const combined = [...itemsRef.current, ...newItems];
      const sorted = autoMatchAndSort(
        combined,
        sectionsRef.current,
        settingsRef.current.sortMode,
        settingsRef.current.startingPracticalNumber
      );
      const willRefineAfterOcr =
        settingsRef.current.smartOcrEnabled && newItems.length > 1;
      autoMatchAfterOcrRef.current = settingsRef.current.smartOcrEnabled;
      if (willRefineAfterOcr) {
        // More than one screenshot just came in and OCR will re-pair them
        // shortly — hold the organizing overlay instead of flashing the
        // rough initial grouping before quietly re-sorting underneath it.
        setIsOrganizing(true);
      }
      setItems(sorted.items);
      setSections(sorted.sections);
      setLastExportSize(null);
      if (!willRefineAfterOcr) {
        showToast(
          `Added ${newItems.length} screenshot${newItems.length === 1 ? '' : 's'} — ${sorted.summary}`
        );
      }
    },
    [showToast]
  );

  const handleFilesSelected = useCallback(
    (files: FileList | File[]) => {
      const list = Array.from(files).map((f) => ({
        blob: f,
        fileName: f.name || `Screenshot_${Date.now()}.png`,
      }));
      void ingestBlobs(list);
    },
    [ingestBlobs]
  );

  // Global Ctrl+V paste handler
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const clipboardItems = e.clipboardData?.items;
      if (!clipboardItems) return;

      const pastedImages: Array<{ blob: Blob; fileName: string }> = [];
      for (let i = 0; i < clipboardItems.length; i++) {
        const ci = clipboardItems[i];
        if (ci.kind === 'file' && ci.type.startsWith('image/')) {
          const file = ci.getAsFile();
          if (file) {
            const stamp = new Date()
              .toISOString()
              .replace(/[:.]/g, '-')
              .slice(0, 19);
            const ext = file.type.split('/')[1] || 'png';
            const name =
              file.name && file.name !== 'image.png'
                ? file.name
                : `Pasted_${stamp}_${i + 1}.${ext}`;
            pastedImages.push({ blob: file, fileName: name });
          }
        }
      }

      if (pastedImages.length > 0) {
        e.preventDefault();
        void ingestBlobs(pastedImages);
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [ingestBlobs]);

  const handleLoadSample = async () => {
    setIsLoadingSample(true);
    try {
      const samples = await generateSampleLabFiles();
      if (!meta.studentName.trim() && !meta.subjectName.trim()) {
        setMeta((prev) => ({
          ...prev,
          subjectName: prev.subjectName || 'Data Structures & Algorithms',
          subjectCode: prev.subjectCode || 'CS301',
          assignmentTitle:
            prev.assignmentTitle === 'Practical Submission'
              ? 'Lab Practical 4 — Searching & Sorting'
              : prev.assignmentTitle,
        }));
      }
      await ingestBlobs(samples);
    } finally {
      setIsLoadingSample(false);
    }
  };

  const handleAutoSort = () => {
    autoMatchAfterOcrRef.current = false;
    const result = autoMatchAndSort(
      items,
      sections,
      settings.sortMode,
      settings.startingPracticalNumber
    );
    setItems(result.items);
    setSections(result.sections);
    showToast(result.summary);
  };

  const handleUpdateSection = (
    sectionId: string,
    patch: Partial<PracticalSection>
  ) => {
    setSections((prev) =>
      prev.map((s) => (s.id === sectionId ? { ...s, ...patch } : s))
    );
  };

  const handleAddSection = () => {
    const nextNum =
      sections.length > 0
        ? Math.max(...sections.map((s) => s.number)) + 1
        : settings.startingPracticalNumber;
    setSections((prev) => [
      ...prev,
      {
        id: `sec-manual-${Date.now()}`,
        number: nextNum,
        name: `Practical ${nextNum}`,
        aim: '',
        theoryText: '',
        conclusion: '',
      },
    ]);
  };

  const handleDeleteSection = (sectionId: string) => {
    const remaining = sections.filter((s) => s.id !== sectionId);
    if (remaining.length === 0) return;
    const fallbackId = remaining[0].id;
    setSections(
      remaining.map((s, idx) => ({
        ...s,
        number: settings.startingPracticalNumber + idx,
      }))
    );
    setItems((prev) =>
      prev.map((it) =>
        it.sectionId === sectionId ? { ...it, sectionId: fallbackId } : it
      )
    );
  };

  const handleMoveSection = (sectionId: string, dir: -1 | 1) => {
    setSections((prev) => {
      const idx = prev.findIndex((s) => s.id === sectionId);
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy.map((s, i) => ({
        ...s,
        number: settings.startingPracticalNumber + i,
      }));
    });
  };

  const handleUpdateItem = (itemId: string, patch: Partial<PracticalItem>) => {
    autoMatchAfterOcrRef.current = false;
    setItems((prev) =>
      prev.map((it) => (it.id === itemId ? { ...it, ...patch } : it))
    );
  };

  const handleDeleteItem = (itemId: string) => {
    setItems((prev) => prev.filter((it) => it.id !== itemId));
  };

  const handleMoveItem = (itemId: string, dir: -1 | 1) => {
    setItems((prev) => {
      const item = prev.find((i) => i.id === itemId);
      if (!item) return prev;
      const sameSecIndices = prev
        .map((it, idx) => (it.sectionId === item.sectionId ? idx : -1))
        .filter((idx) => idx >= 0);
      const posInSec = sameSecIndices.indexOf(prev.indexOf(item));
      const swapPos = posInSec + dir;
      if (posInSec < 0 || swapPos < 0 || swapPos >= sameSecIndices.length) {
        return prev;
      }
      const copy = [...prev];
      const a = sameSecIndices[posInSec];
      const b = sameSecIndices[swapPos];
      [copy[a], copy[b]] = [copy[b], copy[a]];
      return copy;
    });
  };

  const handleApplyCrop = (
    itemId: string,
    dataUrl: string,
    width: number,
    height: number,
    rotation: 0 | 90 | 180 | 270
  ) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId ? { ...it, dataUrl, width, height, rotation } : it
      )
    );
  };

  const handleClearAll = async () => {
    setItems([]);
    setSections([]);
    setLastExportSize(null);
    await clearWorkspaceDraft();
    showToast('Workspace cleared.');
  };

  const plannedPages = useMemo(
    () => buildPlannedPages(items, sections, meta, settings),
    [items, sections, meta, settings]
  );

  const detailsSummary = [
    meta.studentName,
    meta.enrollmentNumber || meta.rollNumber,
    meta.subjectName || meta.subjectCode,
  ]
    .filter((v) => v.trim())
    .join(' · ');

  const handleExportPdf = async () => {
    if (items.length === 0) return;
    setIsExporting(true);
    try {
      const res = await generateSubmissionPdf(plannedPages, meta, settings);
      setLastExportSize(res.sizeBytes);

      const url = URL.createObjectURL(res.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = res.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);

      showToast(
        `Exported ${res.fileName} (${formatBytes(res.sizeBytes)} • ${res.pageCount} page${res.pageCount === 1 ? '' : 's'})`
      );
    } catch (err) {
      console.error('PDF export failed:', err);
      showToast('Could not generate PDF. Please check your screenshots.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-100">
      <TopBar
        itemCount={items.length}
        sectionCount={sections.length}
        pageCount={plannedPages.length}
        onAutoSort={handleAutoSort}
        onExportPdf={handleExportPdf}
        onClearAll={handleClearAll}
        isExporting={isExporting}
        lastExportSizeBytes={lastExportSize}
      />

      {/* Mobile Tab Switcher */}
      <div className="flex shrink-0 border-b border-slate-200 bg-white lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTab('edit')}
          className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs font-semibold ${
            mobileTab === 'edit'
              ? 'border-b-2 border-indigo-600 text-indigo-600'
              : 'text-slate-500'
          }`}
        >
          <Layers className="h-4 w-4" />
          Edit ({items.length})
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('preview')}
          className={`flex flex-1 items-center justify-center gap-1.5 py-2.5 text-xs font-semibold ${
            mobileTab === 'preview'
              ? 'border-b-2 border-indigo-600 text-indigo-600'
              : 'text-slate-500'
          }`}
        >
          <Eye className="h-4 w-4" />
          Preview ({plannedPages.length})
        </button>
      </div>

      {/* Main Split Workspace */}
      <main className="relative mx-auto flex w-full min-h-0 max-w-[1600px] flex-1 flex-col overflow-hidden lg:flex-row">
        {/* Organizing Overlay — shown while OCR-based code/output matching
            finishes, so the UI reveals the final grouping in one clean
            transition instead of flashing the rough initial grouping. */}
        <div
          aria-hidden={!isOrganizing}
          className={`absolute inset-0 z-30 flex items-center justify-center bg-white/70 backdrop-blur-sm transition-opacity duration-300 ${
            isOrganizing ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
          }`}
        >
          <div className="flex flex-col items-center gap-3 rounded-2xl bg-white px-8 py-6 shadow-xl ring-1 ring-slate-200">
            <div className="relative flex h-12 w-12 items-center justify-center">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-indigo-400 opacity-40" />
              <span className="relative inline-flex h-12 w-12 items-center justify-center rounded-full bg-indigo-600 text-white">
                <Wand2 className="h-5 w-5" />
              </span>
            </div>
            <div className="text-center">
              <p className="text-sm font-semibold text-slate-900">
                Organizing code &amp; output…
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Matching {ocrStats.done} of {ocrStats.total} screenshots
              </p>
            </div>
          </div>
        </div>

        {/* Left Sidebar — icon-only Details up top, then the screenshot
            "layers" list filling the rest of the column and scrolling on
            its own, independent of the PDF preview. */}
        <div
          className={`min-h-0 w-full shrink-0 flex-col border-r border-slate-200 bg-slate-50/70 lg:flex lg:w-[380px] xl:w-[420px] ${
            mobileTab === 'edit' ? 'flex' : 'hidden'
          }`}
        >
          {/* Details — collapsed to a single icon + summary; opens a popover */}
          <div className="relative shrink-0 border-b border-slate-200 bg-white px-2 py-2">
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              title="Your Details"
              className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1.5 text-left transition hover:bg-slate-100"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <FileText className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold text-slate-900">
                  Your Details
                </span>
                <span className="block truncate text-[11px] text-slate-500">
                  {detailsSummary || 'Name, enrollment number & subject'}
                </span>
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                  showDetails ? 'rotate-180' : ''
                }`}
              />
            </button>

            {showDetails && (
              <>
                <button
                  type="button"
                  aria-label="Close details"
                  onClick={() => setShowDetails(false)}
                  className="fixed inset-0 z-40 cursor-default"
                />
                <div className="absolute left-2 right-2 top-full z-50 mt-1.5 max-h-[70vh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl">
                  <SubmissionForm
                    meta={meta}
                    settings={settings}
                    onUpdateMeta={(patch) =>
                      setMeta((prev) => ({ ...prev, ...patch }))
                    }
                    onUpdateSettings={(patch) =>
                      setSettings((prev) => ({ ...prev, ...patch }))
                    }
                  />
                </div>
              </>
            )}
          </div>

          {/* Add screenshots */}
          <div className="shrink-0 p-3">
            <IntakeZone
              onFilesSelected={handleFilesSelected}
              onLoadSample={handleLoadSample}
              ocrProgress={ocrStats}
              isLoadingSample={isLoadingSample}
            />
          </div>

          {/* Layers — the practicals/screenshots list, scrolls on its own */}
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
            <PracticalList
              sections={sections}
              items={items}
              onUpdateSection={handleUpdateSection}
              onAddSection={handleAddSection}
              onDeleteSection={handleDeleteSection}
              onMoveSection={handleMoveSection}
              onUpdateItem={handleUpdateItem}
              onDeleteItem={handleDeleteItem}
              onMoveItem={handleMoveItem}
              onCropItem={(it) => setCropTarget(it)}
            />
          </div>
        </div>

        {/* Right Live Preview — its own scroll area, independent of the sidebar */}
        <div
          className={`min-h-0 flex-1 flex-col overflow-hidden bg-slate-200/70 lg:flex ${
            mobileTab === 'preview' ? 'flex' : 'hidden'
          }`}
        >
          <LivePreview
            pages={plannedPages}
            meta={meta}
            settings={settings}
            hasItems={items.length > 0}
          />
        </div>
      </main>

      {/* Crop & Rotate Modal */}
      {cropTarget && (
        <CropModal
          item={cropTarget}
          onClose={() => setCropTarget(null)}
          onApply={handleApplyCrop}
        />
      )}

      {/* Floating Toast */}
      {toast && (
        <div className="fixed right-5 bottom-5 z-50 flex max-w-md items-center gap-2.5 rounded-xl bg-slate-900 px-4 py-3 text-xs font-medium text-white shadow-xl">
          {toast.includes('Exported') ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <Sparkles className="h-4 w-4 shrink-0 text-indigo-400" />
          )}
          <span className="flex-1">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="rounded p-0.5 text-slate-400 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
