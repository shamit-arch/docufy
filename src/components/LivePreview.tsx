import React, { useState } from 'react';
import { Eye, ZoomIn, ZoomOut } from 'lucide-react';
import {
  LayoutSettings,
  PlannedPage,
  ShotKind,
  SubmissionMeta,
} from '../types';
import { getPageDimensions } from '../lib/layoutEngine';

interface LivePreviewProps {
  pages: PlannedPage[];
  meta: SubmissionMeta;
  settings: LayoutSettings;
  hasItems: boolean;
}

const BADGE_LABEL: Record<
  ShotKind,
  { text: string; classicHeading: string; bg: string; fg: string }
> = {
  code: {
    text: 'SOURCE CODE',
    classicHeading: 'Source Code:',
    bg: '#ecfdf5',
    fg: '#047857',
  },
  output: {
    text: 'PROGRAM OUTPUT',
    classicHeading: 'Output :',
    bg: '#fffbeb',
    fg: '#b45309',
  },
};

function formatPracticalHeading(section: { number: number; name: string }): string {
  const trimmed = section.name.trim();
  if (!trimmed || new RegExp(`^Practical\\s*${section.number}$`, 'i').test(trimmed)) {
    return `Practical ${section.number}`;
  }
  return `Practical ${section.number}: ${trimmed}`;
}

