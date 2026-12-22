import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mockRequest } from '@/mock/router';
import { getDb, resetAll } from '@/mock/db';
import { createSeed } from '@/data/seed';
import { applyOverrides, emptyStore } from '@/mock/persistence';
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
  it('主课 teacher 路径不受影响，课程壳看板为空', async () => {
    expect((await call('GET', `/courses/${MAIN}/answer-sheets/SHEET-001`) as any).data.id).toBe('SHEET-001');
    expect((await call('GET', `/courses/${MAIN}/practice/scenarios/SCN-001`) as any).data.id).toBe('SCN-001');
    expect((await call('GET', `/courses/${MAIN}/kb/documents/DOC-001`) as any).data.id).toBe('DOC-001');
    expect((await call('GET', `/courses/${MAIN}/models/MODEL-001`) as any).data.id).toBe('MODEL-001');
    expect((await call('GET', `/courses/${MAIN}/attendance/records/ATT-001/image`) as any).data.image).toBe('');
    expect((await call('GET', `/courses/${MAIN}/research/literatures/LIT-001`) as any).data.id).toBe('LIT-001');
    const shellOverview = await call('GET', `/courses/${SHELL}/analytics/overview?scope=班级&range=本学期`) as any;
    expect(shellOverview.data.studentCount).toBe(0);
    expect(shellOverview.data.warningCount).toBe(0);
    expect((await call('GET', `/courses/${SHELL}/analytics/warnings?scope=班级&range=本学期`) as any).data.items).toHaveLength(0);
  });
  it('教学模拟模型在主课可读并与旧的模型编辑记录一起加载', async () => {
    const ids = [
      'MODEL-BUNDLED-FLASHLIGHT', 'MODEL-BUNDLED-PRINT-SCALE', 'MODEL-BUNDLED-SAMPLE-TUBE',
      'MODEL-SIM-MARKER', 'MODEL-SIM-SCALE', 'MODEL-SIM-CLASSROOM',
    ];
    const catalog = await call('GET', `/courses/${MAIN}/models`, undefined, student02);
    expect(catalog).toMatchObject({ data: {
      total: 126,
      items: expect.arrayContaining(ids.map((id) => expect.objectContaining({ id })))
    } });
    for (const id of ids) {
      expect(await call('GET', `/courses/${MAIN}/models/${id}`, undefined, student02)).toMatchObject({ data: { id, mode: 'learn' } });
      expect404(await call('GET', `/courses/${SHELL}/models/${id}`));
    }

    const seed = createSeed();
    const existing = seed.models.find((model) => model.id === 'MODEL-001')!;
    const store = emptyStore();
    store.overrides.entities[`models/${existing.id}`] = { ...existing, hotspots: [] };
    store.overrides.created.models = [{ ...existing, id: 'MODEL-121' }];
    const loaded = applyOverrides(seed, store);
    expect(loaded.models).toHaveLength(127);
    expect(loaded.models.find((model) => model.id === existing.id)?.hotspots).toEqual([]);
    expect(loaded.models.filter((model) => model.id === 'MODEL-121')).toHaveLength(1);
  });
});

describe('S-11 富媒体历史块 ID 归一化', () => {
  it('读取历史重复块 ID 时返回唯一 ID', async () => {
    const db = getDb();
    db.mediaDocs.push({ id: 'MDOC-DUP', courseId: MAIN, name: '历史重复块', status: 'draft', updatedAt: db.meta.teachingNow, blocks: [{ id: 'BLK-DUP', type: 'image', caption: '图片说明' }, { id: 'BLK-DUP', type: 'video', caption: '视频说明' }, { id: 'BLK-DUP', type: 'audio', caption: '录音说明' }] });
    const res = await call('GET', `/courses/${MAIN}/media-docs/MDOC-DUP`) as any;
    const ids = res.data.blocks.map((b: any) => b.id);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
  });
});

describe('R-01/R-05 回归：任务点完成 → 成绩 → 看板', () => {
  it('STU-02 完成文档任务点后生成成绩并联动综合分/看板预警', async () => {
    const detail = await call('GET', `/courses/${MAIN}/taskpoints/TP-014`, undefined, student02) as any;
    const requirePages = detail.data.learning.requirePages;
    expect(requirePages).toBeGreaterThan(0);
    const before = getDb().students.find((s) => s.id === 'STU-02')!.overallScore;
    const res = await call('POST', `/courses/${MAIN}/progress`, { taskPointId: 'TP-014', readPages: requirePages }, student02) as any;
    expect(res.error).toBeUndefined();
    expect(res.data.score).toBe(100);
    expect(res.data.studentOverall).not.toBe(before);
    expect(getDb().students.find((s) => s.id === 'STU-02')!.overallScore).toBe(res.data.studentOverall);
    expect(overview(getDb(), '班级', '本学期', MAIN).avgScore).toBe(res.data.overview.avgScore);
  });
});

