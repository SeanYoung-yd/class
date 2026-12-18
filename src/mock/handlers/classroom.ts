import type { Route } from '../router';
import { createItem, patchItem, patchMeta } from '../db';
import { courseObject, courseOf, MockError, ok, requireTeacher } from './util';
import { computeCompletion } from '../selectors/student';
import type { ClassroomActivity } from '@/types/domain';
import { studentCanAccess } from './design';

const kinds: ClassroomActivity['kind'][] = ['resource', 'checkin', 'question', 'rapid', 'vote'];

export const classroomRoutes: Route[] = [
  { method: 'GET', pattern: '/courses/:cid/editor', handler: (ctx) => {
    const { db, cid } = courseOf(ctx);
    const key = String(ctx.query.key ?? '');
    if (!editorKey(cid, key)) throw new MockError(422, 'VALIDATION_FAILED', '课程编辑设置不存在');
    return ok((db.meta.courseEditors as Record<string, unknown> | undefined)?.[key] ?? null);
  }},
  { method: 'PUT', pattern: '/courses/:cid/editor', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const key = String(ctx.body?.key ?? '');
    const value = ctx.body?.value;
    if (!editorKey(cid, key) || !value || typeof value !== 'object' || JSON.stringify(value).length > 2_000_000) {
      throw new MockError(422, 'VALIDATION_FAILED', '课程编辑设置无效或太大');
    }
    patchMeta({ courseEditors: { ...(db.meta.courseEditors as object ?? {}), [key]: value } });
    return ok(value);
  }},
  { method: 'GET', pattern: '/courses/:cid/student/recommendations', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const points = db.kps.filter((point) => point.courseId === cid);
    const topic = points.find((point) => point.id === ctx.query.kpId) ?? points.find((point) => point.name.includes('现场保护')) ?? points[0];
    if (!topic) return ok({ points: [], topic: null, documents: [], tasks: [] });
    const documents = db.literatures.filter((item) => item.courseId === cid)
      .map((item) => ({ id: item.id, title: item.title, pages: item.pages, kind: item.documentKind }));
    return ok({
      points: points.map((point) => ({ id: point.id, name: point.name })),
      topic,
      documents,
      tasks: db.taskPoints.filter((point) => point.courseId === cid && point.sourceKpId === topic.id &&
        (!session.studentId || studentCanAccess(db, session.studentId, point)))
        .map((point) => ({ id: point.id, name: point.name }))
    });
  }},
  { method: 'POST', pattern: '/courses/:cid/student/document-requests', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const student = courseObject(db.students, session.studentId ?? '', cid, '学生账号不存在');
    const title = String(ctx.body?.title ?? '').trim().slice(0, 150);
    if (!title) throw new MockError(422, 'VALIDATION_FAILED', '请输入文献题名');
    const body = `${student.name} 申请传递《${title}》。`;
    const previous = db.notifications.find((notice) => notice.courseId === cid && notice.userId === 'T-01' && notice.body === body);
    if (previous) return ok(previous);
    return ok(createItem('notifications', {
      id: newId('NOTICE'), courseId: cid, userId: 'T-01', title: '文献传递申请', body,
      at: db.meta.teachingNow, read: false, warningId: null
    }));
  }},
  { method: 'GET', pattern: '/courses/:cid/classroom', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const teacher = session.role !== 'student';
    const students = db.students.filter((student) => student.courseId === cid);
    return ok({
      activities: db.classroomActivities.filter((activity) => activity.courseId === cid).slice().reverse().map((activity) => ({
        ...activity,
        responses: db.classroomResponses.filter((response) =>
          response.activityId === activity.id && (teacher || response.studentId === session.studentId)
        )
      })),
      messages: db.classroomMessages.filter((message) => message.courseId === cid).slice(-100),
      roster: teacher ? students.map((student) => ({
        id: student.id, name: student.name, completionRate: computeCompletion(db, cid, student.id).rate
      })) : []
    });
  }},
  { method: 'POST', pattern: '/courses/:cid/classroom/activities', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const kind = ctx.body?.kind as ClassroomActivity['kind'];
    const title = String(ctx.body?.title ?? '').trim().slice(0, 100);
    const body = String(ctx.body?.body ?? '').trim().slice(0, 2000);
    const options = Array.isArray(ctx.body?.options)
      ? [...new Set<string>(ctx.body.options.map((option: unknown) => String(option).trim().slice(0, 100)).filter(Boolean))].slice(0, 8)
      : [];
    const resourceUrl = String(ctx.body?.resourceUrl ?? '').trim();
    if (!kinds.includes(kind) || !title) throw new MockError(422, 'VALIDATION_FAILED', '请选择活动类型并填写标题');
    if (kind === 'vote' && options.length < 2) throw new MockError(422, 'VALIDATION_FAILED', '投票至少需要两个不同选项');
    if (resourceUrl && !/^https?:\/\/[^\s]+$/i.test(resourceUrl)) throw new MockError(422, 'VALIDATION_FAILED', '请输入有效的资料链接');
    const activity: ClassroomActivity = {
      id: newId('ACT'), courseId: cid, kind, title, body, options,
      resourceUrl: kind === 'resource' ? resourceUrl : undefined, at: db.meta.teachingNow, closed: false
    };
    createItem('classroomActivities', activity);
    for (const student of db.students.filter((item) => item.courseId === cid)) {
      createItem('notifications', { id: newId('NOTICE'), courseId: cid, userId: student.id, title, body, at: activity.at, read: false, warningId: null });
    }
    return ok(activity);
  }},
  { method: 'PUT', pattern: '/courses/:cid/classroom/activities/:aid/close', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const activity = courseObject(db.classroomActivities, ctx.params.aid, cid, '课堂活动不存在');
    return ok(patchItem('classroomActivities', activity.id, { closed: true }));
  }},
  { method: 'POST', pattern: '/courses/:cid/classroom/activities/:aid/respond', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const activity = courseObject(db.classroomActivities, ctx.params.aid, cid, '课堂活动不存在');
    const student = courseObject(db.students, session.studentId ?? '', cid, '学生账号不存在');
    const id = `${activity.id}-${student.id}`;
    const prior = db.classroomResponses.find((response) => response.id === id);
    if (prior) return ok(prior);
    if (activity.closed) throw new MockError(422, 'VALIDATION_FAILED', '活动已结束');
    const answer = activity.kind === 'checkin' ? '已签到' : activity.kind === 'resource'
      ? '已查阅' : String(ctx.body?.answer ?? '').trim().slice(0, 2000);
    if (!answer || (activity.kind === 'vote' && !activity.options.includes(answer))) {
      throw new MockError(422, 'VALIDATION_FAILED', '请选择或填写有效答案');
    }
    return ok(createItem('classroomResponses', {
      id, courseId: cid, activityId: activity.id, studentId: student.id, answer, at: db.meta.teachingNow
    }));
  }},
  { method: 'POST', pattern: '/courses/:cid/classroom/messages', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const body = String(ctx.body?.body ?? '').trim().slice(0, 2000);
    if (!body) throw new MockError(422, 'VALIDATION_FAILED', '请输入消息');
    return ok(createItem('classroomMessages', {
      id: newId('CHAT'), courseId: cid, author: session.name, authorId: session.userId, body, at: db.meta.teachingNow
    }));
  }},
  { method: 'POST', pattern: '/courses/:cid/notifications', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const title = String(ctx.body?.title ?? '').trim().slice(0, 100);
    const body = String(ctx.body?.body ?? '').trim().slice(0, 2000);
    const studentIds = new Set(Array.isArray(ctx.body?.studentIds) ? ctx.body.studentIds.map(String) : []);
    const students = db.students.filter((student) => student.courseId === cid && studentIds.has(student.id));
    if (!title || !body || !students.length || students.length !== studentIds.size) {
      throw new MockError(422, 'VALIDATION_FAILED', '请选择本课程学生并填写通知标题与内容');
    }
    return ok(students.map((student) => createItem('notifications', {
      id: newId('NOTICE'), courseId: cid, userId: student.id, title, body, at: db.meta.teachingNow, read: false, warningId: null
    })));
  }}
];

export function newId(prefix: string) {
  return `${prefix}-${crypto.getRandomValues(new Uint32Array(2)).join('-')}`;
}

function editorKey(cid: string, key: string) {
  return key === `exhibition.${cid}` || (key.startsWith(`model.${cid}.`) && /^[a-z0-9.-]{1,100}$/i.test(key));
}
