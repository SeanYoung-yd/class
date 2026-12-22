import type { DB, PeerAssignmentDetail, PeerConfiguration, PeerResult, PeerReview, PeerReviewItem } from '@/types/domain';
import type { Route } from '../router';
import { createItem, patchItem, patchMeta } from '../db';
import { peerTotal, validateWeights } from '../rules';
import { courseObject, courseOf, MockError, num, ok, paginate, requireTeacher } from './util';

const DEFAULT_WEIGHTS = { teacherWeight: 40, studentWeight: 30, participationWeight: 30 };
const legacySubmissions = new Map([['PEER-001', 'ASSIGN-001'], ['PEER-002', 'ASSIGN-002']]);

function weightsFor(db: DB, cid: string) {
  return db.peerWeights.find((item) => item.courseId === cid) ?? { courseId: cid, ...DEFAULT_WEIGHTS };
}

function peerWork(db: DB, cid: string) {
  const students = db.students.filter((student) => student.courseId === cid);
  const studentIds = new Set(students.map((student) => student.id));
  const plans = new Map((db.meta.peerReviewPlans ?? []).filter((plan) => plan.courseId === cid).map((plan) => [plan.assignmentId, plan.reviewerIds]));
  const legacy = new Map(db.peerAssignments.flatMap((item) => {
    const assignmentId = legacySubmissions.get(item.id);
    return item.courseId === cid && assignmentId ? [[assignmentId, item] as const] : [];
  }));
  const legacyIds = new Map([...legacy].map(([id, item]) => [item.id, id]));
  const submittedReviews = new Map<string, Map<string, PeerReview>>();
  for (const review of db.meta.peerReviews ?? []) {
    if (review.courseId !== cid || !studentIds.has(review.reviewer)) continue;
    const id = legacyIds.get(review.assignmentId) ?? review.assignmentId;
    const reviews = submittedReviews.get(id) ?? new Map<string, PeerReview>();
    if (!reviews.has(review.reviewer) || review.assignmentId === id) reviews.set(review.reviewer, review);
    submittedReviews.set(id, reviews);
  }

  const submissions = db.assignments.filter((item) => item.courseId === cid).map((assignment) => {
    const previous = legacy.get(assignment.id);
    const reviewerIds = (plans.get(assignment.id) ?? []).filter((id) => studentIds.has(id) && id !== assignment.studentId);
    const reviews = submittedReviews.get(assignment.id) ?? new Map<string, PeerReview>();
    reviews.delete(assignment.studentId);
    const taskPoint = db.taskPoints.find((point) => point.courseId === cid && `WORK-${point.id}-${assignment.studentId}` === assignment.id);
    const grade = taskPoint && db.scores.find((item) => item.courseId === cid && item.studentId === assignment.studentId && item.taskPointId === taskPoint.id);
    return { assignment, reviewerIds, reviews, previous, taskPointId: taskPoint?.id ?? null, teacherScore: grade?.score ?? assignment.peerTeacherScore ?? previous?.teacherScore ?? null };
  });
  return { students, submissions };
}

function resultsFor(db: DB, cid: string, submissions: ReturnType<typeof peerWork>['submissions']): PeerResult[] {
  const counts = new Map<string, { assigned: number; submitted: number }>();
  for (const { reviewerIds, reviews } of submissions) {
    for (const id of new Set([...reviewerIds, ...reviews.keys()])) {
      const count = counts.get(id) ?? { assigned: 0, submitted: 0 };
      count.assigned += 1;
      if (reviews.has(id)) count.submitted += 1;
      counts.set(id, count);
    }
  }
  const weights = weightsFor(db, cid);
  return submissions.filter(({ reviewerIds, reviews, assignment }) => reviewerIds.length || reviews.size || assignment.peerTeacherScore !== undefined).map(({ assignment, reviews, teacherScore }) => {
    const { id, title, studentId, studentName } = assignment;
    const scores = [...reviews.values()].map((review) => review.score);
    const score = scores.length ? Math.round(scores.reduce((sum, value) => sum + value, 0) * 10 / scores.length) / 10 : null;
    const { assigned: reviewerCount, submitted: submittedCount } = counts.get(studentId) ?? { assigned: 0, submitted: 0 };
    const participation = reviewerCount ? submittedCount / reviewerCount * 100 : 0;
    const hasWeightedScores = (teacherScore !== null || weights.teacherWeight === 0) && (score !== null || weights.studentWeight === 0);
    const total = hasWeightedScores ? peerTotal(teacherScore ?? 0, score ?? 0, participation, weights) : null;
    return { id, courseId: cid, title, studentId, studentName, teacherScore, score, reviewerCount, submittedCount, participation, total };
  });
}

