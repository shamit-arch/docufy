import { ShotKind } from '../types';

export interface ClassificationResult {
  kind: ShotKind;
  confidence: number;
  reason: string;
  detectedGroupNumber?: number;
}

export interface VisualMetrics {
  avgLuminance: number; // 0 (dark) .. 1 (white)
  hueDiversity: number; // 0..12 distinct saturated hue buckets
  edgeSharpness: number; // 0..1 text/line contrast density
  indentVariance: number; // 0..1 left-margin step variability
}

const CODE_FILENAME_RE =
  /(^|[_\-\s.])(code|src|source|prog|program|script|impl|solution|sol|ide|vscode|editor)([_\-\s.]|$)/i;
const OUTPUT_FILENAME_RE =
  /(^|[_\-\s.])(out|output|res|result|term|terminal|console|cmd|powershell|run|exec|browser|preview|ss_out)([_\-\s.]|$)/i;

const GROUP_NUMBER_PATTERNS: RegExp[] = [
  /(?:practical|prac|experiment|exp|assignment|assign|lab|program|prog|question|ques|problem|task)[\s_.\-#:]*(0?\d{1,2})(?=[_\-\s.:]|$)/i,
  /(?:^|[_\-\s.\\/])(?:pr|p|q|e)(0?\d{1,2})(?=[_\-\s.]|$)/i,
  /^(\d{1,2})[_\-\s.]+(?:code|out|output|src|res)/i,
];

export function extractGroupNumber(text: string): number | undefined {
  if (!text) return undefined;
  for (const re of GROUP_NUMBER_PATTERNS) {
    const match = text.match(re);
    if (match && match[1]) {
      const num = parseInt(match[1], 10);
      if (num >= 1 && num <= 99) return num;
    }
  }
  return undefined;
}

interface TextScoreResult {
  codeScore: number;
  outputScore: number;
  reasons: string[];
}

export function scoreOcrText(text: string): TextScoreResult {
  if (!text || text.trim().length < 4) {
    return { codeScore: 0, outputScore: 0, reasons: [] };
  }

  let codeScore = 0;
  let outputScore = 0;
  const reasons: string[] = [];

  const codeSignals: Array<{ re: RegExp; weight: number; label: string }> = [
    { re: /#include\s*[<"]|using\s+namespace\s+std/i, weight: 4.5, label: 'C/C++ directives' },
    { re: /\bpublic\s+(?:static\s+)?(?:class|void|int|String)\b/, weight: 4.0, label: 'Java syntax' },
    { re: /\b(?:def|class)\s+[A-Za-z_]\w*\s*\([^)]*\)\s*:/, weight: 4.0, label: 'Python definition' },
    { re: /\b(?:import|from)\s+[\w.]+(?:\s+import|\s*;)?/, weight: 2.8, label: 'import statement' },
    { re: /\b(?:function|const|let|var)\s+[A-Za-z_$][\w$]*\s*[=(]/, weight: 3.2, label: 'JS/TS declaration' },
    { re: /\b(?:printf|scanf|cout\s*<<|cin\s*>>|System\.out\.print|console\.log)\b/, weight: 3.0, label: 'I/O call' },
    { re: /\b(?:return|if\s*\(|else\s*\{|for\s*\(|while\s*\(|switch\s*\()\b/, weight: 2.2, label: 'control flow' },
    { re: /\b(?:int|float|double|char|boolean|void|struct|typedef)\s+[A-Za-z_]\w*/, weight: 2.2, label: 'type declarations' },
    { re: /=>|->|::|\{\s*$|;\s*$/m, weight: 2.0, label: 'code punctuation' },
    { re: /\.(?:py|cpp|c|java|js|ts|tsx|jsx|cs|go|rs|html|css)\b/i, weight: 1.5, label: 'source file tab' },
  ];

  const outputSignals: Array<{ re: RegExp; weight: number; label: string }> = [
    {
      re: /(?:process\s+finished|exited\s+with\s+code|exit\s+code\s+\d+|execution\s+time|build\s+succeeded|\[done\]\s+exited|\[finished\s+in\s+[\d.]+m?s\])/i,
      weight: 4.5,
      label: 'execution summary',
    },
    {
      re: /(?:^|\n)\s*(?:PS\s+[A-Z]:\\|[A-Z]:\\Users\\|\$\s+\S+|>>>\s|root@[\w-]+:|[\w-]+@[\w-]+:[~\/])/m,
      weight: 4.0,
      label: 'shell/REPL prompt',
    },
    {
      re: /\b(?:output\s*:|result\s*:|sorted\s+array\s*:|resultant\s+matrix|entered\s+values|total\s+is)\b/i,
      weight: 3.2,
      label: 'output label',
    },
    {
      re: /\b(?:enter\s+(?:the\s+)?(?:number|value|size|elements?|choice|name|rows|cols|string)|press\s+any\s+key)\b/i,
      weight: 3.0,
      label: 'interactive prompt',
    },
    {
      re: /\b(?:localhost:\d+|127\.0\.0\.1:\d+|http\/1\.[01]\s+\d{3}|compiled\s+successfully)\b/i,
      weight: 3.2,
      label: 'runtime/browser output',
    },
    {
      re: /\b(?:traceback\s*\(most\s+recent|exception\s+in\s+thread|segmentation\s+fault)\b/i,
      weight: 2.5,
      label: 'runtime trace',
    },
    {
      re: /\b(?:python3?\s+[\w.-]+\.py|gcc\s+[\w.-]+|g\+\+\s+[\w.-]+|java\s+\w+|node\s+[\w.-]+|\.\/[\w.-]+)\b/i,
      weight: 3.2,
      label: 'run command',
    },
  ];

  for (const s of codeSignals) {
    if (s.re.test(text)) {
      codeScore += s.weight;
      if (reasons.length < 3) reasons.push(s.label);
    }
  }

  for (const s of outputSignals) {
    if (s.re.test(text)) {
      outputScore += s.weight;
      if (reasons.length < 3) reasons.push(s.label);
    }
  }

  // Line-level heuristic: lines ending with ';' or '{' strongly indicate code
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length >= 3) {
    const semiOrBraceLines = lines.filter((l) => /[;{}]$/.test(l)).length;
    if (semiOrBraceLines / lines.length >= 0.35) {
      codeScore += 2.5;
    }
    // Many short numeric/output lines without semicolons indicate output
    const numericLines = lines.filter((l) => /^[\d\s.,[\]()\-+:]+$/.test(l)).length;
    if (numericLines >= 2 && semiOrBraceLines === 0) {
      outputScore += 2.2;
    }
  }

  return { codeScore, outputScore, reasons };
}

export function classifyScreenshot(params: {
  fileName: string;
  ocrText?: string;
  visual?: VisualMetrics;
  width?: number;
  height?: number;
}): ClassificationResult {
  const { fileName, ocrText = '', visual } = params;

  let codeScore = 0;
  let outputScore = 0;
  const reasons: string[] = [];

  // 1. Filename signals
  if (CODE_FILENAME_RE.test(fileName)) {
    codeScore += 4.5;
    reasons.push('filename indicates code');
  }
  if (OUTPUT_FILENAME_RE.test(fileName)) {
    outputScore += 4.5;
    reasons.push('filename indicates output');
  }

  // 2. OCR text signals
  const textScores = scoreOcrText(ocrText);
  codeScore += textScores.codeScore;
  outputScore += textScores.outputScore;
  reasons.push(...textScores.reasons);

  // 3. Visual pixel heuristics (works offline & instantaneously)
  if (visual) {
    // Syntax-highlighted IDEs have high hue diversity (4+ distinct hues)
    // and structured left-margin indentation variance
    if (visual.hueDiversity >= 4 && visual.indentVariance >= 0.22) {
      codeScore += 2.6;
      if (!reasons.length) reasons.push('syntax colors & indentation');
    } else if (visual.hueDiversity >= 5) {
      codeScore += 1.6;
      if (!reasons.length) reasons.push('multi-color syntax profile');
    }

    // Monochrome / low-hue dark terminal or plain console text
    if (visual.avgLuminance < 0.28 && visual.hueDiversity <= 2) {
      outputScore += 2.0;
      if (!reasons.length) reasons.push('dark console profile');
    } else if (visual.hueDiversity <= 1 && visual.edgeSharpness > 0.3) {
      // Crisp, high-contrast monochrome text (e.g. white-on-black terminal
      // output) has very sharp pixel edges but none of the syntax-highlight
      // color variety a code editor shows — a strong standalone output cue
      // even when luminance/indentation alone wouldn't trigger the branches
      // above (e.g. a light-background console window).
      outputScore += 1.8;
      if (!reasons.length) reasons.push('crisp monochrome terminal profile');
    } else if (visual.hueDiversity <= 1 && visual.indentVariance < 0.16 && visual.edgeSharpness > 0.08) {
      outputScore += 1.3;
      if (!reasons.length) reasons.push('monochrome output profile');
    }
  }

  const detectedGroupNumber =
    extractGroupNumber(fileName) ?? extractGroupNumber(ocrText);

  const diff = Math.abs(codeScore - outputScore);
  const total = codeScore + outputScore;

  if (total === 0) {
    return {
      kind: 'code',
      confidence: 0.45,
      reason: 'Defaulted to Code (click badge to switch)',
      detectedGroupNumber,
    };
  }

  const kind: ShotKind = codeScore >= outputScore ? 'code' : 'output';
  const confidence = Math.min(0.98, Math.max(0.52, 0.5 + (diff / (total + 2)) * 0.5));
  const reason =
    reasons.slice(0, 2).join(' + ') ||
    (kind === 'code' ? 'Code visual pattern' : 'Output visual pattern');

  return {
    kind,
    confidence: Number(confidence.toFixed(2)),
    reason,
    detectedGroupNumber,
  };
}

/**
 * Computes fast offline visual metrics from an HTMLImageElement or Canvas
 * in the browser without requiring any external libraries.
 */
export function computeVisualMetricsFromCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): VisualMetrics {
  const sampleW = Math.min(160, Math.max(32, width));
  const sampleH = Math.min(120, Math.max(32, height));
  const data = ctx.getImageData(0, 0, sampleW, sampleH).data;

  let lumSum = 0;
  let edgeCount = 0;
  const hueBuckets = new Set<number>();
  const rowFirstInk: number[] = [];

  for (let y = 0; y < sampleH; y++) {
    let firstInkX = -1;
    let prevLum = -1;
    for (let x = 0; x < sampleW; x++) {
      const idx = (y * sampleW + x) * 4;
      const r = data[idx] / 255;
      const g = data[idx + 1] / 255;
      const b = data[idx + 2] / 255;

      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      lumSum += lum;

      if (prevLum >= 0 && Math.abs(lum - prevLum) > 0.22) {
        edgeCount++;
      }
      prevLum = lum;

      // Detect foreground ink deviation from typical dark (<0.25) or light (>0.85) bg
      if (firstInkX < 0 && x > 2 && x < sampleW * 0.6) {
        if (lum > 0.35 && lum < 0.8) {
          firstInkX = x;
        }
      }

      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const delta = max - min;
      if (delta > 0.18 && max > 0.22) {
        let hue = 0;
        if (max === r) hue = ((g - b) / delta) % 6;
        else if (max === g) hue = (b - r) / delta + 2;
        else hue = (r - g) / delta + 4;
        hue = ((hue * 60) + 360) % 360;
        hueBuckets.add(Math.floor(hue / 30)); // 12 hue sectors
      }
    }
    if (firstInkX >= 0) {
      rowFirstInk.push(firstInkX / sampleW);
    }
  }

  const pixelCount = sampleW * sampleH;
  const avgLuminance = lumSum / pixelCount;
  const edgeSharpness = Math.min(1, edgeCount / (pixelCount * 0.35));

  let indentVariance = 0;
  if (rowFirstInk.length >= 6) {
    const mean = rowFirstInk.reduce((a, b) => a + b, 0) / rowFirstInk.length;
    const variance =
      rowFirstInk.reduce((acc, v) => acc + (v - mean) ** 2, 0) / rowFirstInk.length;
    indentVariance = Math.min(1, Math.sqrt(variance) * 4);
  }

  return {
    avgLuminance: Number(avgLuminance.toFixed(3)),
    hueDiversity: hueBuckets.size,
    edgeSharpness: Number(edgeSharpness.toFixed(3)),
    indentVariance: Number(indentVariance.toFixed(3)),
  };
}
