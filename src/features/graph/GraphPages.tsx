import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, DemoBadge, AiBadge, ReviewBadge, Modal, Field, InfoNote, DataTable, Toggle, ConfirmDialog, cx, useToast } from '@/components/ui';
import { GraphCanvas, GraphListTable, FORMS } from '@/renderers/GraphCanvas';
import { taskPointTypeLabel } from '@/data/labels';
import { useAsyncAction, useCid, go } from '../common';
import { beautifyFeedback } from './beautify';
import type { GraphForm, GraphNode, GraphEdge } from '@/types/domain';

const LAST_FORM = 'educourse.ui.graph.form';

export function GraphListPage() {
  const cid = useCid(); const user = useSession((s) => s.user); const isStudent = user?.role === 'student'; const isShell = cid === 'COURSE-CSI-SHELL';
  const q = useQuery({ queryKey: ['graphs', cid], queryFn: () => api.graphs.list(cid) });
  const { run, busy, error } = useAsyncAction();
  const [modal, setModal] = useState<'ai' | 'import' | 'chapters' | null>(null);
  const [json, setJson] = useState('');
  const [notice, setNotice] = useState('');
  async function generate(kind: 'ai' | 'import' | 'chapters') {
    const body = kind === 'ai' ? { source: 'ai', name: 'AI 生成图谱（缓存结果）' } : { source: 'import', name: '导入图谱' };
    const r = kind === 'ai' ? await run(() => api.graphs.generate(cid, body), 'AI 生成完成（缓存结果）') : kind === 'import' ? await run(() => api.graphs.import(cid, { json }), '导入完成') : await run(() => api.graphs.fromChapters(cid), '章节转化完成');
    if (r) { setModal(null); q.refetch(); setNotice((r as any).notice ?? '创建成功'); go(`/c/${cid}/design/graph/${(r as any).graph.id}`); }
  }
  return <div>
    <PageHeader eyebrow="课程设计 · 知识图谱" title="知识图谱" sub="8 种形态共用一套图数据；支持 AI 生成、导入、章节转化；节点可生成任务点并反查来源。" actions={isStudent || isShell ? <span className="tag">只读</span> : <><button className="btn" onClick={() => setModal('import')}>导入</button><button className="btn" onClick={() => setModal('chapters')}>章节转化</button><button className="btn btn-primary" onClick={() => setModal('ai')}>新建 AI 图谱</button></>} />
    {notice && <div className="notice success" style={{ marginBottom: 12 }}>{notice}</div>}
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    {isShell && <div className="notice warn" style={{ marginBottom: 12 }}>章节壳仅用于跨课程知识框架同步，不承载图谱内容。</div>}
    <KnowledgeSearch cid={cid} isStudent={isStudent} />
    {q.isLoading ? <Loading /> : q.isError ? <StateView kind="error" /> : <div className="grid grid-2">{q.data?.map((g: any) => <article key={g.id} className="card card-pad">
      <div className="between"><span className="tag blue">{g.source === 'ai' ? 'AI 生成' : g.source === 'import' ? '导入' : g.source === 'chapters' ? '章节转化' : '同步'}</span><span className="caption">{g.updatedAt?.slice(0, 10)}</span></div>
      <h2 style={{ marginTop: 8 }}>{g.name}</h2>
      <div className="mono caption" style={{ marginTop: 2 }}>{g.id}</div>
      <div className="grid grid-4" style={{ marginTop: 12, gap: 8 }}>
        <div><div className="caption">节点</div><b>{g.nodeCount}</b></div><div><div className="caption">关系</div><b>{g.edgeCount}</b></div><div><div className="caption">层级</div><b>{g.maxLevel}</b></div><div><div className="caption">形态</div><b>{g.form}</b></div>
      </div>
      <div className="btn-row" style={{ marginTop: 14 }}><Link className="btn btn-primary" to={`/c/${cid}/design/graph/${g.id}`}>打开图谱</Link><Link className="btn" to={`/c/${cid}/design/graph/${g.id}/problem`}>问题图谱</Link></div>
      {g.aiGenerated && <div className="row" style={{ marginTop: 8 }}><AiBadge source="cached" /><ReviewBadge status={g.reviewStatus ?? 'pending'} /></div>}
    </article>)}</div>}
    <Modal open={modal === 'ai'} title="AI 生成知识图谱" onClose={() => setModal(null)} footer={<><button className="btn" onClick={() => setModal(null)}>取消</button><button className="btn btn-primary" onClick={() => generate('ai')} disabled={busy}>{busy ? '生成中…' : '生成图谱'}</button></>}>
      <div className="stack"><InfoNote>生成内容带“AI 生成/待审核”标识，审核前不发布到学生端。</InfoNote><Field label="来源章节"><select className="select"><option>全部章节（5 章 / 12 节 / 64 知识点）</option></select></Field><Field label="图谱名称"><input className="input" value="AI 生成知识图谱" readOnly /></Field></div>
    </Modal>
    <Modal open={modal === 'import'} title="导入图谱（JSON）" onClose={() => setModal(null)} footer={<><button className="btn" onClick={() => setModal(null)}>取消</button><button className="btn btn-primary" onClick={() => generate('import')} disabled={busy}>{busy ? '导入中…' : '校验并导入'}</button></>}>
      <div className="stack"><InfoNote>支持 JSON 导入；失败整批不写入，并给出行级错误提示。留空则使用导入模板。</InfoNote><textarea className="textarea" style={{ minHeight: 200 }} value={json} onChange={(e) => setJson(e.target.value)} placeholder='{"nodes":[{"id":"GN-X","name":"示例","level":3,"parentId":"GN-0001","sourceKpId":null}],"edges":[]}' /></div>
    </Modal>
    <Modal open={modal === 'chapters'} title="由章节一键转化" onClose={() => setModal(null)} footer={<><button className="btn" onClick={() => setModal(null)}>取消</button><button className="btn btn-primary" onClick={() => generate('chapters')} disabled={busy}>{busy ? '转化中…' : '开始转化'}</button></>}>
      <div className="stack"><InfoNote>读取 5 章 / 12 节 / 64 知识点，自动生成节点并关联资源；资源缺失仅告警，不写半成品。</InfoNote><div className="grid grid-3"><div className="stat-card"><div className="stat-label">章节</div><div className="stat-value">5</div></div><div className="stat-card"><div className="stat-label">知识点</div><div className="stat-value">64</div></div><div className="stat-card"><div className="stat-label">预计节点</div><div className="stat-value">82</div></div></div></div>
    </Modal>
  </div>;
}

