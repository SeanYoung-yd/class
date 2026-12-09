import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, DemoBadge, InfoNote, Field, StatCard, Modal, DataTable, StatusTag, Toggle, cx } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { ExhibitionStage } from '@/renderers/ExhibitionStage';

export function PortalPage() {
  const cid = useCid(); const user = useSession((s) => s.user); const isStudent = user?.role === 'student';
  const q = useQuery({ queryKey: ['portal', cid], queryFn: () => api.portal.get(cid) });
  const { run, busy } = useAsyncAction();
  const [intro, setIntro] = useState('');
  useEffect(() => { if (q.data) setIntro(q.data.intro); }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data;
  return <div>
    <PageHeader eyebrow="课程设计 · ● 演示项 04" title="课程门户与虚拟展厅" sub="课程简介约 300 字、3 图、1 段片花占位；展厅以 Canvas 2.5D 等效呈现，支持桌面与移动端。" actions={<><DemoBadge type="图片/片花为占位" /><Link className="btn" to={`/c/${cid}/design/portal/boards`}>展板管理</Link><Link className="btn btn-primary" to={`/c/${cid}/design/portal/exhibition`}>进入虚拟展厅</Link></>} />
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 360px', alignItems: 'start' }}>
      <div className="stack">
        <Card title={d.course.name} meta={`${d.course.college} · ${d.course.term}`}>
          <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 1fr', gap: 14 }}>
            <div>
              <p style={{ fontSize: 13, lineHeight: 1.85 }}>{d.intro}</p>
              <div className="row" style={{ marginTop: 12 }}><span className="tag blue">简介约 300 字</span><span className="tag">3 张图片</span><span className="tag">1 段片花（占位）</span><span className={cx('tag', d.published ? 'green' : 'gray')}>{d.published ? '已发布' : '草稿'}</span></div>
            </div>
            <div className="thumb-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
              {[1,2,3].map((i) => <div key={i} className="thumb"><div className="thumb-img">课程图片 {i}<br />演示占位</div></div>)}
              <div className="thumb"><div className="thumb-img">片花占位<br />3 分钟</div></div>
            </div>
          </div>
        </Card>
        {!isStudent && <Card title="门户编辑" meta="教师可编辑；学生只读。保存后门户即时更新。">
          <Field label="课程简介（300 字左右）"><textarea className="textarea" style={{ minHeight: 130 }} value={intro} onChange={(e) => setIntro(e.target.value)} maxLength={600} /></Field>
          <div className="row" style={{ marginTop: 10 }}><Toggle checked={!!d.published} onChange={(v) => run(() => api.portal.save(cid, { intro, published: v, images: 3, promo: d.promo, embedded: d.embedded }), '发布状态已保存')} label="已发布到门户" /><Toggle checked={!!d.embedded} onChange={(v) => run(() => api.portal.save(cid, { intro, published: d.published, images: 3, promo: d.promo, embedded: v }), '嵌入状态已保存')} label="展厅已嵌入门户" /></div>
          <div className="form-actions" style={{ marginTop: 12 }}><span className="caption">当前字符数：{intro.length}</span><button className="btn btn-primary" disabled={busy} onClick={() => run(() => api.portal.save(cid, { intro, published: d.published, images: 3, promo: d.promo, embedded: d.embedded }), '门户已保存')}>{busy ? '保存中…' : '保存门户'}</button></div>
        </Card>}
        <Card title="展厅嵌入预览" meta="同路由容器；不引入外部域">
          <div style={{ border: '1px solid var(--color-border)', borderRadius: 8, overflow: 'hidden' }}>
            <div style={{ background: '#0F233A', color: '#D6E4F2', padding: 18, textAlign: 'center' }}><b>虚拟展厅嵌入区域</b><div className="caption" style={{ color: '#9DB6D2' }}>嵌入失败时显示“请在新窗口打开”；当前为本地容器预览。</div><Link className="btn btn-sm" style={{ marginTop: 8 }} to={`/c/${cid}/design/portal/exhibition`}>在新窗口打开</Link></div>
          </div>
        </Card>
      </div>
      <div className="stack">
        <Card title="展板统计"><div className="rp-stat"><span>展板记录</span><b>{d.boards}/40</b></div><div className="rp-stat"><span>路径展板</span><b>4/4</b></div><div className="rp-stat"><span>自由展板</span><b>{Math.max(0, d.boards - 4)}</b></div><div className="caption" style={{ marginTop: 6 }}>展板记录已生成；素材未校验，条件项。</div></Card>
        <Card title="移动端入口"><div className="caption">手机视口无横向滚动、文字可读、音频可控、导览可暂停。</div><Link className="btn" style={{ marginTop: 8, width: '100%' }} to={`/m/exhibition/${cid}`}>打开移动布局</Link></Card>
        <Card title="条件项说明"><InfoNote tone="warn">40 块为数据记录，未生成真实实物展板/图片；微课 8:00 与 5 门对标均为条件项，详见展板管理与资产规格。</InfoNote></Card>
      </div>
    </div>
  </div>;
}

export function ExhibitionPage() {
  const cid = useCid();
  const q = useQuery({ queryKey: ['exhibition', cid], queryFn: () => api.exhibition.get(cid) });
  const [current, setCurrent] = useState<any>(null);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data; const path = d.boards.filter((b: any) => b.pathOrder != null);
  return <div>
    <PageHeader eyebrow="课程设计 · 虚拟展厅" title="虚拟展厅（桌面）" sub="4 块路径展板 + 36 块自由展区；自动导览、暂停/继续/重播、旁白与文字稿。Canvas 2.5D 等效呈现。" actions={<><DemoBadge type="2.5D 等效呈现" /><Link className="btn" to={`/c/${cid}/design/portal`}>返回门户</Link><Link className="btn" to={`/m/exhibition/${cid}`}>移动布局</Link></>} />
    <ExhibitionStage boards={d.boards} height={520} onBoard={setCurrent} />
    <div className="grid grid-3" style={{ marginTop: 14 }}>
      <Card title="当前展板" meta={current ? `${current.id} · 路径 ${current.pathOrder}` : '导览未开始'}><h3>{current?.title ?? '请启动导览'}</h3><p className="muted" style={{ marginTop: 6, fontSize: 12.5 }}>{current?.brief}</p><div className="caption" style={{ marginTop: 6 }}>{current?.narration}</div><div className="row" style={{ marginTop: 8 }}><DemoBadge type="文字稿始终可见" /></div></Card>
      <Card title="展板统计" meta="目标 / 实测分列"><div className="rp-stat"><span>展板目标</span><b>{d.stats.targetBoards}</b></div><div className="rp-stat"><span>展板记录</span><b>{d.stats.totalBoards}</b></div><div className="rp-stat"><span>路径目标 / 实测</span><b>{d.stats.pathTargetBoards} / {d.stats.pathBoards}</b></div><div className="rp-stat"><span>自由展区</span><b>{d.stats.freeBoards}</b></div><div className="caption" style={{ marginTop: 6 }}>{d.stats.note}</div></Card>
      <Card title="4 条导览路径" meta="BRD-001～004"><div className="timeline">{path.map((b: any) => <div className="timeline-item" key={b.id}><div className="t-head">{b.pathOrder}. {b.title}</div><div className="t-body">{b.zone} · {b.status}</div></div>)}</div></Card>
    </div>
    <div style={{ marginTop: 14 }}><Card title="自由展区（36 块）" meta="列表视图可直接到达任意展板；与画布内容一致"><div className="grid grid-4" style={{ gap: 8 }}>{d.boards.filter((b: any) => b.pathOrder == null).slice(0, 36).map((b: any) => <div key={b.id} className="card card-pad" style={{ boxShadow: 'none', padding: 10 }}><div className="mono caption">{b.id}</div><b style={{ fontSize: 12.5 }}>{b.title}</b><div className="caption">{b.zone}</div></div>)}</div></Card></div>
  </div>;
}

export function MobileExhibitionPage() {
  const cid = useCid();
  const q = useQuery({ queryKey: ['exhibition', cid], queryFn: () => api.exhibition.get(cid) });
  const [current, setCurrent] = useState<any>(null);
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => { document.title = '虚拟展厅（移动） · 课程门户 · EduCourse 智课平台'; }, []);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data; const boards = d.boards;
  function speak(b: any) {
    try { const synth = window.speechSynthesis; if (!synth) return; synth.cancel(); const u = new SpeechSynthesisUtterance(b.narration); u.lang = 'zh-CN'; u.onend = () => setSpeaking(false); u.onerror = () => setSpeaking(false); synth.speak(u); setSpeaking(true); } catch { setSpeaking(false); }
  }
  return <div className="mobile-exhibition">
    <div className="mx-stage"><ExhibitionStage boards={boards} height={300} compact onBoard={setCurrent} /></div>
    <div className="mx-content">
      <div className="between"><div><div className="caption" style={{ color: '#9DB6D2' }}>虚拟展厅 · 移动布局</div><h1 style={{ color: '#fff', fontSize: 22 }}>刑事侦查学</h1></div><a className="btn btn-sm" href={`#/c/${cid}/design/portal`}>返回门户</a></div>
      <div className="mx-board"><div className="between"><h3>{current?.title ?? '当前展板'}</h3><span className="tag gold">路径 {current?.pathOrder ?? '—'}</span></div><p>{current?.narration ?? '启动导览后显示展板旁白。'}</p><div className="row" style={{ marginTop: 8 }}><button className="btn btn-sm" onClick={() => current && speak(current)} disabled={speaking}>{speaking ? '旁白播放中…' : '播放旁白'}</button><button className="btn btn-sm" onClick={() => { try { window.speechSynthesis?.cancel(); } catch { /* noop */ } setSpeaking(false); }}>停止</button></div></div>
      {boards.filter((b: any) => b.pathOrder != null).map((b: any) => <div className="mx-board" key={b.id}><div className="between"><h3>{b.pathOrder}. {b.title}</h3><span className="tag">路径</span></div><p>{b.brief}</p><button className="btn btn-sm" style={{ marginTop: 8 }} onClick={() => speak(b)}>播放本板旁白</button></div>)}
      <div className="caption" style={{ color: '#8DA7C3' }}>共 {boards.length} 块展板 · 路径 4 块 · 自由展区 {boards.length - 4} 块 · 无横向滚动</div>
    </div>
    <div className="mx-audio"><span style={{ fontSize: 12 }}>旁白/文字稿</span><span className="caption" style={{ color: '#9DB6D2', flex: 1 }}>{speaking ? '演示合成语音播放中' : '点击展板按钮播放'}</span><button className="btn btn-sm" onClick={() => { try { window.speechSynthesis?.cancel(); } catch { /* noop */ } setSpeaking(false); }}>停止</button></div>
  </div>;
}

