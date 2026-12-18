import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '@/api/api';
import { PageHeader, Card, Loading, StateView, StatCard, DemoBadge, InfoNote, DataTable, Field, Pagination, FilterBar, Modal, useToast, cx } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { kbChunkHref, resolveKbPage, visibleKbChunks } from './kbNavigation';
import type { PublicItem } from '@/types/domain';

export function KbPage() {
  const cid = useCid();
  const status = useQuery({ queryKey: ['kb-status', cid], queryFn: () => api.kb.status(cid) });
  const docs = useQuery({ queryKey: ['kb-docs', cid], queryFn: () => api.kb.documents(cid) });
  const { run, busy, error } = useAsyncAction();
  const [question, setQuestion] = useState('现场保护的核心要求是什么？');
  const [answer, setAnswer] = useState<any>(null);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<any>(null);
  if (status.isLoading || docs.isLoading) return <Loading />;
  if (status.isError || docs.isError) return <StateView kind="error" />;
  const chunks = status.data?.chunks ?? 0;
  const characters = status.data?.characters ?? 0;
  async function sync(mode: 'full' | 'incremental') {
    setSyncing(mode); setLastResult(null);
    const r = await run(() => api.kb.sync(cid, mode), mode === 'full' ? '全量同步完成' : '增量同步完成');
    if (r) setLastResult(r);
    await status.refetch(); await docs.refetch();
    setSyncing(null);
  }
  return <div>
    <PageHeader eyebrow="内容资源 · 课程知识库" title="课程专属知识库" sub="文档切片、带出处问答、公共库与订阅；全量同步与增量同步结果可复现。" actions={<><button className="btn" disabled={busy || !!syncing} onClick={() => sync('incremental')}>{syncing === 'incremental' ? '增量同步中…' : '增量同步'}</button><button className="btn btn-primary" disabled={busy || !!syncing} onClick={() => sync('full')}>{syncing === 'full' ? '同步中…' : '全量同步'}</button></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    <div className="grid grid-4" style={{ marginBottom: 14 }}>
      <StatCard label="同步状态" value={status.data?.status === 'synced' ? '已同步' : '待同步'} note={status.data?.lastSyncAt ? `最近 ${fmtDate(status.data.lastSyncAt)}` : '尚未同步'} accent />
      <StatCard label="文档" value={status.data?.documents ?? 0} unit="份" />
      <StatCard label="知识切片" value={chunks} unit="个" />
      <StatCard label="字符数" value={characters} unit="字" />
    </div>
    {lastResult && <div className="notice success" style={{ marginBottom: 12 }} role="status">
      {lastResult.message}；同步前 {lastResult.before?.chunks ?? 0} 个切片，同步后 {lastResult.after?.chunks ?? 0} 个切片。
      {lastResult.addedChunks?.length > 0 && <div style={{ marginTop: 6 }}>新增切片：{lastResult.addedChunks.map((c: any) => <Link key={c.chunkId} className="link-btn" style={{ marginRight: 10 }} to={kbChunkHref(cid, c)}>{c.title}</Link>)}</div>}
      {lastResult.idempotent && <span className="caption">（本次没有新增内容，计数保持不变）</span>}
    </div>}
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1.15fr) minmax(380px,.85fr)', alignItems: 'start' }}>
      <div className="stack">
        <Card title="文档与知识切片" meta="3 份课程文档；字符数与切片列表同源">
          <DataTable rows={docs.data ?? []} rowKey={(r: any) => r.id} columns={[
            { key: 'id', title: '编号', render: (r: any) => <span className="mono">{r.id}</span> },
            { key: 'name', title: '文档名称', render: (r: any) => <Link to={`/c/${cid}/content/kb/documents/${r.id}`}>{r.name}</Link> },
            { key: 'type', title: '类型' }, { key: 'pageCount', title: '页数', kind: 'number' },
            { key: 'chunkCount', title: '切片', kind: 'number' }, { key: 'charCount', title: '字符', kind: 'number' },
            { key: 'status', title: '状态', render: () => <span className="tag green">已解析</span> },
            { key: 'actions', title: '操作', render: (r: any) => <Link className="link-btn" to={`/c/${cid}/content/kb/documents/${r.id}`}>查看切片</Link> }
          ]} />
          <div className="btn-row" style={{ marginTop: 10 }}><button className="btn" onClick={() => run(() => api.kb.import(cid, [{ name: '现场勘查补充讲义.pdf', size: 2200000 }]), '导入完成（1 份）').then(() => { docs.refetch(); status.refetch(); })}>导入文档</button><span className="caption">单次最多 30 本；超出会提示上限。</span></div>
        </Card>
        <Card title="公共库入口" meta="520 条 · 学科/专业筛选 · 单位库/公共库分区">
          <div className="between"><div><b>公共库资源</b><div className="caption">学科化标题，支持订阅与筛选。</div></div><Link className="btn" to={`/c/${cid}/content/kb/public`}>打开公共库</Link></div>
        </Card>
      </div>
      <div className="stack">
        <Card title="带出处问答" meta="本地检索 Top 5 切片；回答必须带引用">
          <Field label="提问"><textarea className="textarea" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="例如：现场保护的核心要求是什么？" /></Field>
          <div className="row" style={{ marginTop: 8 }}><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.kb.ask(cid, question), '已生成带出处回答'); if (r) setAnswer(r); }}>{busy ? '检索中…' : '提问'}</button><button className="btn" onClick={() => setQuestion('现场访问笔录应包含哪些要素？')}>示例问题</button></div>
          {answer && <div className="stack" style={{ marginTop: 12 }}>
            <div className="notice">{answer.answer}</div>
            <div className="row"><span className="tag blue">AI 生成</span><span className={cx('tag', answer.reviewStatus === 'approved' ? 'green' : 'orange')}>{answer.reviewStatus === 'approved' ? '已审核' : '待审核'}</span></div>
            {answer.citations?.length ? <div><div className="caption">引用（{answer.citations.length}）</div>{answer.citations.map((c: any) => <div key={c.chunkId} className="between" style={{ borderBottom: '1px solid #EDF1F5', padding: '6px 0' }}><div><b style={{ fontSize: 13 }}>{c.documentName}</b><div className="caption">第 {c.page} 页 · {c.chunkId}</div></div><Link className="link-btn" to={`/c/${cid}/content/kb/documents/${c.documentId}?page=${c.page}&chunk=${c.chunkId}`}>跳转原文</Link></div>)}</div> : <div className="notice warn">未在知识库中找到依据，不生成无依据答案。</div>}
          </div>}
        </Card>
        <Card title="同步说明"><InfoNote>增量同步只追加新知识切片，重复点击不会重复累加；全量同步按内容去重，不删除增量新增内容。</InfoNote></Card>
      </div>
    </div>
  </div>;
}

