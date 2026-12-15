import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Eye, Layers, Sparkles, X } from 'lucide-react';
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
  loadWorkspaceDraft,
  saveLayoutSettings,
  saveSubmissionMeta,
  saveWorkspaceDraft,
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
  const [hydrated, setHydrated] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const [cropTarget, setCropTarget] = useState<PracticalItem | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isLoadingSample, setIsLoadingSample] = useState(false);
  const [lastExportSize, setLastExportSize] = useState<number | null>(null);
  const [mobileTab, setMobileTab] = useState<'edit' | 'preview'>('edit');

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

  // Hydrate workspace draft from IndexedDB
  useEffect(() => {
    loadWorkspaceDraft().then((draft) => {
      if (draft && draft.items.length > 0) {
        setItems(draft.items);
        setSections(draft.sections);
      }
      setHydrated(true);
    });
  }, []);

  // Persist meta & settings
  useEffect(() => {
    saveSubmissionMeta(meta);
  }, [meta]);

  useEffect(() => {
    saveLayoutSettings(settings);
  }, [settings]);

  // Persist workspace draft
  useEffect(() => {
    if (!hydrated) return;
    const t = setTimeout(() => {
      saveWorkspaceDraft({
        items,
        sections,
        updatedAt: Date.now(),
      });
    }, 250);
    return () => clearTimeout(t);
  }, [items, sections, hydrated]);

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
      autoMatchAfterOcrRef.current = settingsRef.current.smartOcrEnabled;
      setItems(sorted.items);
      setSections(sorted.sections);
      setLastExportSize(null);
      showToast(
        `Added ${newItems.length} screenshot${newItems.length === 1 ? '' : 's'} — ${sorted.summary}`
      );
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
    <div className="flex min-h-screen flex-col bg-slate-100">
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
      <div className="flex border-b border-slate-200 bg-white lg:hidden">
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
      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col lg:h-[calc(100vh-61px)] lg:flex-row lg:overflow-hidden">
        {/* Left Sidebar */}
        <div
          className={`w-full shrink-0 space-y-4 overflow-y-auto border-r border-slate-200 bg-slate-50/70 p-4 lg:block lg:w-[460px] xl:w-[500px] ${
            mobileTab === 'edit' ? 'block' : 'hidden'
          }`}
        >
          <SubmissionForm
            meta={meta}
            settings={settings}
            onUpdateMeta={(patch) => setMeta((prev) => ({ ...prev, ...patch }))}
            onUpdateSettings={(patch) =>
              setSettings((prev) => ({ ...prev, ...patch }))
            }
          />

          <IntakeZone
            onFilesSelected={handleFilesSelected}
            onLoadSample={handleLoadSample}
            ocrProgress={ocrStats}
            isLoadingSample={isLoadingSample}
          />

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

        {/* Right Live Preview */}
        <div
          className={`flex-1 bg-slate-200/70 lg:block ${
            mobileTab === 'preview' ? 'block' : 'hidden'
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
