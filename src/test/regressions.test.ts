import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSeed } from '@/data/seed';
import { buildDedupParagraphs } from '@/features/dedup/highlight';
import { beautifyFeedback } from '@/features/graph/beautify';
import { paperKpi } from '@/features/exam/paperKpi';
import { getDb, resetAll } from '@/mock/db';
import { mockRequest } from '@/mock/router';
import type { SessionUser } from '@/types/domain';

const MAIN = 'COURSE-CSI-001';
const teacher: SessionUser = {
  userId: 'T-01', account: 'T-01', name: '张老师', role: 'teacher',
  courseIds: [MAIN, 'COURSE-CSI-SHELL'], studentId: null, expiresAt: new Date(Date.now() + 3600_000).toISOString()
};
async function call(method: string, path: string, body?: unknown) { return mockRequest(method, path, body, {}, teacher); }

beforeEach(() => { resetAll(); });
afterEach(() => { resetAll(); });

describe('查重逐句高亮', () => {
  it('种子偏移与正文逐字一致，4 条命中全部可定位', () => {
    const db = createSeed();
    const assignment = db.assignments.find((a) => a.id === 'ASSIGN-001')!;
    const report = db.dedupReports.find((r) => r.assignmentId === 'ASSIGN-001')!;
    for (const hit of report.hits) {
      expect(assignment.content.slice(hit.start, hit.end)).toBe(hit.sentence);
      expect(assignment.content.indexOf(hit.sentence)).toBe(hit.start);
    }
    const paragraphs = buildDedupParagraphs(assignment.content, report.hits);
    const highlighted = paragraphs.flatMap((p) => p.tokens).filter((t) => t.hit);
    expect(highlighted.map((t) => t.text)).toEqual(report.hits.map((h) => h.sentence));
    expect(highlighted.map((t) => t.hit!.rate)).toEqual([0.93, 0.81, 0.76, 0.66]);
    expect(paragraphs.map((p) => p.tokens.map((t) => t.text).join('')).join('')).toBe(assignment.content);
  });
  it('无命中作业保持 0.0% 空态', () => {
    const db = createSeed();
    const noHit = db.dedupReports.find((r) => r.assignmentId === 'ASSIGN-002')!;
    expect(noHit.hits).toHaveLength(0);
    expect(noHit.overallRate).toBe(0);
  });
});

describe('图谱美化', () => {
  it('不支持的指令不修改数据', async () => {
    const before = JSON.parse(JSON.stringify(getDb().graphs.find((g) => g.id === 'G-001')));
    const res: any = await call('POST', `/courses/${MAIN}/graphs/G-001/beautify`, { instruction: '把全部节点删除并重排' });
    expect(res.data.applied).toBe(false);
    expect(res.data.message).toContain('未修改数据');
    expect(beautifyFeedback(res.data).text).not.toMatch(/已处理|已应用/);
    const after = getDb().graphs.find((g) => g.id === 'G-001')!;
    expect(after.nodes).toHaveLength(before.nodes.length);
    expect(after.edges).toHaveLength(before.edges.length);
    expect(after.version).toBe(before.version);
  });
  it('支持的配色指令仍 applied=true，节点/关系数量不变', async () => {
    const res: any = await call('POST', `/courses/${MAIN}/graphs/G-001/beautify`, { instruction: '使用警务蓝配色，突出核心节点' });
    expect(res.data.applied).toBe(true);
    expect(res.data.graph.nodes).toHaveLength(82);
    expect(res.data.graph.edges).toHaveLength(93);
  });
});

describe('试卷详情 KPI', () => {
  it('使用 sharedCount，种子 20% 卷为 4/16/32', async () => {
    const detail: any = await call('GET', `/courses/${MAIN}/papers/PAPER-A`);
    expect(detail.error).toBeUndefined();
    expect(detail.data.sharedCount).toBe(4);
    expect(detail.data.questionCount).toBe(20);
    expect(paperKpi(detail.data)).toEqual({ same: 4, diff: 16, symmetricDiff: 32 });
  });
  it('自适应生成 1% 时 plan 与题目并集一致', async () => {
    const gen: any = await call('POST', `/courses/${MAIN}/papers/generate`, { setCount: 3, repeatRatePercent: 1, seed: 20261209 });
    expect(gen.data.plan).toMatchObject({ n: 100, k: 1, uniqueQuestionCount: 298 });
    const union = new Set(gen.data.papers.flatMap((p: any) => p.items.map((i: any) => i.questionId)));
    expect(union.size).toBe(298);
  });
});

describe('AI 批阅规则评分', () => {
  it('按评分点给分，总分等于维度之和，参考分差可计算', async () => {
    const res: any = await call('POST', `/courses/${MAIN}/answer-sheets/SHEET-001/ai-grade`, { questionId: 'Q-0355', answerText: '现场处置应当依法划定警戒范围，及时固定提取痕迹物证，制作笔录并保证保管链完整，同时告知当事人权利，记录时间并签名。' });
    expect(res.error).toBeUndefined();
    expect(res.data.result.points).toHaveLength(5);
    expect(res.data.result.points.every((p: any) => p.max > 0)).toBe(true);
    expect(res.data.result.total).toBeCloseTo(res.data.result.points.reduce((s: number, p: any) => s + p.score, 0), 5);
    expect(res.data.result.basis).toBe('rule');
  });
});

describe('跨页单一数据源接口', () => {
  it('学生档案趋势点数=明细条数，STU-02 姓名一致', async () => {
    const res: any = await call('GET', `/courses/${MAIN}/analytics/students/STU-02`);
    expect(res.data.student.name).toBe('李明');
    expect(res.data.trendPointCount).toBe(res.data.scoresCount);
    expect(res.data.trend.length).toBe(res.data.scores.length);
    expect(res.data.trendIsSample).toBe(false);
  });
});
