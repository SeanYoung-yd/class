import type { Route } from '../router';
import { exportStore } from '../persistence';
import { getDb, patchItem, patchMeta, createItem, getAudit, counts } from '../db';
import { ok, courseOf, requireTeacher, requireMaintenance, num, paginate, MockError } from './util';
import { SCORE_SHEET, CAPABILITY, NIS_ITEMS } from '@/data/capability';
import { reviewLabel } from '@/data/labels';

export const adminRoutes: Route[] = [
  { method: 'GET', pattern: '/admin/compliance/evidence', handler: (ctx) => {
    requireTeacher(ctx); const db = getDb();
    const provided = db.compliance.filter((c) => c.status === 'provided').length; const pending = db.compliance.filter((c) => c.status === 'pending').length;
    return ok({ items: db.compliance, completeness: provided / Math.max(1, provided + pending), provided, pending, note: '未取得证据的事项保持待补充，不记为已完成' });
  }},
  { method: 'PUT', pattern: '/admin/compliance/evidence/:code', handler: (ctx) => {
    requireMaintenance(ctx); const db = getDb(); const c = db.compliance.find((x) => x.code === ctx.params.code); if (!c) throw new MockError(404, 'NOT_FOUND', '证据项不存在');
    const status = String(ctx.body?.status ?? c.status); if (!['provided','pending','not_applicable'].includes(status)) throw new MockError(422, 'VALIDATION_FAILED', '状态不合法');
    if (status === 'provided' && !ctx.body?.evidencePath) throw new MockError(422, 'VALIDATION_FAILED', '标记为已提供时必须填写证据文件位置');
    return ok(patchItem('compliance', c.code, { status, evidencePath: ctx.body?.evidencePath ?? null, note: ctx.body?.note ?? c.note, updatedAt: new Date().toISOString() }, { actor: ctx.session?.userId ?? 'unknown', action: '登记合规证据', detail: c.code }));
  }},
  { method: 'GET', pattern: '/admin/tender-response', handler: (ctx) => {
    requireTeacher(ctx); const db = getDb();
    const groups = ['star','triangle','normal','demo'].map((tier) => ({ tier, count: db.tenderItems.filter((i) => i.tier === tier).length, items: db.tenderItems.filter((i) => i.tier === tier) }));
    return ok({ groups, summary: { star: 12, triangle: 19, normal: 9, feature: 14 }, caveat: '条款原文以采购文件为准；未提供原件的条款统一标注待核对', nis: NIS_ITEMS });
  }},
  { method: 'GET', pattern: '/admin/score-sheet', handler: (ctx) => {
    requireTeacher(ctx); const db = getDb(); const saved = (db.meta as any).scoreSheet ?? { scores: {}, reviewer: '', signedAt: null, deviceChecked: false };
    return ok({ saved, note: '现场核验记录在交付文档中维护；业务页面不展示内部评分表' });
  }},
  { method: 'POST', pattern: '/admin/score-sheet/sign', handler: (ctx) => {
    requireTeacher(ctx); const next = { scores: ctx.body?.scores ?? {}, reviewer: String(ctx.body?.reviewer ?? ''), signedAt: new Date().toISOString(), deviceChecked: !!ctx.body?.deviceChecked, note: '签名记录保存在本地，不作为采购人验收结论' };
    patchMeta({ scoreSheet: next }); return ok(next);
  }},
  { method: 'GET', pattern: '/admin/ai-generations', handler: (ctx) => {
    requireTeacher(ctx); const db = getDb(); const approved = db.aiGenerations.filter((a) => a.reviewStatus === 'approved').length;
    return ok({ items: db.aiGenerations, rate: approved / Math.max(1, db.aiGenerations.length), pending: db.aiGenerations.filter((a) => a.reviewStatus === 'pending').length });
  }},
  { method: 'POST', pattern: '/admin/ai-generations/:id/review', handler: (ctx) => {
    requireTeacher(ctx); const db = getDb(); const a = db.aiGenerations.find((x) => x.id === ctx.params.id); if (!a) throw new MockError(404, 'NOT_FOUND', 'AI 内容不存在');
    const status = String(ctx.body?.reviewStatus ?? 'approved'); if (!['approved','rejected','pending'].includes(status)) throw new MockError(422, 'VALIDATION_FAILED', '审核状态不合法');
    return ok(patchItem('aiGenerations', a.id, { reviewStatus: status, reviewer: ctx.session?.userId ?? 'T-01', reviewedAt: new Date().toISOString(), note: String(ctx.body?.note ?? a.note) }, { actor: ctx.session?.userId ?? 'unknown', action: 'AI 内容审核', detail: `${a.id} · ${reviewLabel(status)}` }));
  }},
  { method: 'GET', pattern: '/admin/integration', handler: (ctx) => {
    requireTeacher(ctx); const db = getDb();
    return ok({ sso: { mode: 'local', status: '本地账号', mappedUsers: 3, note: '统一身份认证尚未接入，可使用本地账号登录' }, academic: { status: (db.meta as any).academicSync?.status ?? '待对接', lastAt: (db.meta as any).academicSync?.lastAt ?? null, jobId: 'SYNC-001', conflicts: 0, note: '教务数据对接等待学校开放接口' }, fallback: '本地账号 / 保留上次成功快照' });
  }},
  { method: 'POST', pattern: '/admin/integration/academic-sync', handler: (ctx) => {
    requireMaintenance(ctx); const next = { status: 'succeeded', lastAt: new Date().toISOString(), mode: 'local' };
    patchMeta({ academicSync: next }); return ok({ ...next, jobId: 'SYNC-001', synced: 3, conflicts: 0, note: '本地数据同步完成；真实教务接口尚未连接' });
  }},
  { method: 'GET', pattern: '/admin/asset-specs', handler: (ctx) => {
    requireTeacher(ctx); const db = getDb();
    return ok({ items: db.assetSpecs, summary: { total: db.assetSpecs.length, valid: db.assetSpecs.filter((s) => s.specValid).length, invalid: db.assetSpecs.filter((s) => !s.specValid).length }, note: '规格检测由内容方提供素材与检测结果后更新' });
  }},
  { method: 'GET', pattern: '/admin/demo/settings', handler: (ctx) => {
    requireTeacher(ctx); const db = getDb();
    return ok({ settings: (db.meta as any).demoSettings ?? { aiMode: 'cached', recognition: 'algorithm', capture: 'camera', academicSearch: 'local', sso: 'local', maintenance: true, audit: true }, maintenance: ctx.session?.role === 'maintenance', counts: counts(), teachingNow: db.meta.teachingNow });
  }},
  { method: 'PUT', pattern: '/admin/demo/settings', handler: (ctx) => {
    requireTeacher(ctx); patchMeta({ demoSettings: ctx.body }); return ok({ settings: ctx.body, note: '平台设置保存在本地，不改变外部服务配置' });
  }},
  { method: 'GET', pattern: '/admin/audit', handler: (ctx) => { requireTeacher(ctx); return ok(paginate(getAudit(), ctx.query)); }},
  { method: 'GET', pattern: '/admin/demo/export', handler: (ctx) => { requireTeacher(ctx); return ok({ fileName: 'educourse-data.json', data: JSON.parse(exportStore()) }); }},
];
