import { PracticalItem, PracticalSection, ShotKind, SortMode } from '../types';
import { extractGroupNumber } from './classifier';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'void', 'main',
  'int', 'float', 'double', 'char', 'bool', 'boolean', 'string', 'return',
  'const', 'let', 'var', 'function', 'def', 'class', 'public', 'private',
  'static', 'import', 'include', 'using', 'namespace', 'std', 'print',
  'printf', 'scanf', 'cout', 'cin', 'console', 'log', 'system', 'out',
  'println', 'true', 'false', 'null', 'none', 'else', 'while', 'break',
  'continue', 'range', 'len', 'args', 'argv', 'argc', 'enter', 'output',
  'result', 'code', 'file', 'edit', 'view', 'run', 'terminal', 'powershell',
  'screenshot', 'image', 'png', 'jpg', 'jpeg', 'webp', 'untitled',
]);

const KIND_ORDER: Record<ShotKind, number> = {
  code: 0,
  output: 1,
};

export interface ExtractedTokens {
  quotedPhrases: string[];
  fileNames: string[];
  fileStems: string[];
  identifiers: string[];
  groupNumber?: number;
  filenameStem: string;
  captureTimestampMs?: number;
}

/**
 * Strips format specifiers (%d, %s, {}, \n) and normalizes whitespace
 * so a code print string like `"Element %d found at index %d\n"`
 * yields searchable phrases like `"element"`, `"found at index"`.
 */
