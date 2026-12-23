import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SessionUser } from '@/types/domain';
import { getDb, patchItem, patchMeta, reloadDb, resetAll } from '@/mock/db';
import { mockRequest } from '@/mock/router';

const cid = 'COURSE-CSI-001';
const expiresAt = new Date(Date.now() + 60_000).toISOString();
const teacher: SessionUser = { name: '教师', userId: 'T-01', account: 'T-01', role: 'teacher', studentId: null, courseIds: [cid], expiresAt };
const secondTeacher: SessionUser = { ...teacher, name: '课程研究教师', userId: 'T-02', account: 'T-02' };
const student: SessionUser = { ...teacher, name: '学生', userId: 'STU-01', account: 'STU-01', role: 'student', studentId: 'STU-01' };
const call = (method: string, route: string, body?: unknown, session = teacher, clientIp?: string) =>
  mockRequest(method, `/courses/${cid}${route}`, body, {}, session, undefined, clientIp) as Promise<any>;

beforeEach(() => resetAll());
afterEach(() => resetAll());

describe('作业互评分配', () => {
  const reviewer: SessionUser = { ...student, userId: 'STU-02', account: 'STU-02', studentId: 'STU-02' };
  const configure = (id: string, reviewerIds: string[]) => call('PUT', `/peer/configuration/${id}`, { reviewerIds });
  const list = (session: SessionUser) => call('GET', '/peer/assignments', undefined, session);
  const review = (id: string, session: SessionUser) => call('POST', '/peer/reviews', { assignmentId: id, score: 85, comment: '论证清楚，可以补充实例。' }, session);

  it('按具体作业和学生分配，撤回待评保留已提交评语', async () => {
    const draftId = 'ASSIGN-001';
    const selectedId = 'ASSIGN-003';
    expect((await list(reviewer)).data.reviewsToDo).toEqual([]);
    expect((await configure(selectedId, ['STU-01'])).error?.status).toBe(422);
    expect((await configure(selectedId, ['OTHER-COURSE'])).error?.status).toBe(422);
    expect((await call('GET', '/peer/configuration', undefined, reviewer)).error?.status).toBe(403);
    expect((await call('PUT', `/peer/configuration/${selectedId}`, { reviewerIds: ['STU-02'] }, reviewer)).error?.status).toBe(403);
    expect((await configure(selectedId, ['STU-02', 'STU-02'])).data.reviewerIds).toEqual(['STU-02']);
    expect((await configure('ASSIGN-002', ['STU-01'])).data.reviewerIds).toEqual(['STU-01']);
    expect((await configure(draftId, ['STU-02'])).data.reviewerIds).toEqual(['STU-02']);
    expect((await configure(draftId, [])).data.reviewerIds).toEqual([]);
    reloadDb();

    const todo = (await list(reviewer)).data.reviewsToDo;
    expect(todo).toEqual([expect.objectContaining({ id: selectedId, title: '讯问规范作业', score: null })]);
    expect((await list(student)).data.reviewsToDo.map((item: any) => item.id)).toEqual(['ASSIGN-002']);
    expect((await review(draftId, reviewer)).error?.status).toBe(403);
    expect((await review(selectedId, student)).error?.status).toBe(403);
    expect((await review(selectedId, reviewer)).data.idempotent).toBe(false);
    expect((await review(selectedId, reviewer)).data.idempotent).toBe(true);
    expect((await configure(selectedId, [])).data.reviewerIds).toEqual([]);
    const result = (await list(teacher)).data.items;
    expect(result).toContainEqual(expect.objectContaining({ id: selectedId, score: 85, teacherScore: null }));
    expect(result).toContainEqual(expect.objectContaining({ id: 'ASSIGN-002', reviewerCount: 1, submittedCount: 1, participation: 100 }));
    expect((await list(reviewer)).data.reviewsToDo).toEqual([expect.objectContaining({ id: selectedId, score: 85 })]);
    expect((await call('PUT', `/peer/assignments/${selectedId}/grade`, { score: 89 }, reviewer)).error?.status).toBe(403);
    expect((await call('PUT', `/peer/assignments/${selectedId}/grade`, { score: 90 })).data.score).toBe(90);
    expect((await call('GET', `/peer/configuration/${selectedId}`)).data).toMatchObject({ teacherScore: 90, reviews: [{ reviewer: 'STU-02', score: 85 }] });
    expect((await list(student)).data.items).toContainEqual(expect.objectContaining({ id: selectedId, teacherScore: 90, total: 61.5 }));
    expect((await call('PUT', '/peer/weights', { teacherWeight: -10, studentWeight: 50, participationWeight: 60 })).error?.code).toBe('WEIGHT_SUM_INVALID');
  });

  it('保留已有互评，并绑定到原来那一份作业', async () => {
    patchMeta({ peerReviews: [{ assignmentId: 'PEER-001', courseId: cid, reviewer: 'STU-02', score: 79, comment: '旧评语' }] });
    expect((await list(reviewer)).data.reviewsToDo).toEqual([expect.objectContaining({ id: 'ASSIGN-001', score: 79, comment: '旧评语' })]);
    expect((await list(teacher)).data.items).toEqual([expect.objectContaining({ id: 'ASSIGN-001', score: 79, teacherScore: 90 })]);
  });
});

