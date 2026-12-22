import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mockRequest } from '@/mock/router';
import { resetAll } from '@/mock/db';
import type { SessionUser } from '@/types/domain';

const cid = 'COURSE-CSI-001';
const teacher: SessionUser = { userId: 'T-01', account: 'T-01', name: '教师', role: 'teacher', courseIds: [cid], studentId: null, expiresAt: '2099-01-01T00:00:00Z' };
const student: SessionUser = { ...teacher, userId: 'STU-01', account: 'STU-01', role: 'student', studentId: 'STU-01' };
const exam = 'EXAM-REVIEW-PRACTICE';
const sheetId = 'SHEET-REVIEW-PRACTICE';
const list = '/answer-sheets';
const sheetPath = `${list}/${sheetId}`;
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMB/ax79Y4AAAAASUVORK5CYII=';
const call = (method: string, path: string, body?: unknown, query: Record<string, unknown> = {}, session = teacher) =>
  mockRequest(method, `/courses/${cid}${path}`, body, query, session) as Promise<any>;

beforeEach(resetAll);
afterEach(resetAll);

describe('按考试阅卷', () => {
  it('按人和按题筛选同一场考试，教师评语与题级分数独立保存', async () => {
    const people = (await call('GET', list, undefined, { exam, pageSize: 1 })).data;
    expect(people.items.map((sheet: any) => sheet.id)).toEqual([sheetId]);
    expect(people.total).toBe(1);
    const questionId = people.items[0].answers[0].questionId;
    const beforeGrade = await call('PUT', `${sheetPath}/grade`, { comment: '请补充论证过程。' });
    expect(beforeGrade.data).toMatchObject({ score: null, status: '待阅', comment: '请补充论证过程。' });
    const questionGrade = `${sheetPath}/answers/${questionId}`;
    expect((await call('PUT', questionGrade, { score: '' })).error?.status).toBe(422);
    expect((await call('PUT', questionGrade, { score: 11 })).error?.status).toBe(422);
    const graded = await call('PUT', questionGrade, { score: 8.5 });
    expect(graded.data).toMatchObject({ score: 85, status: '已阅', comment: '请补充论证过程。' });
    const byQuestion = (await call('GET', list, undefined, { exam, view: 'question', questionId })).data;
    expect(byQuestion.selectedQuestion.id).toBe(questionId);
    expect(byQuestion.items).toEqual([expect.objectContaining({ id: sheetId, score: 85, answers: [expect.objectContaining({ questionId, score: 8.5 })] })]);
    expect((await call('GET', list, undefined, { exam: 'EXAM-001' })).data.items.every((sheet: any) => sheet.id !== sheetId)).toBe(true);
  });

  it('把图片与位置批注保存到指定答卷，并在按题列表中显示批注', async () => {
    const questionId = (await call('GET', sheetPath)).data.answers[0].questionId;
    expect((await call('PUT', `${sheetPath}/image`, { image }, {}, student)).error?.status).toBe(403);
    expect((await call('PUT', `${sheetPath}/image`, { image: 'data:image/svg+xml;base64,PHN2Zy8+' })).error?.status).toBe(422);
    expect((await call('PUT', `${sheetPath}/image`, { image })).data.image).toBe(image);
    const note = '在此处补全依据';
    const invalid = await call('POST', `${sheetPath}/annotations`, { questionId: 'Q-0001', note });
    expect(invalid.error?.status).toBe(404);
    const marked = await call('POST', `${sheetPath}/annotations`, { questionId, note, x: 0.9, y: 0.9, w: 0.25, h: 0.2 });
    expect(marked.data.annotations).toEqual([expect.objectContaining({ questionId, note, x: 0.75, y: 0.8, w: 0.25, h: 0.2 })]);
    const details = await call('GET', sheetPath);
    expect(details.data.image).toBe(image);
    expect(details.data.annotations[0].note).toBe(note);
    const reviewed = await call('GET', list, undefined, { exam, view: 'question', questionId });
    expect(reviewed.data.items[0].annotations[0].note).toBe(note);
    expect(reviewed.data.items[0].image).toBeUndefined();
  });
});
