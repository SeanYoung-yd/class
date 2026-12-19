import type { DB } from '@/types/domain';

export function computeCompletion(db: DB, cid: string, sid: string, cutoff: number | null = null) {
  const mandatory = db.taskPoints.filter((point) => point.courseId === cid && !point.elective);
  const completed = new Set(db.progress.filter((record) =>
    record.courseId === cid && record.studentId === sid && record.status === 'completed' &&
    (cutoff === null || Date.parse(record.updatedAt) >= cutoff)
  ).map((record) => record.taskPointId));
  const done = mandatory.filter((point) => completed.has(point.id)).length;
  return { done, total: mandatory.length, rate: completionPercent(done, mandatory.length) };
}

export function completionPercent(done: number, total: number) {
  return total ? Math.round(done / total * 1000) / 10 : 0;
}
