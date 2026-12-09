import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, DemoBadge, InfoNote, StatCard, DataTable, Pagination, FilterBar, Field, Modal, Toggle, cx } from '@/components/ui';
import { useAsyncAction, useCid } from '../common';
import { Model2DViewer } from '@/renderers/Model2DViewer';

export function ModelsPage() {
  const cid = useCid();
  const [category, setCategory] = useState(''); const [qtext, setQtext] = useState(''); const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['models', cid, category, qtext, page], queryFn: () => api.models.list(cid, { category: category || undefined, q: qtext || undefined, page, pageSize: 12 }) });
  return <div>
    <PageHeader eyebrow="内容资源 · ● 演示项 08" title="3D 模型库" sub="模型库 120 个；3 个精模型 × 8 热点；Canvas 2.5D 等效呈现；批量识别为演示识别，待教师确认。" actions={<DemoBadge type="等效呈现 · 非真实 3D" />} />
    <FilterBar actions={<button className="btn" onClick={() => { setCategory(''); setQtext(''); setPage(1); }}>重置</button>}>
      <Field label="分类"><select className="select" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}><option value="">全部分类</option>{['痕迹物证','现场重建','工具痕迹','生物物证'].map((c) => <option key={c}>{c}</option>)}</select></Field>
      <Field label="检索"><input className="input" value={qtext} onChange={(e) => { setQtext(e.target.value); setPage(1); }} placeholder="模型名称" /></Field>
    </FilterBar>
    <div className="grid grid-4" style={{ marginBottom: 12 }}><StatCard label="模型库" value={q.data?.meta?.total ?? 120} unit="个" note="≥100 基线" /><StatCard label="精模型" value="3" unit="个" note="各 8 热点" /><StatCard label="分类" value="4" unit="类" /><StatCard label="渲染" value="2.5D" note="无 WebGL 要求" /></div>
    <div className="grid grid-4">{q.data?.items?.map((m: any) => <Link key={m.id} to={`/c/${cid}/content/models/${m.id}`} className="card card-pad" style={{ boxShadow: 'none' }}>
      <div className="thumb"><div className="thumb-img" style={{ minHeight: 72 }}>{m.rich ? '精模型 · 8 热点' : '模型示意'}</div></div>
      <div className="mono caption" style={{ marginTop: 6 }}>{m.id}</div><b style={{ fontSize: 12.5 }}>{m.name}</b><div className="caption">{m.category} {m.rich ? '· 精模型' : ''}</div>
    </Link>)}</div>
    {q.data && <div className="pagination" style={{ marginTop: 10, border: '1px solid var(--color-border)', borderRadius: 8 }}><span>共 {q.data.meta?.total ?? 0} 条</span><span className="spacer" /><button className="btn btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>上一页</button><button className="btn btn-sm" disabled={page >= Math.ceil((q.data.meta?.total ?? 0) / 12)} onClick={() => setPage((p) => p + 1)}>下一页</button></div>}
  </div>;
}

export function ModelDetailPage() {
  const cid = useCid(); const { mid = 'MODEL-001' } = useParams(); const user = useSession((s) => s.user); const isStudent = user?.role === 'student';
  const q = useQuery({ queryKey: ['model', cid, mid], queryFn: () => api.models.get(cid, mid) });
  const { run, busy } = useAsyncAction();
  const [hotspots, setHotspots] = useState<any[]>([]); const [selected, setSelected] = useState<any>(null); const [candidates, setCandidates] = useState<any[]>([]); const [embedOpen, setEmbedOpen] = useState(false); const [taskPoint, setTaskPoint] = useState('TP-025');
  useEffect(() => { if (q.data) { setHotspots(q.data.hotspots); setSelected(q.data.hotspots[0] ?? null); } }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const m = q.data;
  return <div>
    <PageHeader eyebrow="3D 模型与知识热点" title={m.name} id={mid} sub={`${m.category} · ${hotspots.length} 个热点 · Canvas 2.5D 等效呈现；非真实 3D 模型/识别。`} actions={<><DemoBadge type="等效呈现（2.5D）" />{!isStudent && <button className="btn" onClick={() => setEmbedOpen(true)}>嵌入章节</button>}<Link className="btn" to={`/c/${cid}/content/models`}>返回模型库</Link></>} />
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 360px', alignItems: 'start' }}>
      <div className="stack">
        <Model2DViewer hotspots={hotspots} title={m.name} selectedId={selected?.id} onSelect={setSelected} height={460} />
        {!isStudent && <Card title="批量识别（演示识别）" meta="读取 parts.json 候选，生成 8 个候选热点；教师可编辑后保存">
          <div className="btn-row"><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.models.detect(cid, mid), '已生成 8 个演示识别候选'); if (r) setCandidates(r.candidates); }}>{busy ? '识别中…' : '开始批量识别'}</button><span className="caption">来源 simulated · 非真实算法</span></div>
          {candidates.length > 0 && <div style={{ marginTop: 10 }}><div className="caption">候选（{candidates.length}）</div><div className="hotspot-list" style={{ marginTop: 6 }}>{candidates.map((c) => <div key={c.id} className="hotspot-item"><b>{c.name}</b><div className="caption">置信度 {c.confidence} · 待确认</div></div>)}</div><button className="btn" style={{ marginTop: 8 }} onClick={() => run(() => api.models.saveHotspots(cid, mid, candidates), '候选已保存为热点')}>全部确认保存</button></div>}
        </Card>}
      </div>
      <div className="stack">
        <Card title="热点列表" meta="点击选择；键盘 Tab 可达">
          <div className="hotspot-list">{hotspots.map((h) => <button key={h.id} className={cx('hotspot-item', selected?.id === h.id && 'active')} onClick={() => setSelected(h)}>{h.name}<div className="caption">{h.media}</div></button>)}</div>
        </Card>
        {selected && <Card title={selected.name} meta={selected.id}><p className="muted" style={{ fontSize: 12.5 }}>{selected.intro}</p><div className="row" style={{ marginTop: 8 }}><span className="tag blue">{selected.media}</span><DemoBadge type="演示图文/音视频占位" /></div><div className="caption" style={{ marginTop: 6 }}>热点坐标归一化/局部坐标；重叠时以列表为准。</div></Card>}
        <Card title="识别与降级"><InfoNote tone="warn">Canvas 失败时显示静态图 + 热点列表 + 重试；音频被拦截显示“点击播放”；不声称真实批量识别。</InfoNote></Card>
      </div>
    </div>
    <Modal open={embedOpen} title="嵌入章节" onClose={() => setEmbedOpen(false)} footer={<><button className="btn" onClick={() => setEmbedOpen(false)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.models.embed(cid, mid, taskPoint), '已写入章节嵌入关系（演示）'); if (r) setEmbedOpen(false); }}>确认嵌入</button></>}>
      <div className="stack"><InfoNote>嵌入任务点后，学生端任务点内展示同一 2.5D 组件；只写关联，不复制模型。</InfoNote><Field label="目标任务点"><select className="select" value={taskPoint} onChange={(e) => setTaskPoint(e.target.value)}><option value="TP-025">TP-025 讯问模拟作业</option><option value="TP-026">TP-026 证据审查测验</option><option value="TP-001">TP-001 现场保护教学视频</option></select></Field></div>
    </Modal>
  </div>;
}
