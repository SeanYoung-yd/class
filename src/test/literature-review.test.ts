import { afterEach, describe, expect, it } from 'vitest';
import { HANDOUT_PAGES } from '@/data/handout';
import { getDb, patchItem, reloadDb, resetAll, resetLearningData } from '@/mock/db';
import { mockRequest } from '@/mock/router';
import type { SessionUser } from '@/types/domain';

const cid = 'COURSE-CSI-001';
const session: SessionUser = { name: '教师', userId: 'T-01', account: 'T-01', role: 'teacher', studentId: null, courseIds: [cid], expiresAt: new Date(Date.now() + 60000).toISOString() };
const url = '/courses/' + cid + '/research/literatures/LIT-001';
const call = (method: string, suffix: string, body?: unknown, query = {}) => mockRequest(method, url + suffix, body, query, session) as Promise<any>;
const student: SessionUser = { ...session, name: '学生', userId: 'STU-01', account: 'STU-01', role: 'student', studentId: 'STU-01' };
const library = '/courses/' + cid + '/research/literatures';

afterEach(() => resetAll());

describe('英文演示文献的对照译文', () => {
  it('按页提供完整固定译文，并兼容保存过旧译文的演示文献', async () => {
    const resource = library + '/LIT-002';
    const read = (suffix = '') => mockRequest('GET', resource + suffix, undefined, {}, session) as Promise<any>;
    patchItem('literatures', 'LIT-002', {
      publishedToStudents: true,
      translation: [{ page: 9, source: 'Old excerpt', target: '旧摘录' }],
    });
    reloadDb();
    const { data: literature } = await read();
    const { data: { segments } } = await read('/translation');
    expect(literature.publishedToStudents).toBe(true);
    expect(literature.translation).toEqual(segments);
    expect(literature.pages).toHaveLength(16);
    for (const { pageNo, paragraphs } of literature.pages) {
      const current = literature.translation.filter((segment: { page: number }) => segment.page === pageNo);
      expect(current.map((segment: { source: string }) => segment.source)).toEqual(paragraphs);
      expect(current.map((segment: { target: string }) => segment.target)).toEqual([
        '刑事侦查学是一门应用学科，研究侦查活动的规律、侦查措施以及证据的运用。',
        '现场保护是侦查工作的起点。侦查人员应立即划定保护范围、设置警戒线，并记录现场的原始状态。',
        '证据审查应当围绕合法性、真实性和关联性展开，并对证据链中的薄弱环节予以补强。',
      ]);
    }
  });
});

