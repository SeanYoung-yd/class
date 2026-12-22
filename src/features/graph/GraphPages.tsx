import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { request } from '@/api/client';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, AiBadge, ReviewBadge, Modal, Field, InfoNote, DataTable, ConfirmDialog, cx, useToast } from '@/components/ui';
import { GraphCanvas, GraphListTable, FORMS, RELATION_STYLES } from '@/renderers/GraphCanvas';
import { taskPointTypeLabel, graphFormLabel } from '@/data/labels';
import { useAsyncAction, useCid, go } from '../common';
import { KNOWLEDGE_RELATION_LABELS } from '@/domain/knowledgeRelations';
import { CATEGORY_COLORS, KnowledgeSearch, KnowledgeRelationDialog, microcoursePath } from './KnowledgeSearch';
import { beautifyFeedback } from './beautify';
import type { GraphForm, GraphNode, GraphEdge, Graph, Chapter, KnowledgePoint } from '@/types/domain';
import '../media/courseContent.css';

const CHAPTERS = (cid: string) => request<(Chapter & { knowledgeCount: number })[]>('GET', `/courses/${cid}/graph-chapters`);
const LAST_FORM = 'educourse.ui.graph.form';

export function GraphListPage() {
  const cid = useCid(); const user = useSession((s) => s.user); const isStudent = user?.role === 'student'; const isShell = cid === 'COURSE-CSI-SHELL';
  const q = useQuery({ queryKey: ['graphs', cid], queryFn: () => api.graphs.list(cid) });
  const { run, busy, error } = useAsyncAction();
  const [modal, setModal] = useState<'ai' | 'import' | 'chapters' | null>(null);
  const [json, setJson] = useState('');
  const [notice, setNotice] = useState('');
  const [chapterId, setChapterId] = useState('');
  const chapters = useQuery({ queryKey: ['graph-chapters', cid], queryFn: () => CHAPTERS(cid), enabled: !isStudent && !isShell });
  const chapterOptions = <Field label="来源章节"><select className="select" value={chapterId} onChange={(e) => setChapterId(e.target.value)}><option value="">全部章节</option>{chapters.data?.map((chapter) => <option value={chapter.id} key={chapter.id}>{chapter.level === 2 ? '　' : ''}{chapter.name}（{chapter.knowledgeCount} 个知识点）</option>)}</select></Field>;
  async function generate(kind: 'ai' | 'import' | 'chapters') {
    const body = kind === 'ai' ? { source: 'ai', name: 'AI 生成知识图谱' } : { source: 'import', name: '导入图谱' };
    const r = kind === 'ai' ? await run(() => api.graphs.generate(cid, { ...body, chapterId }), '图谱已生成') : kind === 'import' ? await run(() => api.graphs.import(cid, { json }), '导入完成') : await run(() => request<{ graph: Graph }>('POST', `/courses/${cid}/graphs/from-chapters`, { chapterId }), '章节转化完成');
    if (r) { setModal(null); q.refetch(); setNotice((r as any).notice ?? '创建成功'); go(`/c/${cid}/design/graph/${(r as any).graph.id}`); }
  }
  return <div>
    <PageHeader eyebrow="课程设计" title="知识图谱" sub="从图谱浏览课程结构，或按名称、标签和分类查找知识点。" actions={isStudent || isShell ? <span className="tag">只读</span> : <><button className="btn" onClick={() => setModal('import')}>导入</button><button className="btn" onClick={() => setModal('chapters')}>从章节生成图谱</button><button className="btn btn-primary" onClick={() => setModal('ai')}>新建 AI 图谱</button></>} />
    {notice && <div className="notice success" style={{ marginBottom: 12 }}>{notice}</div>}
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    {q.isLoading ? <Loading /> : q.isError ? <StateView kind="error" /> : !!q.data?.length && <div className="stack graph-catalog">
      {q.data.map((g) => <article key={g.id} className="card graph-summary">
        <div className="graph-summary-content">
          <h2>{g.name}</h2>
          <div className="row graph-summary-meta">
            {g.aiGenerated && <AiBadge source="cached" />}
            {(!g.aiGenerated || g.source !== 'ai') && <span className="tag blue">{g.source === 'ai' ? 'AI 生成' : g.source === 'import' ? '导入' : g.source === 'chapters' ? '章节转化' : '同步'}</span>}
            {g.aiGenerated && <ReviewBadge status={g.reviewStatus ?? 'pending'} />}
            <span className="caption mono">{g.id}</span>
            {g.updatedAt && <time className="caption" dateTime={g.updatedAt}>{g.updatedAt.slice(0, 10)}</time>}
          </div>
          <div className="btn-row graph-summary-actions"><Link className="btn btn-primary" to={`/c/${cid}/design/graph/${g.id}`}>打开图谱</Link><Link className="btn" to={`/c/${cid}/design/graph/${g.id}/problem`}>问题图谱</Link></div>
        </div>
        <dl className="graph-summary-metrics">
          <div><dt>节点</dt><dd>{g.nodeCount}</dd></div>
          <div>
            <dt>关系总数</dt><dd>
              <span>{g.totalEdgeCount ?? g.edgeCount}</span>
              {!!g.knowledgeEdgeCount && <div className="caption" style={{ fontWeight: 400 }}>基础 {g.baseEdgeCount} · 知识点关联 {g.knowledgeEdgeCount}</div>}
            </dd>
          </div>
          <div><dt>层级</dt><dd>{g.maxLevel}</dd></div>
          <div><dt>形态</dt><dd>{graphFormLabel(g.form)}</dd></div>
        </dl>
      </article>)}
    </div>}
    <KnowledgeSearch key={cid} cid={cid} canEdit={user?.role === 'teacher' || user?.role === 'maintenance'} />
    <Modal open={modal === 'ai'} title="AI 生成知识图谱" onClose={() => setModal(null)} footer={<><button className="btn" onClick={() => setModal(null)}>取消</button><button className="btn btn-primary" onClick={() => generate('ai')} disabled={busy}>{busy ? '生成中…' : '生成图谱'}</button></>}>
      <div className="stack"><InfoNote>生成内容带“AI 生成/待审核”标识，审核前不发布到学生端。</InfoNote>{chapterOptions}<Field label="图谱名称"><input className="input" value="AI 生成知识图谱" readOnly /></Field></div>
    </Modal>
    <Modal open={modal === 'import'} title="导入图谱（JSON）" onClose={() => setModal(null)} footer={<><button className="btn" onClick={() => setModal(null)}>取消</button><button className="btn btn-primary" onClick={() => generate('import')} disabled={busy}>{busy ? '导入中…' : '校验并导入'}</button></>}>
      <div className="stack"><InfoNote>支持 JSON 导入；失败整批不写入，并给出行级错误提示。留空则使用导入模板。</InfoNote><textarea className="textarea" style={{ minHeight: 200 }} value={json} onChange={(e) => setJson(e.target.value)} placeholder="粘贴包含节点与关系的 JSON 数据；留空时使用导入模板" /></div>
    </Modal>
    <Modal open={modal === 'chapters'} title="由章节一键转化" onClose={() => setModal(null)} footer={<><button className="btn" onClick={() => setModal(null)}>取消</button><button className="btn btn-primary" onClick={() => generate('chapters')} disabled={busy}>{busy ? '转化中…' : '开始转化'}</button></>}>
      <div className="stack">{chapterOptions}<div className="caption">每个知识点生成一个节点，并保留其关联资源。</div></div>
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
  const [editing, setEditing] = useState(false);
  const [colorCategory, setColorCategory] = useState(false);
  const [relationPoint, setRelationPoint] = useState<KnowledgePoint | null>(null);
  const [edgeKind, setEdgeKind] = useState('关联');
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncMode, setSyncMode] = useState('全量');
  const [syncIds, setSyncIds] = useState<string[]>([]);
  const [preview, setPreview] = useState<any>(null); const [syncResult, setSyncResult] = useState<any>(null);
  const [edgeToDelete, setEdgeToDelete] = useState<GraphEdge | null>(null); const [nodeToDelete, setNodeToDelete] = useState<GraphNode | null>(null); const [blockedRefs, setBlockedRefs] = useState<any[]>([]);
  const { run, busy, error } = useAsyncAction();
  const toast = useToast();
  const graphNodes = q.data?.nodes, graphEdges = q.data?.edges, graphName = q.data?.name, graphVersion = q.data?.version;
  useEffect(() => {
    if (graphNodes && graphEdges && graphVersion != null) {
      setNodes(graphNodes);
      setEdges(graphEdges);
      setName(graphName ?? '');
      setVersion(graphVersion);
    }
  }, [graphNodes, graphEdges, graphName, graphVersion]);
  useEffect(() => { localStorage.setItem(LAST_FORM, form); }, [form]);
  const data = useQuery({ queryKey: ['graph-kps', cid], queryFn: () => api.rules.kps(cid, { allCourses: true }) });
  const displayNodes = useMemo(() => {
    if (!colorCategory) return nodes;
    const categories = new Map<string, string>((data.data?.items ?? []).map((kp: KnowledgePoint) => [kp.id, kp.category]));
    return nodes.map((node) => ({ ...node, style: { ...node.style, fill: CATEGORY_COLORS[categories.get(node.sourceKpId ?? '') ?? ''] ?? node.style?.fill } }));
  }, [nodes, data.data, colorCategory]);
  const selectedNode = useMemo(() => nodes.find((n) => n.id === selected), [nodes, selected]);
  const selectedPoint = (data.data?.items as KnowledgePoint[] | undefined)?.find((point) => point.id === selectedNode?.sourceKpId);
  const displayEdges = useMemo(() => {
    const nodeIds = new Set(nodes.map((node) => node.id));
    return [...edges, ...(q.data?.knowledgeEdges ?? []).filter((edge) => nodeIds.has(edge.sourceId) && nodeIds.has(edge.targetId))];
  }, [edges, nodes, q.data?.knowledgeEdges]);
  const knowledgeEdgeCount = displayEdges.length - edges.length;
  useEffect(() => { if (selectedNode) { setName(selectedNode.name); setLevel(selectedNode.level); } }, [selectedNode]);

  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  async function save(publish = false) {
    const r = await run(() => api.graphs.save(cid, gid, { nodes, edges, form, version, name: q.data!.name, publish }), '图谱已保存');
    if (r) { setDirty(false); setVersion((r as any).version); q.refetch(); }
  }
  function updateNode() {
    if (!selected) return;
    setNodes((ns) => ns.map((n) => n.id === selected ? { ...n, name, level } : n)); setDirty(true);
  }
  function addEdge() {
    if (!edgeFrom || !edgeTo || edgeFrom === edgeTo || edgeKind === '自定义' && !edgeLabel.trim()) return;
    if (edges.some((e) => e.sourceId === edgeFrom && e.targetId === edgeTo)) return;
    setEdges((es) => [...es, { id: `GE-NEW-${Date.now()}`, sourceId: edgeFrom, targetId: edgeTo, relationType: ({ 前置: 'prerequisite', 后置: 'successor', 关联: 'related', 自定义: 'custom' } as Record<string, string>)[edgeKind], label: edgeKind === '自定义' ? edgeLabel.trim() : edgeKind }]); setDirty(true);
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
    <PageHeader eyebrow="课程设计 · 知识图谱" title={q.data.name} id={gid} sub={`${nodes.length} 节点 · ${displayEdges.length} 关系 · 最大层级 ${Math.max(0, ...nodes.map((n) => n.level))} · 8 形态共用同一数据`} actions={<><Link className="btn" to={`/c/${cid}/design/graph/${gid}/problem`}>问题图谱</Link><button className="btn" onClick={() => setShowList((v) => !v)}>{showList ? '画布视图' : '列表替代'}</button>{!isStudent && <button className="btn" disabled={busy} onClick={() => { setSyncOpen(true); setPreview(null); }}>跨课程同步</button>}{!isStudent && <button className="btn btn-primary" onClick={() => save()} disabled={busy}>{busy ? '保存中…' : '保存图谱'}</button>}{isStudent && <span className="tag">只读</span>}{!isStudent && <button className="btn" onClick={() => setEditing((value) => !value)}>{editing ? '收起编辑' : '编辑节点与关系'}</button>}{!isStudent && q.data.reviewStatus === 'pending' && <button className="btn" onClick={() => save(true)} disabled={busy}>审核并发布</button>}</>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    {syncResult?.notice && <div className="notice success" style={{ marginBottom: 12 }}>{syncResult.notice}</div>}
    {blockedRefs.length > 0 && <div className="notice danger" style={{ marginBottom: 12 }}><b>节点被任务点引用，已阻止删除：</b>{blockedRefs.map((r) => r.taskPointId).join('、')}。请先在该任务点解除来源引用，或保留节点。<div className="btn-row" style={{ marginTop: 6 }}>{blockedRefs.slice(0, 3).map((r) => <Link key={r.taskPointId} className="btn btn-sm" to={`/c/${cid}/design/competency/taskpoints/${r.taskPointId}`}>{r.taskPointId}</Link>)}<button className="btn btn-sm" onClick={() => setBlockedRefs([])}>知道了</button></div></div>}
    <div className={cx('grid graph-workspace', editing && 'graph-workspace-editing')}>
      <div className="stack">
        <Card title={showList ? '节点列表（无障碍替代）' : `${FORMS.find((f) => f.key === form)?.name}视图`} meta={`节点 ${nodes.length} · 关系 ${displayEdges.length}${knowledgeEdgeCount ? `（基础 ${edges.length} · 知识点关联 ${knowledgeEdgeCount}）` : ''}`} className="graph-view-card">
          <div className="graph-view-toolbar">
            <div className="btn-row" role="group" aria-label="图谱形态切换">
              {FORMS.map((f) => <button key={f.key} type="button" className={cx('btn btn-sm', form === f.key && 'btn-primary')} aria-pressed={form === f.key} onClick={() => { setForm(f.key); setDirty(true); }} title={f.note}>{f.name}</button>)}
            </div>
            <label className="check"><input type="checkbox" checked={colorCategory} onChange={(e) => setColorCategory(e.target.checked)} />按分类着色</label>
            <p className="caption">{FORMS.find((f) => f.key === form)?.note}{!showList && (isStudent ? ' · 拖拽平移 · 点击节点查看' : ' · 拖拽平移 · 点击选择节点')}</p>
          </div>
          {showList ? <GraphListTable nodes={nodes} onSelect={(id) => { setSelected(id); setShowList(false); }} /> : <>
            <GraphCanvas nodes={displayNodes} edges={displayEdges} form={form} selectedId={selected} onSelect={setSelected} zoom={zoom} onZoom={setZoom} height={560} />
            <div className="row graph-legend"><span className="caption">图例</span><span className="tag blue">根节点</span><span className="tag">章节/节</span><span className="tag gray">知识点</span>{Object.entries(KNOWLEDGE_RELATION_LABELS).map(([type, label]) => <span className="tag" key={type} style={{ color: RELATION_STYLES[type].color, borderColor: RELATION_STYLES[type].color }}>{label}{RELATION_STYLES[type].directed && ' →'}</span>)}{colorCategory && Object.entries(CATEGORY_COLORS).map(([category, color]) => <span className="tag" key={category} style={{ color, borderColor: color }}>{category}</span>)}</div>
          </>}
          {selectedPoint && <div className="between"><b>{selectedPoint.name}</b><div className="btn-row">
            <Link className="btn btn-sm" to={microcoursePath(selectedPoint, selectedPoint.courseId === cid ? gid : undefined)}>查看微课</Link>
            <button className="btn btn-sm" onClick={() => setRelationPoint(selectedPoint)}>双向关联</button>
          </div></div>}
        </Card>
        {!isStudent && <Card title="AI 美化" meta="仅识别配色/节点样式/强调核心三类；不修改节点与关系数量">
          <div className="row"><input className="input" style={{ flex: 1, minWidth: 220 }} value={beautify} onChange={(e) => setBeautify(e.target.value)} aria-label="美化指令" /><button className="btn" disabled={busy} onClick={async () => { const r = await run(async () => { const res = await api.graphs.beautify(cid, gid, beautify); if (res.applied) { setNodes(res.graph.nodes); setVersion(res.graph.version); setDirty(true); } return res; }); if (r) { const fb = beautifyFeedback(r); toast.push(fb.type, fb.text); } }}>应用美化</button></div>
          <div className="row" style={{ marginTop: 8 }}><span className="caption">快捷：</span>{['使用警务蓝配色，突出核心节点','暖色配色，弱化知识点','仅强调核心节点'].map((s) => <button key={s} className="btn btn-sm" onClick={() => setBeautify(s)}>{s.slice(0, 10)}…</button>)}</div>
          <div className="caption" style={{ marginTop: 6 }}>可用配色 ≥3 套；不支持指令会提示“未修改数据”。</div>
        </Card>}
      </div>
      {editing && !isStudent && <div className="stack">
        <Card title="节点编辑" meta={selectedNode ? `${selectedNode.id} · ${selectedNode.sourceKpId ?? '无来源知识点'}` : '先点击画布节点'}>
          {!selectedNode ? <StateView kind="empty" title="未选择节点" description="点击画布中的节点开始编辑。" /> : <div className="stack">
            <Field label="名称"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="层级（0–3）"><select className="select" value={level} onChange={(e) => setLevel(Number(e.target.value))}><option value={0}>0 根</option><option value={1}>1 章</option><option value={2}>2 节</option><option value={3}>3 知识点</option></select></Field>
            <div className="btn-row"><button className="btn btn-primary" onClick={updateNode}>应用到画布</button><button className="btn btn-danger" onClick={requestDeleteNode}>删除节点</button></div>
            <div className="caption">删除有子节点时需确认并将子节点迁移到父节点；被任务点引用时阻止删除并列出引用。当前引用：{(q.data.references ?? []).filter((r: any) => r.nodeId === selectedNode.id).length} 个。</div>
            {selectedNode.sourceKpId && <button className="btn" onClick={() => run(async () => { const tp = await api.graphs.taskpointFromNode(cid, gid, selectedNode.id); go(`/c/${cid}/design/competency/taskpoints/${tp.id}`); return tp; }, '已由节点生成任务点')}>由节点生成任务点</button>}
          </div>}
        </Card>
        {!isStudent && <Card title="新增基础关系" meta="禁止自环与重复边">
          <div className="stack">
            <Field label="起点"><select className="select" value={edgeFrom} onChange={(e) => setEdgeFrom(e.target.value)}><option value="">请选择</option>{nodes.map((n) => <option key={n.id} value={n.id}>{n.id} {n.name.slice(0, 12)}</option>)}</select></Field>
            <Field label="终点"><select className="select" value={edgeTo} onChange={(e) => setEdgeTo(e.target.value)}><option value="">请选择</option>{nodes.map((n) => <option key={n.id} value={n.id}>{n.id} {n.name.slice(0, 12)}</option>)}</select></Field>
            <Field label="关系类型"><select className="select" value={edgeKind} onChange={(e) => setEdgeKind(e.target.value)}>{['前置', '后置', '关联', '自定义'].map((label) => <option key={label}>{label}</option>)}</select></Field>{edgeKind === '自定义' && <Field label="自定义关系名称"><input className="input" value={edgeLabel} onChange={(e) => setEdgeLabel(e.target.value)} /></Field>}
            <button className="btn" onClick={addEdge}>新增关系</button>
          </div>
        </Card>}
        {!isStudent && <Card title="基础关系列表与删除" meta={`${edges.length} 条；删除需确认`}>
          <div className="stack" style={{ maxHeight: 240, overflowY: 'auto', gap: 4 }}>{edges.map((e) => <div key={e.id} className="between" style={{ borderBottom: '1px solid #EDF1F5', padding: '3px 0', fontSize: 12.5 }}><span className="mono">{e.sourceId} → {e.targetId}</span><span className="row" style={{ gap: 4 }}><span className="caption">{e.label}</span><button className="link-btn danger" onClick={() => setEdgeToDelete(e)}>删除</button></span></div>)}</div>
          <div className="caption" style={{ marginTop: 6 }}>删除后点击“保存图谱”持久化。</div>
        </Card>}
        <Card title="保存与版本">
          <div className="rp-stat"><span>版本</span><b>v{version}</b></div>
          <div className="rp-stat"><span>未保存修改</span><b>{dirty ? '有' : '无'}</b></div>
          <div className="caption" style={{ marginTop: 6 }}>保存时校验版本号；如遇版本冲突会提示重新加载，保存成功后清除未保存标记。刷新保留形态选择。</div>
          {!isStudent && <div className="btn-row" style={{ marginTop: 10 }}><Link className="btn" to={`/c/${cid}/design/graph`}>返回列表</Link><button className="btn" onClick={() => { setNodes(q.data!.nodes); setEdges(q.data!.edges); setDirty(false); setSelected(null); }}>放弃修改</button></div>}{isStudent && <div className="caption">学生只读：不能编辑节点、关系或保存；可切换 8 形态与查看列表替代。</div>}
        </Card>
      </div>}
    </div>
    {!isStudent && <Modal open={syncOpen} title="跨课程同步" onClose={() => setSyncOpen(false)} footer={<><button className="btn" onClick={() => setSyncOpen(false)}>取消</button><button className="btn" disabled={busy || syncMode === '部分' && !syncIds.length} onClick={async () => { const response = await run(() => request<any>('POST', `/courses/${cid}/graphs/${gid}/sync/preview`, syncMode === '部分' ? { nodeIds: syncIds } : {})); if (response) setPreview(response); }}>预览</button><button className="btn btn-primary" disabled={busy || !preview} onClick={async () => { const response = await run(() => request<any>('POST', `/courses/${cid}/graphs/${gid}/sync`, syncMode === '部分' ? { nodeIds: syncIds } : {})); if (response) { setSyncResult(response); setSyncOpen(false); } }}>确认同步</button></>}>
      <div className="stack"><Field label="同步范围"><select className="select" value={syncMode} onChange={(e) => { setSyncMode(e.target.value); setPreview(null); }}><option>全量</option><option>部分</option></select></Field>
        {syncMode === '部分' && <div className="stack" style={{ maxHeight: 240, overflowY: 'auto' }}>{q.data.nodes.map((node) => <label className="check" key={node.id}><input type="checkbox" checked={syncIds.includes(node.id)} onChange={(e) => { setSyncIds((ids) => e.target.checked ? [...ids, node.id] : ids.filter((id) => id !== node.id)); setPreview(null); }} />{node.name}</label>)}</div>}
        {preview && <div className="notice">目标课程 {preview.targetCourseName}，共选中 {preview.total} 个节点，新增 {preview.addCount} 个，冲突 {preview.conflictCount} 个。</div>}
      </div>
    </Modal>}
    {relationPoint && <KnowledgeRelationDialog key={relationPoint.id} point={relationPoint} canEdit={!isStudent} onClose={() => setRelationPoint(null)} />}
    <ConfirmDialog open={!!nodeToDelete} title={`删除节点 ${nodeToDelete?.id ?? ''}`} impact={<div>将删除节点“{nodeToDelete?.name}”。{nodes.some((n) => n.parentId === nodeToDelete?.id) ? `其 ${nodes.filter((n) => n.parentId === nodeToDelete?.id).length} 个子节点将迁移到父节点 ${nodeToDelete?.parentId ?? '根'}。` : '该节点无子节点。'} 保存图谱后生效。</div>} confirmText="确认删除节点" danger onCancel={() => setNodeToDelete(null)} onConfirm={confirmDeleteNode} />
    <ConfirmDialog open={!!edgeToDelete} title="删除关系" impact={<div>将删除关系 <span className="mono">{edgeToDelete?.sourceId} → {edgeToDelete?.targetId}</span>（{edgeToDelete?.label}）。保存图谱后生效。</div>} confirmText="确认删除关系" danger onCancel={() => setEdgeToDelete(null)} onConfirm={confirmDeleteEdge} />
  </div>;
}

export { ProblemGraphPage } from './ProblemGraphPage';