export function GraphEditPage() {
  const cid = useCid(); const { gid = 'G-001' } = useParams(); const user = useSession((s) => s.user); const isStudent = user?.role === 'student';
  const q = useQuery({ queryKey: ['graph', cid, gid], queryFn: () => api.graphs.get(cid, gid) });
  const [form, setForm] = useState<GraphForm>((localStorage.getItem(LAST_FORM) as GraphForm) || 'tree');
  const [version, setVersion] = useState(1);
  const [nodes, setNodes] = useState<GraphNode[]>([]); const [edges, setEdges] = useState<GraphEdge[]>([]);
  const [selected, setSelected] = useState<string | null>(null); const [zoom, setZoom] = useState(1);
  const [name, setName] = useState(''); const [level, setLevel] = useState(3); const [edgeFrom, setEdgeFrom] = useState(''); const [edgeTo, setEdgeTo] = useState(''); const [edgeLabel, setEdgeLabel] = useState('关联');
  const [beautify, setBeautify] = useState('使用警务蓝配色，突出核心节点'); const [showList, setShowList] = useState(false); const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState<any>(null); const [syncResult, setSyncResult] = useState<any>(null);
  const [edgeToDelete, setEdgeToDelete] = useState<GraphEdge | null>(null); const [nodeToDelete, setNodeToDelete] = useState<GraphNode | null>(null); const [blockedRefs, setBlockedRefs] = useState<any[]>([]);
  const { run, busy, error } = useAsyncAction();
  const toast = useToast();
  useEffect(() => { if (q.data) { setNodes(q.data.nodes); setEdges(q.data.edges); setName(q.data.name); setVersion(q.data.version); } }, [q.data]);
  useEffect(() => { localStorage.setItem(LAST_FORM, form); }, [form]);
  const selectedNode = useMemo(() => nodes.find((n) => n.id === selected), [nodes, selected]);
  useEffect(() => { if (selectedNode) { setName(selectedNode.name); setLevel(selectedNode.level); } }, [selectedNode]);

  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  async function save() {
    const r = await run(() => api.graphs.save(cid, gid, { nodes, edges, form, version, name: q.data!.name }), '图谱已保存');
    if (r) { setDirty(false); setVersion((r as any).version); q.refetch(); }
  }
  function updateNode() {
    if (!selected) return;
    setNodes((ns) => ns.map((n) => n.id === selected ? { ...n, name, level } : n)); setDirty(true);
  }
  function addEdge() {
    if (!edgeFrom || !edgeTo || edgeFrom === edgeTo) return;
    if (edges.some((e) => e.sourceId === edgeFrom && e.targetId === edgeTo)) return;
    setEdges((es) => [...es, { id: `GE-NEW-${Date.now()}`, sourceId: edgeFrom, targetId: edgeTo, relationType: 'related', label: edgeLabel || '关联' }]); setDirty(true);
  }
  function requestDeleteNode() {
    if (!selectedNode) return;
    const refs = (q.data!.references ?? []).filter((r: any) => r.nodeId === selectedNode.id);
    if (refs.length) { setBlockedRefs(refs); return; }
    setBlockedRefs([]); setNodeToDelete(selectedNode);
  }
  function confirmDeleteNode() {
    if (!nodeToDelete) return;
    const children = nodes.filter((n) => n.parentId === nodeToDelete.id);
    setNodes((ns) => ns.filter((n) => n.id !== nodeToDelete.id).map((n) => n.parentId === nodeToDelete.id ? { ...n, parentId: nodeToDelete.parentId } : n));
    setEdges((es) => es.filter((e) => e.sourceId !== nodeToDelete.id && e.targetId !== nodeToDelete.id));
    setSelected(null); setNodeToDelete(null); setDirty(true);
    if (children.length) setSyncResult({ notice: `已删除节点，${children.length} 个子节点已迁移到父节点 ${nodeToDelete.parentId ?? '根'}；保存后生效。` });
  }
  function confirmDeleteEdge() {
    if (!edgeToDelete) return;
    setEdges((es) => es.filter((e) => e.id !== edgeToDelete.id)); setEdgeToDelete(null); setDirty(true);
  }
  return <div>
    <PageHeader eyebrow="课程设计 · 知识图谱" title={q.data.name} id={gid} sub={`${nodes.length} 节点 · ${edges.length} 关系 · 最大层级 ${Math.max(0, ...nodes.map((n) => n.level))} · 8 形态共用同一数据`} actions={<><Link className="btn" to={`/c/${cid}/design/graph/${gid}/problem`}>问题图谱</Link><button className="btn" onClick={() => setShowList((v) => !v)}>{showList ? '画布视图' : '列表替代'}</button>{!isStudent && <button className="btn" disabled={busy} onClick={() => run(async () => { const r = await api.graphs.syncPreview(cid, gid); setPreview(r); return r; }, '已生成同步预览')}>跨课程同步</button>}{!isStudent && <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? '保存中…' : '保存图谱'}</button>}{isStudent && <span className="tag">学生只读</span>}</>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    {syncResult?.notice && <div className="notice success" style={{ marginBottom: 12 }}>{syncResult.notice}</div>}
    {blockedRefs.length > 0 && <div className="notice danger" style={{ marginBottom: 12 }}><b>节点被任务点引用，已阻止删除：</b>{blockedRefs.map((r) => r.taskPointId).join('、')}。请先在该任务点解除来源引用，或保留节点。<div className="btn-row" style={{ marginTop: 6 }}>{blockedRefs.slice(0, 3).map((r) => <Link key={r.taskPointId} className="btn btn-sm" to={`/c/${cid}/design/competency/taskpoints/${r.taskPointId}`}>{r.taskPointId}</Link>)}<button className="btn btn-sm" onClick={() => setBlockedRefs([])}>知道了</button></div></div>}
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 330px', alignItems: 'start' }}>
      <div className="stack">
        <Card title="8 种形态" meta="切换不请求新数据、不复制节点；刷新保留最后形态" bodyClass="card-body">
          <div className="row" role="group" aria-label="图谱形态切换">
            {FORMS.map((f) => <button key={f.key} className={cx('btn btn-sm', form === f.key && 'btn-primary')} onClick={() => { setForm(f.key); setDirty(true); }} title={f.note}>{f.name}</button>)}
          </div>
          <div className="caption" style={{ marginTop: 6 }}>{FORMS.find((f) => f.key === form)?.note}（当前节点/关系数不变）</div>
        </Card>
        {showList ? <Card title="节点列表（无障碍替代）"><GraphListTable nodes={nodes} onSelect={(id) => { setSelected(id); setShowList(false); }} /></Card> : <Card title={`${FORMS.find((f) => f.key === form)?.name}视图`} meta={`节点 ${nodes.length} · 关系 ${edges.length}`} bodyClass="card-body" actions={<span className="caption">{isStudent ? '拖拽画布平移 · 点击节点查看' : '拖拽画布平移 · 点击节点编辑'}</span>}>
          <GraphCanvas nodes={nodes} edges={edges} form={form} selectedId={selected} onSelect={setSelected} zoom={zoom} onZoom={setZoom} height={560} />
          <div className="row" style={{ marginTop: 8 }}><span className="caption">图例：</span><span className="tag blue">根节点</span><span className="tag">章节/节</span><span className="tag gray">知识点</span><span className="tag gold">跨链关系</span></div>
        </Card>}
        {!isStudent && <Card title="AI 美化" meta="仅识别配色/节点样式/强调核心三类；不修改节点与关系数量">
          <div className="row"><input className="input" style={{ flex: 1, minWidth: 220 }} value={beautify} onChange={(e) => setBeautify(e.target.value)} aria-label="美化指令" /><button className="btn" disabled={busy} onClick={async () => { const r = await run(async () => { const res = await api.graphs.beautify(cid, gid, beautify); if (res.applied) { setNodes(res.graph.nodes); setVersion(res.graph.version); setDirty(true); } return res; }); if (r) { const fb = beautifyFeedback(r); toast.push(fb.type, fb.text); } }}>应用美化</button></div>
          <div className="row" style={{ marginTop: 8 }}><span className="caption">快捷：</span>{['使用警务蓝配色，突出核心节点','暖色配色，弱化知识点','仅强调核心节点'].map((s) => <button key={s} className="btn btn-sm" onClick={() => setBeautify(s)}>{s.slice(0, 10)}…</button>)}</div>
          <div className="caption" style={{ marginTop: 6 }}>可用配色 ≥3 套；不支持指令会提示“未修改数据”。</div>
        </Card>}
        {preview && !isStudent && <Card title="跨课程同步预览" meta="仅同步知识框架">
          <div className="notice warn">目标：{preview.targetCourseName}（{preview.targetCourseId}）；共 {preview.total} 节点，将新增 {preview.addCount}，冲突 {preview.conflictCount}。</div>
          <div className="btn-row" style={{ marginTop: 10 }}><button className="btn btn-primary" disabled={busy} onClick={() => run(async () => { const r = await api.graphs.sync(cid, gid); setSyncResult(r); return r; }, '同步完成')}>确认同步</button><button className="btn" onClick={() => setPreview(null)}>取消</button></div>
          {syncResult && <div className="notice success" style={{ marginTop: 10 }}>已同步到课程壳：{syncResult.nodeCount} 节点；按名称去重，不删除目标自有节点。</div>}
        </Card>}
      </div>
      <div className="stack">
        {!isStudent && <Card title="节点编辑" meta={selectedNode ? `${selectedNode.id} · ${selectedNode.sourceKpId ?? '无来源知识点'}` : '先点击画布节点'}>
          {!selectedNode ? <StateView kind="empty" title="未选择节点" description="点击画布中的节点开始编辑。" /> : <div className="stack">
            <Field label="名称"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="层级（0–3）"><select className="select" value={level} onChange={(e) => setLevel(Number(e.target.value))}><option value={0}>0 根</option><option value={1}>1 章</option><option value={2}>2 节</option><option value={3}>3 知识点</option></select></Field>
            <div className="btn-row"><button className="btn btn-primary" onClick={updateNode}>应用到画布</button><button className="btn btn-danger" onClick={requestDeleteNode}>删除节点</button></div>
            <div className="caption">删除有子节点时需确认并将子节点迁移到父节点；被任务点引用时阻止删除并列出引用。当前引用：{(q.data.references ?? []).filter((r: any) => r.nodeId === selectedNode.id).length} 个。</div>
            {selectedNode.sourceKpId && <button className="btn" onClick={() => run(async () => { const tp = await api.graphs.taskpointFromNode(cid, gid, selectedNode.id); go(`/c/${cid}/design/competency/taskpoints/${tp.id}`); return tp; }, '已由节点生成任务点')}>由节点生成任务点</button>}
          </div>}
        </Card>}
        {!isStudent && <Card title="关系新增" meta="禁止自环与重复边">
          <div className="stack">
            <Field label="起点"><select className="select" value={edgeFrom} onChange={(e) => setEdgeFrom(e.target.value)}><option value="">请选择</option>{nodes.slice(0, 30).map((n) => <option key={n.id} value={n.id}>{n.id} {n.name.slice(0, 12)}</option>)}</select></Field>
            <Field label="终点"><select className="select" value={edgeTo} onChange={(e) => setEdgeTo(e.target.value)}><option value="">请选择</option>{nodes.slice(0, 30).map((n) => <option key={n.id} value={n.id}>{n.id} {n.name.slice(0, 12)}</option>)}</select></Field>
            <Field label="关系标签"><input className="input" value={edgeLabel} onChange={(e) => setEdgeLabel(e.target.value)} /></Field>
            <button className="btn" onClick={addEdge}>新增关系</button>
          </div>
        </Card>}
        {!isStudent && <Card title="关系列表与删除" meta={`${edges.length} 条；删除需确认`}>
          <div className="stack" style={{ maxHeight: 240, overflowY: 'auto', gap: 4 }}>{edges.slice(0, 40).map((e) => <div key={e.id} className="between" style={{ borderBottom: '1px solid #EDF1F5', padding: '3px 0', fontSize: 12.5 }}><span className="mono">{e.sourceId} → {e.targetId}</span><span className="row" style={{ gap: 4 }}><span className="caption">{e.label}</span><button className="link-btn danger" onClick={() => setEdgeToDelete(e)}>删除</button></span></div>)}</div>
          <div className="caption" style={{ marginTop: 6 }}>仅显示前 40 条；删除后点击“保存图谱”持久化。</div>
        </Card>}
        <Card title="保存与版本">
          <div className="rp-stat"><span>版本</span><b>v{version}</b></div>
          <div className="rp-stat"><span>未保存修改</span><b>{dirty ? '有' : '无'}</b></div>
          <div className="caption" style={{ marginTop: 6 }}>保存使用版本号，冲突返回 STALE_VERSION；保存成功清 dirty。刷新保留形态选择。</div>
          {!isStudent && <div className="btn-row" style={{ marginTop: 10 }}><Link className="btn" to={`/c/${cid}/design/graph`}>返回列表</Link><button className="btn" onClick={() => { setNodes(q.data!.nodes); setEdges(q.data!.edges); setDirty(false); setSelected(null); }}>放弃修改</button></div>}{isStudent && <div className="caption">学生只读：不能编辑节点、关系或保存；可切换 8 形态与查看列表替代。</div>}
        </Card>
      </div>
    </div>
    <ConfirmDialog open={!!nodeToDelete} title={`删除节点 ${nodeToDelete?.id ?? ''}`} impact={<div>将删除节点“{nodeToDelete?.name}”。{nodes.some((n) => n.parentId === nodeToDelete?.id) ? `其 ${nodes.filter((n) => n.parentId === nodeToDelete?.id).length} 个子节点将迁移到父节点 ${nodeToDelete?.parentId ?? '根'}。` : '该节点无子节点。'} 保存图谱后生效。</div>} confirmText="确认删除节点" danger onCancel={() => setNodeToDelete(null)} onConfirm={confirmDeleteNode} />
    <ConfirmDialog open={!!edgeToDelete} title="删除关系" impact={<div>将删除关系 <span className="mono">{edgeToDelete?.sourceId} → {edgeToDelete?.targetId}</span>（{edgeToDelete?.label}）。保存图谱后生效。</div>} confirmText="确认删除关系" danger onCancel={() => setEdgeToDelete(null)} onConfirm={confirmDeleteEdge} />
  </div>;
}

