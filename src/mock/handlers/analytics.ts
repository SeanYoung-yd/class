import type { Route } from '../router';
import type { ImportBatch, Notification, Warning } from '@/types/domain';
import { getDb, patchItem, patchMeta, createItem } from '../db';
import { ok, courseOf, requireTeacher, requireSession, studentSelf, num, paginate, MockError, courseObject } from './util';
import { overview, resolveTier, warningItems } from '../rules';
import { computeCompletion, studentProfile } from '../selectors/student';
import { studentCanAccess } from './design';

export const analyticsRoutes: Route[] = [
  { method: 'GET', pattern: '/courses/:cid/analytics/overview', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const scope = String(ctx.query.scope ?? '班级'); const range = String(ctx.query.range ?? '本学期');
    const data = overview(db, scope, range, cid);
    return ok({ ...data, taskPointCount: db.taskPoints.filter((point) => point.courseId === cid).length, threshold: Number((db.meta as any).warningThreshold ?? 60) });
  }},
  { method: 'GET', pattern: '/courses/:cid/analytics/weak-points', handler: (ctx) => { requireTeacher(ctx); const { db, cid } = courseOf(ctx); return ok(overview(db, '班级', '本学期', cid).weakPoints); }},
  { method: 'GET', pattern: '/courses/:cid/analytics/warnings', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const scope = String(ctx.query.scope ?? '班级'); const range = String(ctx.query.range ?? '本学期');
    const data = warningItems(db, { courseId: cid, scope, range });
    return ok({ ...data, note: '与看板使用同一课程、范围与时间窗口' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/analytics/warnings/threshold', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const threshold = num(ctx.body?.threshold, 60); if (threshold < 0 || threshold > 100) throw new MockError(422, 'VALIDATION_FAILED', '阈值必须在 0–100');
    patchMeta({ warningThreshold: threshold });
    const recalculated = db.students.filter((s) => s.courseId === cid && s.overallScore < threshold).map((s) => ({ studentId: s.id, studentName: s.name, score: s.overallScore }));
    return ok({ threshold, warnings: recalculated, count: recalculated.length, note: '预警阈值已保存，看板与预警名单同步更新' });
  }},
  { method: 'POST', pattern: '/courses/:cid/analytics/warnings/notify', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const scope = String(ctx.body?.scope ?? '班级'); const range = String(ctx.body?.range ?? '本学期');
    const current = warningItems(db, { courseId: cid, scope, range });
    const requested: string[] = Array.isArray(ctx.body?.warningIds) ? ctx.body.warningIds.map(String) : current.items.map((w) => w.id);
    const allowed = new Map<string, Warning>(current.items.map((w) => [w.id, w] as [string, Warning]));
    const targets: Warning[] = requested.map((id) => allowed.get(id)).filter((w): w is Warning => !!w);
    const created: Notification[] = [];
    for (const w of targets) {
      let stored = db.warnings.find((x) => x.id === w.id && x.courseId === cid);
      if (!stored) {
        stored = { ...w, courseId: cid } as Warning;
        createItem('warnings', stored, { actor: ctx.session?.userId ?? 'unknown', action: '生成预警', detail: w.studentId });
      } else {
        stored = { ...stored, ...w, courseId: cid };
      }
      const n: Notification = { id: crypto.randomUUID(), courseId: cid, userId: w.studentId, title: '督学通知：成绩预警', body: `${w.studentName} 同学，你的综合成绩 ${w.score} 低于预警阈值，主要薄弱项为${w.weakPoint}，请按要求完成补学任务。`, at: db.meta.teachingNow, read: false, warningId: w.id };
      createItem('notifications', n, { actor: ctx.session?.userId ?? 'unknown', action: '下发督学通知', detail: w.studentId });
      created.push(n);
      patchItem('warnings', w.id, { status: '已下发', notifiedAt: n.at }, { actor: ctx.session?.userId ?? 'unknown', action: '预警通知', detail: w.studentId });
    }
    return ok({ created, count: created.length, scope, range, skipped: requested.length - targets.length, note: created.length ? '站内信已生成；学生端可在通知中心查看' : '当前筛选窗口内没有预警学生，未下发通知' });
  }},
  { method: 'POST', pattern: '/courses/:cid/analytics/progress/notify', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const requested = Array.isArray(ctx.body?.studentIds) ? new Set<string>(ctx.body.studentIds.map(String)) : null;
    const targets = db.students.filter((student) => student.courseId === cid)
      .map((student) => ({ student, rate: computeCompletion(db, cid, student.id).rate }))
      .filter(({ student, rate }) => requested ? requested.has(student.id) : rate < 60);
    const created = targets.map(({ student, rate }) => createItem('notifications', {
      id: crypto.randomUUID(), courseId: cid, userId: student.id, title: '督学通知：学习进度',
      body: `${student.name}同学，当前任务完成率为 ${rate}%，请查看待办任务并安排学习。`,
      at: db.meta.teachingNow, read: false, warningId: null
    }));
    return ok({ count: created.length });
  }},
  { method: 'GET', pattern: '/courses/:cid/analytics/students/:sid', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); studentSelf(ctx, ctx.params.sid);
    const s = requireSession(ctx);
    if (s.role === 'course_admin') throw new MockError(403, 'FORBIDDEN', '课程管理员不查看学生个人明细');
    courseObject(db.students, ctx.params.sid, cid, '学生不存在');
    const profile = studentProfile(db, cid, ctx.params.sid);
    const progress = db.progress.filter((p) => p.courseId === cid && p.studentId === profile.student.id)
      .map((p) => ({ ...p, taskPoint: db.taskPoints.find((t) => t.id === p.taskPointId) ?? null }))
      .filter((entry) => s.role !== 'student' || (entry.taskPoint && studentCanAccess(db, profile.student.id, entry.taskPoint)));
    return ok({ ...profile, progress });
  }},
  { method: 'GET', pattern: '/courses/:cid/analytics/dimensions', handler: (ctx) => { requireTeacher(ctx); const { db, cid } = courseOf(ctx); return ok(db.dimensions.filter((d) => d.courseId === cid)); }},
  { method: 'POST', pattern: '/courses/:cid/analytics/dimensions', handler: (ctx) => {
    requireTeacher(ctx); const { cid } = courseOf(ctx); const name = String(ctx.body?.name ?? '').trim(); const expression = String(ctx.body?.expression ?? '');
    if (!name) throw new MockError(422, 'VALIDATION_FAILED', '维度名称不能为空');
    const whitelist = ['video_completion','homework_avg','quiz_avg','attendance_rate','dedup_rate'];
    const whitelistLabels = ['视频完成率','作业平均分','测验平均分','考勤到课率','作业相似度'];
    if (!whitelist.includes(expression)) throw new MockError(422, 'VALIDATION_FAILED', `请选择以下指标之一：${whitelistLabels.join('、')}`);
    const d = { id: `DIM-${Date.now().toString(36)}`, courseId: cid, name, expression, enabled: true, value: ['78.5%','81.2','76.8','93.1%','12.4%'][whitelist.indexOf(expression)] };
    createItem('dimensions', d, { actor: ctx.session?.userId ?? 'unknown', action: '新增自定义维度', detail: name });
    return ok(d);
  }},
  { method: 'POST', pattern: '/courses/:cid/analytics/imports', handler: (ctx) => {
    requireTeacher(ctx); const { cid } = courseOf(ctx); const rows = Array.isArray(ctx.body?.rows) ? ctx.body.rows : [];
    const rowErrors: { row: number; reason: string }[] = [];
    rows.forEach((r: any, i: number) => {
      if (!r?.studentNo) rowErrors.push({ row: i + 2, reason: '学号为空' });
      else if (!r?.name) rowErrors.push({ row: i + 2, reason: '姓名为空' });
      else if (!Number.isFinite(Number(r?.score)) || Number(r.score) < 0 || Number(r.score) > 100) rowErrors.push({ row: i + 2, reason: '成绩必须为 0–100 的数字' });
    });
    if (rowErrors.length) throw new MockError(422, 'IMPORT_ROW_ERROR', `导入存在 ${rowErrors.length} 行错误，已全量回滚，原数据不变`, { rowErrors, importedCount: 0 });
    const db = getDb(); let importedCount = 0;
    rows.forEach((r: any) => { const stu = db.students.find((s) => s.studentNo === String(r.studentNo) || s.id === String(r.studentNo)); if (stu) { patchItem('students', stu.id, { overallScore: Math.round(Number(r.score) * 10) / 10 }); importedCount += 1; } });
    const batch: ImportBatch = { id: `IMP-${Date.now().toString(36)}`, courseId: cid, fileName: String(ctx.body?.fileName ?? '成绩导入.xlsx'), status: 'success', rowErrors: [], importedCount, createdAt: new Date().toISOString() };
    createItem('imports', batch, { actor: ctx.session?.userId ?? 'unknown', action: '导入成绩', detail: `${importedCount} 行` });
    return ok({ batch, importedCount, updatedMetrics: overview(getDb(), '班级', '本学期', cid), duplicateWarning: rows.some((r: any) => db.students.find((s) => s.studentNo === String(r.studentNo))?.overallScore !== Number(r.score)) ? '检测到重复导入，已按覆盖策略更新' : null });
  }},
  { method: 'GET', pattern: '/courses/:cid/analytics/imports/:iid', handler: (ctx) => { requireTeacher(ctx); const { db, cid } = courseOf(ctx); const b = courseObject(db.imports, ctx.params.iid, cid, '导入批次不存在'); return ok(b); }},
];
