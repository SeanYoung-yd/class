export type KbChunkLike = {
  id: string;
  pageStart: number;
  pageEnd: number;
};

/** 新增切片链接必须同时带页码，打开后直接落到切片所在页。 */
export function kbChunkHref(cid: string, chunk: { documentId: string; chunkId: string; pageStart: number }): string {
  const page = Number.isFinite(chunk.pageStart) && chunk.pageStart > 0 ? Math.floor(chunk.pageStart) : 1;
  return `/c/${cid}/content/kb/documents/${chunk.documentId}?page=${page}&chunk=${chunk.chunkId}`;
}

/** 带切片参数但没有页码时，按切片起始页反查；显式页码只作为无切片时的回退。 */
export function resolveKbPage(chunks: KbChunkLike[], pageParam: string | null, chunkId: string | null, fallback = 1): number {
  if (chunkId) {
    const hit = chunks.find((c) => c.id === chunkId);
    if (hit) return hit.pageStart;
  }
  const parsed = Number(pageParam);
  if (Number.isFinite(parsed) && parsed >= 1) return Math.floor(parsed);
  return fallback;
}

/** 高亮切片必须始终可见，不能被当前页过滤掉。 */
export function visibleKbChunks<T extends KbChunkLike>(chunks: T[], page: number, highlight: string | null): T[] {
  return chunks.filter((c) => c.id === highlight || (c.pageStart >= page && c.pageStart <= page + 1) || c.pageEnd === page);
}
