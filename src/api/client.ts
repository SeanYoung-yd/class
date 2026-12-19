import type { ApiErrorShape } from '@/types/domain';
import { getSession, clearSession } from './session';
import { mockRequest } from '@/mock/router';
import { ApiError } from './errors';

const MODE = (typeof document !== 'undefined' ? document.querySelector('meta[name="educourse-api"]')?.getAttribute('content') : null)
  || (import.meta.env.VITE_API_MODE as string) || 'mock';
const BASE = (import.meta.env.VITE_API_BASE as string) || '/api';
const TRACE = () => `trace-${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 8)}`;
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

function expireSession(path: string, requestSession: ReturnType<typeof getSession>) {
  const currentSession = getSession();
  if (path === '/auth/login' || !requestSession || !currentSession ||
      currentSession.userId !== requestSession.userId || currentSession.token !== requestSession.token) return;
  const target = window.location.hash.replace(/^#/, '') || '/courses';
  clearSession();
  window.dispatchEvent(new Event('educourse:logout'));
  if (!/^\/login(?:[/?]|$)/.test(target)) window.location.hash = `#/login?redirect=${encodeURIComponent(target)}`;
}

export interface RequestOptions { query?: Record<string, unknown>; signal?: AbortSignal; idempotencyKey?: string; timeoutMs?: number }
export async function request<T>(method: string, path: string, body?: unknown, options: RequestOptions = {}): Promise<T> {
  if (MODE === 'mock') {
    const wait = Number(new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('__delay') ?? 220);
    await delay(Number.isFinite(wait) ? Math.min(800, Math.max(0, wait)) : 220);
    const session = getSession();
    const result = await mockRequest(method, path, body, options.query ?? {}, session, options.idempotencyKey);
    if (result && typeof result === 'object' && 'error' in (result as object)) {
      const err = (result as { error: ApiErrorShape }).error;
      if (err.status === 401) expireSession(path, session);
      throw new ApiError(err);
    }
    return (result as { data: T }).data;
  }
  const qs = new URLSearchParams();
  Object.entries(options.query ?? {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') qs.set(k, String(v)); });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
  const session = getSession();
  const token = session?.token;
  try {
    const res = await fetch(`${BASE}${path}${qs.toString() ? `?${qs.toString()}` : ''}`, {
      method, credentials: 'include', signal: options.signal ?? controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {})
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      if (res.status === 401) expireSession(path, session);
      const err = (json as { error?: ApiErrorShape })?.error;
      throw new ApiError(err ?? { status: res.status, code: res.status === 401 ? 'AUTH_REQUIRED' : 'INTERNAL_ERROR', message: `请求失败（${res.status}）`, traceId: TRACE() });
    }
    return (json as { data: T }).data;
  } finally { clearTimeout(timer); }
}
export const httpMode = MODE;
