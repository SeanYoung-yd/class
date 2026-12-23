import type { Route } from '../router';
import type { Annotation, Assignment, DedupReport, Paper, RubricPoint } from '@/types/domain';
import { getDb, patchItem, patchMeta, createItem, createItems, deleteItem } from '../db';
import { ok, courseOf, requireTeacher, requireSession, num, operationRequestId, paginate, MockError, courseObject, type Ctx } from './util';
import { generatePapers, paperDiff } from '../rules';
import { answerSheetQuestion, examRoutes, examTotal, paperEditLocked, settleExamSubmissions } from './exam';
import { isPaperRatePercent, PAPER_RATE_INPUT_MESSAGE, type PaperBatch } from '@/domain/papers';
import { compareAssignment, compareDocuments, courseDedupDocuments, importedDedupSources } from '@/features/dedup/compare';
import { detectionCharacterCount, MAX_DETECTION_CHARACTERS, MAX_SOURCE_CHARACTERS, MIN_DETECTION_CHARACTERS } from '@/features/dedup/model';
import { gradeWithRubric } from '@/features/exam/rubric';
import { ANSWER_SHEET_IMAGE_HINT, validAnswerSheetImage } from '@/domain/grading';

function gradeScore(value: unknown, max: number, title: string) {
  const score = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
  if (!Number.isFinite(score) || score < 0 || score > max) throw new MockError(422, 'VALIDATION_FAILED', `${title}必须在 0–${max} 之间`);
  return Math.round(score * 10) / 10;
}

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
    const usableOnly = ctx.query.usableOnly === true || ctx.query.usableOnly === 'true';
    const items = db.papers.filter((p) => p.courseId === cid && (!usableOnly || p.items.length)).map((p) => ({ ...p, items: undefined, itemCount: p.items.length }));
    if (usableOnly) items.reverse();
    return ok(paginate(items, { ...ctx.query, pageSize: ctx.query.pageSize ?? 20 }), { total: items.length });
  }},
  { method: 'GET', pattern: '/courses/:cid/paper-batches', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const groups = new Map<string, Paper[]>();
    for (const paper of db.papers.slice().reverse()) {
      if (paper.courseId !== cid || !paper.items.length || !/-R\d+-[A-Z]-\d+$/.test(paper.id)) continue;
      const id = paperSetKey(paper.id);
      const group = groups.get(id) ?? [];
      group.push(paper);
      groups.set(id, group);
    }
    const items: PaperBatch[] = [...groups].map(([id, group]) => {
      const ordered = group.sort((a, b) => a.setNo - b.setNo);
      const pairwise = ordered.flatMap((paper, index) => ordered.slice(index + 1).map((other) => paperDiff(paper, other)));
      return {
        id, pairwise, createdAt: ordered[0].createdAt,
        papers: ordered.map(({ items: questions, ...paper }) => paper),
        uniqueQuestionCount: new Set(ordered.flatMap((paper) => paper.items.map((item) => item.questionId))).size
      };
    });
    const selected = items.find((batch) => batch.id === ctx.query.batchId);
    return ok({ ...paginate(items, ctx.query), selected });
  }},
  { method: 'POST', pattern: '/courses/:cid/papers/generate', handler: (ctx) => {
    const teacher = requireTeacher(ctx); const { db, cid, course } = courseOf(ctx);
    const setCount = ctx.body?.setCount === undefined ? 3 : Number(ctx.body.setCount);
    if (!Number.isInteger(setCount) || setCount < 1 || setCount > 10) throw new MockError(422, 'VALIDATION_FAILED', '套数必须为 1–10 的整数');
    const usesPercent = ctx.body?.repeatRatePercent !== undefined;
    const raw: unknown = usesPercent ? ctx.body.repeatRatePercent : (ctx.body?.repeatRate ?? 0.2);
    const value = typeof raw === 'string' && raw.trim() ? Number(raw) : raw;
    if (typeof value !== 'number' || (usesPercent && !isPaperRatePercent(value))) throw new MockError(422, 'PAPER_RATE_INVALID', PAPER_RATE_INPUT_MESSAGE);
    const repeatRate = usesPercent ? value / 100 : value;
    const newBatch = ctx.body?.newBatch === true;
    const requestId = newBatch ? operationRequestId(ctx) : undefined;
    const seed = Math.trunc(num(ctx.body?.seed, newBatch ? crypto.getRandomValues(new Uint32Array(1))[0] : 20261209));
    const coursePrefix = course.shell ? `PAPER-${cid.replace(/^COURSE-/, '')}` : 'PAPER';
    const idPrefix = newBatch ? `${coursePrefix}-${(requestId ?? crypto.randomUUID()).replace(/-/g, '')}` : coursePrefix;
    const previous = requestId ? db.papers.filter((paper) => paper.courseId === cid && paper.id.startsWith(`${idPrefix}-R`)) : [];
    if (previous.length) {
      const first = previous[0];
      const pairwise = previous.flatMap((paper, index) => previous.slice(index + 1).map((other) => paperDiff(paper, other)));
      return ok({ ok: true, papers: previous, batchId: paperSetKey(first.id), pairwise,
        repeatRateRequested: first.repeatRateRequested, repeatRateActual: first.repeatRateActual,
        repeatRateBasis: first.repeatRateBasis, crossSetRepeatRate: first.crossSetRepeatRate,
        intraSetRepeatRate: first.intraSetRepeatRate, sharedCount: first.sharedCount, seed: first.seed,
        notice: '此批试卷已保存' });
    }
    const result = generatePapers(db, { setCount, repeatRate, courseId: cid, kpIds: ctx.body?.kpIds, seed, idPrefix });
    if (!result.ok || !result.papers) throw new MockError(422, result.code ?? 'VALIDATION_FAILED', result.message ?? '组卷失败', result.details);
    const createdAt = newBatch ? new Date().toISOString() : db.meta.teachingNow;
    const papers = result.papers.map((p) => ({ ...p, createdAt }));
    if (!newBatch && papers.some((paper) => paperEditLocked(db, cid, paper.id))) {
      throw new MockError(422, 'VALIDATION_FAILED', '该批试卷已用于发布的考试，请生成新批次');
    }
    if (newBatch) {
      if (result.emptyBank) throw new MockError(422, 'PAPER_BANK_INSUFFICIENT', '当前课程题库为空，请先建设题库');
      createItems('papers', papers, { actor: teacher.userId, action: '保存组卷', detail: `${papers.length} 套 · ${Math.round(repeatRate * 100)}%` });
    } else for (const fixed of papers) {
      const existing = db.papers.find((x) => x.id === fixed.id && x.courseId === cid);
      if (existing) patchItem('papers', existing.id, fixed, { actor: ctx.session?.userId ?? 'unknown', action: '重新生成试卷', detail: `${fixed.name} seed=${seed}` });
      else createItem('papers', fixed, { actor: ctx.session?.userId ?? 'unknown', action: '生成试卷', detail: `${fixed.name} n=${fixed.questionCount} r=${fixed.repeatRateActual}` });
    }
    return ok({ ...result, papers, batchId: paperSetKey(papers[0].id), notice: result.emptyBank ? '当前课程题库为空，请先建设题库后再生成' : `已按 ${Math.round(repeatRate * 100)}% 自动推导题量并保存 ${papers.length} 套试卷` });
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
    return ok({ ...p, items, pairwise, paperLocked: paperEditLocked(db, cid, p.id), diffDefinition: '每套独有题 = 单套题量 − 共同题；两套差异合计 = 2 × 每套独有题', formula: '共同题 = 题量 × 重复率；每套独有 = 题量 − 共同题；两套差异合计 = 2 × 每套独有' });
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
    if (paperEditLocked(db, cid, paper.id)) throw new MockError(422, 'VALIDATION_FAILED', '试卷已用于发布的考试，请另行组卷后更换试题');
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
  ...examRoutes,
  { method: 'GET', pattern: '/courses/:cid/answer-sheets', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const examId = String(ctx.query.exam ?? '');
    const exams = db.exams.filter((exam) => exam.courseId === cid).map(({ id, name }) => ({ id, name }));
    if (examId && !exams.some((exam) => exam.id === examId)) throw new MockError(404, 'NOT_FOUND', '考试不存在');
    if (ctx.query.view === 'question' && !examId) {
      return ok({ ...paginate([], ctx.query), exams, questions: [], selectedQuestion: null });
    }
    settleExamSubmissions(db, cid, examId);
    const candidates = db.answerSheets.filter((sheet) => sheet.courseId === cid && (!examId || sheet.examId === examId));
    const studentExamKey = (sheet: typeof candidates[number]) => JSON.stringify([sheet.examId, sheet.studentId]);
    const live = new Set(candidates.filter((sheet) => sheet.id.startsWith('SUBMISSION-')).map(studentExamKey));
    const sheets = candidates.filter((sheet) => !/^SHEET-00\d+$/.test(sheet.id) || !live.has(studentExamKey(sheet)));
    const byId = new Map<string, { id: string; stem: string }>();
    for (const sheet of sheets) for (const { questionId } of sheet.answers) {
      if (byId.has(questionId)) continue;
      const question = answerSheetQuestion(db, sheet, questionId);
      if (question) byId.set(questionId, question);
    }
    const questions = [...byId.values()];
    const requested = questions.find((question) => question.id === ctx.query.questionId);
    const selected = ctx.query.view === 'question' ? requested ?? questions[0] : undefined;
    const matches = selected ? sheets.filter((sheet) => sheet.answers.some((answer) => answer.questionId === selected.id)) : sheets;
    const page = paginate(matches, ctx.query);
    const examNames = new Map(exams.map((exam) => [exam.id, exam.name]));
    return ok({ ...page,
      items: page.items.map(({ image, aiGrade, ...sheet }) => ({ ...sheet, examName: examNames.get(sheet.examId) ?? sheet.examId,
        sample: sheet.id.startsWith('SHEET-') })),
      exams, questions: questions.map(({ id, stem }) => ({ id, stem })), selectedQuestion: selected ?? null
    });
  }},
  { method: 'GET', pattern: '/courses/:cid/answer-sheets/:sheetId', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const s = courseObject(db.answerSheets, ctx.params.sheetId, cid, '答卷不存在');
    const questions = s.answers.map((a) => ({ ...a, maxScore: 10, question: answerSheetQuestion(db, s, a.questionId) }));
    const rubricQuestions = s.id.startsWith('SUBMISSION-')
      ? questions.flatMap(({ question }) => question?.type === 'short_answer' ? [question] : [])
      : db.questions.filter((q) => q.courseId === cid && q.type === 'short_answer');
    return ok({ ...s, maxPerQuestion: 10, rubricQuestions, questions });
  }},
  { method: 'PUT', pattern: '/courses/:cid/answer-sheets/:sheetId/grade', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const s = courseObject(db.answerSheets, ctx.params.sheetId, cid, '答卷不存在');
    const comment = String(ctx.body?.comment ?? s.comment).slice(0, 2000);
    if (ctx.body?.score === undefined) return ok(patchItem('answerSheets', s.id, { comment }, { actor: ctx.session?.userId ?? 'unknown', action: '保存阅卷评语', detail: s.id }));
    if (s.id.startsWith('SUBMISSION-')) throw new MockError(422, 'VALIDATION_FAILED', '请逐题评分，整卷得分由系统汇总');
    const score = gradeScore(ctx.body.score, 100, '分数');
    return ok(patchItem('answerSheets', s.id, { score, comment, status: '已阅' }, { actor: ctx.session?.userId ?? 'unknown', action: '阅卷打分', detail: `${s.id} ${score}` }));
  }},
  { method: 'PUT', pattern: '/courses/:cid/answer-sheets/:sheetId/answers/:qid', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const s = db.answerSheets.find((x) => x.id === ctx.params.sheetId && x.courseId === ctx.params.cid); if (!s) throw new MockError(404, 'NOT_FOUND', '答卷不存在');
    const answer = s.answers.find((a) => a.questionId === ctx.params.qid); if (!answer) throw new MockError(404, 'NOT_FOUND', '题目不在答卷中');
    const score = gradeScore(ctx.body?.score, 10, '单题得分');
    const answers = s.answers.map((a) => a.questionId === answer.questionId ? { ...a, score } : a);
    const total = answers.every((item) => item.score !== null) ? examTotal(answers) : null;
    const next = patchItem('answerSheets', s.id, { answers, score: total, status: total === null ? '待阅' : '已阅', comment: String(ctx.body?.comment ?? s.comment).slice(0, 2000) }, { actor: ctx.session?.userId ?? 'unknown', action: '按题阅卷', detail: `${answer.questionId} ${score}` });
    return ok({ ...next, questions: answers.map((a) => ({ ...a, maxScore: 10, question: answerSheetQuestion(db, s, a.questionId) })) });
  }},
  { method: 'PUT', pattern: '/courses/:cid/answer-sheets/:sheetId/image', handler: (ctx) => {
    const teacher = requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const sheet = courseObject(db.answerSheets, ctx.params.sheetId, cid, '答卷不存在');
    const image: unknown = ctx.body?.image;
    if (!validAnswerSheetImage(image)) throw new MockError(422, 'VALIDATION_FAILED', ANSWER_SHEET_IMAGE_HINT);
    if (image === sheet.image) return ok({ image });
    if (sheet.annotations.length) throw new MockError(422, 'VALIDATION_FAILED', '请先移除已有批注，再更换答卷图片');
    patchItem('answerSheets', sheet.id, { image }, { actor: teacher.userId, action: '上传答卷图片' });
    return ok({ image });
  }},
  { method: 'POST', pattern: '/courses/:cid/answer-sheets/:sheetId/annotations', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const s = courseObject(db.answerSheets, ctx.params.sheetId, cid, '答卷不存在');
    const questionId = String(ctx.body?.questionId ?? '');
    if (!s.answers.some((answer) => answer.questionId === questionId)) throw new MockError(404, 'NOT_FOUND', '题目不在答卷中');
    const note = String(ctx.body?.note ?? '').trim().slice(0, 500);
    const color = String(ctx.body?.color ?? '#C62828');
    const { x = 0.2, y = 0.2, w = 0.2, h = 0.08 } = ctx.body ?? {};
    if (!note || !/^#[0-9a-f]{6}$/i.test(color) || ![x, y, w, h].every((value) => Number.isFinite(value) && value >= 0 && value <= 1) || w <= 0 || h <= 0) {
      throw new MockError(422, 'VALIDATION_FAILED', '请输入批注内容及有效的图片位置');
    }
    const a: Annotation = { id: `ANN-${crypto.randomUUID()}`, questionId, x: Math.min(x, 1 - w), y: Math.min(y, 1 - h), w, h, color, note };
    return ok(patchItem('answerSheets', s.id, { annotations: [...s.annotations, a] }, { actor: ctx.session?.userId ?? 'unknown', action: '新增批注', detail: a.note }));
  }},
  { method: 'DELETE', pattern: '/courses/:cid/answer-sheets/:sheetId/annotations/:aid', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const s = courseObject(db.answerSheets, ctx.params.sheetId, cid, '答卷不存在');
    return ok(patchItem('answerSheets', s.id, { annotations: s.annotations.filter((a) => a.id !== ctx.params.aid) }, { actor: ctx.session?.userId ?? 'unknown', action: '删除批注', detail: ctx.params.aid }));
  }},
  { method: 'GET', pattern: '/courses/:cid/assignments', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const items = db.assignments.filter((a) => a.courseId === cid).map((a) => {
      const report = [...db.dedupReports].reverse().find((r) => r.assignmentId === a.id && r.courseId === cid);
      return { ...a, report: report ? viewReport(a, report) : null };
    });
    return ok(paginate(items, ctx.query));
  }},
  { method: 'GET', pattern: '/courses/:cid/assignments/:aid/dedup', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const a = courseObject(db.assignments, ctx.params.aid, cid, '作业不存在');
    const library = String(ctx.query.library ?? 'ALL');
    const reports = db.dedupReports.filter((r) => r.assignmentId === a.id && r.courseId === ctx.params.cid);
    const latest = [...reports].reverse().find((r) => r.library === library) ?? [...reports].reverse().find((r) => r.library === 'ALL') ?? [...reports].reverse()[0];
    if (!latest) throw new MockError(404, 'NOT_FOUND', '查重报告不存在');
    return ok({ assignment: a, report: viewReport(a, latest), libraries: LIBRARIES, versions: reports.length });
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
    const characters = detectionCharacterCount(text);
    if (!library || !title || characters < MIN_DETECTION_CHARACTERS || characters > MAX_SOURCE_CHARACTERS) throw new MockError(422, 'VALIDATION_FAILED', '请输入来源类别、标题和 50–50000 字全文');
    const sources = importedDedupSources(db);
    const existing = sources.find((source) => source.courseId === cid && source.title === title && source.sourceType === sourceType);
    const source = { id: existing?.id ?? crypto.randomUUID(), courseId: cid, library, sourceType, title, text };
    patchMeta({ dedupSources: [...sources.filter((item) => item.id !== source.id), source] });
    return ok({ id: source.id, title, characters });
  }},
  { method: 'GET', pattern: '/courses/:cid/dedup/documents', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    return ok(courseDedupDocuments(db, cid).map(({ key, id, title, label }) => ({ key, id, title, label })));
  }},
  { method: 'POST', pattern: '/courses/:cid/dedup/compare', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const documents = courseDedupDocuments(db, cid);
    const leftKey = ctx.body?.leftKey ?? `assignment:${String(ctx.body?.leftId ?? '')}`;
    const rightKey = ctx.body?.rightKey ?? `assignment:${String(ctx.body?.rightId ?? '')}`;
    const left = documents.find((item) => item.key === leftKey);
    const right = documents.find((item) => item.key === rightKey);
    if (!left || !right) throw new MockError(404, 'NOT_FOUND', '请选择当前课程中的文献');
    if (left.key === right.key) throw new MockError(422, 'VALIDATION_FAILED', '请选择两篇不同文献');
    const comparison = compareDocuments(left, right, cid);
    const leftAssignment = db.assignments.find((item) => item.courseId === cid && `assignment:${item.id}` === left.key);
    const rightAssignment = db.assignments.find((item) => item.courseId === cid && `assignment:${item.id}` === right.key);
    return ok({ ...comparison, left: { ...leftAssignment, ...left }, right: { ...rightAssignment, ...right } });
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
    const assignment = { id: `ASSIGN-${crypto.randomUUID()}`, courseId: cid, studentId, studentName: student.name, title: String(ctx.body?.title ?? '课程作业'), content, submittedAt: db.meta.teachingNow };
    createItem('assignments', assignment, { actor: ctx.session?.userId ?? 'unknown', action: '导入作业', detail: assignment.title });
    return ok({ assignment, idempotent: false, message: '作业已导入，可开始查重' });
  }},
  { method: 'POST', pattern: '/courses/:cid/dedup/detect', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const assignmentId = String(ctx.body?.assignmentId ?? '');
    const existing = assignmentId ? courseObject(db.assignments, assignmentId, cid, '作业不存在') : null;
    const content = existing?.content ?? String(ctx.body?.content ?? '').trim();
    const maxLength = existing ? MAX_SOURCE_CHARACTERS : MAX_DETECTION_CHARACTERS;
    const characters = detectionCharacterCount(content);
    if (characters < MIN_DETECTION_CHARACTERS || characters > maxLength) throw new MockError(422, 'VALIDATION_FAILED', `检测内容须为 ${MIN_DETECTION_CHARACTERS}–${maxLength} 字`);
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
    return ok({ report: viewReport(assignment, report), assignment, courseName: course.name, fileName: `${course.name}_查重报告_${new Date(db.meta.teachingNow).toISOString().slice(0, 10).replace(/-/g, '')}`, stamp: { reportNo: report.id, checkedAt: report.createdAt, checker: ctx.session?.userId ?? 'T-01', status: '检测完成' } });
  }},
  { method: 'POST', pattern: '/courses/:cid/answer-sheets/:sheetId/ai-grade', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const s = courseObject(db.answerSheets, ctx.params.sheetId, cid, '答卷不存在');
    const qid = String(ctx.body?.questionId ?? s.answers.find((answer) => answerSheetQuestion(db, s, answer.questionId)?.type === 'short_answer')?.questionId ?? '');
    const question = answerSheetQuestion(db, s, qid);
    if (!question) throw new MockError(404, 'NOT_FOUND', '主观题不存在');
    if (question.type !== 'short_answer') throw new MockError(422, 'VALIDATION_FAILED', '请选择主观题');
    const rubric = ctx.body?.rubricPoints ? parseRubric(ctx.body.rubricPoints) : question.rubricPoints;
    if (!rubric?.length) throw new MockError(422, 'VALIDATION_FAILED', '请先配置评分点');
    const studentAnswer = String(ctx.body?.answerText ?? s.answers.find((answer) => answer.questionId === question.id)?.answer ?? '').trim();
    if (!studentAnswer || studentAnswer.length > 8000) throw new MockError(422, 'VALIDATION_FAILED', '请输入 1–8000 字学生答案');
    const grade = gradeWithRubric(studentAnswer, rubric);
    const referenceScore = question.referenceAnswer ? gradeWithRubric(question.referenceAnswer, rubric).total : null;
    const result = { ...grade, sheetId: s.id, questionId: qid, answerText: studentAnswer, rubricPoints: rubric, referenceScore, diff: referenceScore === null ? null : Math.round(Math.abs(grade.total - referenceScore) * 10) / 10, basis: 'rule' as const, reviewStatus: 'pending' as const, createdAt: db.meta.teachingNow };
    if (ctx.body?.rubricPoints && !s.id.startsWith('SUBMISSION-')) patchItem('questions', qid, { rubricPoints: rubric });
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

function paperSetKey(id: string) {
  return id.replace(/-[A-Z](?=-\d+$|$)/, '');
}

function samePaperSet(base: Paper, other: Paper) {
  return base.courseId === other.courseId && base.id !== other.id && paperSetKey(base.id) === paperSetKey(other.id);
}

function runDetection(db: ReturnType<typeof getDb>, assignment: Assignment, library: string, ctx: Ctx) {
  const started = performance.now();
  const result = compareAssignment(db, assignment.courseId, assignment.content, library, assignment.id);
  const versions = db.dedupReports.filter((item) => item.assignmentId === assignment.id && item.library === library);
  const version = Math.max(0, ...versions.map((item) => item.version)) + 1;
  const report: DedupReport = { id: `DEDUP-${assignment.id}-${library}-v${version}`, assignmentId: assignment.id, courseId: assignment.courseId, library, ...result, createdAt: db.meta.teachingNow, version, ...{ characterCount: detectionCharacterCount(assignment.content), elapsedMs: Math.round(performance.now() - started) } };
  return createItem('dedupReports', report, { actor: ctx.session?.userId ?? 'unknown', action: '查重检测', detail: assignment.title }) as DedupReport;
}

function viewReport(assignment: Assignment, report: DedupReport) {
  return { ...report, characterCount: report.characterCount ?? detectionCharacterCount(assignment.content) };
}

function parseRubric(value: unknown): RubricPoint[] {
  if (!Array.isArray(value) || value.length < 4 || value.length > 6) throw new MockError(422, 'VALIDATION_FAILED', '请输入 4–6 个得分点');
  const points = value.map((item) => ({ point: String(item?.point ?? '').trim(), max: Number(item?.max), keywords: Array.isArray(item?.keywords) ? [...new Set<string>(item.keywords.map((keyword: unknown) => String(keyword).trim()).filter(Boolean))] : [] }));
  if (points.some((point) => !point.point || !Number.isFinite(point.max) || point.max <= 0 || !point.keywords.length) || points.reduce((sum, point) => sum + point.max, 0) !== 100) throw new MockError(422, 'VALIDATION_FAILED', '得分点必须填写名称和关键词，满分合计须为 100');
  return points;
}
