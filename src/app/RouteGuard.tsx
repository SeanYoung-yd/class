import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useSession } from './session';
import { Forbidden } from './StatusPages';
import { roleLabel } from '@/data/labels';

export function RequireAuth({ children }: { children: ReactNode }) {
  const user = useSession((s) => s.user);
  const loc = useLocation();
  if (!user) {
    const target = loc.pathname + loc.search;
    const safe = target.startsWith('/login') ? '/courses' : target;
    return <Navigate to={`/login?redirect=${encodeURIComponent(safe)}`} replace />;
  }
  return <>{children}</>;
}
export function RoleGate({ roles, children }: { roles?: string[]; children: ReactNode }) {
  const user = useSession((s) => s.user);
  if (!roles || !user) return <>{children}</>;
  if (!roles.includes(user.role)) {
    const teacherOnly = roles.every((role) => role === 'teacher' || role === 'maintenance');
    return <Forbidden teacherOnly={teacherOnly} required={roles.map((role) => roleLabel(role)).join(' / ')} />;
  }
  return <>{children}</>;
}