describe('R-11 看板与预警同源筛选', () => {
  it('同一 scope/range 下 warningCount 与预警名单长度一致', () => {
    const db = getDb();
    for (const scope of ['班级', '课程', '分组']) {
      for (const range of ['本学期', '近 30 天', '近 7 天']) {
        expect(warningItems(db, { courseId: MAIN, scope, range }).total).toBe(overview(db, scope, range, MAIN).warningCount);
      }
    }
    expect(warningItems(db, { courseId: MAIN, scope: '班级', range: '本学期' }).items.map((x) => x.studentId)).toEqual(['STU-02']);
  });
  it('STU-02 成绩提升后退出预警名单', () => {
    const db = getDb();
    db.scores.push({ id: 'SCORE-STU-02-TP-014', courseId: MAIN, studentId: 'STU-02', taskPointId: 'TP-014', score: 100, maxScore: 100, gradedAt: db.meta.teachingNow });
    expect(recomputeStudentScore(db, 'STU-02')).toBe(62.7);
    expect(warningItems(db, { courseId: MAIN, scope: '班级', range: '本学期' }).items.map((x) => x.studentId)).toEqual([]);
  });
  it('近 7 天一键下发不通知窗口外学生；本学期按当前名单下发', async () => {
    const db = getDb();
    for (const score of db.scores) {
      if (score.studentId === 'STU-02') score.gradedAt = '2026-11-20T00:00:00+08:00';
    }
    const before = db.notifications.length;
    const week = await call('POST', `/courses/${MAIN}/analytics/warnings/notify`, { scope: '班级', range: '近 7 天' }) as any;
    expect(week.data.count).toBe(0);
    expect(getDb().notifications.length).toBe(before);
    const term = await call('POST', `/courses/${MAIN}/analytics/warnings/notify`, { scope: '班级', range: '本学期' }) as any;
    expect(term.data.created.map((n: any) => n.userId)).toEqual(['STU-02']);
  });
});

describe('R-09 课程作用域数据隔离：组卷 / 门户 / 题库统计', () => {
  function papersOf(cid: string) { return getDb().papers.filter((p) => p.courseId === cid).map((p) => JSON.parse(JSON.stringify(p))); }
  it('课程壳组卷只写课程壳：3 套 0 题，主课逐字段不变', async () => {
    const mainBefore = papersOf(MAIN);
    const res = await call('POST', `/courses/${SHELL}/papers/generate`, { setCount: 3, repeatRate: 0.2, seed: 20261209 }) as any;
    expect(res.error).toBeUndefined();
    expect(res.data.ok).toBe(true);
    expect(res.data.emptyBank).toBe(true);
    expect(res.data.papers.every((p: any) => p.questionCount === 0 && p.items.length === 0)).toBe(true);
    expect(papersOf(SHELL).every((p) => p.courseId === SHELL)).toBe(true);
    expect(papersOf(MAIN)).toEqual(mainBefore);
  });
  it('课程壳重复组卷只更新自身：仍 3 套，主课内容不变', async () => {
    const mainBefore = papersOf(MAIN);
    await call('POST', `/courses/${SHELL}/papers/generate`, { setCount: 3, repeatRate: 0.2, seed: 20261209 });
    const firstShell = papersOf(SHELL);
    await call('POST', `/courses/${SHELL}/papers/generate`, { setCount: 3, repeatRate: 0.2, seed: 20261209 });
    expect(papersOf(SHELL)).toEqual(firstShell);
    expect(papersOf(SHELL)).toHaveLength(3);
    expect(papersOf(MAIN)).toEqual(mainBefore);
  });
  it('主课组卷只写主课：新增 3 套 100 题，课程壳不受影响', async () => {
    expect(papersOf(SHELL)).toHaveLength(0);
    const mainBefore = papersOf(MAIN);
    const res = await call('POST', `/courses/${MAIN}/papers/generate`, { setCount: 3, repeatRate: 0.2, seed: 20261210 }) as any;
    expect(res.error).toBeUndefined();
    expect(res.data.papers).toHaveLength(3);
    expect(res.data.papers.every((p: any) => p.courseId === MAIN && p.questionCount === 100 && p.items.length === 100)).toBe(true);
    expect(papersOf(MAIN)).toHaveLength(mainBefore.length + 3);
    expect(papersOf(SHELL)).toHaveLength(0);
  });
  it('门户按 courseId 分桶：课程壳保存不改主课，主课保存亦不改课程壳', async () => {
    const mainBefore = await call('GET', `/courses/${MAIN}/portal`) as any;
    const shellBefore = await call('GET', `/courses/${SHELL}/portal`) as any;
    expect(mainBefore.data.introLength).toBe(282);
    expect(mainBefore.data.intro).not.toBe(shellBefore.data.intro);
    const shellText = '课程壳门户隔离验证：只写课程壳。';
    await call('PUT', `/courses/${SHELL}/portal`, { intro: shellText, published: false, embedded: false, images: 0, promo: '' });
    expect((await call('GET', `/courses/${SHELL}/portal`) as any).data.intro).toBe(shellText);
    expect((await call('GET', `/courses/${MAIN}/portal`) as any).data.intro).toBe(mainBefore.data.intro);
    const mainText = '主课门户反向隔离验证：只写主课。';
    await call('PUT', `/courses/${MAIN}/portal`, { intro: mainText, published: true, embedded: true, images: 0, promo: '' });
    expect((await call('GET', `/courses/${MAIN}/portal`) as any).data.intro).toBe(mainText);
    expect((await call('GET', `/courses/${SHELL}/portal`) as any).data.intro).toBe(shellText);
  });
  it('生成本课程门户草稿，保存后部署展厅保留素材', async () => {
    const path = `/courses/${MAIN}/portal`;
    const { data: draft } = await call('GET', `${path}/materials-draft`) as any;
    expect(draft.intro).toContain('犯罪现场勘查');
    expect(draft).toMatchObject({ coverImage: 'course-media/scene-protection-portal.jpg', promo: 'course-media/scene-protection-promo.mp4' });
    expect(await call('GET', `${path}/materials-draft`, undefined, student02)).toMatchObject({ error: { status: 403 } });
    expect(await call('PUT', `/courses/${SHELL}/portal`, draft)).toMatchObject({ error: { status: 422 } });
    expect(await call('GET', path)).toMatchObject({ data: { coverImage: '', promo: '' } });
    await call('PUT', path, draft);
    await call('PUT', path, { published: true, embedded: true });
    expect(await call('GET', path, undefined, student02)).toMatchObject({ data: { ...draft, published: true, embedded: true } });
  });
  it('题库统计与列表同源同课程：课程壳 0 题，主课 360 题 / 5 知识点', async () => {
    const shellStats = await call('GET', `/courses/${SHELL}/questions/stats`) as any;
    expect(shellStats.data).toMatchObject({ total: 0, kpCount: 0 });
    const mainStats = await call('GET', `/courses/${MAIN}/questions/stats`) as any;
    expect(mainStats.data.total).toBe(360);
    expect(mainStats.data.kpCount).toBe(64);
    expect(mainStats.data.byType).toEqual({ single: 180, multiple: 90, judge: 84, short_answer: 6 });
  });
});

