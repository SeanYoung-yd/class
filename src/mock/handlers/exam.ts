import type { AnswerSheet, DB, Exam, ExamPaperItem, ProctorEvent, SessionUser } from '@/types/domain';
import { getTeachingNow } from '@/domain/clock';
import { validAnswerSheetImage } from '@/domain/grading';
import type { Route } from '../router';
import { createItem, patchItem, patchMeta, recordExamProgress } from '../db';
import { validateExamWindow } from '../rules';
import { courseObject, courseOf, MockError, ok, operationRequestId, paginate, requireTeacher, type Ctx } from './util';

const EXAMS = '/courses/:cid/exams';
const MINUTE = 60_000;

type ScheduledExam = Exam;
type ExamEvent = ProctorEvent;
type ExamAttempt = { startedAt: string; deadlineMs: number; ip: string; answers: Record<string, string> };

function attempts(db: DB) {
  return (db.meta.examAttempts ?? {}) as Record<string, ExamAttempt>;
}

function attemptKey(exam: Exam, studentId: string) {
  return JSON.stringify([exam.courseId, exam.id, studentId]);
}

function persistAttempt(db: DB, exam: Exam, studentId: string, attempt: ExamAttempt) {
  patchMeta({ examAttempts: { ...attempts(db), [attemptKey(exam, studentId)]: attempt } });
}

function examEvents(db: DB, exam: Exam, studentId?: string): ExamEvent[] {
  return db.proctorEvents.filter((event) => event.examId === exam.id && (!studentId || event.studentId === studentId));
}

export function examEditLocked(db: DB, exam: Exam) {
  const saved = attempts(db);
  return exam.status === '已结束' || examEvents(db, exam).some(({ type }) => type === '开考' || type === '提交答卷') ||
    db.students.some((student) => student.courseId === exam.courseId && Boolean(saved[attemptKey(exam, student.id)])) ||
    db.answerSheets.some((sheet) => sheet.examId === exam.id && sheet.courseId === exam.courseId && sheet.id.startsWith('SUBMISSION-'));
}

export function paperEditLocked(db: DB, cid: string, pid: string) {
  return db.exams.some((exam) => exam.courseId === cid && exam.paperId === pid &&
    (exam.status !== '未发布' || examEditLocked(db, exam)));
}

function captureSummary(event: ExamEvent) {
  const { image, ...summary } = event;
  return { ...summary, hasImage: Boolean(image) };
}

function getExam(ctx: Ctx) {
  const course = courseOf(ctx);
  const exam: ScheduledExam = courseObject(course.db.exams, ctx.params.eid, course.cid, '考试不存在');
  return { ...course, exam };
}

function studentFor(db: DB, cid: string, session: SessionUser) {
  if (session.role !== 'student' || !session.studentId) throw new MockError(403, 'FORBIDDEN', '请使用学生账号参加考试');
  return courseObject(db.students, session.studentId, cid, '学生不存在');
}

function examNow(db: DB, exam: ScheduledExam, wallTime = Date.now()) {
  const baseline = Date.parse(getTeachingNow(db));
  const startedAt = Date.parse(exam.clockStartedAt ?? '');
  const originalTeachingTime = Date.parse(exam.clockTeachingAt ?? '');
  return Number.isFinite(startedAt) && Number.isFinite(originalTeachingTime)
    ? new Date(Math.max(baseline, originalTeachingTime + Math.max(0, wallTime - startedAt))).toISOString()
    : getTeachingNow(db);
}

function examStatus(exam: Exam, now: string) {
  if (exam.status === '未发布' || exam.status === '已结束') return exam.status;
  const time = Date.parse(now);
  if (time < Date.parse(exam.startAt)) return '未开始';
  return time >= Date.parse(exam.endAt) ? '已结束' : '进行中';
}

function publicExam(exam: ScheduledExam, now: string) {
  const { accessCode, ipAllowlist, clockStartedAt, clockTeachingAt, paperSnapshot, ...safe } = exam;
  return { ...safe, status: examStatus(exam, now) };
}

function durationMs(exam: Exam, startAt: string) {
  return Math.max(0, Math.min(exam.durationMin * MINUTE, Date.parse(exam.endAt) - Date.parse(startAt)));
}

