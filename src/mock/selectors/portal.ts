import type { DB } from '@/types/domain';

export function charLength(text: string): number { return Array.from(text).length; }

export function portalView(db: DB, cid: string) {
  const course = db.courses.find((c) => c.id === cid);
  if (!course) { const e = new Error('课程不存在'); (e as any).status = 404; throw e; }
  const bucket = ((db.meta as any).portals ?? {}) as Record<string, any>;
  const override = bucket[cid];
  const intro = override?.intro ?? course.description;
  return {
    ...(override ?? { images: 0, promo: '', published: false, embedded: false, updatedAt: db.meta.teachingNow }),
    intro,
    introLength: charLength(intro),
    introSource: override?.intro != null ? 'override' : 'course',
    course,
    boards: db.boards.filter((b) => b.courseId === cid).length
  };
}
