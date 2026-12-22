import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '@/api/api';
import { Field, Loading, Modal, StateView } from '@/components/ui';
import type { Model3D } from '@/types/domain';
import { useAsyncAction } from '../common';

export function ModelEmbedDialog({ cid, model, onClose }: { cid: string; model: Model3D; onClose: () => void }) {
  const { run, busy, error } = useAsyncAction();
  const [targetId, setTargetId] = useState('');
  const [autoplay, setAutoplay] = useState(false);
  const [saved, setSaved] = useState('');
  const targets = useQuery({ queryKey: ['model-targets', cid, model.id], queryFn: () => api.models.targets(cid, model.id) });
  const target = targets.data?.find(({ id }) => id === targetId);

  async function update(enabled: boolean) {
    if (!target) return;
    const result = await run(
      () => api.models.embed(cid, model.id, target.id, { autoplay, enabled }),
      enabled ? '模型已嵌入章节任务点' : '已移除嵌入模型'
    );
    if (result) setSaved(result.enabled ? result.embeddedAt : '');
  }

  return <Modal open title="嵌入课程章节" onClose={onClose} footer={<div className="btn-row">
    {target?.embedded && <button className="btn" disabled={busy} onClick={() => update(false)}>移除嵌入</button>}
    <button className="btn btn-primary" disabled={!target || busy} onClick={() => update(true)}>
      {target?.embedded ? '保存播放设置' : '确认嵌入'}
    </button>
  </div>}>
    <div className="stack">
      {targets.isLoading ? <Loading /> : targets.isError ? <StateView kind="error"
        actions={<button className="btn" onClick={() => targets.refetch()}>重试</button>} /> : !targets.data?.length ?
        <StateView kind="empty" title="当前课程还没有任务点" /> :
        <>
          <Field label="目标章节任务点">
            <select className="select" value={targetId} disabled={busy} onChange={(event) => {
              const id = event.target.value;
              setTargetId(id);
              setAutoplay(targets.data.find((item) => item.id === id)?.embedded?.autoplay ?? false);
            }}>
              <option value="">请选择任务点</option>
              {targets.data.map(({ id, name, section, task, embedded }) =>
                <option key={id} value={id}>{[section || task, name].filter(Boolean).join(' / ')}{embedded ? '（已嵌入）' : ''}</option>
              )}
            </select>
          </Field>
          <label className="check">
            <input type="checkbox" checked={autoplay} disabled={busy} onChange={(event) => setAutoplay(event.target.checked)} />
            打开模型时自动轮播热点
          </label>
        </>}
      {error && <p role="alert" className="notice danger">{error}</p>}
      {saved && <p className="notice success" role="status">模型已写入任务点。 <Link className="link-btn"
        to={`/c/${cid}/design/competency/taskpoints/${saved}`}>打开任务点</Link></p>}
    </div>
  </Modal>;
}
