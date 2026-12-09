import type { ApiErrorShape } from '@/types/domain';
import { getSession, clearSession } from './session';
import { mockRequest } from '@/mock/router';
import { ApiError } from './errors';

const MODE = (import.meta.env.VITE_API_MODE as string) || 'mock';
const BASE = (import.meta.env.VITE_API_BASE as string) || '/api';
const TRACE = () => `trace-${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 8)}`;
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface RequestOptions { query?: Record<string, unknown>; signal?: AbortSignal; idempotencyKey?: string; timeoutMs?: number }
export async function request<T>(method: string, path: string, body?: unknown, options: RequestOptions = {}): Promise<T> {
  if (MODE === 'mock') {
    const wait = Number(new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('__delay') ?? 220);
    await delay(Number.isFinite(wait) ? Math.min(800, Math.max(0, wait)) : 220);
    const result = await mockRequest(method, path, body, options.query ?? {}, getSession(), options.idempotencyKey);
    if (result && typeof result === 'object' && 'error' in (result as object)) {
      const err = (result as { error: ApiErrorShape }).error;
      if (err.status === 401 && path !== '/auth/login') {
        clearSession();
        window.dispatchEvent(new Event('educourse:logout'));
        const redirect = encodeURIComponent(window.location.hash.replace(/^#/, '') || '/courses');
        window.location.hash = `#/login?redirect=${redirect}`;
      }
      throw new ApiError(err);
    }
    return (result as { data: T }).data;
  }
  const qs = new URLSearchParams();
  Object.entries(options.query ?? {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') qs.set(k, String(v)); });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
  try {
    const res = await fetch(`${BASE}${path}${qs.toString() ? `?${qs.toString()}` : ''}`, {
      method, credentials: 'include', signal: options.signal ?? controller.signal,
      headers: { 'Content-Type': 'application/json', ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      const err = (json as { error?: ApiErrorShape })?.error;
      throw new ApiError(err ?? { status: res.status, code: res.status === 401 ? 'AUTH_REQUIRED' : 'INTERNAL_ERROR', message: `请求失败（${res.status}）`, traceId: TRACE() });
    }
    return (json as { data: T }).data;
  } finally { clearTimeout(timer); }
}
export const httpMode = MODE;