function getAttempt(db: DB, exam: ScheduledExam, studentId: string) {
  const saved = attempts(db)[attemptKey(exam, studentId)];
  if (saved) return saved;
  const legacyStart = examEvents(db, exam, studentId).find((event) => event.type === '开考');
  if (!legacyStart) return null;
  // Legacy events contain the teaching timestamp and no wall-clock deadline.
  const teachingDeadline = Date.parse(legacyStart.at) + durationMs(exam, legacyStart.at);
  const deadlineMs = Date.now() + Math.max(0, teachingDeadline - Date.parse(examNow(db, exam)));
  const migrated = { startedAt: legacyStart.at, deadlineMs, ip: legacyStart.detail.match(/^来源 IP (.+)$/)?.[1] ?? '', answers: {} };
  persistAttempt(db, exam, studentId, migrated);
  return migrated;
}

function submissionFor(db: DB, exam: Exam, studentId: string) {
  return db.answerSheets.find((sheet) => sheet.id === `SUBMISSION-${exam.id}-${studentId}` && sheet.courseId === exam.courseId);
}

function examQuestions(db: DB, exam: Pick<Exam, 'paperId' | 'courseId' | 'paperSnapshot'>): ExamPaperItem[] {
  if (exam.paperSnapshot) return exam.paperSnapshot;
  const paper = courseObject(db.papers, exam.paperId, exam.courseId, '试卷不存在');
  return paper.items.map((item) => ({ ...item, question: structuredClone(courseObject(db.questions, item.questionId, exam.courseId, '试题不存在')) }));
}

function freezeExamPaper(db: DB, exam: Exam) {
  const current = exam.paperSnapshot ? exam : courseObject(db.exams, exam.id, exam.courseId, '考试不存在');
  if (current.paperSnapshot) return current;
  return patchItem('exams', exam.id, { paperSnapshot: examQuestions(db, current) }) as Exam;
}

export function answerSheetQuestion(db: DB, sheet: AnswerSheet, qid: string) {
  const exam = db.exams.find((item) => item.id === sheet.examId && item.courseId === sheet.courseId);
  if (exam && sheet.id.startsWith('SUBMISSION-')) {
    return freezeExamPaper(db, exam).paperSnapshot?.find((item) => item.questionId === qid)?.question;
  }
  return db.questions.find((item) => item.id === qid && item.courseId === sheet.courseId);
}

function examAnswers(db: DB, exam: Exam, input: unknown): Record<string, string> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new MockError(422, 'VALIDATION_FAILED', '请提交有效的答题内容');
  const values = input as Record<string, unknown>;
  return Object.fromEntries(examQuestions(db, exam).flatMap(({ questionId }) => {
    const value = values[questionId];
    return typeof value === 'string' ? [[questionId, value.slice(0, 8000)]] : [];
  }));
}

function updatedAnswers(db: DB, exam: Exam, attempt: ExamAttempt, body: Ctx['body']) {
  if (body?.changes !== undefined) return { ...attempt.answers, ...examAnswers(db, exam, body.changes) };
  return body?.answers === undefined ? attempt.answers : examAnswers(db, exam, body.answers);
}

function submissionResult(sheet: AnswerSheet) {
  return { id: sheet.id, score: sheet.score, status: sheet.status, comment: sheet.comment,
    answers: Object.fromEntries(sheet.answers.map((answer) => [answer.questionId, answer.answer])) };
}

export function examTotal(answers: { score: number | null }[]) {
  return Math.round(answers.reduce((sum, answer) => sum + (answer.score ?? 0), 0) / Math.max(answers.length, 1) * 100) / 10;
}

function submitAnswers(db: DB, exam: ScheduledExam, studentId: string, answers: Record<string, string>, timeout: boolean) {
  const student = courseObject(db.students, studentId, exam.courseId, '学生不存在');
  const normalize = (answer: string) => answer.trim().toUpperCase().split(/[,，]/).map((part) => part.trim()).sort().join(',');
  const graded = examQuestions(db, exam).map(({ questionId, question }) => {
    const answer = (answers[questionId] ?? '').trim();
    const score = !answer ? 0 : question.type === 'short_answer' ? null : normalize(answer) === normalize(question.answer) ? 10 : 0;
    return { questionId, answer, score };
  });
  const pending = graded.some((answer) => answer.score === null);
  const sheet: AnswerSheet = {
    id: `SUBMISSION-${exam.id}-${student.id}`,
    courseId: exam.courseId, examId: exam.id, studentId, studentName: student.name,
    status: pending ? '待阅' : '已阅', score: pending ? null : examTotal(graded),
    comment: '', annotations: [], image: '', answers: graded
  };
  recordExamProgress({
    id: crypto.randomUUID(), examId: exam.id, studentId, type: '提交答卷',
    at: examNow(db, exam), detail: `${timeout ? '到时自动提交' : '已提交'} ${graded.filter((answer) => answer.answer).length} 题`,
    source: 'system'
  }, { sheet });
  return sheet;
}

