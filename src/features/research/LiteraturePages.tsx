import { Fragment, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { PageRequestError } from '@/components/PageRequestError';
import { PageHeader, Card, Loading, StateView, Field, cx, useToast } from '@/components/ui';
import { useAsyncAction, useCid } from '../common';
import { downloadBlob, generatePdf } from '@/lib/pdf';
import { businessValueLabel, literatureStatusLabel } from '@/data/labels';
import type { Literature, LiteratureFigure, LiteraturePage } from '@/types/domain';
import './literature.css';

function FigureView({ figure }: { figure?: LiteratureFigure }) {
  const [asTable, setAsTable] = useState(false);
  if (!figure) return null;
  return <div className="literature-figure">
    <div className="between"><b>{figure.title}</b>{figure.data && <button className="btn btn-sm" onClick={() => setAsTable(!asTable)}>{asTable ? '查看图表' : '查看数据表'}</button>}</div>
    {figure.unit && <div className="caption">单位 {figure.unit}</div>}
    {figure.kind === 'bar' && figure.data && (asTable ? <div className="table-wrap"><table className="data"><thead><tr><th>类别</th><th>数量（{figure.unit}）</th></tr></thead><tbody>{figure.data.map((point) => <tr key={point.label}><td>{point.label}</td><td>{point.value}</td></tr>)}</tbody></table></div> : <div className="figure-bars">{figure.data.map((point) => <div key={point.label} className="figure-bar-row"><span>{point.label}</span><div className="bar-track"><div className="bar-fill" style={{ width: `${(point.value / Math.max(...figure.data!.map((x) => x.value), 1)) * 100}%` }} /></div><b>{point.value}</b></div>)}</div>)}
    {figure.kind === 'flow' && figure.steps && <div className="figure-flow">{figure.steps.map((step, index) => <Fragment key={step}><span className="figure-step">{step}</span>{index < figure.steps!.length - 1 && <span className="figure-arrow" aria-hidden="true">→</span>}</Fragment>)}</div>}
    {figure.kind === 'table' && figure.columns && <div className="table-wrap"><table className="data"><thead><tr>{figure.columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead><tbody>{(figure.rows ?? []).map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>}
  </div>;
}

export function LiteratureListPage() {
  const cid = useCid();
  const q = useQuery({ queryKey: ['literatures', cid], queryFn: () => api.research.literatures(cid) });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="教学资源 · 文献阅读" title="文献阅读" sub="按目录阅读课程资料，检索原文并下载完整讲义。" />
    <div className="grid grid-2">{q.data?.map((l) => <Card key={l.id} title={l.title} meta={`${l.language === 'zh' ? '中文' : '英文'} · ${l.pageCount} 页 · ${l.category}`} actions={<span className="tag green">{literatureStatusLabel(l.status)}</span>}>
      <p>{l.authors}</p><Link className="btn btn-primary" to={`/c/${cid}/research/literature/${l.id}`}>打开阅读</Link>
    </Card>)}</div>
  </div>;
}

const entityKinds = { person: '人物', org: '机构', place: '地名' } as const;
type EntityKind = keyof typeof entityKinds;
const entityTerms: Record<EntityKind, string[]> = {
  person: ['先期到达现场的民警', '见证人', '被访问人', '讯问人', '侦查员', '发现人', '被害人'],
  org: ['云南警官学院', '公安机关', '人民检察院', '人民法院'],
  place: ['昆明', '玉溪', '云南']
};
function title(page: LiteraturePage) { return page.title.replace(/^\d+\.\s*/, ''); }
function foundTerms(literature: Literature) {
  return (Object.keys(entityTerms) as EntityKind[]).flatMap((type) => entityTerms[type].map((term) => {
    const locations = literature.pages.flatMap((page) => page.paragraphs.flatMap((paragraph, index) => {
      const offsets: number[] = [];
      for (let at = paragraph.indexOf(term); at >= 0; at = paragraph.indexOf(term, at + term.length)) offsets.push(at);
      return offsets.map((offset) => ({ page: page.pageNo, paragraph: index, offset, text: paragraph }));
    }));
    return { type, term, locations };
  })).filter((entity) => entity.locations.length);
}
type Entity = ReturnType<typeof foundTerms>[number];

function highlight(text: string, word: string) {
  if (!word) return text;
  return text.split(word).map((part, index) => <Fragment key={index}>{index > 0 && <mark>{word}</mark>}{part}</Fragment>);
}

function extractAnswers(pages: LiteraturePage[], question: string) {
  const normalized = question.replace(/^(请描述|请概括|请说明)/, '').replace(/[？?：:。\s]/g, '');
  const terms = [...new Set(normalized.match(/[\u4e00-\u9fff]{2}/g) ?? normalized.toLowerCase().split(/\W+/).filter(Boolean))];
  return pages.map((page) => {
    const allText = `${title(page)} ${page.paragraphs.join(' ')}`.toLowerCase();
    const score = terms.reduce((sum, term) => sum + (allText.includes(term) ? 1 : 0), 0);
    return { page, score };
  }).filter((hit) => hit.score > 0).sort((a, b) => b.score - a.score).slice(0, 3).map((hit) => hit.page);
}

export function LiteratureReaderPage() {
  const cid = useCid(); const { lid = 'LIT-001' } = useParams();
  const q = useQuery({ queryKey: ['literature', cid, lid], queryFn: () => api.research.literature(cid, lid, 1) });
  const { push } = useToast();
  const { run } = useAsyncAction();
  const [page, setPage] = useState(1);
  const [panel, setPanel] = useState(false);
  const [tool, setTool] = useState('ask');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<LiteraturePage[] | null>(null);
  const [defaultQuestions, setDefaultQuestions] = useState<string[]>([]);
  const [term, setTerm] = useState<Entity>();
  const [kind, setKind] = useState<EntityKind | ''>('');
  const [tocSearch, setTocSearch] = useState('');
  const [search, setSearch] = useState('');
  const [marked, setMarked] = useState('');
  const [activeParagraph, setActiveParagraph] = useState<number>();
  const [view, setView] = useState<'mindmap' | 'markdown'>('mindmap');
  const [summaryPages, setSummaryPages] = useState<number[]>([]);
  const [chapter, setChapter] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);
  const entities = useMemo(() => q.data ? foundTerms(q.data) : [], [q.data]);
  useEffect(() => {
    if (!q.data) return;
    setPage(1); setMarked(''); setQuestion(''); setAnswer(null); setTerm(undefined); setSummaryPages([]);
    const pages = q.data.pages;
    const choices = pages.map((page) => title(page));
    const prompts: string[] = [];
    for (let i = 0; i < 3 && choices.length; i += 1) {
      const selectedTitle = choices.splice(Math.floor(Math.random() * choices.length), 1)[0];
      prompts.push(q.data.language === 'zh' ? `请说明${selectedTitle}的要点。` : `Explain ${selectedTitle}.`);
    }
    setDefaultQuestions(prompts);
  }, [q.data]);
  useEffect(() => {
    if (activeParagraph !== undefined) document.getElementById(`literature-paragraph-${activeParagraph}`)?.scrollIntoView({ block: 'center' });
  }, [page, activeParagraph]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <PageRequestError query={q} back={<Link className="btn" to={'/c/' + cid + '/research/literature'}>返回文献列表</Link>} />;
  const d = q.data;
  const pageData = d.pages.find((p) => p.pageNo === page);
  const toc = d.pages.filter((p, index) => d.pages.findIndex((other) => title(other) === title(p)) === index && title(p).toLowerCase().includes(tocSearch.toLowerCase()));
  const searchResults = search.trim() ? d.pages.flatMap((p) => p.paragraphs.map((text, index) => ({ page: p.pageNo, index, text }))).filter((entry) => entry.text.toLowerCase().includes(search.trim().toLowerCase())) : [];
  const summaries = d.pages.filter((p) => summaryPages.includes(p.pageNo)).map((p) => ({ page: p.pageNo, title: title(p), text: p.paragraphs.map((line) => line.split(/(?<=[。.!?！])/)[0]).join(' ') }));
  const quizzes = d.generatedQuizzes.filter((quiz) => !chapter || quiz.chapter === chapter);
  function jump(pageNo: number, word = '', paragraph?: number) { setPage(pageNo); setMarked(word); setActiveParagraph(paragraph); }
  function ask(text: string) { setQuestion(text); setAnswer(extractAnswers(d.pages, text)); }
  async function downloadPdf() {
    setPdfBusy(true);
    try {
      const info = await run(() => api.research.pdfInfo(cid, lid));
      if (!info) return;
      const document = await generatePdf(info.pages, info.pdfFileName, info.title);
      downloadBlob(document.blob, info.pdfFileName);
      push('success', `已生成 ${info.pageCount} 页 PDF`);
    } catch (e) { push('error', e instanceof Error ? e.message : 'PDF 生成失败，请重试'); }
    finally { setPdfBusy(false); }
  }
  return <div>
    <PageHeader eyebrow="教学资源 · 文献阅读" title={d.title} sub={`${d.authors} · ${d.language === 'zh' ? '中文' : '英文'} · ${d.pageCount} 页`} actions={<><Link className="btn" to={`/c/${cid}/research/literature`}>返回列表</Link><button className="btn" disabled={pdfBusy} onClick={() => void downloadPdf()}>{pdfBusy ? '生成 PDF 中…' : '下载 PDF'}</button><button className="btn btn-primary" onClick={() => setPanel(!panel)} aria-expanded={panel}>{panel ? '收起阅读工具' : '阅读工具'}</button></>} />
    <div className={cx('reader-layout', !panel && 'reader-panel-closed')}>
      <aside className="reader-toc">
        <Card title="目录"><Field label="检索章节"><input className="input" value={tocSearch} onChange={(e) => setTocSearch(e.target.value)} /></Field><div style={{ maxHeight: 520, overflowY: 'auto', marginTop: 8 }}>{toc.map((p) => <button key={p.pageNo} className={cx('toc-item', page === p.pageNo && 'active')} onClick={() => jump(p.pageNo)}>{p.pageNo}. {title(p)}</button>)}</div></Card>
      </aside>
      <main className="reader-body">
        <div className="between"><div className="caption">第 {page} / {d.pageCount} 页</div></div>
        <h2>{pageData && title(pageData)}</h2>
        {pageData?.paragraphs.map((text, i) => <p key={i} id={`literature-paragraph-${i}`}>{highlight(text, marked)}</p>)}
        <FigureView key={page} figure={pageData?.figure} />
        <div className="row" style={{ marginTop: 16 }}><button className="btn" disabled={page <= 1} onClick={() => jump(page - 1)}>上一页</button><button className="btn" disabled={page >= d.pageCount} onClick={() => jump(page + 1)}>下一页</button></div>
      </main>
      {panel && <aside className="reader-tools">
        <Card title="阅读工具">
          <div className="pill-tabs" style={{ marginBottom: 10, flexWrap: 'wrap' }}>{[{ key: 'ask', label: '问答' }, { key: 'word', label: '词云' }, { key: 'summary', label: '摘要' }, { key: 'quiz', label: '试题' }, { key: 'search', label: '检索' }, ...(d.translation.length ? [{ key: 'trans', label: '对照译文' }] : [])].map((item) => <button key={item.key} className={tool === item.key ? 'active' : ''} onClick={() => setTool(item.key)}>{item.label}</button>)}</div>
          {tool === 'ask' && <div className="stack">
            {defaultQuestions.map((text) => <button key={text} className="toc-item" onClick={() => ask(text)}>{text}</button>)}
            <Field label="向文献提问"><textarea className="textarea" value={question} onChange={(e) => setQuestion(e.target.value)} /></Field>
            <button className="btn btn-primary" disabled={!question.trim()} onClick={() => ask(question)}>查找原文依据</button>
            {answer && (answer.length ? answer.map((p) => <div key={p.pageNo} className="notice"><button className="link-btn" onClick={() => jump(p.pageNo)}>第 {p.pageNo} 页 · {title(p)}</button><p>{p.paragraphs[0]}</p></div>) : <div className="notice">未找到相关段落。可缩短问题或更换关键词。</div>)}
          </div>}
          {tool === 'word' && <div className="stack">
            <Field label="实体类型"><select className="select" value={kind} onChange={(e) => { setKind(e.target.value as EntityKind | ''); setTerm(undefined); }}><option value="">全部</option>{Object.entries(entityKinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field>
            <div className="wordcloud">{entities.filter((entity) => !kind || entity.type === kind).map((entity) => <button key={entity.term} className={cx('word', entity.type)} style={{ fontSize: 13 + Math.min(12, entity.locations.length) }} onClick={() => setTerm(entity)}>{entity.term}</button>)}</div>
            {term && <div className="notice"><b>{term.term} · {entityKinds[term.type]}</b><p>出现 {term.locations.length} 次</p>{term.locations.map((location) => <button key={`${location.page}-${location.paragraph}-${location.offset}`} className="toc-item" onClick={() => jump(location.page, term.term, location.paragraph)}>第 {location.page} 页，第 {location.paragraph + 1} 段 · {highlight(location.text.slice(Math.max(0, location.offset - 15), location.offset + term.term.length + 20), term.term)}</button>)}</div>}
          </div>}
          {tool === 'summary' && <div className="stack">
            <Field label="选择待提取章节"><select className="select" multiple size={5} value={summaryPages.map(String)} onChange={(e) => setSummaryPages(Array.from(e.target.selectedOptions, (option) => Number(option.value)))}>{d.pages.map((p) => <option key={p.pageNo} value={p.pageNo}>{title(p)}</option>)}</select></Field>
            <div className="pill-tabs"><button className={view === 'mindmap' ? 'active' : ''} onClick={() => setView('mindmap')}>脑图</button><button className={view === 'markdown' ? 'active' : ''} onClick={() => setView('markdown')}>Markdown</button></div>
            {view === 'mindmap' ? <div className="mindmap"><b>{d.title}</b><ul>{summaries.map((item) => <li key={item.page}><button className="link-btn" onClick={() => jump(item.page)}>{item.title}</button><ul><li>{item.text}</li></ul></li>)}</ul></div> : <pre className="mindmap" style={{ whiteSpace: 'pre-wrap' }}>{summaries.map((item) => `## ${item.title}\n${item.text}\n`).join('\n')}</pre>}
          </div>}
          {tool === 'quiz' && <div className="stack"><Field label="按章节筛选"><select className="select" value={chapter} onChange={(e) => setChapter(e.target.value)}><option value="">全部章节</option>{[...new Set(d.generatedQuizzes.map((quiz) => quiz.chapter))].map((entry) => <option key={entry}>{entry}</option>)}</select></Field>{quizzes.map((quiz) => <div key={quiz.id} className="notice"><b>{quiz.stem}</b><p>{businessValueLabel(quiz.type, '测验')} · 答案 {quiz.answer}</p><button className="link-btn" onClick={() => jump(quiz.page)}>查看第 {quiz.page} 页</button></div>)}</div>}
          {tool === 'search' && <div className="stack"><Field label="全文检索"><input className="input" value={search} onChange={(e) => setSearch(e.target.value)} /></Field>{search.trim() && (searchResults.length ? searchResults.map((item) => <button key={`${item.page}-${item.index}`} className="toc-item" onClick={() => jump(item.page, search.trim(), item.index)}>第 {item.page} 页 · {item.text.slice(0, 85)}</button>) : <div className="notice">未找到匹配段落。</div>)}</div>}
          {tool === 'trans' && <div className="translation-grid">{d.translation.map(({ source: original, target: translated }, i) => <Fragment key={i}><div>{original}</div><div>{translated}</div></Fragment>)}</div>}
        </Card>
      </aside>}
    </div>
  </div>;
}
