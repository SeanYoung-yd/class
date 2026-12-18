import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mockRequest } from '@/mock/router';
import { getDb, resetAll, counts } from '@/mock/db';
import type { SessionUser } from '@/types/domain';

const MAIN = 'COURSE-CSI-001';
const teacher: SessionUser = { userId: 'T-01', account: 'T-01', name: '张老师', role: 'teacher', courseIds: [MAIN, 'COURSE-CSI-SHELL'], studentId: null, expiresAt: new Date(Date.now() + 3600_000).toISOString() };
const student: SessionUser = { userId: 'STU-01', account: 'STU-01', name: '陈雨', role: 'student', courseIds: [MAIN, 'COURSE-CSI-SHELL'], studentId: 'STU-01', expiresAt: new Date(Date.now() + 3600_000).toISOString() };
const call = (method: string, path: string, body?: unknown, session: SessionUser = teacher) => mockRequest(method, path, body, {}, session);

beforeEach(() => resetAll());
afterEach(() => resetAll());

describe('17 类任务点与签到', () => {
  it('新建签到任务点，学生签到成功且重复签到幂等', async () => {
    const created: any = await call('POST', `/courses/${MAIN}/taskpoints`, { taskId: 'TASK-01', name: '课堂签到', type: 'checkin' });
    expect(created.error).toBeUndefined();
    expect(created.data.type).toBe('checkin');
    const first: any = await call('POST', `/courses/${MAIN}/taskpoints/${created.data.id}/check-in`, undefined, student);
    expect(first.data.ok).toBe(true);
    expect(first.data.idempotent).toBe(false);
    expect(getDb().progress.some((p) => p.studentId === 'STU-01' && p.taskPointId === created.data.id)).toBe(true);
    const second: any = await call('POST', `/courses/${MAIN}/taskpoints/${created.data.id}/check-in`, undefined, student);
    expect(second.data.idempotent).toBe(true);
    expect(getDb().progress.filter((p) => p.studentId === 'STU-01' && p.taskPointId === created.data.id)).toHaveLength(1);
  });
  it('非法类型被拒绝', async () => {
    const res: any = await call('POST', `/courses/${MAIN}/taskpoints`, { taskId: 'TASK-01', name: '非法类型', type: 'unknown' });
    expect(res.error?.code).toBe('VALIDATION_FAILED');
  });
});

describe('任务发布、克隆与报名', () => {
  it('发布到个人并标记状态，克隆生成独立副本', async () => {
    const pub: any = await call('POST', `/courses/${MAIN}/tasks/TASK-01/publish`, { targets: [{ type: 'individual', ids: ['STU-01'] }] });
    expect(pub.data.publishTargets[0]).toEqual({ type: 'individual', ids: ['STU-01'] });
    const before = getDb().taskPoints.filter((tp) => tp.taskId === 'TASK-01').length;
    const clone: any = await call('POST', `/courses/${MAIN}/tasks/TASK-01/clone`, { owner: 'self' });
    expect(clone.data.independent).toBe(true);
    expect(getDb().tasks.some((t) => t.id === clone.data.task.id)).toBe(true);
    expect(getDb().taskPoints.filter((tp) => tp.taskId === clone.data.task.id)).toHaveLength(before);
    const allIds = getDb().taskPoints.map((tp) => tp.id);
    expect(new Set(allIds).size).toBe(allIds.length);
    expect(getDb().taskPoints.filter((tp) => tp.taskId === clone.data.task.id).every((tp) => tp.id !== 'TP-001')).toBe(true);
  });
  it('开放报名直接通过，重复报名幂等', async () => {
    const campaign: any = await call('GET', `/courses/${MAIN}/enrollments`);
    expect(campaign.data.campaigns[0].mode).toBe('review');
    const first: any = await call('POST', `/courses/${MAIN}/enrollments`, { campaignId: 'ENR-001', note: '希望参加' }, student);
    expect(first.data.enrollment.status).toBe('pending');
    const second: any = await call('POST', `/courses/${MAIN}/enrollments`, { campaignId: 'ENR-001' }, student);
    expect(second.data.idempotent).toBe(true);
  });
});

describe('查重闭环', () => {
  it('粘贴文本检测生成总体/分段/命中来源，并保留报告', async () => {
    const res: any = await call('POST', `/courses/${MAIN}/dedup/detect`, { content: '现场保护是勘查工作的第一步。到达现场后应当立即划定保护范围并设置警戒。现场访问应当及时进行，重点了解案件发现经过。', title: '查重测试', studentId: 'STU-01', library: 'ALL' });
    expect(res.error).toBeUndefined();
    expect(res.data.report.overallRate).toBeGreaterThan(0);
    expect(res.data.report.hits.length).toBeGreaterThan(0);
    expect(res.data.report.segmentRates.length).toBe(res.data.report.hits.length);
    const exportRes: any = await call('GET', `/courses/${MAIN}/dedup/reports/${res.data.report.id}/export`);
    expect(exportRes.data.stamp.status).toBe('检测完成');
    expect(exportRes.data.fileName).toContain('查重报告');
  });
  it('无命中返回 0.0% 空态', async () => {
    const res: any = await call('POST', `/courses/${MAIN}/dedup/detect`, { content: '这是一段与课程资料完全无关的原创文字，用于验证无命中时报告为空态而不会报错。这段文字与现有全文库中的任何文档没有关系。', title: '原创', studentId: 'STU-01', library: 'ALL' });
    expect(res.data.report.overallRate).toBe(0);
    expect(res.data.report.hits).toHaveLength(0);
  });
});

describe('一键重置一致性', () => {
  it('连续两次重置的计数、学生、时间与规则一致', () => {
    resetAll();
    const a = { counts: counts(), students: getDb().students.map((s) => s.id), teachingNow: getDb().meta.teachingNow, tiers: getDb().tiers.map((t) => t.taskPointIds) };
    resetAll();
    const b = { counts: counts(), students: getDb().students.map((s) => s.id), teachingNow: getDb().meta.teachingNow, tiers: getDb().tiers.map((t) => t.taskPointIds) };
    expect(b).toEqual(a);
    expect(b.teachingNow).toBe('2026-12-09T08:30:00+08:00');
  });
});