describe('考核闭环', () => {
  it('按 0%、1%、2%、3%、80% 组出各三套，题干不重复并保留历次结果', async () => {
    const ids = new Set<string>();
    for (const repeatRatePercent of [0, 1, 2, 3, 80]) {
      const result = await call('POST', '/papers/generate', { repeatRatePercent, setCount: 3 });
      expect(result.error).toBeUndefined();
      expect(result.data.papers).toHaveLength(3);
      for (const paper of result.data.papers) {
        ids.add(paper.id);
        const stems = paper.items.map((item: any) => getDb().questions.find((question) => question.id === item.questionId)?.stem);
        expect(new Set(stems).size).toBe(paper.questionCount);
        expect(paper.repeatRateActual).toBe(repeatRatePercent / 100);
      }
      expect(result.data.pairwise).toHaveLength(3);
      expect(result.data.pairwise.every((pair: any) => pair.same === result.data.plan.k)).toBe(true);
      if (repeatRatePercent === 0) {
        expect(result.data.plan).toMatchObject({ n: 100, k: 0, uniqueQuestionCount: 300 });
        expect(new Set(result.data.papers.flatMap((paper: any) => paper.items.map((item: any) => item.questionId))).size).toBe(300);
      }
    }
    expect(ids.size).toBe(15);
  });

  it('拒绝非整数的重复率，且题库无可用题时不会保存 0% 空卷', async () => {
    for (const invalid of [-0.1, 0.5, 81, '']) {
      expect((await call('POST', '/papers/generate', { repeatRatePercent: invalid })).error?.code).toBe('PAPER_RATE_INVALID');
    }
    const before = (await call('GET', '/papers')).data.total;
    const request = await call('POST', '/papers/generate', { repeatRatePercent: 0, kpIds: ['无对应知识点'] });
    expect(request.error?.code).toBe('PAPER_BANK_INSUFFICIENT');
    expect((await call('GET', '/papers')).data.total).toBe(before);
  });

  it('同一重复率的两次组卷保存独立批次，重载后可查到各自的三套试卷', async () => {
    const generate = () => call('POST', '/papers/generate', { repeatRatePercent: 0, setCount: 3, newBatch: true });
    const first = (await generate()).data;
    const second = (await generate()).data;
    expect(second.batchId).not.toBe(first.batchId);
    reloadDb();
    const batches = (await call('GET', `/paper-batches?batchId=${encodeURIComponent(first.batchId)}`)).data;
    expect(batches.items.map((batch: any) => batch.id)).toEqual([second.batchId, first.batchId]);
    expect(batches.selected.papers.map((paper: any) => paper.id)).toEqual(first.papers.map((paper: any) => paper.id));
    expect(batches.selected.pairwise.map((pair: any) => pair.same)).toEqual([0, 0, 0]);
  });

  it('学生不能提前取卷，错误来源 IP 或缺失考试码不能开考，答卷重复提交不改分', async () => {
    const info = await call('GET', '/exams/EXAM-001', undefined, student);
    expect(info.data.accessCode).toBeUndefined();
    expect((await call('GET', '/exams/EXAM-001/paper', undefined, student)).error.status).toBe(403);
    const code = getDb().exams[0].accessCode;
    expect((await call('POST', '/exams/EXAM-001/start', { accessCode: code, ip: '127.0.0.1' }, student, '203.0.113.1')).error.status).toBe(403);
    expect((await call('POST', '/exams/EXAM-001/start', {}, student, '127.0.0.1')).error.status).toBe(403);
    expect((await call('POST', '/exams/EXAM-001/start', { accessCode: code }, student, '127.0.0.1')).error).toBeUndefined();
    const paper = (await call('GET', '/exams/EXAM-001/paper', undefined, student)).data;
    expect(paper.exam.accessCode).toBeUndefined();
    expect(paper.items[0].answer).toBeUndefined();
    const answers = Object.fromEntries(paper.items.map((item: any) => [item.questionId, getDb().questions.find((question) => question.id === item.questionId)?.answer]));
    const first = await call('POST', '/exams/EXAM-001/submit', { answers }, student);
    expect(first.data.score).toBe(100);
    const second = await call('POST', '/exams/EXAM-001/submit', { answers: {} }, student);
    expect(second.data).toMatchObject({ score: 100, idempotent: true });
    const after = await call('GET', '/exams/EXAM-001/paper', undefined, student);
    expect(after.data.submission.answers).toEqual(answers);
  });

  it('主观得分点支持教师设置，并提供六个大维度和十二项细目', async () => {
    const answerText = '应当依法保存证剧，记录笔录并固定证据，说明证据的保管链来源和告知当事人权利。';
    const result = await call('POST', '/answer-sheets/SHEET-001/ai-grade', {
      questionId: 'Q-0355',
      answerText,
      rubricPoints: [
        { point: '依法处理', max: 25, keywords: ['依法'] },
        { point: '固定证据', max: 25, keywords: ['固定'] },
        { point: '制作笔录', max: 25, keywords: ['笔录'] },
        { point: '保障权利', max: 25, keywords: ['权利'] }
      ]
    });
    expect(result.error).toBeUndefined();
    expect(result.data.result.total).toBe(100);
    expect(result.data.result.dimensions).toHaveLength(6);
    expect(result.data.result.subdimensions).toHaveLength(12);
    expect(result.data.result.feedback.corrections).toContainEqual({ original: '证剧', suggestion: '证据' });
  });

  it('可重复生成主观练习答卷的实际句子点评、多维总分和错字建议', async () => {
    const sheetId = 'SHEET-REVIEW-PRACTICE';
    const sheet = (await call('GET', '/answer-sheets/' + sheetId)).data;
    const original = sheet.answers[0].answer;
    const first = await call('POST', '/answer-sheets/' + sheetId + '/ai-grade');
    const grade = first.data.result;
    expect(first.data.canApply).toBe(true);
    expect(grade.dimensions.map((dimension: { name: string }) => dimension.name)).toEqual(['内容', '程序', '证据', '论证', '结构', '语言']);
    expect(grade.dimensions.reduce((sum: number, dimension: { max: number }) => sum + dimension.max, 0)).toBe(100);
    expect(grade.dimensionTotal).toBeCloseTo(grade.dimensions.reduce((sum: number, dimension: { score: number }) => sum + dimension.score, 0));
    expect(grade.feedback.highlights).toHaveLength(3);
    expect(grade.feedback.highlights.every((highlight: { sentence: string }) => original.includes(highlight.sentence))).toBe(true);
    expect(grade.feedback.improvements.length).toBeGreaterThan(0);
    expect(grade.feedback.corrections).toEqual([{ original: '笔绿', suggestion: '笔录' }]);
    const again = await call('POST', '/answer-sheets/' + sheetId + '/ai-grade', { answerText: original.replace('笔绿', '笔录') });
    expect(again.data.result.feedback.corrections).toEqual([]);
    const saved = (await call('GET', '/answer-sheets/' + sheetId)).data;
    expect(saved.aiGrade).toEqual(again.data.result);
    expect(saved.answers[0]).toMatchObject({ answer: original, score: null });
  });

});

