import React from 'react';
import { Download, FileCheck2, Loader2, Trash2, Wand2 } from 'lucide-react';
import { formatBytes } from '../lib/imageUtils';

interface TopBarProps {
  itemCount: number;
  sectionCount: number;
  pageCount: number;
  onAutoSort: () => void;
  onExportPdf: () => void;
  onClearAll: () => void;
  isExporting: boolean;
  lastExportSizeBytes: number | null;
}

export const TopBar: React.FC<TopBarProps> = ({
  itemCount,
  sectionCount,
  pageCount,
  onAutoSort,
  onExportPdf,
  onClearAll,
  isExporting,
  lastExportSizeBytes,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <FileCheck2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-slate-900">
              PracticalFormatter
            </h1>
            <p className="text-xs text-slate-500">
              {itemCount === 0
                ? 'Drop in your screenshots to get started'
                : `${itemCount} screenshot${itemCount === 1 ? '' : 's'} · ${sectionCount} practical${sectionCount === 1 ? '' : 's'} · ${pageCount} page${pageCount === 1 ? '' : 's'}`}
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onAutoSort}
            disabled={itemCount === 0}
            title="Re-sort and pair screenshots automatically"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Wand2 className="h-3.5 w-3.5 text-indigo-600" />
            Auto-Sort
          </button>

          {itemCount > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              title="Clear all screenshots"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          )}

          <button
            type="button"
            onClick={onExportPdf}
            disabled={itemCount === 0 || isExporting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {isExporting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Building PDF...
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                Download PDF
                {lastExportSizeBytes !== null && (
                  <span className="ml-1 rounded bg-indigo-500/70 px-1.5 py-0.5 text-[10px]">
                    {formatBytes(lastExportSizeBytes)}
                  </span>
                )}
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