export const peerRoutes: Route[] = [
  { method: 'GET', pattern: '/courses/:cid/peer/weights', handler: (ctx) => {
    const { db, cid } = courseOf(ctx);
    return ok(weightsFor(db, cid));
  }},
  { method: 'PUT', pattern: '/courses/:cid/peer/weights', handler: (ctx) => {
    const teacher = requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const w = { courseId: cid, teacherWeight: num(ctx.body?.teacherWeight, NaN), studentWeight: num(ctx.body?.studentWeight, NaN), participationWeight: num(ctx.body?.participationWeight, NaN) };
    if (![w.teacherWeight, w.studentWeight, w.participationWeight].every((value) => Number.isFinite(value) && value >= 0 && value <= 100) || !validateWeights(w)) {
      throw new MockError(422, 'WEIGHT_SUM_INVALID', '三项权重须在 0%–100% 之间，合计为 100%');
    }
    const existing = db.peerWeights.find((item) => item.courseId === cid);
    const audit = { actor: teacher.userId, action: '保存互评权重', detail: `${w.teacherWeight}/${w.studentWeight}/${w.participationWeight}` };
    return ok(existing ? patchItem('peerWeights', existing.id, w, audit) : createItem('peerWeights', { id: `PW-${cid}`, ...w }, audit));
  }},
  { method: 'GET', pattern: '/courses/:cid/peer/configuration', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const { students, submissions } = peerWork(db, cid);
    const result: PeerConfiguration = {
      assignments: submissions.map(({ assignment: { id, title, studentId, studentName, submittedAt }, reviewerIds }) => ({ id, title, studentId, studentName, submittedAt, reviewerIds }))
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
      students: students.map(({ id, name }) => ({ id, name }))
    };
    return ok(result);
  }},
  { method: 'PUT', pattern: '/courses/:cid/peer/configuration/:aid', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const assignment = courseObject(db.assignments, ctx.params.aid, cid, '作业不存在');
    const requested: unknown = ctx.body?.reviewerIds;
    const eligible = new Set(db.students.filter((student) => student.courseId === cid && student.id !== assignment.studentId).map((student) => student.id));
    if (!Array.isArray(requested) || !requested.every((id) => typeof id === 'string' && eligible.has(id))) {
      throw new MockError(422, 'VALIDATION_FAILED', '评阅人须为本课程的其他学生');
    }
    const reviewerIds = [...new Set<string>(requested)];
    const plans = (db.meta.peerReviewPlans ?? []).filter((plan) => plan.courseId !== cid || plan.assignmentId !== assignment.id);
    if (reviewerIds.length) plans.push({ courseId: cid, assignmentId: assignment.id, reviewerIds });
    patchMeta({ peerReviewPlans: plans });
    return ok({ assignmentId: assignment.id, reviewerIds });
  }},
  { method: 'GET', pattern: '/courses/:cid/peer/configuration/:aid', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const { students, submissions } = peerWork(db, cid);
    const submission = submissions.find(({ assignment }) => assignment.id === ctx.params.aid);
    if (!submission) throw new MockError(404, 'NOT_FOUND', '作业不存在');
    const result: PeerAssignmentDetail = {
      title: submission.assignment.title, content: submission.assignment.content,
      teacherScore: submission.teacherScore, taskPointId: submission.taskPointId,
      reviews: [...submission.reviews.values()].map(({ reviewer, score, comment }) => ({ reviewer, score, comment, reviewerName: students.find((student) => student.id === reviewer)?.name ?? reviewer }))
    };
    return ok(result);
  }},
  { method: 'PUT', pattern: '/courses/:cid/peer/assignments/:aid/grade', handler: (ctx) => {
    const teacher = requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const assignment = courseObject(db.assignments, ctx.params.aid, cid, '作业不存在');
    if (db.taskPoints.some((point) => point.courseId === cid && `WORK-${point.id}-${assignment.studentId}` === assignment.id)) {
      throw new MockError(422, 'VALIDATION_FAILED', '请在对应的作业任务点录入教师评分');
    }
    const score: unknown = ctx.body?.score;
    if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 100) throw new MockError(422, 'VALIDATION_FAILED', '请输入 0–100 分');
    const peerTeacherScore = Math.round(score * 10) / 10;
    patchItem('assignments', assignment.id, { peerTeacherScore }, { actor: teacher.userId, action: '教师评阅作业', detail: assignment.title });
    return ok({ score: peerTeacherScore });
  }},
  { method: 'GET', pattern: '/courses/:cid/peer/assignments', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const { submissions } = peerWork(db, cid);
    const items = resultsFor(db, cid, submissions);
    if (session.role !== 'student') {
      requireTeacher(ctx);
      return ok(paginate(items, ctx.query));
    }
    const sid = session.studentId!;
    const reviewsToDo: PeerReviewItem[] = submissions.flatMap(({ assignment, reviewerIds, reviews }) => {
      const review = reviews.get(sid);
      if (!review && !reviewerIds.includes(sid)) return [];
      return [{ id: assignment.id, title: assignment.title, content: assignment.content, score: review?.score ?? null, comment: review?.comment ?? '' }];
    });
    return ok({ ...paginate(items.filter((item) => item.studentId === sid), ctx.query), reviewsToDo });
  }},
  { method: 'GET', pattern: '/courses/:cid/peer/assignments/:aid', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const { submissions } = peerWork(db, cid);
    const item = courseObject(resultsFor(db, cid, submissions), legacySubmissions.get(ctx.params.aid) ?? ctx.params.aid, cid, '互评任务不存在');
    if (session.role === 'student' && item.studentId !== session.studentId) throw new MockError(404, 'NOT_FOUND', '对象不存在或无权访问');
    if (session.role !== 'student') requireTeacher(ctx);
    return ok({ ...item, weights: weightsFor(db, cid) });
  }},
  { method: 'POST', pattern: '/courses/:cid/peer/reviews', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const reviewer = session.studentId;
    if (session.role !== 'student' || !reviewer) throw new MockError(403, 'FORBIDDEN', '仅学生可以提交互评');
    const id = String(ctx.body?.assignmentId ?? '');
    const submission = peerWork(db, cid).submissions.find(({ assignment, previous }) => assignment.id === id || previous?.id === id);
    if (!submission) throw new MockError(404, 'NOT_FOUND', '互评作业不存在');
    const existing = submission.reviews.get(reviewer);
    if (existing) return ok({ review: existing, idempotent: true });
    if (!submission.reviewerIds.includes(reviewer)) throw new MockError(403, 'FORBIDDEN', '这份作业未分配给你评阅');
    const score: unknown = ctx.body?.score;
    const comment = typeof ctx.body?.comment === 'string' ? ctx.body.comment.trim().slice(0, 1000) : '';
    if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 100 || !comment) {
      throw new MockError(422, 'VALIDATION_FAILED', '请输入 0–100 分和互评意见');
    }
    const review: PeerReview = { assignmentId: submission.assignment.id, courseId: cid, reviewer, score, comment };
    patchMeta({ peerReviews: [...(db.meta.peerReviews ?? []), review] });
    return ok({ review, idempotent: false });
  }}
];
