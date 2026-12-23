import { describe, expect, it } from 'vitest';
import { createSeed, COURSE_ID, TEACHING_NOW } from '@/data/seed';
import { evaluateGate, resolveTier, generatePapers, validateClip, validateTiers, validateWeights, peerTotal, overview, recomputeStudentScore, validateExamWindow, dedupSegments, dedupOverall } from '@/mock/rules';
import { derivePaperPlan } from '@/domain/papers';
import { validateTierBinding } from '@/domain/tiers';
import { HANDOUT_PAGES } from '@/data/handout';
import { PUBLIC_LIBRARY } from '@/data/public-library';
import { studentProfile, studentTrend } from '@/mock/selectors/student';

describe('v2 种子基线', () => {
  it('课程、任务点、题库、学生、文献与展板计数一致', () => {
    const db = createSeed();
    expect(db.kps.filter((point) => point.courseId === COURSE_ID)).toHaveLength(64);
    expect(db.graphs[0].nodes).toHaveLength(82);
    expect(db.graphs[0].edges).toHaveLength(93);
    expect(db.projects).toHaveLength(3);
    expect(db.tasks.filter(({ id }) => id !== 'TASK-GRADE-SAMPLES')).toHaveLength(9);
    expect(db.taskPoints.filter(({ sample }) => !sample)).toHaveLength(27);
    expect(db.taskPoints.filter((t) => t.gateGroupIds.length > 0)).toHaveLength(12);
    expect(db.taskGroups).toHaveLength(3);
    expect(db.tiers).toHaveLength(2);
    expect(db.documents.reduce((s, d) => s + d.chunks.length, 0)).toBe(56);
    expect(db.publicItems).toHaveLength(520);
    expect(db.models).toHaveLength(126);
    expect(db.practiceAssets).toHaveLength(520);
    expect(db.questions).toHaveLength(360);
    expect(db.students).toHaveLength(2);
    expect(db.students.map((s) => s.id)).toEqual(['STU-01', 'STU-02']);
    expect(db.warnings).toHaveLength(1);
    expect(db.literatures).toHaveLength(2);
    expect(db.boards).toHaveLength(40);
    expect(db.boards.filter((b) => b.pathOrder != null)).toHaveLength(4);
    expect(db.meta.teachingNow).toBe(TEACHING_NOW);
  });
  it('2 名学生的均分、完成率及预警与名册一致', () => {
    const db = createSeed();
    const o = overview(db);
    expect(o.avgScore).toBe(71.9);
    expect(o.completionRate).toBe(38.9);
    expect(o.warningCount).toBe(1);
    expect(o.distribution.map((d) => d.count)).toEqual([1, 0, 0, 1, 0]);
  });
  it('题目题干与指纹唯一，题型分布 180/90/84/6', () => {
    const db = createSeed();
    expect(new Set(db.questions.map((q) => q.stem)).size).toBe(360);
    expect(new Set(db.questions.map((q) => q.fingerprint)).size).toBe(360);
    const count = (t: string) => db.questions.filter((q) => q.type === t).length;
    expect({ single: count('single'), multiple: count('multiple'), judge: count('judge'), short: count('short_answer') }).toEqual({ single: 180, multiple: 90, judge: 84, short: 6 });
  });
  it('公共库标题无“资源 N”模板且唯一', () => {
    expect(PUBLIC_LIBRARY).toHaveLength(520);
    expect(new Set(PUBLIC_LIBRARY.map((x) => x.title)).size).toBe(520);
    expect(PUBLIC_LIBRARY.some((x) => /资源\s*\d+/.test(x.title))).toBe(false);
  });
  it('18 页讲义标题唯一，至少 15 页含图表', () => {
    expect(HANDOUT_PAGES).toHaveLength(18);
    expect(new Set(HANDOUT_PAGES.map((p) => p.title)).size).toBe(18);
    expect(HANDOUT_PAGES.filter((p) => p.figure).length).toBeGreaterThanOrEqual(15);
    expect(HANDOUT_PAGES.slice(0, 10).map((p) => p.title)).toEqual([...new Set(HANDOUT_PAGES.slice(0, 10).map((p) => p.title))]);
  });
});

