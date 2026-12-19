import type { SessionUser } from '@/types/domain';

export const courseAliases = ['/notifications', '/student/tasks', '/student/grades', '/student/exams', '/student/recommendations'];

function storageKey(user: SessionUser) {
  return 'educourse.current-course.' + user.userId;
}

export function currentCourseId(user: SessionUser | null) {
  if (!user) return undefined;
  try {
    const remembered = sessionStorage.getItem(storageKey(user));
    if (remembered && user.courseIds.includes(remembered)) return remembered;
  } catch {
    // 无会话存储时使用账号的首门课程。
  }
  return user.courseIds[0];
}

export function rememberCourse(user: SessionUser | null, pathname: string) {
  const cid = pathname.match(/^\/(?:m\/)?c\/([^/]+)|^\/m\/exhibition\/([^/]+)/);
  const course = cid?.[1] ?? cid?.[2];
  if (!user || !course || !user.courseIds.includes(course)) return;
  try {
    sessionStorage.setItem(storageKey(user), course);
  } catch {
    // 无会话存储时无需保留课程选择。
  }
}
