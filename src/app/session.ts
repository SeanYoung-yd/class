import { create } from 'zustand';
import type { SessionUser } from '@/types/domain';
import { getSession, setSession, clearSession } from '@/api/session';

interface SessionState {
  user: SessionUser | null;
  setUser: (u: SessionUser | null) => void;
  logout: () => void;
}
export const useSession = create<SessionState>((set) => ({
  user: getSession(),
  setUser: (u) => { if (u) setSession(u); set({ user: u }); },
  logout: () => { clearSession(); set({ user: null }); }
}));
export function currentSession() { return useSession.getState().user ?? getSession(); }
if (typeof window !== 'undefined') {
  window.addEventListener('educourse:logout', () => useSession.getState().logout());
}
