import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, InfoNote, StatCard, Field, Modal, cx, FileDropzone } from '@/components/ui';
import { useAsyncAction, useCid } from '../common';
import { ModelScene } from '@/renderers/three/Scenes';

const CATEGORIES = ['痕迹物证', '现场重建', '工具痕迹', '生物物证'];

export function ModelsPage() {
  const cid = useCid();
  const [category, setCategory] = useState(''); const [qtext, setQtext] = useState(''); const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['models', cid, category, qtext, page], queryFn: () => api.models.list(cid, { category: category || undefined, q: qtext || undefined, page, pageSize: 12 }) });
  return <div>
    <PageHeader eyebrow="内容资源 · 3D 模型库" title="3D 模型库" sub="模型以 WebGL 渲染，支持旋转、缩放、图层与知识热点；文生 3D / 图生 3D 对 2 个内置模型开放。" />
    <div className="filter-bar">
      <Field label="分类"><select className="select" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}><option value="">全部分类</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
      <Field label="检索"><input className="input" value={qtext} onChange={(e) => { setQtext(e.target.value); setPage(1); }} placeholder="模型名称" /></Field>
      <button className="btn" onClick={() => { setCategory(''); setQtext(''); setPage(1); }}>重置</button>
    </div>
    <div className="grid grid-4" style={{ marginBottom: 12 }}><StatCard label="模型库" value={q.data?.meta?.total ?? 0} unit="个" /><StatCard label="精模型" value="3" unit="个" note="各 8 个热点" /><StatCard label="分类" value="4" unit="类" /><StatCard label="渲染" value="WebGL" note="支持降级" /></div>
    {q.isLoading ? <Loading /> : q.isError ? <StateView kind="error" /> : <div className="grid grid-4">{q.data?.items?.map((m: any) => <Link key={m.id} to={`/c/${cid}/content/models/${m.id}`} className="card card-pad" style={{ boxShadow: 'none' }}>
      <div className="thumb"><div className="thumb-img" style={{ minHeight: 72 }}>{m.rich ? '三维精模型 · 8 热点' : '三维模型'}</div></div>
      <div className="mono caption" style={{ marginTop: 6 }}>{m.id}</div><b style={{ fontSize: 14 }}>{m.name}</b><div className="caption">{m.category} {m.aiGenerated ? '· AI 生成' : ''}</div>
    </Link>)}</div>}
    {q.data && <div className="pagination" style={{ marginTop: 10, border: '1px solid var(--color-border)', borderRadius: 8 }}><span>共 {q.data.meta?.total ?? 0} 条</span><span className="spacer" /><button className="btn btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>上一页</button><button className="btn btn-sm" disabled={page >= Math.ceil((q.data.meta?.total ?? 0) / 12)} onClick={() => setPage((p) => p + 1)}>下一页</button></div>}
  </div>;
}

