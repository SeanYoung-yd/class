import type { DB } from '@/types/domain';

export const TEACHING_NOW = '2026-12-09T08:30:00+08:00';

/** 全系统唯一的教学日历时间；旧数据缺少 teachingNow 时回退到基线。 */
export function getTeachingNow(db: DB): string {
  return db.meta.teachingNow || TEACHING_NOW;
}

export function formatTeachingTime(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('zh-CN', {
      timeZone: 'Asia/Shanghai', hour12: false,
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    }).replace(/\//g, '-');
  } catch { return iso; }
}

export function formatTeachingClock(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleTimeString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false, hour: '2-digit', minute: '2-digit' });
  } catch { return iso; }
}

export function formatTeachingDate(iso?: string | null): string {
  if (!iso) return '—';
  try {
    const parts = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(iso));
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')}`;
  } catch { return iso; }
}

export function examWindowOpen(exam: { startAt: string; endAt: string; codeExpiresAt: string }, nowIso: string): boolean {
  const now = new Date(nowIso).getTime();
  return now >= new Date(exam.startAt).getTime() && now <= new Date(exam.endAt).getTime() && now <= new Date(exam.codeExpiresAt).getTime();
}
