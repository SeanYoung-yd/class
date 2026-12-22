import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '@/api/api';
import { Field, Loading, Modal } from '@/components/ui';
import { KB_IMPORT_BATCH_LIMIT } from '@/domain/kb';
import type { KbDocument } from '@/types/domain';
import { useAsyncAction } from '../common';

export function KbLiteratureImport({ cid, initialLibraryId, libraries, documents, onClose }: {
  cid: string;
  initialLibraryId: string;
  libraries: { id: string; name: string }[];
  documents: Pick<KbDocument, 'libraryId' | 'sourceLiteratureId'>[];
  onClose: () => void;
}) {
  const source = useQuery({ queryKey: ['literatures', cid], queryFn: () => api.research.literatures(cid) });
  const { run, busy, error, setError } = useAsyncAction();
  const [libraryId, setLibraryId] = useState(initialLibraryId || 'course');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [result, setResult] = useState<Awaited<ReturnType<typeof api.kb.importLiterature>> | null>(null);
  const importedIds = new Set(documents
    .filter((doc) => (doc.libraryId ?? 'course') === libraryId)
    .map((doc) => doc.sourceLiteratureId));
  const selectedIds = selected.filter((id) => !importedIds.has(id));
  const term = query.trim().toLocaleLowerCase();
  const matches = (source.data ?? []).filter(({ title, authors, category }) =>
    `${title} ${authors} ${category}`.toLocaleLowerCase().includes(term));
  const close = () => { if (!busy) onClose(); };

  async function submit() {
    const response = await run(() => api.kb.importLiterature(cid, libraryId, selectedIds));
    if (response) setResult(response);
  }

  return <Modal open wide title="从文献库导入" onClose={close} footer={result
    ? <button className="btn btn-primary" onClick={close}>完成</button>
    : <>
      <button className="btn" disabled={busy} onClick={close}>取消</button>
      <button className="btn btn-primary" disabled={busy || source.isError || !selectedIds.length} onClick={submit}>
        {busy ? '正在导入…' : `导入所选（${selectedIds.length} 本）`}
      </button>
    </>}>
    {result ? <div className="stack">
      <div className="notice success" role="status">已导入 {result.imported} 本文献，跳过 {result.skipped} 本已导入文献。</div>
      {result.documents.map(({ id, name }) => <Link key={id} to={`/c/${cid}/content/kb/documents/${id}`}>{name} · 查看切片</Link>)}
    </div> : <div className="stack">
      <p className="caption">来源为本平台的课程文献库。选择文献后，系统保留原文页码并生成可编辑切片。</p>
      <div className="grid grid-2">
        <Field label="目标知识库">
          <select className="select" disabled={busy} value={libraryId} onChange={(event) => {
            setLibraryId(event.target.value); setSelected([]); setError(null);
          }}>
            <option value="course">课程专属知识库</option>
            {libraries.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </Field>
        <Field label="检索文献">
          <input className="input" disabled={busy} value={query} placeholder="标题、作者或类别" onChange={(event) => setQuery(event.target.value)} />
        </Field>
      </div>
      <p className="caption" aria-live="polite">已选 {selectedIds.length} / {KB_IMPORT_BATCH_LIMIT} 本</p>
      {source.isPending ? <Loading /> : source.isError ? <div className="notice danger" role="alert">
        无法读取课程文献库。 <button className="link-btn" onClick={() => source.refetch()}>重试</button>
      </div> : !matches.length ? <div className="notice">{term ? '未找到匹配的文献。' : '本课程文献库暂无文献。'}</div>
        : <div className="stack" role="group" aria-label="课程文献" style={{ maxHeight: '42vh', overflowY: 'auto' }}>
          {matches.map((item) => {
            const checked = selectedIds.includes(item.id);
            const imported = importedIds.has(item.id);
            return <div className="between" key={item.id}>
              <label className="check">
                <input type="checkbox" checked={checked} disabled={busy || imported || (!checked && selectedIds.length >= KB_IMPORT_BATCH_LIMIT)}
                  onChange={(event) => setSelected(event.target.checked ? [...selectedIds, item.id] : selectedIds.filter((id) => id !== item.id))} />
                <span><b>{item.title}</b><br /><span className="caption">{item.authors} · {item.category} · {item.pageCount} 页</span></span>
              </label>
              {imported && <span className="tag green">已导入</span>}
            </div>;
          })}
        </div>}
      {error && <div className="notice danger" role="alert">{error}</div>}
    </div>}
  </Modal>;
}
