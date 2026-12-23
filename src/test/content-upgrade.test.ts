import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockRequest } from '@/mock/router';
import { getDb, reloadDb, resetAll } from '@/mock/db';
import { getMedia } from '@/lib/mediaStore';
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
  it('开始学习会保存独立进度，完成前保持门禁锁定', async () => {
    const learner = student('STU-01');
    const learningPath = async (session = learner) => (await call('GET', `/learning-path/${session.studentId}`, undefined, session)).data;
    const state = async (session = learner) => (await learningPath(session)).taskPoints.find((point: any) => point.id === 'TP-005').progress;
    const start = (taskPointId: string, session = learner) => call('POST', '/progress/start', { taskPointId }, session);
    expect(await state()).toBeNull();
    expect((await start('TP-005', teacher)).error?.code).toBe('PREVIEW_READONLY');
    expect((await start('TP-007')).error?.code).toBe('TASKPOINT_LOCKED');
    const before = await learningPath();
    const results = await Promise.all([start('TP-005'), start('TP-005')]);
    expect(results.map((result) => result.data.status)).toEqual(['in_progress', 'in_progress']);
    reloadDb();
    expect(await state()).toMatchObject({ status: 'in_progress', score: null });
    expect(await state(student('STU-02'))).toBeNull();
    expect((await learningPath()).completion).toEqual(before.completion);
    expect((await start('TP-007')).error?.code).toBe('TASKPOINT_LOCKED');
    expect((await call('POST', '/progress', { taskPointId: 'TP-005', watchedSec: 511 }, learner)).data.progress.status).toBe('completed');
    expect((await start('TP-005')).data.status).toBe('completed');
    expect(await state()).toMatchObject({ status: 'completed' });
  });

  it('学生的现场访问和侦查实验任务点均返回对应的随包视频和实际时长', async () => {
    const learner = student('STU-01');
    for (const [id, file] of [['TP-005', 'scene-interviews.mp4'], ['TP-016', 'investigation-experiment.mp4']]) {
      const video = await call('GET', `/video/${id}`, undefined, learner);
      const task = await call('GET', `/taskpoints/${id}`, undefined, learner);
      expect(video.data.asset.bundledUrl).toBe(`course-media/${file}`);
      expect(task.data.learning.assetId).toBe(video.data.asset.id);
      expect(task.data.learning.endSec).toBe(video.data.asset.durationSec);
    }
    expect((await call('GET', '/video/TP-003')).error?.status).toBe(404);
  });

  it('从静态目录读取随包 MP4 与字幕，并拒绝非单一文件名', async () => {
    const fetchMedia = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('课程素材'));
    try {
      const { data: { asset } } = await call('GET', '/video/TP-005');
      const paths = [asset.bundledUrl, asset.subtitles.storageKey.slice('public-media:'.length)];
      for (const path of paths) {
        expect(await getMedia('public-media:' + path)).toBeInstanceOf(Blob);
        expect(fetchMedia).toHaveBeenCalledWith(import.meta.env.BASE_URL + path);
      }
      for (const path of ['course-media/..', 'course-media/../video.mp4', 'course-media/%2e%2e/video.mp4']) {
        expect(await getMedia('public-media:' + path)).toBeNull();
      }
      expect(fetchMedia).toHaveBeenCalledTimes(paths.length);
    } finally {
      fetchMedia.mockRestore();
    }
  });

  it('新建任务点和改写演示任务点时，不沿用演示完成状态', async () => {
    const learner = student('STU-01');
    const initial = await call('GET', '/learning-path/STU-01', undefined, learner);
    expect(initial.data.taskPoints.find((point: any) => point.id === 'TP-001').progress.status).toBe('completed');

    const created = await call('POST', '/taskpoints', { taskId: 'TASK-01', name: '新学习任务', type: 'doc' });
    const edited = await call('PUT', '/taskpoints/TP-001', { name: '现场保护学习新任务' });
    expect(edited.data.name).toBe('现场保护学习新任务');

    const list = (await call('GET', '/learning-path/STU-01', undefined, learner)).data.taskPoints;
    expect(list.find((point: any) => point.id === created.data.id).progress).toBeNull();
    expect(list.find((point: any) => point.id === 'TP-001').progress).toBeNull();
    expect(list.find((point: any) => point.id === 'TP-002').progress.status).toBe('completed');

    await call('POST', '/progress', { taskPointId: 'TP-001', watchedSec: 600 }, learner);
    await call('PUT', '/taskpoints/TP-001', { name: '现场保护学习任务改名' });
    expect((await call('GET', '/taskpoints/TP-001', undefined, learner)).data.progress.status).toBe('completed');
    expect((await call('PUT', '/taskpoints/TP-001/offline-grade', { studentId: 'STU-01', score: 97 })).data.score).toBe(97);
    reloadDb();
    expect(getDb().progress.filter((item) => item.studentId === 'STU-01' && item.taskPointId === 'TP-001')).toEqual([
      expect.objectContaining({ status: 'completed', score: 97 })
    ]);
  });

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
