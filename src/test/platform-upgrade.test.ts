import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TASK_POINT_TYPE_ORDER } from '@/data/labels';
import type { SessionUser } from '@/types/domain';
import { getDb, resetAll } from '@/mock/db';
import { mockRequest } from '@/mock/router';

const cid = 'COURSE-CSI-001';
const otherCourse = 'COURSE-CSI-SHELL';
const teacher: SessionUser = {
  userId: 'T-01', account: 'T-01', name: '张老师', role: 'teacher', studentId: null,
  courseIds: [cid, otherCourse], expiresAt: new Date(Date.now() + 3_600_000).toISOString()
};
const learner = (id: string): SessionUser => ({
  ...teacher, userId: id, account: id, name: id === 'STU-01' ? '陈雨' : '李明', role: 'student', studentId: id, courseIds: [cid]
});
const a = learner('STU-01');
const b = learner('STU-02');
const call = (method: string, path: string, body?: unknown, session: SessionUser | null = teacher) =>
  mockRequest(method, path, body, {}, session) as Promise<any>;
const courseCall = (method: string, path: string, body?: unknown, session = teacher) =>
  call(method, `/courses/${cid}${path}`, body, session);

beforeEach(() => { resetAll(); });
afterEach(() => { resetAll(); });

describe('按课程与角色贯通', () => {
  it('学生菜单仅显示学习入口，考勤管理写入返回 403', async () => {
    const navigation = (await courseCall('GET', '/nav', undefined, a)).data;
    expect(navigation.workspaces.map((workspace: { key: string }) => workspace.key)).toEqual(['student']);
    expect(navigation.workspaces[0].modules.map((module: { key: string }) => module.key)).toEqual([
      'student-tasks', 'student-grades', 'student-practice', 'student-exams', 'peer', 'recommendations'
    ]);
    const count = getDb().attendance.length;
    for (const [method, route] of [
      ['PUT', '/attendance/policy'],
      ['POST', '/attendance/enter'],
      ['POST', '/attendance/capture'],
      ['PUT', '/attendance/records/ATT-001/image']
    ]) {
      expect((await courseCall(method, route, { studentId: a.studentId }, a)).error.status).toBe(403);
    }
    expect(getDb().attendance).toHaveLength(count);
    const registered = (await courseCall('POST', '/attendance/enter', { studentId: a.studentId })).data;
    expect(registered.record.studentId).toBe(a.studentId);
  });

  it('学生视频考勤绑定本人、视频任务及事件', async () => {
    const path = '/taskpoints/TP-001/video-attendance';
    const saved = (await courseCall('POST', path, { event: 'start', studentId: b.studentId, scene: '进入课程' }, a)).data;
    expect(saved.record).toMatchObject({ studentId: a.studentId, scene: '视频开始', trigger: '视频学习' });
    expect((await courseCall('POST', path, { event: '课程登记' }, a)).error.status).toBe(422);
    expect((await courseCall('POST', '/taskpoints/TP-999/video-attendance', { event: 'start' }, a)).error.status).toBe(404);
    expect((await courseCall('POST', path, { event: 'start' })).error.status).toBe(403);
    await courseCall('PUT', '/attendance/policy', { videoNodes: false });
    expect((await courseCall('POST', path, { event: 'start' }, a)).error.status).toBe(403);
  });

  it('不存在的学生档案和越权学生档案均返回 404', async () => {
    const missing = (await courseCall('GET', '/analytics/students/STU-31')).error;
    const forbidden = (await courseCall('GET', '/analytics/students/STU-02', undefined, a)).error;
    expect(missing.status).toBe(404);
    expect(forbidden.status).toBe(404);
    expect((await courseCall('GET', '/analytics/students/STU-01', undefined, a)).data.student.id).toBe(a.studentId);
  });
  it('验证码一次性，两名学生可登录且无管理数据', async () => {
    const challenge = (await call('GET', '/auth/captcha', undefined, null)).data;
    const [first, second] = challenge.prompt.match(/\d+/g).map(Number);
    const body = { account: b.account, password: 'edu2026', captcha: { id: challenge.id, answer: String(first + second) } };
    const session = (await call('POST', '/auth/login', body, null)).data;
    expect(session.studentId).toBe(b.studentId);
    expect(session.courseIds).toEqual([cid]);
    expect((await call('POST', '/auth/login', body, null)).error.status).toBe(422);
    expect((await call('GET', '/admin/compliance/evidence', undefined, session)).error.status).toBe(403);
  });

  it('章节生成节点数一致，跨课选择十节点并去除重复', async () => {
    const chapters = (await courseCall('GET', '/graph-chapters')).data;
    const chapter = chapters.find((item: any) => item.knowledgeCount >= 10);
    const created = (await courseCall('POST', '/graphs/from-chapters', { chapterId: chapter.id })).data.graph;
    expect(created.nodes).toHaveLength(chapter.knowledgeCount);
    const nodeIds = created.nodes.slice(0, 10).map((node: any) => node.id);
    const synced = (await courseCall('POST', `/graphs/${created.id}/sync`, { nodeIds, courseId: otherCourse })).data;
    expect(synced.added + synced.conflictCount).toBe(10);
    const repeated = (await courseCall('POST', `/graphs/${created.id}/sync`, { nodeIds, courseId: otherCourse })).data;
    expect(repeated.added).toBe(0);
  });

  it('17 类任务点可建，自定义签到与线下成绩只对发布对象可见', async () => {
    expect(TASK_POINT_TYPE_ORDER).toHaveLength(17);
    for (const type of TASK_POINT_TYPE_ORDER) {
      const created = await courseCall('POST', '/taskpoints', { taskId: 'TASK-01', name: `课程活动 ${type}`, type });
      expect(created.data?.type).toBe(type);
    }
    const point = getDb().taskPoints.slice().reverse().find((item) => item.type === 'custom')!;
    expect((await courseCall('POST', '/tasks/TASK-01/publish', {
      targets: [{ type: 'individual', ids: [a.userId] }], taskPointIds: [point.id]
    })).error).toBeUndefined();
    expect((await courseCall('GET', `/taskpoints/${point.id}`, undefined, b)).error.status).toBe(404);
    expect((await courseCall('POST', `/taskpoints/${point.id}/sign-in-release`)).data.released).toBe(true);
    expect((await courseCall('POST', `/taskpoints/${point.id}/check-in`, undefined, a)).data.ok).toBe(true);
    expect((await courseCall('PUT', `/taskpoints/${point.id}/offline-grade`, { studentId: a.userId, score: 90 })).error).toBeUndefined();
    expect(getDb().scores.find((score) => score.taskPointId === point.id && score.studentId === a.studentId)?.score).toBe(90);
  });

  it('两名学生的实践对话独立', async () => {
    const scene = '/practice/scenarios/SCN-001';
    const original = (await courseCall('GET', scene, undefined, b)).data.dialogTurns;
    await courseCall('POST', scene + '/dialogs', { content: '记录原始状态' }, a);
    expect((await courseCall('GET', scene, undefined, a)).data.dialogTurns).toHaveLength(2);
    expect((await courseCall('GET', scene, undefined, b)).data.dialogTurns).toEqual(original);
  });

  it('课堂提交按学生隔离，重置连续一致并保留结构', async () => {
    const point = (await courseCall('POST', '/taskpoints', { taskId: 'TASK-01', name: '补充资料', type: 'doc' })).data;
    const activity = (await courseCall('POST', '/classroom/activities', { kind: 'vote', title: '复习主题', options: ['知识图谱', '课程资料'] })).data;
    const response = await courseCall('POST', `/classroom/activities/${activity.id}/respond`, { answer: '知识图谱' }, a);
    expect(response.data.studentId).toBe(a.studentId);
    expect((await courseCall('GET', '/classroom', undefined, b)).data.activities[0].responses).toEqual([]);
    const first = (await call('POST', '/admin/demo/reset')).data;
    const second = (await call('POST', '/admin/demo/reset')).data;
    expect(first).toEqual(second);
    expect((await courseCall('GET', `/taskpoints/${point.id}`)).data.name).toBe('补充资料');
    expect((await courseCall('GET', '/classroom', undefined, a)).data.activities).toEqual([]);
  });
});
