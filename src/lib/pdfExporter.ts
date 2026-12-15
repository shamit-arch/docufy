import { jsPDF } from 'jspdf';
import {
  CompressionPreset,
  ExportResult,
  LayoutSettings,
  PlannedPage,
  ShotKind,
  SubmissionMeta,
} from '../types';
import { compressImageForPdf } from './imageUtils';
import { getPageDimensions } from './layoutEngine';

const BYTE_LIMITS: Record<CompressionPreset, number | null> = {
  high: null,
  'balanced-5mb': 4.8 * 1024 * 1024,
  'portal-2mb': 1.9 * 1024 * 1024,
};

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [79, 70, 229];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return Number.isNaN(r) ? [79, 70, 229] : [r, g, b];
}

function getBadgeStyle(kind: ShotKind): {
  label: string;
  classicHeading: string;
  bg: [number, number, number];
  fg: [number, number, number];
} {
  if (kind === 'code') {
    return {
      label: 'SOURCE CODE',
      classicHeading: 'Source Code:',
      bg: [236, 253, 245],
      fg: [4, 120, 87],
    };
  }
  return {
    label: 'PROGRAM OUTPUT',
    classicHeading: 'Output :',
    bg: [255, 251, 235],
    fg: [180, 83, 9],
  };
}

/**
 * Draws a line of words left-to-right, stretching inter-word spacing so the
 * line fills `width` exactly — a simple full-justify used for the classic
 * academic theme's paragraph text (Aim / theory / conclusion).
 */
function drawJustifiedWords(
  doc: jsPDF,
  words: string[],
  x: number,
  y: number,
  width: number
): void {
  if (words.length <= 1) {
    doc.text(words.join(''), x, y);
    return;
  }
  const wordWidths = words.map((w) => doc.getTextWidth(w));
  const totalWordsWidth = wordWidths.reduce((a, b) => a + b, 0);
  const gaps = words.length - 1;
  const spaceWidth = doc.getTextWidth(' ');
  const extraPerGap = Math.max(spaceWidth * 0.4, (width - totalWordsWidth) / gaps);
  let cursor = x;
  words.forEach((w, i) => {
    doc.text(w, cursor, y);
    cursor += wordWidths[i] + (i < gaps ? extraPerGap : 0);
  });
}

/**
 * Renders pre-wrapped paragraph lines (blank-string entries separate
 * paragraphs) with full justification on every line except the last line
 * of each paragraph, matching standard academic document typography.
 */
function drawJustifiedParagraphs(
  doc: jsPDF,
  lines: string[],
  x: number,
  startY: number,
  width: number,
  lineHeight: number
): void {
  const paragraphs: string[][] = [];
  let current: string[] = [];
  for (const line of lines) {
    if (line === '') {
      if (current.length) paragraphs.push(current);
      current = [];
    } else {
      current.push(line);
    }
  }
  if (current.length) paragraphs.push(current);

  let y = startY;
  for (const para of paragraphs) {
    para.forEach((line, idx) => {
      const isLast = idx === para.length - 1;
      const words = line.split(' ').filter(Boolean);
      if (isLast) {
        doc.text(line, x, y);
      } else {
        drawJustifiedWords(doc, words, x, y, width);
      }
      y += lineHeight;
    });
  }
}

function formatPracticalHeading(section: { number: number; name: string }): string {
  const trimmed = section.name.trim();
  if (!trimmed || new RegExp(`^Practical\\s*${section.number}$`, 'i').test(trimmed)) {
    return `Practical ${section.number}`;
  }
  return `Practical ${section.number}: ${trimmed}`;
}

