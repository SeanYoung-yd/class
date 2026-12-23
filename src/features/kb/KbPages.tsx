import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '@/api/api';
import { request } from '@/api/client';
import type { PublicItem } from '@/types/domain';
import { parseDocx } from '../dedup/parseDocx';
import '../media/courseContent.css';
import { PageHeader, Card, Loading, StateView, StatCard, InfoNote, DataTable, Field, Pagination, FilterBar, Modal, FileDropzone, cx } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { kbChunkHref, resolveKbPage, visibleKbChunks } from './kbNavigation';
import { KbLiteratureImport } from './KbLiteratureImport';

type LibraryView = 'list' | 'card';
const libraryPageSize = 8;
const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' });

function LibraryViewSwitcher({ view, onChange }: { view: LibraryView; onChange: (view: LibraryView) => void }) {
  return <div className="pill-tabs" role="group" aria-label="知识库视图" style={{ marginBottom: 10 }}>
    <button aria-pressed={view === 'list'} className={view === 'list' ? 'active' : ''} onClick={() => onChange('list')}>列表</button>
    <button aria-pressed={view === 'card'} className={view === 'card' ? 'active' : ''} onClick={() => onChange('card')}>卡片</button>
  </div>;
}

export function KbPage() {
  const cid = useCid();
  const status = useQuery({ queryKey: ['kb-status', cid], queryFn: () => api.kb.status(cid) });
  const docs = useQuery({ queryKey: ['kb-docs', cid], queryFn: () => api.kb.documents(cid) });
  const { run, busy, error } = useAsyncAction();
  const [question, setQuestion] = useState('现场保护的核心要求是什么？');
  const [answer, setAnswer] = useState<any>(null);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<any>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [literatureOpen, setLiteratureOpen] = useState(false);
  const [importProgress, setImportProgress] = useState<number>();
  const [uploadError, setUploadError] = useState('');
  const [manageOpen, setManageOpen] = useState(false);
  const [libraryName, setLibraryName] = useState('');
  const [libraryId, setLibraryId] = useState('');
  const [creator, setCreator] = useState('');
  const [date, setDate] = useState('');
  const [view, setView] = useState<LibraryView>('list');
  const [page, setPage] = useState(1);
  const [documentPage, setDocumentPage] = useState(1);
  const manage = useQuery({ queryKey: ['kb-manage', cid], queryFn: () => request<{ libraries: { id: string; name: string; creator: string; createdAt: string }[]; settings: { topK: number; minScore: number } }>('GET', `/courses/${cid}/kb/manage`) });
  const [topK, setTopK] = useState(5);
  const [minScore, setMinScore] = useState(0);
  useEffect(() => { if (manage.data) { setTopK(manage.data.settings.topK); setMinScore(manage.data.settings.minScore); } }, [manage.data]);
  const documents = docs.data ?? [];
  const baseLibraryDate = documents.filter((doc) => !doc.libraryId || doc.libraryId === 'course')
    .map((doc) => doc.importedAt).filter(Boolean).sort()[0];
  const libraries = [
    { id: 'course', name: '课程专属知识库', creator: '课程团队', createdAt: baseLibraryDate },
    ...(manage.data?.libraries ?? [])
  ].filter((library) => (!libraryId || library.id === libraryId) && library.creator.includes(creator.trim()) &&
    (!date || (library.createdAt && dayFormat.format(new Date(library.createdAt)) === date)))
    .map((library) => {
      const files = documents.filter((doc) => (doc.libraryId ?? 'course') === library.id);
      return { ...library, fileCount: files.length, charCount: files.reduce((sum, doc) => sum + doc.charCount, 0) };
    });
  const rows = documents.filter((doc) => (!libraryId || (doc.libraryId ?? 'course') === libraryId) &&
    (doc.creator ?? '课程团队').includes(creator.trim()) &&
    (!date || (doc.importedAt && dayFormat.format(new Date(doc.importedAt)) === date)));
  const currentPage = Math.min(page, Math.max(1, Math.ceil(libraries.length / libraryPageSize)));
  const currentDocumentPage = Math.min(documentPage, Math.max(1, Math.ceil(rows.length / libraryPageSize)));
  const displayedLibraries = libraries.slice((currentPage - 1) * libraryPageSize, currentPage * libraryPageSize);
  const displayedRows = rows.slice((currentDocumentPage - 1) * libraryPageSize, currentDocumentPage * libraryPageSize);
  function selectLibrary(id: string) {
    setLibraryId(id);
    setPage(1);
    setDocumentPage(1);
  }
  async function importFile(file: File) {
    setUploadError(''); setImportProgress(10);
    try {
      if (!/\.(txt|docx)$/i.test(file.name)) throw new Error('请选择 TXT 或 DOCX 文档');
      if (!file.size || file.size > 20 * 1024 * 1024) throw new Error('请选择 20MB 以内的非空文档');
      const content = /\.docx$/i.test(file.name) ? await parseDocx(file) : await file.text();
      setImportProgress(65);
      await api.kb.import(cid, [{ name: file.name, size: file.size, content, libraryId: libraryId || 'course' }]);
      setUploadOpen(false); await Promise.all([docs.refetch(), status.refetch()]);
    } catch (e) { setUploadError(e instanceof Error ? e.message : '文档读取异常，请检查文件内容'); }
    finally { setImportProgress(undefined); }
  }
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
    <PageHeader eyebrow="内容资源 · 课程知识库" title="课程专属知识库" sub="同步课程文档、管理知识切片并检索原文。" actions={<><button className="btn" onClick={() => setManageOpen(true)}>知识库管理</button><button className="btn" disabled={busy || !!syncing} onClick={() => sync('incremental')}>{syncing === 'incremental' ? '增量同步中…' : '增量同步'}</button><button className="btn btn-primary" disabled={busy || !!syncing} onClick={() => sync('full')}>{syncing === 'full' ? '同步中…' : '全量同步'}</button></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    <div className="grid grid-4" style={{ marginBottom: 14 }}>
      <StatCard label="同步状态" value={status.data?.status === 'synced' ? '已同步' : '待同步'} note={status.data?.lastSyncAt ? `最近 ${fmtDate(status.data.lastSyncAt)}` : '尚未同步'} accent />
      <StatCard label="文档" value={status.data?.documents ?? 0} unit="份" />
      <StatCard label="知识切片" value={chunks} unit="个" />
      <StatCard label="字符数" value={characters} unit="字" />
    </div>
    {lastResult && <div className="notice success" style={{ marginBottom: 12 }} role="status">
      {lastResult.message}。文件 {lastResult.before?.documents ?? 0} → {lastResult.after?.documents ?? 0}，切片 {lastResult.before?.chunks ?? 0} → {lastResult.after?.chunks ?? 0}，字符 {lastResult.before?.characters ?? 0} → {lastResult.after?.characters ?? 0}。
      {lastResult.addedChunks?.length > 0 && <div style={{ marginTop: 6 }}>新增切片：{lastResult.addedChunks.map((c: any) => <Link key={c.chunkId} className="link-btn" style={{ marginRight: 10 }} to={kbChunkHref(cid, c)}>{c.title}</Link>)}</div>}
      {lastResult.idempotent && <span className="caption">（本次没有新增内容，计数保持不变）</span>}
    </div>}
    <div className="grid course-content-split kb-overview-layout">
      <div className="stack">
        <Card title="单位知识库" meta={`${libraries.length} 个知识库 · ${rows.length} 份文档`} actions={<div className="row">
          <button className="btn" onClick={() => setLiteratureOpen(true)}>从文献库导入</button>
          <button className="btn btn-primary" onClick={() => { setUploadError(''); setUploadOpen(true); }}>上传文档</button>
        </div>}>
          <FilterBar>
            <Field label="知识库"><select className="select" value={libraryId} onChange={(e) => selectLibrary(e.target.value)}><option value="">全部</option><option value="course">课程专属知识库</option>{manage.data?.libraries.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Field>
            <Field label="创建人"><input className="input" name="creator" placeholder="输入创建人，如 张老师" value={creator} onChange={(e) => { setCreator(e.target.value); setPage(1); setDocumentPage(1); }} /></Field>
            <Field label="创建日期"><input className="input" type="date" value={date} onChange={(e) => { setDate(e.target.value); setPage(1); setDocumentPage(1); }} /></Field>
          </FilterBar>
          <LibraryViewSwitcher view={view} onChange={setView} />
          {manage.isError ? <StateView kind="error" actions={<button className="btn" onClick={() => manage.refetch()}>重试</button>} /> :
            view === 'list' ? <DataTable rows={displayedLibraries} columns={[
              { key: 'name', title: '知识库名称', render: (library) => <button className="link-btn" onClick={() => selectLibrary(library.id)}>{library.name}</button> },
              { key: 'creator', title: '创建人' },
              { key: 'createdAt', title: '创建时间', render: (library) => fmtDate(library.createdAt) },
              { key: 'fileCount', title: '文件数', kind: 'number' },
              { key: 'charCount', title: '字符数', kind: 'number' }
            ]} /> : displayedLibraries.length ? <div className="grid grid-2">{displayedLibraries.map((library) =>
              <Card key={library.id} title={library.name} actions={<button className="link-btn" onClick={() => selectLibrary(library.id)}>查看文档</button>}>
                <div className="rp-stat"><span>创建人</span><b>{library.creator}</b></div>
                <div className="rp-stat"><span>创建时间</span><b>{fmtDate(library.createdAt)}</b></div>
                <div className="rp-stat"><span>文件数</span><b>{library.fileCount}</b></div>
                <div className="rp-stat"><span>字符数</span><b>{library.charCount.toLocaleString('zh-CN')}</b></div>
              </Card>)}</div> : <StateView kind="empty" title="没有符合筛选条件的知识库" />}
          <Pagination page={currentPage} pageSize={libraryPageSize} total={libraries.length} onPage={setPage} />
        </Card>
        <Card title="库内文档" meta={`${rows.length} 份`}>
          <DataTable rows={displayedRows} rowKey={(r: any) => r.id} columns={[
            { key: 'id', title: '编号', render: (r: any) => <span className="mono">{r.id}</span> },
            { key: 'name', title: '文档名称', render: (r: any) => <Link to={`/c/${cid}/content/kb/documents/${r.id}`}>{r.name}</Link> },
            { key: 'type', title: '类型' }, { key: 'pageCount', title: '页数', kind: 'number' },
            { key: 'chunkCount', title: '切片', kind: 'number' }, { key: 'charCount', title: '字符', kind: 'number' },
            { key: 'status', title: '状态', render: () => <span className="tag green">已解析</span> },
            { key: 'actions', title: '操作', render: (r: any) => <Link className="link-btn" to={`/c/${cid}/content/kb/documents/${r.id}`}>查看切片</Link> }
          ]} />
          <Pagination page={currentDocumentPage} pageSize={libraryPageSize} total={rows.length} onPage={setDocumentPage} />
        </Card>
        <Card title="公共库入口" meta="支持按学科与专业检索">
          <div className="between"><div><b>公共库资源</b><div className="caption">学科化标题，支持订阅与筛选。</div></div><Link className="btn" to={`/c/${cid}/content/kb/public`}>打开公共库</Link></div>
        </Card>
      </div>
      <div className="stack">
        <Card title="带出处问答" meta={`最多召回 ${manage.data?.settings.topK ?? 5} 个切片`}>
          <Field label="提问"><textarea className="textarea" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="例如：现场保护的核心要求是什么？" /></Field>
          <div className="row" style={{ marginTop: 8 }}><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.kb.ask(cid, question), '已生成带出处回答'); if (r) setAnswer(r); }}>{busy ? '检索中…' : '提问'}</button><button className="btn" onClick={() => setQuestion('现场访问笔录应包含哪些要素？')}>换个问题</button></div>
          {answer && <div className="stack" style={{ marginTop: 12 }}>
            <div className="notice">{answer.answer}</div>
            <div className="row"><span className="tag blue">原文检索</span><span className={cx('tag', answer.reviewStatus === 'approved' ? 'green' : 'orange')}>{answer.reviewStatus === 'approved' ? '已审核' : '待审核'}</span></div>
            {answer.citations?.length ? <div><div className="caption">引用（{answer.citations.length}）</div>{answer.citations.map((c: any) => <div key={c.chunkId} className="between" style={{ borderBottom: '1px solid #EDF1F5', padding: '6px 0' }}><div><b style={{ fontSize: 13 }}>{c.documentName}</b><div className="caption">第 {c.page} 页 · {c.chunkId}</div></div><Link className="link-btn" to={`/c/${cid}/content/kb/documents/${c.documentId}?page=${c.page}&chunk=${c.chunkId}`}>跳转原文</Link></div>)}</div> : <div className="notice warn">未在知识库中找到依据，不生成无依据答案。</div>}
          </div>}
        </Card>
        <Card title="同步说明"><InfoNote>增量同步只追加新知识切片，重复点击不会重复累加；全量同步按内容去重，不删除增量新增内容。</InfoNote></Card>
      </div>
    </div>
    <Modal open={uploadOpen} title="上传知识库文档" onClose={() => setUploadOpen(false)}>
      <FileDropzone accept=".txt,.docx" maxSize={20 * 1024 * 1024} onFile={importFile} label="拖入文档或点击选择" hint="支持 TXT 和 DOCX，单个文件不超过 20MB，正文不超过 15 万字" progress={importProgress} error={uploadError} />
    </Modal>
    {literatureOpen && <KbLiteratureImport cid={cid} initialLibraryId={libraryId} libraries={manage.data?.libraries ?? []}
      documents={docs.data ?? []} onClose={() => setLiteratureOpen(false)} />}
    <Modal open={manageOpen} title="知识库管理" onClose={() => setManageOpen(false)}>
      <div className="stack">
        <Field label="新知识库名称"><input className="input" value={libraryName} onChange={(e) => setLibraryName(e.target.value)} /></Field>
        <button className="btn" disabled={busy || !libraryName.trim()} onClick={async () => { const r = await run(() => request('POST', `/courses/${cid}/kb/libraries`, { name: libraryName }), '知识库已创建'); if (r) { setLibraryName(''); manage.refetch(); } }}>新增知识库</button>
        {manage.data?.libraries.map((l) => <div key={l.id} className="between"><div><b>{l.name}</b><div className="caption">{l.creator} · {fmtDate(l.createdAt)}</div></div><button className="link-btn danger" onClick={async () => { if (confirm(`删除空知识库“${l.name}”？库内有文档时无法删除。`)) { await run(() => request('DELETE', `/courses/${cid}/kb/libraries/${l.id}`), '知识库已删除'); if (libraryId === l.id) setLibraryId(''); manage.refetch(); } }}>删除</button></div>)}
        <Field label="召回数量"><input className="input" type="number" min="1" max="20" value={topK} onChange={(e) => setTopK(Number(e.target.value))} /></Field>
        <Field label="最低相关度"><input className="input" type="number" min="0" max="1" step="0.05" value={minScore} onChange={(e) => setMinScore(Number(e.target.value))} /></Field>
        <button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => request('PUT', `/courses/${cid}/kb/manage`, { settings: { topK, minScore } }), '已保存'); if (r) { manage.refetch(); setAnswer(null); } }}>保存召回参数</button>
        {error && <div className="notice danger">{error}</div>}
      </div>
    </Modal>
  </div>;
}

