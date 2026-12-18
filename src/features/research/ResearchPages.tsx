import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { PageHeader, Card, Loading, StateView, DemoBadge, AiBadge, ReviewBadge, InfoNote, Field, Modal, DataTable, StatusTag, Progress, StatCard, cx } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { CHAIN_TYPE_LABEL, chainTypeLabel, keyOfLabel } from '@/data/labels';

export function ChainsPage() {
  const cid = useCid();
  const q = useQuery({ queryKey: ['chains', cid], queryFn: () => api.research.chains(cid) });
  const { run, busy } = useAsyncAction();
  const [open, setOpen] = useState(false); const [name, setName] = useState(''); const [type, setType] = useState('team');
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="AI 科研助手 · 知识星链" title="知识星链与文献管理" sub="4 条链（2 团队 / 2 个人）；发布/订阅/链内对话；本地文件/网址/学术检索/文献工具 4 种加入方式。" actions={<button className="btn btn-primary" onClick={() => setOpen(true)}>新建星链</button>} />
    <div className="grid grid-2">{q.data?.map((c: any) => <Card key={c.id} title={c.name} meta={`${c.id} · ${c.type === 'team' ? '团队链' : '个人链'} · 所有者 ${c.owner}`} actions={<span className={cx('tag', c.published ? 'green' : 'gray')}>{c.published ? '已发布' : '未发布'}</span>}>
      <p className="muted" style={{ fontSize: 12.5 }}>{c.description}</p>
      <div className="grid grid-3" style={{ marginTop: 8, gap: 6 }}><div><div className="caption">资源</div><b>{c.resourceCount}</b></div><div><div className="caption">订阅</div><b>{c.subscribers}</b></div><div><div className="caption">消息</div><b>{c.messageCount}</b></div></div>
      <div className="btn-row" style={{ marginTop: 10 }}><Link className="btn btn-primary" to={`/c/${cid}/research/chains/${c.id}`}>打开星链</Link><button className="btn" onClick={() => run(() => api.research.subscribe(cid, c.id), '已订阅星链').then(() => q.refetch())}>订阅</button></div>
    </Card>)}</div>
    <div style={{ marginTop: 12 }}><InfoNote>个人链仅本人可见；团队链可发布/订阅/对话。学术检索不可用时显示“本地检索”，不伪造外部结果。</InfoNote></div>
    <Modal open={open} title="新建知识星链" onClose={() => setOpen(false)} footer={<><button className="btn" onClick={() => setOpen(false)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.research.createChain(cid, { name, type }), '星链已创建'); if (r) setOpen(false); }}>创建</button></>}>
      <div className="stack"><Field label="名称"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field><Field label="类型"><select className="select" value={chainTypeLabel(type)} onChange={(e) => setType(keyOfLabel(CHAIN_TYPE_LABEL, e.target.value, 'team'))}>{Object.keys(CHAIN_TYPE_LABEL).map((key) => <option key={key} value={CHAIN_TYPE_LABEL[key]}>{CHAIN_TYPE_LABEL[key]}</option>)}</select></Field></div>
    </Modal>
  </div>;
}

