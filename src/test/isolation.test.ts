import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mockRequest } from '@/mock/router';
import { getDb, resetAll } from '@/mock/db';
import { overview, recomputeStudentScore, warningItems } from '@/mock/rules';
import type { SessionUser } from '@/types/domain';

const MAIN = 'COURSE-CSI-001';
const SHELL = 'COURSE-CSI-SHELL';
const teacher: SessionUser = {
  userId: 'T-01', account: 'T-01', name: '张老师', role: 'teacher',
  courseIds: [MAIN, SHELL], studentId: null, expiresAt: new Date(Date.now() + 3600_000).toISOString()
};
const student02: SessionUser = {
  userId: 'STU-02', account: 'STU-02', name: '李明', role: 'student',
  courseIds: [MAIN, SHELL], studentId: 'STU-02', expiresAt: new Date(Date.now() + 3600_000).toISOString()
};

async function call(method: string, path: string, body?: unknown, session: SessionUser = teacher) {
  return mockRequest(method, path, body, {}, session);
}
function expect404(result: any) {
  expect(result).toMatchObject({ error: { status: 404, code: 'NOT_FOUND' } });
}

beforeEach(() => { resetAll(); });
afterEach(() => { resetAll(); });

describe('R-09 课程对象隔离：课程壳不能读写主课对象', () => {
  it('课程壳直访主课答卷/实践/知识库/模型/抓拍均 404', async () => {
    expect404(await call('GET', `/courses/${SHELL}/answer-sheets/SHEET-001`));
    expect404(await call('GET', `/courses/${SHELL}/practice/scenarios/SCN-001`));
    expect404(await call('GET', `/courses/${SHELL}/kb/documents/DOC-001`));
    expect404(await call('GET', `/courses/${SHELL}/models/MODEL-001`));
    expect404(await call('GET', `/courses/${SHELL}/attendance/records/ATT-001/image`));
    expect404(await call('GET', `/courses/${SHELL}/graphs/G-001`));
    expect404(await call('GET', `/courses/${SHELL}/graphs/G-001/problem`));
    expect404(await call('GET', `/courses/${SHELL}/taskpoints/TP-001`));
    expect404(await call('GET', `/courses/${SHELL}/research/literatures/LIT-001`));
  });

  it('课程壳不能写入主课答卷评语与批注', async () => {
    const before = getDb().answerSheets.find((s) => s.id === 'SHEET-001')!;
    const comment = before.comment;
    expect404(await call('PUT', `/courses/${SHELL}/answer-sheets/SHEET-001/grade`, { score: 99, comment: '跨课程写入验证' }));
    expect404(await call('POST', `/courses/${SHELL}/answer-sheets/SHEET-001/annotations`, { note: '跨课程批注' }));
    expect404(await call('DELETE', `/courses/${SHELL}/answer-sheets/SHEET-001/annotations/ANN-1`));
    const after = getDb().answerSheets.find((s) => s.id === 'SHEET-001')!;
    expect(after.comment).toBe(comment);
    expect(after.annotations).toEqual(before.annotations);
  });

  it('课程壳不能写入主课实践/图谱/展板对象', async () => {
    const practiceBefore = getDb().practice.find((p) => p.id === 'SCN-001')!;
    expect404(await call('PUT', `/courses/${SHELL}/practice/scenarios/SCN-001/layout`, { layout: [] }));
    expect404(await call('POST', `/courses/${SHELL}/practice/scenarios/SCN-001/finish`));
    expect404(await call('PUT', `/courses/${SHELL}/graphs/G-001`, { name: '跨课程改名' }));
    expect404(await call('POST', `/courses/${SHELL}/graphs/G-001/beautify`, { instruction: '配色' }));
    expect404(await call('PUT', `/courses/${SHELL}/exhibition/boards/BRD-001`, { title: '跨课程展板' }));
    expect404(await call('DELETE', `/courses/${SHELL}/exhibition/boards/BRD-001`));
    expect(getDb().practice.find((p) => p.id === 'SCN-001')!.layout).toEqual(practiceBefore.layout);
    expect(getDb().graphs.find((g) => g.id === 'G-001')!.name).not.toBe('跨课程改名');
    expect(getDb().boards.find((b) => b.id === 'BRD-001')).toBeTruthy();
  });

  it('主课 teacher 路径不受影响，且课程壳看板为空', async () => {
    const sheet = await call('GET', `/courses/${MAIN}/answer-sheets/SHEET-001`) as any;
    expect(sheet.data.id).toBe('SHEET-001');
    expect((await call('GET', `/courses/${MAIN}/practice/scenarios/SCN-001`) as any).data.id).toBe('SCN-001');
    expect((await call('GET', `/courses/${MAIN}/kb/documents/DOC-001`) as any).data.id).toBe('DOC-001');
    expect((await call('GET', `/courses/${MAIN}/models/MODEL-001`) as any).data.id).toBe('MODEL-001');
    expect((await call('GET', `/courses/${MAIN}/attendance/records/ATT-001/image`) as any).data.image).toContain('data:image');
    expect((await call('GET', `/courses/${MAIN}/research/literatures/LIT-001`) as any).data.id).toBe('LIT-001');
    expect((await call('GET', `/courses/${MAIN}/research/chains/CHAIN-01`) as any).data.id).toBe('CHAIN-01');
    expect((await call('GET', `/courses/${MAIN}/graphs/G-001/problem`) as any).data.courseId).toBe(MAIN);
    expect((await call('POST', `/courses/${MAIN}/graphs/G-001/sync/preview`) as any).data.targetCourseId).toBe(SHELL);
    expect((await call('POST', `/courses/${MAIN}/graphs/G-001/sync`) as any).data.ok).toBe(true);
    expect((await call('GET', `/courses/${SHELL}/graphs/G-SHELL`) as any).data.id).toBe('G-SHELL');
    expect404(await call('POST', `/courses/${SHELL}/graphs/G-001/sync`));
    const shellOverview = await call('GET', `/courses/${SHELL}/analytics/overview?scope=班级&range=本学期`) as any;
    expect(shellOverview.data.studentCount).toBe(0);
    expect(shellOverview.data.warningCount).toBe(0);
    const shellWarnings = await call('GET', `/courses/${SHELL}/analytics/warnings?scope=班级&range=本学期`) as any;
    expect(shellWarnings.data.items).toHaveLength(0);
  });
});