export function KbDocumentPage() {
  const cid = useCid(); const { did = '' } = useParams(); const [params] = useSearchParams();
  const q = useQuery({ queryKey: ['kb-doc', cid, did], queryFn: () => api.kb.document(cid, did) });
  const { run, busy } = useAsyncAction();
  const [modal, setModal] = useState<any>(null); const [title, setTitle] = useState(''); const [content, setContent] = useState('');
  const [page, setPage] = useState(Number(params.get('page') ?? 1));
  useEffect(() => {
    if (!q.data) return;
    const next = resolveKbPage(q.data.chunks, params.get('page'), params.get('chunk'));
    setPage((prev) => (prev === next ? prev : next));
  }, [q.data, params]);
  const highlight = params.get('chunk');
  useEffect(() => {
    if (!highlight || !q.data) return;
    document.getElementById(`kb-chunk-${highlight}`)?.scrollIntoView({ block: 'center' });
  }, [highlight, q.data, page]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data;
  const visible = visibleKbChunks(d.chunks, page, highlight);
  return <div>
    <PageHeader eyebrow="课程知识库 · 文档与切片" title={d.name} id={did} sub={`${d.type} · ${d.pageCount} 页 · ${d.chunks.length} 个切片 · 页码必填`} actions={<Link className="btn" to={`/c/${cid}/content/kb`}>返回知识库</Link>} />
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 320px' }}>
      <Card title="切片列表" meta="页码定位；编辑或删除后同步更新引用">
        <div className="row" style={{ marginBottom: 10 }}><label className="caption">跳转页码</label><input className="input" style={{ width: 100 }} type="number" min={1} max={d.pageCount} value={page} onChange={(e) => setPage(Number(e.target.value) || 1)} /><span className="caption">共 {d.pageCount} 页</span></div>
        <div className="stack" style={{ gap: 8 }}>
          {visible.map((c: any) => <div key={c.id} id={`kb-chunk-${c.id}`} className={cx('card', 'card-pad', highlight === c.id && 'highlight')} style={{ boxShadow: 'none', borderColor: highlight === c.id ? 'var(--color-accent)' : undefined, background: highlight === c.id ? '#FFFBEF' : '#fff' }}>
            <div className="between"><b>{c.title}</b><span className="tag">第 {c.pageStart}–{c.pageEnd} 页</span></div>
            <p className="muted" style={{ marginTop: 4, fontSize: 12.5 }}>{c.content}</p>
            <div className="row" style={{ marginTop: 6 }}><span className="mono caption">{c.id}</span><span className="caption">内容指纹 {c.contentHash.slice(0, 10)}</span><button className="link-btn" onClick={() => { setModal(c); setTitle(c.title); setContent(c.content); }}>编辑</button><button className="link-btn danger" onClick={() => { if (confirm('删除该切片？引用将标为来源已删除。')) run(() => api.kb.deleteChunk(cid, c.id), '切片已删除'); }}>删除</button></div>
          </div>)}
          {visible.length === 0 && <StateView kind="empty" title="该页无切片" description="调整页码或返回文档列表。" />}
        </div>
      </Card>
      <div className="stack">
        <Card title="文档信息"><div className="rp-stat"><span>文档 ID</span><b className="mono">{d.id}</b></div><div className="rp-stat"><span>页数</span><b>{d.pageCount}</b></div><div className="rp-stat"><span>切片</span><b>{d.chunks.length}</b></div><div className="rp-stat"><span>导入时间</span><b>{fmtDate(d.importedAt)}</b></div></Card>
        <Card title="关联问答"><div className="caption">共 {d.qa?.length ?? 0} 组问答引用本文档；跳转定位会滚动到高亮切片。</div><Link className="btn" style={{ marginTop: 8, width: '100%' }} to={`/c/${cid}/content/kb`}>去提问</Link></Card>
        <Card title="异常与边界"><InfoNote>解析失败可重试且不丢原文档；无文本层时提示无法提取文字。</InfoNote></Card>
      </div>
    </div>
    <Modal open={!!modal} title="编辑切片" onClose={() => setModal(null)} footer={<><button className="btn" onClick={() => setModal(null)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.kb.updateChunk(cid, modal.id, { title, content }), '切片已保存，问答缓存已失效'); if (r) { setModal(null); q.refetch(); } }}>保存</button></>}>
      <div className="stack"><Field label="切片标题"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></Field><Field label="内容"><textarea className="textarea" style={{ minHeight: 180 }} value={content} onChange={(e) => setContent(e.target.value)} /></Field><Field label="页码"><input className="input" value={`${modal?.pageStart}–${modal?.pageEnd}`} readOnly /></Field></div>
    </Modal>
  </div>;
}

