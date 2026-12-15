export type ShotKind = 'code' | 'output';

export type SortMode = 'pair-by-section' | 'code-then-output' | 'chronological';

export type PageSize = 'a4' | 'letter';

export type HeaderStyle = 'compact-header' | 'cover-page' | 'minimal';

export type FitMode = 'auto-pair' | 'one-per-page' | 'continuous';

export type CompressionPreset = 'high' | 'balanced-5mb' | 'portal-2mb';

export type DocumentTheme = 'classic-academic' | 'modern-cards';

export type OcrStatus = 'idle' | 'scanning' | 'done' | 'skipped';

export interface PracticalItem {
  id: string;
  dataUrl: string;
  originalDataUrl: string;
  width: number;
  height: number;
  fileName: string;
  addedAt: number;
  kind: ShotKind;
  confidence: number;
  detectionReason: string;
  sectionId: string;
  detectedGroupNumber?: number;
  caption: string;
  ocrText?: string;
  ocrStatus: OcrStatus;
  rotation: 0 | 90 | 180 | 270;
  /** Visual fingerprint computed from canvas (0 = very dark, 1 = very bright) */
  avgLuminance?: number;
  /** Distinct saturated hue count from canvas analysis */
  hueDiversity?: number;
}

export interface PracticalSection {
  id: string;
  number: number;
  name: string;
  aim: string;
  theoryText: string;
  conclusion: string;
  matchReason?: string;
}

export interface SubmissionMeta {
  collegeName: string;
  department: string;
  subjectName: string;
  subjectCode: string;
  semester: string;
  assignmentTitle: string;
  studentName: string;
  enrollmentNumber: string;
  rollNumber: string;
  classBatch: string;
  facultyName: string;
  submissionDate: string;
}

export interface LayoutSettings {
  pageSize: PageSize;
  theme: DocumentTheme;
  headerStyle: HeaderStyle;
  fitMode: FitMode;
  sortMode: SortMode;
  compression: CompressionPreset;
  startingPracticalNumber: number;
  showBadges: boolean;
  showFileNames: boolean;
  showPageNumbers: boolean;
  accentColor: string;
  smartOcrEnabled: boolean;
}

export interface PageDims {
  widthMm: number;
  heightMm: number;
  marginX: number;
  marginTop: number;
  marginBottom: number;
  contentWidthMm: number;
  contentHeightMm: number;
}

export type PlannedBlock =
  | {
      type: 'header-block';
      yMm: number;
      heightMm: number;
      style: 'compact-header' | 'minimal';
    }
  | {
      type: 'section-banner';
      yMm: number;
      heightMm: number;
      section: PracticalSection;
      continued?: boolean;
      aimLines?: string[];
    }
  | {
      type: 'group-heading';
      yMm: number;
      heightMm: number;
      kind: ShotKind;
    }
  | {
      type: 'text-body';
      yMm: number;
      heightMm: number;
      lines: string[];
    }
  | {
      type: 'screenshot';
      yMm: number;
      heightMm: number;
      item: PracticalItem;
      imgXMm: number;
      imgYMm: number;
      imgWidthMm: number;
      imgHeightMm: number;
      badgeHeightMm: number;
      captionHeightMm: number;
    }
  | {
      type: 'section-conclusion';
      yMm: number;
      heightMm: number;
      text: string;
    };

export interface PlannedPage {
  pageNumber: number;
  totalPages: number;
  isCoverPage: boolean;
  blocks: PlannedBlock[];
  sectionsOnCover?: PracticalSection[];
}

export interface ExportResult {
  blob: Blob;
  fileName: string;
  sizeBytes: number;
  pageCount: number;
  compressionApplied: string;
}
