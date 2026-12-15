import React, { useState } from 'react';
import { ChevronDown, ChevronRight, FileText, SlidersHorizontal } from 'lucide-react';
import {
  CompressionPreset,
  DocumentTheme,
  FitMode,
  HeaderStyle,
  LayoutSettings,
  PageSize,
  SortMode,
  SubmissionMeta,
} from '../types';

interface SubmissionFormProps {
  meta: SubmissionMeta;
  settings: LayoutSettings;
  onUpdateMeta: (patch: Partial<SubmissionMeta>) => void;
  onUpdateSettings: (patch: Partial<LayoutSettings>) => void;
}

export const SubmissionForm: React.FC<SubmissionFormProps> = ({
  meta,
  settings,
  onUpdateMeta,
  onUpdateSettings,
}) => {
  const [isOpen, setIsOpen] = useState(true);
  const [showMoreFields, setShowMoreFields] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const summaryParts = [
    meta.studentName,
    meta.enrollmentNumber || meta.rollNumber,
    meta.subjectName || meta.subjectCode,
  ]
    .filter((v) => v.trim())
    .join(' · ');

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-3 text-left"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <FileText className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Your Details</h2>
            <p className="text-xs text-slate-500">
              {summaryParts || 'Name, enrollment number & subject'}
            </p>
          </div>
        </div>
        {isOpen ? (
          <ChevronDown className="h-4 w-4 text-slate-400" />
        ) : (
          <ChevronRight className="h-4 w-4 text-slate-400" />
        )}
      </button>

      {isOpen && (
        <div className="space-y-3 border-t border-slate-100 px-4 py-3.5">
          {/* Essential fields only */}
          <div className="grid grid-cols-2 gap-2.5">
            <Field
              label="Student Name"
              value={meta.studentName}
              placeholder="e.g. Shamit Patel"
              onChange={(v) => onUpdateMeta({ studentName: v })}
            />
            <Field
              label="Enrollment No."
              value={meta.enrollmentNumber}
              placeholder="e.g. 202602626020230"
              onChange={(v) => onUpdateMeta({ enrollmentNumber: v })}
            />
            <Field
              label="Subject"
              value={meta.subjectName}
              placeholder="e.g. Data Structures"
              onChange={(v) => onUpdateMeta({ subjectName: v })}
            />
            <Field
              label="Title"
              value={meta.assignmentTitle}
              placeholder="e.g. Practical List 4"
              onChange={(v) => onUpdateMeta({ assignmentTitle: v })}
            />
          </div>

          <button
            type="button"
            onClick={() => setShowMoreFields((v) => !v)}
            className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
          >
            {showMoreFields ? 'Hide extra fields' : '+ Semester, college, date & more'}
          </button>

          {showMoreFields && (
            <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-slate-100 bg-slate-50 p-3">
              <Field
                label="Semester"
                value={meta.semester}
                placeholder="e.g. Sem 3"
                onChange={(v) => onUpdateMeta({ semester: v })}
              />
              <Field
                label="Roll No."
                value={meta.rollNumber}
                placeholder="Optional"
                onChange={(v) => onUpdateMeta({ rollNumber: v })}
              />
              <Field
                label="Subject Code"
                value={meta.subjectCode}
                placeholder="Optional"
                onChange={(v) => onUpdateMeta({ subjectCode: v })}
              />
              <Field
                label="Batch / Div"
                value={meta.classBatch}
                placeholder="Optional"
                onChange={(v) => onUpdateMeta({ classBatch: v })}
              />
              <Field
                label="College"
                value={meta.collegeName}
                placeholder="Optional"
                onChange={(v) => onUpdateMeta({ collegeName: v })}
              />
              <Field
                label="Date"
                type="date"
                value={meta.submissionDate}
                onChange={(v) => onUpdateMeta({ submissionDate: v })}
              />
              <Field
                label="Faculty / Guide"
                value={meta.facultyName}
                placeholder="Optional"
                onChange={(v) => onUpdateMeta({ facultyName: v })}
                className="col-span-2"
              />
            </div>
          )}

          {/* Advanced settings */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {showAdvanced ? 'Hide PDF settings' : 'PDF style & settings'}
            </button>

            {showAdvanced && (
              <div className="mt-2.5 space-y-3 rounded-lg border border-slate-100 bg-slate-50 p-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Style
                    </label>
                    <div className="grid grid-cols-2 gap-1 rounded-lg bg-white p-1 ring-1 ring-slate-200">
                      {(
                        [
                          ['classic-academic', 'Academic'],
                          ['modern-cards', 'Modern'],
                        ] as Array<[DocumentTheme, string]>
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => onUpdateSettings({ theme: val })}
                          className={`rounded-md px-2 py-1 text-xs font-medium transition ${
                            settings.theme === val
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      First Page
                    </label>
                    <div className="grid grid-cols-3 gap-1 rounded-lg bg-white p-1 ring-1 ring-slate-200">
                      {(
                        [
                          ['compact-header', 'Header'],
                          ['cover-page', 'Cover'],
                          ['minimal', 'Min'],
                        ] as Array<[HeaderStyle, string]>
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => onUpdateSettings({ headerStyle: val })}
                          className={`rounded-md px-1.5 py-1 text-xs font-medium transition ${
                            settings.headerStyle === val
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Match screenshots by
                    </label>
                    <select
                      value={settings.sortMode}
                      onChange={(e) =>
                        onUpdateSettings({ sortMode: e.target.value as SortMode })
                      }
                      className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
                    >
                      <option value="pair-by-section">Code + output pairs</option>
                      <option value="code-then-output">All code, then all output</option>
                      <option value="chronological">Order added</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      File size
                    </label>
                    <select
                      value={settings.compression}
                      onChange={(e) =>
                        onUpdateSettings({
                          compression: e.target.value as CompressionPreset,
                        })
                      }
                      className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
                    >
                      <option value="portal-2mb">Small (&lt; 2 MB)</option>
                      <option value="balanced-5mb">Balanced (&lt; 5 MB)</option>
                      <option value="high">High quality</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Start at #
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={settings.startingPracticalNumber}
                      onChange={(e) =>
                        onUpdateSettings({
                          startingPracticalNumber: Math.max(
                            1,
                            parseInt(e.target.value || '1', 10)
                          ),
                        })
                      }
                      className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Fit
                    </label>
                    <select
                      value={settings.fitMode}
                      onChange={(e) =>
                        onUpdateSettings({ fitMode: e.target.value as FitMode })
                      }
                      className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
                    >
                      <option value="auto-pair">Fit pair</option>
                      <option value="one-per-page">1 per page</option>
                      <option value="continuous">Compact</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Paper
                    </label>
                    <select
                      value={settings.pageSize}
                      onChange={(e) =>
                        onUpdateSettings({ pageSize: e.target.value as PageSize })
                      }
                      className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
                    >
                      <option value="a4">A4</option>
                      <option value="letter">Letter</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-slate-200 pt-2.5 text-xs text-slate-700">
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={settings.showBadges}
                      onChange={(e) =>
                        onUpdateSettings({ showBadges: e.target.checked })
                      }
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Section headings
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={settings.showPageNumbers}
                      onChange={(e) =>
                        onUpdateSettings({ showPageNumbers: e.target.checked })
                      }
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Page numbers
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={settings.smartOcrEnabled}
                      onChange={(e) =>
                        onUpdateSettings({ smartOcrEnabled: e.target.checked })
                      }
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Smart text matching
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

interface FieldProps {
  label: string;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  type?: string;
  className?: string;
}

const Field: React.FC<FieldProps> = ({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  className = '',
}) => (
  <div className={className}>
    <label className="mb-1 block text-[11px] font-medium text-slate-600">
      {label}
    </label>
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 focus:outline-none"
    />
  </div>
);