describe('全文比对', () => {
  it('上传与粘贴共用 50 至 10000 字查重边界', async () => {
    const input = (count: number, inputMode = 'text') => ({
      title: '字数边界', content: '甲'.repeat(count), library: 'BOOK', inputMode
    });
    expect((await call('POST', '/dedup/detect', input(49))).error.status).toBe(422);
    expect((await call('POST', '/dedup/detect', input(50))).data.report.characterCount).toBe(50);
    expect((await call('POST', '/dedup/detect', input(10000))).data.report.characterCount).toBe(10000);
    expect((await call('POST', '/dedup/detect', input(10001))).error.status).toBe(422);
    expect((await call('POST', '/dedup/detect', input(10000, 'file'))).data.report.characterCount).toBe(10000);
    expect((await call('POST', '/dedup/detect', input(10001, 'file'))).error.status).toBe(422);
  });

  it('两两比对对齐原始文献的双侧片段，文献目录不暴露正文', async () => {
    const excerpt = '周三固定时段读取室内的温度记录并保留原始数据。';
    const content = excerpt + '第二批纸质观察卡片按观察人编号分袋保存。相关说明已随课程存档。';
    const importedText = '档案附件中的其他栏目按字段顺序记录，条款以附件版本为准。\n' + excerpt;
    const assignment = (await call('POST', '/dedup/detect', { title: '气象记录', content, library: 'BOOK' })).data.assignment;
    const imported = (await call('POST', '/dedup/sources', { title: '对照文本', text: importedText, sourceType: '期刊' })).data;
    const documentsPath = '/dedup/documents';
    const leftKey = 'assignment:' + assignment.id;
    const rightKey = 'source:' + imported.id;
    const options = (await call('GET', documentsPath)).data;
    expect(options).toContainEqual({ key: rightKey, id: imported.id, title: '对照文本', label: '期刊' });
    expect(options.every((option: object) => !('content' in option))).toBe(true);
    expect((await call('GET', documentsPath, undefined, student)).error.status).toBe(403);
    const compare = (otherKey: string) => call('POST', '/dedup/compare', { leftKey, rightKey: otherKey });
    expect((await compare(leftKey)).error.status).toBe(422);
    expect((await compare('source:missing-id')).error.status).toBe(404);
    const { left, right, hits, rightHits } = (await compare(rightKey)).data;
    expect(left.content).toBe(content);
    expect(right.content).toBe(importedText);
    expect(hits).toHaveLength(1);
    expect(rightHits).toHaveLength(1);
    expect(left.content.slice(hits[0].start, hits[0].end)).toBe(excerpt);
    expect(right.content.slice(rightHits[0].start, rightHits[0].end)).toBe(excerpt);
    expect(rightHits[0].start).toBe(importedText.indexOf(excerpt));
  });

  it('实际导入、按库检测并保留新旧报告，排除对自己的比对', async () => {
    const content = '紫杉植物种群在山脊以东的原始林地连续观测。每周记录近地温度和树冠覆盖，并按海拔区间建立观察样线。采样期间没有发现新增的损伤迹象。';
    expect((await call('POST', '/dedup/detect', { title: '短文', content: '少量文字' })).error.status).toBe(422);
    const first = await call('POST', '/dedup/detect', { title: '野外记录', content, library: 'SELF' });
    expect(first.data.report.hits).toHaveLength(0);
    patchItem('dedupReports', first.data.report.id, { characterCount: undefined });
    const old = await call('GET', `/assignments/${first.data.assignment.id}/dedup`);
    const added = await call('POST', '/dedup/detect', { title: '另一份野外记录', content, studentId: 'STU-02', library: 'SELF' });
    expect(added.data.report.overallRate).toBe(100);
    expect((await call('GET', `/assignments/${first.data.assignment.id}/dedup`)).data.report).toEqual(old.data.report);
    expect(old.data.report.characterCount).toBe(content.length);
    const pair = await call('POST', '/dedup/compare', { leftId: first.data.assignment.id, rightId: added.data.assignment.id });
    expect(pair.data.overallRate).toBe(100);
    const source = await call('POST', '/dedup/sources', { title: '野外数据报告', text: content, sourceType: '期刊' });
    expect(source.error).toBeUndefined();
    const second = await call('POST', '/dedup/recheck', { assignmentId: first.data.assignment.id, library: 'NON_BOOK' });
    expect(second.data.report.overallRate).toBe(100);
    expect(second.data.report.characterCount).toBe(content.length);
    expect(second.data.report.hits[0].sourceTitle).toBe('野外数据报告');
    expect(second.data.report.hits[0].sourceType).toBe('期刊');
    const unrelated = await call('POST', '/dedup/recheck', { assignmentId: first.data.assignment.id, library: 'SELF' });
    expect(unrelated.data.report.overallRate).toBe(100);
    expect(unrelated.data.report.hits.every((hit: { sourceTitle: string }) => hit.sourceTitle === added.data.assignment.title)).toBe(true);
  });
});