async function renderPdfPass(
  plannedPages: PlannedPage[],
  meta: SubmissionMeta,
  settings: LayoutSettings,
  extraScale: number
): Promise<Blob> {
  const dims = getPageDimensions(settings.pageSize);
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: settings.pageSize === 'letter' ? 'letter' : 'a4',
    compress: true,
  });

  const isClassic = settings.theme === 'classic-academic';
  const bodyFont = isClassic ? 'times' : 'helvetica';
  const [acR, acG, acB] = hexToRgb(settings.accentColor);

  const imageCache = new Map<string, { dataUrl: string; format: 'JPEG' | 'PNG' }>();
  for (const page of plannedPages) {
    for (const block of page.blocks) {
      if (block.type === 'screenshot' && !imageCache.has(block.item.id)) {
        const compressed = await compressImageForPdf(
          block.item.dataUrl,
          settings.compression,
          extraScale
        );
        imageCache.set(block.item.id, compressed);
      }
    }
  }

  for (let pIdx = 0; pIdx < plannedPages.length; pIdx++) {
    const page = plannedPages[pIdx];
    if (pIdx > 0) doc.addPage();

    if (page.isCoverPage) {
      drawCoverPage(doc, page, meta, dims.widthMm, dims.heightMm, dims.marginX, [acR, acG, acB], bodyFont);
      continue;
    }

    // Running header on every content page (classic) or continuation pages (modern)
    if (isClassic || settings.headerStyle === 'cover-page' || page.pageNumber > 1) {
      doc.setFont(bodyFont, 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      const leftHead = [meta.subjectCode, meta.subjectName]
        .filter((v) => v && v.trim())
        .join(' - ');
      const rightHead = meta.assignmentTitle.trim() || 'Practical Submission';

      if (leftHead) {
        doc.text(leftHead, dims.marginX, 10);
      }
      if (rightHead) {
        doc.text(rightHead, dims.widthMm - dims.marginX, 10, { align: 'right' });
      }
      doc.setDrawColor(isClassic ? 148 : 226, isClassic ? 163 : 232, isClassic ? 184 : 240);
      doc.setLineWidth(0.25);
      doc.line(dims.marginX, 12, dims.widthMm - dims.marginX, 12);
    }

    for (const block of page.blocks) {
      if (block.type === 'header-block') {
        drawPageOneHeader(
          doc,
          block.yMm,
          block.heightMm,
          block.style,
          meta,
          dims.marginX,
          dims.contentWidthMm,
          [acR, acG, acB],
          isClassic
        );
      } else if (block.type === 'section-banner') {
        drawSectionBanner(
          doc,
          block.yMm,
          block.heightMm,
          block.section,
          Boolean(block.continued),
          block.aimLines ?? [],
          dims.marginX,
          dims.contentWidthMm,
          [acR, acG, acB],
          isClassic
        );
      } else if (block.type === 'group-heading') {
        const heading = getBadgeStyle(block.kind).classicHeading;
        doc.setFont(bodyFont, 'bold');
        doc.setFontSize(12);
        doc.setTextColor(15, 23, 42);
        const textY = block.yMm + 5.2;
        doc.text(heading, dims.marginX, textY);
        const tw = doc.getTextWidth(heading);
        doc.setDrawColor(15, 23, 42);
        doc.setLineWidth(0.35);
        doc.line(dims.marginX, textY + 0.8, dims.marginX + tw, textY + 0.8);
      } else if (block.type === 'text-body') {
        doc.setFont(bodyFont, 'normal');
        doc.setFontSize(11);
        doc.setTextColor(30, 41, 59);
        if (isClassic) {
          drawJustifiedParagraphs(
            doc,
            block.lines,
            dims.marginX,
            block.yMm + 4.5,
            dims.contentWidthMm,
            5
          );
        } else {
          block.lines.forEach((line, i) => {
            if (line) {
              doc.text(line, dims.marginX, block.yMm + 4.5 + i * 5);
            }
          });
        }
      } else if (block.type === 'screenshot') {
        const { item } = block;
        const badge = getBadgeStyle(item.kind);

        if (!isClassic) {
          doc.setDrawColor(226, 232, 240);
          doc.setFillColor(255, 255, 255);
          doc.setLineWidth(0.3);
          doc.roundedRect(dims.marginX, block.yMm, dims.contentWidthMm, block.heightMm, 1.8, 1.8, 'FD');

          if (settings.showBadges && block.badgeHeightMm > 0) {
            doc.setFillColor(...badge.bg);
            doc.roundedRect(dims.marginX + 2.5, block.yMm + 1.5, 34, 4.5, 1, 1, 'F');
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7);
            doc.setTextColor(...badge.fg);
            doc.text(badge.label, dims.marginX + 4.5, block.yMm + 4.6);

            if (settings.showFileNames) {
              doc.setFont('courier', 'normal');
              doc.setFontSize(7);
              doc.setTextColor(148, 163, 184);
              doc.text(
                item.fileName.slice(0, 48),
                dims.marginX + dims.contentWidthMm - 3,
                block.yMm + 4.6,
                { align: 'right' }
              );
            }
          }
        }

        const cached = imageCache.get(item.id);
        if (cached) {
          doc.addImage(
            cached.dataUrl,
            cached.format,
            block.imgXMm,
            block.imgYMm,
            block.imgWidthMm,
            block.imgHeightMm,
            undefined,
            'FAST'
          );
          doc.setDrawColor(226, 232, 240);
          doc.setLineWidth(0.2);
          doc.rect(block.imgXMm, block.imgYMm, block.imgWidthMm, block.imgHeightMm);
        }

        const captionText =
          item.caption.trim() || (settings.showFileNames && (!settings.showBadges || isClassic) ? item.fileName : '');
        if (captionText && block.captionHeightMm > 0) {
          doc.setFont(bodyFont, 'italic');
          doc.setFontSize(8.5);
          doc.setTextColor(71, 85, 105);
          doc.text(
            captionText.slice(0, 110),
            dims.marginX + 1,
            block.imgYMm + block.imgHeightMm + 4
          );
        }
      } else if (block.type === 'section-conclusion') {
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(dims.marginX, block.yMm, dims.contentWidthMm, block.heightMm, 1.5, 1.5, 'FD');
        doc.setFont(bodyFont, 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(51, 65, 85);
        doc.text('Observation / Conclusion:', dims.marginX + 3, block.yMm + 4.5);
        doc.setFont(bodyFont, 'normal');
        doc.setTextColor(71, 85, 105);
        doc.text(block.text.slice(0, 130), dims.marginX + 3, block.yMm + 8.8);
      }
    }

    // Running Footer
    const footerY = dims.heightMm - 8;
    doc.setFont(bodyFont, 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);

    if (isClassic || settings.showPageNumbers) {
      doc.setDrawColor(isClassic ? 148 : 226, isClassic ? 163 : 232, isClassic ? 184 : 240);
      doc.setLineWidth(0.25);
      doc.line(dims.marginX, footerY - 3.5, dims.widthMm - dims.marginX, footerY - 3.5);
    }

    const leftFoot = isClassic
      ? meta.studentName.trim()
      : [meta.studentName, meta.enrollmentNumber || meta.rollNumber]
          .filter((v) => v && v.trim())
          .join('  |  ');
    if (leftFoot) {
      doc.text(leftFoot, dims.marginX, footerY);
    }
    if (settings.showPageNumbers) {
      doc.text(
        `Page ${page.pageNumber} of ${page.totalPages}`,
        dims.widthMm - dims.marginX,
        footerY,
        { align: 'right' }
      );
    }
  }

  return doc.output('blob');
}

