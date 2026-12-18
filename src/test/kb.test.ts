import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mockRequest } from '@/mock/router';
import { resetAll } from '@/mock/db';
import { kbChunkHref, resolveKbPage, visibleKbChunks } from '@/features/kb/kbNavigation';
import type { SessionUser } from '@/types/domain';

const MAIN = 'COURSE-CSI-001';
const teacher: SessionUser = { userId: 'T-01', account: 'T-01', name: '张老师', role: 'teacher', courseIds: [MAIN, 'COURSE-CSI-SHELL'], studentId: null, expiresAt: new Date(Date.now() + 3600_000).toISOString() };
const call = (method: string, path: string, body?: unknown) => mockRequest(method, path, body, {}, teacher);

beforeEach(() => resetAll());
afterEach(() => resetAll());

describe('知识库增量同步与切片定位', () => {
  it('新增切片携带页码，链接可直接定位并高亮', async () => {
    const sync: any = await call('POST', `/courses/${MAIN}/kb/sync`, { mode: 'incremental' });
    expect(sync.error).toBeUndefined();
    expect(sync.data.addedChunks).toHaveLength(3);

    const target = sync.data.addedChunks.find((c: any) => c.chunkId === 'CHUNK-1-23');
    expect(target).toMatchObject({ documentId: 'DOC-001', pageStart: 24, pageEnd: 25 });
    const href = kbChunkHref(MAIN, target);
    expect(href).toContain('page=24');
    expect(href).toContain('chunk=CHUNK-1-23');

    const doc: any = await call('GET', `/courses/${MAIN}/kb/documents/DOC-001`);
    const chunks = doc.data.chunks;
    const page = resolveKbPage(chunks, null, 'CHUNK-1-23');
    expect(page).toBe(24);
    const visible = visibleKbChunks(chunks, page, 'CHUNK-1-23');
    expect(visible.some((c: any) => c.id === 'CHUNK-1-23')).toBe(true);
    expect(visible.some((c: any) => c.title === '现场保护范围动态调整补充')).toBe(true);

    const doc2: any = await call('GET', `/courses/${MAIN}/kb/documents/DOC-002`);
    expect(resolveKbPage(doc2.data.chunks, null, 'CHUNK-2-19')).toBe(20);
  });

  it('带切片参数但页码错误时，以切片起始页为准；高亮切片不被页码过滤', () => {
    const chunks = [
      { id: 'CHUNK-1-01', pageStart: 1, pageEnd: 2 },
      { id: 'CHUNK-1-23', pageStart: 24, pageEnd: 25 }
    ];
    expect(resolveKbPage(chunks, '1', 'CHUNK-1-23')).toBe(24);
    expect(resolveKbPage(chunks, '8', null)).toBe(8);
    expect(visibleKbChunks(chunks, 1, 'CHUNK-1-23').map((c) => c.id)).toEqual(['CHUNK-1-01', 'CHUNK-1-23']);
  });

  it('第二次增量同步不重复累加，切片总数保持 59', async () => {
    const first: any = await call('POST', `/courses/${MAIN}/kb/sync`, { mode: 'incremental' });
    expect(first.data.after.chunks).toBe(59);
    const second: any = await call('POST', `/courses/${MAIN}/kb/sync`, { mode: 'incremental' });
    expect(second.data.idempotent).toBe(true);
    expect(second.data.addedChunks).toHaveLength(0);
    expect(second.data.after.chunks).toBe(59);
  });
});