export function ModelDetailPage() {
  const cid = useCid(); const { mid = 'MODEL-001' } = useParams(); const user = useSession((s) => s.user); const isStudent = user?.role === 'student';
  const q = useQuery({ queryKey: ['model', cid, mid], queryFn: () => api.models.get(cid, mid) });
  const { run, busy } = useAsyncAction();
  const [hotspots, setHotspots] = useState<any[]>([]); const [selected, setSelected] = useState<any>(null); const [candidates, setCandidates] = useState<any[]>([]);
  const [embedOpen, setEmbedOpen] = useState(false); const [taskPoint, setTaskPoint] = useState('TP-025');
  const [genOpen, setGenOpen] = useState(false); const [genMode, setGenMode] = useState<'text' | 'image'>('text'); const [prompt, setPrompt] = useState('入户门锁痕迹，突出锁芯与把手接触面'); const [imageName, setImageName] = useState('');
  useEffect(() => { if (q.data) { setHotspots(q.data.hotspots); setSelected(q.data.hotspots[0] ?? null); } }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const m = q.data;
  const canGenerate = m.id === 'MODEL-001' || m.id === 'MODEL-002';
  return <div>
    <PageHeader eyebrow="3D 模型与知识热点" title={m.name} id={mid} sub={`${m.category} · ${hotspots.length} 个热点 · WebGL 三维模型${m.aiGenerated ? ' · AI 生成' : ''}`} actions={<>{!isStudent && canGenerate && <button className="btn" onClick={() => setGenOpen(true)}>文生 3D / 图生 3D</button>}{!isStudent && <button className="btn" onClick={() => setEmbedOpen(true)}>嵌入章节</button>}<Link className="btn" to={`/c/${cid}/content/models`}>返回模型库</Link></>} />
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 360px', alignItems: 'start' }}>
      <div className="stack">
        <ModelScene model={{ id: m.id, name: m.name, category: m.category, hotspots }} selectedId={selected?.id} onSelect={setSelected} height={460} />
        {!isStudent && <Card title="热点候选" meta="根据模型结构生成候选热点，教师确认后保存">
          <div className="btn-row"><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.models.detect(cid, mid), '已生成 8 个候选热点'); if (r) setCandidates(r.candidates); }}>{busy ? '生成中…' : '生成候选热点'}</button><span className="caption">算法候选，不会自动成为热点</span></div>
          {candidates.length > 0 && <div style={{ marginTop: 10 }}><div className="caption">候选（{candidates.length}）</div><div className="hotspot-list" style={{ marginTop: 6 }}>{candidates.map((c) => <div key={c.id} className="hotspot-item"><b>{c.name}</b><div className="caption">匹配度 {Math.round(c.confidence * 100)}% · 待确认</div></div>)}</div><button className="btn" style={{ marginTop: 8 }} onClick={() => run(() => api.models.saveHotspots(cid, mid, candidates), '候选已保存为热点')}>全部确认保存</button></div>}
        </Card>}
      </div>
      <div className="stack">
        <Card title="热点列表" meta="点击选择；键盘 Tab 可达">
          <div className="hotspot-list">{hotspots.map((h) => <button key={h.id} className={cx('hotspot-item', selected?.id === h.id && 'active')} onClick={() => setSelected(h)}>{h.name}<div className="caption">{h.media}</div></button>)}</div>
        </Card>
        {selected && <Card title={selected.name} meta={selected.id}><p className="muted">{selected.intro}</p><div className="row" style={{ marginTop: 8 }}><span className="tag blue">{selected.media}</span></div><div className="caption" style={{ marginTop: 6 }}>热点坐标与三维模型同源；遮挡时以列表为准。</div></Card>}
        <Card title="使用提示"><InfoNote>拖拽旋转、滚轮缩放、方向键调整视角；WebGL 不可用时显示列表与重试入口，不影响知识内容查看。</InfoNote></Card>
      </div>
    </div>
    <Modal open={embedOpen} title="嵌入章节" onClose={() => setEmbedOpen(false)} footer={<><button className="btn" onClick={() => setEmbedOpen(false)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.models.embed(cid, mid, taskPoint), '已写入章节嵌入关系'); if (r) setEmbedOpen(false); }}>确认嵌入</button></>}>
      <div className="stack"><InfoNote>嵌入后学生任务点内展示同一三维模型；只写关联，不复制模型。</InfoNote><Field label="目标任务点"><select className="select" value={taskPoint} onChange={(e) => setTaskPoint(e.target.value)}><option value="TP-025">TP-025 讯问模拟作业</option><option value="TP-026">TP-026 证据审查测验</option><option value="TP-001">TP-001 现场保护教学视频</option></select></Field></div>
    </Modal>
    <Modal open={genOpen} title="文生 3D / 图生 3D" onClose={() => setGenOpen(false)} footer={<><button className="btn" onClick={() => setGenOpen(false)}>取消</button><button className="btn btn-primary" disabled={busy || (genMode === 'text' ? !prompt.trim() : !imageName)} onClick={async () => { const r = await run(() => api.models.generate(cid, mid, { mode: genMode, prompt: genMode === 'text' ? prompt : imageName }), '已生成三维模型（AI 生成）'); if (r) { setGenOpen(false); window.location.hash = `#/c/${cid}/content/models/${r.model.id}`; } }}>{busy ? '生成中…' : '生成模型'}</button></>}>
      <div className="stack">
        <div className="pill-tabs"><button className={genMode === 'text' ? 'active' : ''} onClick={() => setGenMode('text')}>文生 3D</button><button className={genMode === 'image' ? 'active' : ''} onClick={() => setGenMode('image')}>图生 3D</button></div>
        {genMode === 'text' ? <Field label="模型描述"><textarea className="textarea" value={prompt} onChange={(e) => setPrompt(e.target.value)} /></Field> : <FileDropzone accept="image/png,image/jpeg" maxSize={10 * 1024 * 1024} label="选择参考图片" onFile={(f) => setImageName(f.name)} progress={imageName ? 100 : undefined} hint={imageName || '支持 PNG/JPEG，单张不超过 10MB'} />}
        <InfoNote>当前基于内置模板生成并标注“AI 生成”；真实生成服务与生成质量不在本轮范围。</InfoNote>
      </div>
    </Modal>
  </div>;
}
