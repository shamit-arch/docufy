import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Code2,
  Crop,
  FileOutput,
  Plus,
  Trash2,
} from 'lucide-react';
import { PracticalItem, PracticalSection, ShotKind } from '../types';

interface PracticalListProps {
  sections: PracticalSection[];
  items: PracticalItem[];
  onUpdateSection: (sectionId: string, patch: Partial<PracticalSection>) => void;
  onAddSection: () => void;
  onDeleteSection: (sectionId: string) => void;
  onMoveSection: (sectionId: string, dir: -1 | 1) => void;
  onUpdateItem: (itemId: string, patch: Partial<PracticalItem>) => void;
  onDeleteItem: (itemId: string) => void;
  onMoveItem: (itemId: string, dir: -1 | 1) => void;
  onCropItem: (item: PracticalItem) => void;
}

const NEXT_KIND: Record<ShotKind, ShotKind> = {
  code: 'output',
  output: 'code',
};

const KIND_BADGE: Record<
  ShotKind,
  { label: string; classes: string; icon: React.ReactNode }
> = {
  code: {
    label: 'Code',
    classes: 'bg-emerald-50 text-emerald-700 ring-emerald-200 hover:bg-emerald-100',
    icon: <Code2 className="h-3 w-3" />,
  },
  output: {
    label: 'Output',
    classes: 'bg-amber-50 text-amber-800 ring-amber-200 hover:bg-amber-100',
    icon: <FileOutput className="h-3 w-3" />,
  },
};