describe('课程讲义阅读工具', () => {
  it('文献署名、讲义正文和导出内容使用通用课程信息', async () => {
    const { data: list } = await mockRequest('GET', '/courses/' + cid + '/research/literatures', undefined, {}, session) as any;
    expect(list.find((item: { id: string }) => item.id === 'LIT-001').authors).toBe('课程团队');
    for (const path of ['', '/pdf-info', '/concepts', '/wordcloud']) {
      const { data } = await call('GET', path);
      expect(data).toBeDefined();
      expect(JSON.stringify(data)).not.toContain('云南警官学院');
    }
  });

  it('返回可查到的原文段落和实体出现位置', async () => {
    const { data: answer } = await call('POST', '/ask', { question: '保管链应记录哪些环节？' });
    expect(answer.citations.length).toBeGreaterThan(0);
    for (const citation of answer.citations) expect(HANDOUT_PAGES[citation.page - 1].paragraphs[citation.paragraph]).toContain(citation.quote);
    const { data: wordcloud } = await call('GET', '/wordcloud', undefined, { type: 'place' });
    const term = wordcloud.terms.find((entry: { term: string }) => entry.term === '昆明');
    expect(term.count).toBeGreaterThan(0);
    expect(term.locations).toHaveLength(term.count);
    for (const hit of term.locations) expect(HANDOUT_PAGES[hit.page - 1].paragraphs[hit.paragraph].slice(hit.offset)).toMatch(/^昆明/);
  });

  it('章节摘要、Markdown 和筛选试题使用一致的页码和原文', async () => {
    const { data: digest } = await call('GET', '/summary');
    expect(digest.summaries).toHaveLength(HANDOUT_PAGES.length);
    const chapter = digest.summaries[6];
    expect(digest.markdown).toContain('## ' + chapter.chapter);
    expect(digest.markdown).toContain('第 ' + chapter.page + ' 页');
    const { data: quizzes } = await call('GET', '/quizzes', undefined, { chapter: chapter.chapter });
    expect(quizzes.items).toHaveLength(2);
    for (const quiz of quizzes.items) {
      expect(quiz.chapter).toBe(chapter.chapter);
      expect(quiz.page).toBe(chapter.page);
      expect(quiz.answer).toBe(HANDOUT_PAGES[quiz.page - 1].paragraphs[quiz.paragraph]);
    }
  });

  it('脑图与 Markdown 展示同一原文关系，可以定位到段落或流程图', async () => {
    const { data } = await call('GET', '/concepts');
    const chapter = data.map.chapters.find((item: { page: number }) => item.page === 7);
    const relation = chapter.relations.find((item: { kind: string }) => item.kind === '图示顺序');
    expect(relation).toMatchObject({ from: '提取登记', to: '独立封装', evidence: { kind: 'figure', page: 7, title: '保管链' } });
    expect(data.markdown).toContain('提取登记 图示顺序 独立封装（第 7 页图示《保管链》）');
    const paragraphRelation = chapter.relations.find((item: { kind: string }) => item.kind === '原文同句');
    const { from, to, evidence } = paragraphRelation;
    expect(HANDOUT_PAGES[6].paragraphs[evidence.paragraph]).toContain(evidence.quote);
    expect(evidence.quote).toContain(from);
    expect(evidence.quote).toContain(to);
    expect(data.markdown).toContain(`${from} 原文同句 ${to}`);
  });

  it('发布后学生才可读文献及其阅读工具，撤回后直接链接也关闭', async () => {
    const studentCall = (method: string, suffix: string, body?: unknown) => mockRequest(method, url + suffix, body, { q: '证据' }, student) as Promise<any>;
    const list = () => mockRequest('GET', library, undefined, {}, student) as Promise<any>;
    const tools = ['', '/pages/1', '/concepts', '/summary', '/wordcloud', '/quizzes', '/search', '/pdf-info', '/translation'];
    expect((await list()).data).toEqual([]);
    for (const route of tools) expect((await studentCall('GET', route)).error.status).toBe(404);
    expect((await studentCall('POST', '/ask', { question: '证据' })).error.status).toBe(404);
    expect((await studentCall('PUT', '/publication', { published: true })).error.status).toBe(403);

    expect((await call('PUT', '/publication', { published: true })).data).toEqual({ publishedToStudents: true });
    reloadDb();
    expect((await list()).data.map((entry: { id: string }) => entry.id)).toEqual(['LIT-001']);
    for (const route of tools) expect((await studentCall('GET', route)).data).toBeDefined();
    expect((await studentCall('GET', '/concepts')).data.markdown).toContain('原文同句');
    expect((await studentCall('POST', '/ask', { question: '证据' })).data.citations.length).toBeGreaterThan(0);
    const outsider = { ...student, studentId: 'STU-999' };
    expect((await mockRequest('GET', url, undefined, {}, outsider) as any).error.status).toBe(404);

    expect((await call('PUT', '/publication', { published: false })).data).toEqual({ publishedToStudents: false });
    reloadDb();
    expect((await list()).data).toEqual([]);
    expect((await studentCall('GET', '/concepts')).error.status).toBe(404);
    expect((await call('GET', '/concepts')).data.markdown).toContain('原文同句');
  });

  it('教师导入带来源的文献，发布和正文在重置学习进度后保留', async () => {
    const content = '证据移交环节应填写交接记录，包括接收人员和接收时间。公安机关检查现场记录并核实材料。';
    const payload = { title: '公开课堂材料', authors: '课程教师', language: 'zh', content, sourceUrl: 'https://example.org/course-reading' };
    const submit = (body: unknown, user = session) => mockRequest('POST', library, body, {}, user) as Promise<any>;
    expect((await submit(payload, student)).error.status).toBe(403);
    expect((await submit({ ...payload, sourceUrl: 'javascript:alert(1)' })).error.status).toBe(422);
    const { id } = (await submit(payload)).data;
    const resource = `${library}/${id}`;
    const open = (user = session) => mockRequest('GET', resource, undefined, {}, user) as Promise<any>;
    expect((await open(student)).error.status).toBe(404);
    expect((await open()).data).toMatchObject({ sourceUrl: payload.sourceUrl, pageCount: 1, pages: [{ paragraphs: [content] }] });
    expect((await mockRequest('PUT', `${resource}/publication`, { published: true }, {}, session) as any).data.publishedToStudents).toBe(true);
    resetLearningData();
    expect((await open(student)).data.title).toBe('公开课堂材料');
  });
});

