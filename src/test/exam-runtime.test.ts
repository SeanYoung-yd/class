import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteItem, getDb, patchItem, patchMeta, reloadDb, resetAll } from '@/mock/db';
import { mockRequest } from '@/mock/router';
import { requirePersistentExamStorage } from '@/mock/persistence';
import type { SessionUser } from '@/types/domain';

const cid = 'COURSE-CSI-001';
const teacher: SessionUser = { name: '教师', userId: 'T-01', account: 'T-01', role: 'teacher', studentId: null, courseIds: [cid], expiresAt: '2099-01-01T00:00:00Z' };
const student: SessionUser = { ...teacher, name: '学生', userId: 'STU-01', account: 'STU-01', role: 'student', studentId: 'STU-01' };
const anotherStudent: SessionUser = { ...student, userId: 'STU-02', account: 'STU-02', studentId: 'STU-02' };
const call = (method: string, route: string, body?: unknown, user = teacher, ip = '127.0.0.1') =>
  mockRequest(method, `/courses/${cid}/exams${route}`, body, {}, user, undefined, ip) as Promise<any>;
const path = (exam: { id: string }) => `/${exam.id}`;

beforeEach(() => resetAll());
afterEach(() => { vi.restoreAllMocks(); resetAll(); });

describe('多场考试与学生作答', () => {
  it('只向教师提供服务端识别的有效 IPv4 作为新建考试的来源建议', async () => {
    expect((await call('GET', '', undefined, teacher, '::ffff:192.0.2.8')).data.suggestedSourceIp).toBe('192.0.2.8');
    expect((await call('GET', '', undefined, teacher, '::1')).data.suggestedSourceIp).toBe('127.0.0.1');
    expect((await call('GET', '', undefined, teacher, '2001:db8::8')).data.suggestedSourceIp).toBeNull();
    expect((await call('GET', '', undefined, student, '192.0.2.9')).data).not.toHaveProperty('suggestedSourceIp');
  });

  it('保存草稿并单独发布，每场独立保存考试码、试卷和开考情况', async () => {
    const first = (await call('POST', '', { name: '随堂测试一', paperId: 'PAPER-A', ipAllowlist: ['127.0.0.1'] })).data;
    const second = (await call('POST', '', { name: '随堂测试二', paperId: 'PAPER-B', published: true })).data;
    expect(first.id).not.toBe(second.id);
    expect(first.accessCode).toMatch(/^\d{6}$/);
    expect((await call('GET', '')).data.items.map((item: any) => item.id)).toEqual(expect.arrayContaining([first.id, second.id]));
    expect((await call('GET', path(first), undefined, student)).error?.status).toBe(404);
    expect((await call('GET', '', undefined, student)).data.items.find((item: any) => item.id === first.id)).toBeUndefined();
    const opened = await call('PUT', path(first) + '/settings', { published: true, regenerateCode: true });
    expect(opened.data.accessCode).not.toBe(first.accessCode);
    expect((await call('GET', path(first), undefined, student)).data).not.toHaveProperty('accessCode');
    expect((await call('GET', path(first), undefined, student)).data).not.toHaveProperty('ipAllowlist');
    expect((await call('POST', path(first) + '/start', { accessCode: opened.data.accessCode }, student, '203.0.113.2')).error.status).toBe(403);
    expect((await call('POST', path(first) + '/start', { accessCode: first.accessCode }, student)).error.code).toBe('CODE_INVALID');
    expect((await call('POST', path(first) + '/start', { accessCode: opened.data.accessCode }, student)).data.ok).toBe(true);
    expect((await call('GET', path(second), undefined, student)).data.started).toBe(false);
    expect((await call('GET', path(second) + '/paper', undefined, student)).error.status).toBe(403);
    expect((await call('PUT', path(first) + '/settings', { paperId: 'PAPER-C' })).error?.status).toBe(422);
  });

  it('通过教学时钟开放后续场次，服务端倒计时跨重载并自动提交保存的答案', async () => {
    const wallStart = new Date('2028-02-01T00:00:00Z').getTime();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(wallStart);
    const teachingStart = Date.parse(getDb().meta.teachingNow) + 30_000;
    const exam = (await call('POST', '', {
      name: '定时考试', paperId: 'PAPER-A', durationMin: 10,
      startAt: new Date(teachingStart).toISOString(),
      endAt: new Date(teachingStart + 60_000).toISOString(), published: true
    })).data;
    const route = path(exam);
    const code = { accessCode: exam.accessCode };
    expect((await call('POST', route + '/start', code, student)).error.code).toBe('EXAM_NOT_STARTED');
    clock.mockReturnValue(wallStart + 30_000);
    expect((await call('POST', route + '/start', code, student)).data.remainingSeconds).toBe(60);
    const questionId = (await call('GET', route + '/paper', undefined, student)).data.items[0].questionId;
    const answers = { [questionId]: 'A' };
    expect((await call('PUT', route + '/draft', { answers: { ...answers, other: 'B' } }, student)).data.answers).toEqual(answers);
    reloadDb();
    clock.mockReturnValue(wallStart + 75_000);
    const restored = (await call('GET', route + '/paper', undefined, student)).data;
    expect(restored).toMatchObject({ draftAnswers: answers, remainingSeconds: 15 });
    expect((await call('POST', route + '/start', code, student)).data.remainingSeconds).toBe(15);
    clock.mockReturnValue(wallStart + 110_000);
    const submitted = (await call('GET', route + '/paper', undefined, student)).data;
    expect(submitted).toMatchObject({ remainingSeconds: 0, submitted: true, submission: { answers } });
    expect((await call('PUT', route + '/draft', { answers: {} }, student)).error?.status).toBe(409);
    expect((await call('POST', route + '/submit', { answers: {} }, student)).data.idempotent).toBe(true);
    const monitored = (await call('GET', route + '/roster')).data.items;
    expect(monitored.find((row: any) => row.studentId === student.studentId)).toMatchObject({ status: '已提交', sheetId: `SUBMISSION-${exam.id}-${student.studentId}` });
  });

  it('按真实考生记录切屏与抓拍，图片和人工复核仅提供给教师', async () => {
    const exam = (await call('POST', '', { name: '监控考试', paperId: 'PAPER-A', published: true })).data;
    const route = path(exam);
    expect((await call('POST', route + '/events', { type: '切屏' }, student)).error.status).toBe(403);
    await call('POST', route + '/start', { accessCode: exam.accessCode }, student);
    await call('POST', route + '/start', { accessCode: exam.accessCode }, anotherStudent);
    expect((await call('POST', route + '/events', { type: '切屏', studentId: anotherStudent.studentId }, student)).data.studentId).toBe(student.studentId);
    const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aXcAAAAASUVORK5CYII=';
    const photo = (await call('POST', route + '/events', { type: '抓拍', image }, student)).data;
    expect(photo).toMatchObject({ hasImage: true, reviewStatus: 'pending' });
    expect(photo).not.toHaveProperty('image');
    expect((await call('GET', route + '/events', undefined, anotherStudent)).data.items.every((event: any) => event.studentId === anotherStudent.studentId)).toBe(true);
    expect((await call('GET', route + '/events/' + photo.id + '/image', undefined, student)).error.status).toBe(403);
    expect((await call('GET', route + '/events/' + photo.id + '/image')).data.image).toBe(image);
    expect((await call('PUT', route + '/events/' + photo.id + '/review', { reviewStatus: 'confirmed' }, student)).error.status).toBe(403);
    expect((await call('PUT', route + '/events/' + photo.id + '/review', { reviewStatus: 'confirmed' })).data.reviewStatus).toBe('confirmed');
    expect((await call('GET', route + '/paper', undefined, student)).data.switchCount).toBe(1);
    expect((await call('GET', route + '/roster')).data.items.find((row: any) => row.studentId === student.studentId)).toMatchObject({ switches: 1, status: '进行中' });
  });

  it('组卷、发布、交卷、阅卷和再次发布各自保留正确的试卷与作答数据', async () => {
    const request = (method: string, route: string, body?: unknown, user = teacher, key?: string) =>
      mockRequest(method, `/courses/${cid}${route}`, body, {}, user, key, '127.0.0.1') as Promise<any>;
    const batchKey = 'c0000000-0000-4000-8000-000000000001';
    const createKey = 'c0000000-0000-4000-8000-000000000002';
    const batchInput = { newBatch: true, setCount: 3, repeatRatePercent: 0 };
    const [batch, retriedBatch] = await Promise.all([1, 2].map(() => request('POST', '/papers/generate', batchInput, teacher, batchKey)));
    expect(retriedBatch.data.papers.map(({ id }: { id: string }) => id)).toEqual(batch.data.papers.map(({ id }: { id: string }) => id));
    const paper = batch.data.papers.find((item: { items: { questionId: string }[] }) => item.items.some(({ questionId }) => getDb().questions.some((q) => q.id === questionId && q.type === 'short_answer')));
    expect(batch.data.pairwise.every(({ same }: { same: number }) => same === 0)).toBe(true);
    const selected = paper.items.map(({ questionId }: { questionId: string }) => getDb().questions.find((q) => q.id === questionId)!);
    const objective = selected.find((q: { type: string }) => q.type === 'single')!;
    const subjective = selected.find((q: { type: string }) => q.type === 'short_answer')!;
    const create = { name: '初次考试', paperId: paper.id, durationMin: 1, published: true };
    const [first, retriedExam] = await Promise.all([1, 2].map(() => request('POST', '/exams', create, teacher, createKey)));
    expect(first.data.id).toBe(retriedExam.data.id);
    expect(first.data).not.toHaveProperty('paperSnapshot');
    expect((await request('GET', `/papers/${paper.id}`)).data.paperLocked).toBe(true);
    patchItem('questions', objective.id, { stem: '为下一场考试调整的题干', answer: objective.answer === 'A' ? 'B' : 'A' });
    const route = '/exams' + path(first.data);
    await request('POST', route + '/start', { accessCode: first.data.accessCode }, student);
    expect((await request('GET', route + '/paper', undefined, student)).data.items.find(({ questionId }: { questionId: string }) => questionId === objective.id)
      ).toMatchObject({ stem: objective.stem });
    const draft = { [objective.id]: objective.answer, [subjective.id]: '完整论述。' };
    await request('PUT', route + '/draft', { answers: draft }, student);
    const [submitted, retry] = await Promise.all([1, 2].map(() => request('POST', route + '/submit', undefined, student)));
    expect(submitted.data).toMatchObject({ score: null, status: '待阅' });
    expect(retry.data).toMatchObject({ id: submitted.data.id, idempotent: true });
    const sheetPath = '/answer-sheets/' + submitted.data.id;
    expect((await request('GET', sheetPath)).data.questions.find(({ questionId }: { questionId: string }) => questionId === objective.id))
      .toMatchObject({ score: 10, question: { stem: objective.stem, answer: objective.answer } });
    expect((await request('PUT', sheetPath + '/grade', { score: 100 })).error.status).toBe(422);
    await request('PUT', sheetPath + '/grade', { comment: '请继续完善论证。' });
    const marked = await request('PUT', sheetPath + '/answers/' + subjective.id, { score: 8 });
    expect(marked.data).toMatchObject({ status: '已阅', score: Math.round(1800 / paper.questionCount) / 10, comment: '请继续完善论证。' });
    expect((await request('PUT', route + '/settings', { published: false })).error.status).toBe(422);
    expect((await request('PUT', route + '/settings', { ipAllowlist: ['192.0.2.8'] })).error.status).toBe(422);
    expect((await request('PUT', route + '/settings', { paperId: paper.id, published: true })).data.id).toBe(first.data.id);
    const second = (await request('POST', '/exams', { ...create, name: '再次考试' })).data;
    expect(second.id).not.toBe(first.data.id);
    expect((await request('GET', '/exams' + path(second), undefined, student)).data.started).toBe(false);
    await request('POST', '/exams' + path(second) + '/start', { accessCode: second.accessCode }, student);
    expect((await request('GET', '/exams' + path(second) + '/paper', undefined, student)).data.items.find(({ questionId }: { questionId: string }) => questionId === objective.id))
      .toMatchObject({ stem: '为下一场考试调整的题干' });
    reloadDb();
    expect((await request('GET', '/answer-sheets?view=question')).data).toMatchObject({ items: [], selectedQuestion: null });
    expect((await request('GET', '/answer-sheets?exam=' + first.data.id)).data.items).toEqual([expect.objectContaining({ id: submitted.data.id, score: marked.data.score })]);
    expect((await request('GET', '/answer-sheets?exam=' + second.id)).data.items).toEqual([]);
  });

  it('直接进入阅卷会收齐已到时考生最后保存的答案', async () => {
    const wall = new Date('2028-02-01T00:00:00Z').getTime();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(wall);
    const exam = (await call('POST', '', { name: '自动收卷', paperId: 'PAPER-A', durationMin: 1, published: true })).data;
    const route = path(exam);
    await call('POST', route + '/start', { accessCode: exam.accessCode }, student);
    const { questionId } = (await call('GET', route + '/paper', undefined, student)).data.items[0];
    await call('PUT', route + '/draft', { answers: { [questionId]: 'A' } }, student);
    clock.mockReturnValue(wall + 60_000);
    const grading = () => mockRequest('GET', `/courses/${cid}/answer-sheets?exam=${exam.id}`, undefined, {}, teacher) as Promise<any>;
    const [one, two] = await Promise.all([grading(), grading()]);
    expect(one.data.items).toEqual([expect.objectContaining({ answers: expect.arrayContaining([expect.objectContaining({ questionId, answer: 'A' })]) })]);
    expect(two.data.items).toEqual(one.data.items);
    reloadDb();
    expect(getDb().proctorEvents.filter(({ examId, type }) => examId === exam.id && type === '提交答卷')).toHaveLength(1);
  });

  it('并行保存不同题的改动，交卷回传服务端的最终答案', async () => {
    const exam = (await call('POST', '', { name: '多窗口答题', paperId: 'PAPER-A', published: true })).data;
    const route = path(exam);
    await call('POST', route + '/start', { accessCode: exam.accessCode }, student);
    const [first, second, third] = (await call('GET', route + '/paper', undefined, student)).data.items;
    await Promise.all([
      call('PUT', route + '/draft', { changes: { [first.questionId]: 'A' } }, student),
      call('PUT', route + '/draft', { changes: { [second.questionId]: 'B' } }, student)
    ]);
    const submitted = await call('POST', route + '/submit', { changes: { [first.questionId]: '', [third.questionId]: 'C' } }, student);
    expect(submitted.data.answers).toMatchObject({ [first.questionId]: '', [second.questionId]: 'B', [third.questionId]: 'C' });
    const again = await call('POST', route + '/submit', { changes: { [second.questionId]: 'D' } }, student);
    expect(again.data).toMatchObject({ idempotent: true, answers: submitted.data.answers });
    patchMeta({ examAttempts: {} });
    for (const event of getDb().proctorEvents.filter(({ examId }) => examId === exam.id)) deleteItem('proctorEvents', event.id);
    const restored = await call('GET', route + '/paper', undefined, student);
    expect(restored.data).toMatchObject({ submitted: true, submission: { id: submitted.data.id, answers: submitted.data.answers } });
    expect((await call('POST', route + '/start', { accessCode: exam.accessCode }, student)).data).toMatchObject({ submitted: true });
    expect(getDb().proctorEvents.filter(({ examId }) => examId === exam.id)).toHaveLength(0);
  });

  it('草稿到期后必须先更新考试时间才可发布', async () => {
    const wall = new Date('2028-02-01T00:00:00Z').getTime();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(wall);
    const draft = (await call('POST', '', { name: '稍后发布', paperId: 'PAPER-A', durationMin: 1 })).data;
    clock.mockReturnValue(wall + 60_000);
    expect(await call('PUT', path(draft) + '/settings', { published: true })).toMatchObject({ error: { status: 422 } });
    const endAt = new Date(Date.parse(draft.endAt) + 60_000).toISOString();
    expect(await call('PUT', path(draft) + '/settings', { endAt, published: true })).toMatchObject({ data: { status: '已发布', endAt } });
  });

  it('存储暂时失败时不会报告交卷成功，重试只生成一份答卷和一条记录', async () => {
    const values = new Map<string, string>();
    let writable = true;
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (!writable) throw new Error('模拟存储暂不可写');
        values.set(key, value);
      },
      removeItem: (key: string) => values.delete(key)
    });
    requirePersistentExamStorage();
    try {
      resetAll();
      const exam = (await call('POST', '', { name: '存储验证', paperId: 'PAPER-A', published: true })).data;
      const route = path(exam);
      await call('POST', route + '/start', { accessCode: exam.accessCode }, student);
      writable = false;
      expect(await call('POST', route + '/submit', {}, student)).toMatchObject({ error: { status: 500 } });
      expect(getDb().answerSheets.filter(({ examId }) => examId === exam.id)).toHaveLength(0);
      writable = true;
      expect(await call('POST', route + '/submit', {}, student)).toMatchObject({ data: { idempotent: false } });
      reloadDb();
      expect(getDb().answerSheets.filter(({ examId }) => examId === exam.id)).toHaveLength(1);
      expect(getDb().proctorEvents.filter(({ examId, type }) => examId === exam.id && type === '提交答卷')).toHaveLength(1);
    } finally {
      requirePersistentExamStorage(false);
      vi.unstubAllGlobals();
    }
  });
});
