import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mockRequest } from '@/mock/router';
import { getDb, reloadDb, resetAll } from '@/mock/db';
import type { PracticeConfig, PracticeKind, PracticeRun } from '@/domain/learningPractice';
import type { SessionUser } from '@/types/domain';

const cid = 'COURSE-CSI-001';
const base = '/courses/' + cid;
const owner = (id: string, role: 'teacher' | 'student'): SessionUser => ({
  userId: id, name: id, account: id, courseIds: [cid], role, studentId: role === 'student' ? id : null, expiresAt: '2099-12-23T10:00:00Z',
});
const teacher = owner('T-01', 'teacher');
const student = owner('STU-01', 'student');
const peer = owner('STU-02', 'student');

type View = { config: PracticeConfig; revision: number; run: PracticeRun };
const call = async <T,>(method: string, path: string, body: unknown = undefined, session = teacher) =>
  await mockRequest(method, base + path, body, {}, session) as { data?: T; error?: { status: number; message: string } };

async function published(kind: PracticeKind) {
  const created = await call<{ id: string }>('POST', '/learning-practices', { kind, taskId: 'TASK-01' });
  expect(created.error).toBeUndefined();
  const id = created.data!.id;
  const root = '/taskpoints/' + id + '/learning-practice';
  const draft = (await call<View>('GET', root)).data!;
  expect((await call<View>('GET', root, undefined, student)).data?.config).toBeNull();
  expect((await call<View>('PUT', root, { revision: draft.revision, config: { ...draft.config, published: true } })).error).toBeUndefined();
  const read = async (session = student) => (await call<View>('GET', root, undefined, session)).data!;
  const step = async (endpoint: string, run: PracticeRun, response?: string, other?: object) =>
    call<View>('POST', root + '/' + endpoint, { revision: run.revision, version: run.version, node: run.current, response, ...other }, student);
  return { id, root, read, step };
}

beforeEach(() => resetAll());
afterEach(() => resetAll());

describe('AI 实践任务点', () => {
  it('服务器不返回参考答案，错答不解锁，最终成绩和进度持久化', async () => {
    const { id, read, step } = await published('ladder');
    const start = await read();
    if (start.config.kind !== 'ladder') throw new Error('expected ladder');
    expect(start.config.dimensions.map(({ question }) => question.answer)).toEqual(['', '', '']);
    expect(start.config.dimensions[1].question.prompt).toBe('');
    expect((await step('answer', start.run, '交接时间、交接人及签收记录', { node: 'd2' })).error?.status).toBe(422);
    const wrong = (await step('answer', start.run, '材料封面颜色')).data!.run;
    expect(wrong.current).toBe('d1');
    const first = (await step('answer', wrong, '材料来源与唯一编号')).data!.run;
    const second = (await step('answer', first, '交接时间、交接人及签收记录')).data!.run;
    const done = (await step('answer', second, '保留原记录并说明补充原因')).data!.run;
    expect(done.current).toBeNull();
    expect(getDb().scores.find((grade) => grade.taskPointId === id && grade.studentId === 'STU-01')?.score).toBe(100);
    reloadDb();
    expect((await read()).run.current).toBeNull();
    expect((await read(peer)).run.current).toBe('d1');
    expect((await step('answer', wrong, '材料来源与唯一编号')).error?.status).toBe(409);
  });

  it('对话由多个角色回复，两个分支分别可以完成并解锁成就', async () => {
    const { read, root, step } = await published('story');
    const dialogue = (await step('dialogue', (await read()).run, '我先确认材料的来源。')).data!.run;
    expect(dialogue.turns.start.map(({ role }) => role)).toEqual(['learner', 'mentor', 'archivist']);
    const branch = (await step('answer', dialogue, '我选择核对来源')).data!.run;
    expect(branch.current).toBe('source');
    const end = (await step('answer', branch, '我核对提供者和记录日期。')).data!.run;
    expect(end.achievements).toEqual(['a1']);
    const reset = (await step('restart', end)).data!.run;
    expect(reset.turns).toEqual({});
    reloadDb();
    expect((await call<{ reports: { studentId: string; run: PracticeRun }[] }>('GET', root)).data?.reports)
      .toMatchObject([{ studentId: 'STU-01', run: { current: null, achievements: ['a1'] } }]);
    const another = (await step('answer', reset, '我选择整理交接')).data!.run;
    const otherEnd = (await step('answer', another, '我已整理交接记录。')).data!.run;
    expect(otherEnd.achievements).toEqual(['a2']);
  });

  it('任务链仅传递真实经过节点的记忆，教师预设不会让学生绕过作品提交', async () => {
    const { read, step } = await published('chain');
    const first = (await step('answer', (await read()).run, '来源和编号已经复核，还需要补充说明。')).data!.run;
    expect(first.current).toBe('practice');
    expect(first.memory['待补充事项']).toContain('编号');
    const middle = (await step('answer', first, '补充缺失信息、核对依据并复核。')).data!.run;
    expect(middle.memory['补充说明评价']).toContain('依据');
    const end = (await step('answer', middle, '核对编号、来源和复核结论。')).data!.run;
    expect(end.path).toEqual(['dialog', 'practice', 'final']);
    expect(end.current).toBeNull();
    expect((await read(peer)).run.path).toEqual(['dialog']);
    const reset = (await step('restart', end)).data!.run;
    const upload = (await step('answer', reset, '材料编号和来源已复核，可以完整归档。')).data!.run;
    expect(upload.current).toBe('upload');
    expect((await step('answer', upload, '归档说明')).error?.status).toBe(422);
  });
});