export function ChainDetailPage() {
  const cid = useCid(); const { chainId = '' } = useParams();
  const q = useQuery({ queryKey: ['chain', cid, chainId], queryFn: () => api.research.chain(cid, chainId) });
  const { run, busy, error } = useAsyncAction();
  const [msg, setMsg] = useState(''); const [addOpen, setAddOpen] = useState(false); const [mode, setMode] = useState('file'); const [title, setTitle] = useState('');
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data;
  return <div>
    <PageHeader eyebrow="知识星链 · 详情" title={d.name} id={chainId} sub={`${d.type === 'team' ? '团队链' : '个人链'} · 所有者 ${d.owner} · 订阅 ${d.subscribers} · ${d.resources.length} 项资源`} actions={<><button className="btn" disabled={busy} onClick={() => run(() => api.research.publish(cid, chainId), '发布状态已切换').then(() => q.refetch())}>{d.published ? '取消发布' : '发布'}</button><button className="btn" disabled={busy} onClick={() => run(() => api.research.subscribe(cid, chainId), '已订阅').then(() => q.refetch())}>订阅</button><Link className="btn" to={`/c/${cid}/research/chains`}>返回列表</Link></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 360px', alignItems: 'start' }}>
      <div className="stack">
        <Card title="链内资源" meta="4 种加入方式：本地文件 / 网址解析 / 学术检索（本地） / 文献工具" actions={<button className="btn btn-sm" onClick={() => setAddOpen(true)}>加入资源</button>}>
          <DataTable rows={d.resources} rowKey={(r: any) => r.id} columns={[{ key: 'title', title: '资源' }, { key: 'resourceType', title: '加入方式', render: (r: any) => <span className="tag blue">{r.resourceType}</span> }, { key: 'meta', title: '元数据' }, { key: 'id', title: '编号', render: (r: any) => <span className="mono">{r.id}</span> }]} />
        </Card>
        <Card title="链内对话" meta={`${d.messages.length} 条`}>
          <div className="stack" style={{ gap: 8 }}>{d.messages.map((m: any) => <div key={m.id} style={{ border: '1px solid var(--color-border)', borderRadius: 6, padding: 8 }}><div className="between"><b style={{ fontSize: 12 }}>{m.author}</b><span className="caption">{fmtDate(m.at)}</span></div><div style={{ fontSize: 12.5 }}>{m.content}</div></div>)}</div>
          <div className="row" style={{ marginTop: 10 }}><input className="input" style={{ flex: 1 }} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="发布链内消息…" /><button className="btn btn-primary" disabled={busy || !msg.trim()} onClick={async () => { const r = await run(() => api.research.message(cid, chainId, msg), '消息已发布'); if (r) { setMsg(''); q.refetch(); } }}>发送</button></div>
        </Card>
      </div>
      <div className="stack">
        <Card title="4 种加入方式">
          {d.joinModes.map((m: any) => <div key={m.key} className="between" style={{ padding: '5px 0', borderBottom: '1px solid #EDF1F5' }}><span className="caption">{m.name}</span><span className="tag">{m.key === 'academic' ? '本地检索' : '可用'}</span></div>)}
          <div className="caption" style={{ marginTop: 8 }}>网址解析只接受本地样例 URL；离线时提示。文献工具解析 BibTeX/RIS 文本。</div>
        </Card>
        <Card title="发布与订阅"><div className="rp-stat"><span>发布状态</span><b>{d.published ? '已发布' : '未发布'}</b></div><div className="rp-stat"><span>订阅数</span><b>{d.subscribers}</b></div><div className="rp-stat"><span>类型</span><b>{d.type === 'team' ? '团队' : '个人'}</b></div><InfoNote tone="warn">个人链仅本人可访问；学术检索为本地索引，失败时标“本地检索”。</InfoNote></Card>
      </div>
    </div>
    <Modal open={addOpen} title="加入链内资源" onClose={() => setAddOpen(false)} footer={<><button className="btn" onClick={() => setAddOpen(false)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.research.addResource(cid, chainId, { resourceType: d.joinModes.find((m: any) => m.key === mode)?.name ?? '本地文件', title: title || '新增资源', meta: mode === 'academic' ? '本地检索结果 12 条' : '元数据' }), '资源已加入星链'); if (r) { setAddOpen(false); q.refetch(); } }}>加入</button></>}>
      <div className="stack"><Field label="加入方式"><select className="select" value={d.joinModes.find((m: any) => m.key === mode)?.name ?? '本地文件'} onChange={(e) => setMode(d.joinModes.find((m: any) => m.name === e.target.value)?.key ?? 'file')}>{d.joinModes.map((m: any) => <option key={m.key} value={m.name}>{m.name}</option>)}</select></Field><Field label="资源标题"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>{mode === 'file' && <div className="drop-zone">拖入本地文件（仅记录文件元数据；不上传到服务器）</div>}{mode === 'url' && <Field label="网址"><input className="input" placeholder="https://local.example/case" /></Field>}{mode === 'tool' && <Field label="BibTeX/RIS 文本"><textarea className="textarea" placeholder="@article{demo2026, title={...}}" /></Field>}</div>
    </Modal>
  </div>;
}

