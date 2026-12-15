import { CompressionPreset, PracticalItem } from '../types';
import { classifyScreenshot, computeVisualMetricsFromCanvas } from './classifier';

export interface LoadedImage {
  dataUrl: string;
  width: number;
  height: number;
  fileName: string;
  visualMetrics: ReturnType<typeof computeVisualMetricsFromCanvas>;
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image'));
    img.src = src;
  });
}

export async function readImageBlob(blob: Blob, fileName: string): Promise<LoadedImage> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(blob);
  });

  const img = await loadImageElement(rawUrl);
  const canvas = document.createElement('canvas');
  const sampleW = Math.min(200, img.naturalWidth || 200);
  const sampleH = Math.min(150, img.naturalHeight || 150);
  canvas.width = sampleW;
  canvas.height = sampleH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }
  ctx.drawImage(img, 0, 0, sampleW, sampleH);
  const visualMetrics = computeVisualMetricsFromCanvas(ctx, sampleW, sampleH);

  return {
    dataUrl: rawUrl,
    width: img.naturalWidth,
    height: img.naturalHeight,
    fileName,
    visualMetrics,
  };
}

export async function createPracticalItemFromFile(
  file: Blob,
  fileName: string,
  sectionId: string,
  addedAt: number
): Promise<PracticalItem> {
  const loaded = await readImageBlob(file, fileName);
  const cls = classifyScreenshot({
    fileName,
    visual: loaded.visualMetrics,
    width: loaded.width,
    height: loaded.height,
  });

  return {
    id: `item-${addedAt}-${Math.random().toString(36).slice(2, 8)}`,
    dataUrl: loaded.dataUrl,
    originalDataUrl: loaded.dataUrl,
    width: loaded.width,
    height: loaded.height,
    fileName,
    addedAt,
    kind: cls.kind,
    confidence: cls.confidence,
    detectionReason: cls.reason,
    sectionId,
    detectedGroupNumber: cls.detectedGroupNumber,
    caption: '',
    ocrStatus: 'idle',
    rotation: 0,
    avgLuminance: loaded.visualMetrics.avgLuminance,
    hueDiversity: loaded.visualMetrics.hueDiversity,
  };
}