function KnowledgeSearch({ cid, isStudent }: { cid: string; isStudent: boolean }) {
  const [text, setText] = useState(''); const [tag, setTag] = useState(''); const [category, setCategory] = useState('');
  const [editing, setEditing] = useState<any>(null); const [tags, setTags] = useState(''); const [cat, setCat] = useState('');
  const [relations, setRelations] = useState<any>(null);
  const q = useQuery({ queryKey: ['kps', cid, text, tag, category], queryFn: () => api.rules.kps(cid, { q: text || undefined, tag: tag || undefined, category: category || undefined }) });
  const { run, busy } = useAsyncAction();
  async function openRelations(kp: any) { const r = await api.rules.kpRelations(cid, kp.id); setRelations(r); }
  return <Card title="知识点检索" meta="按名称、标签、分类搜索；知识点可跳转微课并查看双向关联">
    <div className="filter-bar" style={{ marginBottom: 8 }}>
      <Field label="名称"><input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="输入知识点名称" /></Field>
      <Field label="标签"><select className="select" value={tag} onChange={(e) => setTag(e.target.value)}><option value="">全部标签</option>{(q.data?.tags ?? []).map((t: string) => <option key={t}>{t}</option>)}</select></Field>
      <Field label="分类"><select className="select" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">全部分类</option>{(q.data?.categories ?? []).map((t: string) => <option key={t}>{t}</option>)}</select></Field>
      <button className="btn" onClick={() => { setText(''); setTag(''); setCategory(''); }}>清除筛选</button>
    </div>
    {q.isLoading ? <Loading /> : q.data?.empty ? <StateView kind="empty" title="没有匹配的知识点" description="调整关键词或清除筛选。" actions={<button className="btn" onClick={() => { setText(''); setTag(''); setCategory(''); }}>清除筛选</button>} /> : <div className="grid grid-3">{q.data?.items?.slice(0, 12).map((kp: any) => <div key={kp.id} className="card card-pad" style={{ boxShadow: 'none' }}>
      <div className="between"><b style={{ fontSize: 13 }}>{kp.name}</b><span className="tag">{kp.category}</span></div>
      <div className="row" style={{ marginTop: 6 }}>{kp.tags.slice(0, 4).map((t: string) => <span key={t} className="tag gray">{t}</span>)}</div>
      <div className="btn-row" style={{ marginTop: 8 }}><Link className="link-btn" to={`/c/${cid}/content/media/microcourse?kp=${kp.id}`}>查看微课</Link><button className="link-btn" onClick={() => openRelations(kp)}>双向关联</button>{!isStudent && <button className="link-btn" onClick={() => { setEditing(kp); setTags(kp.tags.join('，')); setCat(kp.category); }}>编辑标签</button>}</div>
    </div>)}</div>}
    <Modal open={!!editing} title="编辑知识点标签" onClose={() => setEditing(null)} footer={<><button className="btn" onClick={() => setEditing(null)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.rules.updateKp(cid, editing.id, { tags: tags.split(/[，,]/).map((x) => x.trim()).filter(Boolean), category: cat }), '知识点标签已保存'); if (r) { setEditing(null); q.refetch(); } }}>保存</button></>}>
      <div className="stack"><Field label="标签（逗号分隔）"><input className="input" value={tags} onChange={(e) => setTags(e.target.value)} /></Field><Field label="分类"><input className="input" value={cat} onChange={(e) => setCat(e.target.value)} /></Field></div>
    </Modal>
    <Modal open={!!relations} title="知识点双向关联" onClose={() => setRelations(null)} footer={<button className="btn" onClick={() => setRelations(null)}>关闭</button>}>
      {relations && <div className="stack"><div><b>{relations.kp.name}</b><div className="caption">{relations.kp.category} · {relations.kp.tags.join('、')}</div></div><DataTable rows={relations.relations ?? []} rowKey={(r: any) => r.id} columns={[{ key: 'direction', title: '方向', render: (r: any) => r.direction === 'out' ? '本知识点 → 关联' : '关联 → 本知识点' }, { key: 'other', title: '关联知识点', render: (r: any) => r.other?.name ?? '—' }, { key: 'relation', title: '关系' }]} empty={<div className="caption">暂无跨课关联。</div>} /></div>}
    </Modal>
  </Card>;
}