function drawCoverPage(
  doc: jsPDF,
  page: PlannedPage,
  meta: SubmissionMeta,
  widthMm: number,
  heightMm: number,
  marginX: number,
  accent: [number, number, number],
  bodyFont: 'times' | 'helvetica'
): void {
  const centerX = widthMm / 2;
  const contentW = widthMm - marginX * 2;

  doc.setDrawColor(...accent);
  doc.setLineWidth(0.8);
  doc.rect(marginX - 2, 14, contentW + 4, heightMm - 28);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.rect(marginX, 16, contentW, heightMm - 32);

  let y = 38;
  if (meta.collegeName.trim()) {
    doc.setFont(bodyFont, 'bold');
    doc.setFontSize(16);
    doc.setTextColor(15, 23, 42);
    doc.text(meta.collegeName.trim().toUpperCase(), centerX, y, {
      align: 'center',
      maxWidth: contentW - 12,
    });
    y += 9;
  }

  if (meta.department.trim()) {
    doc.setFont(bodyFont, 'normal');
    doc.setFontSize(11);
    doc.setTextColor(71, 85, 105);
    doc.text(meta.department.trim(), centerX, y, { align: 'center', maxWidth: contentW - 12 });
    y += 10;
  }

  doc.setFillColor(...accent);
  doc.rect(centerX - 28, y, 56, 1.2, 'F');
  y += 16;

  const subjectLine = [meta.subjectCode, meta.subjectName].filter((s) => s.trim()).join(' — ');
  if (subjectLine) {
    doc.setFont(bodyFont, 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...accent);
    doc.text(subjectLine, centerX, y, { align: 'center', maxWidth: contentW - 16 });
    y += 12;
  }

  doc.setFont(bodyFont, 'bold');
  doc.setFontSize(22);
  doc.setTextColor(15, 23, 42);
  doc.text(meta.assignmentTitle.trim() || 'Practical Submission', centerX, y, {
    align: 'center',
    maxWidth: contentW - 18,
  });
  y += 22;

  const rows: Array<[string, string]> = [
    ['Student Name', meta.studentName],
    ['Enrollment No.', meta.enrollmentNumber],
    ['Roll No.', meta.rollNumber],
    ['Semester', meta.semester],
    ['Class / Batch', meta.classBatch],
    ['Faculty / Guide', meta.facultyName],
    ['Submission Date', meta.submissionDate],
  ].filter(([, val]) => Boolean(val && val.trim())) as Array<[string, string]>;

  if (rows.length > 0) {
    const boxX = marginX + 8;
    const boxW = contentW - 16;
    const rowH = 9.5;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.roundedRect(boxX, y, boxW, rows.length * rowH + 6, 2, 2, 'FD');

    rows.forEach(([label, value], i) => {
      const ry = y + 8 + i * rowH;
      doc.setFont(bodyFont, 'bold');
      doc.setFontSize(10);
      doc.setTextColor(71, 85, 105);
      doc.text(label, boxX + 6, ry);
      doc.setFont(bodyFont, 'normal');
      doc.setTextColor(15, 23, 42);
      doc.text(value.trim(), boxX + 48, ry, { maxWidth: boxW - 54 });
    });
    y += rows.length * rowH + 18;
  }

  const secs = page.sectionsOnCover ?? [];
  if (secs.length > 0 && y < heightMm - 60) {
    doc.setFont(bodyFont, 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(51, 65, 85);
    doc.text('INDEX OF PRACTICALS', marginX + 8, y);
    y += 5;
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX + 8, y, widthMm - marginX - 8, y);
    y += 6;

    const maxRows = Math.min(secs.length, 10);
    for (let i = 0; i < maxRows; i++) {
      const s = secs[i];
      doc.setFont(bodyFont, 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(30, 41, 59);
      doc.text(formatPracticalHeading(s), marginX + 10, y, { maxWidth: contentW - 20 });
      y += 6.5;
    }
  }
}

function drawPageOneHeader(
  doc: jsPDF,
  yMm: number,
  heightMm: number,
  style: 'compact-header' | 'minimal',
  meta: SubmissionMeta,
  marginX: number,
  contentW: number,
  accent: [number, number, number],
  isClassic: boolean
): void {
  if (isClassic) {
    // Clean academic header matching the reference submission format:
    // an optional centered college/department line, then a single bold
    // Name / Enrollment row with a hairline separator underneath.
    let curY = yMm + 3;
    if (meta.collegeName.trim() || meta.department.trim()) {
      doc.setFont('times', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      const inst = [meta.collegeName.trim(), meta.department.trim()].filter(Boolean).join(' — ');
      doc.text(inst.toUpperCase(), marginX + contentW / 2, curY, {
        align: 'center',
        maxWidth: contentW,
      });
      curY += 6.5;
    }

    doc.setFont('times', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(15, 23, 42);
    const leftText = meta.studentName.trim() ? `Name: ${meta.studentName.trim()}` : '';
    const rightText = meta.enrollmentNumber.trim()
      ? `Enrollment: ${meta.enrollmentNumber.trim()}`
      : meta.rollNumber.trim()
        ? `Roll No: ${meta.rollNumber.trim()}`
        : '';
    if (leftText) doc.text(leftText, marginX, curY);
    if (rightText) doc.text(rightText, marginX + contentW, curY, { align: 'right' });
    doc.setDrawColor(30, 41, 59);
    doc.setLineWidth(0.35);
    doc.line(marginX, curY + 2.5, marginX + contentW, curY + 2.5);
    return;
  }

  // Modern Cards theme header
  if (style === 'minimal') {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(marginX, yMm, contentW, heightMm, 1.5, 1.5, 'FD');
    doc.setFillColor(...accent);
    doc.rect(marginX, yMm, 2, heightMm, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(15, 23, 42);
    doc.text(meta.assignmentTitle.trim() || 'Practical Submission', marginX + 5, yMm + 6.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    const sub = [
      meta.studentName,
      meta.enrollmentNumber || meta.rollNumber,
      meta.subjectName,
      meta.submissionDate,
    ]
      .filter((v) => v && v.trim())
      .join('   •   ');
    if (sub) doc.text(sub, marginX + 5, yMm + 11.5, { maxWidth: contentW - 10 });
    return;
  }

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX, yMm, contentW, heightMm, 2, 2, 'FD');

  doc.setFillColor(...accent);
  doc.rect(marginX, yMm, contentW, 2, 'F');

  let curY = yMm + 7.5;
  if (meta.collegeName.trim() || meta.department.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    const inst = [meta.collegeName.trim(), meta.department.trim()].filter(Boolean).join(' — ');
    doc.text(inst.toUpperCase(), marginX + 4, curY, { maxWidth: contentW - 8 });
    curY += 5.5;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(15, 23, 42);
  doc.text(meta.assignmentTitle.trim() || 'Practical Submission', marginX + 4, curY, {
    maxWidth: contentW - 8,
  });
  curY += 6;

  doc.setDrawColor(226, 232, 240);
  doc.line(marginX + 4, curY - 2, marginX + contentW - 4, curY - 2);

  const pairs: Array<[string, string]> = [
    ['Name', meta.studentName],
    ['Enrollment', meta.enrollmentNumber],
    ['Roll No.', meta.rollNumber],
    ['Subject', [meta.subjectCode, meta.subjectName].filter((s) => s.trim()).join(' - ')],
    ['Semester', meta.semester],
    ['Batch / Div', meta.classBatch],
    ['Date', meta.submissionDate],
    ['Faculty', meta.facultyName],
  ].filter(([, v]) => Boolean(v && v.trim())) as Array<[string, string]>;

  const colW = (contentW - 8) / 2;
  pairs.forEach(([k, v], idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const px = marginX + 4 + col * colW;
    const py = curY + 3 + row * 7;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`${k}:`, px, py);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(v.trim(), px + 22, py, { maxWidth: colW - 24 });
  });
}

function drawSectionBanner(
  doc: jsPDF,
  yMm: number,
  heightMm: number,
  section: { number: number; name: string; aim: string },
  continued: boolean,
  aimLines: string[],
  marginX: number,
  contentW: number,
  accent: [number, number, number],
  isClassic: boolean
): void {
  const titleText = `${formatPracticalHeading(section)}${continued ? ' (cont.)' : ''}`;

  if (isClassic) {
    doc.setFont('times', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    const titleY = yMm + 5.5;
    const centerX = marginX + contentW / 2;
    doc.text(titleText, centerX, titleY, { align: 'center', maxWidth: contentW });
    const tw = Math.min(contentW, doc.getTextWidth(titleText));
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.4);
    doc.line(centerX - tw / 2, titleY + 1, centerX + tw / 2, titleY + 1);

    if (!continued && aimLines.length > 0) {
      let ay = titleY + 7.5;
      aimLines.forEach((line, idx) => {
        const isLastLine = idx === aimLines.length - 1;
        if (idx === 0 && line.startsWith('Aim: ')) {
          doc.setFont('times', 'bold');
          doc.setFontSize(11.5);
          const prefix = 'Aim: ';
          doc.text('Aim:', marginX, ay);
          const prefixW = doc.getTextWidth(prefix);
          doc.setFont('times', 'normal');
          const rest = line.slice(prefix.length);
          const words = rest.split(' ').filter(Boolean);
          if (isLastLine || words.length <= 1) {
            doc.text(rest, marginX + prefixW, ay);
          } else {
            drawJustifiedWords(doc, words, marginX + prefixW, ay, contentW - prefixW);
          }
        } else {
          doc.setFont('times', 'normal');
          doc.setFontSize(11.5);
          const words = line.split(' ').filter(Boolean);
          if (isLastLine || words.length <= 1) {
            doc.text(line, marginX, ay);
          } else {
            drawJustifiedWords(doc, words, marginX, ay, contentW);
          }
        }
        ay += 5.2;
      });
    }
    return;
  }

  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, yMm, contentW, heightMm, 1.5, 1.5, 'FD');

  doc.setFillColor(...accent);
  doc.rect(marginX, yMm, 2.2, heightMm, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(titleText, marginX + 5.5, yMm + 6.8, { maxWidth: contentW - 10 });

  if (!continued && aimLines.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    aimLines.forEach((line, i) => {
      doc.text(line, marginX + 5.5, yMm + 12.5 + i * 4.8);
    });
  }
}

export async function generateSubmissionPdf(
  plannedPages: PlannedPage[],
  meta: SubmissionMeta,
  settings: LayoutSettings
): Promise<ExportResult> {
  const limitBytes = BYTE_LIMITS[settings.compression];
  let scale = 1.0;
  let blob = await renderPdfPass(plannedPages, meta, settings, scale);
  let compressionLabel: string = settings.compression;

  if (limitBytes && blob.size > limitBytes) {
    for (const nextScale of [0.75, 0.58, 0.44]) {
      scale = nextScale;
      blob = await renderPdfPass(plannedPages, meta, settings, scale);
      compressionLabel = `${settings.compression} (auto-optimized)`;
      if (blob.size <= limitBytes) break;
    }
  }

  const cleanSlug = [
    meta.enrollmentNumber || meta.rollNumber,
    meta.subjectCode || meta.subjectName,
    meta.assignmentTitle,
  ]
    .map((s) => s.trim().replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, ''))
    .filter(Boolean)
    .join('_');

  const fileName = `${cleanSlug || 'Practical_Submission'}.pdf`;

  return {
    blob,
    fileName,
    sizeBytes: blob.size,
    pageCount: plannedPages.length,
    compressionApplied: compressionLabel,
  };
}