export interface CropRectNormalized {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

export async function applyCropAndRotation(
  sourceDataUrl: string,
  crop: CropRectNormalized,
  rotationDeg: 0 | 90 | 180 | 270
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImageElement(sourceDataUrl);

  // First rotate full original image onto intermediate canvas
  const rotCanvas = document.createElement('canvas');
  const isQuarterTurn = rotationDeg === 90 || rotationDeg === 270;
  const rotW = isQuarterTurn ? img.naturalHeight : img.naturalWidth;
  const rotH = isQuarterTurn ? img.naturalWidth : img.naturalHeight;
  rotCanvas.width = rotW;
  rotCanvas.height = rotH;
  const rCtx = rotCanvas.getContext('2d')!;
  rCtx.translate(rotW / 2, rotH / 2);
  rCtx.rotate((rotationDeg * Math.PI) / 180);
  rCtx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

  // Then crop normalized region from rotated canvas
  const sx = Math.max(0, Math.round(crop.x * rotW));
  const sy = Math.max(0, Math.round(crop.y * rotH));
  const sw = Math.max(20, Math.round(crop.w * rotW));
  const sh = Math.max(20, Math.round(crop.h * rotH));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = Math.min(sw, rotW - sx);
  outCanvas.height = Math.min(sh, rotH - sy);
  const oCtx = outCanvas.getContext('2d')!;
  oCtx.drawImage(
    rotCanvas,
    sx,
    sy,
    outCanvas.width,
    outCanvas.height,
    0,
    0,
    outCanvas.width,
    outCanvas.height
  );

  return {
    dataUrl: outCanvas.toDataURL('image/png'),
    width: outCanvas.width,
    height: outCanvas.height,
  };
}

export async function compressImageForPdf(
  dataUrl: string,
  preset: CompressionPreset,
  extraScale = 1
): Promise<{ dataUrl: string; format: 'JPEG' | 'PNG' }> {
  if (preset === 'high' && extraScale === 1 && dataUrl.startsWith('data:image/jpeg')) {
    return { dataUrl, format: 'JPEG' };
  }

  const maxWidthByPreset: Record<CompressionPreset, number> = {
    high: 1900,
    'balanced-5mb': 1400,
    'portal-2mb': 1050,
  };
  const qualityByPreset: Record<CompressionPreset, number> = {
    high: 0.92,
    'balanced-5mb': 0.8,
    'portal-2mb': 0.65,
  };

  const maxW = Math.max(520, Math.round(maxWidthByPreset[preset] * extraScale));
  const quality = Math.max(0.42, qualityByPreset[preset] * (extraScale < 1 ? 0.85 : 1));

  const img = await loadImageElement(dataUrl);
  const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
  const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
  const targetH = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d')!;
  // Fill white background before JPEG encoding so transparent PNGs never turn black
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  return {
    dataUrl: canvas.toDataURL('image/jpeg', quality),
    format: 'JPEG',
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Generates 4 realistic synthetic Code & Output screenshots on Canvas
 * (returned intentionally out of order) so users can test classification,
 * Code <-> Output matching, and PDF export in one click without external files.
 */
export async function generateSampleLabFiles(): Promise<Array<{ blob: Blob; fileName: string }>> {
  const renderShot = (
    bg: string,
    titleBar: string,
    lines: Array<Array<{ text: string; color: string }>>
  ): Promise<Blob> => {
    const canvas = document.createElement('canvas');
    canvas.width = 1040;
    canvas.height = 560;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Top window chrome
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, canvas.width, 44);
    ['#ef4444', '#f59e0b', '#10b981'].forEach((dotColor, i) => {
      ctx.fillStyle = dotColor;
      ctx.beginPath();
      ctx.arc(24 + i * 22, 22, 6, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 15px Consolas, monospace';
    ctx.fillText(titleBar, 98, 27);

    // Content lines
    ctx.font = '500 20px Consolas, monospace';
    lines.forEach((segments, rowIdx) => {
      let x = 36;
      const y = 92 + rowIdx * 34;
      for (const seg of segments) {
        ctx.fillStyle = seg.color;
        ctx.fillText(seg.text, x, y);
        x += ctx.measureText(seg.text).width;
      }
    });

    return new Promise((resolve) =>
      canvas.toBlob((blob) => resolve(blob!), 'image/png')
    );
  };

  const quickSortCode = await renderShot('#0f172a', 'quicksort.py — Visual Studio Code', [
    [{ text: '# QuickSort Implementation', color: '#64748b' }],
    [{ text: 'def ', color: '#c084fc' }, { text: 'quicksort', color: '#60a5fa' }, { text: '(arr):', color: '#e2e8f0' }],
    [{ text: '    if ', color: '#c084fc' }, { text: 'len(arr) <= ', color: '#e2e8f0' }, { text: '1', color: '#fb923c' }, { text: ':', color: '#e2e8f0' }],
    [{ text: '        return ', color: '#c084fc' }, { text: 'arr', color: '#e2e8f0' }],
    [{ text: '    pivot = arr[len(arr) // ', color: '#e2e8f0' }, { text: '2', color: '#fb923c' }, { text: ']', color: '#e2e8f0' }],
    [{ text: '    left = [x for x in arr if x < pivot]', color: '#e2e8f0' }],
    [{ text: '    mid = [x for x in arr if x == pivot]', color: '#e2e8f0' }],
    [{ text: '    right = [x for x in arr if x > pivot]', color: '#e2e8f0' }],
    [{ text: '    return ', color: '#c084fc' }, { text: 'quicksort(left) + mid + quicksort(right)', color: '#e2e8f0' }],
    [{ text: '', color: '#e2e8f0' }],
    [{ text: 'nums = [34, 7, 23, 32, 5, 62]', color: '#e2e8f0' }],
    [{ text: 'print(', color: '#38bdf8' }, { text: '"Sorted Array Result:"', color: '#4ade80' }, { text: ', quicksort(nums))', color: '#e2e8f0' }],
  ]);

  const quickSortOut = await renderShot('#09090b', 'Terminal — python quicksort.py', [
    [{ text: 'PS A:\\Labs> ', color: '#a1a1aa' }, { text: 'python quicksort.py', color: '#f4f4f5' }],
    [{ text: 'Sorted Array Result: [5, 7, 23, 32, 34, 62]', color: '#e4e4e7' }],
    [{ text: '', color: '#e4e4e7' }],
    [{ text: 'Process finished with exit code 0', color: '#a1a1aa' }],
  ]);

  const binarySearchCode = await renderShot('#0f172a', 'binary_search.cpp — Code Editor', [
    [{ text: '// Binary Search Program', color: '#64748b' }],
    [{ text: '#include ', color: '#c084fc' }, { text: '<iostream>', color: '#4ade80' }],
    [{ text: 'using namespace ', color: '#c084fc' }, { text: 'std;', color: '#e2e8f0' }],
    [{ text: 'int ', color: '#38bdf8' }, { text: 'binarySearch', color: '#60a5fa' }, { text: '(int a[], int n, int key) {', color: '#e2e8f0' }],
    [{ text: '    int lo = ', color: '#e2e8f0' }, { text: '0', color: '#fb923c' }, { text: ', hi = n - ', color: '#e2e8f0' }, { text: '1', color: '#fb923c' }, { text: ';', color: '#e2e8f0' }],
    [{ text: '    while (lo <= hi) {', color: '#e2e8f0' }],
    [{ text: '        int mid = lo + (hi - lo) / 2;', color: '#e2e8f0' }],
    [{ text: '        if (a[mid] == key) return mid;', color: '#e2e8f0' }],
    [{ text: '        if (a[mid] < key) lo = mid + 1; else hi = mid - 1;', color: '#e2e8f0' }],
    [{ text: '    }', color: '#e2e8f0' }],
    [{ text: '    return -1;', color: '#e2e8f0' }],
    [{ text: '}', color: '#e2e8f0' }],
    [{ text: 'cout << ', color: '#e2e8f0' }, { text: '"Enter target key: "', color: '#4ade80' }, { text: ' << ', color: '#e2e8f0' }, { text: '"Key found at index: "', color: '#4ade80' }, { text: ';', color: '#e2e8f0' }],
  ]);

  const binarySearchOut = await renderShot('#09090b', 'Terminal — ./binary_search', [
    [{ text: 'PS A:\\Labs> ', color: '#a1a1aa' }, { text: './binary_search', color: '#f4f4f5' }],
    [{ text: 'Enter target key: 23', color: '#e4e4e7' }],
    [{ text: 'Key found at index: 2', color: '#e4e4e7' }],
    [{ text: '', color: '#e4e4e7' }],
    [{ text: 'Execution time: 0.004s | exit code 0', color: '#a1a1aa' }],
  ]);

  // Deliberately return shuffled order with generic Screenshot timestamps
  return [
    { blob: binarySearchOut, fileName: 'Screenshot 2026-12-06 221418.png' },
    { blob: quickSortCode, fileName: 'Screenshot 2026-12-06 221002.png' },
    { blob: quickSortOut, fileName: 'Screenshot 2026-12-06 221016.png' },
    { blob: binarySearchCode, fileName: 'Screenshot 2026-12-06 221401.png' },
  ];
}
