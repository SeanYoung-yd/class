import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, InfoNote, Field, StatCard, Modal, DataTable, StatusTag, Toggle, cx, ConfirmDialog } from '@/components/ui';
import { useAsyncAction, useCid } from '../common';
import { CourseExhibition, exhibitionKey } from './ExhibitionPages';
import { loadEditor, readEditor, safeMediaUrl } from '@/renderers/three/editorStorage';
import { INITIAL_LAYOUT } from '@/renderers/three/ExhibitionViewer';
import { portalMaterialKey } from '@/domain/portalMaterials';
import { getMedia, putMedia } from '@/lib/mediaStore';

type PortalMaterials = Awaited<ReturnType<typeof api.portal.materialsDraft>>;

function usePortalMedia(value: string, preview?: Blob) {
  const [loaded, setLoaded] = useState<{ value: string; preview?: Blob; url: string }>();
  const stored = value?.startsWith('portal/');
  useEffect(() => {
    if (!preview && !stored) return;
    let active = true;
    let url = '';
    void (preview ? Promise.resolve(preview) : getMedia(value)).then((blob) => {
      if (!active || !blob) return;
      url = URL.createObjectURL(blob);
      setLoaded({ value, preview, url });
    });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [value, preview, stored]);
  return preview || stored ? (loaded?.value === value && loaded.preview === preview ? loaded.url : '') : safeMediaUrl(value);
}

function PortalMedia({ coverImage, promo, name, preview }: Pick<PortalMaterials, 'coverImage' | 'promo'> & { name: string; preview?: { cover: Blob; promo: Blob } }) {
  const coverUrl = usePortalMedia(coverImage, preview?.cover);
  const promoUrl = usePortalMedia(promo, preview?.promo);
  if (!coverUrl && !promoUrl) return null;
  return <div className="grid grid-2">
    {coverUrl && <div className="stack">
      <b>课程封面</b>
      <img src={coverUrl} alt={`${name}课程封面`} style={{ width: '100%', aspectRatio: '16 / 9', objectFit: 'contain', borderRadius: 8 }} />
    </div>}
    {promoUrl && <div className="stack">
      <b>课程片花</b>
      <video key={promoUrl} src={promoUrl} poster={coverUrl || undefined} controls playsInline preload="metadata" aria-label={`${name}课程片花`} style={{ width: '100%', aspectRatio: '16 / 9', background: '#101820', borderRadius: 8 }} />
    </div>}
  </div>;
}

function PortalEditor({ cid, materials, courseName }: { cid: string; materials: PortalMaterials; courseName: string }) {
  const queryClient = useQueryClient();
  const { run, busy, error } = useAsyncAction();
  const [draft, setDraft] = useState<Partial<PortalMaterials>>({});
  const [source, setSource] = useState<'template' | 'ai' | null>(null);
  const [generated, setGenerated] = useState<{ id: string; cover: Blob; promo: Blob }>();
  const preview = { ...materials, ...draft };
  function discard() {
    setDraft({}); setGenerated(undefined); setSource(null);
  }
  async function generate() {
    const result = await run(async () => {
      const plan = await api.portal.aiDraft(cid);
      const { renderPortalMaterials } = await import('./renderPortalMaterials');
      return { plan, media: await renderPortalMaterials(courseName, plan) };
    });
    if (result) {
      setDraft({ intro: result.plan.intro });
      setGenerated({ id: crypto.randomUUID(), ...result.media });
      setSource('ai');
    }
  }
  async function save() {
    const result = await run(async () => {
      if (!generated) return api.portal.save(cid, draft);
      const coverImage = portalMaterialKey(cid, generated.id, 'cover');
      const promo = portalMaterialKey(cid, generated.id, 'promo');
      const uploaded = await Promise.all([putMedia(coverImage, generated.cover), putMedia(promo, generated.promo)]);
      if (!uploaded.every((asset) => asset.persisted)) throw new Error('素材尚未完整保存，请重试。');
      return api.portal.save(cid, { ...draft, coverImage, promo, images: 1 });
    }, '课程门户已保存');
    if (result) { queryClient.setQueryData(['portal', cid], result); discard(); }
  }
  return <Card title="门户编辑" actions={<div className="btn-row">
    <button className="btn" disabled={busy} onClick={async () => {
      const result = await run(() => api.portal.materialsDraft(cid));
      if (result) { setDraft(result); setGenerated(undefined); setSource('template'); }
    }}>使用课程模板</button>
    <button className="btn btn-primary" disabled={busy} onClick={generate}>{busy ? '正在处理…' : 'AI 生成课程素材'}</button>
  </div>}>
    <div className="stack">
      <Field label="课程简介"><textarea className="textarea" style={{ minHeight: 140 }} value={preview.intro} disabled={busy} onChange={(e) => setDraft({ ...draft, intro: e.target.value })} maxLength={1200} /></Field>
      {source && <>
        <p role="status" className="caption">{source === 'ai' ? 'AI 已根据课程资料生成简介、封面文案和分镜，并排版为封面和短片。' : '课程模板草稿已生成。'} 确认后保存到课程门户。</p>
        <PortalMedia name={courseName} coverImage={preview.coverImage} promo={preview.promo} preview={generated} />
        {!generated && !preview.coverImage && !preview.promo && <p className="caption">本课程暂无封面与片花。</p>}
      </>}
      {error && <div className="notice danger" role="alert">{error}</div>}
      <div className="form-actions">
        <span className="caption">{Array.from(preview.intro).length} / 1200 字</span>
        {Object.keys(draft).length > 0 && <button className="btn" disabled={busy} onClick={discard}>放弃草稿</button>}
        <button className="btn btn-primary" disabled={busy || !preview.intro.trim() || !Object.keys(draft).length} onClick={save}>保存门户</button>
      </div>
    </div>
  </Card>;
}

export function PortalPage() {
  const cid = useCid(); const user = useSession((s) => s.user); const isStudent = user?.role === 'student';
  const q = useQuery({ queryKey: ['portal', cid], queryFn: () => api.portal.get(cid), refetchOnMount: 'always', refetchOnWindowFocus: 'always' });
  const layout = useQuery({ queryKey: ['exhibition-layout', cid], queryFn: () => loadEditor(cid, exhibitionKey(cid), INITIAL_LAYOUT) });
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
      <div className="stack">
        <p style={{ lineHeight: 1.8, whiteSpace: 'pre-line' }}>{d.intro}</p>
        <PortalMedia name={d.course.name} coverImage={d.coverImage} promo={d.promo} />
      </div>
    </Card>
    {showExhibition && <Card title={exhibition.title} meta={`${exhibition.template} · ${d.boards} 块展板`}>
      <div className="btn-row"><Link className="btn btn-primary" to={exhibitionHref}>进入展厅</Link><Link className="btn" to={`/m/exhibition/${cid}`}>移动布局</Link></div>
    </Card>}
    {!isStudent && <PortalEditor key={cid} cid={cid} materials={d} courseName={d.course.name} />}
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