describe('S-11 富媒体历史块 ID 归一化', () => {
  it('读取历史重复块 ID 时返回唯一 ID，编辑不再互相覆盖', async () => {
    const db = getDb();
    db.mediaDocs.push({
      id: 'MDOC-DUP', courseId: MAIN, name: '历史重复块', status: 'draft', updatedAt: db.meta.demoNow,
      blocks: [
        { id: 'BLK-DUP', type: 'image', caption: '图片说明' },
        { id: 'BLK-DUP', type: 'video', caption: '视频说明' },
        { id: 'BLK-DUP', type: 'audio', caption: '录音说明' }
      ]
    });
    const res = await call('GET', `/courses/${MAIN}/media-docs/MDOC-DUP`) as any;
    const ids = res.data.blocks.map((b: any) => b.id);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
  });
});

describe('R-01/R-05 回归：任务点完成 → 成绩 → 看板', () => {
  it('STU-02 完成文档任务点后生成成绩并联动综合分/看板预警', async () => {
    const detail = await call('GET', `/courses/${MAIN}/taskpoints/TP-012`, undefined, student02) as any;
    const requirePages = detail.data.learning.requirePages;
    expect(requirePages).toBeGreaterThan(0);
    const before = getDb().students.find((s) => s.id === 'STU-02')!.overallScore;
    const res = await call('POST', `/courses/${MAIN}/progress`, { taskPointId: 'TP-012', readPages: requirePages }, student02) as any;
    expect(res.data.score).toBe(100);
    expect(res.data.studentOverall).not.toBe(before);
    expect(getDb().students.find((s) => s.id === 'STU-02')!.overallScore).toBe(res.data.studentOverall);
    expect(getDb().scores.some((s) => s.studentId === 'STU-02' && s.taskPointId === 'TP-012' && s.score === 100)).toBe(true);
    expect(overview(getDb(), '班级', '本学期', MAIN).avgScore).toBe(res.data.overview.avgScore);
  });
});

