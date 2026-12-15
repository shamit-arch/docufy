import { describe, expect, it, vi } from 'vitest';
import { PracticalItem, PracticalSection } from '../../types';
import { buildPlannedPages } from '../layoutEngine';
import { getDefaultMeta, getDefaultSettings } from '../storage';

// Tiny 1x1 white PNG base64
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

vi.mock('../imageUtils', () => ({
  compressImageForPdf: vi.fn(async (dataUrl: string) => ({
    dataUrl,
    format: 'PNG' as const,
  })),
}));

import { generateSubmissionPdf } from '../pdfExporter';

function makeItem(id: string, kind: 'code' | 'output', sectionId: string): PracticalItem {
  return {
    id,
    dataUrl: TINY_PNG,
    originalDataUrl: TINY_PNG,
    width: 1000,
    height: 550,
    fileName: `${id}.png`,
    addedAt: 1000,
    kind,
    confidence: 0.9,
    detectionReason: 'test',
    sectionId,
    caption: '',
    ocrStatus: 'done',
    rotation: 0,
  };
}

describe('generateSubmissionPdf', () => {
  it('generates a valid multi-page PDF blob matching Academic layout and clean filename', async () => {
    const meta = {
      ...getDefaultMeta(),
      studentName: 'Shamit Patel',
      enrollmentNumber: '202602626020230',
      subjectName: 'CP',
      semester: 'Sem 3',
      assignmentTitle: 'Practical List 4',
    };
    const settings = {
      ...getDefaultSettings(),
      theme: 'classic-academic' as const,
      compression: 'portal-2mb' as const,
    };
    const sections: PracticalSection[] = [
      {
        id: 's31',
        number: 31,
        name: 'Practical 31',
        aim: 'Write a C++ program for Greedy coin change.',
        theoryText: '',
        conclusion: '',
      },
      {
        id: 's32',
        number: 32,
        name: 'Practical 32',
        aim: 'Job sequencing using Greedy strategy.',
        theoryText: '',
        conclusion: '',
      },
    ];
    const items = [
      makeItem('c31', 'code', 's31'),
      makeItem('o31', 'output', 's31'),
      makeItem('c32', 'code', 's32'),
      makeItem('o32', 'output', 's32'),
    ];

    const pages = buildPlannedPages(items, sections, meta, settings);
    const res = await generateSubmissionPdf(pages, meta, settings);

    expect(res.fileName).toBe('202602626020230_CP_Practical_List_4.pdf');
    expect(res.pageCount).toBe(pages.length);
    expect(res.sizeBytes).toBeGreaterThan(500);
    expect(res.sizeBytes).toBeLessThan(1.9 * 1024 * 1024);

    const headerBytes = new Uint8Array(await res.blob.slice(0, 5).arrayBuffer());
    const headerStr = String.fromCharCode(...headerBytes);
    expect(headerStr).toBe('%PDF-');
  });

  it('generates a PDF with dedicated cover page when headerStyle is cover-page', async () => {
    const meta = {
      ...getDefaultMeta(),
      studentName: 'Aarav Sharma',
      rollNumber: 'CS21045',
      subjectName: 'DSA',
    };
    const settings = {
      ...getDefaultSettings(),
      theme: 'modern-cards' as const,
      headerStyle: 'cover-page' as const,
    };
    const sections: PracticalSection[] = [
      {
        id: 's1',
        number: 1,
        name: 'QuickSort',
        aim: 'Sort an array using QuickSort.',
        theoryText: '',
        conclusion: 'Array sorted in O(n log n) average time.',
      },
    ];
    const items = [makeItem('c1', 'code', 's1'), makeItem('o1', 'output', 's1')];

    const pages = buildPlannedPages(items, sections, meta, settings);
    const res = await generateSubmissionPdf(pages, meta, settings);

    expect(res.pageCount).toBe(2);
    expect(res.fileName).toBe('CS21045_DSA_Practical_Submission.pdf');
    expect(res.sizeBytes).toBeGreaterThan(500);
  });
});
