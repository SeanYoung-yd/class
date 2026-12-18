import type { Route } from '../router';
import type { Annotation, Assignment, DedupReport, Exam, Paper, RubricPoint } from '@/types/domain';
import { getDb, patchItem, patchMeta, createItem, deleteItem } from '../db';
import { ok, courseOf, requireTeacher, requireSession, num, paginate, MockError, courseObject, type Ctx } from './util';
import { generatePapers, paperDiff, peerTotal, validateWeights, validateExamWindow } from '../rules';
import { compareAssignment, compareSources, importedDedupSources } from '@/features/dedup/compare';
import { gradeWithRubric } from '@/features/exam/rubric';

const LIBRARIES = [
  { key: 'ALL', name: '全部全文库', note: '全部已收录全文' },
  { key: 'BOOK', name: '图书全文库', note: '已导入的图书全文' },
  { key: 'NON_BOOK', name: '非图书全文库', note: '已导入的报纸、期刊和网络文档' },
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
  { method: 'POST', pattern: '/courses/:cid/questions/link-knowledge', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const questions = db.questions.filter((q) => q.courseId === cid);
    const points = db.kps.filter((point) => point.courseId === cid).sort((a, b) => b.name.length - a.name.length);
    let updated = 0;
    for (const question of questions) {
      const point = points.find((candidate) => question.stem.includes(candidate.name));
      if (point && point.id !== question.kpId) { patchItem('questions', question.id, { kpId: point.id }); updated += 1; }
    }
    return ok({ updated, total: questions.length });
  }},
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
    const items = p.items.map((it) => {
      const question = db.questions.find((q) => q.id === it.questionId && q.courseId === cid);
      return { ...it, question: question ? { ...question, kpName: db.kps.find((kp) => kp.id === question.kpId && kp.courseId === cid)?.name } : null };
    });
    const others = db.papers.filter((x) => samePaperSet(p, x));
    const pairwise = others.map((o) => paperDiff(p, o));
    return ok({ ...p, items, pairwise, diffDefinition: '每套独有题 = 单套题量 − 共同题；两套差异合计 = 2 × 每套独有题', formula: '共同题 = 题量 × 重复率；每套独有 = 题量 − 共同题；两套差异合计 = 2 × 每套独有' });
  }},
  { method: 'GET', pattern: '/courses/:cid/papers/:pid/diff', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const p = courseObject(db.papers, ctx.params.pid, cid, '试卷不存在');
    const others = db.papers.filter((x) => samePaperSet(p, x));
    const othersItems = others.map((o) => ({ paper: o, diff: paperDiff(p, o) }));
    const first = others[0];
    const a = new Set(p.items.map((x) => x.questionId)); const b = new Set((first?.items ?? []).map((x) => x.questionId));
    return ok({ paperId: p.id, formula: '共同题 = 题量 × 重复率；每套独有 = 题量 − 共同题；两套差异合计 = 2 × 每套独有', same: [...a].filter((x) => b.has(x)).length, diff: p.questionCount - [...a].filter((x) => b.has(x)).length, symmetricDiff: 2 * (p.questionCount - [...a].filter((x) => b.has(x)).length), sharedIds: [...a].filter((x) => b.has(x)), uniqueToBaseIds: [...a].filter((x) => !b.has(x)), uniqueToTargetIds: [...b].filter((x) => !a.has(x)), pairwise: othersItems.map((o) => o.diff) });
  }},
  { method: 'POST', pattern: '/courses/:cid/papers/:pid/replace-question', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const paper = courseObject(db.papers, ctx.params.pid, cid, '试卷不存在');
    const question = courseObject(db.questions, String(ctx.body?.questionId ?? ''), cid, '试题不存在');
    if (!paper.items.some((item) => item.questionId === question.id)) throw new MockError(404, 'NOT_FOUND', '试题不在该试卷中');
    const inExam = db.exams.some((exam) => exam.courseId === cid && exam.paperId === paper.id && db.proctorEvents.some((event) => event.examId === exam.id && event.type === '开考'));
    if (inExam) throw new MockError(422, 'VALIDATION_FAILED', '已有学生开考，无法更换试题');
    const related = db.papers.filter((item) => samePaperSet(paper, item));
    if (related.some((item) => item.items.some((entry) => entry.questionId === question.id))) throw new MockError(422, 'VALIDATION_FAILED', '这是共同题，请选择本套独有题');
    const used = new Set([paper, ...related].flatMap((item) => item.items.map((entry) => entry.questionId)));
    const usedStems = new Set(db.questions.filter((item) => used.has(item.id)).map((item) => item.stem));
    const candidates = db.questions.filter((item) => item.courseId === cid && item.type === question.type && !used.has(item.id) && !usedStems.has(item.stem));
    const replacement = candidates.find((candidate) => candidate.kpId === question.kpId && candidate.difficulty === question.difficulty)
      ?? candidates.find((candidate) => candidate.kpId === question.kpId)
      ?? candidates.find((candidate) => candidate.difficulty === question.difficulty) ?? candidates[0];
    if (!replacement) throw new MockError(422, 'VALIDATION_FAILED', '该题型暂无可用替换题');
    patchItem('papers', paper.id, { items: paper.items.map((item) => item.questionId === question.id ? { ...item, questionId: replacement.id } : item) });
    return ok({ replacement });
  }},
  { method: 'GET', pattern: '/courses/:cid/exams/:eid', handler: (ctx) => {
    const { db, session, cid } = courseOf(ctx);
    const exam = courseObject(db.exams, ctx.params.eid, cid, '考试不存在');
    if (session.role === 'student') {
      const events = db.proctorEvents.filter((event) => event.examId === exam.id && event.studentId === session.studentId);
      return ok({ ...publicExam(exam), teachingNow: db.meta.teachingNow, started: events.some((event) => event.type === '开考'), submitted: events.some((event) => event.type === '提交答卷') });
    }
    return ok({ ...exam, teachingNow: db.meta.teachingNow, events: db.proctorEvents.filter((event) => event.examId === exam.id), roster: examRoster(db, cid, exam.id), paper: db.papers.find((paper) => paper.id === exam.paperId && paper.courseId === cid) ?? null, mode: 'edit' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/exams/:eid/settings', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid, session } = courseOf(ctx);
    const exam = courseObject(db.exams, ctx.params.eid, cid, '考试不存在');
    const ips = Array.isArray(ctx.body?.ipAllowlist) ? [...new Set<string>(ctx.body.ipAllowlist.map((ip: unknown) => String(ip).trim()).filter(Boolean))] : exam.ipAllowlist;
    for (const entry of ips) {
      const parts = entry.split('/');
      if (parts.length > 2 || ipv4(parts[0]) === null || (parts.length === 2 && !/^(?:[0-9]|[12][0-9]|3[012])$/.test(parts[1]))) throw new MockError(422, 'VALIDATION_FAILED', `IP 格式不合法：${entry}`);
    }
    const paper = ctx.body?.paperId ? courseObject(db.papers, String(ctx.body.paperId), cid, '试卷不存在') : null;
    if (paper && db.proctorEvents.some((event) => event.examId === exam.id && event.type === '开考')) throw new MockError(422, 'VALIDATION_FAILED', '已有学生开考，无法更换试卷');
    const durationMin = num(ctx.body?.durationMin, exam.durationMin);
    if (!Number.isInteger(durationMin) || durationMin < 1 || durationMin > 480) throw new MockError(422, 'VALIDATION_FAILED', '考试时长应为 1–480 分钟的整数');
    const accessCode = ctx.body?.regenerateCode ? String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)) : exam.accessCode;
    const status = ctx.body?.published === true ? '已发布' : ctx.body?.published === false ? '未发布' : exam.status;
    return ok(patchItem('exams', exam.id, { ipAllowlist: ips, accessCode, durationMin, paperId: paper?.id ?? exam.paperId, status }, { actor: session.userId, action: '保存考试设置' }));
  }},
  { method: 'POST', pattern: '/courses/:cid/exams/:eid/start', handler: (ctx) => {
    const { db, session, cid } = courseOf(ctx);
    const exam = courseObject(db.exams, ctx.params.eid, cid, '考试不存在');
    const preview = session.role !== 'student';
    if (!preview && exam.status === '未发布') throw new MockError(403, 'FORBIDDEN', '考试尚未发布');
    if (preview) { requireTeacher(ctx); if (!ctx.body?.simulate) throw new MockError(403, 'PREVIEW_READONLY', '请使用学生账号开始考试'); }
    const ip = preview ? String(ctx.body?.ip ?? '127.0.0.1') : (ctx.clientIp ?? '127.0.0.1').replace(/^::ffff:/, '').replace(/^::1$/, '127.0.0.1');
    if (exam.ipAllowlist.length && !exam.ipAllowlist.some((range) => permitsIp(ip, range))) throw new MockError(403, 'FORBIDDEN', `当前 IP ${ip} 不在允许范围`);
    const now = db.meta.teachingNow;
    const window = validateExamWindow(exam, now, String(ctx.body?.accessCode ?? ''));
    if (!window.ok) throw new MockError(403, window.code, window.message);
    if (!preview && session.studentId && !db.proctorEvents.some((event) => event.examId === exam.id && event.studentId === session.studentId && event.type === '开考')) {
      createItem('proctorEvents', { id: crypto.randomUUID(), examId: exam.id, studentId: session.studentId, type: '开考', at: now, detail: `来源 IP ${ip}`, source: 'system' });
    }
    return ok({ ok: true, exam: publicExam(exam), ip, startedAt: now });
  }},
  { method: 'GET', pattern: '/courses/:cid/exams/:eid/roster', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const exam = courseObject(db.exams, ctx.params.eid, cid, '考试不存在');
    return ok({ items: examRoster(db, cid, exam.id), teachingNow: db.meta.teachingNow });
  }},
  { method: 'POST', pattern: '/courses/:cid/exams/:eid/events', handler: (ctx) => {
    const { db, session, cid } = courseOf(ctx);
    const exam = courseObject(db.exams, ctx.params.eid, cid, '考试不存在');
    if (session.role !== 'student') { requireTeacher(ctx); }
    const type = String(ctx.body?.type ?? '切屏');
    if (!['切屏', '抓拍', '人脸识别'].includes(type)) throw new MockError(422, 'VALIDATION_FAILED', '该考试事件由考试流程自动记录');
    if (session.role === 'student') requireStarted(db, exam, session.studentId);
    const studentId = session.studentId ?? String(ctx.body?.studentId ?? '');
    const event = { id: crypto.randomUUID(), examId: exam.id, studentId, type, at: db.meta.teachingNow, detail: String(ctx.body?.detail ?? '考试事件').slice(0, 300), source: session.role === 'student' ? 'system' : 'manual' };
    return ok(createItem('proctorEvents', event, { actor: session.userId, action: '记录考试事件', detail: type }));
  }},
  { method: 'GET', pattern: '/courses/:cid/exams/:eid/paper', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const exam = courseObject(db.exams, ctx.params.eid, cid, '考试不存在');
    if (session.role === 'student') requireStarted(db, exam, session.studentId);
    const paper = courseObject(db.papers, exam.paperId, cid, '试卷不存在');
    const items = paper.items.map((item) => {
      const question = courseObject(db.questions, item.questionId, cid, '试题不存在');
      return { orderNo: item.orderNo, questionId: question.id, type: question.type, stem: question.stem, options: question.options };
    });
    const sheet = session.studentId ? db.answerSheets.find((item) => item.examId === exam.id && item.studentId === session.studentId && item.id.startsWith('SUBMISSION-')) : undefined;
    return ok({ exam: publicExam(exam), paperId: paper.id, items, submission: sheet ? { answers: Object.fromEntries(sheet.answers.map((answer) => [answer.questionId, answer.answer])), score: sheet.score, status: sheet.status } : null });
  }},
  { method: 'POST', pattern: '/courses/:cid/exams/:eid/submit', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    if (session.role !== 'student' || !session.studentId) throw new MockError(403, 'FORBIDDEN', '仅学生可以提交答卷');
    const exam = courseObject(db.exams, ctx.params.eid, cid, '考试不存在');
    requireStarted(db, exam, session.studentId);
    const student = courseObject(db.students, session.studentId, cid, '学生不存在');
    const id = `SUBMISSION-${exam.id}-${student.id}`;
    const existing = db.answerSheets.find((sheet) => sheet.id === id && sheet.courseId === cid);
    if (existing) return ok({ id: existing.id, score: existing.score, status: existing.status, idempotent: true });
    const paper = courseObject(db.papers, exam.paperId, cid, '试卷不存在');
    const answers: Record<string, unknown> = ctx.body?.answers ?? {};
    const normalize = (answer: string) => answer.trim().toUpperCase().split(/[,，]/).map((part) => part.trim()).sort().join(',');
    const graded = paper.items.map((item) => {
      const question = courseObject(db.questions, item.questionId, cid, '试题不存在');
      const answer = String(answers[question.id] ?? '').trim().slice(0, 8000);
      const score = question.type === 'short_answer' ? null : normalize(answer) === normalize(question.answer) ? 10 : 0;
      return { questionId: question.id, answer, score };
    });
    const pending = graded.some((answer) => answer.score === null);
    const score = pending ? null : examTotal(graded);
    const status = pending ? '待阅' : '已阅';
    createItem('answerSheets', { id, courseId: cid, examId: exam.id, studentId: student.id, studentName: student.name, status, score, comment: '', annotations: [], image: '', answers: graded });
    createItem('proctorEvents', { id: crypto.randomUUID(), examId: exam.id, studentId: student.id, type: '提交答卷', at: db.meta.teachingNow, detail: `已提交 ${graded.filter((answer) => answer.answer).length} 题`, source: 'system' });
    return ok({ id, score, status, idempotent: false });
  }},
  { method: 'GET', pattern: '/courses/:cid/exams/:eid/events', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const exam = courseObject(db.exams, ctx.params.eid, cid, '考试不存在');
    return ok(paginate(db.proctorEvents.filter((event) => event.examId === exam.id && (session.role !== 'student' || event.studentId === session.studentId)), { ...ctx.query, pageSize: 100 }));
  }},
  { method: 'GET', pattern: '/courses/:cid/answer-sheets', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const items = db.answerSheets.filter((s) => s.courseId === cid).map((s) => ({ ...s, questions: s.answers.map((a) => ({ ...a, maxScore: 10, question: db.questions.find((q) => q.id === a.questionId) ?? null })) }));
    return ok(paginate(items, ctx.query));
  }},
  { method: 'GET', pattern: '/courses/:cid/answer-sheets/:sheetId', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const s = courseObject(db.answerSheets, ctx.params.sheetId, cid, '答卷不存在');
    return ok({ ...s, maxPerQuestion: 10, rubricQuestions: db.questions.filter((q) => q.courseId === cid && q.type === 'short_answer'), questions: s.answers.map((a) => ({ ...a, maxScore: 10, question: db.questions.find((q) => q.id === a.questionId && q.courseId === cid) })) });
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
    const total = answers.every((item) => item.score !== null) ? examTotal(answers) : null;
    const next = patchItem('answerSheets', s.id, { answers, score: total, status: total === null ? '待阅' : '已阅', comment: String(ctx.body?.comment ?? s.comment) }, { actor: ctx.session?.userId ?? 'unknown', action: '按题阅卷', detail: `${answer.questionId} ${score}` });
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
  { method: 'GET', pattern: '/courses/:cid/peer/assignments', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const items = peerResults(db, cid);
    if (session.role !== 'student') { requireTeacher(ctx); return ok(paginate(items, ctx.query)); }
    const reviews = readPeerReviews(db);
    const reviewsToDo = items.filter((item) => item.studentId !== session.studentId).flatMap((item) => {
      const assignment = db.assignments.find((entry) => entry.courseId === cid && entry.studentId === item.studentId);
      if (!assignment) return [];
      const review = reviews.find((record) => record.reviewer === session.studentId && record.assignmentId === item.id);
      return [{ id: item.id, title: assignment.title, content: assignment.content, score: review?.score ?? null, comment: review?.comment ?? '' }];
    });
    return ok({ ...paginate(items.filter((item) => item.studentId === session.studentId), ctx.query), reviewsToDo });
  }},
  { method: 'GET', pattern: '/courses/:cid/peer/assignments/:aid', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const item = courseObject(peerResults(db, cid), ctx.params.aid, cid, '互评任务不存在');
    if (session.role === 'student' && item.studentId !== session.studentId) throw new MockError(404, 'NOT_FOUND', '对象不存在或无权访问');
    const weights = db.peerWeights.find((entry) => entry.courseId === cid) ?? { teacherWeight: 40, studentWeight: 30, participationWeight: 30 };
    const participation = item.reviewerCount ? item.submittedCount / item.reviewerCount * 100 : 0;
    return ok({ ...item, weights, participation, total: peerTotal(item.teacherScore, item.score, participation, weights) });
  }},
  { method: 'POST', pattern: '/courses/:cid/peer/reviews', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    if (session.role !== 'student' || !session.studentId) throw new MockError(403, 'FORBIDDEN', '仅学生可以提交互评');
    const item = courseObject(db.peerAssignments, String(ctx.body?.assignmentId ?? ''), cid, '互评作业不存在');
    if (item.studentId === session.studentId) throw new MockError(403, 'FORBIDDEN', '无法给自己的作业提交互评');
    const score = Number(ctx.body?.score);
    const comment = String(ctx.body?.comment ?? '').trim().slice(0, 1000);
    if (!Number.isFinite(score) || score < 0 || score > 100 || !comment) throw new MockError(422, 'VALIDATION_FAILED', '请输入 0–100 分和互评意见');
    const prior = readPeerReviews(db);
    const existing = prior.find((review) => review.assignmentId === item.id && review.reviewer === session.studentId);
    if (existing) return ok({ review: existing, idempotent: true });
    const review = { assignmentId: item.id, reviewer: session.studentId, courseId: cid, score, comment };
    patchMeta({ peerReviews: [...prior, review] });
    return ok({ review, idempotent: false });
  }},
  { method: 'GET', pattern: '/courses/:cid/assignments', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const items = db.assignments.filter((a) => a.courseId === cid).map((a) => {
      const report = [...db.dedupReports].reverse().find((r) => r.assignmentId === a.id && r.courseId === cid);
      return { ...a, report: report ? viewReport(db, a, report) : null };
    });
    return ok(paginate(items, ctx.query));
  }},
  { method: 'GET', pattern: '/courses/:cid/assignments/:aid/dedup', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const a = courseObject(db.assignments, ctx.params.aid, cid, '作业不存在');
    const library = String(ctx.query.library ?? 'ALL');
    const reports = db.dedupReports.filter((r) => r.assignmentId === a.id && r.courseId === ctx.params.cid);
    const latest = [...reports].reverse().find((r) => r.library === library) ?? [...reports].reverse().find((r) => r.library === 'ALL') ?? [...reports].reverse()[0];
    if (!latest) throw new MockError(404, 'NOT_FOUND', '查重报告不存在');
    return ok({ assignment: a, report: viewReport(db, a, latest), libraries: LIBRARIES, versions: reports.length });
  }},
  { method: 'POST', pattern: '/courses/:cid/dedup/recheck', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const assignment = courseObject(db.assignments, String(ctx.body?.assignmentId ?? ''), cid, '作业不存在');
    return ok({ assignment, report: runDetection(db, assignment, readLibrary(ctx), ctx), libraries: LIBRARIES });
  }},
  { method: 'POST', pattern: '/courses/:cid/dedup/sources', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const sourceType = String(ctx.body?.sourceType ?? '');
    const library = ({ 图书: 'BOOK', 报纸: 'NON_BOOK', 期刊: 'NON_BOOK', 网络文档: 'NON_BOOK', 法律法规: 'LAW', 自建库: 'SELF' } as Record<string, string>)[sourceType];
    const title = String(ctx.body?.title ?? '').trim();
    const text = String(ctx.body?.text ?? '').trim();
    if (!library || !title || text.length < 50 || text.length > 50000) throw new MockError(422, 'VALIDATION_FAILED', '请输入来源类别、标题和 50–50000 字全文');
    const sources = importedDedupSources(db);
    const existing = sources.find((source) => source.courseId === cid && source.title === title && source.sourceType === sourceType);
    const source = { id: existing?.id ?? crypto.randomUUID(), courseId: cid, library, sourceType, title, text };
    patchMeta({ dedupSources: [...sources.filter((item) => item.id !== source.id), source] });
    return ok({ id: source.id, title, characters: text.length });
  }},
  { method: 'POST', pattern: '/courses/:cid/dedup/compare', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const left = courseObject(db.assignments, String(ctx.body?.leftId ?? ''), cid, '未找到左侧作业');
    const right = courseObject(db.assignments, String(ctx.body?.rightId ?? ''), cid, '未找到右侧作业');
    if (left.id === right.id) throw new MockError(422, 'VALIDATION_FAILED', '请选两份不同作业');
    return ok({ left, right, ...compareSources(left.content, [{ id: right.id, courseId: cid, library: 'SELF', sourceType: '自建库', title: right.title, text: right.content }]) });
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
    const existing = assignmentId ? courseObject(db.assignments, assignmentId, cid, '作业不存在') : null;
    const content = existing?.content ?? String(ctx.body?.content ?? '').trim();
    const maxLength = ctx.body?.inputMode === 'file' || existing ? 50000 : 10000;
    if (content.length < 50 || content.length > maxLength) throw new MockError(422, 'VALIDATION_FAILED', `检测内容须为 50–${maxLength} 字`);
    const library = readLibrary(ctx);
    const studentId = String(ctx.body?.studentId ?? 'STU-01');
    const student = existing ? null : courseObject(db.students, studentId, cid, '请选择提交学生');
    const assignment = existing ?? { id: crypto.randomUUID(), courseId: cid, studentId, studentName: student!.name, title: String(ctx.body?.title ?? '粘贴文本').trim().slice(0, 200) || '课程作业', content, submittedAt: db.meta.teachingNow };
    if (!existing) createItem('assignments', assignment);
    const report = runDetection(db, assignment, library, ctx);
    return ok({ assignment, report, libraries: LIBRARIES, notice: report.hits.length ? `已定位 ${report.hits.length} 处相似段` : '未发现相似内容' });
  }},
  { method: 'GET', pattern: '/courses/:cid/dedup/reports/:rid/export', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid, course } = courseOf(ctx);
    const report = db.dedupReports.find((r) => r.id === ctx.params.rid && r.courseId === cid);
    if (!report) throw new MockError(404, 'NOT_FOUND', '查重报告不存在');
    const assignment = courseObject(db.assignments, report.assignmentId, cid, '作业不存在');
    return ok({ report: viewReport(db, assignment, report), assignment, courseName: course.name, fileName: `${course.name}_查重报告_${new Date(db.meta.teachingNow).toISOString().slice(0, 10).replace(/-/g, '')}`, stamp: { reportNo: report.id, checkedAt: report.createdAt, checker: ctx.session?.userId ?? 'T-01', status: '检测完成' } });
  }},
  { method: 'POST', pattern: '/courses/:cid/answer-sheets/:sheetId/ai-grade', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const s = courseObject(db.answerSheets, ctx.params.sheetId, cid, '答卷不存在');
    const qid = String(ctx.body?.questionId ?? s.answers.find((answer) => db.questions.some((q) => q.id === answer.questionId && q.type === 'short_answer'))?.questionId ?? '');
    const question = courseObject(db.questions, qid, cid, '主观题不存在');
    if (question.type !== 'short_answer') throw new MockError(422, 'VALIDATION_FAILED', '请选择主观题');
    const rubric = ctx.body?.rubricPoints ? parseRubric(ctx.body.rubricPoints) : question.rubricPoints;
    if (!rubric?.length) throw new MockError(422, 'VALIDATION_FAILED', '请先配置评分点');
    const studentAnswer = String(ctx.body?.answerText ?? s.answers.find((answer) => answer.questionId === question.id)?.answer ?? '').trim();
    if (!studentAnswer || studentAnswer.length > 8000) throw new MockError(422, 'VALIDATION_FAILED', '请输入 1–8000 字学生答案');
    const grade = gradeWithRubric(studentAnswer, rubric);
    const referenceScore = question.referenceAnswer ? gradeWithRubric(question.referenceAnswer, rubric).total : null;
    const result = { ...grade, sheetId: s.id, questionId: qid, referenceScore, diff: referenceScore === null ? null : Math.round(Math.abs(grade.total - referenceScore) * 10) / 10, basis: 'rule' as const, reviewStatus: 'pending' as const, createdAt: db.meta.teachingNow };
    if (ctx.body?.rubricPoints) patchItem('questions', qid, { rubricPoints: rubric });
    patchItem('answerSheets', s.id, { aiGrade: result }, { actor: ctx.session?.userId ?? 'unknown', action: '规则评分', detail: s.id });
    return ok({ result, question, canApply: s.answers.some((answer) => answer.questionId === qid) });
  }},
  { method: 'GET', pattern: '/courses/:cid/dedup/libraries', handler: () => ok(LIBRARIES) },
];