describe('R-11 看板与预警同源筛选', () => {
  it('同一 scope/range 下 warningCount 与预警名单长度一致', () => {
    const db = getDb();
    for (const scope of ['班级', '课程', '分组']) {
      for (const range of ['本学期', '近 30 天', '近 7 天']) {
        const o = overview(db, scope, range, MAIN);
        const w = warningItems(db, { courseId: MAIN, scope, range });
        expect(w.total).toBe(o.warningCount);
        expect(w.studentCount).toBe(o.studentCount);
      }
    }
    const week = warningItems(db, { courseId: MAIN, scope: '班级', range: '近 7 天' });
    const weekOverview = overview(db, '班级', '近 7 天', MAIN);
    expect(week.total).toBe(weekOverview.warningCount);
    const term = warningItems(db, { courseId: MAIN, scope: '班级', range: '本学期' });
    expect(term.items.map((x) => x.studentId)).toEqual(['STU-02', 'STU-31']);
  });

  it('STU-02 成绩提升后自动退出预警名单，侧栏数据源不再出现 STU-02', () => {
    const db = getDb();
    db.scores.push({ id: 'SCORE-STU-02-TP-011', courseId: MAIN, studentId: 'STU-02', taskPointId: 'TP-011', score: 100, maxScore: 100, gradedAt: db.meta.demoNow });
    expect(recomputeStudentScore(db, 'STU-02')).toBe(77.6);
    const list = warningItems(db, { courseId: MAIN, scope: '班级', range: '本学期' });
    expect(list.items.map((x) => x.studentId)).toEqual(['STU-31']);
    expect(overview(db, '班级', '本学期', MAIN).warningCount).toBe(1);
  });

  it('近 7 天一键下发不通知窗口外学生；本学期按当前名单下发', async () => {
    const db = getDb();
    db.scores.push({ id: 'SCORE-STU-02-TP-011', courseId: MAIN, studentId: 'STU-02', taskPointId: 'TP-011', score: 100, maxScore: 100, gradedAt: db.meta.demoNow });
    recomputeStudentScore(db, 'STU-02');
    const before = db.notifications.length;
    const week = await call('POST', `/courses/${MAIN}/analytics/warnings/notify`, { scope: '班级', range: '近 7 天' }) as any;
    expect(week.data.count).toBe(0);
    expect(getDb().notifications.length).toBe(before);

    const term = await call('POST', `/courses/${MAIN}/analytics/warnings/notify`, { scope: '班级', range: '本学期' }) as any;
    expect(term.data.count).toBe(1);
    expect(term.data.created.map((n: any) => n.userId)).toEqual(['STU-31']);
    expect(getDb().notifications.length).toBe(before + 1);
    expect(getDb().warnings.filter((w) => w.status === '已下发').map((w) => w.studentId)).toEqual(['STU-31']);
  });

  it('即使传入窗口外 warningId 也不会下发', async () => {
    const db = getDb();
    db.scores.push({ id: 'SCORE-STU-02-TP-011', courseId: MAIN, studentId: 'STU-02', taskPointId: 'TP-011', score: 100, maxScore: 100, gradedAt: db.meta.demoNow });
    recomputeStudentScore(db, 'STU-02');
    const before = db.notifications.length;
    const res = await call('POST', `/courses/${MAIN}/analytics/warnings/notify`, { scope: '班级', range: '近 7 天', warningIds: ['WARN-01', 'WARN-02'] }) as any;
    expect(res.data.count).toBe(0);
    expect(res.data.skipped).toBe(2);
    expect(getDb().notifications.length).toBe(before);
  });
});

