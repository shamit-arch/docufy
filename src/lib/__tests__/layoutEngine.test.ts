import { describe, expect, it } from 'vitest';
import { PracticalItem, PracticalSection } from '../../types';
import { buildPlannedPages, getPageDimensions } from '../layoutEngine';
import { getDefaultMeta, getDefaultSettings } from '../storage';

function makeShot(id: string, sectionId: string, width = 1280, height = 720): PracticalItem {
  return {
    id,
    dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    originalDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    width,
    height,
    fileName: `${id}.png`,
    addedAt: 1000,
    kind: id.startsWith('c') ? 'code' : 'output',
    confidence: 0.9,
    detectionReason: 'test',
    sectionId,
    caption: '',
    ocrStatus: 'done',
    rotation: 0,
  };
}

describe('layoutEngine', () => {
  it('returns accurate A4 and Letter dimensions', () => {
    expect(getPageDimensions('a4').widthMm).toBe(210);
    expect(getPageDimensions('a4').heightMm).toBe(297);
    expect(getPageDimensions('letter').widthMm).toBe(215.9);
  });

  it('generates a dedicated cover page with section index when headerStyle is cover-page', () => {
    const meta = { ...getDefaultMeta(), studentName: 'Riya Patel', subjectName: 'OS Lab' };
    const settings = { ...getDefaultSettings(), headerStyle: 'cover-page' as const };
    const sections: PracticalSection[] = [
      { id: 's1', number: 1, name: 'Round Robin Scheduling', aim: '', theoryText: '', conclusion: '' },
    ];
    const items = [makeShot('c1', 's1'), makeShot('o1', 's1')];

    const pages = buildPlannedPages(items, sections, meta, settings);

    expect(pages.length).toBeGreaterThanOrEqual(2);
    expect(pages[0].isCoverPage).toBe(true);
    expect(pages[0].sectionsOnCover?.[0].name).toBe('Round Robin Scheduling');
    expect(pages[1].isCoverPage).toBe(false);
    expect(pages[0].totalPages).toBe(pages.length);
  });

  it('fits a Code + Output pair together on page 1 with compact-header in auto-pair mode', () => {
    const meta = { ...getDefaultMeta(), studentName: 'Kabir', subjectName: 'DSA' };
    const settings = {
      ...getDefaultSettings(),
      theme: 'modern-cards' as const,
      headerStyle: 'compact-header' as const,
      fitMode: 'auto-pair' as const,
    };
    const sections: PracticalSection[] = [
      { id: 's1', number: 1, name: 'QuickSort', aim: '', theoryText: '', conclusion: '' },
    ];
    const items = [makeShot('c1', 's1'), makeShot('o1', 's1')];

    const pages = buildPlannedPages(items, sections, meta, settings);

    expect(pages).toHaveLength(1);
    const types = pages[0].blocks.map((b) => b.type);
    expect(types).toEqual(['header-block', 'section-banner', 'screenshot', 'screenshot']);
  });

  it('groups consecutive Source Code screenshots under one group-heading in classic-academic mode', () => {
    const meta = { ...getDefaultMeta(), studentName: 'Shamit Patel', enrollmentNumber: '202602626020230' };
    const settings = {
      ...getDefaultSettings(),
      theme: 'classic-academic' as const,
      headerStyle: 'compact-header' as const,
      fitMode: 'auto-pair' as const,
    };
    const sections: PracticalSection[] = [
      { id: 's1', number: 31, name: 'Practical 31', aim: 'Minimum coins greedy.', theoryText: '', conclusion: '' },
    ];
    const items = [makeShot('c1', 's1'), makeShot('c2', 's1'), makeShot('o1', 's1')];

    const pages = buildPlannedPages(items, sections, meta, settings);
    const groupHeadings = pages.flatMap((p) => p.blocks).filter((b) => b.type === 'group-heading');
    expect(groupHeadings.map((g) => g.kind)).toEqual(['code', 'output']);
  });

  it('places each screenshot on its own page in one-per-page mode', () => {
    const meta = getDefaultMeta();
    const settings = { ...getDefaultSettings(), fitMode: 'one-per-page' as const };
    const sections: PracticalSection[] = [
      { id: 's1', number: 1, name: 'BST', aim: '', theoryText: '', conclusion: '' },
    ];
    const items = [makeShot('c1', 's1'), makeShot('o1', 's1')];

    const pages = buildPlannedPages(items, sections, meta, settings);
    expect(pages).toHaveLength(2);
  });

  it('renders text-only theory practicals without screenshots', () => {
    const meta = getDefaultMeta();
    const settings = { ...getDefaultSettings(), theme: 'classic-academic' as const };
    const sections: PracticalSection[] = [
      {
        id: 's38',
        number: 38,
        name: 'Team Programming',
        aim: 'Explain Team Programming and list advantages.',
        theoryText: 'Team Programming is a collaborative approach.\nAdvantages:\n1. Better problem solving.',
        conclusion: '',
      },
    ];

    const pages = buildPlannedPages([], sections, meta, settings);
    expect(pages).toHaveLength(1);
    const blockTypes = pages[0].blocks.map((b) => b.type);
    expect(blockTypes).toEqual(['header-block', 'section-banner', 'text-body']);
  });
});