describe('阅读器文献传递', () => {
  const historyPath = '/courses/' + cid + '/research/document-requests';
  const requestPath = url + '/document-requests';
  const learner = { ...student, name: '陈雨' };
  const otherLearner = { ...learner, userId: 'STU-02', studentId: 'STU-02' };
  const operationId = 'f6459dd8-c008-4f09-b57a-d2fa8ac20faf';
  const submit = (body: unknown, user = learner) => mockRequest('POST', requestPath, body, {}, user, operationId) as Promise<any>;
  const history = (user = learner) => mockRequest('GET', historyPath, undefined, {}, user) as Promise<any>;
  const payload = { email: 'reader@example.org', range: '2–6', purpose: '复习课程' };

  it('继承文献发布权限，校验页码，重复请求返回相同编号', async () => {
    expect((await submit(payload)).error.status).toBe(404);
    await call('PUT', '/publication', { published: true });
    expect((await submit({ ...payload, range: '2–19' })).error.status).toBe(422);
    expect((await submit({ ...payload, range: '7–2' })).error.status).toBe(422);
    expect((await submit({ ...payload, email: 'reader' })).error.status).toBe(422);
    const { data: record } = await submit(payload);
    expect(record.id).toMatch(/^LIT-REQ-\d{8}-\d{3}$/);
    expect(record).toMatchObject({ firstPage: 2, lastPage: 6, status: 'pending', processedAt: null });
    reloadDb();
    expect((await submit(payload)).data.id).toBe(record.id);
    expect((await submit({ ...payload, range: '1' })).error.status).toBe(409);
    const { data: entries } = await history();
    expect(entries.find((item: { id: string }) => item.id === record.id)).toEqual(record);
    expect(entries.filter((item: { sample?: true }) => item.sample).map((item: { status: string }) => item.status)).toEqual(['pending', 'sent', 'sent']);
    expect((await history(otherLearner)).data.every((item: { sample?: true }) => item.sample)).toBe(true);
  });

  it('教师按课程处理申请，申请人在自己的列表中看见更新', async () => {
    await call('PUT', '/publication', { published: true });
    const { data: record } = await submit(payload);
    const inbox = (user = session) => mockRequest('GET', historyPath + '/inbox', undefined, {}, user) as Promise<any>;
    const change = (status: string, user = session) => mockRequest('PUT', historyPath + '/' + record.id, { status }, {}, user) as Promise<any>;
    expect((await inbox(learner)).error.status).toBe(403);
    expect((await change('searching', learner)).error.status).toBe(403);
    expect((await inbox()).data).toEqual([record]);
    expect((await change('sent')).error.status).toBe(409);
    const { data: searching } = await change('searching');
    expect(searching).toMatchObject({ id: record.id, requestedAt: record.requestedAt, status: 'searching', searchStartedAt: expect.any(String), processedAt: null });
    expect((await change('searching')).data).toEqual(searching);
    reloadDb();
    expect((await history()).data[0]).toEqual(searching);
    const { data: processed } = await change('sent');
    expect(processed).toMatchObject({ id: record.id, status: 'sent', searchStartedAt: searching.searchStartedAt, processedAt: expect.any(String) });
    expect((await change('sent')).data).toEqual(processed);
    expect((await change('rejected')).error.status).toBe(409);
    reloadDb();
    expect((await history()).data[0]).toEqual(processed);
  });

  it('保留旧申请直接处理的行为，历史记录不补造检索时间', async () => {
    await call('PUT', '/publication', { published: true });
    const { data: record } = await submit(payload);
    const saved = getDb().notifications.find(({ id }) => id === record.id)?.literatureDelivery;
    expect(saved).toBeDefined();
    const { searchStartedAt: _searchStartedAt, ...legacy } = saved!;
    patchItem('notifications', record.id, { literatureDelivery: legacy });
    reloadDb();
    const { data: processed } = await mockRequest('PUT', historyPath + '/' + record.id, { status: 'sent' }, {}, session) as any;
    expect(processed).toMatchObject({ status: 'sent', processedAt: expect.any(String) });
    expect((await history()).data[0]).not.toHaveProperty('searchStartedAt');
  });
});
