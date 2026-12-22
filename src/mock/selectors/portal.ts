import type { Course, DB } from '@/types/domain';

const portalMedia = {
  'COURSE-CSI-001': 'scene-protection',
  'COURSE-CSI-SHELL': 'evidence-review'
} as Record<string, string | undefined>;

export function portalDraft(db: DB, course: Course) {
  const chapters = db.chapters.filter((chapter) => chapter.courseId === course.id && chapter.level === 1)
    .sort((first, second) => first.orderNo - second.orderNo).map(({ name }) => name);
  const intro = [course.description.trim() || `${course.college}开设《${course.name}》。`,
    chapters.length ? `课程章节包括${chapters.slice(0, 8).join('、')}。` : ''].filter(Boolean).join('\n\n');
  const media = portalMedia[course.id];
  return {
    intro: Array.from(intro).slice(0, 1200).join(''),
    coverImage: media ? `course-media/${media}-portal.jpg` : '',
    promo: media ? `course-media/${media}-promo.mp4` : ''
  };
}

export function charLength(text: string): number { return Array.from(text).length; }

export function portalView(db: DB, cid: string) {
  const course = db.courses.find((c) => c.id === cid);
  if (!course) { const e = new Error('课程不存在'); (e as any).status = 404; throw e; }
  const bucket = ((db.meta as any).portals ?? {}) as Record<string, any>;
  const override = bucket[cid];
  const intro = override?.intro ?? course.description;
  return {
    images: 0, coverImage: '', promo: '', published: false, embedded: false, updatedAt: db.meta.teachingNow,
    ...override,
    intro,
    introLength: charLength(intro),
    introSource: override?.intro != null ? 'override' : 'course',
    course,
    boards: db.boards.filter((b) => b.courseId === cid).length
  };
}
