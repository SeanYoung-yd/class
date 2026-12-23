import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb, patchMeta, reloadDb, resetAll } from '@/mock/db';
import { completeCourseAi } from '@/mock/model-ai';
import { mockRequest } from '@/mock/router';
import type { GenerationSnapshot, GenerationStart } from '@/features/research/researchAgent';
import type { SessionUser } from '@/types/domain';

vi.mock('@/mock/model-ai', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/mock/model-ai')>(),
  availableModelAi: () => true,
  completeCourseAi: vi.fn()
}));

const cid = 'COURSE-CSI-001';
const path = '/courses/' + cid + '/research/agent/generation';
const teacher = (userId: string): SessionUser => ({
  userId, account: userId, name: userId, role: 'teacher', courseIds: [cid], studentId: null, expiresAt: '2099-12-24T10:00:00Z'
});
const owner = teacher('T-01');
const key = JSON.stringify([cid, owner.userId]);
const model = vi.mocked(completeCourseAi);
const result = { findings: '批阅记录体现评分标准的运用。', conclusion: '需同时核对相关记录。' };

function generation() {
  const topic = '课程评价证据';
  const plan = ['课程评价批阅记录', '课程评价练习记录'].map((title) => ({ id: crypto.randomUUID(), title, question: title, level: 1 as const }));
  return {
    action: 'start', id: crypto.randomUUID(), mode: 'task', plan,
    intent: { label: '深度研究', skills: ['research'] },
    input: {
      topic, sources: [], chainId: '',
      documents: [{ title: topic, text: '课程评价证据包括批阅记录和练习记录。分析批阅记录应核对评分标准，练习记录应核对练习完成情况。' }]
    }
  } satisfies GenerationStart & { action: 'start' };
}

async function call(body?: unknown, session = owner, url = path) {
  return await mockRequest(body ? 'POST' : 'GET', url, body, {}, session) as {
    data?: GenerationSnapshot | null;
    error?: { status: number; code: string };
  };
}

beforeEach(() => {
  resetAll();
  model.mockReset().mockResolvedValue(result);
});

describe('深度研究生成进度', () => {
  it('模型响应超过小节时限时保留证据并自动进入下一节', async () => {
    const limit = AbortSignal.timeout.bind(AbortSignal);
    const shorterDeadline = vi.spyOn(AbortSignal, 'timeout').mockImplementation((duration) => limit(duration === 3500 ? 20 : duration));
    try {
      model.mockImplementationOnce((_system, _user, _reference, _schema, _purpose, signal) => new Promise((_, reject) => {
        if (signal?.aborted) reject(signal.reason);
        else signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
      }));
      const start = generation();
      await call(start);
      await vi.waitFor(() => {
        const runs = getDb().meta.researchAgentGenerations as Record<string, GenerationSnapshot>;
        expect(runs[key]).toMatchObject({ id: start.id, status: 'done', results: {
          [start.plan[0].id]: { mode: 'evidence', references: expect.any(Array) },
          [start.plan[1].id]: { mode: 'model', findings: result.findings }
        } });
      }, { timeout: 5300 });
      expect(model).toHaveBeenCalledTimes(2);
    } finally {
      shorterDeadline.mockRestore();
    }
  }, 6500);

  it('离开后继续生成，重新读取同一个任务且只能读取本人课程任务', async () => {
    const start = generation();
    let complete: (value: typeof result) => void = () => undefined;
    model.mockImplementationOnce(() => new Promise<typeof result>((resolve) => { complete = resolve; }));
    expect((await call(start)).data).toMatchObject({ id: start.id, status: 'running' });
    await vi.waitFor(() => expect(model).toHaveBeenCalledTimes(1));
    expect((await call(start)).data?.id).toBe(start.id);
    expect((await call(generation())).error?.status).toBe(409);
    expect((await call(undefined, teacher('T-02'))).data).toBeNull();
    expect((await call({ id: start.id, action: 'pause' }, teacher('T-02'))).error?.status).toBe(404);
    expect((await call(undefined, owner, path.replace(cid, 'COURSE-CSI-SHELL'))).error?.status).toBe(404);
    complete(result);
    await vi.waitFor(() => expect(model).toHaveBeenCalledTimes(2), { timeout: 2800 });
    await vi.waitFor(() => {
      const runs = getDb().meta.researchAgentGenerations as Record<string, GenerationSnapshot>;
      expect(runs[key]).toMatchObject({ id: start.id, status: 'done', report: { title: start.input.topic } });
    }, { timeout: 2800 });
    reloadDb();
    expect((await call()).data).toMatchObject({ id: start.id, status: 'done', results: {
      [start.plan[0].id]: { findings: result.findings }, [start.plan[1].id]: { findings: result.findings }
    } });
    expect((await call()).data).not.toHaveProperty('input');
    expect(model).toHaveBeenCalledTimes(2);
  }, 6500);

  it('暂停后保留完成章节，重新载入运行检查点仅继续未完成章节', async () => {
    const start = generation();
    let complete: (value: typeof result) => void = () => undefined;
    model.mockImplementationOnce(() => new Promise<typeof result>((resolve) => { complete = resolve; }));
    await call(start);
    await vi.waitFor(() => expect(model).toHaveBeenCalledTimes(1));
    expect((await call({ id: start.id, action: 'pause' })).data?.status).toBe('pausing');
    complete(result);
    await vi.waitFor(async () => expect((await call()).data?.status).toBe('paused'), { timeout: 2800 });
    reloadDb();
    const paused = (await call()).data!;
    expect(paused.id).toBe(start.id);
    expect(Object.keys(paused.results)).toEqual([start.plan[0].id]);
    expect(model).toHaveBeenCalledTimes(1);

    const runs = getDb().meta.researchAgentGenerations as Record<string, GenerationSnapshot>;
    patchMeta({ researchAgentGenerations: { ...runs, [key]: { ...runs[key], status: 'running' } } });
    reloadDb();
    await call();
    await vi.waitFor(async () => expect((await call()).data?.status).toBe('done'), { timeout: 2800 });
    expect(model).toHaveBeenCalledTimes(2);
  }, 6500);
});