export function KbDocumentPage() {
  const cid = useCid(); const { did = '' } = useParams(); const [params] = useSearchParams();
  const q = useQuery({ queryKey: ['kb-doc', cid, did], queryFn: () => api.kb.document(cid, did) });
  const { run, busy } = useAsyncAction();
  const [modal, setModal] = useState<any>(null); const [title, setTitle] = useState(''); const [content, setContent] = useState('');
  const [page, setPage] = useState(Number(params.get('page') ?? 1));
  const [selected, setSelected] = useState<string[]>([]);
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
    <PageHeader eyebrow="课程知识库 · 文档与切片" title={d.name} id={did} sub={`${d.type} · ${d.pageCount} 页 · ${d.chunks.length} 个切片`} actions={<><Link className="btn" to={`/c/${cid}/content/kb`}>返回知识库</Link><button className="btn btn-danger" onClick={async () => { if (confirm(`删除《${d.name}》及其全部切片？`)) { const r = await run(() => request('DELETE', `/courses/${cid}/kb/documents/${did}`), '文档已删除'); if (r) window.location.hash = `/c/${cid}/content/kb`; } }}>删除文档</button></>} />
    <div className="grid course-content-split">
      <Card title="切片列表" actions={<button className="btn" disabled={busy || selected.length < 2} onClick={async () => { const r = await run(() => request('POST', `/courses/${cid}/kb/documents/${did}/merge`, { chunkIds: selected }), '切片已合并'); if (r) { setSelected([]); q.refetch(); } }}>合并所选切片{selected.length ? `（${selected.length}）` : ''}</button>}>
        <div className="row" style={{ marginBottom: 10 }}><label className="caption">跳转页码</label><input className="input" style={{ width: 100 }} type="number" min={1} max={d.pageCount} value={page} onChange={(e) => setPage(Number(e.target.value) || 1)} /><span className="caption">共 {d.pageCount} 页</span></div>
        <div className="stack" style={{ gap: 8 }}>
          {visible.map((c: any) => <div key={c.id} id={`kb-chunk-${c.id}`} className={cx('card', 'card-pad', highlight === c.id && 'highlight')} style={{ boxShadow: 'none', borderColor: highlight === c.id ? 'var(--color-accent)' : undefined, background: highlight === c.id ? '#FFFBEF' : '#fff' }}>
            <div className="between"><label className="check"><input type="checkbox" checked={selected.includes(c.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, c.id] : selected.filter((id) => id !== c.id))} /><b>{c.title}</b></label><span className="tag">第 {c.pageStart}–{c.pageEnd} 页</span></div>
            <p className="muted" style={{ marginTop: 4, fontSize: 12.5 }}>{c.content}</p>
            <div className="row" style={{ marginTop: 6 }}><span className="mono caption">{c.id}</span><span className="caption">内容指纹 {c.contentHash.slice(0, 10)}</span><button className="link-btn" onClick={() => { setModal(c); setTitle(c.title); setContent(c.content); }}>编辑</button><button className="link-btn danger" onClick={() => { if (confirm('删除该切片？引用将标为来源已删除。')) run(() => api.kb.deleteChunk(cid, c.id), '切片已删除').then((r) => { if (r) { setSelected(selected.filter((id) => id !== c.id)); q.refetch(); } }); }}>删除</button></div>
          </div>)}
          {visible.length === 0 && <StateView kind="empty" title="该页无切片" description="调整页码或返回文档列表。" />}
        </div>
      </Card>
      <div className="stack">
        <Card title="文档信息"><div className="rp-stat"><span>文档 ID</span><b className="mono">{d.id}</b></div><div className="rp-stat"><span>页数</span><b>{d.pageCount}</b></div><div className="rp-stat"><span>切片</span><b>{d.chunks.length}</b></div><div className="rp-stat"><span>导入时间</span><b>{fmtDate(d.importedAt)}</b></div>
          {d.sourceLiteratureId && <div className="rp-stat"><span>文献来源</span><Link to={`/c/${cid}/research/literature/${d.sourceLiteratureId}`}>查看原文</Link></div>}
        </Card>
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
  const [subscribed, setSubscribed] = useState(false);
  const [subject, setSubject] = useState(''); const [major, setMajor] = useState(''); const [sourceType, setSourceType] = useState(''); const [qtext, setQtext] = useState(''); const [page, setPage] = useState(1);
  const [view, setView] = useState<LibraryView>('list');
  const q = useQuery({ queryKey: ['public', cid, subject, major, sourceType, qtext, page, subscribed], placeholderData: keepPreviousData, queryFn: () => api.kb.public(cid, { subject: subject || undefined, major: major || undefined, sourceType: sourceType || undefined, q: qtext || undefined, subscribed: subscribed || undefined, page, pageSize: 10 }) });
  const { run, busy } = useAsyncAction();
  function subscribe(item: { id: string; subscribed: boolean }) {
    return run(() => item.subscribed ? api.kb.unsubscribe(cid, item.id) : api.kb.subscribe(cid, item.id), item.subscribed ? '已取消订阅' : '已订阅');
  }
  return <div>
    <PageHeader eyebrow="内容资源 · 公共库" title="公共库" sub="按学科、专业与标题查找课程资源。" actions={<Link className="btn" to={`/c/${cid}/content/kb`}>返回知识库</Link>} />
    <div className="pill-tabs" style={{ marginBottom: 12 }}><button className={!subscribed ? 'active' : ''} onClick={() => { setSubscribed(false); setPage(1); }}>全部资源</button><button className={subscribed ? 'active' : ''} onClick={() => { setSubscribed(true); setPage(1); }}>我的订阅</button></div>
    <FilterBar actions={<button className="btn" onClick={() => { setSubject(''); setMajor(''); setSourceType(''); setQtext(''); setPage(1); }}>重置筛选</button>}>
      <Field label="学科"><select className="select" value={subject} onChange={(e) => { setSubject(e.target.value); setPage(1); }}><option value="">全部学科</option>{['法学','公安学','刑事科学技术','侦查学','治安学','网络安全与执法'].map((s) => <option key={s}>{s}</option>)}</select></Field>
      <Field label="专业"><select className="select" value={major} onChange={(e) => { setMajor(e.target.value); setPage(1); }}><option value="">全部专业</option>{['侦查学','刑事科学技术','法学','治安学','公安管理学','网络安全与执法'].map((s) => <option key={s}>{s}</option>)}</select></Field>
      <Field label="分区"><select className="select" value={sourceType} onChange={(e) => { setSourceType(e.target.value); setPage(1); }}><option value="">全部</option><option>单位库</option><option>公共库</option></select></Field>
      <Field label="检索"><input className="input" value={qtext} onChange={(e) => { setQtext(e.target.value); setPage(1); }} placeholder="资源标题" /></Field>
    </FilterBar>
    <div className="grid grid-4" style={{ marginBottom: 12 }}><StatCard label="总条数" value={q.data?.total ?? 0} unit="条" /><StatCard label="单位库" value={q.data?.units ?? 0} unit="条" /><StatCard label="公共库" value={q.data?.public ?? 0} unit="条" /><StatCard label="已订阅" value={q.data?.subscriptionCount ?? 0} unit="条" /></div>
    <Card title="馆藏资源">
      <LibraryViewSwitcher view={view} onChange={setView} />
      {q.isLoading ? <Loading /> : q.isError ? <StateView kind="error" /> : view === 'list' ? <DataTable rows={q.data?.items ?? []} rowKey={(r: any) => r.id} columns={[
        { key: 'id', title: '编号', render: (r: any) => <span className="mono">{r.id}</span> },
        { key: 'title', title: '标题' }, { key: 'subject', title: '学科' }, { key: 'major', title: '专业' },
        { key: 'sourceType', title: '分区', render: (r: any) => <span className={cx('tag', r.sourceType === '单位库' ? 'blue' : 'gray')}>{r.sourceType}</span> },
        { key: 'year', title: '年份', align: 'right' }, { key: 'unit', title: '来源单位' },
        { key: 'subscribed', title: '订阅', render: (r: any) => <button className="link-btn" disabled={busy || q.isPlaceholderData} onClick={() => subscribe(r)}>{r.subscribed ? '取消订阅' : '订阅'}</button> }
      ]} /> : q.data?.items.length ? <div className="grid grid-3">{q.data.items.map((item: PublicItem) =>
        <Card key={item.id} title={item.title} meta={`${item.subject} · ${item.major}`} actions={<span className="tag blue">{item.sourceType}</span>}>
          <div className="rp-stat"><span>来源单位</span><b>{item.unit}</b></div>
          <div className="rp-stat"><span>年份</span><b>{item.year}</b></div>
          <button className="btn btn-sm" disabled={busy || q.isPlaceholderData} onClick={() => subscribe(item)}>{item.subscribed ? '取消订阅' : '订阅'}</button>
        </Card>)}</div> : <StateView kind="empty" title="没有符合筛选条件的资源" />}
      <Pagination page={page} pageSize={10} total={q.data?.total ?? 0} onPage={setPage} />
      <div className="caption" style={{ marginTop: 8 }}>标题与元数据由课程团队整理；资源全文以资源方提供的文件为准。</div>
    </Card>
  </div>;
}