export function BoardsPage() {
  const cid = useCid();
  const q = useQuery({ queryKey: ['boards', cid], queryFn: () => api.exhibition.boards(cid, { pageSize: 100 }) });
  const { run, busy } = useAsyncAction();
  const [modal, setModal] = useState<any>(null); const [edit, setEdit] = useState<any>(null);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const rows = q.data.items;
  return <div>
    <PageHeader eyebrow="课程门户 · 展板管理" title="展板管理" sub="40 块展板记录：4 块路径 + 36 块自由；路径排序、旁白与文字完整度、缺口可见。素材未校验为条件项。" actions={<><DemoBadge type="素材未校验" /><button className="btn btn-primary" onClick={() => setModal({ title: '', brief: '', narration: '', zone: '自由展区', pathOrder: null })}>新建展板</button></>} />
    <div className="grid grid-4" style={{ marginBottom: 12 }}><StatCard label="展板" value={rows.length} unit="块" note="目标 40" /><StatCard label="路径展板" value={rows.filter((b: any) => b.pathOrder != null).length} unit="块" note="目标 4" /><StatCard label="自由展区" value={rows.filter((b: any) => b.pathOrder == null).length} unit="块" /><StatCard label="缺失旁白" value={rows.filter((b: any) => !b.narration).length} unit="块" note="完整度检查" /></div>
    <DataTable rows={rows} rowKey={(r) => r.id} columns={[
      { key: 'id', title: 'ID', render: (r: any) => <span className="mono">{r.id}</span> },
      { key: 'title', title: '标题' },
      { key: 'zone', title: '展区' },
      { key: 'pathOrder', title: '路径', render: (r: any) => r.pathOrder != null ? <span className="tag gold">路径 {r.pathOrder}</span> : <span className="caption">自由</span> },
      { key: 'narration', title: '旁白', render: (r: any) => r.narration ? <span className="tag green">完整</span> : <span className="tag orange">缺失</span> },
      { key: 'status', title: '状态', render: (r: any) => <StatusTag status={r.status} /> },
      { key: 'actions', title: '操作', render: (r: any) => <div className="row" style={{ gap: 6 }}><button className="link-btn" onClick={() => setEdit(r)}>编辑</button><button className="link-btn danger" onClick={() => { if (confirm(`删除 ${r.id}？影响：展板总数减少 1，路径/自由统计同步。`)) run(() => api.exhibition.deleteBoard(cid, r.id), '展板已删除'); }}>删除</button></div> }
    ]} />
    <Modal open={!!modal} title={modal?.id ? '编辑展板' : '新建展板'} onClose={() => setModal(null)} footer={<><button className="btn" onClick={() => setModal(null)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => { const payload = { title: modal.title, brief: modal.brief, narration: modal.narration, zone: modal.zone, pathOrder: modal.pathOrder === '' ? null : modal.pathOrder, status: '已发布' }; const r = modal.id ? await run(() => api.exhibition.updateBoard(cid, modal.id, payload), '展板已更新') : await run(() => api.exhibition.createBoard(cid, payload), '展板已创建'); if (r) { setModal(null); q.refetch(); } }}>{busy ? '保存中…' : '保存'}</button></>}>
      <div className="stack"><Field label="标题"><input className="input" value={modal?.title ?? ''} onChange={(e) => setModal((m: any) => ({ ...m, title: e.target.value }))} /></Field><Field label="展区"><input className="input" value={modal?.zone ?? ''} onChange={(e) => setModal((m: any) => ({ ...m, zone: e.target.value }))} /></Field><Field label="路径序号（1–4，留空为自由展区）"><input className="input" type="number" value={modal?.pathOrder ?? ''} onChange={(e) => setModal((m: any) => ({ ...m, pathOrder: e.target.value === '' ? null : Number(e.target.value) }))} /></Field><Field label="简介"><textarea className="textarea" value={modal?.brief ?? ''} onChange={(e) => setModal((m: any) => ({ ...m, brief: e.target.value }))} /></Field><Field label="旁白文字稿"><textarea className="textarea" value={modal?.narration ?? ''} onChange={(e) => setModal((m: any) => ({ ...m, narration: e.target.value }))} /></Field></div>
    </Modal>
  </div>;
}

