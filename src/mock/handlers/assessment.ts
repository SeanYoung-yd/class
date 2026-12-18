import type { Route } from '../router';
import type { Annotation, DedupHit, DedupReport } from '@/types/domain';
import { getDb, patchItem, patchMeta, createItem, deleteItem, counts } from '../db';
import { ok, courseOf, requireTeacher, requireSession, studentOrTeacher, num, paginate, MockError, randomCode, courseObject } from './util';
import { generatePapers, paperDiff, peerTotal, validateWeights, validateExamWindow, dedupSegments, dedupOverall } from '../rules';
import { examRoster } from '../selectors/roster';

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
    return ok(paginate(items, { ...ctx.query, pageSize: ctx.query.pageSize ?? 20 }), { stats: questionStats(db, cid) });
  }},
  { method: 'GET', pattern: '/courses/:cid/questions/stats', handler: (ctx) => { const { db, cid } = courseOf(ctx); return ok(questionStats(db, cid)); }},
  { method: 'GET', pattern: '/courses/:cid/papers', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const items = db.papers.filter((p) => p.courseId === cid).map((p) => ({ ...p, items: undefined, itemCount: p.items.length }));
    return ok(paginate(items, { ...ctx.query, pageSize: ctx.query.pageSize ?? 20 }), { total: items.length });
  }},
  { method: 'POST', pattern: '/courses/:cid/papers/generate', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid, course } = courseOf(ctx);
    const setCount = Math.trunc(num(ctx.body?.setCount, 3));
    const percent = Math.trunc(num(ctx.body?.repeatRatePercent, num(ctx.body?.repeatRate, 0.2) * 100));
    const seed = Math.trunc(num(ctx.body?.seed, 20261209));
    const idPrefix = course.shell ? `PAPER-${cid.replace(/^COURSE-/, '')}` : 'PAPER';
    const result = generatePapers(db, { setCount, repeatRate: percent / 100, courseId: cid, kpIds: ctx.body?.kpIds, seed, idPrefix });
    if (!result.ok || !result.papers) throw new MockError(422, result.code ?? 'VALIDATION_FAILED', result.message ?? '组卷失败', result.details);
    for (const paper of result.papers) {
      const fixed = { ...paper, createdAt: db.meta.teachingNow };
      const existing = db.papers.find((x) => x.id === fixed.id && x.courseId === cid);
      if (existing) patchItem('papers', existing.id, fixed, { actor: ctx.session?.userId ?? 'unknown', action: '重新生成试卷', detail: `${fixed.name} seed=${seed}` });
      else createItem('papers', fixed, { actor: ctx.session?.userId ?? 'unknown', action: '生成试卷', detail: `${fixed.name} n=${fixed.questionCount} r=${fixed.repeatRateActual}` });
    }
    const papers = result.papers.map((p) => ({ ...p, createdAt: db.meta.teachingNow }));
    return ok({ ...result, papers, notice: result.emptyBank ? '当前课程题库为空，请先建设题库后再生成' : `已按 ${percent}% 自动推导题量并生成 ${papers.length} 套试卷` });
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
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const p = courseObject(db.papers, ctx.params.pid, cid, '试卷不存在');
    const others = db.papers.filter((x) => x.courseId === cid && x.id !== p.id);
    const othersItems = others.map((o) => ({ paper: o, diff: paperDiff(p, o) }));
    const first = others[0];
    const a = new Set(p.items.map((x) => x.questionId)); const b = new Set((first?.items ?? []).map((x) => x.questionId));
    return ok({ paperId: p.id, formula: 'same = k；diff = n − k；symmetricDiff = 2 × diff', diffDefinition: 'diff 为单套独有，不是两套差异之和', same: [...a].filter((x) => b.has(x)).length, diff: p.questionCount - [...a].filter((x) => b.has(x)).length, symmetricDiff: 2 * (p.questionCount - [...a].filter((x) => b.has(x)).length), sharedIds: [...a].filter((x) => b.has(x)), uniqueToBaseIds: [...a].filter((x) => !b.has(x)), uniqueToTargetIds: [...b].filter((x) => !a.has(x)), pairwise: othersItems.map((o) => o.diff) });
  }},
  { method: 'GET', pattern: '/courses/:cid/exams/:eid', handler: (ctx) => {
    const { db } = courseOf(ctx); const e = db.exams.find((x) => x.id === ctx.params.eid && x.courseId === ctx.params.cid); if (!e) throw new MockError(404, 'NOT_FOUND', '考试不存在');
    const student = ctx.session?.role === 'student';
    return ok({ ...e, accessCode: student ? '' : e.accessCode, teachingNow: db.meta.teachingNow, events: db.proctorEvents.filter((ev) => ev.examId === e.id), roster: examRoster(db, e.courseId, e.id), paper: db.papers.find((p) => p.id === e.paperId) ?? null, mode: student ? 'learn' : 'edit' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/exams/:eid/settings', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const e = courseObject(db.exams, ctx.params.eid, cid, '考试不存在');
    const ips = Array.isArray(ctx.body?.ipAllowlist) ? ctx.body.ipAllowlist.map(String).filter(Boolean) : e.ipAllowlist;
    for (const ip of ips) { if (!/^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$/.test(ip)) throw new MockError(422, 'VALIDATION_FAILED', `IP 格式不合法：${ip}`); }
    const next = patchItem('exams', e.id, { ipAllowlist: ips, accessCode: ctx.body?.regenerateCode ? randomCode(num(ctx.body?.seed, Date.now() % 100000)) : e.accessCode, durationMin: num(ctx.body?.durationMin, e.durationMin) }, { actor: ctx.session?.userId ?? 'unknown', action: '保存考试设置', detail: `${ips.length} 个 IP` });
    return ok(next);
  }},
  { method: 'POST', pattern: '/courses/:cid/exams/:eid/start', handler: (ctx) => {
    const { db, session, cid } = courseOf(ctx); if (session.role !== 'student' && !ctx.body?.simulate) throw new MockError(403, 'PREVIEW_READONLY', '教师预览不产生考试记录；请使用学生账号或标记模拟'); const e = courseObject(db.exams, ctx.params.eid, cid, '考试不存在');
    const ip = String(ctx.body?.ip ?? '10.24.8.36'); const code = String(ctx.body?.accessCode ?? e.accessCode);
    const allowed = e.ipAllowlist.some((range) => range.endsWith('/8') ? ip.startsWith(range.split('.').slice(0, 1)[0] + '.') : ip === range);
    if (!allowed) throw new MockError(403, 'FORBIDDEN', `当前 IP ${ip} 不在允许范围（${e.ipAllowlist.join(', ')}）`);
    const now = db.meta.teachingNow;
    const win = validateExamWindow(e, now, code);
    if (!win.ok) throw new MockError(403, win.code, win.message, { now, startAt: e.startAt, endAt: e.endAt, codeExpiresAt: e.codeExpiresAt });
    if (!db.proctorEvents.some((ev) => ev.examId === e.id && ev.type === '开考')) createItem('proctorEvents', { id: `PE-${Date.now().toString(36)}`, examId: e.id, studentId: ctx.session?.studentId ?? 'STU-01', type: '开考', at: new Date().toISOString(), detail: `IP ${ip} 校验通过`, source: 'system' });
    return ok({ ok: true, exam: e, ip, startedAt: db.meta.teachingNow });
  }},
  { method: 'GET', pattern: '/courses/:cid/exams/:eid/roster', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const e = courseObject(db.exams, ctx.params.eid, cid, '考试不存在');
    return ok({ items: examRoster(db, cid, e.id), teachingNow: db.meta.teachingNow });
  }},
  { method: 'POST', pattern: '/courses/:cid/exams/:eid/events', handler: (ctx) => {
    const { db, session, cid } = courseOf(ctx); if (session.role !== 'student' && !ctx.body?.simulate) throw new MockError(403, 'PREVIEW_READONLY', '教师预览不产生考试记录'); const e = courseObject(db.exams, ctx.params.eid, cid, '考试不存在');
    const ev = { id: `PE-${Date.now().toString(36)}`, examId: e.id, studentId: String(ctx.body?.studentId ?? ctx.session?.studentId ?? 'STU-01'), type: String(ctx.body?.type ?? '切屏'), at: new Date().toISOString(), detail: String(ctx.body?.detail ?? '事件'), source: 'simulated' };
    createItem('proctorEvents', ev, { actor: ctx.session?.userId ?? 'unknown', action: '监控事件', detail: ev.type });
    return ok(ev);
  }},
  { method: 'GET', pattern: '/courses/:cid/exams/:eid/paper', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const e = courseObject(db.exams, ctx.params.eid, cid, '考试不存在');
    const p = courseObject(db.papers, e.paperId, cid, '试卷不存在');
    const items = p.items.map((it) => { const q = db.questions.find((x) => x.id === it.questionId)!; return { orderNo: it.orderNo, questionId: q.id, type: q.type, stem: q.stem, options: q.options }; });
    return ok({ exam: e, paperId: p.id, items, notice: '学生端不返回正确答案' });
  }},
  { method: 'GET', pattern: '/courses/:cid/exams/:eid/events', handler: (ctx) => { const { db, cid } = courseOf(ctx); const e = courseObject(db.exams, ctx.params.eid, cid, '考试不存在'); return ok(paginate(db.proctorEvents.filter((ev) => ev.examId === e.id), { ...ctx.query, pageSize: 100 })); }},
  { method: 'GET', pattern: '/courses/:cid/answer-sheets', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const items = db.answerSheets.filter((s) => s.courseId === cid).map((s) => ({ ...s, questions: s.answers.map((a) => ({ ...a, maxScore: 10, question: db.questions.find((q) => q.id === a.questionId) ?? null })) }));
    return ok(paginate(items, ctx.query));
  }},
  { method: 'GET', pattern: '/courses/:cid/answer-sheets/:sheetId', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const s = courseObject(db.answerSheets, ctx.params.sheetId, cid, '答卷不存在');
    return ok({ ...s, maxPerQuestion: 10, questions: s.answers.map((a) => ({ ...a, maxScore: 10, question: db.questions.find((q) => q.id === a.questionId) })) });
  }},
  { method: 'PUT', pattern: '/courses/:cid/answer-sheets/:sheetId/grade', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const s = courseObject(db.answerSheets, ctx.params.sheetId, cid, '答卷不存在');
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
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const s = courseObject(db.answerSheets, ctx.params.sheetId, cid, '答卷不存在');
    const a: Annotation = { id: `ANN-${Date.now().toString(36)}`, questionId: ctx.body?.questionId ? String(ctx.body.questionId) : undefined, x: Math.min(1, Math.max(0, num(ctx.body?.x, 0.2))), y: Math.min(1, Math.max(0, num(ctx.body?.y, 0.2))), w: Math.min(1, Math.max(0.02, num(ctx.body?.w, 0.2))), h: Math.min(1, Math.max(0.02, num(ctx.body?.h, 0.08))), color: String(ctx.body?.color ?? '#C62828'), note: String(ctx.body?.note ?? '批注') };
    return ok(patchItem('answerSheets', s.id, { annotations: [...s.annotations, a] }, { actor: ctx.session?.userId ?? 'unknown', action: '新增批注', detail: a.note }));
  }},
  { method: 'DELETE', pattern: '/courses/:cid/answer-sheets/:sheetId/annotations/:aid', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const s = courseObject(db.answerSheets, ctx.params.sheetId, cid, '答卷不存在');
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
    const { db, cid } = courseOf(ctx); const a = courseObject(db.peerAssignments, ctx.params.aid, cid, '互评任务不存在');
    const s = requireSession(ctx); if (s.role === 'student' && a.studentId !== s.studentId) throw new MockError(404, 'NOT_FOUND', '对象不存在或无权访问');
    const w = db.peerWeights.find((x) => x.courseId === ctx.params.cid) ?? { teacherWeight: 40, studentWeight: 30, participationWeight: 30 };
    const participation = a.reviewerCount ? (a.submittedCount / a.reviewerCount) * 100 : 0;
    const total = peerTotal(a.teacherScore, a.score, participation, w);
    return ok({ ...a, weights: w, participation, total, formula: `T×${w.teacherWeight}% + S×${w.studentWeight}% + P×${w.participationWeight}%` });
  }},
  { method: 'POST', pattern: '/courses/:cid/peer/reviews', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const s = requireSession(ctx); const a = courseObject(db.peerAssignments, String(ctx.body?.assignmentId ?? ''), cid, '互评任务不存在');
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
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const a = courseObject(db.assignments, ctx.params.aid, cid, '作业不存在');
    const library = String(ctx.query.library ?? 'ALL');
    const reports = db.dedupReports.filter((r) => r.assignmentId === a.id && r.courseId === ctx.params.cid);
    const latest = [...reports].reverse().find((r) => r.library === library) ?? [...reports].reverse().find((r) => r.library === 'ALL') ?? [...reports].reverse()[0];
    if (!latest) throw new MockError(404, 'NOT_FOUND', '查重报告不存在');
    return ok({ assignment: a, report: latest, libraries: LIBRARIES, versions: reports.length, note: '总体相似度按命中相似度复算；无命中为 0.0%' });
  }},
  { method: 'POST', pattern: '/courses/:cid/dedup/recheck', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const a = courseObject(db.assignments, String(ctx.body?.assignmentId ?? ''), cid, '作业不存在');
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
  { method: 'POST', pattern: '/courses/:cid/assignments', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const content = String(ctx.body?.content ?? '').trim();
    if (content.length < 30) throw new MockError(422, 'VALIDATION_FAILED', '作业内容至少 30 字，请检查文件或粘贴文本');
    const studentId = String(ctx.body?.studentId ?? 'STU-01');
    const student = db.students.find((s) => s.id === studentId && s.courseId === cid);
    if (!student) throw new MockError(422, 'VALIDATION_FAILED', '请选择提交学生');
    const duplicate = db.assignments.find((a) => a.courseId === cid && a.content === content && a.studentId === studentId);
    if (duplicate) return ok({ assignment: duplicate, idempotent: true, message: '相同内容已存在，直接使用原记录' });
    const assignment = { id: `ASSIGN-${Date.now().toString(36)}`, courseId: cid, studentId, studentName: student.name, title: String(ctx.body?.title ?? '课程作业'), content, submittedAt: db.meta.teachingNow };
    createItem('assignments', assignment, { actor: ctx.session?.userId ?? 'unknown', action: '导入作业', detail: assignment.title });
    return ok({ assignment, idempotent: false, message: '作业已导入，可开始查重' });
  }},
  { method: 'POST', pattern: '/courses/:cid/dedup/detect', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const assignmentId = String(ctx.body?.assignmentId ?? '');
    const assignment = assignmentId ? courseObject(db.assignments, assignmentId, cid, '作业不存在') : null;
    const content = String(ctx.body?.content ?? assignment?.content ?? '').trim();
    if (content.length < 30) throw new MockError(422, 'VALIDATION_FAILED', '检测内容至少 30 字，请检查文件或粘贴文本');
    const library = String(ctx.body?.library ?? 'ALL');
    const sourceLibrary = library === 'ALL' ? null : library;
    const corpus = buildDedupCorpus(db, cid);
    const hits: DedupHit[] = [];
    const sentences = splitSentences(content);
    sentences.forEach((sentence, idx) => {
      if (sentence.replace(/\s/g, '').length < 8) return;
      let best: { similarity: number; source: typeof corpus[number] } | null = null;
      for (const source of corpus) {
        if (sourceLibrary && source.library !== sourceLibrary) continue;
        const similarity = Math.max(jaccard(sentence, source.text), substringRatio(normalize(sentence), normalize(source.text)));
        if (similarity >= 0.62 && (!best || similarity > best.similarity)) best = { similarity, source };
      }
      if (!best) return;
      const start = content.indexOf(sentence);
      hits.push({ id: `HIT-${Date.now().toString(36)}-${idx}`, library: best.source.library, sentence, start, end: start + sentence.length, sourceType: best.source.sourceType, sourceTitle: best.source.title, sourceSnippet: best.source.text, similarity: Math.round(best.similarity * 100) / 100 });
    });
    const segmentRates = dedupSegments(hits);
    const overall = dedupOverall(segmentRates);
    const target = assignment ?? { id: `ASSIGN-${Date.now().toString(36)}`, courseId: cid, studentId: String(ctx.body?.studentId ?? 'STU-01'), studentName: db.students.find((s) => s.id === String(ctx.body?.studentId ?? 'STU-01'))?.name ?? '学生', title: String(ctx.body?.title ?? '粘贴文本'), content, submittedAt: db.meta.teachingNow };
    if (!assignment) createItem('assignments', target, { actor: ctx.session?.userId ?? 'unknown', action: '导入作业', detail: target.title });
    const prior = db.dedupReports.filter((r) => r.assignmentId === target.id && r.library === library);
    const version = Math.max(0, ...prior.map((r) => r.version)) + 1;
    const report: DedupReport = { id: `DEDUP-${target.id}-${library}-v${version}`, assignmentId: target.id, courseId: cid, library, overallRate: overall, segmentRates, hits, createdAt: db.meta.teachingNow, version };
    createItem('dedupReports', report, { actor: ctx.session?.userId ?? 'unknown', action: '查重检测', detail: `${target.id} ${library}` });
    return ok({ assignment: target, report, libraries: LIBRARIES, notice: hits.length ? `命中 ${hits.length} 句，已生成报告` : '未发现相似内容，报告相似度为 0' });
  }},
  { method: 'GET', pattern: '/courses/:cid/dedup/reports/:rid/export', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid, course } = courseOf(ctx);
    const report = db.dedupReports.find((r) => r.id === ctx.params.rid && r.courseId === cid);
    if (!report) throw new MockError(404, 'NOT_FOUND', '查重报告不存在');
    const assignment = db.assignments.find((a) => a.id === report.assignmentId);
    return ok({ report, assignment, courseName: course.name, fileName: `${course.name}_查重报告_${new Date(db.meta.teachingNow).toISOString().slice(0, 10).replace(/-/g, '')}`, aiMark: 'AI 生成内容', stamp: { reportNo: report.id, checkedAt: report.createdAt, checker: ctx.session?.userId ?? 'T-01', status: '检测完成' } });
  }},
  { method: 'POST', pattern: '/courses/:cid/answer-sheets/:sheetId/ai-grade', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const s = courseObject(db.answerSheets, ctx.params.sheetId, cid, '答卷不存在');
    const qid = String(ctx.body?.questionId ?? 'Q-0355');
    const question = db.questions.find((q) => q.id === qid && q.courseId === cid) ?? db.questions.find((q) => q.type === 'short_answer' && q.courseId === cid);
    if (!question || !question.rubricPoints?.length) throw new MockError(422, 'VALIDATION_FAILED', '该题没有可用的评分点，请先配置评分规则');
    const studentAnswer = String(ctx.body?.answerText ?? s.answers.find((a) => a.questionId === question.id)?.answer ?? '');
    if (!studentAnswer.trim()) throw new MockError(422, 'VALIDATION_FAILED', '学生答案为空，无法批阅');
    const gradePoint = (rp: { point: string; max: number; keywords: string[] }, text: string) => {
      const hits = rp.keywords.filter((k) => text.includes(k));
      const ratio = rp.keywords.length ? hits.length / rp.keywords.length : 0;
      return { point: rp.point, max: rp.max, score: Math.round((rp.max * (0.4 + 0.6 * ratio)) * 10) / 10, reason: hits.length ? `命中关键词：${hits.join('、')}` : '未命中关键词，按基础分计' };
    };
    const points = question.rubricPoints.map((rp) => gradePoint(rp, studentAnswer));
    const total = Math.round(points.reduce((n, p) => n + p.score, 0) * 10) / 10;
    const referenceAnswer = question.referenceAnswer || question.rubricPoints.map((rp) => rp.keywords.join('、')).join('；');
    const referencePoints = question.rubricPoints.map((rp) => gradePoint(rp, referenceAnswer));
    const referenceScore = Math.round(referencePoints.reduce((n, p) => n + p.score, 0) * 10) / 10;
    const dimensions = points.map((p) => ({ name: p.point, score: p.score, max: p.max }));
    const result = { sheetId: s.id, points, dimensions, total, referenceScore, diff: Math.round(Math.abs(total - referenceScore) * 10) / 10, basis: 'rule' as const, reviewStatus: 'pending' as const, createdAt: db.meta.teachingNow };
    patchItem('answerSheets', s.id, { aiGrade: result }, { actor: ctx.session?.userId ?? 'unknown', action: '智能批阅', detail: `${s.id} ${total}` });
    return ok({ result, question: { id: question.id, stem: question.stem, referenceAnswer: question.referenceAnswer }, notice: '已按评分点生成规则评分，需教师确认后计入成绩' });
  }},
  { method: 'GET', pattern: '/courses/:cid/dedup/libraries', handler: () => ok(LIBRARIES) },
];