export const LivePreview: React.FC<LivePreviewProps> = ({
  pages,
  meta,
  settings,
  hasItems,
}) => {
  const [zoom, setZoom] = useState<number>(0.85);
  const dims = getPageDimensions(settings.pageSize);
  const pxPerMm = 3.2 * zoom;
  const isClassic = settings.theme === 'classic-academic';

  return (
    <div className="flex h-full flex-col">
      {/* Preview Toolbar */}
      <div className="flex items-center justify-between border-b border-slate-200 bg-white/80 px-4 py-2.5 backdrop-blur">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
          <Eye className="h-4 w-4 text-indigo-600" />
          <span>Live PDF Preview</span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            {settings.pageSize.toUpperCase()} • {pages.length} page
            {pages.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              setZoom((z) => Math.max(0.55, Number((z - 0.1).toFixed(2))))
            }
            title="Zoom out"
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="w-11 text-center font-mono text-xs text-slate-600">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              setZoom((z) => Math.min(1.25, Number((z + 0.1).toFixed(2))))
            }
            title="Zoom in"
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Pages Viewport */}
      <div className="flex-1 overflow-auto p-6">
        {!hasItems && (
          <div className="mx-auto mb-5 max-w-lg rounded-xl border border-indigo-100 bg-indigo-50/70 px-4 py-3 text-center text-xs text-indigo-800">
            Paste screenshots (
            <kbd className="rounded bg-white px-1 py-0.5 font-mono font-semibold">
              Ctrl+V
            </kbd>
            ) or click <strong>Load Sample Lab</strong> on the left to see your formatted PDF pages live here.
          </div>
        )}

        <div className="flex flex-col items-center gap-6 pb-10">
          {pages.map((page) => {
            const pageW = dims.widthMm * pxPerMm;
            const pageH = dims.heightMm * pxPerMm;
            const marginX = dims.marginX * pxPerMm;
            const contentW = dims.contentWidthMm * pxPerMm;

            return (
              <div
                key={page.pageNumber}
                style={{
                  width: `${pageW}px`,
                  height: `${pageH}px`,
                  fontFamily: isClassic
                    ? "'Times New Roman', Georgia, serif"
                    : 'inherit',
                }}
                className="paper-shadow relative shrink-0 overflow-hidden bg-white select-none"
              >
                {page.isCoverPage ? (
                  <CoverPagePreview
                    page={page}
                    meta={meta}
                    accent={settings.accentColor}
                    pxPerMm={pxPerMm}
                    dims={dims}
                  />
                ) : (
                  <>
                    {/* Running Header */}
                    {(isClassic ||
                      settings.headerStyle === 'cover-page' ||
                      page.pageNumber > 1) && (
                      <div
                        style={{
                          left: `${marginX}px`,
                          right: `${marginX}px`,
                          top: `${7 * pxPerMm}px`,
                          fontSize: `${3.1 * pxPerMm}px`,
                        }}
                        className="absolute flex items-center justify-between border-b border-slate-300 pb-1 text-slate-500"
                      >
                        <span className="truncate">
                          {[meta.subjectCode, meta.subjectName]
                            .filter((v) => v.trim())
                            .join(' - ')}
                        </span>
                        <span className="shrink-0 pl-2">
                          {meta.assignmentTitle.trim() || 'Practical Submission'}
                        </span>
                      </div>
                    )}

                    {/* Blocks */}
                    {page.blocks.map((block, bIdx) => {
                      if (block.type === 'header-block') {
                        return (
                          <HeaderBlockPreview
                            key={`hb-${bIdx}`}
                            yPx={block.yMm * pxPerMm}
                            hPx={block.heightMm * pxPerMm}
                            xPx={marginX}
                            wPx={contentW}
                            style={block.style}
                            meta={meta}
                            accent={settings.accentColor}
                            pxPerMm={pxPerMm}
                            isClassic={isClassic}
                          />
                        );
                      }

                      if (block.type === 'section-banner') {
                        const titleText = `${formatPracticalHeading(block.section)}${
                          block.continued ? ' (cont.)' : ''
                        }`;

                        if (isClassic) {
                          return (
                            <div
                              key={`sb-${bIdx}`}
                              style={{
                                top: `${block.yMm * pxPerMm}px`,
                                left: `${marginX}px`,
                                width: `${contentW}px`,
                                minHeight: `${block.heightMm * pxPerMm}px`,
                              }}
                              className="absolute"
                            >
                              <div
                                style={{ fontSize: `${4.5 * pxPerMm}px` }}
                                className="text-center font-bold text-slate-900 underline underline-offset-2"
                              >
                                {titleText}
                              </div>
                              {!block.continued &&
                                (block.aimLines?.length ?? 0) > 0 && (
                                  <div
                                    style={{
                                      fontSize: `${3.8 * pxPerMm}px`,
                                      marginTop: `${1.5 * pxPerMm}px`,
                                      lineHeight: 1.35,
                                      textAlign: 'justify',
                                    }}
                                    className="text-slate-900"
                                  >
                                    <span className="font-bold">Aim: </span>
                                    {block.section.aim}
                                  </div>
                                )}
                            </div>
                          );
                        }

                        return (
                          <div
                            key={`sb-${bIdx}`}
                            style={{
                              top: `${block.yMm * pxPerMm}px`,
                              left: `${marginX}px`,
                              width: `${contentW}px`,
                              height: `${block.heightMm * pxPerMm}px`,
                              borderLeftColor: settings.accentColor,
                              borderLeftWidth: `${2.2 * pxPerMm}px`,
                            }}
                            className="absolute flex flex-col justify-center rounded border border-slate-300 bg-slate-100/90 px-3"
                          >
                            <div
                              style={{ fontSize: `${3.6 * pxPerMm}px` }}
                              className="truncate font-bold text-slate-900"
                            >
                              {titleText}
                            </div>
                            {!block.continued && block.section.aim.trim() && (
                              <div
                                style={{ fontSize: `${2.9 * pxPerMm}px` }}
                                className="truncate text-slate-600"
                              >
                                Aim: {block.section.aim}
                              </div>
                            )}
                          </div>
                        );
                      }

                      if (block.type === 'group-heading') {
                        const heading = BADGE_LABEL[block.kind].classicHeading;
                        return (
                          <div
                            key={`gh-${bIdx}`}
                            style={{
                              top: `${block.yMm * pxPerMm}px`,
                              left: `${marginX}px`,
                              width: `${contentW}px`,
                              fontSize: `${4.1 * pxPerMm}px`,
                            }}
                            className="absolute font-bold text-slate-900 underline underline-offset-2"
                          >
                            {heading}
                          </div>
                        );
                      }

                      if (block.type === 'text-body') {
                        return (
                          <div
                            key={`tb-${bIdx}`}
                            style={{
                              top: `${block.yMm * pxPerMm}px`,
                              left: `${marginX}px`,
                              width: `${contentW}px`,
                              fontSize: `${3.6 * pxPerMm}px`,
                              lineHeight: 1.4,
                              textAlign: 'justify',
                            }}
                            className="absolute whitespace-pre-wrap text-slate-800"
                          >
                            {block.lines.join('\n')}
                          </div>
                        );
                      }

                      if (block.type === 'screenshot') {
                        const badge = BADGE_LABEL[block.item.kind];
                        const captionText =
                          block.item.caption.trim() ||
                          (settings.showFileNames && (!settings.showBadges || isClassic)
                            ? block.item.fileName
                            : '');

                        return (
                          <div
                            key={`sc-${block.item.id}-${bIdx}`}
                            style={{
                              top: `${block.yMm * pxPerMm}px`,
                              left: `${marginX}px`,
                              width: `${contentW}px`,
                              height: `${block.heightMm * pxPerMm}px`,
                            }}
                            className={`absolute ${
                              isClassic
                                ? ''
                                : 'rounded border border-slate-200 bg-white'
                            }`}
                          >
                            {!isClassic &&
                              settings.showBadges &&
                              block.badgeHeightMm > 0 && (
                                <div
                                  style={{
                                    top: `${1.4 * pxPerMm}px`,
                                    left: `${2.5 * pxPerMm}px`,
                                    right: `${2.5 * pxPerMm}px`,
                                  }}
                                  className="absolute flex items-center justify-between"
                                >
                                  <span
                                    style={{
                                      backgroundColor: badge.bg,
                                      color: badge.fg,
                                      fontSize: `${2.3 * pxPerMm}px`,
                                      padding: `${0.6 * pxPerMm}px ${1.8 * pxPerMm}px`,
                                    }}
                                    className="rounded font-bold tracking-wide"
                                  >
                                    {badge.text}
                                  </span>
                                  {settings.showFileNames && (
                                    <span
                                      style={{ fontSize: `${2.3 * pxPerMm}px` }}
                                      className="font-mono text-slate-400"
                                    >
                                      {block.item.fileName}
                                    </span>
                                  )}
                                </div>
                              )}

                            <img
                              src={block.item.dataUrl}
                              alt={block.item.fileName}
                              style={{
                                position: 'absolute',
                                left: `${(block.imgXMm - dims.marginX) * pxPerMm}px`,
                                top: `${(block.imgYMm - block.yMm) * pxPerMm}px`,
                                width: `${block.imgWidthMm * pxPerMm}px`,
                                height: `${block.imgHeightMm * pxPerMm}px`,
                              }}
                              className="border border-slate-200 object-contain"
                            />

                            {captionText && block.captionHeightMm > 0 && (
                              <div
                                style={{
                                  top: `${
                                    (block.imgYMm -
                                      block.yMm +
                                      block.imgHeightMm +
                                      1) *
                                    pxPerMm
                                  }px`,
                                  left: `${1 * pxPerMm}px`,
                                  right: `${1 * pxPerMm}px`,
                                  fontSize: `${2.8 * pxPerMm}px`,
                                }}
                                className="absolute truncate italic text-slate-600"
                              >
                                {captionText}
                              </div>
                            )}
                          </div>
                        );
                      }

                      if (block.type === 'section-conclusion') {
                        return (
                          <div
                            key={`conc-${bIdx}`}
                            style={{
                              top: `${block.yMm * pxPerMm}px`,
                              left: `${marginX}px`,
                              width: `${contentW}px`,
                              height: `${block.heightMm * pxPerMm}px`,
                              fontSize: `${2.7 * pxPerMm}px`,
                            }}
                            className="absolute flex flex-col justify-center rounded border border-slate-200 bg-slate-50 px-3"
                          >
                            <span className="font-bold text-slate-700">
                              Observation / Conclusion:
                            </span>
                            <span className="truncate text-slate-600">
                              {block.text}
                            </span>
                          </div>
                        );
                      }

                      return null;
                    })}

                    {/* Running Footer */}
                    <div
                      style={{
                        left: `${marginX}px`,
                        right: `${marginX}px`,
                        bottom: `${6.5 * pxPerMm}px`,
                        fontSize: `${3 * pxPerMm}px`,
                      }}
                      className={`absolute flex items-center justify-between text-slate-500 ${
                        isClassic || settings.showPageNumbers
                          ? 'border-t border-slate-300 pt-1'
                          : ''
                      }`}
                    >
                      <span className="truncate">
                        {isClassic
                          ? meta.studentName
                          : [
                              meta.studentName,
                              meta.enrollmentNumber || meta.rollNumber,
                            ]
                              .filter((v) => v.trim())
                              .join('  |  ')}
                      </span>
                      {settings.showPageNumbers && (
                        <span className="shrink-0">
                          Page {page.pageNumber} of {page.totalPages}
                        </span>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

const CoverPagePreview: React.FC<{
  page: PlannedPage;
  meta: SubmissionMeta;
  accent: string;
  pxPerMm: number;
  dims: ReturnType<typeof getPageDimensions>;
}> = ({ page, meta, accent, pxPerMm, dims }) => {
  const details = [
    ['Student Name', meta.studentName],
    ['Enrollment No.', meta.enrollmentNumber],
    ['Roll No.', meta.rollNumber],
    ['Semester', meta.semester],
    ['Class / Batch', meta.classBatch],
    ['Faculty / Guide', meta.facultyName],
    ['Submission Date', meta.submissionDate],
  ].filter(([, v]) => Boolean(v.trim()));

  return (
    <div
      style={{
        margin: `${14 * pxPerMm}px`,
        height: `${(dims.heightMm - 28) * pxPerMm}px`,
        borderColor: accent,
        borderWidth: `${0.8 * pxPerMm}px`,
        padding: `${12 * pxPerMm}px`,
      }}
      className="flex flex-col items-center text-center"
    >
      {meta.collegeName.trim() && (
        <div
          style={{ fontSize: `${5.2 * pxPerMm}px`, marginTop: `${10 * pxPerMm}px` }}
          className="font-bold uppercase tracking-wide text-slate-900"
        >
          {meta.collegeName}
        </div>
      )}
      {meta.department.trim() && (
        <div
          style={{ fontSize: `${3.6 * pxPerMm}px`, marginTop: `${2 * pxPerMm}px` }}
          className="text-slate-600"
        >
          {meta.department}
        </div>
      )}

      <div
        style={{
          width: `${52 * pxPerMm}px`,
          height: `${1.2 * pxPerMm}px`,
          backgroundColor: accent,
          marginTop: `${6 * pxPerMm}px`,
          marginBottom: `${10 * pxPerMm}px`,
        }}
      />

      {(meta.subjectCode.trim() || meta.subjectName.trim()) && (
        <div
          style={{ fontSize: `${4 * pxPerMm}px`, color: accent }}
          className="font-bold"
        >
          {[meta.subjectCode, meta.subjectName].filter((v) => v.trim()).join(' — ')}
        </div>
      )}

      <div
        style={{ fontSize: `${7 * pxPerMm}px`, marginTop: `${3 * pxPerMm}px` }}
        className="font-bold text-slate-900"
      >
        {meta.assignmentTitle.trim() || 'Practical Submission'}
      </div>

      {details.length > 0 && (
        <div
          style={{
            marginTop: `${12 * pxPerMm}px`,
            padding: `${4 * pxPerMm}px ${6 * pxPerMm}px`,
            fontSize: `${3.2 * pxPerMm}px`,
          }}
          className="w-4/5 rounded border border-slate-300 bg-slate-50 text-left"
        >
          {details.map(([k, v]) => (
            <div key={k} className="flex py-0.5">
              <span className="w-2/5 font-semibold text-slate-600">{k}</span>
              <span className="w-3/5 text-slate-900">{v}</span>
            </div>
          ))}
        </div>
      )}

      {(page.sectionsOnCover?.length ?? 0) > 0 && (
        <div
          style={{
            marginTop: `${12 * pxPerMm}px`,
            fontSize: `${3.2 * pxPerMm}px`,
          }}
          className="w-4/5 text-left"
        >
          <div className="border-b border-slate-200 pb-1 font-bold uppercase tracking-wide text-slate-600">
            Index of Practicals
          </div>
          <div className="mt-1.5 space-y-1">
            {page.sectionsOnCover!.slice(0, 10).map((s) => (
              <div key={s.id} className="truncate text-slate-800">
                {formatPracticalHeading(s)}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

const HeaderBlockPreview: React.FC<{
  yPx: number;
  hPx: number;
  xPx: number;
  wPx: number;
  style: 'compact-header' | 'minimal';
  meta: SubmissionMeta;
  accent: string;
  pxPerMm: number;
  isClassic: boolean;
}> = ({ yPx, hPx, xPx, wPx, style, meta, accent, pxPerMm, isClassic }) => {
  if (isClassic) {
    const leftText = meta.studentName.trim() ? `Name: ${meta.studentName.trim()}` : '';
    const rightText = meta.enrollmentNumber.trim()
      ? `Enrollment: ${meta.enrollmentNumber.trim()}`
      : meta.rollNumber.trim()
        ? `Roll No: ${meta.rollNumber.trim()}`
        : '';

    return (
      <div
        style={{
          top: `${yPx}px`,
          left: `${xPx}px`,
          width: `${wPx}px`,
          minHeight: `${hPx}px`,
        }}
        className="absolute border-b border-slate-400 pb-1"
      >
        {(meta.collegeName.trim() || meta.department.trim()) && (
          <div
            style={{ fontSize: `${3.6 * pxPerMm}px` }}
            className="mb-1 text-center font-bold uppercase text-slate-900"
          >
            {[meta.collegeName.trim(), meta.department.trim()].filter(Boolean).join(' — ')}
          </div>
        )}
        <div
          style={{ fontSize: `${3.8 * pxPerMm}px` }}
          className="flex items-center justify-between font-bold text-slate-900"
        >
          <span className="truncate">{leftText}</span>
          <span className="shrink-0 truncate pl-2">{rightText}</span>
        </div>
      </div>
    );
  }

  if (style === 'minimal') {
    return (
      <div
        style={{
          top: `${yPx}px`,
          left: `${xPx}px`,
          width: `${wPx}px`,
          height: `${hPx}px`,
          borderLeftColor: accent,
          borderLeftWidth: `${2 * pxPerMm}px`,
        }}
        className="absolute flex flex-col justify-center rounded border border-slate-200 bg-slate-50 px-3"
      >
        <div
          style={{ fontSize: `${3.9 * pxPerMm}px` }}
          className="truncate font-bold text-slate-900"
        >
          {meta.assignmentTitle.trim() || 'Practical Submission'}
        </div>
        <div
          style={{ fontSize: `${2.9 * pxPerMm}px` }}
          className="truncate text-slate-600"
        >
          {[
            meta.studentName,
            meta.enrollmentNumber || meta.rollNumber,
            meta.subjectName,
            meta.submissionDate,
          ]
            .filter((v) => v.trim())
            .join('  •  ')}
        </div>
      </div>
    );
  }

  const pairs = [
    ['Name', meta.studentName],
    ['Enrollment', meta.enrollmentNumber],
    ['Roll No.', meta.rollNumber],
    ['Subject', [meta.subjectCode, meta.subjectName].filter((s) => s.trim()).join(' - ')],
    ['Semester', meta.semester],
    ['Batch / Div', meta.classBatch],
    ['Date', meta.submissionDate],
    ['Faculty', meta.facultyName],
  ].filter(([, v]) => Boolean(v.trim()));

  return (
    <div
      style={{
        top: `${yPx}px`,
        left: `${xPx}px`,
        width: `${wPx}px`,
        height: `${hPx}px`,
        borderTopColor: accent,
        borderTopWidth: `${2 * pxPerMm}px`,
      }}
      className="absolute flex flex-col justify-center rounded border border-slate-300 bg-slate-50 px-3 py-1"
    >
      {(meta.collegeName.trim() || meta.department.trim()) && (
        <div
          style={{ fontSize: `${2.9 * pxPerMm}px` }}
          className="truncate font-bold uppercase tracking-wide text-slate-600"
        >
          {[meta.collegeName.trim(), meta.department.trim()].filter(Boolean).join(' — ')}
        </div>
      )}
      <div
        style={{ fontSize: `${4.5 * pxPerMm}px` }}
        className="truncate border-b border-slate-200 pb-0.5 font-bold text-slate-900"
      >
        {meta.assignmentTitle.trim() || 'Practical Submission'}
      </div>
      <div
        style={{ fontSize: `${2.9 * pxPerMm}px` }}
        className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-slate-700"
      >
        {pairs.map(([k, v]) => (
          <div key={k} className="truncate">
            <span className="font-semibold text-slate-600">{k}: </span>
            <span className="text-slate-900">{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