describe('R-09 课程作用域数据隔离：组卷 / 门户 / 题库统计', () => {
  function papersOf(cid: string) {
    return getDb().papers.filter((p) => p.courseId === cid).map((p) => JSON.parse(JSON.stringify(p)));
  }
  function portalSnapshot(cid: string) {
    const p = (getDb().meta as any).portals?.[cid];
    return p ? JSON.parse(JSON.stringify(p)) : null;
  }

  it('课程壳组卷只写课程壳：shell 生成 3 套，main 试卷数量与逐字段内容不变', async () => {
    const mainBefore = papersOf(MAIN);
    expect(mainBefore).toHaveLength(3);
    expect(mainBefore.map((p) => p.id)).toEqual(['PAPER-A', 'PAPER-B', 'PAPER-C']);

    const res = await call('POST', `/courses/${SHELL}/papers/generate`, { questionCount: 20, setCount: 3, repeatRate: 0.2, seed: 20261209 }) as any;
    expect(res.error).toBeUndefined();
    expect(res.data.ok).toBe(true);
    expect(res.data.papers).toHaveLength(3);
    expect(res.data.emptyBank).toBe(true);
    expect(res.data.papers.every((p: any) => p.questionCount === 0 && p.items.length === 0)).toBe(true);

    const shellAfter = papersOf(SHELL);
    expect(shellAfter).toHaveLength(3);
    expect(shellAfter.every((p) => p.courseId === SHELL)).toBe(true);
    expect(shellAfter.map((p) => p.id)).toEqual([
      'PAPER-CSI-SHELL-A-20261209', 'PAPER-CSI-SHELL-B-20261209', 'PAPER-CSI-SHELL-C-20261209'
    ]);

    // 主课逐字段不变：id / 名称 / 题目顺序 / 分值相关字段 / courseId 全部深比较。
    const mainAfter = papersOf(MAIN);
    expect(mainAfter).toEqual(mainBefore);
    expect(mainAfter.map((p) => ({ id: p.id, name: p.name, courseId: p.courseId, questionCount: p.questionCount, items: p.items })))
      .toEqual(mainBefore.map((p) => ({ id: p.id, name: p.name, courseId: p.courseId, questionCount: p.questionCount, items: p.items })));
  });

  it('主课组卷只写主课：main 增长 3 套，shell 保持 0 套（正反双向断言）', async () => {
    expect(papersOf(SHELL)).toHaveLength(0);
    const mainBefore = papersOf(MAIN);

    const res = await call('POST', `/courses/${MAIN}/papers/generate`, { questionCount: 20, setCount: 3, repeatRate: 0.2, seed: 20261210 }) as any;
    expect(res.error).toBeUndefined();
    expect(res.data.papers).toHaveLength(3);
    expect(res.data.papers.every((p: any) => p.courseId === MAIN && p.questionCount === 20 && p.items.length === 20)).toBe(true);

    expect(papersOf(MAIN)).toHaveLength(mainBefore.length + 3);
    expect(papersOf(SHELL)).toHaveLength(0);
    expect(papersOf(MAIN).filter((p) => p.id.startsWith('PAPER-CSI-SHELL'))).toHaveLength(0);
  });

  it('课程壳重复组卷只更新自身试卷：shell 仍 3 套，main 内容不变', async () => {
    const mainBefore = papersOf(MAIN);
    await call('POST', `/courses/${SHELL}/papers/generate`, { questionCount: 20, setCount: 3, repeatRate: 0.2, seed: 20261209 });
    const firstShell = papersOf(SHELL);
    await call('POST', `/courses/${SHELL}/papers/generate`, { questionCount: 20, setCount: 3, repeatRate: 0.2, seed: 20261209 });
    expect(papersOf(SHELL)).toEqual(firstShell);
    expect(papersOf(SHELL)).toHaveLength(3);
    expect(papersOf(MAIN)).toEqual(mainBefore);
  });

  it('门户按 courseId 分桶：课程壳保存不改主课，主课保存亦不改课程壳', async () => {
    const mainBefore = await call('GET', `/courses/${MAIN}/portal`) as any;
    const shellBefore = await call('GET', `/courses/${SHELL}/portal`) as any;
    expect(mainBefore.data.intro).toBe('面向侦查学专业核心课程，覆盖现场勘查、侦查措施、讯问与证据审查等 5 章 12 节 64 个知识点，配套 27 个任务点、3 组闯关与 2 套高阶分层。');
    expect(shellBefore.data.intro).toBe('仅含章节结构的条件性课程壳，用于跨课程同步演示；AC-09 为条件项。');
    const mainPortalBefore = { intro: mainBefore.data.intro, published: mainBefore.data.published, embedded: mainBefore.data.embedded, images: mainBefore.data.images, promo: mainBefore.data.promo };
    const shellText = '课程壳门户隔离验证（SHELL）：只写 COURSE-CSI-SHELL。';

    const putShell = await call('PUT', `/courses/${SHELL}/portal`, { intro: shellText, published: false, embedded: false, images: 3, promo: '课程壳片花占位' }) as any;
    expect(putShell.error).toBeUndefined();
    expect(putShell.data.intro).toBe(shellText);

    const shellAfterSave = await call('GET', `/courses/${SHELL}/portal`) as any;
    expect(shellAfterSave.data.intro).toBe(shellText);
    const mainAfterShellSave = await call('GET', `/courses/${MAIN}/portal`) as any;
    expect({ intro: mainAfterShellSave.data.intro, published: mainAfterShellSave.data.published, embedded: mainAfterShellSave.data.embedded, images: mainAfterShellSave.data.images, promo: mainAfterShellSave.data.promo }).toEqual(mainPortalBefore);
    expect(mainAfterShellSave.data.intro).not.toBe(shellText);

    const mainText = '主课门户反向隔离验证（MAIN）：只写 COURSE-CSI-001。';
    const putMain = await call('PUT', `/courses/${MAIN}/portal`, { intro: mainText, published: true, embedded: true, images: 3, promo: '主课片花占位' }) as any;
    expect(putMain.error).toBeUndefined();
    expect(putMain.data.intro).toBe(mainText);
    expect((await call('GET', `/courses/${MAIN}/portal`) as any).data.intro).toBe(mainText);
    expect((await call('GET', `/courses/${SHELL}/portal`) as any).data.intro).toBe(shellText);
    expect(portalSnapshot(SHELL)).not.toBeNull();
    expect(portalSnapshot(MAIN)).not.toBeNull();
    expect((getDb().meta as any).portal).toBeUndefined();
  });

  it('题库统计与列表同源同课程：课程壳 0 题 / 0 知识点，主课保持 200 题 / 5 知识点', async () => {
    const shellStats = await call('GET', `/courses/${SHELL}/questions/stats`) as any;
    expect(shellStats.error).toBeUndefined();
    expect(shellStats.data).toMatchObject({ total: 0, byType: {}, byKp: {}, kpCount: 0 });
    const shellList = await call('GET', `/courses/${SHELL}/questions`) as any;
    expect(shellList.data.total).toBe(0);
    expect(shellList.data.items).toHaveLength(0);
    expect(shellStats.data.total).toBe(shellList.data.total);
    expect(shellStats.data.total).not.toBe(200);

    const mainStatsBefore = await call('GET', `/courses/${MAIN}/questions/stats`) as any;
    expect(mainStatsBefore.data.total).toBe(200);
    expect(mainStatsBefore.data.kpCount).toBe(5);
    expect(mainStatsBefore.data.byType).toEqual({ single: 100, multiple: 50, judge: 50 });

    // 课程壳组卷/保存门户后，两端统计仍各自保持不变。
    await call('POST', `/courses/${SHELL}/papers/generate`, { questionCount: 20, setCount: 3, repeatRate: 0.2, seed: 20261209 });
    await call('PUT', `/courses/${SHELL}/portal`, { intro: '统计隔离验证', published: true, embedded: true, images: 3, promo: '占位' });
    expect((await call('GET', `/courses/${SHELL}/questions/stats`) as any).data.total).toBe(0);
    expect((await call('GET', `/courses/${MAIN}/questions/stats`) as any).data).toEqual(mainStatsBefore.data);
  });
});