function questionStats(db: ReturnType<typeof getDb>, cid: string) {
  const scoped = db.questions.filter((q) => q.courseId === cid);
  const byType = scoped.reduce((acc, q) => { acc[q.type] = (acc[q.type] ?? 0) + 1; return acc; }, {} as Record<string, number>);
  const byKp = scoped.reduce((acc, q) => { acc[q.kpId] = (acc[q.kpId] ?? 0) + 1; return acc; }, {} as Record<string, number>);
  return { total: scoped.length, byType, byKp, kpCount: Object.keys(byKp).length };
}


interface DedupSource { library: string; sourceType: string; title: string; text: string }
function buildDedupCorpus(db: ReturnType<typeof getDb>, cid: string): DedupSource[] {
  const corpus: DedupSource[] = [];
  db.dedupReports.filter((r) => r.courseId === cid).forEach((r) => r.hits.forEach((h) => corpus.push({ library: h.library, sourceType: h.sourceType, title: h.sourceTitle, text: h.sourceSnippet })));
  db.assignments.filter((a) => a.courseId === cid).forEach((a) => corpus.push({ library: 'SELF', sourceType: '自建库', title: `课程作业库 · ${a.studentName}`, text: a.content }));
  const fixed: DedupSource[] = [
    { library: 'BOOK', sourceType: '图书', title: '刑事侦查学教程', text: '现场保护是勘查工作的第一步，应当立即划定保护范围并设置警戒。' },
    { library: 'LAW', sourceType: '法律法规', title: '刑事诉讼法', text: '勘验、检查应当制作笔录，由参加勘验、检查的人和见证人签名。' },
    { library: 'NON_BOOK', sourceType: '期刊', title: '侦查实务研究', text: '现场访问应当及时开展，重点了解案件发现经过与现场变动。' },
    { library: 'LAW', sourceType: '法律法规', title: '公安机关办理刑事案件程序规定', text: '讯问犯罪嫌疑人应当全程同步录音录像，并保障其饮食和休息权利。' }
  ];
  return [...corpus, ...fixed];
}
function splitSentences(text: string): string[] {
  return text.split(/(?<=[。！？!?；;])/).map((x) => x.trim()).filter(Boolean);
}
function normalize(text: string): string { return text.replace(/[\s，。！？、；：""''（）()《》·.,!?;:]/g, '').toLowerCase(); }
function ngrams(text: string, n = 4): Set<string> {
  const norm = normalize(text); const out = new Set<string>();
  for (let i = 0; i + n <= norm.length; i += 1) out.add(norm.slice(i, i + n));
  return out;
}
function jaccard(a: string, b: string): number {
  const A = ngrams(a); const B = ngrams(b);
  if (!A.size || !B.size) return 0;
  let inter = 0; A.forEach((x) => { if (B.has(x)) inter += 1; });
  return inter / (A.size + B.size - inter);
}
function substringRatio(a: string, b: string): number {
  if (!a || !b) return 0; const short = a.length <= b.length ? a : b; const long = a.length <= b.length ? b : a;
  // 完整包含按 0.72–1.0 计，避免短句被长来源稀释到阈值以下。
  return long.includes(short) ? 0.72 + 0.28 * (short.length / long.length) : 0;
}
