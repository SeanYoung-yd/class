import type { SessionUser } from '@/types/domain';

const KEY = 'educourse.demo.session.v1';
export function getSession(): SessionUser | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as SessionUser;
    if (new Date(s.expiresAt).getTime() < Date.now()) { sessionStorage.removeItem(KEY); return null; }
    return s;
  } catch { return null; }
}
export function setSession(user: SessionUser) { sessionStorage.setItem(KEY, JSON.stringify(user)); }
export function clearSession() { sessionStorage.removeItem(KEY); }
export function isTeacher() { const s = getSession(); return s?.role === 'teacher' || s?.role === 'maintenance'; }
export function redirectPath() {
  const h = window.location.hash.replace(/^#/, '');
  return h || '/courses';
}
