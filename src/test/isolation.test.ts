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