function attemptState(db: DB, exam: ScheduledExam, studentId: string) {
  const attempt = getAttempt(db, exam, studentId);
  const now = examNow(db, exam);
  const remainingMs = attempt ? Math.min(attempt.deadlineMs - Date.now(), Date.parse(exam.endAt) - Date.parse(now)) : null;
  const existing = submissionFor(db, exam, studentId);
  const expired = exam.status === '已结束' || (remainingMs !== null && remainingMs <= 0);
  const fixedExam = (attempt || existing) ? freezeExamPaper(db, exam) : exam;
  const submission = existing ?? (attempt && expired ? submitAnswers(db, fixedExam, studentId, attempt.answers, true) : null);
  const remainingSeconds = submission ? 0 : remainingMs === null ? null : Math.max(0, Math.ceil(remainingMs / 1000));
  const switchCount = examEvents(db, exam, studentId).filter((event) => event.type === '切屏').length;
  return { attempt, submission, started: Boolean(attempt || submission), submitted: Boolean(submission), remainingSeconds, switchCount };
}

export function settleExamSubmissions(db: DB, cid: string, examId: string) {
  for (const exam of db.exams) {
    if (exam.courseId !== cid || (examId && exam.id !== examId)) continue;
    examRoster(db, exam);
  }
}

function studentExam(db: DB, exam: ScheduledExam, studentId: string) {
  const { started, submitted, remainingSeconds, switchCount } = attemptState(db, exam, studentId);
  const teachingNow = examNow(db, exam);
  return { ...publicExam(exam, teachingNow), teachingNow, started, submitted, remainingSeconds, switchCount };
}

function activeAttempt(db: DB, exam: ScheduledExam, studentId: string) {
  const state = attemptState(db, exam, studentId);
  if (!state.attempt) throw new MockError(403, 'FORBIDDEN', '请先校验考试码并开始考试');
  return { ...state, attempt: state.attempt };
}

function examRoster(db: DB, exam: ScheduledExam) {
  return db.students.filter((student) => student.courseId === exam.courseId).map((student) => {
    const state = attemptState(db, exam, student.id);
    return {
      studentId: student.id, name: student.name,
      status: state.submitted ? '已提交' : state.started ? '进行中' : '未开始',
      ip: state.attempt?.ip || '—', switches: state.switchCount, sheetId: state.submission?.id ?? null
    };
  });
}

