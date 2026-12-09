import type { Route } from '../router';
import { getDb, patchItem, patchMeta, createItem, getAudit, counts } from '../db';
import { ok, courseOf, requireTeacher, requireSession, requireMaintenance, num, paginate, MockError } from './util';
import { SCORE_SHEET, CAPABILITY, NIS_ITEMS } from '@/data/capability';

export const adminRoutes: Route[] = [
  { method: 'GET', pattern: '/admin/compliance/evidence', handler: (ctx) => {
    requireSession(ctx); const db = getDb();
    const provided = db.compliance.filter((c) => c.status === 'provided').length; const pending = db.compliance.filter((c) => c.status === 'pending').length;
    return ok({ items: db.compliance, completeness: provided / Math.max(1, provided + pending), provided, pending, note: '默认 pending；未取得真实证据不写“已通过”' });
  }},
  { method: 'PUT', pattern: '/admin/compliance/evidence/:code', handler: (ctx) => {
    requireMaintenance(ctx); const db = getDb(); const c = db.compliance.find((x) => x.code === ctx.params.code); if (!c) throw new MockError(404, 'NOT_FOUND', '证据项不存在');
    const status = String(ctx.body?.status ?? c.status); if (!['provided','pending','not_applicable'].includes(status)) throw new MockError(422, 'VALIDATION_FAILED', '状态不合法');
    if (status === 'provided' && !ctx.body?.evidencePath) throw new MockError(422, 'VALIDATION_FAILED', '登记 provided 必须提供真实证据路径');
    return ok(patchItem('compliance', c.code, { status, evidencePath: ctx.body?.evidencePath ?? null, note: ctx.body?.note ?? c.note, updatedAt: new Date().toISOString() }, { actor: ctx.session?.userId ?? 'unknown', action: '登记合规证据', detail: c.code }));
  }},
  { method: 'GET', pattern: '/admin/tender-response', handler: (ctx) => {
    requireTeacher(ctx); const db = getDb();
    const groups = ['star','triangle','normal','demo'].map((tier) => ({ tier, count: db.tenderItems.filter((i) => i.tier === tier).length, items: db.tenderItems.filter((i) => i.tier === tier) }));
    return ok({ groups, summary: { star: 12, triangle: 19, normal: 9, demo: 14, demoTech: 16, split: [3,6,7] }, caveat: '条款/分值清单未随本节点提供，统一标注“待核对”；不虚构条款', nis: NIS_ITEMS });
  }},
  { method: 'GET', pattern: '/admin/score-sheet', handler: (ctx) => {
    requireTeacher(ctx); const db = getDb(); const saved = (db.meta as any).scoreSheet ?? { scores: {}, reviewer: '', signedAt: null, deviceChecked: false };
    return ok({ sheet: SCORE_SHEET, capability: CAPABILITY, saved, total: 16, durationLimit: '25:00', demoSplit: '模块完整 3 + 功能完整 6 + 操作与运行 7', devices: ['演示笔记本（本机）','备用浏览器 Chrome/Edge','投屏/扩展屏','离线静态包','可选的摄像头/麦克风'] });
  }},
  { method: 'POST', pattern: '/admin/score-sheet/sign', handler: (ctx) => {
    requireTeacher(ctx); const next = { scores: ctx.body?.scores ?? {}, reviewer: String(ctx.body?.reviewer ?? ''), signedAt: new Date().toISOString(), deviceChecked: !!ctx.body?.deviceChecked, note: '评分表签名为本地记录，不代表采购人验收结论' };
    patchMeta({ scoreSheet: next }); return ok(next);
  }},
  { method: 'GET', pattern: '/admin/ai-generations', handler: (ctx) => {
    requireTeacher(ctx); const db = getDb(); const approved = db.aiGenerations.filter((a) => a.reviewStatus === 'approved').length;
    return ok({ items: db.aiGenerations, rate: approved / Math.max(1, db.aiGenerations.length), pending: db.aiGenerations.filter((a) => a.reviewStatus === 'pending').length });
  }},
  { method: 'POST', pattern: '/admin/ai-generations/:id/review', handler: (ctx) => {
    requireTeacher(ctx); const db = getDb(); const a = db.aiGenerations.find((x) => x.id === ctx.params.id); if (!a) throw new MockError(404, 'NOT_FOUND', 'AI 内容不存在');
    const status = String(ctx.body?.reviewStatus ?? 'approved'); if (!['approved','rejected','pending'].includes(status)) throw new MockError(422, 'VALIDATION_FAILED', '审核状态不合法');
    return ok(patchItem('aiGenerations', a.id, { reviewStatus: status, reviewer: ctx.session?.userId ?? 'T-01', reviewedAt: new Date().toISOString(), note: String(ctx.body?.note ?? a.note) }, { actor: ctx.session?.userId ?? 'unknown', action: 'AI 内容审核', detail: `${a.id} -> ${status}` }));
  }},
  { method: 'GET', pattern: '/admin/integration', handler: (ctx) => {
    requireTeacher(ctx); const db = getDb();
    return ok({ sso: { mode: 'mock', status: '本地 Mock', mappedUsers: 3, note: '未接入真实 IdP；SSO 不可用时可使用本地账号' }, academic: { status: (db.meta as any).academicSync?.status ?? '待联调', lastAt: (db.meta as any).academicSync?.lastAt ?? null, jobId: 'SYNC-001', conflicts: 1, note: '教务同步为 Mock，未执行真实联调' }, fallback: '本地账号 / 保留上次成功快照' });
  }},
  { method: 'POST', pattern: '/admin/integration/academic-sync', handler: (ctx) => {
    requireMaintenance(ctx); const next = { status: 'succeeded', lastAt: new Date().toISOString(), mode: 'mock' };
    patchMeta({ academicSync: next }); return ok({ ...next, jobId: 'SYNC-001', synced: 40, conflicts: 1, note: '演示同步完成；未连接真实教务系统' });
  }},
  { method: 'GET', pattern: '/admin/asset-specs', handler: (ctx) => {
    requireTeacher(ctx); const db = getDb();
    return ok({ items: db.assetSpecs, summary: { total: db.assetSpecs.length, valid: db.assetSpecs.filter((s) => s.specValid).length, invalid: db.assetSpecs.filter((s) => !s.specValid).length }, note: 'specValid 默认 false；未执行 ffprobe/字幕扫描' });
  }},
  { method: 'GET', pattern: '/admin/demo/settings', handler: (ctx) => {
    requireTeacher(ctx); const db = getDb();
    return ok({ settings: (db.meta as any).demoSettings ?? { aiMode: 'cached', recognition: 'simulated', capture: 'preset', academicSearch: 'local', sso: 'mock', maintenance: true, audit: true }, maintenance: ctx.session?.role === 'maintenance', counts: counts() });
  }},
  { method: 'PUT', pattern: '/admin/demo/settings', handler: (ctx) => {
    requireTeacher(ctx); patchMeta({ demoSettings: ctx.body }); return ok({ settings: ctx.body, note: '仅本地演示设置，不改变真实服务配置' });
  }},
  { method: 'GET', pattern: '/admin/audit', handler: (ctx) => { requireTeacher(ctx); return ok(paginate(getAudit(), ctx.query)); }},
  { method: 'GET', pattern: '/admin/demo/export', handler: (ctx) => { requireTeacher(ctx); return ok({ fileName: 'demo-store.json', note: '导出不含密码/令牌；由前端触发下载' }); }},
];
