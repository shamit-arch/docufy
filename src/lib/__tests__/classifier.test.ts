import { describe, expect, it } from 'vitest';
import { classifyScreenshot, extractGroupNumber } from '../classifier';

describe('extractGroupNumber', () => {
  it('extracts experiment and question numbers from filenames and text', () => {
    expect(extractGroupNumber('exp2_code.png')).toBe(2);
    expect(extractGroupNumber('Practical-04_output.png')).toBe(4);
    expect(extractGroupNumber('q3_result.jpg')).toBe(3);
    expect(extractGroupNumber('D:\\GLS\\sem3\\CP\\List4\\pr31.cpp')).toBe(31);
    expect(extractGroupNumber('Experiment 12: QuickSort')).toBe(12);
    expect(extractGroupNumber('random_screenshot.png')).toBeUndefined();
  });
});

describe('classifyScreenshot', () => {
  it('classifies source code from OCR syntax and keywords', () => {
    const res = classifyScreenshot({
      fileName: 'Screenshot_01.png',
      ocrText: `
        #include <iostream>
        using namespace std;
        int main() {
          printf("Enter array size: ");
          return 0;
        }
      `,
    });
    expect(res.kind).toBe('code');
    expect(res.confidence).toBeGreaterThan(0.65);
  });

  it('classifies terminal execution output from OCR prompts and exit codes', () => {
    const res = classifyScreenshot({
      fileName: 'Screenshot_02.png',
      ocrText: `
        PS C:\\Labs> python quicksort.py
        Enter array size: 5
        Sorted Array: [1, 2, 4, 7, 9]
        Process finished with exit code 0
      `,
    });
    expect(res.kind).toBe('output');
    expect(res.confidence).toBeGreaterThan(0.65);
  });

  it('uses filename and visual heuristics when OCR text is empty', () => {
    const codeVisual = classifyScreenshot({
      fileName: 'binary_search_code.png',
      visual: {
        avgLuminance: 0.16,
        hueDiversity: 6,
        edgeSharpness: 0.25,
        indentVariance: 0.35,
      },
    });
    expect(codeVisual.kind).toBe('code');

    const outputVisual = classifyScreenshot({
      fileName: 'Screenshot 2026-12-06 221500.png',
      visual: {
        avgLuminance: 0.08,
        hueDiversity: 1,
        edgeSharpness: 0.2,
        indentVariance: 0.06,
      },
    });
    expect(outputVisual.kind).toBe('output');
  });

  it('classifies Sublime execution output strings as output', () => {
    const sublimeOut = classifyScreenshot({
      fileName: 'shot.png',
      ocrText: 'Enter number of jobs3\nFor job 1\nProfit: 21[Finished in 21.6s]',
    });
    expect(sublimeOut.kind).toBe('output');
  });

  it('uses crisp monochrome edge density as an output cue on a light console window', () => {
    // No OCR text, no filename hint, and luminance too high to trip the
    // "dark console" branch — only the sharp monochrome-edges signal applies.
    const res = classifyScreenshot({
      fileName: 'Screenshot_09.png',
      visual: {
        avgLuminance: 0.9,
        hueDiversity: 0,
        edgeSharpness: 0.42,
        indentVariance: 0.02,
      },
    });
    expect(res.kind).toBe('output');
  });
});
