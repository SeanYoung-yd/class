import type { ApiErrorShape, SessionUser } from '@/types/domain';
import { getDb } from '../db';

export interface Ctx {
  params: Record<string, string>;
  query: Record<string, unknown>;
  body: any;
  session: SessionUser | null;
  idempotencyKey?: string;
  clientIp?: string;
}
export class MockError extends Error {
  status: number; code: string; details?: unknown;
  constructor(status: number, code: string, message?: string, details?: unknown) { super(message ?? code); this.status = status; this.code = code; this.details = details; }
  toJSON(): ApiErrorShape { return { status: this.status, code: this.code, message: this.message, details: this.details, traceId: `mock-${Date.now().toString(36)}` }; }
}
export function ok<T>(data: T, meta?: Record<string, unknown>) { return meta ? { data, meta } : { data }; }
export function requireSession(ctx: Ctx): SessionUser {
  if (!ctx.session) throw new MockError(401, 'AUTH_REQUIRED', '请先登录');
  return ctx.session;
}
export function requireTeacher(ctx: Ctx): SessionUser {
  const s = requireSession(ctx);
  if (s.role !== 'teacher' && s.role !== 'maintenance') throw new MockError(403, 'FORBIDDEN', '当前角色无此操作权限，需要教师角色');
  return s;
}
export function operationRequestId(ctx: Ctx) {
  const id = ctx.idempotencyKey;
  if (id !== undefined && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    throw new MockError(422, 'VALIDATION_FAILED', '操作编号无效，请重试');
  }
  return id?.toLowerCase();
}
export function requireRole(ctx: Ctx, roles: string[]): SessionUser {
  const s = requireSession(ctx);
  if (!roles.includes(s.role)) throw new MockError(403, 'FORBIDDEN', '当前角色无此操作权限');
  return s;
}
export function requireMaintenance(ctx: Ctx): SessionUser {
  const s = requireSession(ctx);
  if (s.role !== 'maintenance') throw new MockError(403, 'FORBIDDEN', '需要本地维护模式');
  return s;
}
export function courseOf(ctx: Ctx) {
  const db = getDb();
  const cid = ctx.params.cid;
  const course = db.courses.find((c) => c.id === cid);
  if (!course) throw new MockError(404, 'NOT_FOUND', '课程不存在');
  const s = requireSession(ctx);
  if (!s.courseIds.includes(cid)) throw new MockError(404, 'NOT_FOUND', '课程不存在或无权访问');
  return { db, cid, course, session: s };
}
export function studentSelf(ctx: Ctx, sid: string) {
  const s = requireSession(ctx);
  if (s.role === 'student' && s.studentId !== sid) throw new MockError(404, 'NOT_FOUND', '对象不存在或无权访问');
  return s;
}
/**
 * 对象级课程归属校验：所有带 :cid 的详情/写接口必须先过此检查。
 * 不匹配时统一 404，避免课程壳等路径读取或写入其他课程的数据（AC-50）。
 */
export function courseObject<T extends { id: string; courseId?: string }>(items: T[], id: string, cid: string, notFound = '对象不存在'): T {
  const item = items.find((x) => x.id === id && x.courseId === cid);
  if (!item) throw new MockError(404, 'NOT_FOUND', notFound);
  return item;
}
export function assertCourse<T extends { courseId?: string }>(item: T | undefined, cid: string, notFound = '对象不存在'): T {
  if (!item || item.courseId !== cid) throw new MockError(404, 'NOT_FOUND', notFound);
  return item;
}
export function studentOrTeacher(ctx: Ctx, sid: string) {
  const s = requireSession(ctx);
  if (s.role === 'student' && s.studentId !== sid) throw new MockError(404, 'NOT_FOUND', '对象不存在或无权访问');
  if (s.role !== 'student' && s.role !== 'teacher' && s.role !== 'maintenance') throw new MockError(403, 'FORBIDDEN', '无权限');
  return s;
}
export function num(v: unknown, fallback = 0) { const n = Number(v); return Number.isFinite(n) ? n : fallback; }
export function paginate<T>(items: T[], query: Record<string, unknown>) {
  const page = Math.max(1, num(query.page, 1));
  const pageSize = Math.min(100, Math.max(1, num(query.pageSize, 20)));
  return { items: items.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: items.length };
}
export function todayLabel(iso: string) {
  return new Date(iso).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
}
export function randomCode(seed = 20261209) {
  let x = seed;
  return String(Array.from({ length: 6 }, () => { x = (x * 9301 + 49297) % 233280; return Math.floor((x / 233280) * 10); }).join(''));
}
export function svgData(label: string, sub = '课堂考勤记录', tone = '#1B4F8A') {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="320"><rect width="520" height="320" fill="#EEF3F9"/><rect x="18" y="18" width="484" height="284" rx="10" fill="#fff" stroke="${tone}" stroke-width="2"/><circle cx="100" cy="110" r="42" fill="${tone}" opacity=".16"/><path d="M72 110h56M100 82v56" stroke="${tone}" stroke-width="5"/><text x="164" y="104" font-family="sans-serif" font-size="22" fill="#1F2937">${label}</text><text x="164" y="138" font-family="sans-serif" font-size="14" fill="#5B6675">${sub}</text><text x="164" y="162" font-family="sans-serif" font-size="12" fill="#9AA4B2">智慧课程平台</text><rect x="164" y="186" width="250" height="42" rx="6" fill="#E8F1FB"/><text x="180" y="213" font-family="sans-serif" font-size="13" fill="#1B4F8A">课程数据 · 教学记录</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