function normalizeQuotedString(raw: string): string[] {
  const cleaned = raw
    .replace(/\\n|\\t|\\r/g, ' ')
    .replace(/%[+-]?\d*(?:\.\d+)?[diuoxXfFeEgGcsp]/g, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return [];
  // Split around format-specifier gaps (originally 2+ spaces or separate segments)
  return cleaned
    .split(/\s{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 4 && !STOP_WORDS.has(p));
}

export function extractFilenameTimestamp(fileName: string): number | undefined {
  // Matches e.g. 2026-12-06 221501 or 20261206_221501 or 2026-12-06-22-15-01
  const full = fileName.match(
    /(20\d{2})[-_]?(\d{2})[-_]?(\d{2})[\s_-]?(\d{2})[:._-]?(\d{2})[:._-]?(\d{2})/
  );
  if (full) {
    const [, y, m, d, hh, mm, ss] = full;
    const ts = Date.UTC(+y, +m - 1, +d, +hh, +mm, +ss);
    if (!Number.isNaN(ts)) return ts;
  }
  return undefined;
}

export function cleanFilenameStem(fileName: string): string {
  return fileName
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(
      /(?:^|[_\-\s])(code|src|source|out|output|res|result|terminal|console|ide|diag|diagram)(?=[_\-\s]|$)/gi,
      ' '
    )
    .replace(/(?:20\d{2}[-_]?\d{2}[-_]?\d{2}[\s_-]?\d{2}[:._-]?\d{2}[:._-]?\d{2})/g, ' ')
    .replace(/screenshot/gi, ' ')
    .replace(/[_\-\s]+/g, ' ')
    .trim()
    .toLowerCase();
}

export function extractMatchingTokens(ocrText = '', fileName = ''): ExtractedTokens {
  const quotedPhrases: string[] = [];
  const quoteRe = /["']([^"'\n]{3,80})["']/g;
  let match: RegExpExecArray | null;
  while ((match = quoteRe.exec(ocrText)) !== null) {
    quotedPhrases.push(...normalizeQuotedString(match[1]));
  }

  const fileNames: string[] = [];
  const fileStems: string[] = [];
  const fileRe = /\b([A-Za-z_][\w-]{1,40})\.(py|cpp|cc|c|java|js|ts|jsx|tsx|cs|go|rs)\b/gi;
  while ((match = fileRe.exec(ocrText)) !== null) {
    fileNames.push(`${match[1]}.${match[2]}`.toLowerCase());
    fileStems.push(match[1].toLowerCase());
  }

  const identifiers = new Set<string>();
  const wordRe = /\b[A-Za-z_][A-Za-z0-9_]{2,35}\b/g;
  while ((match = wordRe.exec(ocrText)) !== null) {
    const w = match[0].toLowerCase();
    if (!STOP_WORDS.has(w) && w.length >= 3) {
      identifiers.add(w);
    }
  }

  return {
    quotedPhrases: Array.from(new Set(quotedPhrases)),
    fileNames: Array.from(new Set(fileNames)),
    fileStems: Array.from(new Set(fileStems)),
    identifiers: Array.from(identifiers),
    groupNumber: extractGroupNumber(fileName) ?? extractGroupNumber(ocrText),
    filenameStem: cleanFilenameStem(fileName),
    captureTimestampMs: extractFilenameTimestamp(fileName),
  };
}

export interface PairScore {
  score: number;
  reason: string;
}

export function scoreCodeOutputPair(
  codeItem: PracticalItem,
  outputItem: PracticalItem
): PairScore {
  const cTok = extractMatchingTokens(codeItem.ocrText ?? '', codeItem.fileName);
  const oTok = extractMatchingTokens(outputItem.ocrText ?? '', outputItem.fileName);

  const outputLower = (outputItem.ocrText ?? '').toLowerCase();
  const outputNormalized = outputLower.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ');
  const codeLower = (codeItem.ocrText ?? '').toLowerCase();

  let score = 0;
  const reasons: string[] = [];

  // 1. Explicit group numbers (Q1 <-> Q1, Exp 2 <-> Exp 2)
  if (cTok.groupNumber !== undefined && oTok.groupNumber !== undefined) {
    if (cTok.groupNumber === oTok.groupNumber) {
      score += 45;
      reasons.push(`both tagged #${cTok.groupNumber}`);
    } else {
      score -= 35; // strong mismatch penalty
    }
  }

  // 2. Filename stem overlap (e.g. quicksort_code.png <-> quicksort_out.png)
  if (cTok.filenameStem && oTok.filenameStem && cTok.filenameStem.length >= 2) {
    if (cTok.filenameStem === oTok.filenameStem) {
      score += 36;
      reasons.push(`matching name "${cTok.filenameStem}"`);
    } else if (
      cTok.filenameStem.includes(oTok.filenameStem) ||
      oTok.filenameStem.includes(cTok.filenameStem)
    ) {
      score += 22;
      reasons.push(`similar filename "${cTok.filenameStem}"`);
    }
  }

  // 3. Quoted print/prompt phrases from Code appearing verbatim in Output OCR
  let matchedPhrases = 0;
  for (const phrase of cTok.quotedPhrases) {
    if (outputNormalized.includes(phrase)) {
      score += Math.min(28, 10 + phrase.length * 0.8);
      matchedPhrases++;
      if (reasons.length < 2) reasons.push(`shared text "${phrase}"`);
    } else {
      // Partial word overlap for multi-word print strings (e.g. OCR slightly clipped)
      const words = phrase.split(' ').filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
      if (words.length >= 2) {
        const hits = words.filter((w) => outputNormalized.includes(w)).length;
        if (hits >= Math.ceil(words.length * 0.6)) {
          score += 12;
          matchedPhrases++;
          if (reasons.length < 2) reasons.push(`shared phrase "${words.slice(0, 2).join(' ')}"`);
        }
      }
    }
  }

  // 4. Script filename / command invocation overlap (quicksort.py in code tab & `python quicksort.py` in terminal)
  for (const fn of cTok.fileNames) {
    if (outputLower.includes(fn)) {
      score += 30;
      reasons.push(`command/file ${fn}`);
    }
  }
  for (const stem of cTok.fileStems) {
    if (stem.length >= 3 && oTok.identifiers.includes(stem)) {
      score += 16;
      if (!reasons.some((r) => r.includes(stem))) reasons.push(`program "${stem}"`);
    }
  }

  // 5. Meaningful identifier overlap (function/class/domain words)
  const oIdSet = new Set(oTok.identifiers);
  const sharedIds = cTok.identifiers.filter((id) => id.length >= 4 && oIdSet.has(id));
  if (sharedIds.length > 0 && matchedPhrases === 0) {
    score += Math.min(18, sharedIds.length * 6);
    if (reasons.length < 2) reasons.push(`shared term "${sharedIds[0]}"`);
  }

  // Also check if output references an identifier present in code comments/strings
  for (const fn of oTok.fileNames) {
    if (codeLower.includes(fn)) {
      score += 24;
      if (!reasons.some((r) => r.includes(fn))) reasons.push(`file ${fn}`);
    }
  }

  // 6. Timestamp proximity tie-breaker (when OS timestamps are present, within 5 minutes)
  if (cTok.captureTimestampMs && oTok.captureTimestampMs) {
    const diffSec = Math.abs(oTok.captureTimestampMs - cTok.captureTimestampMs) / 1000;
    if (diffSec <= 180) {
      score += Math.max(1, Math.round(8 * (1 - diffSec / 180)));
      if (reasons.length === 0) reasons.push('captured moments apart');
    }
  }

  return {
    score,
    reason: reasons.slice(0, 2).join(' • ') || 'sequence order',
  };
}

function prettifyIdentifier(raw: string): string {
  const spaced = raw
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!spaced) return '';
  return spaced.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function suggestPracticalName(items: PracticalItem[], fallbackNumber: number): string {
  for (const item of items) {
    const ocr = item.ocrText ?? '';

    // 1. Explicit Aim / Experiment / Program title in OCR
    const explicit = ocr.match(
      /(?:aim|title|program|experiment|practical)\s*[:\-]\s*([^\n]{3,55})/i
    );
    if (explicit?.[1]) {
      const clean = explicit[1].trim().replace(/^[#\/*\s]+/, '');
      if (clean.length >= 3) return clean;
    }

    // 2. Comment title on top line of code (e.g. # Quick Sort Implementation or // Binary Search Tree)
    const commentMatch = ocr.match(/^[ \t]*(?:#|\/\/|\/\*)[ \t]*([A-Za-z][A-Za-z0-9 \t\-&]{3,45})/m);
    if (commentMatch?.[1]) {
      const candidate = commentMatch[1].trim();
      if (!/^include\b/i.test(candidate) && candidate.split(/\s+/).length <= 7) {
        return candidate;
      }
    }

    // 3. Script filename in OCR (e.g., quicksort.py -> Quicksort)
    const tok = extractMatchingTokens(ocr, item.fileName);
    if (tok.fileStems.length > 0) {
      const nice = prettifyIdentifier(tok.fileStems[0]);
      if (nice.length >= 3 && !/^(Main|Index|App|Test|Temp|Untitled)$/i.test(nice)) {
        return nice;
      }
    }

    // 4. Clean filename stem (e.g. binary_search_code.png -> Binary Search)
    if (tok.filenameStem && tok.filenameStem.length >= 3) {
      const nice = prettifyIdentifier(tok.filenameStem);
      if (nice && !/^\d+$/.test(nice) && !/^Image\s*\d*$/i.test(nice)) {
        return nice;
      }
    }
  }

  return `Practical ${fallbackNumber}`;
}

function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

export interface AutoSortOutput {
  items: PracticalItem[];
  sections: PracticalSection[];
  summary: string;
}

export function autoMatchAndSort(
  rawItems: PracticalItem[],
  existingSections: PracticalSection[],
  mode: SortMode,
  startingPracticalNumber = 1
): AutoSortOutput {
  if (rawItems.length === 0) {
    return { items: [], sections: [], summary: 'No screenshots to sort.' };
  }

  // Keep user-edited custom titles/aims if sections already have meaningful names
  const existingByNumber = new Map<number, PracticalSection>();
  for (const sec of existingSections) {
    existingByNumber.set(sec.number, sec);
  }

  if (mode === 'code-then-output') {
    const sorted = [...rawItems].sort((a, b) => {
      const kindDiff = KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
      if (kindDiff !== 0) return kindDiff;
      const gA = a.detectedGroupNumber ?? 999;
      const gB = b.detectedGroupNumber ?? 999;
      if (gA !== gB) return gA - gB;
      return naturalCompare(a.fileName, b.fileName) || a.addedAt - b.addedAt;
    });

    const secCode: PracticalSection = {
      id: 'sec-all-code',
      number: startingPracticalNumber,
      name: 'Source Code',
      aim: '',
      theoryText: '',
      conclusion: '',
    };
    const secOut: PracticalSection = {
      id: 'sec-all-output',
      number: startingPracticalNumber + 1,
      name: 'Program Outputs',
      aim: '',
      theoryText: '',
      conclusion: '',
    };

    const usedSections: PracticalSection[] = [];
    const mappedItems = sorted.map((item) => {
      const sec = item.kind === 'code' ? secCode : secOut;
      if (!usedSections.includes(sec)) usedSections.push(sec);
      return { ...item, sectionId: sec.id };
    });

    const renumbered = usedSections.map((s, idx) => ({
      ...s,
      number: startingPracticalNumber + idx,
    }));
    return {
      items: mappedItems,
      sections: renumbered,
      summary: `Grouped ${mappedItems.length} screenshots into Code first, then Outputs.`,
    };
  }

  if (mode === 'chronological') {
    const sorted = [...rawItems].sort((a, b) => {
      const tA = extractFilenameTimestamp(a.fileName) ?? a.addedAt;
      const tB = extractFilenameTimestamp(b.fileName) ?? b.addedAt;
      if (tA !== tB) return tA - tB;
      const fnDiff = naturalCompare(a.fileName, b.fileName);
      if (fnDiff !== 0) return fnDiff;
      return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
    });

    // Pair sequential Code -> Output into Practicals in chronological order
    return buildSequentialGroups(
      sorted,
      existingByNumber,
      'chronological order',
      startingPracticalNumber
    );
  }

  // Default mode: 'pair-by-section' — Intelligent Code <-> Output Pair Matching
  const codes = rawItems.filter((i) => i.kind === 'code');
  const outputs = rawItems.filter((i) => i.kind === 'output');

  // If no codes or no outputs, group by detectedGroupNumber or single practicals
  if (codes.length === 0 || outputs.length === 0) {
    const sorted = [...rawItems].sort((a, b) => {
      const gA = a.detectedGroupNumber ?? 999;
      const gB = b.detectedGroupNumber ?? 999;
      if (gA !== gB) return gA - gB;
      return KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || naturalCompare(a.fileName, b.fileName);
    });
    return buildByGroupOrSingle(sorted, existingByNumber, startingPracticalNumber);
  }

  // Cluster multi-part Code screenshots belonging to the same program/group
  // (e.g., pr32.cpp lines 1-28 and pr32.cpp lines 17-44)
  const codeClusters: PracticalItem[][] = [];
  const clusterByKey = new Map<string, number>();

  for (const c of codes) {
    const tok = extractMatchingTokens(c.ocrText ?? '', c.fileName);
    const key =
      c.detectedGroupNumber !== undefined
        ? `grp:${c.detectedGroupNumber}`
        : tok.fileNames[0]
          ? `fn:${tok.fileNames[0]}`
          : '';

    if (key && clusterByKey.has(key)) {
      codeClusters[clusterByKey.get(key)!].push(c);
    } else {
      const idx = codeClusters.length;
      codeClusters.push([c]);
      if (key) clusterByKey.set(key, idx);
    }
  }

  // Sort parts inside each multi-screenshot code cluster by first visible line number or timestamp
  for (const cluster of codeClusters) {
    cluster.sort((a, b) => {
      const lineA = extractFirstLineNumber(a.ocrText);
      const lineB = extractFirstLineNumber(b.ocrText);
      if (lineA !== undefined && lineB !== undefined && lineA !== lineB) {
        return lineA - lineB;
      }
      return a.addedAt - b.addedAt || naturalCompare(a.fileName, b.fileName);
    });
  }

  // Compute pairwise affinity scores between each Code Cluster and Output item
  interface CandidateEdge {
    clusterIdx: number;
    outputIdx: number;
    score: number;
    reason: string;
  }

  const edges: CandidateEdge[] = [];
  for (let c = 0; c < codeClusters.length; c++) {
    // Merge OCR text across cluster parts for stronger matching
    const mergedCode: PracticalItem =
      codeClusters[c].length === 1
        ? codeClusters[c][0]
        : {
            ...codeClusters[c][0],
            ocrText: codeClusters[c].map((p) => p.ocrText ?? '').join('\n'),
          };
    for (let o = 0; o < outputs.length; o++) {
      const { score, reason } = scoreCodeOutputPair(mergedCode, outputs[o]);
      edges.push({ clusterIdx: c, outputIdx: o, score, reason });
    }
  }

  edges.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return Math.abs(a.clusterIdx - a.outputIdx) - Math.abs(b.clusterIdx - b.outputIdx);
  });

  const clusterToOutputs = new Map<
    number,
    Array<{ outputIdx: number; reason: string; score: number }>
  >();
  const matchedClusters = new Set<number>();
  const matchedOutputs = new Set<number>();

  for (const edge of edges) {
    if (matchedClusters.has(edge.clusterIdx) || matchedOutputs.has(edge.outputIdx)) continue;
    if (edge.score < -10) continue;
    matchedClusters.add(edge.clusterIdx);
    matchedOutputs.add(edge.outputIdx);
    clusterToOutputs.set(edge.clusterIdx, [
      { outputIdx: edge.outputIdx, reason: edge.reason, score: edge.score },
    ]);
  }

  for (let o = 0; o < outputs.length; o++) {
    if (matchedOutputs.has(o)) continue;
    const bestForOut = edges.find((e) => e.outputIdx === o && e.score >= 8);
    if (bestForOut) {
      matchedOutputs.add(o);
      const list = clusterToOutputs.get(bestForOut.clusterIdx) ?? [];
      list.push({ outputIdx: o, reason: bestForOut.reason, score: bestForOut.score });
      clusterToOutputs.set(bestForOut.clusterIdx, list);
    }
  }

  const clusterIndicesSorted = codeClusters
    .map((_, idx) => idx)
    .sort((a, b) => {
      const gA = codeClusters[a][0].detectedGroupNumber ?? 999;
      const gB = codeClusters[b][0].detectedGroupNumber ?? 999;
      if (gA !== gB) return gA - gB;
      return (
        codeClusters[a][0].addedAt - codeClusters[b][0].addedAt ||
        naturalCompare(codeClusters[a][0].fileName, codeClusters[b][0].fileName)
      );
    });

  const sections: PracticalSection[] = [];
  const finalItems: PracticalItem[] = [];
  let matchedCount = 0;

  clusterIndicesSorted.forEach((cIdx, pos) => {
    const clusterCodes = codeClusters[cIdx];
    const leadCode = clusterCodes[0];
    const pairedOuts = clusterToOutputs.get(cIdx) ?? [];
    const groupItems: PracticalItem[] = [...clusterCodes];
    for (const po of pairedOuts) {
      groupItems.push(outputs[po.outputIdx]);
    }

    const secNumber =
      leadCode.detectedGroupNumber ?? startingPracticalNumber + pos;
    const secId = `sec-${secNumber}-${leadCode.id.slice(0, 6)}`;
    const prevSec = existingByNumber.get(secNumber);
    const autoName = suggestPracticalName(groupItems, secNumber);
    const keepPrevName =
      prevSec &&
      prevSec.name &&
      !/^Practical\s+\d+$/i.test(prevSec.name) &&
      prevSec.id === leadCode.sectionId;

    const matchReason =
      pairedOuts.length > 0
        ? pairedOuts.map((p) => p.reason).filter(Boolean).join(', ')
        : undefined;

    if (pairedOuts.length > 0) matchedCount++;

    sections.push({
      id: secId,
      number: secNumber,
      name: keepPrevName ? prevSec.name : autoName,
      aim: prevSec?.id === leadCode.sectionId ? prevSec.aim : '',
      theoryText: prevSec?.id === leadCode.sectionId ? prevSec.theoryText : '',
      conclusion: prevSec?.id === leadCode.sectionId ? prevSec.conclusion : '',
      matchReason,
    });

    groupItems.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
    for (const it of groupItems) {
      finalItems.push({ ...it, sectionId: secId });
    }
  });

  const leftoverItems = outputs.filter((_, idx) => !matchedOutputs.has(idx));

  for (const extra of leftoverItems) {
    const secNumber =
      extra.detectedGroupNumber ??
      (sections.length > 0
        ? Math.max(...sections.map((s) => s.number)) + 1
        : startingPracticalNumber);
    const secId = `sec-${secNumber}-${extra.id.slice(0, 6)}`;
    sections.push({
      id: secId,
      number: secNumber,
      name: suggestPracticalName([extra], secNumber),
      aim: '',
      theoryText: '',
      conclusion: '',
    });
    finalItems.push({ ...extra, sectionId: secId });
  }

  return {
    items: finalItems,
    sections,
    summary: `Matched ${matchedCount} Code → Output pair${matchedCount === 1 ? '' : 's'} across ${sections.length} Practical${sections.length === 1 ? '' : 's'}.`,
  };
}

function extractFirstLineNumber(ocrText?: string): number | undefined {
  if (!ocrText) return undefined;
  const match = ocrText.match(/^\s*(\d{1,4})\s+[#a-zA-Z/{}]/m);
  if (match?.[1]) {
    const n = parseInt(match[1], 10);
    if (n >= 1 && n <= 2000) return n;
  }
  return undefined;
}

function buildSequentialGroups(
  sorted: PracticalItem[],
  existingByNumber: Map<number, PracticalSection>,
  label: string,
  startingPracticalNumber = 1
): AutoSortOutput {
  const groups: PracticalItem[][] = [];
  let current: PracticalItem[] = [];

  for (const item of sorted) {
    const hasOutput = current.some((i) => i.kind === 'output');
    if (item.kind === 'code' && hasOutput) {
      groups.push(current);
      current = [item];
    } else {
      current.push(item);
    }
  }
  if (current.length > 0) groups.push(current);

  const sections: PracticalSection[] = [];
  const finalItems: PracticalItem[] = [];

  groups.forEach((grp, idx) => {
    const num = grp[0].detectedGroupNumber ?? startingPracticalNumber + idx;
    const secId = `sec-${num}-${grp[0].id.slice(0, 6)}`;
    const prev = existingByNumber.get(num);
    grp.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
    sections.push({
      id: secId,
      number: num,
      name: prev?.name || suggestPracticalName(grp, num),
      aim: prev?.aim || '',
      theoryText: prev?.theoryText || '',
      conclusion: prev?.conclusion || '',
    });
    for (const item of grp) {
      finalItems.push({ ...item, sectionId: secId });
    }
  });

  return {
    items: finalItems,
    sections,
    summary: `Sorted ${finalItems.length} screenshots by ${label} into ${sections.length} Practicals.`,
  };
}

function buildByGroupOrSingle(
  sorted: PracticalItem[],
  existingByNumber: Map<number, PracticalSection>,
  startingPracticalNumber = 1
): AutoSortOutput {
  const groupsMap = new Map<number, PracticalItem[]>();
  const ungrouped: PracticalItem[] = [];

  for (const item of sorted) {
    if (item.detectedGroupNumber !== undefined) {
      const list = groupsMap.get(item.detectedGroupNumber) ?? [];
      list.push(item);
      groupsMap.set(item.detectedGroupNumber, list);
    } else {
      ungrouped.push(item);
    }
  }

  const orderedEntries: Array<{ num?: number; items: PracticalItem[] }> = Array.from(
    groupsMap.entries()
  )
    .sort((a, b) => a[0] - b[0])
    .map(([num, items]) => ({ num, items }));

  if (ungrouped.length > 0) {
    orderedEntries.push({ items: ungrouped });
  }

  const sections: PracticalSection[] = [];
  const finalItems: PracticalItem[] = [];

  orderedEntries.forEach((entry, idx) => {
    const num = entry.num ?? startingPracticalNumber + idx;
    const grp = entry.items;
    const secId = `sec-${num}-${grp[0].id.slice(0, 6)}`;
    const prev = existingByNumber.get(num);
    grp.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
    sections.push({
      id: secId,
      number: num,
      name: prev?.name || suggestPracticalName(grp, num),
      aim: prev?.aim || '',
      theoryText: prev?.theoryText || '',
      conclusion: prev?.conclusion || '',
    });
    for (const item of grp) {
      finalItems.push({ ...item, sectionId: secId });
    }
  });

  return {
    items: finalItems,
    sections,
    summary: `Organized ${finalItems.length} screenshots into ${sections.length} Practical${sections.length === 1 ? '' : 's'}.`,
  };
}