export const PracticalList: React.FC<PracticalListProps> = ({
  sections,
  items,
  onUpdateSection,
  onAddSection,
  onDeleteSection,
  onMoveSection,
  onUpdateItem,
  onDeleteItem,
  onMoveItem,
  onCropItem,
}) => {
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});
  const [dragItemId, setDragItemId] = useState<string | null>(null);

  if (items.length === 0 && sections.length === 0) {
    return null;
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-0.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Practicals
        </h2>
        <button
          type="button"
          onClick={onAddSection}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-indigo-600 transition hover:bg-indigo-50"
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </button>
      </div>

      {sections.map((section, sIdx) => {
        const secItems = items.filter((it) => it.sectionId === section.id);
        const notesOpen =
          Boolean(expandedNotes[section.id]) ||
          Boolean(
            (section.aim ?? '').trim() ||
              (section.theoryText ?? '').trim() ||
              (section.conclusion ?? '').trim()
          );

        return (
          <div
            key={section.id}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragItemId) {
                onUpdateItem(dragItemId, { sectionId: section.id });
                setDragItemId(null);
              }
            }}
            className="rounded-xl border border-slate-200 bg-white shadow-xs transition"
          >
            {/* Practical Header */}
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-3.5 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <div className="inline-flex shrink-0 items-center rounded-md bg-indigo-600 px-1.5 py-0.5 text-[11px] font-bold text-white">
                    <span>P</span>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      aria-label={`Practical ${section.number} number`}
                      value={section.number}
                      onChange={(e) =>
                        onUpdateSection(section.id, {
                          number: Math.max(1, parseInt(e.target.value || '1', 10)),
                        })
                      }
                      className="ml-0.5 w-7 bg-transparent text-center text-[11px] font-bold text-white focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                  </div>
                  <input
                    type="text"
                    value={section.name}
                    aria-label={`Practical ${section.number} name`}
                    onChange={(e) =>
                      onUpdateSection(section.id, { name: e.target.value })
                    }
                    placeholder={`Practical ${section.number} Name`}
                    className="w-full rounded-md border border-transparent px-1.5 py-0.5 text-sm font-semibold text-slate-900 hover:border-slate-200 focus:border-indigo-400 focus:bg-slate-50 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedNotes((prev) => ({
                      ...prev,
                      [section.id]: !notesOpen,
                    }))
                  }
                  className="rounded px-1.5 py-1 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                >
                  {notesOpen ? 'Hide notes' : '+ Notes'}
                </button>
                <button
                  type="button"
                  onClick={() => onMoveSection(section.id, -1)}
                  disabled={sIdx === 0}
                  title="Move practical up"
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onMoveSection(section.id, 1)}
                  disabled={sIdx === sections.length - 1}
                  title="Move practical down"
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                {sections.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteSection(section.id)}
                    title="Delete practical"
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {notesOpen && (
              <div className="space-y-2 border-b border-slate-100 bg-slate-50/70 px-3.5 py-2.5">
                <textarea
                  rows={2}
                  value={section.aim}
                  onChange={(e) =>
                    onUpdateSection(section.id, { aim: e.target.value })
                  }
                  placeholder="Aim (optional)"
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={section.theoryText ?? ''}
                  onChange={(e) =>
                    onUpdateSection(section.id, { theoryText: e.target.value })
                  }
                  placeholder="Theory / written answer (optional)"
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none"
                />
                <input
                  type="text"
                  value={section.conclusion}
                  onChange={(e) =>
                    onUpdateSection(section.id, { conclusion: e.target.value })
                  }
                  placeholder="Conclusion (optional)"
                  className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none"
                />
              </div>
            )}

            {/* Screenshots inside this Practical */}
            <div className="divide-y divide-slate-100">
              {secItems.length === 0 ? (
                <div className="px-4 py-4 text-center text-xs text-slate-400">
                  {(section.theoryText ?? '').trim()
                    ? 'No screenshots yet — drag one here'
                    : 'Drag a screenshot here'}
                </div>
              ) : (
                secItems.map((item, iIdx) => {
                  const badge = KIND_BADGE[item.kind];
                  return (
                    <div
                      key={item.id}
                      draggable
                      onDragStart={() => setDragItemId(item.id)}
                      onDragEnd={() => setDragItemId(null)}
                      className="flex items-start gap-3 p-3 transition hover:bg-slate-50/70"
                    >
                      <button
                        type="button"
                        onClick={() => onCropItem(item)}
                        title="Click to crop taskbar or rotate"
                        className="group relative h-16 w-24 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-900"
                      >
                        <img
                          src={item.dataUrl}
                          alt={item.fileName}
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute inset-0 flex items-center justify-center bg-slate-900/50 text-white opacity-0 transition group-hover:opacity-100">
                          <Crop className="h-4 w-4" />
                        </span>
                      </button>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateItem(item.id, {
                                  kind: NEXT_KIND[item.kind],
                                  detectionReason: 'Manual selection',
                                })
                              }
                              title={`Detected: ${item.detectionReason} (click to switch)`}
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 transition ${badge.classes}`}
                            >
                              {badge.icon}
                              {badge.label}
                            </button>

                            {sections.length > 1 && (
                              <select
                                aria-label="Move to practical"
                                value={item.sectionId}
                                onChange={(e) =>
                                  onUpdateItem(item.id, {
                                    sectionId: e.target.value,
                                  })
                                }
                                className="max-w-[120px] truncate rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-600 focus:outline-none"
                              >
                                {sections.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    P{s.number}: {s.name}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>

                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => onMoveItem(item.id, -1)}
                              disabled={iIdx === 0}
                              title="Move up"
                              className="rounded p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 disabled:opacity-30"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onMoveItem(item.id, 1)}
                              disabled={iIdx === secItems.length - 1}
                              title="Move down"
                              className="rounded p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 disabled:opacity-30"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onCropItem(item)}
                              title="Crop & Rotate"
                              className="rounded p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                            >
                              <Crop className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteItem(item.id)}
                              title="Remove screenshot"
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <input
                          type="text"
                          value={item.caption}
                          onChange={(e) =>
                            onUpdateItem(item.id, { caption: e.target.value })
                          }
                          placeholder="Caption (optional)"
                          className="w-full rounded-md border border-slate-200/80 bg-white px-2 py-1 text-xs text-slate-700 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none"
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