export function PublicLibraryPage() {
  const cid = useCid();
  const [subject, setSubject] = useState(''); const [major, setMajor] = useState(''); const [sourceType, setSourceType] = useState(''); const [qtext, setQtext] = useState(''); const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['public', cid, subject, major, sourceType, qtext, page], queryFn: () => api.kb.public(cid, { subject: subject || undefined, major: major || undefined, sourceType: sourceType || undefined, q: qtext || undefined, page, pageSize: 10 }) });
  const { run } = useAsyncAction();
  return <div>
    <PageHeader eyebrow="内容资源 · 公共库" title="公共库" sub="520 条资源：单位库 / 公共库分区；学科/专业筛选；订阅幂等。" />
    <FilterBar actions={<button className="btn" onClick={() => { setSubject(''); setMajor(''); setSourceType(''); setQtext(''); setPage(1); }}>重置筛选</button>}>
      <Field label="学科"><select className="select" value={subject} onChange={(e) => { setSubject(e.target.value); setPage(1); }}><option value="">全部学科</option>{['法学','公安学','刑事科学技术','侦查学','治安学','网络安全与执法'].map((s) => <option key={s}>{s}</option>)}</select></Field>
      <Field label="专业"><select className="select" value={major} onChange={(e) => { setMajor(e.target.value); setPage(1); }}><option value="">全部专业</option>{['侦查学','刑事科学技术','法学','治安学','公安管理学','网络安全与执法'].map((s) => <option key={s}>{s}</option>)}</select></Field>
      <Field label="分区"><select className="select" value={sourceType} onChange={(e) => { setSourceType(e.target.value); setPage(1); }}><option value="">全部</option><option>单位库</option><option>公共库</option></select></Field>
      <Field label="检索"><input className="input" value={qtext} onChange={(e) => { setQtext(e.target.value); setPage(1); }} placeholder="资源标题" /></Field>
    </FilterBar>
    <div className="grid grid-4" style={{ marginBottom: 12 }}><StatCard label="总条数" value={q.data?.total ?? 520} unit="条" /><StatCard label="单位库" value={q.data?.units ?? 260} unit="条" /><StatCard label="公共库" value={q.data?.public ?? 260} unit="条" /><StatCard label="已订阅" value={q.data?.items?.filter((x: any) => x.subscribed).length ?? 0} unit="条" /></div>
    <Card title="资源列表" meta="分页与订阅状态由课程数据返回">
      <DataTable rows={q.data?.items ?? []} rowKey={(r: any) => r.id} columns={[
        { key: 'id', title: '编号', render: (r: any) => <span className="mono">{r.id}</span> },
        { key: 'title', title: '标题' }, { key: 'subject', title: '学科' }, { key: 'major', title: '专业' },
        { key: 'sourceType', title: '分区', render: (r: any) => <span className={cx('tag', r.sourceType === '单位库' ? 'blue' : 'gray')}>{r.sourceType}</span> },
        { key: 'year', title: '年份', align: 'right' }, { key: 'unit', title: '来源单位' },
        { key: 'subscribed', title: '订阅', render: (r: any) => r.subscribed ? <span className="tag green">已订阅</span> : <button className="link-btn" onClick={() => run(() => api.kb.subscribe(cid, r.id), '已订阅')}>订阅</button> }
      ]} />
      <Pagination page={q.data?.page ?? 1} pageSize={10} total={q.data?.total ?? 0} onPage={setPage} />
      <div className="caption" style={{ marginTop: 8 }}>标题与元数据由课程团队整理；资源全文以资源方提供的文件为准。</div>
    </Card>
  </div>;
}
