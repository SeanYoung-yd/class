import type { ApiErrorShape } from '@/types/domain';
import { ERROR_LABELS } from './contracts';

export class ApiError extends Error {
  status: number; code: string; details?: unknown; traceId: string;
  constructor(input: ApiErrorShape) {
    super(input.message || ERROR_LABELS[input.code] || input.code);
    this.name = 'ApiError'; this.status = input.status; this.code = input.code; this.details = input.details; this.traceId = input.traceId;
  }
  get label() { return ERROR_LABELS[this.code] ?? this.message; }
}
export function isApiError(e: unknown): e is ApiError { return e instanceof ApiError; }
export function toMessage(e: unknown) {
  if (isApiError(e)) return e.message || e.label;
  return e instanceof Error ? e.message : '操作失败，请重试';
}
