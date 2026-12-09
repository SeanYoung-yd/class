import { describe, expect, it } from 'vitest';
import { createSeed } from '@/data/seed';
import { evaluateGate, resolveTier, generatePapers, validateClip, validateTiers, validateWeights, peerTotal, overview, recomputeStudentScore, validateExamWindow, dedupSegments, dedupOverall } from '@/mock/rules';

describe('种子基线', () => {
  it('计数基线一致', () => {
    const db = createSeed();
    expect(db.kps).toHaveLength(64);
    expect(db.graphs[0].nodes).toHaveLength(82);
    expect(db.graphs[0].edges).toHaveLength(93);
    expect(db.projects).toHaveLength(3);
    expect(db.tasks).toHaveLength(9);
    expect(db.taskPoints).toHaveLength(27);
    expect(db.taskPoints.filter((t) => t.gateGroupIds.length > 0)).toHaveLength(12);
    expect(db.taskGroups).toHaveLength(3);
    expect(db.tiers).toHaveLength(2);
    expect(db.documents.reduce((s, d) => s + d.chunks.length, 0)).toBe(56);
    expect(db.publicItems).toHaveLength(520);
    expect(db.models).toHaveLength(120);
    expect(db.practiceAssets).toHaveLength(520);
    expect(db.questions).toHaveLength(200);
    expect(db.students).toHaveLength(40);
    expect(db.warnings).toHaveLength(2);
    expect(db.literatures).toHaveLength(2);
    expect(db.chains).toHaveLength(4);
    expect(db.boards).toHaveLength(40);
    expect(db.boards.filter((b) => b.pathOrder != null)).toHaveLength(4);
  });
  it('班级平均分 76.4、完成率 78.5%、2 名预警', () => {
    const db = createSeed();
    const o = overview(db);
    expect(o.avgScore).toBe(76.4);
    expect(o.completionRate).toBe(78.5);
    expect(o.warningCount).toBe(2);
    expect(o.distribution.map((d) => d.count)).toEqual([2, 6, 12, 14, 6]);
  });
});

describe('闯关门禁与选学', () => {
  it('STU-01 初始 TG-01 2/4，TG-02 锁定', () => {
    const db = createSeed();
    const g1 = evaluateGate(db, 'STU-01', 'TG-02');
    expect(g1.completed).toBe(2);
    expect(g1.total).toBe(4);
    expect(g1.locked).toBe(true);
  });
  it('TP-005 切选学后分母 4→3，恢复后回 4', () => {
    const db = createSeed();
    const tp = db.taskPoints.find((t) => t.id === 'TP-005')!;
    tp.elective = true;
    const selected = evaluateGate(db, 'STU-01', 'TG-02');
    expect(selected.total).toBe(3);
    expect(selected.completed).toBe(2);
    tp.elective = false;
    expect(evaluateGate(db, 'STU-01', 'TG-02').total).toBe(4);
  });
  it('空分母默认解锁', () => {
    const db = createSeed();
    db.taskPoints.forEach((t) => { if (db.taskGroups[0].taskPointIds.includes(t.id)) t.elective = true; });
    const g = evaluateGate(db, 'STU-01', 'TG-02');
    expect(g.locked).toBe(false);
    expect(g.reason).toBe('EMPTY_SOURCE');
  });
});

describe('分层', () => {
  it('60 分归高分区间', () => {
    const db = createSeed();
    expect(resolveTier(db, 59.9).tierId).toBe('TIER-LOW');
    expect(resolveTier(db, 60).tierId).toBe('TIER-HIGH');
    expect(resolveTier(db, 100).tierId).toBe('TIER-HIGH');
  });
  it('区间重叠/空档校验', () => {
    expect(validateTiers([{ minScore: 0, maxScore: 60 }, { minScore: 55, maxScore: 100 }])).toBe('区间重叠');
    expect(validateTiers([{ minScore: 0, maxScore: 50 }, { minScore: 60, maxScore: 100 }])).toBe('区间存在空档');
    expect(validateTiers([{ minScore: 0, maxScore: 60 }, { minScore: 60, maxScore: 100 }])).toBeNull();
  });
});

describe('组卷重复率九行矩阵', () => {
  const db = createSeed();
  const run = (n: number, rate: number) => generatePapers(db, { questionCount: n, setCount: 3, repeatRate: rate, seed: 20261209 });
  it('0% / 20% / 80% 成功且 same/diff/symmetric 正确', () => {
    const zero = run(20, 0); expect(zero.ok).toBe(true); expect(zero.sharedCount).toBe(0); expect(zero.pairwise?.[0].diff).toBe(20); expect(zero.pairwise?.[0].symmetricDiff).toBe(40);
    const twenty = run(20, 0.2); expect(twenty.papers).toHaveLength(3); expect(twenty.sharedCount).toBe(4); expect(twenty.pairwise?.[0]).toMatchObject({ same: 4, diff: 16, symmetricDiff: 32 });
    const eighty = run(20, 0.8); expect(eighty.sharedCount).toBe(16); expect(eighty.pairwise?.[0]).toMatchObject({ same: 16, diff: 4, symmetricDiff: 8 });
  });
  it('n=20 的 1%/2%/3% 不可达并提供改题量建议', () => {
    for (const r of [0.01, 0.02, 0.03]) {
      const res = run(20, r);
      expect(res.ok).toBe(false);
      expect(res.code).toBe('REPEAT_RATE_UNREACHABLE');
      expect(res.details?.minNonZeroAchievableQuestionCount).toBe(50);
      expect(res.details?.minNonZeroAchievableWithBank).toBe(0.02);
    }
  });
  it('n=50、r=2% 成功；n=100、r=1%/20% 题库不足', () => {
    const fifty = run(50, 0.02); expect(fifty.ok).toBe(true); expect(fifty.sharedCount).toBe(1); expect(fifty.pairwise?.[0].diff).toBe(49);
    const hundredOne = run(100, 0.01); expect(hundredOne.code).toBe('PAPER_BANK_INSUFFICIENT'); expect(hundredOne.details?.requiredDistinct).toBe(298);
    const hundredTwenty = run(100, 0.2); expect(hundredTwenty.code).toBe('PAPER_BANK_INSUFFICIENT'); expect(hundredTwenty.details?.maxQuestionCount).toBe(75);
  });
});

