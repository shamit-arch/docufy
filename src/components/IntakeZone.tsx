import React, { useRef, useState } from 'react';
import { ClipboardPaste, ImagePlus, Loader2, Sparkles } from 'lucide-react';

interface IntakeZoneProps {
  onFilesSelected: (files: FileList | File[]) => void;
  onLoadSample: () => void;
  ocrProgress: { active: boolean; done: number; total: number };
  isLoadingSample: boolean;
}

export const IntakeZone: React.FC<IntakeZoneProps> = ({
  onFilesSelected,
  onLoadSample,
  ocrProgress,
  isLoadingSample,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesSelected(e.dataTransfer.files);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`rounded-xl border-2 border-dashed p-4 transition ${
        isDragging
          ? 'border-indigo-500 bg-indigo-50/70'
          : 'border-slate-300 bg-white hover:border-indigo-300'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onFilesSelected(e.target.files);
            e.target.value = '';
          }
        }}
      />

      <div className="flex flex-col items-center text-center">
        <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
          <ClipboardPaste className="h-5 w-5" />
        </div>
        <h3 className="text-sm font-semibold text-slate-900">
          Add your screenshots
        </h3>
        <p className="mt-0.5 max-w-xs text-xs text-slate-500">
          Paste with <span className="font-semibold text-slate-700">Ctrl+V</span>, drag &amp; drop, or choose files — in any order. We pair each code with its output automatically.
        </p>

        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            Choose Screenshots
          </button>

          <button
            type="button"
            onClick={onLoadSample}
            disabled={isLoadingSample}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
          >
            {isLoadingSample ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
            )}
            Try a Sample
          </button>
        </div>

        {ocrProgress.active && (
          <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700">
            <Loader2 className="h-3 w-3 animate-spin" />
            Reading screenshots ({ocrProgress.done}/{ocrProgress.total})...
          </div>
        )}
      </div>
    </div>
  );
};
