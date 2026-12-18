import { Fragment, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { PageHeader, Card, Loading, StateView, AiBadge, ReviewBadge, InfoNote, Field, DataTable, cx, useToast } from '@/components/ui';
import { useAsyncAction, useCid } from '../common';
import { downloadBlob, generatePdf } from '@/lib/pdf';
import { businessValueLabel, literatureStatusLabel } from '@/data/labels';
import type { LiteratureFigure } from '@/types/domain';

function FigureView({ figure }: { figure?: LiteratureFigure }) {
  if (!figure) return null;
  return <div className="literature-figure">
    <div className="between"><b>{figure.title}</b>{figure.unit && <span className="caption">单位：{figure.unit}</span>}</div>
    {figure.kind === 'bar' && figure.data && <div className="figure-bars">{figure.data.map((d) => <div key={d.label} className="figure-bar-row"><span>{d.label}</span><div className="bar-track"><div className="bar-fill" style={{ width: `${(d.value / Math.max(...figure.data!.map((x) => x.value), 1)) * 100}%` }} /></div><b>{d.value}</b></div>)}</div>}
    {figure.kind === 'flow' && figure.steps && <div className="figure-flow">{figure.steps.map((s, i) => <Fragment key={s}><span className="figure-step">{s}</span>{i < figure.steps!.length - 1 && <span className="figure-arrow" aria-hidden="true">→</span>}</Fragment>)}</div>}
    {figure.kind === 'table' && figure.columns && <div className="table-wrap"><table className="data"><thead><tr>{figure.columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead><tbody>{(figure.rows ?? []).map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>}
  </div>;
}

export function LiteratureListPage() {
  const cid = useCid();
  const q = useQuery({ queryKey: ['literatures', cid], queryFn: () => api.research.literatures(cid) });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="AI 科研助手 · 文献阅读" title="文献阅读" sub="2 篇课程资料；中文讲义 18 页并配有图表，支持目录跳转与 PDF 下载。" />
    <div className="grid grid-2">{q.data?.map((l: any) => <Card key={l.id} title={l.title} meta={`${l.id} · ${l.language === 'zh' ? '中文' : '英文'} · ${l.pageCount} 页 · ${l.category}`} actions={<span className="tag green">{literatureStatusLabel(l.status)}</span>}>
      <div className="grid grid-3" style={{ gap: 8 }}><div><div className="caption">作者</div><b style={{ fontSize: 13 }}>{l.authors}</b></div><div><div className="caption">页数</div><b>{l.pageCount}</b></div><div><div className="caption">语言</div><b>{l.language === 'zh' ? '中文' : '英文'}</b></div></div>
      <div className="row" style={{ marginTop: 8 }}><AiBadge source="cached" /><ReviewBadge status={l.reviewStatus} /></div>
      <div className="btn-row" style={{ marginTop: 10 }}><Link className="btn btn-primary" to={`/c/${cid}/research/literature/${l.id}`}>打开阅读</Link><span className="caption">支持目录跳转与图表查看</span></div>
    </Card>)}</div>
    <div style={{ marginTop: 12 }}><InfoNote>文献为自制、无版权风险的课程讲义；PDF 由浏览器按页面图生成，文本不可检索，属于已知限制。</InfoNote></div>
  </div>;
}

export function LiteratureReaderPage() {
  const cid = useCid(); const { lid = 'LIT-001' } = useParams();
  const [page, setPage] = useState(1); const [tool, setTool] = useState('ask');
  const q = useQuery({ queryKey: ['literature', cid, lid, page], queryFn: () => api.research.literature(cid, lid, page) });
  const { run, busy } = useAsyncAction();
  const { push } = useToast();
  const [question, setQuestion] = useState('本文的核心研究问题是什么？'); const [answer, setAnswer] = useState<any>(null);
  const [term, setTerm] = useState<any>(null); const [searchQ, setSearchQ] = useState(''); const [searchRes, setSearchRes] = useState<any[] | null>(null);
  const [view, setView] = useState<'mindmap' | 'markdown'>('mindmap'); const [chapter, setChapter] = useState(''); const [quizType, setQuizType] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);
  useEffect(() => { if (q.data) setPage(q.data.currentPage); }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data; const pageData = d.page; const quizzes = d.generatedQuizzes.filter((x: any) => (!chapter || x.chapter === chapter) && (!quizType || x.type === quizType));
  async function ask(text = question) { const r = await run(() => api.research.ask(cid, lid, text), '已生成带页码依据的回答'); if (r) setAnswer(r); }
  async function search() { if (!searchQ.trim()) return; const r = await api.research.search(cid, lid, searchQ); setSearchRes(r.results); }
  async function downloadPdf() {
    setPdfBusy(true);
    try {
      const info = await api.research.pdfInfo(cid, lid);
      const doc = await generatePdf(info.pages, info.pdfFileName, info.title);
      downloadBlob(doc.blob, info.pdfFileName);
      push('success', `已生成 PDF（${info.pageCount} 页）`);
    } catch (e: any) { push('error', e?.message ?? 'PDF 生成失败，请重试或使用打印'); }
    finally { setPdfBusy(false); }
  }
  return <div>
    <PageHeader eyebrow="AI 科研助手 · 文献阅读" title={d.title} id={lid} sub={`${d.authors} · ${d.language === 'zh' ? '中文' : '英文'} · ${d.pageCount} 页 · 课程讲义`} actions={<><button className="btn" disabled={pdfBusy} onClick={() => { void downloadPdf(); }}>{pdfBusy ? 'PDF 生成中…' : '下载 PDF'}</button><Link className="btn" to={`/c/${cid}/research/literature`}>返回列表</Link></>} />
    <div className="reader-layout">
      <aside className="reader-toc">
        <Card title="目录" meta={`${d.pageCount} 页`}><div style={{ maxHeight: 560, overflowY: 'auto' }}>{d.pages.map((p: any) => <button key={p.pageNo} className={cx('toc-item', page === p.pageNo && 'active')} onClick={() => setPage(p.pageNo)}>{p.pageNo}. {p.title.replace(/^\d+\.\s*/, '')}</button>)}</div></Card>
        <div className="caption" style={{ marginTop: 8 }}>点击任一条跳转到对应页。</div>
      </aside>
      <main className="reader-body">
        <div className="between"><div className="caption">第 {page} 页</div><span className="tag">第 {page} / {d.pageCount} 页</span></div>
        <h2 style={{ margin: '10px 0 14px' }}>{pageData?.title}</h2>
        {pageData?.paragraphs.map((p: string, i: number) => <p key={i}>{p}</p>)}
        <FigureView figure={pageData?.figure} />
        <div className="row" style={{ marginTop: 16 }}><button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>上一页</button><span className="caption">{page} / {d.pageCount}</span><button className="btn" disabled={page >= d.pageCount} onClick={() => setPage(page + 1)}>下一页</button></div>
        <div className="divider" />
        <div className="caption">引用页码：{d.pages[Math.min(d.pages.length - 1, page - 1)]?.pageNo}；PDF 与页面使用同一份讲义内容。</div>
      </main>
      <aside className="reader-tools">
        <Card title="AI 阅读工具" meta="问答 / 词云 / 摘要 / 试题 / 检索 / 翻译">
          <div className="pill-tabs" style={{ marginBottom: 10, flexWrap: 'wrap' }}>{[{ key: 'ask', label: '问答' }, { key: 'word', label: '词云' }, { key: 'summary', label: '摘要' }, { key: 'quiz', label: '试题' }, { key: 'search', label: '检索' }, { key: 'trans', label: '翻译' }].map((t) => <button key={t.key} className={tool === t.key ? 'active' : ''} onClick={() => setTool(t.key)}>{t.label}</button>)}</div>
          {tool === 'ask' && <div>
            <div className="caption" style={{ marginBottom: 4 }}>默认问题</div>
            <div className="stack" style={{ gap: 4 }}>{d.defaultQuestions.map((qq: string) => <button key={qq} className="toc-item" onClick={() => { setQuestion(qq); ask(qq); }}>{qq}</button>)}</div>
            <Field label="自问"><textarea className="textarea" value={question} onChange={(e) => setQuestion(e.target.value)} /></Field>
            <button className="btn btn-primary" style={{ width: '100%', marginTop: 6 }} disabled={busy} onClick={() => ask()}>{busy ? '生成中…' : '提问'}</button>
            {answer && <div style={{ marginTop: 10 }}><div className="notice">{answer.answer}</div>{answer.table && <DataTable rows={answer.table} columns={Object.keys(answer.table[0] ?? {}).map((k) => ({ key: k, title: k }))} />}<div className="caption" style={{ marginTop: 4 }}>依据页码：{answer.citations?.[0]?.page}；{answer.noEvidence ? '未找到直接依据，已谨慎归纳' : '命中原文'}</div><div className="row" style={{ marginTop: 4 }}><AiBadge source="cached" /><ReviewBadge status="pending" /></div></div>}
          </div>}
          {tool === 'word' && <div>
            <div className="caption">三类词云：人物 / 机构 / 地名</div>
            <div className="wordcloud">{d.wordCloud.map((w: any) => <button key={w.term} className={cx('word', w.type)} style={{ fontSize: 12 + Math.min(12, w.count / 2) }} onClick={() => setTerm(w)}>{w.term}</button>)}</div>
            {term && <div className="notice" style={{ marginTop: 8 }}><b>{term.term}</b> · {term.type === 'person' ? '人物' : term.type === 'org' ? '机构' : '地名'}<div>出现 {term.count} 次 · 页码 {term.pages.join(', ')}</div><div className="caption">原文：{term.context}</div><button className="btn btn-sm" style={{ marginTop: 6 }} onClick={() => setPage(term.pages[0])}>跳转页码</button></div>}
          </div>}
          {tool === 'summary' && <div>
            <div className="pill-tabs" style={{ marginBottom: 8 }}><button className={view === 'mindmap' ? 'active' : ''} onClick={() => setView('mindmap')}>脑图</button><button className={view === 'markdown' ? 'active' : ''} onClick={() => setView('markdown')}>Markdown</button></div>
            {view === 'mindmap' ? <div className="mindmap">{d.mindmap}</div> : <pre className="mindmap" style={{ whiteSpace: 'pre-wrap' }}>{d.mindmap}</pre>}
            <div className="stack" style={{ gap: 6, marginTop: 10 }}>{d.summaries.map((s: any) => <div key={s.chapter}><b style={{ fontSize: 13 }}>{s.chapter}</b><div className="caption">{s.text}（页码 {s.pages.join(', ')}）</div></div>)}</div>
          </div>}
          {tool === 'quiz' && <div>
            <div className="row" style={{ marginBottom: 6 }}><select className="select" value={chapter} onChange={(e) => setChapter(e.target.value)}><option value="">全部章节</option>{[...new Set(d.generatedQuizzes.map((x: any) => x.chapter))].map((c: any) => <option key={c}>{c}</option>)}</select><select className="select" value={quizType} onChange={(e) => setQuizType(e.target.value)}><option value="">全部题型</option><option>单选</option><option>多选</option><option>判断</option></select></div>
            <div className="stack" style={{ gap: 6 }}>{quizzes.map((qq: any) => <div key={qq.id} className="card card-pad" style={{ boxShadow: 'none', padding: 8 }}><div className="between"><b style={{ fontSize: 12 }}>{qq.stem}</b><span className="tag">{businessValueLabel(qq.type, '测验')}</span></div><div className="caption">答案：{qq.answer} · 页码 {qq.page}</div></div>)}</div>
          </div>}
          {tool === 'search' && <div><div className="row"><input className="input" value={searchQ} onChange={(e) => setSearchQ(e.target.value)} placeholder="全文检索关键词" onKeyDown={(e) => { if (e.key === 'Enter') search(); }} /><button className="btn" onClick={search}>检索</button></div>{searchRes && <div className="stack" style={{ gap: 6, marginTop: 8 }}>{searchRes.length === 0 ? <StateView kind="empty" title="无命中" description="换一个关键词试试。" /> : searchRes.map((r: any, i: number) => <button key={i} className="toc-item" onClick={() => setPage(r.page)}><b>第 {r.page} 页</b> · {r.text.slice(0, 60)}…</button>)}</div>}<div className="caption" style={{ marginTop: 6 }}>命中后跳转到对应页。</div></div>}
          {tool === 'trans' && <div>{d.translation.length === 0 ? <StateView kind="empty" title="中文讲义无需翻译" description="英文文献提供左右分栏逐段对照。" /> : <div className="translation-grid">{d.translation.map((t: any, i: number) => <Fragment key={i}><div style={{ fontSize: 12 }}>{t.source}<div className="caption">第 {t.page} 页</div></div><div style={{ fontSize: 12 }}>{t.target}<div className="caption">对照译文</div></div></Fragment>)}</div>}<div className="caption" style={{ marginTop: 6 }}>翻译服务不可用时保留原文。</div></div>}
        </Card>
        <div className="caption" style={{ marginTop: 8 }}>AI 生成内容带标识；未审核不得导出为正式成果。</div>
      </aside>
    </div>
  </div>;
}