export function BenchmarkPage() {
  const cid = useCid();
  const q = useQuery({ queryKey: ['benchmarks', cid], queryFn: () => api.benchmarks.list(cid) });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  return <div><PageHeader eyebrow="课程门户 · 对标" title="对标课程清单" sub="5 门课程 × 内容/资源/教学/技术四维；来源与说明可核。演示对标，不构成真实院校评价。" actions={<DemoBadge type="条件项 · 演示对标" />} />
    <Card title="对标矩阵"><DataTable rows={q.data ?? []} rowKey={(r) => r.id} columns={[
      { key: 'name', title: '课程' }, { key: 'school', title: '院校' },
      { key: 'content', title: '内容', align: 'right', render: (r: any) => r.dimensions.content },
      { key: 'resource', title: '资源', align: 'right', render: (r: any) => r.dimensions.resource },
      { key: 'teaching', title: '教学', align: 'right', render: (r: any) => r.dimensions.teaching },
      { key: 'technology', title: '技术', align: 'right', render: (r: any) => r.dimensions.technology },
      { key: 'source', title: '来源' }, { key: 'note', title: '说明' }
    ]} /><div className="caption" style={{ marginTop: 8 }}>Q-16 待确认；对标为只读演示数据，不写“已达成”。</div></Card>
  </div>;
}
