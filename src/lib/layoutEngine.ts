import {
  LayoutSettings,
  PageDims,
  PageSize,
  PlannedPage,
  PracticalItem,
  PracticalSection,
  ShotKind,
  SubmissionMeta,
} from '../types';

export function getPageDimensions(pageSize: PageSize): PageDims {
  const widthMm = pageSize === 'letter' ? 215.9 : 210;
  const heightMm = pageSize === 'letter' ? 279.4 : 297;
  const marginX = 20;
  // No running header/footer is drawn on any page, so the top/bottom
  // margins no longer need to reserve space for them.
  const marginTop = 14;
  const marginBottom = 13;
  return {
    widthMm,
    heightMm,
    marginX,
    marginTop,
    marginBottom,
    contentWidthMm: widthMm - marginX * 2,
    contentHeightMm: heightMm - marginTop - marginBottom,
  };
}

export function wrapTextLines(text: string, maxCharsPerLine: number): string[] {
  const paragraphs = text.split(/\r?\n/);
  const out: string[] = [];
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      if (out.length > 0) out.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let line = '';
    for (const w of words) {
      if (!line) {
        line = w;
      } else if (line.length + 1 + w.length <= maxCharsPerLine) {
        line += ' ' + w;
      } else {
        out.push(line);
        line = w;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

export function computeHeaderHeightMm(
  meta: SubmissionMeta,
  style: 'compact-header' | 'minimal',
  theme: LayoutSettings['theme'] = 'classic-academic'
): number {
  if (style === 'minimal') {
    return 15;
  }

  if (theme === 'classic-academic') {
    // Classic header shows only Name + Enrollment on a single row
    // (plus an optional college/department line above it).
    const hasCollege = Boolean(meta.collegeName.trim() || meta.department.trim());
    return hasCollege ? 19 : 12;
  }

  const hasCollege = Boolean(meta.collegeName.trim() || meta.department.trim());
  const detailRows = [
    meta.studentName || meta.enrollmentNumber || meta.rollNumber,
    meta.subjectName || meta.subjectCode,
    meta.semester || meta.classBatch || meta.submissionDate,
    meta.facultyName,
  ].filter((v) => Boolean(v && v.trim())).length;

  const base = hasCollege ? 22 : 16;
  const gridRows = Math.max(1, Math.ceil(detailRows / 2));
  return base + gridRows * 7.5 + 4;
}

function computeBannerMetrics(
  section: PracticalSection,
  theme: LayoutSettings['theme'],
  contentWidthMm: number
): { heightMm: number; aimLines: string[] } {
  const charsPerLine = Math.floor(contentWidthMm * 0.56);
  const aimText = section.aim.trim() ? `Aim: ${section.aim.trim()}` : '';
  const aimLines = aimText ? wrapTextLines(aimText, charsPerLine) : [];

  if (theme === 'classic-academic') {
    const titleH = 8.5;
    const aimH = aimLines.length > 0 ? aimLines.length * 5.2 + 2.5 : 0;
    return { heightMm: titleH + aimH, aimLines };
  }

  const titleH = 11;
  const aimH = aimLines.length > 0 ? aimLines.length * 4.8 + 2.5 : 0;
  return { heightMm: titleH + aimH, aimLines };
}

function fitImageDimensions(
  item: PracticalItem,
  maxWidthMm: number,
  maxHeightMm: number
): { widthMm: number; heightMm: number } {
  const safeW = Math.max(1, item.width || 1280);
  const safeH = Math.max(1, item.height || 720);
  const aspect = safeW / safeH;

  let widthMm = maxWidthMm;
  let heightMm = widthMm / aspect;

  if (heightMm > maxHeightMm) {
    heightMm = maxHeightMm;
    widthMm = heightMm * aspect;
  }

  return {
    widthMm: Number(widthMm.toFixed(2)),
    heightMm: Number(heightMm.toFixed(2)),
  };
}

export function buildPlannedPages(
  items: PracticalItem[],
  sections: PracticalSection[],
  meta: SubmissionMeta,
  settings: LayoutSettings
): PlannedPage[] {
  const dims = getPageDimensions(settings.pageSize);
  const pages: PlannedPage[] = [];
  const isClassic = settings.theme === 'classic-academic';

  const activeSections = sections.filter(
    (sec) =>
      items.some((it) => it.sectionId === sec.id) ||
      Boolean((sec.aim ?? '').trim() || (sec.theoryText ?? '').trim())
  );
  const sectionsToRender = activeSections.length > 0 ? activeSections : sections;

  if (settings.headerStyle === 'cover-page') {
    pages.push({
      pageNumber: 1,
      totalPages: 1,
      isCoverPage: true,
      blocks: [],
      sectionsOnCover: sectionsToRender,
    });
  }

  const startNewPage = (withTopHeader: boolean): { page: PlannedPage; cursorY: number } => {
    const page: PlannedPage = {
      pageNumber: pages.length + 1,
      totalPages: 1,
      isCoverPage: false,
      blocks: [],
    };
    pages.push(page);

    let cursorY = dims.marginTop;
    if (withTopHeader && settings.headerStyle !== 'cover-page') {
      const hStyle = settings.headerStyle;
      const hHeight = computeHeaderHeightMm(meta, hStyle, settings.theme);
      page.blocks.push({
        type: 'header-block',
        yMm: cursorY,
        heightMm: hHeight,
        style: hStyle,
      });
      cursorY += hHeight + 4;
    }

    return { page, cursorY };
  };

  if (items.length === 0 && sectionsToRender.length === 0 && pages.length === 0) {
    startNewPage(true);
    return finalizePageNumbers(pages);
  }

  let { page: currentPage, cursorY } = startNewPage(true);
  const maxY = dims.heightMm - dims.marginBottom;

  for (let sIdx = 0; sIdx < sectionsToRender.length; sIdx++) {
    const section = sectionsToRender[sIdx];
    const secItems = items.filter((it) => it.sectionId === section.id);
    const hasTheory = Boolean((section.theoryText ?? '').trim());
    if (secItems.length === 0 && !hasTheory && !(section.aim ?? '').trim()) continue;

    const { heightMm: bannerHeight, aimLines } = computeBannerMetrics(
      section,
      settings.theme,
      dims.contentWidthMm
    );

    // Start each new Practical on a clean page if there isn't enough room for Banner + First Item
    const minContentAfterBanner = secItems.length > 0 ? 58 : 24;
    if (
      sIdx > 0 &&
      (cursorY + bannerHeight + minContentAfterBanner > maxY ||
        (isClassic && secItems.length > 0 && cursorY > dims.marginTop + 65))
    ) {
      ({ page: currentPage, cursorY } = startNewPage(false));
    } else if (cursorY + bannerHeight + minContentAfterBanner > maxY) {
      ({ page: currentPage, cursorY } = startNewPage(false));
    }

    currentPage.blocks.push({
      type: 'section-banner',
      yMm: cursorY,
      heightMm: bannerHeight,
      section,
      aimLines,
    });
    cursorY += bannerHeight + 3;

    // Optional Theory / Text Body (e.g. theory practicals)
    if (hasTheory) {
      const lines = wrapTextLines(section.theoryText, Math.floor(dims.contentWidthMm * 0.56));
      const textH = lines.length * 5 + 3;
      if (cursorY + textH > maxY && lines.length > 4) {
        ({ page: currentPage, cursorY } = startNewPage(false));
      }
      currentPage.blocks.push({
        type: 'text-body',
        yMm: cursorY,
        heightMm: textH,
        lines,
      });
      cursorY += textH + 4;
    }

    let prevKind: ShotKind | null = null;

    for (let idx = 0; idx < secItems.length; idx++) {
      const item = secItems[idx];
      const showGroupHeading =
        isClassic && settings.showBadges && item.kind !== prevKind;
      const groupHeadingH = showGroupHeading ? 7.5 : 0;

      const badgeHeightMm = !isClassic && settings.showBadges ? 6.5 : 0;
      const hasCaption = Boolean(item.caption.trim() || settings.showFileNames);
      const captionHeightMm = hasCaption ? 5.2 : 0;
      const cardOverhead = badgeHeightMm + captionHeightMm + (isClassic ? 1.5 : 3);

      if (settings.fitMode === 'one-per-page') {
        if (idx > 0 || cursorY + groupHeadingH + cardOverhead + 45 > maxY) {
          ({ page: currentPage, cursorY } = startNewPage(false));
          if (idx > 0) {
            currentPage.blocks.push({
              type: 'section-banner',
              yMm: cursorY,
              heightMm: 8.5,
              section,
              continued: true,
            });
            cursorY += 11;
          }
        }

        if (showGroupHeading) {
          currentPage.blocks.push({
            type: 'group-heading',
            yMm: cursorY,
            heightMm: groupHeadingH,
            kind: item.kind,
          });
          cursorY += groupHeadingH + 1.5;
        }

        const availH = Math.max(40, maxY - cursorY - cardOverhead - 2);
        const fitted = fitImageDimensions(item, dims.contentWidthMm, availH);
        const totalBlockH = fitted.heightMm + cardOverhead;

        currentPage.blocks.push({
          type: 'screenshot',
          yMm: cursorY,
          heightMm: totalBlockH,
          item,
          imgXMm: dims.marginX + (dims.contentWidthMm - fitted.widthMm) / 2,
          imgYMm: cursorY + badgeHeightMm + (isClassic ? 0.5 : 1.5),
          imgWidthMm: fitted.widthMm,
          imgHeightMm: fitted.heightMm,
          badgeHeightMm,
          captionHeightMm,
        });
        cursorY += totalBlockH + 4;
        prevKind = item.kind;
        continue;
      }

      // Auto-pair or Continuous mode
      const remainingOnPage = maxY - cursorY - groupHeadingH;
      const remainingSiblings = secItems.length - idx;

      let targetMaxImgH = remainingOnPage - cardOverhead - 2;
      if (settings.fitMode === 'auto-pair' && remainingSiblings === 2) {
        const halfBudget = (remainingOnPage - 10) / 2 - cardOverhead;
        if (halfBudget >= 50) {
          targetMaxImgH = Math.min(targetMaxImgH, halfBudget);
        } else {
          const fullPageHalf = (dims.contentHeightMm - bannerHeight - 24) / 2 - cardOverhead;
          if (idx === 0 && fullPageHalf >= 52 && currentPage.blocks.length > 1) {
            const last = currentPage.blocks[currentPage.blocks.length - 1];
            if (last?.type === 'section-banner' && last.section.id === section.id) {
              currentPage.blocks.pop();
              ({ page: currentPage, cursorY } = startNewPage(false));
              currentPage.blocks.push({
                type: 'section-banner',
                yMm: cursorY,
                heightMm: bannerHeight,
                section,
                aimLines,
              });
              cursorY += bannerHeight + 3;
              targetMaxImgH = (maxY - cursorY - groupHeadingH - 10) / 2 - cardOverhead;
            }
          }
        }
      }

      const natural = fitImageDimensions(
        item,
        dims.contentWidthMm,
        dims.contentHeightMm * 0.8
      );

      let fitted: { widthMm: number; heightMm: number };
      if (natural.heightMm <= targetMaxImgH) {
        fitted = natural;
      } else if (targetMaxImgH >= 48) {
        fitted = fitImageDimensions(item, dims.contentWidthMm, targetMaxImgH);
      } else {
        ({ page: currentPage, cursorY } = startNewPage(false));
        const freshAvail = Math.max(50, maxY - cursorY - groupHeadingH - cardOverhead - 2);
        const freshTarget =
          settings.fitMode === 'auto-pair' && remainingSiblings >= 2
            ? Math.max(56, (freshAvail - 8) / 2)
            : freshAvail;
        fitted = fitImageDimensions(item, dims.contentWidthMm, freshTarget);
      }

      if (showGroupHeading) {
        currentPage.blocks.push({
          type: 'group-heading',
          yMm: cursorY,
          heightMm: groupHeadingH,
          kind: item.kind,
        });
        cursorY += groupHeadingH + 1.5;
      }

      const totalBlockH = fitted.heightMm + cardOverhead;
      currentPage.blocks.push({
        type: 'screenshot',
        yMm: cursorY,
        heightMm: totalBlockH,
        item,
        imgXMm: dims.marginX + (dims.contentWidthMm - fitted.widthMm) / 2,
        imgYMm: cursorY + badgeHeightMm + (isClassic ? 0.5 : 1.5),
        imgWidthMm: fitted.widthMm,
        imgHeightMm: fitted.heightMm,
        badgeHeightMm,
        captionHeightMm,
      });
      cursorY += totalBlockH + 4;
      prevKind = item.kind;
    }

    if (section.conclusion.trim()) {
      const concH = 11;
      if (cursorY + concH > maxY) {
        ({ page: currentPage, cursorY } = startNewPage(false));
      }
      currentPage.blocks.push({
        type: 'section-conclusion',
        yMm: cursorY,
        heightMm: concH,
        text: section.conclusion.trim(),
      });
      cursorY += concH + 4;
    } else {
      cursorY += 2;
    }
  }

  return finalizePageNumbers(pages);
}

function finalizePageNumbers(pages: PlannedPage[]): PlannedPage[] {
  const totalPages = pages.length;
  return pages.map((p, idx) => ({
    ...p,
    pageNumber: idx + 1,
    totalPages,
  }));
}