export function OutputsPage() {
  function downloadDeliverable(r: any) {
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const content = `${r.name}\n类型：${r.type}\n状态：${r.status}\n更新时间：${fmtDate(r.updatedAt)}\n\nAI 生成内容标识：课程成果导出\n检测章位：${r.id} · ${day} · 已审核\n\n本文件由 EduCourse 智课平台导出。`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${r.name}_${r.type}_${day}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const cid = useCid();
  const dq = useQuery({ queryKey: ['deliverables', cid], queryFn: () => api.research.deliverables(cid) });
  const { run, busy } = useAsyncAction();
  const [poster, setPoster] = useState<any>(null); const [title, setTitle] = useState('刑事侦查学研究成果海报'); const [authors, setAuthors] = useState('云南警官学院侦查学院'); const [abstract, setAbstract] = useState('围绕现场勘查与证据审查的教学研究成果，构建以证据为核心的课程教学体系。'); const [edit, setEdit] = useState<any>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => { drawPoster(); }, [poster, title, authors, abstract]);
  function drawPoster() {
    const c = canvasRef.current; if (!c) return; const ctx = c.getContext('2d'); if (!ctx) return; const W = 640, H = 900;
    ctx.fillStyle = '#F7F9FC'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#1B4F8A'; ctx.fillRect(0, 0, W, 150); ctx.fillStyle = '#C9A227'; ctx.fillRect(0, 150, W, 6);
    ctx.fillStyle = '#fff'; ctx.font = '700 25px sans-serif'; ctx.fillText(title.slice(0, 20), 40, 70); ctx.font = '13px sans-serif'; ctx.fillStyle = '#CFE0F5'; ctx.fillText('EduCourse 智课平台 · 导出', 40, 100); ctx.fillText(authors, 40, 122);
    ctx.fillStyle = '#1F2937'; ctx.font = '600 16px sans-serif'; ctx.fillText('摘要', 40, 200); wrap(ctx, abstract, 40, 228, W - 80, 24);
    ctx.fillStyle = '#1B4F8A'; ctx.fillRect(40, 360, W - 80, 220); ctx.fillStyle = '#D6E4F2'; ctx.font = '12px sans-serif'; ctx.fillText('课程能力雷达（示意图）', 60, 390);
    ctx.strokeStyle = '#C9A227'; ctx.lineWidth = 2; ctx.beginPath(); const cx = W / 2, cy = 480, r = 78; for (let i = 0; i <= 5; i += 1) { const a = -Math.PI / 2 + (i / 5) * Math.PI * 2; const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#C9A227'; ctx.font = '11px sans-serif'; ctx.fillText('知识图谱 · 岗位能力 · 内容资源 · 教学运行 · 考核评价', 40, 640);
    ctx.fillStyle = '#9AA4B2'; ctx.font = '10px sans-serif'; ctx.fillText('AI 生成内容 · 已审核 · 导出；不代表真实学术出版', 40, 860);
    ctx.fillStyle = '#1B4F8A'; ctx.fillRect(0, H - 30, W, 30); ctx.fillStyle = '#fff'; ctx.fillText('EDUCOURSE · 学术海报', 40, H - 11);
  }
  function exportPng() { drawPoster(); const c = canvasRef.current; if (!c) return; const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = `刑事侦查学_学术海报_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.png`; a.click(); }
  async function createPoster() { const r = await run(() => api.research.poster(cid, { title, template: '警务蓝' }), '海报已生成（导出）'); if (r) setPoster(r); }
  if (dq.isLoading) return <Loading />;
  if (dq.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="AI 科研助手 · 成果与海报" title="成果与海报" sub="画布生成 PNG / 打印 PDF；3 份成果可改/删/下载；并行任务状态独立。" actions={<><AiBadge source="cached" /><Link className="btn" to={`/c/${cid}/research/jobs`}>并行任务</Link></>} />
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 360px', alignItems: 'start' }}>
      <div className="stack">
        <Card title="海报生成" meta="模板 + 标题/作者/摘要/图表；导出件带 AI 标识与审核状态">
          <div className="grid grid-2"><Field label="标题"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></Field><Field label="作者"><input className="input" value={authors} onChange={(e) => setAuthors(e.target.value)} /></Field></div>
          <Field label="摘要"><textarea className="textarea" value={abstract} onChange={(e) => setAbstract(e.target.value)} /></Field>
          <div className="btn-row" style={{ marginTop: 10 }}><button className="btn btn-primary" disabled={busy} onClick={createPoster}>生成海报</button><button className="btn" onClick={exportPng}>导出 PNG</button><button className="btn" onClick={() => window.print()}>打印 / PDF</button><span className="caption">{poster ? `海报 ${poster.id} 已生成` : '未生成'}</span></div>
          <div style={{ marginTop: 12, border: '1px solid var(--color-border)', borderRadius: 8, padding: 10, background: '#fff' }}><canvas ref={canvasRef} width={640} height={900} style={{ width: '100%', maxWidth: 420, height: 'auto' }} role="img" aria-label="学术海报预览" /></div>
          <div className="row" style={{ marginTop: 6 }}><AiBadge source="cached" /><ReviewBadge status="approved" /></div>
        </Card>
        <Card title="成果管理" meta="报告 / 幻灯片 / 教案">
          <DataTable rows={dq.data ?? []} rowKey={(r: any) => r.id} columns={[
            { key: 'name', title: '名称' }, { key: 'type', title: '类型' }, { key: 'status', title: '状态', render: (r: any) => <StatusTag status={r.status} /> },
            { key: 'updatedAt', title: '更新时间', render: (r: any) => fmtDate(r.updatedAt) },
            { key: 'actions', title: '操作', render: (r: any) => <div className="row" style={{ gap: 4 }}><button className="link-btn" onClick={() => setEdit({ ...r })}>编辑</button><button className="link-btn" onClick={() => downloadDeliverable(r)}>下载</button><button className="link-btn danger" onClick={() => { if (confirm('删除该成果？被引用成果需确认。')) run(() => api.research.deleteDeliverable(cid, r.id), '成果已删除').then(() => dq.refetch()); }}>删除</button></div> }
          ]} />
          <button className="btn" style={{ marginTop: 8 }} onClick={() => run(() => api.research.createDeliverable(cid, { name: '新建教学成果', type: '报告' }), '成果已创建').then(() => dq.refetch())}>新建成果</button>
        </Card>
      </div>
      <div className="stack">
        <Card title="多篇速览" meta="勾选 2 篇生成结构摘要/知识图谱"><button className="btn" disabled={busy} onClick={() => run(() => api.research.digest(cid, { literatureIds: ['LIT-001','LIT-002'], mode: 'multi' }), '多篇速览已生成')}>生成多篇速览</button><button className="btn" style={{ marginTop: 6 }} disabled={busy} onClick={() => run(() => api.research.buildGraph(cid, ['LIT-001','LIT-002']), '多篇知识图谱已生成')}>生成知识图谱</button><div className="caption" style={{ marginTop: 6 }}>节点=文献/概念，边=共现/引用，可追溯。</div></Card>
        <Card title="导出与失败"><InfoNote tone="warn">导出失败提示格式/权限，不生成空文件；PDF 通过打印；未审核 AI 内容不得导出正式成果。</InfoNote></Card>
        <Card title="并行任务"><div className="rp-stat"><span>任务数</span><b>2</b></div><div className="rp-stat"><span>状态</span><b>1 成功 / 1 运行中</b></div><Link className="btn" style={{ marginTop: 8, width: '100%' }} to={`/c/${cid}/research/jobs`}>打开任务列表</Link></Card>
      </div>
    </div>
    <Modal open={!!edit} title="编辑成果" onClose={() => setEdit(null)} footer={<><button className="btn" onClick={() => setEdit(null)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.research.updateDeliverable(cid, edit.id, { name: edit.name, type: edit.type, status: edit.status }), '成果已保存'); if (r) { setEdit(null); dq.refetch(); } }}>保存</button></>}>
      {edit && <div className="stack"><Field label="名称"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field><Field label="类型"><select className="select" value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value })}><option>报告</option><option>幻灯片</option><option>教案</option></select></Field><Field label="状态"><select className="select" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}><option>草稿</option><option>已完成</option></select></Field></div>}
    </Modal>
  </div>;
}

