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

async function call(method: string, path: string, body?: unknown) {
  return mockRequest(method, path, body, {}, teacher);
}

beforeEach(() => { resetAll(); });
afterEach(() => { resetAll(); });

describe('D-01 / AC-36 查重逐句高亮', () => {
  it('种子偏移与正文逐字一致，4 条命中 93/81/76/66 全部可定位', () => {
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
    expect(highlighted.map((t) => t.hit!.label)).toEqual(['相似 93%', '相似 81%', '相似 76%', '相似 66%']);

    // 现场勘验 76% 与保管链 66% 落在同一个正文段，必须同时渲染，而不是只取第一个命中。
    const last = paragraphs[paragraphs.length - 1];
    expect(last.text).toContain('现场勘验');
    expect(last.tokens.filter((t) => t.hit).map((t) => t.hit!.rate)).toEqual([0.76, 0.66]);
    // 高亮切分不丢字、不重复，拼回应与原文完全一致。
    expect(paragraphs.map((p) => p.tokens.map((t) => t.text).join('')).join('')).toBe(assignment.content);
  });

  it('3 份作业的命中句均来自各自正文；ASSIGN-002 保持无命中 0.0%', () => {
    const db = createSeed();
    for (const report of db.dedupReports) {
      const assignment = db.assignments.find((a) => a.id === report.assignmentId)!;
      for (const hit of report.hits) {
        expect(assignment.content.indexOf(hit.sentence)).toBeGreaterThanOrEqual(0);
        expect(assignment.content.slice(hit.start, hit.end)).toBe(hit.sentence);
      }
    }
    const noHit = db.dedupReports.find((r) => r.assignmentId === 'ASSIGN-002')!;
    expect(noHit.hits).toHaveLength(0);
    expect(noHit.overallRate).toBe(0);
    expect(buildDedupParagraphs(db.assignments[1].content, noHit.hits).flatMap((p) => p.tokens).every((t) => !t.hit)).toBe(true);
  });
});

describe('D-02 / AC-10 不支持的美化指令', () => {
  it('applied=false 返回“未修改数据”，warn 反馈不含“已处理/已应用”，数据不变', async () => {
    const before = JSON.parse(JSON.stringify(getDb().graphs.find((g) => g.id === 'G-001'))) as any;
    const res: any = await call('POST', `/courses/${MAIN}/graphs/G-001/beautify`, { instruction: '把全部节点删除并重排' });
    expect(res.error).toBeUndefined();
    expect(res.data.applied).toBe(false);
    expect(res.data.message).toContain('未修改数据');

    const feedback = beautifyFeedback(res.data);
    expect(feedback.type).toBe('warn');
    expect(feedback.text).toBe(res.data.message);
    expect(feedback.text).not.toMatch(/已处理|已应用/);

    const after = getDb().graphs.find((g) => g.id === 'G-001')!;
    expect(after.nodes).toHaveLength(before.nodes.length);
    expect(after.edges).toHaveLength(before.edges.length);
    expect(after.version).toBe(before.version);
  });

  it('支持的配色指令仍 applied=true，节点/关系数量不变', async () => {
    const res: any = await call('POST', `/courses/${MAIN}/graphs/G-001/beautify`, { instruction: '使用警务蓝配色，突出核心节点' });
    expect(res.error).toBeUndefined();
    expect(res.data.applied).toBe(true);
    expect(res.data.graph.nodes).toHaveLength(82);
    expect(res.data.graph.edges).toHaveLength(93);
    expect(beautifyFeedback(res.data).type).toBe('success');
  });
});

describe('D-03 / AC-32 试卷详情 KPI', () => {
  it('20% 生成卷详情 KPI 使用 sharedCount，得 4/16/32，而不是 pairwise[0] 的 20/0/0', async () => {
    const gen: any = await call('POST', `/courses/${MAIN}/papers/generate`, { questionCount: 20, setCount: 3, repeatRate: 0.2, seed: 20261209 });
    expect(gen.error).toBeUndefined();
    expect(gen.data.sharedCount).toBe(4);
    expect(gen.data.papers.map((p: any) => p.id)).toEqual(['PAPER-A-20261209', 'PAPER-B-20261209', 'PAPER-C-20261209']);

    const detail: any = await call('GET', `/courses/${MAIN}/papers/PAPER-A-20261209`);
    expect(detail.error).toBeUndefined();
    expect(detail.data.sharedCount).toBe(4);
    expect(detail.data.questionCount).toBe(20);
    expect(detail.data.pairwise[0].pair).toEqual(['PAPER-A-20261209', 'PAPER-A']);
    expect(detail.data.pairwise[0]).toMatchObject({ same: 20, diff: 0, symmetricDiff: 0 });

    expect(paperKpi(detail.data)).toEqual({ same: 4, diff: 16, symmetricDiff: 32 });
    expect(paperKpi(detail.data)).not.toEqual({
      same: detail.data.pairwise[0].same,
      diff: detail.data.pairwise[0].diff,
      symmetricDiff: detail.data.pairwise[0].symmetricDiff
    });
  });
});
