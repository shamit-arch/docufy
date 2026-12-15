import React, { useState } from 'react';
import { Check, RotateCw, Undo2, X } from 'lucide-react';
import { PracticalItem } from '../types';
import { applyCropAndRotation, CropRectNormalized } from '../lib/imageUtils';

interface CropModalProps {
  item: PracticalItem;
  onClose: () => void;
  onApply: (itemId: string, dataUrl: string, width: number, height: number, rotation: 0 | 90 | 180 | 270) => void;
}

export const CropModal: React.FC<CropModalProps> = ({ item, onClose, onApply }) => {
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(item.rotation);
  const [crop, setCrop] = useState<CropRectNormalized>({
    x: 0,
    y: 0,
    w: 1,
    h: 1,
  });
  const [isApplying, setIsApplying] = useState(false);

  const rotate90 = () => {
    setRotation((prev) => ((prev + 90) % 360) as 0 | 90 | 180 | 270);
  };

  const resetAll = () => {
    setRotation(0);
    setCrop({ x: 0, y: 0, w: 1, h: 1 });
  };

  const updateEdge = (edge: 'top' | 'bottom' | 'left' | 'right', pct: number) => {
    const val = Math.max(0, Math.min(0.45, pct / 100));
    setCrop((prev) => {
      const top = edge === 'top' ? val : prev.y;
      const left = edge === 'left' ? val : prev.x;
      const rightTrim = edge === 'right' ? val : 1 - (prev.x + prev.w);
      const bottomTrim = edge === 'bottom' ? val : 1 - (prev.y + prev.h);
      return {
        x: left,
        y: top,
        w: Math.max(0.1, 1 - left - rightTrim),
        h: Math.max(0.1, 1 - top - bottomTrim),
      };
    });
  };

  const handleSave = async () => {
    setIsApplying(true);
    try {
      const result = await applyCropAndRotation(item.originalDataUrl, crop, rotation);
      onApply(item.id, result.dataUrl, result.width, result.height, rotation);
      onClose();
    } finally {
      setIsApplying(false);
    }
  };

  const topPct = Math.round(crop.y * 100);
  const leftPct = Math.round(crop.x * 100);
  const rightPct = Math.round((1 - (crop.x + crop.w)) * 100);
  const bottomPct = Math.round((1 - (crop.y + crop.h)) * 100);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Crop &amp; Rotate Screenshot
            </h3>
            <p className="text-xs text-slate-500">
              Trim browser bars, taskbars, or sidebars cleanly before PDF export
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-4 p-5 md:grid-cols-[1fr_210px]">
          {/* Preview frame */}
          <div className="relative flex min-h-[260px] items-center justify-center overflow-hidden rounded-xl bg-slate-950 p-4">
            <div
              className="relative inline-block max-h-[340px] max-w-full overflow-hidden"
              style={{
                transform: `rotate(${rotation}deg)`,
                transition: 'transform 150ms ease',
              }}
            >
              <img
                src={item.originalDataUrl}
                alt={item.fileName}
                className="block max-h-[320px] max-w-full object-contain"
              />
              {/* Dark overlay outside crop */}
              <div
                className="pointer-events-none absolute inset-0 border-indigo-400/90"
                style={{
                  boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.65)',
                  top: `${topPct}%`,
                  left: `${leftPct}%`,
                  right: `${rightPct}%`,
                  bottom: `${bottomPct}%`,
                  borderWidth: '2px',
                  borderStyle: 'dashed',
                }}
              />
            </div>
          </div>

          {/* Trim sliders & rotate */}
          <div className="flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  Edge Trim (%)
                </span>
                <button
                  type="button"
                  onClick={resetAll}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-700"
                >
                  <Undo2 className="h-3 w-3" />
                  Reset
                </button>
              </div>

              {(
                [
                  ['Top', topPct, 'top'],
                  ['Bottom', bottomPct, 'bottom'],
                  ['Left', leftPct, 'left'],
                  ['Right', rightPct, 'right'],
                ] as const
              ).map(([label, val, edge]) => (
                <div key={edge}>
                  <div className="mb-1 flex justify-between text-[11px] text-slate-600">
                    <span>{label}</span>
                    <span className="font-mono">{val}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={40}
                    value={val}
                    onChange={(e) => updateEdge(edge, Number(e.target.value))}
                    className="w-full accent-indigo-600"
                  />
                </div>
              ))}

              <button
                type="button"
                onClick={rotate90}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate 90° ({rotation}°)
              </button>
            </div>

            <div className="flex gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={isApplying}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                Apply
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
