import type { Assignment, DedupHit, DedupReport } from '@/types/domain';

export const LIB_LABEL: Record<string, string> = { ALL: '全部全文库', BOOK: '图书全文库', NON_BOOK: '非图书全文库', LAW: '法律法规库', SELF: '自建库' };
export const SEAL_LABEL = '相似度检测专用章';
export const SEAL_OWNER = '智慧课程平台';

export type ReportEntry = { report: DedupReport; assignment: Assignment };

export const MIN_DETECTION_CHARACTERS = 50;
export const MAX_DETECTION_CHARACTERS = 10000;
export const MAX_SOURCE_CHARACTERS = 50000;

export function detectionCharacterCount(content: string) {
  return Array.from(content.trim()).length;
}

export type DedupDocumentKey = `assignment:${string}` | `source:${string}`;
export interface DedupDocumentOption {
  key: DedupDocumentKey;
  id: string;
  title: string;
  label: string;
}
export interface DedupDocument extends DedupDocumentOption {
  content: string;
}
export interface DedupComparison {
  left: DedupDocument;
  right: DedupDocument;
  overallRate: number;
  hits: DedupHit[];
  rightHits: DedupHit[];
}