function ipv4(value: string) {
  const octets = value.split('.');
  if (octets.length !== 4 || octets.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return null;
  return octets.reduce((address, part) => (address << 8) | Number(part), 0) >>> 0;
}

function validAllowlist(input: unknown) {
  if (!Array.isArray(input) || input.some((value) => typeof value !== 'string')) throw new MockError(422, 'VALIDATION_FAILED', '请填写有效的 IP 白名单');
  const ips = [...new Set<string>(input.map((ip: string) => ip.trim()).filter(Boolean))];
  for (const entry of ips) {
    const parts = entry.split('/');
    if (parts.length > 2 || ipv4(parts[0]) === null || (parts.length === 2 && !/^(?:[0-9]|[12][0-9]|3[012])$/.test(parts[1]))) {
      throw new MockError(422, 'VALIDATION_FAILED', `IP 格式不合法：${entry}`);
    }
  }
  return ips;
}

function permitsIp(ip: string, range: string) {
  const [addr, bits = '32'] = range.split('/');
  const lhs = ipv4(ip), rhs = ipv4(addr), width = Number(bits);
  if (lhs === null || rhs === null || !Number.isInteger(width) || width < 0 || width > 32) return false;
  return width === 0 || (lhs >>> (32 - width)) === (rhs >>> (32 - width));
}

function examSourceIp(ctx: Ctx) {
  return (ctx.clientIp ?? '127.0.0.1').replace(/^::ffff:/, '').replace(/^::1$/, '127.0.0.1');
}

function checkIp(exam: Exam, ctx: Ctx, preview = false) {
  const ip = preview ? String(ctx.body?.ip ?? '127.0.0.1') : examSourceIp(ctx);
  if (exam.ipAllowlist.length && !exam.ipAllowlist.some((range) => permitsIp(ip, range))) {
    throw new MockError(403, 'FORBIDDEN', `当前 IP ${ip} 不在允许范围`);
  }
  return ip;
}

function isoTime(input: unknown) {
  const stamp = typeof input === 'string' ? Date.parse(input) : NaN;
  if (!Number.isFinite(stamp)) throw new MockError(422, 'VALIDATION_FAILED', '请填写有效的考试时间');
  return new Date(stamp).toISOString();
}

function examConfig(db: DB, cid: string, body: Ctx['body'], existing?: Exam) {
  const name = String(body?.name ?? existing?.name ?? '').trim();
  if (!name || name.length > 100) throw new MockError(422, 'VALIDATION_FAILED', '考试名称须为 1–100 字');
  const startAt = isoTime(body?.startAt ?? existing?.startAt ?? getTeachingNow(db));
  const durationMin = Number(body?.durationMin ?? existing?.durationMin ?? 90);
  if (!Number.isInteger(durationMin) || durationMin < 1 || durationMin > 480) throw new MockError(422, 'VALIDATION_FAILED', '考试时长应为 1–480 分钟的整数');
  const endAt = isoTime(body?.endAt ?? existing?.endAt ?? new Date(Date.parse(startAt) + durationMin * MINUTE).toISOString());
  if (Date.parse(startAt) >= Date.parse(endAt)) throw new MockError(422, 'VALIDATION_FAILED', '结束时间必须晚于开始时间');
  const ipAllowlist = validAllowlist(body?.ipAllowlist ?? existing?.ipAllowlist ?? []);
  const paper = courseObject(db.papers, String(body?.paperId ?? existing?.paperId ?? ''), cid, '试卷不存在');
  const items = existing?.paperId === paper.id && existing.paperSnapshot ? existing.paperSnapshot : paper.items;
  if (!items.length || new Set(items.map(({ questionId }) => questionId)).size !== items.length ||
    (items === paper.items && (paper.questionCount !== items.length || items.some((item) => !db.questions.some((question) => question.id === item.questionId && question.courseId === cid))))) {
    throw new MockError(422, 'VALIDATION_FAILED', '请选择题目完整的非空试卷');
  }
  return { name, startAt, endAt, durationMin, ipAllowlist, paperId: paper.id };
}

function newCode(previous?: string): string {
  let code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
  while (code === previous) code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
  return code;
}

function sameTiming(next: Pick<Exam, 'startAt' | 'endAt' | 'durationMin'>, exam: Exam) {
  return Date.parse(next.startAt) === Date.parse(exam.startAt) && Date.parse(next.endAt) === Date.parse(exam.endAt) && next.durationMin === exam.durationMin;
}

function validatePublication(config: Pick<Exam, 'endAt'>, now: string) {
  if (Date.parse(config.endAt) <= Date.parse(now)) {
    throw new MockError(422, 'VALIDATION_FAILED', '考试结束时间已过，请调整考试时间后发布');
  }
}

function validateImage(value: unknown) {
  if (!validAnswerSheetImage(value) || value.length > 900_000) {
    throw new MockError(422, 'VALIDATION_FAILED', '未取得有效的考试抓拍画面');
  }
  return value;
}

function examEvent(db: DB, exam: Exam, id: string) {
  const event = examEvents(db, exam).find((item) => item.id === id);
  if (!event) throw new MockError(404, 'NOT_FOUND', '考试事件不存在');
  return event;
}

export const examRoutes: Route[] = [
  { method: 'GET', pattern: EXAMS, handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const exams = db.exams.filter((exam) => exam.courseId === cid);
    if (session.role === 'student') {
      const student = studentFor(db, cid, session);
      return ok({ items: exams.filter((exam) => exam.status !== '未发布' && Boolean(exam.accessCode)).map((exam) => studentExam(db, exam, student.id)), teachingNow: getTeachingNow(db) });
    }
    requireTeacher(ctx);
    const sourceIp = examSourceIp(ctx);
    return ok({ items: exams.map((exam) => {
      const teachingNow = examNow(db, exam);
      return { ...publicExam(exam, teachingNow), teachingNow };
    }), teachingNow: getTeachingNow(db), suggestedSourceIp: ipv4(sourceIp) !== null ? sourceIp : null });
  }},
  { method: 'POST', pattern: EXAMS, handler: (ctx) => {
    const session = requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const requestId = operationRequestId(ctx);
    const id = requestId ? `EXAM-${cid}-${requestId}` : `EXAM-${crypto.randomUUID()}`;
    const previous = db.exams.find((exam) => exam.id === id && exam.courseId === cid);
    if (previous) { const { paperSnapshot, ...view } = previous; return ok(view); }
    const config = examConfig(db, cid, ctx.body);
    const wallTime = Date.now();
    const teachingNow = getTeachingNow(db);
    if (ctx.body?.published === true) validatePublication(config, teachingNow);
    const exam: ScheduledExam = {
      ...config, id, courseId: cid, accessCode: newCode(), codeExpiresAt: config.endAt,
      seed: wallTime, status: ctx.body?.published === true ? '已发布' : '未发布',
      clockStartedAt: new Date(wallTime).toISOString(), clockTeachingAt: teachingNow,
      paperSnapshot: ctx.body?.published === true ? examQuestions(db, { ...config, courseId: cid }) : undefined
    };
    const { paperSnapshot, ...view } = createItem('exams', exam, { actor: session.userId, action: '新建考试', detail: exam.name });
    return ok(view);
  }},
  { method: 'GET', pattern: EXAMS + '/:eid', handler: (ctx) => {
    const { db, cid, session, exam } = getExam(ctx);
    if (session.role === 'student') {
      const student = studentFor(db, cid, session);
      if (exam.status === '未发布') throw new MockError(404, 'NOT_FOUND', '考试不存在');
      return ok(studentExam(db, exam, student.id));
    }
    requireTeacher(ctx);
    const roster = examRoster(db, exam);
    const teachingNow = examNow(db, exam);
    const events = examEvents(db, exam).map(captureSummary);
    const { paperSnapshot, ...view } = exam;
    return ok({
      ...view, teachingNow, events, roster, editLocked: examEditLocked(db, exam),
      liveStatus: examStatus(exam, teachingNow),
      paper: db.papers.find((paper) => paper.id === exam.paperId && paper.courseId === cid) ?? null, mode: 'edit'
    });
  }},
  { method: 'PUT', pattern: EXAMS + '/:eid/settings', handler: (ctx) => {
    const session = requireTeacher(ctx);
    const { db, cid, exam } = getExam(ctx);
    const config = examConfig(db, cid, ctx.body, exam);
    const hasStarted = examEditLocked(db, exam);
    const timingChanged = !sameTiming(config, exam);
    const sameIps = config.ipAllowlist.length === exam.ipAllowlist.length && config.ipAllowlist.every((ip) => exam.ipAllowlist.includes(ip));
    if (hasStarted && (timingChanged || config.paperId !== exam.paperId || !sameIps || ctx.body?.published === false)) {
      throw new MockError(422, 'VALIDATION_FAILED', '本场考试已开考或结束，试卷、考试时间、来源 IP 和发布状态已锁定');
    }
    const accessCode = ctx.body?.regenerateCode || (!exam.accessCode && ctx.body?.published === true) ? newCode(exam.accessCode) : exam.accessCode;
    const status = ctx.body?.published === true && exam.status === '未发布' ? '已发布'
      : ctx.body?.published === false ? '未发布' : exam.status;
    if (status !== '未发布' && (exam.status === '未发布' || timingChanged || config.paperId !== exam.paperId)) validatePublication(config, examNow(db, exam));
    const codeExpiresAt = accessCode !== exam.accessCode || Date.parse(config.endAt) !== Date.parse(exam.endAt) ? config.endAt : exam.codeExpiresAt;
    const snapshot = status === '未发布' ? undefined : examQuestions(db, {
      ...config, courseId: cid, paperSnapshot: exam.paperId === config.paperId ? exam.paperSnapshot : undefined
    });
    const { paperSnapshot, ...view } = patchItem('exams', exam.id, { ...config, accessCode, status, codeExpiresAt, paperSnapshot: snapshot },
      { actor: session.userId, action: '保存考试设置' }) as Exam;
    return ok(view);
  }},
  { method: 'POST', pattern: EXAMS + '/:eid/start', handler: (ctx) => {
    const { db, cid, session, exam } = getExam(ctx);
    const preview = session.role !== 'student';
    if (preview) {
      requireTeacher(ctx);
      if (ctx.body?.simulate !== true) throw new MockError(403, 'PREVIEW_READONLY', '请使用学生账号开始考试');
    }
    const ip = checkIp(exam, ctx, preview);
    if (exam.status === '未发布' || exam.status === '已结束') throw new MockError(403, 'FORBIDDEN', '本场考试当前无法开考');
    const now = examNow(db, exam);
    const publicDetail = publicExam(exam, now);
    if (!preview) {
      const student = studentFor(db, cid, session);
      const state = attemptState(db, exam, student.id);
      if (state.attempt || state.submitted) {
        return ok({ ok: true, exam: publicDetail, ip, startedAt: state.attempt?.startedAt, remainingSeconds: state.remainingSeconds, submitted: state.submitted });
      }
    }
    const window = validateExamWindow(exam, now, String(ctx.body?.accessCode ?? '').trim());
    if (!window.ok) throw new MockError(403, window.code, window.message);
    const length = durationMs(exam, now);
    if (length <= 0) throw new MockError(403, 'EXAM_ENDED', '本场考试已结束');
    const questions = examQuestions(db, exam);
    if (!questions.length) throw new MockError(422, 'VALIDATION_FAILED', '本场考试的试卷没有题目');
    if (!preview && session.studentId) {
      if (!exam.paperSnapshot) freezeExamPaper(db, exam);
      recordExamProgress({ id: crypto.randomUUID(), examId: exam.id, studentId: session.studentId, type: '开考', at: now, detail: `来源 IP ${ip}`, source: 'system' },
        { examAttempts: { ...attempts(db), [attemptKey(exam, session.studentId)]: { startedAt: now, deadlineMs: Date.now() + length, ip, answers: {} } } });
    }
    return ok({ ok: true, exam: publicDetail, ip, startedAt: now, remainingSeconds: Math.ceil(length / 1000) });
  }},
  { method: 'GET', pattern: EXAMS + '/:eid/roster', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, exam } = getExam(ctx);
    return ok({ items: examRoster(db, exam), teachingNow: examNow(db, exam) });
  }},
  { method: 'GET', pattern: EXAMS + '/:eid/paper', handler: (ctx) => {
    const { db, cid, session, exam } = getExam(ctx);
    const now = examNow(db, exam);
    const items = () => examQuestions(db, exam).map(({ question, orderNo }) => ({ orderNo, questionId: question.id, type: question.type, stem: question.stem, options: question.options }));
    if (session.role !== 'student') {
      requireTeacher(ctx);
      return ok({ exam: publicExam(exam, now), paperId: exam.paperId, items: items(), submission: null, draftAnswers: {}, switchCount: 0, remainingSeconds: null });
    }
    const student = studentFor(db, cid, session);
    const { attempt, submission, started, submitted, remainingSeconds, switchCount } = attemptState(db, exam, student.id);
    if (!submission) {
      if (!attempt) throw new MockError(403, 'FORBIDDEN', '请先校验考试码并开始考试');
      checkIp(exam, ctx);
    }
    return ok({
      exam: publicExam(exam, now), paperId: exam.paperId, items: items(), started, submitted, remainingSeconds, switchCount,
      draftAnswers: submission ? {} : attempt?.answers ?? {},
      submission: submission ? submissionResult(submission) : null
    });
  }},
  { method: 'PUT', pattern: EXAMS + '/:eid/draft', handler: (ctx) => {
    const { db, cid, session, exam } = getExam(ctx);
    const student = studentFor(db, cid, session);
    checkIp(exam, ctx);
    const { attempt, submitted } = activeAttempt(db, exam, student.id);
    if (submitted) throw new MockError(409, 'EXAM_ENDED', '作答已结束，可查看已提交答卷');
    if (ctx.body?.answers === undefined && ctx.body?.changes === undefined) throw new MockError(422, 'VALIDATION_FAILED', '请提交有效的答题内容');
    const answers = updatedAnswers(db, exam, attempt, ctx.body);
    persistAttempt(db, exam, student.id, { ...attempt, answers });
    return ok({ answers });
  }},
  { method: 'POST', pattern: EXAMS + '/:eid/submit', handler: (ctx) => {
    const { db, cid, session, exam } = getExam(ctx);
    const student = studentFor(db, cid, session);
    const existing = submissionFor(db, exam, student.id);
    if (existing) return ok({ ...submissionResult(existing), idempotent: true });
    const { attempt, submission } = activeAttempt(db, exam, student.id);
    if (submission) return ok({ ...submissionResult(submission), idempotent: true });
    checkIp(exam, ctx);
    const answers = updatedAnswers(db, exam, attempt, ctx.body);
    const sheet = submitAnswers(db, exam, student.id, answers, false);
    return ok({ ...submissionResult(sheet), idempotent: false });
  }},
  { method: 'POST', pattern: EXAMS + '/:eid/events', handler: (ctx) => {
    const { db, cid, session, exam } = getExam(ctx);
    const type = String(ctx.body?.type ?? '切屏');
    if (type !== '切屏' && type !== '抓拍') throw new MockError(422, 'VALIDATION_FAILED', '可记录切屏或考试抓拍');
    const isStudent = session.role === 'student';
    const student = isStudent ? studentFor(db, cid, session) : courseObject(db.students, String(ctx.body?.studentId ?? ''), cid, '学生不存在');
    if (isStudent) {
      checkIp(exam, ctx);
      if (activeAttempt(db, exam, student.id).submitted) throw new MockError(409, 'EXAM_ENDED', '作答已结束');
    } else {
      requireTeacher(ctx);
    }
    const image = type === '抓拍' ? validateImage(ctx.body?.image) : undefined;
    const event: ExamEvent = {
      id: crypto.randomUUID(), examId: exam.id, studentId: student.id, type, at: examNow(db, exam),
      detail: String(ctx.body?.detail ?? (type === '切屏' ? '作答页面切到后台' : '作答过程抓拍')).slice(0, 300),
      source: isStudent ? 'system' : 'manual', ...(image ? { image, reviewStatus: 'pending' as const } : {})
    };
    createItem('proctorEvents', event, { actor: session.userId, action: '记录考试事件', detail: type });
    return ok(captureSummary(event));
  }},
  { method: 'GET', pattern: EXAMS + '/:eid/events', handler: (ctx) => {
    const { db, cid, session, exam } = getExam(ctx);
    const studentId = session.role === 'student' ? studentFor(db, cid, session).id : undefined;
    if (studentId) activeAttempt(db, exam, studentId);
    else requireTeacher(ctx);
    return ok(paginate(examEvents(db, exam, studentId).map(captureSummary), { ...ctx.query, pageSize: 100 }));
  }},
  { method: 'GET', pattern: EXAMS + '/:eid/events/:eventId/image', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, exam } = getExam(ctx);
    const event = examEvent(db, exam, ctx.params.eventId);
    if (!event.image) throw new MockError(404, 'NOT_FOUND', '考试事件没有抓拍画面');
    return ok({ image: event.image });
  }},
  { method: 'PUT', pattern: EXAMS + '/:eid/events/:eventId/review', handler: (ctx) => {
    const teacher = requireTeacher(ctx);
    const { db, exam } = getExam(ctx);
    const event = examEvent(db, exam, ctx.params.eventId);
    if (!event.image || event.type !== '抓拍') throw new MockError(422, 'VALIDATION_FAILED', '只有抓拍画面可以人工复核');
    const reviewStatus = ctx.body?.reviewStatus;
    if (reviewStatus !== 'confirmed' && reviewStatus !== 'flagged') throw new MockError(422, 'VALIDATION_FAILED', '请选择有效的复核结果');
    const saved = patchItem('proctorEvents', event.id, { reviewStatus, reviewedAt: examNow(db, exam), reviewedBy: teacher.userId },
      { actor: teacher.userId, action: '人工复核考试抓拍', detail: reviewStatus === 'confirmed' ? '确认本人' : '标记异常' });
    return ok(captureSummary(saved));
  }}
];