function questionStats(db: ReturnType<typeof getDb>, cid: string) {
  const scoped = db.questions.filter((q) => q.courseId === cid);
  const byType = scoped.reduce((acc, q) => { acc[q.type] = (acc[q.type] ?? 0) + 1; return acc; }, {} as Record<string, number>);
  const byKp = scoped.reduce((acc, q) => { acc[q.kpId] = (acc[q.kpId] ?? 0) + 1; return acc; }, {} as Record<string, number>);
  return { total: scoped.length, byType, byKp, kpCount: Object.keys(byKp).length, pointNames: Object.fromEntries(db.kps.filter((kp) => kp.courseId === cid).map((kp) => [kp.id, kp.name])) };
}


function readLibrary(ctx: Ctx) {
  const library = String(ctx.body?.library ?? 'ALL');
  if (!LIBRARIES.some((entry) => entry.key === library)) throw new MockError(422, 'VALIDATION_FAILED', '请选择有效的全文库');
  return library;
}

function samePaperSet(base: Paper, other: Paper) {
  const setKey = (id: string) => id.replace(/-[A-Z](?=-\d+$|$)/, '');
  return base.courseId === other.courseId && base.id !== other.id && setKey(base.id) === setKey(other.id);
}

function runDetection(db: ReturnType<typeof getDb>, assignment: Assignment, library: string, ctx: Ctx) {
  const started = performance.now();
  const result = compareAssignment(db, assignment.courseId, assignment.content, library, assignment.id);
  const versions = db.dedupReports.filter((item) => item.assignmentId === assignment.id && item.library === library);
  const version = Math.max(0, ...versions.map((item) => item.version)) + 1;
  const report: DedupReport = { id: `DEDUP-${assignment.id}-${library}-v${version}`, assignmentId: assignment.id, courseId: assignment.courseId, library, ...result, createdAt: db.meta.teachingNow, version, ...{ characterCount: assignment.content.length, elapsedMs: Math.round(performance.now() - started) } };
  return createItem('dedupReports', report, { actor: ctx.session?.userId ?? 'unknown', action: '查重检测', detail: assignment.title }) as DedupReport;
}