describe('片段、互评、查重', () => {
  it('片段边界', () => {
    expect(validateClip(30, 570, 600)).toBeNull();
    expect(validateClip(30, 20, 600)).toContain('起点必须小于终点');
    expect(validateClip(0, 4, 600)).toContain('最短 5 秒');
    expect(validateClip(0, 601, 600)).toContain('必须在');
  });
  it('互评权重 100% 与总分复算', () => {
    expect(validateWeights({ teacherWeight: 40, studentWeight: 30, participationWeight: 30 })).toBe(true);
    expect(validateWeights({ teacherWeight: 40, studentWeight: 30, participationWeight: 20 })).toBe(false);
    expect(peerTotal(90, 80, 100, { teacherWeight: 40, studentWeight: 30, participationWeight: 30 })).toBe(90);
  });
});

describe('成绩贯通与筛选联动（R-01/R-11）', () => {
  it('新增成绩复算学生综合分，并联动平均分/分布/预警/分层', () => {
    const db = createSeed();
    const before = overview(db);
    expect(db.students.find((s) => s.id === 'STU-02')!.overallScore).toBe(55.2);
    db.scores.push({ id: 'SCORE-STU-02-TP-003', courseId: db.students[0].courseId, studentId: 'STU-02', taskPointId: 'TP-003', score: 100, maxScore: 100, gradedAt: db.meta.demoNow });
    const after = recomputeStudentScore(db, 'STU-02');
    expect(after).toBe(77.6);
    expect(resolveTier(db, after).tierId).toBe('TIER-HIGH');
    const next = overview(db);
    expect(next.avgScore).not.toBe(before.avgScore);
    expect(next.warningCount).toBe(1);
    expect(next.distribution.map((d) => d.count)).not.toEqual(before.distribution.map((d) => d.count));
  });
  it('时间范围/范围筛选改变学生集合与指标，默认本学期保持 40 人基线', () => {
    const db = createSeed();
    const term = overview(db, '班级', '本学期');
    const week = overview(db, '班级', '近 7 天');
    const group = overview(db, '分组', '本学期');
    expect(term.studentCount).toBe(40);
    expect(term.avgScore).toBe(76.4);
    expect(term.completionRate).toBe(78.5);
    expect(week.studentCount).toBeLessThan(40);
    expect(week.avgScore).not.toBe(term.avgScore);
    expect(group.studentCount).toBe(20);
  });
});

describe('组卷可复现（R-02）', () => {
  it('同参数同种子两次生成 papers/id/seed/items 完全一致', () => {
    const db = createSeed();
    const input = { questionCount: 20, setCount: 3, repeatRate: 0.2, seed: 20261209 };
    const first = generatePapers(db, input);
    const second = generatePapers(db, input);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(first.papers).toEqual(second.papers);
    expect(first.papers?.map((p) => p.id)).toEqual(['PAPER-A-20261209', 'PAPER-B-20261209', 'PAPER-C-20261209']);
    expect(first.papers?.map((p) => p.seed)).toEqual([20261209, 20261210, 20261211]);
    expect(first.papers?.[0].items).toEqual(second.papers?.[0].items);
  });
});

describe('考试时间窗/考试码（R-08）', () => {
  it('有效窗口放行；未开始/已结束/码过期/错误码分别拦截', () => {
    const db = createSeed();
    const exam = db.exams[0];
    expect(validateExamWindow(exam, db.meta.demoNow, exam.accessCode).ok).toBe(true);
    expect(validateExamWindow(exam, new Date('2026-12-09T08:00:00+08:00').toISOString(), exam.accessCode).code).toBe('EXAM_NOT_STARTED');
    expect(validateExamWindow(exam, new Date('2026-12-09T10:25:00+08:00').toISOString(), exam.accessCode).code).toBe('EXAM_ENDED');
    expect(validateExamWindow(exam, new Date('2026-12-09T11:33:00+08:00').toISOString(), exam.accessCode).code).toBe('CODE_EXPIRED');
    expect(validateExamWindow(exam, db.meta.demoNow, '000000').code).toBe('CODE_INVALID');
  });
});

describe('查重切库自洽（R-03）', () => {
  it('各库总体=分段均值；BOOK 单命中 93、ALL 四段均值 79', () => {
    const db = createSeed();
    const base = db.dedupReports.find((r) => r.assignmentId === 'ASSIGN-001')!;
    const all = dedupSegments(base.hits); expect(dedupOverall(all)).toBe(79);
    const book = dedupSegments(base.hits.filter((h) => h.library === 'BOOK'));
    expect(book).toHaveLength(1); expect(book[0].rate).toBe(93); expect(dedupOverall(book)).toBe(93);
    expect(dedupOverall(dedupSegments(base.hits.filter((h) => h.library === 'LAW')))).toBe(76);
    expect(dedupOverall(dedupSegments([]))).toBe(0);
    expect(dedupSegments([])).toEqual([{ label: '全文', rate: 0 }]);
  });
});
