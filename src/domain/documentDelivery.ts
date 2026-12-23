import type { LiteraturePage } from '@/types/domain';

export const DOCUMENT_DELIVERY_METHODS = { email: '电子邮件', course: '课程通知' } as const;

export interface RecommendedReading {
  id: string;
  title: string;
  pages: LiteraturePage[];
  kind: 'handout' | 'paper' | 'journal';
  source: string;
  sourceUrl?: string;
  preview: boolean;
}

export type DocumentDeliveryMethod = keyof typeof DOCUMENT_DELIVERY_METHODS;

export interface DocumentDelivery {
  literatureId: string;
  studentId: string;
  method: DocumentDeliveryMethod;
  email: string;
}

export interface DocumentDeliveryReceipt {
  id: string;
  literatureId: string;
  method: DocumentDeliveryMethod;
  receivedAt: string;
  status: 'received';
}

export const LITERATURE_DELIVERY_STATUS = { pending: '已提交', searching: '馆际检索中', sent: '已发送', rejected: '已拒绝' } as const;
export type LiteratureDeliveryStatus = keyof typeof LITERATURE_DELIVERY_STATUS;
export type LiteraturePageRange = { firstPage: number; lastPage: number };

export interface LiteratureDeliveryRequest extends LiteraturePageRange {
  id: string;
  literatureId: string;
  literatureName: string;
  requesterName: string;
  email: string;
  purpose: string;
  status: LiteratureDeliveryStatus;
  requestedAt: string;
  searchStartedAt?: string | null;
  processedAt: string | null;
  sample?: true;
}

export interface StoredLiteratureDelivery extends LiteratureDeliveryRequest {
  ownerId: string;
  operationId?: string;
}

export function readDeliveryPageRange(value: string, pageCount: number): LiteraturePageRange | null {
  if (!Number.isSafeInteger(pageCount) || pageCount < 1) return null;
  const input = value.trim();
  if (!input || input === `全部 ${pageCount} 页`) return { firstPage: 1, lastPage: pageCount };
  const match = /^(\d+)\s*(?:[-–—~～至]\s*(\d+))?$/.exec(input);
  if (!match) return null;
  const firstPage = Number(match[1]);
  const lastPage = Number(match[2] ?? match[1]);
  return firstPage >= 1 && firstPage <= lastPage && lastPage <= pageCount ? { firstPage, lastPage } : null;
}

export function validDeliveryEmail(value: string) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