describe('v2 分层与知识库接口', () => {
  it('单档保存只改本档，另一档与学生可见集合同步刷新', async () => {
    const before = await call('GET', `/courses/${MAIN}/tiers`) as any;
    const low = before.data.tiers.find((t: any) => t.id === 'TIER-LOW');
    const highBefore = before.data.tiers.find((t: any) => t.id === 'TIER-HIGH');
    expect(before.data.total).toBe(6);
    expect(before.data.intersection).toBe(0);
    const nextIds = ['TP-014', 'TP-025', 'TP-026'];
    const res = await call('PATCH', `/courses/${MAIN}/tiers/TIER-LOW`, { taskPointIds: nextIds, revision: low.revision }) as any;
    expect(res.error).toBeUndefined();
    const after = await call('GET', `/courses/${MAIN}/tiers`) as any;
    expect(after.data.tiers.find((t: any) => t.id === 'TIER-HIGH').taskPointIds).toEqual(highBefore.taskPointIds);
    expect(after.data.tiers.find((t: any) => t.id === 'TIER-LOW').taskPointIds).toEqual(nextIds);
    const path01 = await call('GET', `/courses/${MAIN}/learning-path/STU-01`) as any;
    const grades = await call('GET', `/courses/${MAIN}/analytics/students/STU-01`) as any;
    expect(path01.data.completion).toEqual(grades.data.completion);
    expect(path01.data.visibleTaskPointCount).toBeLessThan(path01.data.completion.total);
    expect(path01.data.taskPoints.some((t: any) => t.id === 'TP-014')).toBe(false);
    expect(path01.data.taskPoints.some((t: any) => t.id === 'TP-016')).toBe(true);
    const path02 = await call('GET', `/courses/${MAIN}/learning-path/STU-02`) as any;
    expect(path02.data.taskPoints.some((t: any) => t.id === 'TP-016')).toBe(false);
    expect(path02.data.taskPoints.some((t: any) => t.id === 'TP-014')).toBe(true);
  });
  it('增量同步新增 3 个切片，重复执行不累加', async () => {
    const before = await call('GET', `/courses/${MAIN}/kb/sync/status`) as any;
    expect(before.data.status).toBe('synced');
    const first = await call('POST', `/courses/${MAIN}/kb/sync`, { mode: 'incremental' }) as any;
    expect(first.data.added).toBe(3);
    expect(first.data.after.chunks).toBe(before.data.chunks + 3);
    const second = await call('POST', `/courses/${MAIN}/kb/sync`, { mode: 'incremental' }) as any;
    expect(second.data.idempotent).toBe(true);
    expect(second.data.after.chunks).toBe(first.data.after.chunks);
  });
  it('知识库字符数等于切片字符合计', async () => {
    const docs = await call('GET', `/courses/${MAIN}/kb/documents`) as any;
    expect(docs.data.reduce((s: number, d: any) => s + d.charCount, 0)).toBeGreaterThan(0);
  });
});
