import { useCallback, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toMessage } from '@/api/errors';
import { useToast } from '@/components/ui';

export function useCid() {
  const { cid } = useParams();
  if (cid) return cid;
  const m = window.location.hash.match(/\/c\/([^/]+)/);
  return m?.[1] ?? 'COURSE-CSI-001';
}
export function useAsyncAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const run = useCallback(async <T,>(fn: () => Promise<T>, success?: string): Promise<T | null> => {
    setBusy(true); setError(null);
    try {
      const result = await fn();
      qc.invalidateQueries();
      if (success) toast.push('success', success);
      return result;
    } catch (e) {
      const msg = toMessage(e); setError(msg); toast.push('error', msg); return null;
    } finally { setBusy(false); }
  }, [qc, toast]);
  return { run, busy, error, setError };
}
export function fmtDate(v?: string | null) {
  if (!v) return '—';
  try { return new Date(v).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch { return v; }
}
export function fmtDay(v?: string | null) {
  if (!v) return '—';
  try { return new Date(v).toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' }); } catch { return v; }
}
export function pct(v: number, digits = 1) { return `${(v * 100).toFixed(digits)}%`; }
export function go(path: string) { window.location.hash = path.startsWith('#') ? path : `#${path}`; }
export function usePreview() {
  const h = window.location.hash;
  return h.includes('preview=1');
}