describe('知识星链', () => {
  it('个人链隔离，发布的团队链可被另一账号幂等订阅和讨论', async () => {
    const privateChain = await call('POST', '/research/chains', { name: '个人阅读记录', type: 'personal' });
    expect((await call('GET', `/research/chains/${privateChain.data.id}`, undefined, secondTeacher)).error.status).toBe(404);
    const team = await call('POST', '/research/chains', { name: '问题讨论组', type: 'team' });
    const path = `/research/chains/${team.data.id}`;
    await call('POST', `${path}/publish`);
    await call('POST', `${path}/subscribe`, undefined, secondTeacher);
    const repeat = await call('POST', `${path}/subscribe`, undefined, secondTeacher);
    expect(repeat.data.subscribers).toBe(1);
    expect(repeat.data.subscribed).toBe(true);
    await call('POST', `${path}/messages`, { content: '我已阅读课程讲义。' }, secondTeacher);
    const detail = await call('GET', path);
    expect(detail.data.messages[0].content).toBe('我已阅读课程讲义。');
    expect((await call('POST', `${path}/resources`, { mode: 'file', title: '现场保护记录', content: '现场保护记录包括标定范围和登记现场人员。' })).error).toBeUndefined();
    const response = await call('POST', `${path}/ask`, { question: '现场保护记录包括哪些内容？', mode: 'chain' });
    expect(response.data.matches[0].title).toBe('现场保护记录');
  });

  it('两项文献任务独立生成带正文的成果', async () => {
    const inputs = [
      { name: '阅读报告', type: '报告', literatureIds: ['LIT-001'] },
      { name: '教学设计', type: '教案', literatureIds: ['LIT-002'] }
    ];
    const jobs = await Promise.all(inputs.map((data) => call('POST', '/research/jobs', data)));
    expect(jobs.map((job) => job.data.status)).toEqual(['queued', 'queued']);
    await new Promise((resolve) => setTimeout(resolve, 600));
    const result = await call('GET', '/research/jobs');
    expect(result.data.items.filter((item: any) => jobs.some((job) => job.data.id === item.id)).map((item: any) => item.status)).toEqual(['succeeded', 'succeeded']);
    const outputs = await call('GET', '/research/deliverables');
    expect(outputs.data.find((item: any) => item.name === '阅读报告').content).toContain('第 1 页');
    expect(outputs.data.find((item: any) => item.name === '教学设计').content).toContain('学习目标');
  });
});
