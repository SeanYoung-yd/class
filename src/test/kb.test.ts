import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mockRequest } from '@/mock/router';
import { createItems, getDb, reloadDb, resetAll } from '@/mock/db';
import { KB_IMPORT_BATCH_LIMIT } from '@/domain/kb';
import { kbChunkHref, resolveKbPage, visibleKbChunks } from '@/features/kb/kbNavigation';
import type { SessionUser } from '@/types/domain';

const MAIN = 'COURSE-CSI-001';
const teacher: SessionUser = { userId: 'T-01', account: 'T-01', name: '张老师', role: 'teacher', courseIds: [MAIN, 'COURSE-CSI-SHELL'], studentId: null, expiresAt: new Date(Date.now() + 3600_000).toISOString() };
const call = (method: string, path: string, body?: unknown) => mockRequest(method, path, body, {}, teacher);
const knowledgeBase = `/courses/${MAIN}/kb`;
const importPath = `${knowledgeBase}/documents/import-literatures`;

beforeEach(() => resetAll());
afterEach(() => resetAll());

describe('文献库批量导入', () => {
  it('在目标知识库保留源文献的页码和正文，重复导入保留已编辑切片', async () => {
    const library = await call('POST', `${knowledgeBase}/libraries`, { name: '专题知识库' }) as any;
    const libraryId = library.data.id;
    const source = getDb().literatures.find((item) => item.id === 'LIT-001')!;
    const body = { libraryId, literatureIds: [source.id, 'LIT-002'] };
    const first = await call('POST', importPath, body) as any;
    expect(first.data).toMatchObject({ imported: 2, skipped: 0 });
    const docId = first.data.documents[0].id;
    const detail = await call('GET', `${knowledgeBase}/documents/${docId}`) as any;
    expect(detail.data).toMatchObject({ libraryId, sourceLiteratureId: source.id, pageCount: source.pageCount });
    const page = source.pages.find((page) => page.pageNo === 3)!;
    const chunks = detail.data.chunks.filter((chunk: { pageStart: number }) => chunk.pageStart === page.pageNo);
    expect(chunks.map((chunk: { content: string }) => chunk.content).join('')).toBe(page.paragraphs.join('\n\n'));

    await call('PUT', `${knowledgeBase}/chunks/${chunks[0].id}`, { content: '修订案例' });
    reloadDb();
    expect(await call('POST', importPath, body)).toMatchObject({ data: { imported: 0, skipped: 2 } });
    expect(getDb().documents.find((doc) => doc.id === docId)?.chunks.find((chunk) => chunk.id === chunks[0].id)?.content)
      .toBe('修订案例');
    expect(await call('POST', importPath, { libraryId: 'course', literatureIds: [source.id] })).toMatchObject({ data: { imported: 1 } });

    const student: SessionUser = { ...teacher, userId: 'STU-01', role: 'student', studentId: 'STU-01' };
    expect(await mockRequest('POST', importPath, body, {}, student)).toMatchObject({ error: { status: 403 } });
    expect(await mockRequest('GET', `${knowledgeBase}/documents/${docId}`, undefined, {}, student)).toMatchObject({ error: { status: 404 } });
  });

  it('接受恰好 30 本，拒绝超额、无效文献或目标知识库且不留下部分导入', async () => {
    const source = getDb().literatures.find((item) => item.id === 'LIT-001')!;
    const books = Array.from({ length: KB_IMPORT_BATCH_LIMIT + 1 }, (_, index) => ({ ...source, id: `BOOK-${index}` }));
    createItems('literatures', books, { actor: teacher.userId, action: '建立测试文献', detail: '' });
    const ids = books.map(({ id }) => id);
    const before = getDb().documents.length;
    expect(await call('POST', importPath, { literatureIds: ids })).toMatchObject({ error: { status: 422 } });
    expect(await call('POST', importPath, { literatureIds: [ids[0], 'MISSING'] })).toMatchObject({ error: { status: 404 } });
    expect(await call('POST', importPath, { libraryId: 'MISSING', literatureIds: [ids[0]] })).toMatchObject({ error: { status: 404 } });
    expect(getDb().documents).toHaveLength(before);
    expect(await call('POST', importPath, { literatureIds: ids.slice(0, KB_IMPORT_BATCH_LIMIT) }))
      .toMatchObject({ data: { imported: KB_IMPORT_BATCH_LIMIT, skipped: 0 } });
    expect(getDb().documents).toHaveLength(before + KB_IMPORT_BATCH_LIMIT);
  });
});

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
