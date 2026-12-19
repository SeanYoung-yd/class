import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { reloadDb, resetAll } from '@/mock/db';
import { mockRequest } from '@/mock/router';
import type { SessionUser } from '@/types/domain';

const course = '/courses/COURSE-CSI-001';
const procedure = '/courses/COURSE-CSI-SHELL';
const bothCourses = ['COURSE-CSI-001', 'COURSE-CSI-SHELL'];
const teacher: SessionUser = {
  userId: 'T-01', account: 'T-01', name: '教师', role: 'teacher',
  courseIds: bothCourses, studentId: null, expiresAt: new Date(Date.now() + 3600_000).toISOString(),
};
const student: SessionUser = { ...teacher, userId: 'STU-01', account: 'STU-01', role: 'student', studentId: 'STU-01' };
const call = (method: string, path: string, body?: unknown, query = {}, session = teacher) =>
  mockRequest(method, path, body, query, session) as Promise<{ data?: unknown; error?: { status: number } }>;

beforeEach(resetAll);
afterEach(resetAll);

describe('知识图谱整改', () => {
  it('持久化并独立删除同一对知识点的不同关系，画布数据同步', async () => {
    const relations = `${course}/kps/KP-007/relations`;
    const graph = `${course}/graphs/G-001`;
    const first: any = await call('POST', relations, { toKpId: 'KP-008', relationType: 'prerequisite' });
    const second: any = await call('POST', relations, { toKpId: 'KP-008', relationType: 'custom', relation: '交叉验证' });
    expect(first.data).toMatchObject({ relationType: 'prerequisite', relation: '前置' });
    expect(second.data).toMatchObject({ relationType: 'custom', relation: '交叉验证' });
    const duplicate: any = await call('POST', relations, { toKpId: 'KP-008', relationType: 'prerequisite' });
    expect(duplicate.data).toMatchObject({ id: first.data.id, idempotent: true });

    reloadDb();
    const overview: any = await call('GET', graph);
    expect(overview.data.edges).toHaveLength(93);
    expect(overview.data.knowledgeEdges).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: first.data.id, sourceId: 'GN-0025', targetId: 'GN-0026', relationType: 'prerequisite' }),
      expect.objectContaining({ id: second.data.id, relationType: 'custom' }),
    ]));
    const listed: any = await call('GET', `${course}/graphs`);
    expect(listed.data.find((item: { id: string }) => item.id === 'G-001')).toMatchObject({
      edgeCount: 93, baseEdgeCount: 93, knowledgeEdgeCount: 4, totalEdgeCount: overview.data.stats.edgeCount,
    });
    const denial = await call('DELETE', `${relations}/${first.data.id}`, undefined, {}, student);
    expect(denial.error?.status).toBe(403);
    const deletion = await call('DELETE', `${course}/kps/KP-008/relations/${first.data.id}`);
    expect(deletion.error).toBeUndefined();
    reloadDb();
    const remaining: any = await call('GET', relations);
    expect(remaining.data.relations).toEqual([expect.objectContaining({ id: second.data.id })]);
    const updated: any = await call('GET', graph);
    expect(updated.data.knowledgeEdges.some((edge: { id: string }) => edge.id === first.data.id)).toBe(false);
    const listedAfterDeletion: any = await call('GET', `${course}/graphs`);
    expect(listedAfterDeletion.data.find((item: { id: string }) => item.id === 'G-001')).toMatchObject({
      edgeCount: 93, baseEdgeCount: 93, knowledgeEdgeCount: 3, totalEdgeCount: updated.data.stats.edgeCount,
    });
  });

  it('分页聚合可访问课程，跨课关联指向对应知识点微课', async () => {
    const first: any = await call('GET', `${course}/kps`, undefined, { page: 1, pageSize: 12, allCourses: true });
    const second: any = await call('GET', `${course}/kps`, undefined, { page: 2, pageSize: 12, allCourses: true });
    expect(first.data.items).toHaveLength(12);
    expect(second.data.items).toHaveLength(12);
    expect(first.data.items.map((item: { id: string }) => item.id)).not.toContain(second.data.items[0].id);
    const result: any = await call('GET', `${course}/kps`, undefined, { q: '材料交接', allCourses: true });
    expect(result.data.items).toEqual([expect.objectContaining({ id: 'KP-PROCEDURE-01', courseId: 'COURSE-CSI-SHELL' })]);

    const body = { toKpId: 'KP-PROCEDURE-01', relationType: 'related' };
    const relations = `${course}/kps/KP-007/relations`;
    const added: any = await call('POST', relations, body);
    const cross: any = await call('GET', `${procedure}/kps/KP-PROCEDURE-01/relations`);
    expect(cross.data.relations).toContainEqual(expect.objectContaining({ id: added.data.id, other: expect.objectContaining({ id: 'KP-007' }) }));
    const microcourse: any = await call('GET', `${procedure}/media/microcourses`, undefined, { kp: 'KP-PROCEDURE-01' });
    expect(microcourse.data.items).toEqual([expect.objectContaining({ id: 'VID-PROCEDURE-01', bundledUrl: 'course-media/evidence-review.mp4' })]);
    const unlinked: any = await call('GET', `${course}/media/microcourses`, undefined, { kp: 'KP-008' });
    expect(unlinked.data.items).toEqual([]);

    const mainOnly = { ...teacher, courseIds: [bothCourses[0]] };
    expect((await call('GET', `${procedure}/media/microcourses`, undefined, {}, mainOnly)).error?.status).toBe(404);
    expect((await call('POST', relations, body, {}, mainOnly)).error?.status).toBe(404);
    const limited: any = await call('GET', relations, undefined, {}, mainOnly);
    expect(limited.data.relations).not.toContainEqual(expect.objectContaining({ id: added.data.id }));
    expect((await call('DELETE', `${relations}/${added.data.id}`, undefined, {}, mainOnly)).error?.status).toBe(404);
  });

  it('在选定范围内提交学生连线并返回参考答案', async () => {
    const path = `${course}/graphs/G-001/problem`;
    const initial: any = await call('GET', path, undefined, {}, student);
    expect(initial.data.children.every((item: { answer: string }) => !item.answer)).toBe(true);
    const failed = await call('POST', `${path}/compare`, { chapterId: 'CH-02', connectedOrderNos: [3] }, {}, student);
    expect(failed.error?.status).toBe(422);
    const compared: any = await call('POST', `${path}/compare`, { chapterId: 'CH-02', contentGroup: '证据完整性', connectedOrderNos: [1], answers: { 1: '核对勘验记录' } }, {}, student);
    expect(compared.data).toEqual([expect.objectContaining({ orderNo: 1, connected: true, answer: expect.any(String), response: '核对勘验记录' })]);
    expect(compared.data[0].answer).not.toBe('');
  });
});
