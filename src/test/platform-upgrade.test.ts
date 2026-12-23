import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TASK_POINT_TYPE_ORDER } from '@/data/labels';
import { taskResourceKey } from '@/domain/taskResources';
import { CHECKIN_SECONDS, GRADE_SAMPLE_TASK_ID, TASK_POINT_GRADE_SAMPLES } from '@/domain/taskPointResults';
import type { AttendanceRecord, SessionUser } from '@/types/domain';
import { getAudit, getDb, patchItem, patchMeta, reloadDb, resetAll } from '@/mock/db';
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
  it('图谱按项目统计，教师和学生的三层链接与详情权限一致', async () => {
    const tree = (await courseCall('GET', '/competency/tree?projectId=PROJ-01')).data;
    const project = tree.groups[0].jobs[0].projects[0];
    expect(tree.counts).toMatchObject({ projects: 1, tasks: project.tasks.length, taskPoints: project.tasks.flatMap((task: any) => task.taskPoints).length });
    expect((await courseCall('GET', `/competency/tree?projectId=${encodeURIComponent(project.projectKey)}`)).data).toEqual(tree);
    expect((await courseCall('GET', '/competency/tree?projectId=missing')).data).toMatchObject({ groups: [], counts: { projects: 0, tasks: 0, taskPoints: 0 } });
    const taskId = project.tasks[0].id;
    const pointId = project.tasks[0].taskPoints[0].id;
    const studentTask = (await courseCall('GET', `/tasks/${taskId}`, undefined, a)).data;
    expect(studentTask).toMatchObject({ id: taskId, mode: 'learn' });
    expect(studentTask.taskGroups.some((group: any) => group.taskPointIds.includes(pointId))).toBe(true);
    expect((await courseCall('GET', `/taskpoints/${pointId}`, undefined, a)).data).toMatchObject({ id: pointId, mode: 'learn' });
    for (const { id } of project.tasks) patchItem('tasks', id, { publishedAt: null });
    expect((await courseCall('GET', '/competency/tree?projectId=PROJ-01', undefined, a)).data.groups).toEqual([]);
    expect(await courseCall('GET', '/projects/PROJ-01', undefined, a)).toMatchObject({ error: { status: 404 } });
    expect(await courseCall('GET', `/tasks/${taskId}`, undefined, a)).toMatchObject({ error: { status: 404 } });
    expect(await courseCall('GET', `/taskpoints/${pointId}`, undefined, a)).toMatchObject({ error: { status: 404 } });
    expect((await courseCall('GET', '/projects/PROJ-01')).data).toMatchObject({ mode: 'edit' });
  });

  it('学生菜单仅显示学习入口，考勤管理写入返回 403', async () => {
    const navigation = (await courseCall('GET', '/nav', undefined, a)).data;
    expect(navigation.workspaces.map((workspace: { key: string }) => workspace.key)).toEqual(['student']);
    expect(navigation.workspaces[0].modules.map((module: { key: string }) => module.key)).toEqual([
      'student-tasks', 'student-grades', 'student-practice', 'student-exams', 'peer', 'literature', 'recommendations'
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
    expect((await courseCall('POST', '/attendance/enter')).error.status).toBe(422);
    expect((await courseCall('POST', '/attendance/capture', { scene: '视频开始' })).error.status).toBe(422);
    expect(getDb().attendance).toHaveLength(count);
    const registered = (await courseCall('POST', '/attendance/enter', { studentId: a.studentId })).data;
    expect(registered.record.studentId).toBe(a.studentId);
  });

  it('教师可查看合成抓拍样例，学生记录与真实抓拍不受影响', async () => {
    const path = '/attendance/records';
    const teacherRows: AttendanceRecord[] = (await courseCall('GET', path)).data.items;
    const examples = teacherRows.filter((row) => row.comparisonExample);
    expect(examples).toHaveLength(9);
    expect(new Set(examples.map((row) => row.studentId))).toEqual(new Set(['STU-01', 'STU-02', 'STU-03']));
    expect(teacherRows.some((row) => !row.image)).toBe(true);
    expect(teacherRows.find((row) => row.id === 'ATT-003')).toMatchObject({
      source: 'camera', result: 'failed', image: '/attendance-examples/att-003.jpg', comparisonExample: { confidence: 0.36 }
    });
    const firstPage = (await courseCall('GET', `${path}?withImage=true&pageSize=1`)).data;
    expect(firstPage).toMatchObject({ total: examples.length, items: examples.slice(0, 1) });
    const studentRows = (await courseCall('GET', `${path}?withImage=true`, undefined, a)).data;
    expect(studentRows).toMatchObject({ total: 0, items: [] });
    expect((await courseCall('GET', `${path}/ATT-003/image`)).data.image).toBe('/attendance-examples/att-003.jpg');
    expect((await courseCall('GET', `${path}/ATT-003/image`, undefined, a)).data.image).toBe('');
    expect((await courseCall('GET', `${path}/ATT-003/image`, undefined, b)).error.status).toBe(404);
    expect((await courseCall('GET', `${path}/ATT-EX-031/image`)).data.image).toBe('/attendance-examples/att-ex-031.jpg');
    expect((await courseCall('GET', `${path}/ATT-EX-031/image`, undefined, a)).error.status).toBe(404);
    const capture = 'data:image/jpeg;base64,AA==';
    await courseCall('PUT', `${path}/ATT-003/image`, { image: capture, source: 'camera' });
    expect((await courseCall('GET', `${path}/ATT-003/image`)).data.image).toBe(capture);
    const ownCaptures = (await courseCall('GET', `${path}?withImage=true`, undefined, a)).data;
    expect(ownCaptures).toMatchObject({ total: 1, items: [{ id: 'ATT-003', image: capture, result: 'unverified' }] });
  });

  it('入课抓拍以学生会话绑定本人，按当前日期保存且重试只写一条', async () => {
    const url = `/courses/${cid}/attendance/entry-capture`;
    const captureId = '12345678-1234-1234-1234-123456789abc';
    const image = 'data:image/jpeg;base64,AA==';
    const now = new Date('2026-12-19T16:30:00Z');
    vi.useFakeTimers();
    vi.setSystemTime(now);
    try {
      const count = getDb().attendance.length;
      expect((await courseCall('POST', '/attendance/entry-capture', { image })).error.status).toBe(403);
      expect((await mockRequest('POST', url, { image: '' }, {}, a, captureId) as any).error.status).toBe(422);
      const first = (await mockRequest('POST', url, { image }, {}, a, captureId) as any).data.record;
      const retried = (await mockRequest('POST', url, { image }, {}, a, captureId) as any).data.record;
      expect(first).toMatchObject({ studentId: a.studentId, image, source: 'camera', result: 'unverified', at: now.toISOString() });
      expect(retried.id).toBe(first.id);
      expect(getDb().attendance).toHaveLength(count + 1);
      const { data } = await mockRequest('GET', `/courses/${cid}/attendance/records`, undefined, { date: '2026-12-20' }, teacher) as any;
      expect(data.items.map((row: any) => row.id)).toEqual([first.id]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('教师可复核带照片的真实抓拍，结论持久保存且重复提交不重复登记', async () => {
    const captureUrl = `/courses/${cid}/attendance/entry-capture`;
    const image = 'data:image/jpeg;base64,AA==';
    const first = (await mockRequest('POST', captureUrl, { image }, {}, a, '12345678-1234-1234-1234-123456789abc') as any).data.record;
    const second = (await mockRequest('POST', captureUrl, { image }, {}, b, '12345678-1234-1234-1234-123456789abc') as any).data.record;
    const recordPath = '/attendance/records';
    const reviewPath = `${recordPath}/${first.id}/review`;

    expect((await courseCall('PUT', reviewPath, { result: 'matched' }, a)).error.status).toBe(403);
    expect((await call('PUT', `/courses/${otherCourse}${reviewPath}`, { result: 'matched' })).error.status).toBe(404);
    expect((await courseCall('PUT', reviewPath, { result: 'unverified' })).error.status).toBe(422);
    expect((await courseCall('PUT', `${recordPath}/ATT-003/review`, { result: 'failed' })).error.status).toBe(422);
    expect((await courseCall('PUT', `${recordPath}/ATT-EX-031/review`, { result: 'matched' })).error.status).toBe(404);
    const manual = (await courseCall('POST', '/attendance/enter', { studentId: a.studentId })).data.record;
    expect((await courseCall('PUT', `${recordPath}/${manual.id}/review`, { result: 'matched' })).error.status).toBe(422);

    const confirmed = (await courseCall('PUT', reviewPath, { result: 'matched' })).data.record;
    expect(confirmed).toMatchObject({ ...first, result: 'matched', note: '学生确认并保存入课抓拍' });
    expect((await courseCall('PUT', `${recordPath}/${second.id}/review`, { result: 'failed' })).data.record.result).toBe('failed');
    reloadDb();
    const records: AttendanceRecord[] = (await courseCall('GET', `${recordPath}?withImage=true`)).data.items;
    expect(records.find((record) => record.id === first.id)).toEqual(confirmed);
    expect(records.find((record) => record.id === second.id)?.result).toBe('failed');

    const auditCount = getAudit().length;
    expect((await courseCall('PUT', reviewPath, { result: 'matched' })).data.record).toEqual(confirmed);
    expect((await courseCall('PUT', reviewPath, { result: 'failed' })).error.status).toBe(409);
    expect(getAudit()).toHaveLength(auditCount);
  });

  it('学生视频考勤绑定本人、视频任务及事件', async () => {
    const path = '/taskpoints/TP-001/video-attendance';
    const saved = (await courseCall('POST', path, { event: 'start', studentId: b.studentId, scene: '进入课程' }, a)).data;
    expect(saved.record).toMatchObject({ studentId: a.studentId, taskPointId: 'TP-001', scene: '视频开始', trigger: '视频学习' });
    expect((await courseCall('POST', path, { event: '课程登记' }, a)).error.status).toBe(422);
    expect((await courseCall('POST', '/taskpoints/TP-999/video-attendance', { event: 'start' }, a)).error.status).toBe(404);
    expect((await courseCall('POST', path, { event: 'start' })).error.status).toBe(403);
    await courseCall('PUT', '/attendance/policy', { videoNodes: false });
    expect((await courseCall('POST', path, { event: 'start' }, a)).error.status).toBe(403);
  });

  it('按课程配置抓拍节点和失败处理，并保留未采集画面的记录', async () => {
    const path = '/taskpoints/TP-001/video-attendance';
    expect(await courseCall('PUT', '/attendance/policy', { randomRange: {} })).toMatchObject({ error: { status: 422 } });
    await courseCall('PUT', '/attendance/policy', { playbackEvents: ['resume'], strategy: 'random', randomRange: [30, 30] });
    reloadDb();
    expect(await call('GET', `/courses/${otherCourse}/attendance/policy`)).toMatchObject({ data: { strategy: 'interval' } });
    expect(await courseCall('POST', path, { event: 'start' }, a)).toMatchObject({ error: { status: 422 } });
    expect(await courseCall('POST', path, { event: 'interval' }, a)).toMatchObject({ error: { status: 422 } });
    expect(await courseCall('POST', path, { event: 'resume' }, a)).toMatchObject({ data: { blocked: false, record: { scene: '暂停再播', result: 'failed', image: '' } } });
    await courseCall('PUT', '/attendance/policy', { failurePolicy: 'block' });
    expect(await courseCall('POST', path, { event: 'random' }, a)).toMatchObject({ data: { blocked: true, record: { scene: '播放中随机', result: 'failed' } } });
  });

  it('教师登记和视频考勤使用实际发生时间', async () => {
    const now = new Date('2026-12-19T16:30:00Z');
    vi.useFakeTimers();
    vi.setSystemTime(now);
    try {
      const registered = await courseCall('POST', '/attendance/enter', { studentId: a.studentId });
      const manual = await courseCall('POST', '/attendance/capture', { studentId: a.studentId, scene: '视频开始' });
      const video = await courseCall('POST', '/taskpoints/TP-001/video-attendance', { event: 'start' }, a);
      expect([registered, manual, video].map(({ data }) => data.record.at)).toEqual(Array(3).fill(now.toISOString()));
    } finally {
      vi.useRealTimers();
    }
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
      expect((await courseCall('GET', `/taskpoints/${created.data.id}/offline-grade`)).error).toBeUndefined();
    }
    const point = getDb().taskPoints.slice().reverse().find((item) => item.type === 'custom')!;
    expect((await courseCall('POST', '/tasks/TASK-01/publish', {
      targets: [{ type: 'individual', ids: [a.userId] }], taskPointIds: [point.id]
    })).error).toBeUndefined();
    expect((await courseCall('GET', `/taskpoints/${point.id}`, undefined, b)).error.status).toBe(404);
    expect((await courseCall('POST', `/taskpoints/${point.id}/sign-in-release`)).data.released).toBe(true);
    expect((await courseCall('POST', `/taskpoints/${point.id}/check-in`, undefined, a)).data.ok).toBe(true);
    expect((await courseCall('GET', `/taskpoints/${point.id}/offline-grade`)).data.map((row: { id: string }) => row.id)).toEqual([a.userId]);
    expect((await courseCall('GET', `/taskpoints/${point.id}/offline-grade`, undefined, b)).error.status).toBe(404);
    expect((await courseCall('PUT', `/taskpoints/${point.id}/offline-grade`, { studentId: a.userId, score: 100 }, a)).error.status).toBe(403);
    expect((await courseCall('PUT', `/taskpoints/${point.id}/offline-grade`, { studentId: b.userId, score: 90 })).error.status).toBe(404);
    expect((await courseCall('PUT', `/taskpoints/${point.id}/offline-grade`, { studentId: a.userId, score: 90 })).error).toBeUndefined();
    expect(getDb().scores.find((score) => score.taskPointId === point.id && score.studentId === a.studentId)?.score).toBe(90);
    expect((await courseCall('POST', '/tasks/TASK-01/publish', {
      targets: [{ type: 'individual', ids: [a.userId, b.userId] }], taskPointIds: [point.id]
    })).error).toBeUndefined();
    const grades = `/taskpoints/${point.id}/offline-grade`;
    expect((await courseCall('GET', grades)).data).toHaveLength(2);
    expect((await courseCall('GET', grades, undefined, a)).data).toEqual([
      expect.objectContaining({ id: a.studentId, score: 90, status: 'completed' })
    ]);
    expect((await courseCall('GET', grades, undefined, b)).data).toEqual([
      expect.objectContaining({ id: b.studentId, score: null, status: 'not_started' })
    ]);
  });

  it('八类教学样例提供三人完整成绩表且不生成正式课程成绩', async () => {
    const { data: task } = await courseCall('GET', `/tasks/${GRADE_SAMPLE_TASK_ID}`);
    expect(task.taskPoints.map((point: { type: string }) => point.type)).toEqual(TASK_POINT_GRADE_SAMPLES.map(([type]) => type));
    const summaries = new Set<string>();
    for (const point of task.taskPoints) {
      const endpoint = `/taskpoints/${point.id}/offline-grade`;
      const { data: roster } = await courseCall('GET', endpoint);
      expect(roster).toHaveLength(3);
      summaries.add(JSON.stringify(roster.map(({ score, status, submittedAt }: { score: number | null; status: string; submittedAt: string | null }) => [score, status, !!submittedAt])));
      if (point.type === 'approval') expect(roster.map((row: { score: number | null }) => row.score)).toEqual([92.6, 80, null]);
      expect(roster[0].detail).toBeTruthy();
      expect((await courseCall('GET', endpoint, undefined, a)).error.status).toBe(403);
      expect(getDb().scores.some((row) => row.taskPointId === point.id)).toBe(false);
    }
    expect(summaries.size).toBe(8);
  });

  it('现场签到按本轮验证签到码、期满和结束，重试不会增加人数', async () => {
    const point = (await courseCall('POST', '/taskpoints', { taskId: 'TASK-01', type: 'custom', name: '设备归还记录' })).data;
    const path = `/taskpoints/${point.id}`;
    const session = path + '/sign-in-session';
    const sign = path + '/check-in';
    expect((await courseCall('GET', path)).data.checkinReleased).toBe(false);
    expect((await courseCall('POST', session, { action: 'start' }, a)).error.status).toBe(403);
    const started = (await courseCall('POST', session, { action: 'start' })).data;
    expect((await courseCall('GET', path)).data.checkinReleased).toBe(true);
    expect(started.code).toMatch(/^\d{6}$/);
    expect(Date.parse(started.endsAt) - Date.parse(started.startedAt)).toBe(CHECKIN_SECONDS * 1000);
    expect((await courseCall('GET', session, undefined, a)).data).toEqual({ active: true, signed: false, legacy: false, id: started.id });
    expect((await courseCall('POST', sign, { code: '' }, a)).error.code).toBe('CHECKIN_CODE');
    expect((await courseCall('POST', sign, { code: started.code, sessionId: started.id }, a)).data.ok).toBe(true);
    expect((await courseCall('POST', sign, { code: started.code, sessionId: started.id }, a)).data.idempotent).toBe(true);
    expect((await courseCall('GET', session)).data.rows.filter((row: { signedAt: string }) => row.signedAt)).toHaveLength(1);
    const ended = (await courseCall('POST', session, { action: 'end', id: started.id })).data;
    expect(ended.endedAt).toBeTruthy();
    expect((await courseCall('POST', sign, { code: started.code, sessionId: started.id }, b)).error.code).toBe('CHECKIN_CLOSED');
    const refreshed = (await courseCall('POST', session, { action: 'start' })).data;
    expect(refreshed.id).not.toBe(started.id);
    expect((await courseCall('POST', sign, { code: started.code, sessionId: started.id }, b)).error.code).toBe('CHECKIN_CLOSED');
    const future = vi.spyOn(Date, 'now').mockReturnValue(Date.parse(refreshed.endsAt) + 1);
    try {
      expect((await courseCall('GET', session)).data.endedAt).toBe(refreshed.endsAt);
      expect((await courseCall('POST', sign, { code: refreshed.code, sessionId: refreshed.id }, b)).error.code).toBe('CHECKIN_CLOSED');
    } finally {
      future.mockRestore();
    }
  });

  it('引用其他课程资源后只允许发布对象从任务点预览', async () => {
    const point = (await courseCall('POST', '/taskpoints', { taskId: 'TASK-01', name: '参考资料实践', type: 'custom' })).data;
    const root = `/taskpoints/${point.id}`;
    const catalog = (await courseCall('GET', `${root}/resource-options`)).data;
    const video = catalog.options.find((entry: { courseId: string; kind: string }) => entry.courseId === otherCourse && entry.kind === 'video');
    const key = taskResourceKey(video);
    const restrictedTeacher = { ...teacher, courseIds: [cid] };
    expect((await courseCall('PUT', `${root}/resource-refs`, { key, attach: true }, restrictedTeacher)).error.status).toBe(404);
    expect((await courseCall('GET', `${root}/resource-options`, undefined, a)).error.status).toBe(403);
    expect((await courseCall('PUT', `${root}/resource-refs`, { key, attach: true })).data).toHaveLength(1);
    expect((await courseCall('PUT', `${root}/resource-refs`, { key, attach: true })).data).toHaveLength(1);
    await courseCall('POST', '/tasks/TASK-01/publish', { targets: [{ type: 'individual', ids: [a.userId] }], taskPointIds: [point.id] });
    reloadDb();
    const preview = `${root}/resource-refs?key=${encodeURIComponent(key)}`;
    const asset = (await courseCall('GET', preview, undefined, a)).data.video;
    expect(asset.id).toBe(video.id);
    expect((await courseCall('GET', preview, undefined, b)).error.status).toBe(404);
    patchMeta({ resourceMetadata: { [otherCourse]: { [asset.taskPointId]: { classIds: ['OTHER-CLASS'] } } } });
    expect((await courseCall('GET', preview, undefined, a)).error.status).toBe(404);
    await courseCall('PUT', `${root}/resource-refs`, { key, attach: false });
    expect((await courseCall('GET', preview, undefined, a)).error.status).toBe(404);
    const deck = getDb().decks.find((item) => item.courseId === cid)!;
    const allowedPage = deck.pages[1];
    patchItem('decks', deck.id, { startPage: allowedPage.pageNo, endPage: allowedPage.pageNo });
    const slidesKey = taskResourceKey({ kind: 'slides', id: deck.id, courseId: cid });
    await courseCall('PUT', `${root}/resource-refs`, { key: slidesKey, attach: true });
    expect((await courseCall('GET', `${root}/resource-refs?key=${encodeURIComponent(slidesKey)}`, undefined, a)).data.pages)
      .toEqual([{ title: allowedPage.title, text: allowedPage.body.join('\n') }]);
  });

  it('学生文献传递仅可申请推荐文献，重复提交不产生第二条通知', async () => {
    const path = '/student/document-requests';
    const request = { literatureId: 'LIT-001', method: 'email', email: 'learner@example.org' };
    expect((await courseCall('POST', path, { ...request, email: 'invalid' }, a)).error.status).toBe(422);
    expect((await courseCall('POST', path, { ...request, literatureId: '不存在' }, a)).error.status).toBe(404);
    const submitted = (await courseCall('POST', path, request, a)).data;
    reloadDb();
    expect((await courseCall('POST', path, request, a)).data).toEqual(submitted);
    expect((await courseCall('GET', path, undefined, a)).data).toEqual([submitted]);
    expect((await courseCall('GET', path, undefined, b)).data).toEqual([]);
    expect(getDb().notifications.filter((notice) => notice.title === '文献传递申请')).toHaveLength(1);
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
