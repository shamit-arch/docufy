import { describe, expect, it } from 'vitest';
import { PracticalItem, ShotKind } from '../../types';
import { autoMatchAndSort, scoreCodeOutputPair, suggestPracticalName } from '../matcher';

function makeItem(
  id: string,
  kind: ShotKind,
  fileName: string,
  ocrText: string,
  addedAt = 1000,
  detectedGroupNumber?: number
): PracticalItem {
  return {
    id,
    dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    originalDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    width: 1200,
    height: 700,
    fileName,
    addedAt,
    kind,
    confidence: 0.9,
    detectionReason: 'test',
    sectionId: 'sec-temp',
    detectedGroupNumber,
    caption: '',
    ocrText,
    ocrStatus: 'done',
    rotation: 0,
  };
}

describe('scoreCodeOutputPair', () => {
  it('scores matching print strings and script filenames significantly higher than unrelated pairs', () => {
    const qsCode = makeItem(
      'c1',
      'code',
      'Screenshot_1.png',
      `# QuickSort\nquicksort.py\ndef quicksort(arr):\nprint("Sorted Array Result:", arr)`
    );
    const bsCode = makeItem(
      'c2',
      'code',
      'Screenshot_2.png',
      `// Binary Search\nbinary_search.cpp\nprintf("Enter target key: ");\nprintf("Key found at depth %d", d);`
    );
    const qsOut = makeItem(
      'o1',
      'output',
      'Screenshot_3.png',
      `PS A:\\> python quicksort.py\nSorted Array Result: [1, 3, 5]`
    );

    const matchScore = scoreCodeOutputPair(qsCode, qsOut);
    const mismatchScore = scoreCodeOutputPair(bsCode, qsOut);

    expect(matchScore.score).toBeGreaterThan(mismatchScore.score + 20);
    expect(matchScore.reason).toBeTruthy();
  });
});

describe('autoMatchAndSort', () => {
  it('matches shuffled Code and Output screenshots into named Practicals with Code first', () => {
    const bsOut = makeItem(
      'o-bs',
      'output',
      'Screenshot 2026-12-06 221418.png',
      'PS> ./binary_search\nEnter target key: 23\nKey found at index: 2',
      100
    );
    const qsCode = makeItem(
      'c-qs',
      'code',
      'Screenshot 2026-12-06 221002.png',
      '# QuickSort Implementation\nquicksort.py\nprint("Sorted Array Result:", arr)',
      200
    );
    const qsOut = makeItem(
      'o-qs',
      'output',
      'Screenshot 2026-12-06 221016.png',
      'PS> python quicksort.py\nSorted Array Result: [5, 7, 23]',
      300
    );
    const bsCode = makeItem(
      'c-bs',
      'code',
      'Screenshot 2026-12-06 221401.png',
      '// Binary Search Program\nbinary_search.cpp\ncout << "Enter target key: " << "Key found at index: ";',
      400
    );

    const result = autoMatchAndSort([bsOut, qsCode, qsOut, bsCode], [], 'pair-by-section');

    expect(result.sections).toHaveLength(2);

    const sec1Items = result.items.filter((i) => i.sectionId === result.sections[0].id);
    const sec2Items = result.items.filter((i) => i.sectionId === result.sections[1].id);

    expect(sec1Items.map((i) => i.id)).toEqual(['c-qs', 'o-qs']);
    expect(sec2Items.map((i) => i.id)).toEqual(['c-bs', 'o-bs']);
    expect(result.sections[0].name).toContain('QuickSort');
    expect(result.sections[1].name).toContain('Binary Search');
  });

  it('supports code-then-output grouping mode', () => {
    const o1 = makeItem('o1', 'output', 'out1.png', 'Output 1', 100);
    const c1 = makeItem('c1', 'code', 'code1.png', 'Code 1', 200);
    const result = autoMatchAndSort([o1, c1], [], 'code-then-output');

    expect(result.sections.map((s) => s.name)).toEqual(['Source Code', 'Program Outputs']);
    expect(result.items.map((i) => i.id)).toEqual(['c1', 'o1']);
  });
});

describe('suggestPracticalName', () => {
  it('derives clean practical names from OCR titles or single-line comments without bleeding across lines', () => {
    const aimItem = makeItem(
      'x1',
      'code',
      'shot.png',
      'Aim: Matrix Multiplication in C++\n#include <iostream>'
    );
    expect(suggestPracticalName([aimItem], 1)).toBe('Matrix Multiplication in C++');

    const commentItem = makeItem(
      'x2',
      'code',
      'shot2.png',
      '# QuickSort Implementation\ndef quicksort(arr):'
    );
    expect(suggestPracticalName([commentItem], 1)).toBe('QuickSort Implementation');
  });

  it('clusters multi-part code screenshots sharing the same program number and pairs their output', () => {
    const part2 = makeItem('c-p2', 'code', 's2.png', 'pr32.cpp\n40 int profit = 0;\nreturn 0;', 200, 32);
    const part1 = makeItem('c-p1', 'code', 's1.png', 'pr32.cpp\n1 #include <vector>\ncout << "Enter number of jobs";', 100, 32);
    const out32 = makeItem('o-32', 'output', 's3.png', 'Enter number of jobs3\nProfit: 21[Finished in 21.6s]', 300);

    const res = autoMatchAndSort([part2, out32, part1], [], 'pair-by-section', 31);
    expect(res.sections).toHaveLength(1);
    expect(res.sections[0].number).toBe(32);
    expect(res.items.map((i) => i.id)).toEqual(['c-p1', 'c-p2', 'o-32']);
  });
});