function viewReport(db: ReturnType<typeof getDb>, assignment: Assignment, report: DedupReport) {
  if ('elapsedMs' in report) return report;
  const started = performance.now();
  const result = compareAssignment(db, assignment.courseId, assignment.content, report.library, assignment.id);
  return { ...report, ...result, characterCount: assignment.content.length, elapsedMs: Math.round(performance.now() - started) };
}

function publicExam(exam: Exam) {
  const { accessCode, ipAllowlist, ...safe } = exam;
  return safe;
}

function examTotal(answers: { score: number | null }[]) {
  return Math.round(answers.reduce((sum, answer) => sum + (answer.score ?? 0), 0) / Math.max(answers.length, 1) * 100) / 10;
}

function examRoster(db: ReturnType<typeof getDb>, cid: string, examId: string) {
  return db.students.filter((student) => student.courseId === cid).map((student) => {
    const events = db.proctorEvents.filter((event) => event.examId === examId && event.studentId === student.id);
    const started = events.find((event) => event.type === '开考');
    const submitted = events.some((event) => event.type === '提交答卷');
    return { studentId: student.id, name: student.name, status: submitted ? '已提交' : started ? '进行中' : '未开始', ip: started?.detail.match(/^来源 IP (.+)$/)?.[1] ?? '—', switches: events.filter((event) => event.type === '切屏').length };
  });
}

