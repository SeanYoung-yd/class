import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mockRequest } from '@/mock/router';
import { getDb, resetAll } from '@/mock/db';
import type { SessionUser } from '@/types/domain';

const cid = 'COURSE-CSI-001';
const teacher: SessionUser = { userId: 'T-01', account: 'T-01', name: '张老师', role: 'teacher', courseIds: [cid], studentId: null, expiresAt: '2099-01-01T00:00:00Z' };
const student = (id: string): SessionUser => ({ ...teacher, userId: id, account: id, role: 'student', studentId: id });
const call = (method: string, path: string, body?: unknown, session = teacher): Promise<any> => mockRequest(method, `/courses/${cid}${path}`, body, {}, session);
beforeEach(() => resetAll());
afterEach(() => resetAll());

describe('原文导入与召回', () => {
  it('从实际正文切片，合并与编辑后检索使用新内容', async () => {
    const content = '保全记录应说明时间地点与交接人员。'.repeat(70);
    const imported = await call('POST', '/kb/documents/import', { files: [{ name: '课程材料.txt', content, size: 5000 }] });
    expect(imported.error).toBeUndefined();
    const doc = imported.data.document;
    expect(doc.chunks.map((chunk: { content: string }) => chunk.content).join('')).toBe(content);
    const merged = await call('POST', `/kb/documents/${doc.id}/merge`, { chunkIds: doc.chunks.map((chunk: { id: string }) => chunk.id) });
    expect(merged.error).toBeUndefined();
    expect(getDb().documents.find((d) => d.id === doc.id)?.chunks).toHaveLength(1);
    await call('PUT', `/kb/chunks/${doc.chunks[0].id}`, { title: '修订', content: '研讨档案包含独立观察记录及复核信息。' });
    await call('PUT', '/kb/manage', { settings: { topK: 1, minScore: 0 } });
    const answer = await call('POST', '/kb/ask', { question: '研讨档案包含什么信息' });
    expect(answer.data.citations).toHaveLength(1);
    expect(answer.data.answer).toContain('研讨档案');
    await call('DELETE', `/kb/chunks/${doc.chunks[0].id}`);
    const absent = await call('POST', '/kb/ask', { question: '研讨档案包含什么信息' });
    expect(absent.data.citations.some((citation: { documentId: string }) => citation.documentId === doc.id)).toBe(false);
  });
  it('拒绝无原文导入与越权写入，不产生半份导入', async () => {
    const before = getDb().documents.length;
    const result = await call('POST', '/kb/documents/import', { files: [{ name: '有正文.txt', content: '测试正文' }, { name: '无正文.txt' }] });
    expect(result.error?.status).toBe(422);
    expect(getDb().documents).toHaveLength(before);
    expect((await call('POST', '/kb/libraries', { name: '无权限' }, student('STU-01'))).error?.status).toBe(403);
  });
});

describe('学习内容可见性与视频替换', () => {
  it('学生只能读取发布且班级允许的富媒体内容', async () => {
    const created = await call('POST', '/media-docs', { name: '学习材料', blocks: [{ id: 'BLOCK-NEW', type: 'text', text: '课程正文' }] });
    const id = created.data.id;
    expect((await call('GET', `/media-docs/${id}`, undefined, student('STU-01'))).error?.status).toBe(403);
    await call('PUT', `/media-docs/${id}`, { status: 'published' });
    const classId = getDb().students.find((s) => s.id === 'STU-01')!.classId;
    await call('PUT', '/resource-metadata', { resourceId: id, classIds: [classId] });
    expect((await call('GET', `/media-docs/${id}`, undefined, student('STU-01'))).data.name).toBe('学习材料');
    expect((await call('GET', `/media-docs/${id}`, undefined, student('STU-02'))).error?.status).toBe(403);
  });
  it('电子书越界正文从学生响应中移除', async () => {
    await call('PUT', '/decks/DECK-001/range', { startPage: 2, endPage: 4 });
    const learned = await call('GET', '/decks/DECK-001', undefined, student('STU-01'));
    expect(learned.data.pages[0].body).toEqual([]);
    expect(learned.data.pages[1].body.length).toBeGreaterThan(0);
    expect((await call('POST', '/decks/DECK-001/quiz-responses', { answer: 'A' }, student('STU-01'))).error?.status).toBe(403);
  });
  it('较短替换视频重置有效片段并保留历史记录与成绩', async () => {
    const records = structuredClone(getDb().records);
    const scores = structuredClone(getDb().scores);
    const replaced = await call('POST', '/video/TP-001/replace', { durationSec: 15, measured: { durationSec: 15, width: 1920, height: 1080, bitrateKbps: 200 }, file: { name: '教学片段.mp4', mime: 'video/mp4', storageKey: 'saved-file', size: 1000 } });
    expect(replaced.data.asset.startSec).toBe(0);
    expect(replaced.data.asset.endSec).toBe(15);
    expect(replaced.data.asset.specValid).toBe(false);
    expect(getDb().records).toEqual(records);
    expect(getDb().scores).toEqual(scores);
    expect(getDb().taskPoints.find((tp) => tp.id === 'TP-001')?.effectiveDurationSec).toBe(15);
  });
});