export function ProblemGraphPage() {
  const cid = useCid(); const { gid = 'G-001' } = useParams(); const user = useSession((s) => s.user); const isStudent = user?.role === 'student';
  const q = useQuery({ queryKey: ['problem', cid, gid], queryFn: () => api.graphs.problem(cid, gid) });
  const [core, setCore] = useState(''); const [children, setChildren] = useState<{ question: string; answer: string; orderNo: number }[]>([]);
  const { run, busy } = useAsyncAction();
  useEffect(() => { if (q.data) { setCore(q.data.coreQuestion); setChildren(q.data.children); } }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="课程设计 · 问题图谱" title="问题图谱" id={gid} sub="1 个核心问题 + 5 个子问题 + 5 个标准答案；与主图共享课程上下文，不共享节点 ID。" actions={<Link className="btn" to={`/c/${cid}/design/graph/${gid}`}>返回图谱</Link>} />
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px' }}>
      <Card title="核心问题与子问题" meta="可编辑保存；层级树 + 答案对照">
        <Field label="核心问题"><input className="input" value={core} onChange={(e) => setCore(e.target.value)} readOnly={isStudent} /></Field>
        <div className="stack" style={{ marginTop: 14 }}>{children.map((c, i) => <div key={i} style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: 12, borderLeft: '3px solid var(--color-primary)' }}>
          <div className="between"><b>子问题 {i + 1}</b><span className="tag blue">标准答案</span></div>
          <Field label="子问题"><input className="input" value={c.question} onChange={(e) => setChildren((cs) => cs.map((x, j) => j === i ? { ...x, question: e.target.value } : x))} readOnly={isStudent} /></Field>
          <Field label="标准答案"><textarea className="textarea" value={c.answer} onChange={(e) => setChildren((cs) => cs.map((x, j) => j === i ? { ...x, answer: e.target.value } : x))} readOnly={isStudent} /></Field>
        </div>)}</div>
      </Card>
      <div className="stack">
        <Card title="层级预览">
          <div className="timeline"><div className="timeline-item"><div className="t-head">核心问题</div><div className="t-body">{core}</div></div>{children.map((c, i) => <div className="timeline-item" key={i}><div className="t-head">子问题 {i + 1}</div><div className="t-body">{c.question}</div><div className="tag green" style={{ marginTop: 4 }}>答案已填</div></div>)}</div>
        </Card>
        <Card title="保存">{!isStudent && <button className="btn btn-primary" style={{ width: '100%' }} disabled={busy} onClick={() => run(() => api.graphs.saveProblem(cid, gid, { coreQuestion: core, children }), '问题图谱已保存')}>{busy ? '保存中…' : '保存问题图谱'}</button>}<div className="caption" style={{ marginTop: 8 }}>{isStudent ? '学生只读；固定 5 个子问题。' : '固定 5 个子问题；保存校验数量与空值。'}</div></Card>
      </div>
    </div>
  </div>;
}