describe('门禁与分层', () => {
  it('STU-01 初始 TG-01 3/4，TG-02 锁定', () => {
    const db = createSeed();
    const g1 = evaluateGate(db, 'STU-01', 'TG-02');
    expect(g1.completed).toBe(3);
    expect(g1.total).toBe(4);
    expect(g1.locked).toBe(true);
  });
  it('TP-005 切选学后分母 4→3，恢复后回 4', () => {
    const db = createSeed();
    const tp = db.taskPoints.find((t) => t.id === 'TP-005')!;
    tp.elective = true;
    expect(evaluateGate(db, 'STU-01', 'TG-02').total).toBe(3);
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
  it('两档分层无交集、合计 6、60 分归高阶', () => {
    const db = createSeed();
    const low = db.tiers.find((t) => t.id === 'TIER-LOW')!;
    const high = db.tiers.find((t) => t.id === 'TIER-HIGH')!;
    expect(new Set([...low.taskPointIds, ...high.taskPointIds]).size).toBe(6);
    expect(low.taskPointIds.filter((id) => high.taskPointIds.includes(id))).toHaveLength(0);
    expect(resolveTier(db, 59.9).tierId).toBe('TIER-LOW');
    expect(resolveTier(db, 60).tierId).toBe('TIER-HIGH');
    expect(validateTierBinding(db, db.courses[0].id, db.tiers)).toEqual({ ok: true });
  });
  it('分层集合重叠/缺项/不存在引用被拒绝', () => {
    const db = createSeed();
    const cid = db.courses[0].id;
    const low = { ...db.tiers[0], taskPointIds: ['TP-001', 'TP-002', 'TP-003'] };
    const high = { ...db.tiers[1], taskPointIds: ['TP-003', 'TP-004', 'TP-005'] };
    expect(validateTierBinding(db, cid, [low, high])).toMatchObject({ ok: false, code: 'TIER_OVERLAP' });
    expect(validateTierBinding(db, cid, [{ ...low, taskPointIds: ['TP-001', 'TP-002', 'TP-003'] }, { ...high, taskPointIds: ['TP-004', 'TP-005', 'TP-404'] }])).toMatchObject({ ok: false, code: 'TIER_REFERENCE_INVALID' });
    expect(validateTierBinding(db, cid, [{ ...low, taskPointIds: ['TP-001', 'TP-002'] }, { ...high, taskPointIds: ['TP-004', 'TP-005', 'TP-006'] }])).toMatchObject({ ok: false, code: 'TIER_TOTAL_INVALID' });
  });
  it('区间重叠/空档校验', () => {
    expect(validateTiers([{ minScore: 0, maxScore: 60 }, { minScore: 55, maxScore: 100 }])).toBe('区间重叠');
    expect(validateTiers([{ minScore: 0, maxScore: 50 }, { minScore: 60, maxScore: 100 }])).toBe('区间存在空档');
    expect(validateTiers([{ minScore: 0, maxScore: 60 }, { minScore: 60, maxScore: 100 }])).toBeNull();
  });
});

describe('组卷重复率自适应', () => {
  const db = createSeed();
  const run = (percent: number) => generatePapers(db, { setCount: 3, repeatRate: percent / 100, seed: 20261209 });
  it('1%/2%/3%/80% 均自动推导题量并成功生成三套', () => {
    const expectations: Record<number, { n: number; k: number; unique: number }> = { 1: { n: 100, k: 1, unique: 298 }, 2: { n: 100, k: 2, unique: 296 }, 3: { n: 100, k: 3, unique: 294 }, 80: { n: 100, k: 80, unique: 140 } };
    for (const percent of [1, 2, 3, 80]) {
      const r = run(percent);
      expect(r.ok).toBe(true);
      expect(r.papers).toHaveLength(3);
      expect(r.plan).toMatchObject({ n: expectations[percent].n, k: expectations[percent].k, uniqueQuestionCount: expectations[percent].unique });
      const union = new Set(r.papers!.flatMap((p) => p.items.map((i) => i.questionId)));
      expect(union.size).toBe(expectations[percent].unique);
      for (const p of r.papers!) expect(new Set(p.items.map((i) => i.questionId)).size).toBe(100);
      expect(r.pairwise?.[0]).toMatchObject({ same: expectations[percent].k, diff: 100 - expectations[percent].k, symmetricDiff: 2 * (100 - expectations[percent].k) });
    }
  });
  it('同参数同种子两次生成结果完全一致', () => {
    expect(run(20)).toEqual(run(20));
  });
  it('题库不足或重复率非法时给中文原因，不生成半套', () => {
    const plan = derivePaperPlan({ bankAvailable: 10, ratePercent: 1, setCount: 3 });
    expect(plan.ok).toBe(false);
    if (!plan.ok) expect(plan.message).toContain('题库');
    expect(derivePaperPlan({ bankAvailable: 8, ratePercent: 0, setCount: 3 })).toMatchObject({ ok: true, plan: { n: 2, k: 0, uniqueQuestionCount: 6 } });
    expect(derivePaperPlan({ bankAvailable: 2, ratePercent: 0, setCount: 3 })).toMatchObject({ ok: false, code: 'PAPER_BANK_INSUFFICIENT' });
    expect(run(-1).ok).toBe(false);
    expect(run(0.5).ok).toBe(false);
    expect(run(81).ok).toBe(false);
  });
});

describe('单一数据源与教学日历', () => {
  it('成绩趋势点等于成绩明细条数，姓名/薄弱项来自学生记录', () => {
    const db = createSeed();
    for (const student of db.students) {
      const profile = studentProfile(db, student.courseId, student.id);
      expect(profile.trendPointCount).toBe(profile.scoresCount);
      expect(profile.trend.length).toBe(studentTrend(db, student.id).length);
      expect(profile.scores).toHaveLength(5);
      expect(profile.student.name).toBe(student.name);
    }
    expect(db.students.find((s) => s.id === 'STU-02')!.weakPoint).toBe('现场勘验');
    expect(db.students.find((s) => s.id === 'STU-01')!.name).toBe('陈雨');
  });
  it('统一教学日历时间默认可开考', () => {
    const db = createSeed();
    const exam = db.exams[0];
    expect(db.meta.teachingNow).toBe(TEACHING_NOW);
    expect(validateExamWindow(exam, db.meta.teachingNow, exam.accessCode).ok).toBe(true);
    expect(validateExamWindow(exam, new Date('2026-12-09T08:00:00+08:00').toISOString(), exam.accessCode).code).toBe('EXAM_NOT_STARTED');
    expect(validateExamWindow(exam, new Date('2026-12-09T10:25:00+08:00').toISOString(), exam.accessCode).code).toBe('EXAM_ENDED');
    expect(validateExamWindow(exam, new Date('2026-12-09T11:33:00+08:00').toISOString(), exam.accessCode).code).toBe('CODE_EXPIRED');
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
  it('新增成绩后综合分与分层同步，预警退出', () => {
    const db = createSeed();
    db.scores.push({ id: 'SCORE-STU-02-EXTRA', courseId: db.courses[0].id, studentId: 'STU-02', taskPointId: 'TP-013', score: 100, maxScore: 100, gradedAt: db.meta.teachingNow });
    const after = recomputeStudentScore(db, 'STU-02');
    expect(after).toBe(62.7);
    expect(resolveTier(db, after).tierId).toBe('TIER-HIGH');
    expect(overview(db).warningCount).toBe(0);
  });
  it('查重各库总体=分段均值', () => {
    const db = createSeed();
    const base = db.dedupReports.find((r) => r.assignmentId === 'ASSIGN-001')!;
    expect(dedupOverall(dedupSegments(base.hits))).toBe(79);
    expect(dedupOverall(dedupSegments(base.hits.filter((h) => h.library === 'BOOK')))).toBe(93);
    expect(dedupOverall(dedupSegments([]))).toBe(0);
  });
});
