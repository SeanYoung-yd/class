import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, InfoNote, Field, StatCard, Modal, DataTable, StatusTag, Toggle, cx, ConfirmDialog } from '@/components/ui';
import { useAsyncAction, useCid } from '../common';
import { CourseExhibition, exhibitionKey } from './ExhibitionPages';
import { loadEditor, readEditor } from '@/renderers/three/editorStorage';
import { INITIAL_LAYOUT } from '@/renderers/three/ExhibitionViewer';

export function PortalPage() {
  const cid = useCid(); const user = useSession((s) => s.user); const isStudent = user?.role === 'student';
  const q = useQuery({ queryKey: ['portal', cid], queryFn: () => api.portal.get(cid) });
  const layout = useQuery({ queryKey: ['exhibition-layout', cid], queryFn: () => loadEditor(cid, exhibitionKey(cid), INITIAL_LAYOUT) });
  const { run, busy } = useAsyncAction();
  const [intro, setIntro] = useState('');
  useEffect(() => { if (q.data) setIntro(q.data.intro); }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data;
  const exhibition = layout.data ?? readEditor(exhibitionKey(cid), INITIAL_LAYOUT);
  const exhibitionHref = `/c/${cid}/design/portal/exhibition`;
  const showExhibition = !isStudent || (d.published && d.embedded && exhibition.deployed);
  return <div className="stack">
    <PageHeader title="课程门户与虚拟展厅" actions={<>
      {!isStudent && <Link className="btn" to={`/c/${cid}/design/portal/boards`}>展板管理</Link>}
      {showExhibition && <Link className="btn btn-primary" to={exhibitionHref}>进入虚拟展厅</Link>}
    </>} />
    <Card title={d.course.name} meta={`${d.course.college} · ${d.course.term}`}>
      <p style={{ lineHeight: 1.8 }}>{d.intro}</p>
    </Card>
    {showExhibition && <Card title={exhibition.title} meta={`${exhibition.template} · ${d.boards} 块展板`}>
      <div className="btn-row"><Link className="btn btn-primary" to={exhibitionHref}>进入展厅</Link><Link className="btn" to={`/m/exhibition/${cid}`}>移动布局</Link></div>
    </Card>}
    {!isStudent && <Card title="门户编辑">
      <Field label="课程简介"><textarea className="textarea" style={{ minHeight: 140 }} value={intro} onChange={(e) => setIntro(e.target.value)} maxLength={1200} /></Field>
      <div className="form-actions" style={{ marginTop: 12 }}><span className="caption">{Array.from(intro).length} / 1200 字</span><button className="btn btn-primary" disabled={busy} onClick={() => run(() => api.portal.save(cid, { intro, published: d.published, images: d.images, promo: d.promo, embedded: d.embedded }), '已保存')}>保存门户</button></div>
    </Card>}
  </div>;
}

export function ExhibitionPage() { return <CourseExhibition />; }

export function MobileExhibitionPage() { return <CourseExhibition compact />; }

export function BoardsPage() {
  const cid = useCid();
  const q = useQuery({ queryKey: ['boards', cid], queryFn: () => api.exhibition.boards(cid, { pageSize: 100 }) });
  const { run, busy } = useAsyncAction();
  const [modal, setModal] = useState<any>(null); const [deleting, setDeleting] = useState<any>(null);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const rows = q.data.items;
  return <div>
    <PageHeader eyebrow="课程门户 · 展板管理" title="展板管理" sub="40 块展板：4 块路径 + 36 块自由；路径排序、旁白与文字完整度可见。" actions={<button className="btn btn-primary" onClick={() => setModal({ title: '', brief: '', narration: '', zone: '自由展区', pathOrder: null })}>新建展板</button>} />
    <div className="grid grid-4" style={{ marginBottom: 12 }}><StatCard label="展板" value={rows.length} unit="块" /><StatCard label="路径展板" value={rows.filter((b: any) => b.pathOrder != null).length} unit="块" /><StatCard label="自由展区" value={rows.filter((b: any) => b.pathOrder == null).length} unit="块" /><StatCard label="缺失旁白" value={rows.filter((b: any) => !b.narration).length} unit="块" /></div>
    <DataTable rows={rows} rowKey={(r) => r.id} columns={[
      { key: 'id', title: '编号', render: (r: any) => <span className="mono">{r.id}</span> },
      { key: 'title', title: '标题' },
      { key: 'zone', title: '展区' },
      { key: 'pathOrder', title: '导览序号', render: (r: any) => r.pathOrder != null ? <span className="tag gold">导览 {r.pathOrder}</span> : <span className="caption">自由</span> },
      { key: 'narration', title: '旁白', render: (r: any) => r.narration ? <span className="tag green">完整</span> : <span className="tag orange">缺失</span> },
      { key: 'status', title: '状态', render: (r: any) => <StatusTag status={r.status} /> },
      { key: 'actions', title: '操作', render: (r: any) => <div className="row" style={{ gap: 6 }}><button className="link-btn" onClick={() => setModal(r)}>编辑</button><button className="link-btn danger" onClick={() => setDeleting(r)}>删除</button></div> }
    ]} />
    <Modal open={!!modal} title={modal?.id ? '编辑展板' : '新建展板'} onClose={() => setModal(null)} footer={<><button className="btn" onClick={() => setModal(null)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => { const payload = { title: modal.title, brief: modal.brief, narration: modal.narration, zone: modal.zone, pathOrder: modal.pathOrder === '' ? null : modal.pathOrder, status: '已发布' }; const r = modal.id ? await run(() => api.exhibition.updateBoard(cid, modal.id, payload), '已保存') : await run(() => api.exhibition.createBoard(cid, payload), '展板已创建'); if (r) { setModal(null); q.refetch(); } }}>{busy ? '保存中…' : '保存'}</button></>}>
      <div className="stack"><Field label="标题"><input className="input" value={modal?.title ?? ''} onChange={(e) => setModal((m: any) => ({ ...m, title: e.target.value }))} /></Field><Field label="展区"><input className="input" value={modal?.zone ?? ''} onChange={(e) => setModal((m: any) => ({ ...m, zone: e.target.value }))} /></Field><Field label="路径序号（1–4，留空为自由展区）"><input className="input" type="number" value={modal?.pathOrder ?? ''} onChange={(e) => setModal((m: any) => ({ ...m, pathOrder: e.target.value === '' ? null : Number(e.target.value) }))} /></Field><Field label="简介"><textarea className="textarea" value={modal?.brief ?? ''} onChange={(e) => setModal((m: any) => ({ ...m, brief: e.target.value }))} /></Field><Field label="旁白文字稿"><textarea className="textarea" value={modal?.narration ?? ''} onChange={(e) => setModal((m: any) => ({ ...m, narration: e.target.value }))} /></Field></div>
    </Modal>
    <ConfirmDialog open={!!deleting} title="删除展板" danger confirmText="删除展板" impact={<div>将删除展板 <b>{deleting?.id} {deleting?.title}</b>，展板总数与路径/自由统计同步减少；删除后不可恢复。</div>} onCancel={() => setDeleting(null)} onConfirm={async () => { await run(() => api.exhibition.deleteBoard(cid, deleting.id), '展板已删除'); setDeleting(null); q.refetch(); }} busy={busy} />
  </div>;
}

export function BenchmarkPage() {
  const cid = useCid();
  const q = useQuery({ queryKey: ['benchmarks', cid], queryFn: () => api.benchmarks.list(cid) });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  return <div><PageHeader eyebrow="课程门户 · 对标" title="对标课程清单" sub="5 门课程 × 内容/资源/教学/技术四维；公开资料对标，不构成院校评价。" />
    <Card title="对标矩阵"><DataTable rows={q.data ?? []} rowKey={(r) => r.id} columns={[
      { key: 'name', title: '课程' }, { key: 'school', title: '院校' },
      { key: 'content', title: '内容', kind: 'number', render: (r: any) => r.dimensions.content },
      { key: 'resource', title: '资源', kind: 'number', render: (r: any) => r.dimensions.resource },
      { key: 'teaching', title: '教学', kind: 'number', render: (r: any) => r.dimensions.teaching },
      { key: 'technology', title: '技术', kind: 'number', render: (r: any) => r.dimensions.technology },
      { key: 'source', title: '来源' }, { key: 'note', title: '说明' }
    ]} /><div className="caption" style={{ marginTop: 8 }}>对标数据为只读课程资料，不表示已达成的结论。</div></Card>
  </div>;
}
