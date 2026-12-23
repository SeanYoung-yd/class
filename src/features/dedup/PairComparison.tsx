import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '@/api/api';
import { toMessage } from '@/api/errors';
import { Field, Loading, Modal, StateView } from '@/components/ui';
import { DedupSources, DedupText } from './DedupText';
import type { DedupDocumentKey } from './model';

interface Props {
  cid: string;
  initialSelection: DedupDocumentKey[];
  onClose: () => void;
}

export function PairComparison({ cid, initialSelection, onClose }: Props) {
  const [left, setLeft] = useState<DedupDocumentKey | ''>(initialSelection[0] ?? '');
  const [right, setRight] = useState<DedupDocumentKey | ''>(initialSelection[1] ?? '');
  const documents = useQuery({ queryKey: ['dedup-documents', cid], queryFn: () => api.dedup.documents(cid) });
  const comparison = useMutation({
    mutationFn: ({ leftKey, rightKey }: { leftKey: DedupDocumentKey; rightKey: DedupDocumentKey }) => api.dedup.compare(cid, leftKey, rightKey)
  });
  const options = documents.data ?? [];
  const canCompare = left && right && left !== right && options.some((item) => item.key === left) && options.some((item) => item.key === right);
  function choices(exclude: string) {
    return <><option value="">选择文献</option>{options.map(({ key: documentId, title, label }) => <option key={documentId} value={documentId} disabled={documentId === exclude}>{title} · {label}</option>)}</>;
  }
  return <Modal open title="两两文献比对" wide onClose={onClose}>
    <div className="stack">
      {documents.isPending && <Loading />}
      {documents.isError && <StateView kind="error" description={toMessage(documents.error)} actions={<button className="btn" onClick={() => documents.refetch()}>重试</button>} />}
      {documents.isSuccess && <>
        {options.length < 2 && <p className="notice">至少需要两篇课程文献或作业。可从查重列表导入比对全文。</p>}
        <div className="dedup-pair-grid">
          <Field label="左侧文献"><select className="select" value={left} disabled={comparison.isPending} onChange={(event) => { setLeft(event.target.value as DedupDocumentKey | ''); comparison.reset(); }}>{choices(right)}</select></Field>
          <Field label="右侧文献"><select className="select" value={right} disabled={comparison.isPending} onChange={(event) => { setRight(event.target.value as DedupDocumentKey | ''); comparison.reset(); }}>{choices(left)}</select></Field>
        </div>
        <div className="row dedup-pair-actions">
          <span className="caption">按左侧文献计算相似度。对应片段会在两侧高亮。</span>
          <button className="btn btn-primary" disabled={!canCompare || comparison.isPending} onClick={() => { if (left && right) comparison.mutate({ leftKey: left, rightKey: right }); }}>{comparison.isPending ? '正在比对…' : '开始比对'}</button>
        </div>
      </>}
      {comparison.isError && <p className="notice danger" role="alert">{toMessage(comparison.error)}</p>}
      {comparison.data && <div className="stack" aria-live="polite">
        <div className="dedup-pair-summary"><strong>左文相似度 {comparison.data.overallRate.toFixed(1)}%</strong><span>{comparison.data.hits.length} 处相似段</span></div>
        <div className="dedup-pair-grid">
          {[{ document: comparison.data.left, hits: comparison.data.hits }, { document: comparison.data.right, hits: comparison.data.rightHits }].map(({ document, hits }) => <section className="dedup-pair-document" key={document.key}>
            <header><h3>{document.title}</h3><span className="caption">{document.label}</span></header>
            <DedupText content={document.content} hits={hits} />
          </section>)}
        </div>
        <DedupSources hits={comparison.data.hits} />
      </div>}
    </div>
  </Modal>;
}
