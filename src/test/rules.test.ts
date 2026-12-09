import { describe, expect, it } from 'vitest';
import { createSeed } from '@/data/seed';
import { evaluateGate, resolveTier, generatePapers, validateClip, validateTiers, validateWeights, peerTotal, overview } from '@/mock/rules';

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
