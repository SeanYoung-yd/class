import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { request } from '@/api/client';
import { Card, Field, Modal } from '@/components/ui';
import { useAsyncAction } from '../common';

interface ResourceRow { id: string; label: string; kind: string }
interface Metadata { knowledgePointIds: string[]; classIds: string[] }
interface ResourceConfig { metadata: Record<string, Metadata>; knowledgePoints: { id: string; name: string }[]; classes: string[] }

export function ResourceMetadata({ cid, rows }: { cid: string; rows: ResourceRow[] }) {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState('');
  const [knowledgePointIds, setKnowledgePointIds] = useState<string[]>([]);
  const [classIds, setClassIds] = useState<string[]>([]);
  const { run, busy, error } = useAsyncAction();
  const path = `/courses/${cid}/resource-metadata`;
  const query = useQuery({ queryKey: ['resource-metadata', cid], queryFn: () => request<ResourceConfig>('GET', path), enabled: open });
  const targets = [...rows, ...(query.data?.knowledgePoints ?? []).map((kp) => ({ id: `kp:${kp.id}`, label: kp.name, kind: '知识点' }))];
  function select(id: string) {
    setTarget(id);
    setKnowledgePointIds(query.data?.metadata[id]?.knowledgePointIds ?? []);
    setClassIds(query.data?.metadata[id]?.classIds ?? []);
  }
  return <div style={{ marginTop: 16 }}>
    <Card title="章节资源与知识点" actions={<button className="btn" onClick={() => setOpen(true)}>标记与可见范围</button>}>
      <p>给课程资源关联知识点，并按班级设置知识点的可见范围。</p>
    </Card>
    <Modal open={open} title="标记与可见范围" onClose={() => setOpen(false)} footer={<button className="btn btn-primary" disabled={busy || !target} onClick={async () => { const saved = await run(() => request('PUT', path, { resourceId: target, knowledgePointIds, classIds }), '已保存'); if (saved) query.refetch(); }}>保存</button>}>
      <div className="stack">
        <Field label="资源或知识点"><select className="select" value={target} onChange={(e) => select(e.target.value)}><option value="">请选择</option>{targets.map((entry) => <option key={entry.id} value={entry.id}>{entry.kind} · {entry.label}</option>)}</select></Field>
        {target && !target.startsWith('kp:') && <Field label="关联知识点"><select className="select" multiple size={5} value={knowledgePointIds} onChange={(e) => setKnowledgePointIds(Array.from(e.target.selectedOptions, (option) => option.value))}>{query.data?.knowledgePoints.map((kp) => <option key={kp.id} value={kp.id}>{kp.name}</option>)}</select></Field>}
        {!!target && <fieldset><legend>可见班级</legend>{query.data?.classes.map((classId) => <label key={classId} className="check" style={{ marginRight: 12 }}><input type="checkbox" checked={classIds.includes(classId)} onChange={(e) => setClassIds(e.target.checked ? [...classIds, classId] : classIds.filter((id) => id !== classId))} />{classId}</label>)}<p className="caption">留空时向本课程所有班级开放。</p></fieldset>}
        {error && <div className="notice danger" role="alert">{error}</div>}
      </div>
    </Modal>
  </div>;
}
