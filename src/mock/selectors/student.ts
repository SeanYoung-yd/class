import type { DB, Score, Student, Warning } from '@/types/domain';
import { resolveTier, warningItems } from '../rules';
import { tierLabel } from '@/data/labels';

export function getStudent(db: DB, cid: string, sid: string): Student {
  const student = db.students.find((s) => s.id === sid && s.courseId === cid);
  if (!student) { const e = new Error('对象不存在或无权访问'); (e as any).status = 404; (e as any).code = 'NOT_FOUND'; throw e; }
  return student;
}

export function studentScores(db: DB, sid: string): Score[] {
  return db.scores.filter((s) => s.studentId === sid).sort((a, b) => new Date(a.gradedAt).getTime() - new Date(b.gradedAt).getTime());
}

/** 每个趋势点对应一条成绩明细；没有明细就返回空数组，不伪造 5 点。 */
export function studentTrend(db: DB, sid: string): { label: string; value: number; at: string }[] {
  return studentScores(db, sid).map((s, i) => ({ label: `第 ${i + 1} 次`, value: s.score, at: s.gradedAt }));
}

export function computeCompletion(db: DB, cid: string, sid: string): { rate: number; done: number; total: number } {
  const mandatory = db.taskPoints.filter((t) => t.courseId === cid && !t.elective);
  const completed = new Set(db.progress.filter((p) => p.courseId === cid && p.studentId === sid && p.status === 'completed').map((p) => p.taskPointId));
  const done = mandatory.filter((tp) => completed.has(tp.id)).length;
  return { rate: Math.round((done / Math.max(1, mandatory.length)) * 1000) / 10, done, total: mandatory.length };
}

export function studentProfile(db: DB, cid: string, sid: string) {
  const student = getStudent(db, cid, sid);
  const scores = studentScores(db, sid);
  const trend = studentTrend(db, sid);
  const tier = resolveTier(db, student.overallScore);
  const tierRule = db.tiers.find((t) => t.id === tier.tierId) ?? null;
  const warnings = warningItems(db, { courseId: cid }).items.filter((w) => w.studentId === sid);
  const completion = computeCompletion(db, cid, sid);
  return {
    student: { ...student, completionRate: completion.rate },
    scores, trend, completionRate: completion.rate, completion,
    tier: { ...tier, label: tierLabel(tier.tierId), name: tierLabel(tier.tierId), taskSet: tierRule?.taskPointIds ?? [] },
    warnings,
    trendPointCount: trend.length, scoresCount: scores.length, trendIsSample: false as const
  };
}

export function warningView(db: DB, warning: Warning): Warning {
  const student = db.students.find((s) => s.id === warning.studentId);
  if (!student) return warning;
  return { ...warning, studentName: student.name, score: student.overallScore, weakPoint: student.weakPoint };
}
