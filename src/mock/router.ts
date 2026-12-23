import type { Ctx } from './handlers/util';
import { MockError } from './handlers/util';
import { coreRoutes } from './handlers/core';
import { designRoutes } from './handlers/design';
import { contentRoutes } from './handlers/content';
import { assessmentRoutes } from './handlers/assessment';
import { peerRoutes } from './handlers/peer';
import { analyticsRoutes } from './handlers/analytics';
import { researchRoutes } from './handlers/research';
import { researchAgentRoutes } from './handlers/research-agent';
import { frontierRoutes } from './handlers/frontier';
import { learningPracticeRoutes } from './handlers/learning-practice';
import { adminRoutes } from './handlers/admin';
import { classroomRoutes } from './handlers/classroom';
import { liveRoutes } from './handlers/live';
import { modelRoutes } from './handlers/models';
import type { SessionUser } from '@/types/domain';

export { requirePersistentExamStorage } from './persistence';

export interface Route {
  method: string;
  pattern: string;
  handler: (ctx: Ctx) => unknown | Promise<unknown>;
}
export const routes: Route[] = [...coreRoutes, ...designRoutes, ...contentRoutes, ...modelRoutes, ...assessmentRoutes,
  ...peerRoutes, ...analyticsRoutes, ...researchRoutes, ...researchAgentRoutes, ...frontierRoutes, ...learningPracticeRoutes,
  ...adminRoutes, ...classroomRoutes, ...liveRoutes];

function match(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/').filter(Boolean);
  const s = path.split('/').filter(Boolean);
  if (p.length !== s.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i += 1) {
    if (p[i].startsWith(':')) params[p[i].slice(1)] = decodeURIComponent(s[i]);
    else if (p[i] !== s[i]) return null;
  }
  return params;
}
function normalizeQuery(query: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  Object.entries(query).forEach(([k, v]) => { out[k] = Array.isArray(v) ? v.join(',') : v; });
  return out;
}
export async function mockRequest(method: string, rawPath: string, body: unknown, query: Record<string, unknown>, session: SessionUser | null, idempotencyKey?: string, clientIp?: string) {
  const [path, qs] = rawPath.split('?');
  const q = { ...normalizeQuery(query), ...(qs ? Object.fromEntries(new URLSearchParams(qs)) : {}) };
  for (const route of routes) {
    if (route.method !== method.toUpperCase()) continue;
    const params = match(route.pattern, path);
    if (!params) continue;
    try {
      const result = await route.handler({ params, query: q, body, session, idempotencyKey, clientIp });
      return result;
    } catch (e) {
      if (e instanceof MockError) return { error: e.toJSON() };
      const err = e as Error;
      return { error: { status: 500, code: 'INTERNAL_ERROR', message: err.message || '课程数据层异常', traceId: `mock-${Date.now().toString(36)}` } };
    }
  }
  return { error: { status: 404, code: 'NOT_FOUND', message: `接口不存在：${method} ${path}`, traceId: `mock-${Date.now().toString(36)}` } };
}
