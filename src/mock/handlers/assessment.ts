import type { Route } from '../router';
import type { Annotation, DedupHit, DedupReport } from '@/types/domain';
import { getDb, patchItem, patchMeta, createItem, deleteItem, counts } from '../db';
import { ok, courseOf, requireTeacher, requireSession, studentOrTeacher, num, paginate, MockError, randomCode } from './util';
import { generatePapers, paperDiff, peerTotal, validateWeights, validateExamWindow, dedupSegments, dedupOverall } from '../rules';

const LIBRARIES = [
  { key: 'ALL', name: '全部库', note: '合并五库检索' },
  { key: 'BOOK', name: '图书库', note: '图书专著' },
  { key: 'NON_BOOK', name: '非图书库', note: '报纸/期刊/网络文档' },
  { key: 'LAW', name: '法律法规库', note: '法律法规与司法解释' },
  { key: 'SELF', name: '自建库', note: '本校课程作业库' }
];

export const assessmentRoutes: Route[] = [
  { method: 'GET', pattern: '/courses/:cid/questions', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); let items = db.questions.filter((q) => q.courseId === cid);
    if (ctx.query.kpId) items = items.filter((q) => q.kpId === ctx.query.kpId);
    if (ctx.query.type) items = items.filter((q) => q.type === ctx.query.type);
    if (ctx.query.q) items = items.filter((q) => q.stem.includes(String(ctx.query.q)));
    if (ctx.query.sort === 'difficulty') items = [...items].sort((a, b) => a.difficulty.localeCompare(b.difficulty));
    return ok(paginate(items, { ...ctx.query, pageSize: ctx.query.pageSize ?? 20 }), { stats: questionStats(db) });
  }},
  { method: 'GET', pattern: '/courses/:cid/questions/stats', handler: (ctx) => { const { db } = courseOf(ctx); return ok(questionStats(db)); }},
  { method: 'GET', pattern: '/courses/:cid/papers', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const items = db.papers.filter((p) => p.courseId === cid).map((p) => ({ ...p, items: undefined, itemCount: p.items.length }));
    return ok(paginate(items, { ...ctx.query, pageSize: ctx.query.pageSize ?? 20 }), { total: items.length });
  }},
  { method: 'POST', pattern: '/courses/:cid/papers/generate', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx);
    const n = num(ctx.body?.questionCount, 20); const setCount = num(ctx.body?.setCount, 3); const rate = num(ctx.body?.repeatRate, 0.2);
    if (rate > 0 && rate < 0.01) throw new MockError(422, 'REPEAT_RATE_UNREACHABLE', '重复率仅支持 0 或 1%–80% 的整数百分比', { requested: rate, rateStep: 1 / n });
    const seed = Math.trunc(num(ctx.body?.seed, 20261209));
    const result = generatePapers(db, { questionCount: n, setCount, repeatRate: rate, kpIds: ctx.body?.kpIds, seed, idPrefix: 'PAPER' });
    if (!result.ok || !result.papers) throw new MockError(422, result.code ?? 'VALIDATION_FAILED', result.message ?? '组卷失败', result.details);
    for (const paper of result.papers) {
      const fixed = { ...paper, createdAt: db.meta.demoNow };
      const existing = db.papers.find((x) => x.id === fixed.id);
      if (existing) patchItem('papers', existing.id, fixed, { actor: ctx.session?.userId ?? 'unknown', action: '复现试卷', detail: `${fixed.name} seed=${seed}` });
      else createItem('papers', fixed, { actor: ctx.session?.userId ?? 'unknown', action: '生成试卷', detail: `${fixed.name} n=${fixed.questionCount} r=${fixed.repeatRateActual}` });
    }
    result.papers = result.papers.map((p) => ({ ...p, createdAt: db.meta.demoNow }));
    return ok({ ...result, notice: '生成成功；repeatRateBasis 固定 cross_set，套内重复率并列展示（Q-10 待确认）' });
  }},
  { method: 'GET', pattern: '/courses/:cid/papers/:pid', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const p = db.papers.find((x) => x.id === ctx.params.pid && x.courseId === cid);
    if (!p) throw new MockError(404, 'NOT_FOUND', '试卷不存在');
    const items = p.items.map((it) => ({ ...it, question: db.questions.find((q) => q.id === it.questionId) }));
    const others = db.papers.filter((x) => x.courseId === cid && x.id !== p.id);
    const pairwise = others.map((o) => paperDiff(p, o));
    return ok({ ...p, items, pairwise, diffDefinition: 'diff = n − k（单套独有）；symmetricDiff = 2 × diff', formula: 'k = n × r；same = k；diff = n − k；symmetricDiff = 2 × diff' });
  }},
  { method: 'GET', pattern: '/courses/:cid/papers/:pid/diff', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const p = db.papers.find((x) => x.id === ctx.params.pid);
    if (!p) throw new MockError(404, 'NOT_FOUND', '试卷不存在');
    const others = db.papers.filter((x) => x.courseId === cid && x.id !== p.id);
    const othersItems = others.map((o) => ({ paper: o, diff: paperDiff(p, o) }));
    const first = others[0];
    const a = new Set(p.items.map((x) => x.questionId)); const b = new Set((first?.items ?? []).map((x) => x.questionId));
    return ok({ paperId: p.id, formula: 'same = k；diff = n − k；symmetricDiff = 2 × diff', diffDefinition: 'diff 为单套独有，不是两套差异之和', same: [...a].filter((x) => b.has(x)).length, diff: p.questionCount - [...a].filter((x) => b.has(x)).length, symmetricDiff: 2 * (p.questionCount - [...a].filter((x) => b.has(x)).length), sharedIds: [...a].filter((x) => b.has(x)), uniqueToBaseIds: [...a].filter((x) => !b.has(x)), uniqueToTargetIds: [...b].filter((x) => !a.has(x)), pairwise: othersItems.map((o) => o.diff) });
  }},
  { method: 'GET', pattern: '/courses/:cid/exams/:eid', handler: (ctx) => {
    const { db } = courseOf(ctx); const e = db.exams.find((x) => x.id === ctx.params.eid && x.courseId === ctx.params.cid); if (!e) throw new MockError(404, 'NOT_FOUND', '考试不存在');
    const student = ctx.session?.role === 'student';
    return ok({ ...e, accessCode: student ? '' : e.accessCode, demoNow: db.meta.demoNow, events: db.proctorEvents.filter((ev) => ev.examId === e.id), paper: db.papers.find((p) => p.id === e.paperId) ?? null, mode: student ? 'learn' : 'edit' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/exams/:eid/settings', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const e = db.exams.find((x) => x.id === ctx.params.eid); if (!e) throw new MockError(404, 'NOT_FOUND', '考试不存在');
    const ips = Array.isArray(ctx.body?.ipAllowlist) ? ctx.body.ipAllowlist.map(String).filter(Boolean) : e.ipAllowlist;
    for (const ip of ips) { if (!/^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$/.test(ip)) throw new MockError(422, 'VALIDATION_FAILED', `IP 格式不合法：${ip}`); }
    const next = patchItem('exams', e.id, { ipAllowlist: ips, accessCode: ctx.body?.regenerateCode ? randomCode(num(ctx.body?.seed, Date.now() % 100000)) : e.accessCode, durationMin: num(ctx.body?.durationMin, e.durationMin) }, { actor: ctx.session?.userId ?? 'unknown', action: '保存考试设置', detail: `${ips.length} 个 IP` });
    return ok(next);
  }},
  { method: 'POST', pattern: '/courses/:cid/exams/:eid/start', handler: (ctx) => {
    const { db, session } = courseOf(ctx); if (session.role !== 'student' && !ctx.body?.simulate) throw new MockError(403, 'PREVIEW_READONLY', '教师预览不产生考试记录；请使用学生账号或标记模拟'); const e = db.exams.find((x) => x.id === ctx.params.eid); if (!e) throw new MockError(404, 'NOT_FOUND', '考试不存在');
    const ip = String(ctx.body?.ip ?? '10.24.8.36'); const code = String(ctx.body?.accessCode ?? e.accessCode);
    const allowed = e.ipAllowlist.some((range) => range.endsWith('/8') ? ip.startsWith(range.split('.').slice(0, 1)[0] + '.') : ip === range);
    if (!allowed) throw new MockError(403, 'FORBIDDEN', `当前 IP ${ip} 不在允许范围（${e.ipAllowlist.join(', ')}）`);
    const now = String(ctx.body?.now ?? db.meta.demoNow);
    const win = validateExamWindow(e, now, code);
    if (!win.ok) throw new MockError(403, win.code, win.message, { now, startAt: e.startAt, endAt: e.endAt, codeExpiresAt: e.codeExpiresAt });
    if (!db.proctorEvents.some((ev) => ev.examId === e.id && ev.type === '开考')) createItem('proctorEvents', { id: `PE-${Date.now().toString(36)}`, examId: e.id, studentId: ctx.session?.studentId ?? 'STU-01', type: '开考', at: new Date().toISOString(), detail: `IP ${ip} 校验通过`, source: 'system' });
    return ok({ ok: true, exam: e, ip, startedAt: new Date().toISOString() });
  }},
  { method: 'POST', pattern: '/courses/:cid/exams/:eid/events', handler: (ctx) => {
    const { db, session } = courseOf(ctx); if (session.role !== 'student' && !ctx.body?.simulate) throw new MockError(403, 'PREVIEW_READONLY', '教师预览不产生考试记录'); const e = db.exams.find((x) => x.id === ctx.params.eid); if (!e) throw new MockError(404, 'NOT_FOUND', '考试不存在');
    const ev = { id: `PE-${Date.now().toString(36)}`, examId: e.id, studentId: String(ctx.body?.studentId ?? ctx.session?.studentId ?? 'STU-01'), type: String(ctx.body?.type ?? '切屏'), at: new Date().toISOString(), detail: String(ctx.body?.detail ?? '演示事件'), source: 'simulated' };
    createItem('proctorEvents', ev, { actor: ctx.session?.userId ?? 'unknown', action: '监控事件', detail: ev.type });
    return ok(ev);
  }},
  { method: 'GET', pattern: '/courses/:cid/exams/:eid/paper', handler: (ctx) => {
    const { db } = courseOf(ctx); const e = db.exams.find((x) => x.id === ctx.params.eid); if (!e) throw new MockError(404, 'NOT_FOUND', '考试不存在');
    const p = db.papers.find((x) => x.id === e.paperId) ?? db.papers[0];
    const items = p.items.map((it) => { const q = db.questions.find((x) => x.id === it.questionId)!; return { orderNo: it.orderNo, questionId: q.id, type: q.type, stem: q.stem, options: q.options }; });
    return ok({ exam: e, paperId: p.id, items, notice: '学生端不返回正确答案' });
  }},
  { method: 'GET', pattern: '/courses/:cid/exams/:eid/events', handler: (ctx) => { const { db } = courseOf(ctx); return ok(paginate(db.proctorEvents.filter((e) => e.examId === ctx.params.eid), { ...ctx.query, pageSize: 100 })); }},
  { method: 'GET', pattern: '/courses/:cid/answer-sheets', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const items = db.answerSheets.filter((s) => s.courseId === cid).map((s) => ({ ...s, questions: s.answers.map((a) => ({ ...a, maxScore: 10, question: db.questions.find((q) => q.id === a.questionId) ?? null })) }));
    return ok(paginate(items, ctx.query));
  }},
  { method: 'GET', pattern: '/courses/:cid/answer-sheets/:sheetId', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const s = db.answerSheets.find((x) => x.id === ctx.params.sheetId); if (!s) throw new MockError(404, 'NOT_FOUND', '答卷不存在');
    return ok({ ...s, maxPerQuestion: 10, questions: s.answers.map((a) => ({ ...a, maxScore: 10, question: db.questions.find((q) => q.id === a.questionId) })) });
  }},
  { method: 'PUT', pattern: '/courses/:cid/answer-sheets/:sheetId/grade', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const s = db.answerSheets.find((x) => x.id === ctx.params.sheetId); if (!s) throw new MockError(404, 'NOT_FOUND', '答卷不存在');
    const score = num(ctx.body?.score, s.score ?? 0); if (score < 0 || score > 100) throw new MockError(422, 'VALIDATION_FAILED', '分数必须在 0–100 之间');
    return ok(patchItem('answerSheets', s.id, { score: Math.round(score * 10) / 10, comment: String(ctx.body?.comment ?? s.comment), status: '已阅' }, { actor: ctx.session?.userId ?? 'unknown', action: '阅卷打分', detail: `${s.id} ${score}` }));
  }},
  { method: 'PUT', pattern: '/courses/:cid/answer-sheets/:sheetId/answers/:qid', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const s = db.answerSheets.find((x) => x.id === ctx.params.sheetId && x.courseId === ctx.params.cid); if (!s) throw new MockError(404, 'NOT_FOUND', '答卷不存在');
    const answer = s.answers.find((a) => a.questionId === ctx.params.qid); if (!answer) throw new MockError(404, 'NOT_FOUND', '题目不在答卷中');
    const score = num(ctx.body?.score, 0); if (score < 0 || score > 10) throw new MockError(422, 'VALIDATION_FAILED', '单题得分必须在 0–10 之间');
    const answers = s.answers.map((a) => a.questionId === answer.questionId ? { ...a, score: Math.round(score * 10) / 10 } : a);
    const total = Math.round(answers.reduce((sum: number, a: { score: number | null }) => sum + (a.score ?? 0), 0) * 10) / 10;
    const next = patchItem('answerSheets', s.id, { answers, score: total, status: '已阅', comment: String(ctx.body?.comment ?? s.comment) }, { actor: ctx.session?.userId ?? 'unknown', action: '按题阅卷', detail: `${answer.questionId} ${score}` });
    return ok({ ...next, questions: next.answers.map((a: any) => ({ ...a, maxScore: 10, question: db.questions.find((q) => q.id === a.questionId) })) });
  }},
  { method: 'POST', pattern: '/courses/:cid/answer-sheets/:sheetId/annotations', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const s = db.answerSheets.find((x) => x.id === ctx.params.sheetId); if (!s) throw new MockError(404, 'NOT_FOUND', '答卷不存在');
    const a: Annotation = { id: `ANN-${Date.now().toString(36)}`, questionId: ctx.body?.questionId ? String(ctx.body.questionId) : undefined, x: Math.min(1, Math.max(0, num(ctx.body?.x, 0.2))), y: Math.min(1, Math.max(0, num(ctx.body?.y, 0.2))), w: Math.min(1, Math.max(0.02, num(ctx.body?.w, 0.2))), h: Math.min(1, Math.max(0.02, num(ctx.body?.h, 0.08))), color: String(ctx.body?.color ?? '#C62828'), note: String(ctx.body?.note ?? '批注') };
    return ok(patchItem('answerSheets', s.id, { annotations: [...s.annotations, a] }, { actor: ctx.session?.userId ?? 'unknown', action: '新增批注', detail: a.note }));
  }},
  { method: 'DELETE', pattern: '/courses/:cid/answer-sheets/:sheetId/annotations/:aid', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const s = db.answerSheets.find((x) => x.id === ctx.params.sheetId); if (!s) throw new MockError(404, 'NOT_FOUND', '答卷不存在');
    return ok(patchItem('answerSheets', s.id, { annotations: s.annotations.filter((a) => a.id !== ctx.params.aid) }, { actor: ctx.session?.userId ?? 'unknown', action: '删除批注', detail: ctx.params.aid }));
  }},
  { method: 'GET', pattern: '/courses/:cid/peer/weights', handler: (ctx) => { const { db, cid } = courseOf(ctx); return ok(db.peerWeights.find((w) => w.courseId === cid) ?? { courseId: cid, teacherWeight: 40, studentWeight: 30, participationWeight: 30 }); }},
  { method: 'PUT', pattern: '/courses/:cid/peer/weights', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const w = { courseId: cid, teacherWeight: num(ctx.body?.teacherWeight), studentWeight: num(ctx.body?.studentWeight), participationWeight: num(ctx.body?.participationWeight) };
    if (!validateWeights(w)) throw new MockError(422, 'WEIGHT_SUM_INVALID', `三项权重合计必须为 100%，当前为 ${w.teacherWeight + w.studentWeight + w.participationWeight}%`);
    const existing = db.peerWeights.find((x) => x.courseId === cid);
    if (existing) return ok(patchItem('peerWeights', existing.id, w, { actor: ctx.session?.userId ?? 'unknown', action: '保存互评权重', detail: `${w.teacherWeight}/${w.studentWeight}/${w.participationWeight}` }));
    return ok(createItem('peerWeights', { id: 'PW-001', ...w }, { actor: ctx.session?.userId ?? 'unknown', action: '保存互评权重', detail: '新建' }));
  }},
  { method: 'GET', pattern: '/courses/:cid/peer/assignments', handler: (ctx) => { const { db, cid } = courseOf(ctx); const s = requireSession(ctx); let items = db.peerAssignments.filter((x) => x.courseId === cid); if (s.role === 'student') items = items.filter((x) => x.studentId === s.studentId); return ok(paginate(items, ctx.query)); }},
  { method: 'GET', pattern: '/courses/:cid/peer/assignments/:aid', handler: (ctx) => {
    const { db } = courseOf(ctx); const a = db.peerAssignments.find((x) => x.id === ctx.params.aid); if (!a) throw new MockError(404, 'NOT_FOUND', '互评任务不存在');
    const s = requireSession(ctx); if (s.role === 'student' && a.studentId !== s.studentId) throw new MockError(404, 'NOT_FOUND', '对象不存在或无权访问');
    const w = db.peerWeights.find((x) => x.courseId === ctx.params.cid) ?? { teacherWeight: 40, studentWeight: 30, participationWeight: 30 };
    const participation = a.reviewerCount ? (a.submittedCount / a.reviewerCount) * 100 : 0;
    const total = peerTotal(a.teacherScore, a.score, participation, w);
    return ok({ ...a, weights: w, participation, total, formula: `T×${w.teacherWeight}% + S×${w.studentWeight}% + P×${w.participationWeight}%` });
  }},
  { method: 'POST', pattern: '/courses/:cid/peer/reviews', handler: (ctx) => {
    const { db } = courseOf(ctx); const s = requireSession(ctx); const a = db.peerAssignments.find((x) => x.id === ctx.body?.assignmentId); if (!a) throw new MockError(404, 'NOT_FOUND', '互评任务不存在');
    if (s.role === 'student' && a.studentId !== s.studentId) throw new MockError(403, 'FORBIDDEN', '只能提交本人互评任务');
    const submitted = Math.min(a.reviewerCount, a.submittedCount + 1);
    return ok(patchItem('peerAssignments', a.id, { submittedCount: submitted }, { actor: s.userId, action: '提交互评', detail: a.id }));
  }},
  { method: 'GET', pattern: '/courses/:cid/assignments', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const items = db.assignments.filter((a) => a.courseId === cid).map((a) => ({ ...a, report: [...db.dedupReports].reverse().find((r) => r.assignmentId === a.id) ?? null }));
    return ok(paginate(items, ctx.query));
  }},
  { method: 'GET', pattern: '/courses/:cid/assignments/:aid/dedup', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const a = db.assignments.find((x) => x.id === ctx.params.aid); if (!a) throw new MockError(404, 'NOT_FOUND', '作业不存在');
    const library = String(ctx.query.library ?? 'ALL');
    const reports = db.dedupReports.filter((r) => r.assignmentId === a.id && r.courseId === ctx.params.cid);
    const latest = [...reports].reverse().find((r) => r.library === library) ?? [...reports].reverse().find((r) => r.library === 'ALL') ?? [...reports].reverse()[0];
    if (!latest) throw new MockError(404, 'NOT_FOUND', '查重报告不存在');
    return ok({ assignment: a, report: latest, libraries: LIBRARIES, versions: reports.length, note: '总体相似度按命中相似度复算；无命中为 0.0%' });
  }},
  { method: 'POST', pattern: '/courses/:cid/dedup/recheck', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const a = db.assignments.find((x) => x.id === ctx.body?.assignmentId); if (!a) throw new MockError(404, 'NOT_FOUND', '作业不存在');
    const library = String(ctx.body?.library ?? 'ALL'); const base = db.dedupReports.find((r) => r.assignmentId === a.id);
    if (!base) throw new MockError(404, 'NOT_FOUND', '查重报告不存在');
    const hits: DedupHit[] = library === 'ALL' ? base.hits : base.hits.filter((h) => h.library === library);
    const segmentRates = dedupSegments(hits);
    const overall = dedupOverall(segmentRates);
    const prior = db.dedupReports.filter((r) => r.assignmentId === a.id && r.library === library);
    const version = Math.max(0, ...prior.map((r) => r.version)) + 1;
    const report: DedupReport = { ...base, id: `DEDUP-${a.id}-${library}-v${version}`, library, hits, overallRate: overall, segmentRates, createdAt: new Date().toISOString(), version };
    createItem('dedupReports', report, { actor: ctx.session?.userId ?? 'unknown', action: '按库重检', detail: `${a.id} ${library}` });
    return ok({ report, library, libraries: LIBRARIES, note: '已生成新报告版本，旧报告保留；未就地改写' });
  }},
  { method: 'GET', pattern: '/courses/:cid/dedup/libraries', handler: () => ok(LIBRARIES) },
];

function questionStats(db: ReturnType<typeof getDb>) {
  const byType = db.questions.reduce((acc, q) => { acc[q.type] = (acc[q.type] ?? 0) + 1; return acc; }, {} as Record<string, number>);
  const byKp = db.questions.reduce((acc, q) => { acc[q.kpId] = (acc[q.kpId] ?? 0) + 1; return acc; }, {} as Record<string, number>);
  return { total: db.questions.length, byType, byKp, kpCount: Object.keys(byKp).length };
}