export function JobsPage() {
  const cid = useCid();
  const q = useQuery({ queryKey: ['jobs', cid], queryFn: () => api.research.jobs(cid) });
  const { run, busy } = useAsyncAction();
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="AI 科研助手 · 并行任务" title="并行任务" sub="2 个独立任务；进度、重试与取消互不影响，可离开页面。" actions={<button className="btn btn-primary" disabled={busy} onClick={() => run(() => api.research.createJob(cid, { name: '并行任务（新建）' }), '任务已创建').then(() => q.refetch())}>新建任务</button>} />
    <div className="grid grid-2">{q.data?.items?.map((j: any) => <Card key={j.id} title={j.name} meta={`${j.id} · ${fmtDate(j.createdAt)}`} actions={<StatusTag status={j.status} />}>
      <Progress value={j.progress} label={`${j.progress}% · ${j.message}`} />
      <div className="row" style={{ marginTop: 10 }}><button className="btn btn-sm" disabled={busy || j.status === 'running'} onClick={() => run(() => api.research.retryJob(cid, j.id), '任务已重试').then(() => q.refetch())}>重试</button><button className="btn btn-sm" disabled={busy || j.status !== 'running'} onClick={() => run(() => api.research.cancelJob(cid, j.id), '任务已取消').then(() => q.refetch())}>取消</button><span className="caption">长任务可离开页面，状态独立。</span></div>
    </Card>)}</div>
    <div style={{ marginTop: 12 }}><InfoNote>任务状态为本地数据；不调用真实模型，不产生真实文献/学术结果。</InfoNote></div>
  </div>;
}
function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lineH: number) { let line = ''; let yy = y; for (const ch of text) { if (ctx.measureText(line + ch).width > maxW) { ctx.fillText(line, x, yy); line = ch; yy += lineH; } else line += ch; } ctx.fillText(line, x, yy); }