function requireStarted(db: ReturnType<typeof getDb>, exam: Exam, studentId: string | null) {
  if (!studentId || !db.proctorEvents.some((event) => event.examId === exam.id && event.studentId === studentId && event.type === '开考')) throw new MockError(403, 'FORBIDDEN', '请先校验考试码并开始考试');
}

function ipv4(value: string) {
  const octets = value.split('.');
  if (octets.length !== 4 || octets.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return null;
  return octets.reduce((address, part) => (address << 8) | Number(part), 0) >>> 0;
}

function permitsIp(ip: string, range: string) {
  const [addr, bits = '32'] = range.split('/');
  const lhs = ipv4(ip), rhs = ipv4(addr), width = Number(bits);
  if (lhs === null || rhs === null || !Number.isInteger(width) || width < 0 || width > 32) return false;
  return width === 0 || (lhs >>> (32 - width)) === (rhs >>> (32 - width));
}

function parseRubric(value: unknown): RubricPoint[] {
  if (!Array.isArray(value) || value.length < 4 || value.length > 6) throw new MockError(422, 'VALIDATION_FAILED', '请输入 4–6 个得分点');
  const points = value.map((item) => ({ point: String(item?.point ?? '').trim(), max: Number(item?.max), keywords: Array.isArray(item?.keywords) ? [...new Set<string>(item.keywords.map((keyword: unknown) => String(keyword).trim()).filter(Boolean))] : [] }));
  if (points.some((point) => !point.point || !Number.isFinite(point.max) || point.max <= 0 || !point.keywords.length) || points.reduce((sum, point) => sum + point.max, 0) !== 100) throw new MockError(422, 'VALIDATION_FAILED', '得分点必须填写名称和关键词，满分合计须为 100');
  return points;
}


interface PeerReview { assignmentId: string; courseId: string; reviewer: string; score: number; comment: string }
function readPeerReviews(db: ReturnType<typeof getDb>) {
  return (db.meta as typeof db.meta & { peerReviews?: PeerReview[] }).peerReviews ?? [];
}
function peerResults(db: ReturnType<typeof getDb>, cid: string) {
  const reviews = readPeerReviews(db).filter((review) => review.courseId === cid);
  const items = db.peerAssignments.filter((item) => item.courseId === cid);
  const students = db.students.filter((item) => item.courseId === cid);
  return items.filter((item) => students.some((student) => student.id === item.studentId)).map((item) => {
    const incoming = reviews.filter((review) => review.assignmentId === item.id);
    const submittedCount = reviews.filter((review) => review.reviewer === item.studentId).length;
    const reviewerCount = items.filter((other) => other.studentId !== item.studentId && students.some((student) => student.id === other.studentId)).length;
    const score = incoming.length ? Math.round(incoming.reduce((sum, review) => sum + review.score, 0) * 10 / incoming.length) / 10 : 0;
    return { ...item, score, submittedCount, reviewerCount, studentName: students.find((student) => student.id === item.studentId)?.name ?? '' };
  });
}
