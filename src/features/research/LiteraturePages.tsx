import { Fragment, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageRequestError } from '@/components/PageRequestError';
import { PageHeader, Card, Loading, StateView, Field, Modal, cx, useToast } from '@/components/ui';
import { useAsyncAction, useCid } from '../common';
import { downloadBlob, generatePdf } from '@/lib/pdf';
import type { Literature, LiteratureFigure } from '@/types/domain';
import { chapterQuizzes, chapterTitle, entityKinds, extractDigest, foundTerms, literaturePassages, relevantPassages, safeUrl, type EntityKind, type LiteratureEntity, type Passage } from './literatureTools';
import { extractLiteratureConcepts, literatureConceptMarkdown, type LiteratureEvidence } from './literatureConcepts';
import { LiteratureMindMap } from './LiteratureMindMap';
import { LiteratureDelivery } from './LiteratureDelivery';
import './literature.css';

function FigureView({ figure, active }: { figure?: LiteratureFigure; active: boolean }) {
  const [asTable, setAsTable] = useState(false);
  if (!figure) return null;
  return <div className={cx('literature-figure', active && 'reader-figure-active')} id="literature-figure">
    <div className="between"><b>{figure.title}</b>{figure.data && <button className="btn btn-sm" onClick={() => setAsTable(!asTable)}>{asTable ? '查看图表' : '查看数据表'}</button>}</div>
    {figure.unit && <div className="caption">单位 {figure.unit}</div>}
    {figure.kind === 'bar' && figure.data && (asTable ? <div className="table-wrap"><table className="data"><thead><tr><th>类别</th><th>数量（{figure.unit}）</th></tr></thead><tbody>{figure.data.map((point) => <tr key={point.label}><td>{point.label}</td><td>{point.value}</td></tr>)}</tbody></table></div> : <div className="figure-bars">{figure.data.map((point) => <div key={point.label} className="figure-bar-row"><span>{point.label}</span><div className="bar-track"><div className="bar-fill" style={{ width: `${(point.value / Math.max(...figure.data!.map((x) => x.value), 1)) * 100}%` }} /></div><b>{point.value}</b></div>)}</div>)}
    {figure.kind === 'flow' && figure.steps && <div className="figure-flow">{figure.steps.map((step, index) => <Fragment key={step}><span className="figure-step">{step}</span>{index < figure.steps!.length - 1 && <span className="figure-arrow" aria-hidden="true">→</span>}</Fragment>)}</div>}
    {figure.kind === 'table' && figure.columns && <div className="table-wrap"><table className="data"><thead><tr>{figure.columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead><tbody>{(figure.rows ?? []).map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>}
  </div>;
}

export function LiteratureListPage() {
  const cid = useCid();
  const user = useSession((state) => state.user);
  const student = user?.role === 'student';
  const navigate = useNavigate();
  const [importOpen, setImportOpen] = useState(false);
  const { run, busy } = useAsyncAction();
  const q = useQuery({ queryKey: ['literatures', cid, user?.account], queryFn: () => api.research.literatures(cid), refetchOnMount: 'always', refetchOnWindowFocus: true, refetchInterval: student ? 15000 : false });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  const items = q.data ?? [];
  return <div>
    <PageHeader eyebrow="教学资源" title={student ? '课程文献' : '文献阅读'} sub="按目录阅读课程资料，检索原文并下载阅读稿。"
      actions={!student && <button className="btn btn-primary" onClick={() => setImportOpen(true)}>导入文献</button>} />
    {items.length ? <div className="grid grid-2">{items.map((l) => <Card key={l.id} title={l.title} meta={`${l.language === 'zh' ? '中文' : '英文'} · ${l.pageCount} 页 · ${l.category}`}
      actions={!student && <span className={cx('tag', l.publishedToStudents ? 'green' : 'gray')}>{l.publishedToStudents ? '已向学生发布' : '未向学生发布'}</span>}>
      <div className="stack">
        {l.authors && <p>{l.authors}</p>}
        <div className="btn-row">
          <Link className="btn btn-primary" to={`/c/${cid}/research/literature/${l.id}`}>打开阅读</Link>
          {!student && <button className="btn" disabled={busy} onClick={() => void run(
            () => api.research.publishLiterature(cid, l.id, !l.publishedToStudents), l.publishedToStudents ? '已撤回课程文献' : '已向学生发布文献'
          )}>{l.publishedToStudents ? '撤回发布' : '发布给学生'}</button>}
        </div>
      </div>
    </Card>)}</div> : <StateView kind="empty" title={student ? '暂无已发布的课程文献' : '暂无课程文献'} />}
    {importOpen && <LiteratureImportDialog cid={cid} onClose={() => setImportOpen(false)} onImported={(id) => navigate(`/c/${cid}/research/literature/${id}`)} />}
  </div>;
}

function LiteratureImportDialog({ cid, onClose, onImported }: { cid: string; onClose: () => void; onImported: (id: string) => void }) {
  const { run, busy, error, setError } = useAsyncAction();
  const [parsing, setParsing] = useState(false);
  const [draft, setDraft] = useState<{ title: string; authors: string; language: Literature['language']; content: string; sourceUrl: string }>({ title: '', authors: '', language: 'zh', content: '', sourceUrl: '' });

  async function loadText(file: File) {
    setParsing(true);
    setError(null);
    try {
      if (!/\.(txt|docx)$/i.test(file.name)) throw new Error('请选择 TXT 或 DOCX 文件');
      const { readDetectionFile } = await import('@/features/dedup/parseDocx');
      const content = await readDetectionFile(file);
      setDraft((current) => ({ ...current, content, title: current.title.trim() || file.name.replace(/\.[^.]+$/, '').slice(0, 200) }));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '文件读取失败');
    } finally {
      setParsing(false);
    }
  }

  return <Modal open wide title="导入课程文献" onClose={() => { if (!busy && !parsing) onClose(); }} footer={<>
    <button className="btn" disabled={busy || parsing} onClick={onClose}>取消</button>
    <button className="btn btn-primary" disabled={busy || parsing || !draft.title.trim() || draft.content.trim().length < 30} onClick={async () => {
      const result = await run(() => api.research.importLiterature(cid, draft), '文献已导入');
      if (result) onImported(result.id);
    }}>导入并阅读</button>
  </>}>
    <div className="stack">
      <Field label="文献标题"><input className="input" value={draft.title} maxLength={200} disabled={busy} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></Field>
      <Field label="作者或署名"><input className="input" value={draft.authors} maxLength={200} disabled={busy} onChange={(event) => setDraft({ ...draft, authors: event.target.value })} /></Field>
      <Field label="正文语言"><select className="select" value={draft.language === 'en' ? '英文' : '中文'} disabled={busy} onChange={(event) => setDraft({ ...draft, language: event.target.value === '英文' ? 'en' : 'zh' })}><option>中文</option><option>英文</option></select></Field>
      <Field label="原文来源网址" hint="可填写开放文献或授权原文的网址。"><input className="input" type="url" value={draft.sourceUrl} maxLength={2000} disabled={busy} onChange={(event) => setDraft({ ...draft, sourceUrl: event.target.value })} /></Field>
      <Field label="读取 TXT 或 DOCX 文件"><input type="file" accept=".txt,.docx" disabled={busy || parsing} onChange={(event) => {
        const file = event.target.files?.[0];
        if (file) void loadText(file);
        event.target.value = '';
      }} /></Field>
      {parsing && <span role="status">正在提取正文…</span>}
      <Field label="文献正文" hint="粘贴正文或从文件读取。导入后按阅读页分页。"><textarea className="textarea" value={draft.content} maxLength={50000} rows={9} disabled={busy || parsing} onChange={(event) => setDraft({ ...draft, content: event.target.value })} /></Field>
      {error && <div className="notice danger" role="alert">{error}</div>}
    </div>
  </Modal>;
}


function highlight(text: string, word: string) {
  if (!word) return text;
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.split(new RegExp('(' + escaped + ')', 'gi')).map((part, index) => index % 2 ? <mark key={index}>{part}</mark> : <Fragment key={index}>{part}</Fragment>);
}

function randomQuestions(literature: Literature) {
  const chapters = [...new Map(literature.pages.filter((page) => page.paragraphs.length).map((page) => [chapterTitle(page), page])).values()];
  return Array.from({ length: Math.min(3, chapters.length) }, () => {
    const selected = chapters.splice(Math.floor(Math.random() * chapters.length), 1)[0];
    return {
      page: selected.pageNo,
      text: literature.language === 'zh' ? '请说明“' + chapterTitle(selected) + '”的要点。' : 'Explain ‘' + chapterTitle(selected) + '’.'
    };
  });
}

export function LiteratureReaderPage() {
  const cid = useCid();
  const { lid = 'LIT-001' } = useParams();
  const user = useSession((state) => state.user);
  const student = user?.role === 'student';
  const q = useQuery({ queryKey: ['literature', cid, lid, user?.account], queryFn: () => api.research.literature(cid, lid, 1), refetchOnMount: 'always', refetchOnWindowFocus: true, refetchInterval: student ? 15000 : false });
  const listPath = '/c/' + cid + '/research/literature';
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <PageRequestError query={q} back={<Link className="btn" to={listPath}>返回文献列表</Link>} />;
  return <LiteratureReader key={cid + '/' + lid} cid={cid} d={q.data} listPath={listPath} student={student} />;
}

function LiteratureReader({ cid, d, listPath, student }: { cid: string; d: Literature; listPath: string; student: boolean }) {
  const user = useSession((state) => state.user);
  const { push } = useToast();
  const { run, busy } = useAsyncAction();
  const [position, setPosition] = useState<{ page: number; word: string; paragraph?: number; locate?: 'page' | 'figure' }>({ page: 1, word: '' });
  const { page, word, paragraph } = position;
  const [panel, setPanel] = useState(true);
  const [tool, setTool] = useState('ask');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<Passage[] | null>(null);
  const [defaultQuestions] = useState(() => randomQuestions(d));
  const [term, setTerm] = useState<LiteratureEntity>();
  const [kind, setKind] = useState<EntityKind | ''>('');
  const [tocSearch, setTocSearch] = useState('');
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'list' | 'mindmap' | 'markdown'>('list');
  const [summaryChapter, setSummaryChapter] = useState('');
  const [quizScope, setQuizScope] = useState(() => String(d.pages[0]?.pageNo ?? ''));
  const [generatedQuizzes, setGeneratedQuizzes] = useState<ReturnType<typeof chapterQuizzes> | null>(null);
  const [quizFilter, setQuizFilter] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);
  const entities = useMemo(() => foundTerms(d), [d]);
  const passages = useMemo(() => literaturePassages(d), [d]);
  const conceptMap = useMemo(() => extractLiteratureConcepts(d, summaryChapter ? Number(summaryChapter) : undefined), [d, summaryChapter]);

  useEffect(() => {
    if (!position.locate) return;
    const targetId = position.locate === 'figure' ? 'literature-figure' : paragraph === undefined ? 'literature-reading' : 'literature-paragraph-' + paragraph;
    const target = document.getElementById(targetId);
    target?.scrollIntoView({ block: 'nearest' });
  }, [position, paragraph]);

  const pageData = d.pages.find((p) => p.pageNo === page);
  const pageTranslation = d.translation.filter((segment) => segment.page === page);
  const toc = d.pages.filter((p) => chapterTitle(p).toLowerCase().includes(tocSearch.trim().toLowerCase()));
  const searchResults = search.trim() ? passages.filter((passage) => passage.text.toLowerCase().includes(search.trim().toLowerCase())) : [];
  const summaries = extractDigest(d).filter((item) => !summaryChapter || item.page === Number(summaryChapter));
  const visibleEntities = entities.filter((entity) => !kind || entity.type === kind);
  const quizzes = generatedQuizzes?.filter((item) => !quizFilter || item.page === Number(quizFilter));
  const toolTabs = [
    { key: 'ask', label: '问答' }, { key: 'word', label: '词云' }, { key: 'summary', label: '摘要' },
    { key: 'quiz', label: '试题' }, { key: 'search', label: '检索' },
    ...(d.translation.length ? [{ key: 'trans', label: '对照译文' }] : [])
  ];
  const source = safeUrl(d.sourceUrl);

  function jump(pageNo: number, word = '', paragraph?: number) {
    setPosition({ page: pageNo, word, paragraph, locate: 'page' });
  }

  function jumpToEvidence(evidence: LiteratureEvidence, word = '') {
    if (evidence.kind === 'paragraph') jump(evidence.page, word, evidence.paragraph);
    else setPosition({ page: evidence.page, word: '', locate: 'figure' });
  }

  function ask(text: string, sourcePage?: number) {
    setQuestion(text);
    const matches = sourcePage === undefined ? relevantPassages(text, passages) : passages.filter((passage) => passage.page === sourcePage);
    setAnswer(matches);
  }

  function generateQuizzes() {
    const items = chapterQuizzes(d).filter((item) => !quizScope || item.page === Number(quizScope));
    setGeneratedQuizzes(items);
    setQuizFilter('');
  }

  async function downloadPdf() {
    setPdfBusy(true);
    try {
      const info = await run(() => api.research.pdfInfo(cid, d.id));
      if (!info) return;
      const pdf = await generatePdf(info.pages, info.pdfFileName, info.title);
      downloadBlob(pdf.blob, info.pdfFileName);
      push('success', '已生成 ' + info.pageCount + ' 页 PDF');
    } catch (e) {
      push('error', e instanceof Error ? e.message : 'PDF 生成失败，请重试');
    } finally {
      setPdfBusy(false);
    }
  }

  return <div className="literature-reader">
    <PageHeader eyebrow="教学资源 · 文献阅读" title={d.title} sub={[d.authors, d.language === 'zh' ? '中文' : '英文', `${d.pageCount} 页`].filter(Boolean).join(' · ')} actions={<>
      <Link className="btn" to={listPath}>返回列表</Link>
      {source && <a className="btn" href={source} target="_blank" rel="noreferrer">打开原文来源</a>}
      {!student && <button className="btn" disabled={busy} onClick={() => void run(
        () => api.research.publishLiterature(cid, d.id, !d.publishedToStudents), d.publishedToStudents ? '已撤回课程文献' : '已向学生发布文献'
      )}>{d.publishedToStudents ? '撤回发布' : '发布给学生'}</button>}
      <button className="btn" disabled={pdfBusy} onClick={() => void downloadPdf()}>{pdfBusy ? '生成 PDF 中…' : '下载 PDF'}</button>
      <LiteratureDelivery cid={cid} literature={d} user={user} />
      <button className="btn" onClick={() => setPanel(!panel)} aria-expanded={panel} aria-controls="literature-tools">{panel ? '收起阅读工具' : '展开阅读工具'}</button>
    </>} />
    <div className={cx('reader-layout', !panel && 'reader-panel-closed')}>
      <aside className="reader-toc" aria-label="文献目录">
        <Card title="目录">
          <Field label="检索章节"><input className="input" name="chapterSearch" placeholder="输入章节标题" value={tocSearch} onChange={(e) => setTocSearch(e.target.value)} /></Field>
          <div className="reader-toc-list">
            {toc.length ? toc.map((p) => <button key={p.pageNo} className={cx('toc-item', page === p.pageNo && 'active')} aria-current={page === p.pageNo ? 'page' : undefined} onClick={() => jump(p.pageNo)}>{p.pageNo}. {chapterTitle(p)}</button>) : <p className="caption">未找到匹配的章节。</p>}
          </div>
        </Card>
      </aside>
      {panel && <aside className="reader-tools" id="literature-tools" aria-label="阅读工具">
        <Card title="阅读工具" bodyClass="reader-tools-body">
          <div className="pill-tabs reader-tool-tabs" role="group" aria-label="阅读工具选项">{toolTabs.map((item) => <button key={item.key} aria-pressed={tool === item.key} className={tool === item.key ? 'active' : ''} onClick={() => setTool(item.key)}>{item.label}</button>)}</div>
          {tool === 'ask' && <div className="stack">
            {defaultQuestions.map((item) => <button key={item.page} className="toc-item reader-suggested-question" onClick={() => ask(item.text, item.page)}>{item.text}</button>)}
            <form className="stack" onSubmit={(event) => { event.preventDefault(); if (question.trim()) ask(question); }}>
              <Field label="向文献提问"><textarea className="textarea" name="question" rows={2} placeholder={d.language === 'zh' ? '例如：保管链应记录哪些环节？' : 'Example: How should evidence be preserved?'} value={question} onChange={(e) => { setQuestion(e.target.value); setAnswer(null); }} /></Field>
              <button className="btn btn-primary" disabled={!question.trim()}>查找原文依据</button>
            </form>
            {answer && <div className="stack" aria-live="polite">
              {answer.length ? <>
                <b>原文依据</b>
                {answer.map((item) => <div key={item.page + '-' + item.paragraph} className="reader-result">
                  <button className="link-btn" onClick={() => jump(item.page!, '', item.paragraph)}>第 {item.page} 页 · {item.chapter ?? item.title}</button>
                  <p>{item.text}</p>
                </div>)}
              </> : <div className="notice">未找到相关段落。可缩短问题或更换关键词。</div>}
            </div>}
          </div>}
          {tool === 'word' && <div className="stack">
            <Field label="实体类型"><select className="select" name="entityType" value={kind} onChange={(e) => { setKind(e.target.value as EntityKind | ''); setTerm(undefined); }}><option value="">全部</option>{Object.entries(entityKinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field>
            {visibleEntities.length ? <div className="wordcloud">{visibleEntities.map((entity) => <button key={entity.term} className={cx('word', entity.type)} aria-pressed={term?.term === entity.term} style={{ fontSize: 13 + Math.min(12, entity.count) }} onClick={() => {
              setTerm(entity);
              const first = entity.locations[0];
              jump(first.page, entity.term, first.paragraph);
            }}>{entity.term} <small>{entity.count}</small></button>)}</div> : <div className="notice">当前文献未识别到{kind ? entityKinds[kind] : '人物、机构或地名'}。</div>}
            {term && <div className="stack">
              <b>{term.term} · {entityKinds[term.type]}</b>
              <span className="caption">出现 {term.count} 次 · 页码 {term.pages.join('、')}</span>
              {term.locations.map((location) => <button key={location.page + '-' + location.paragraph + '-' + location.offset} className="toc-item" onClick={() => jump(location.page, term.term, location.paragraph)}>第 {location.page} 页第 {location.paragraph + 1} 段 · {highlight(location.text.slice(Math.max(0, location.offset - 15), location.offset + term.term.length + 20), term.term)}</button>)}
            </div>}
          </div>}
          {tool === 'summary' && <div className="stack">
            <Field label="摘要范围"><select className="select" name="summaryChapter" value={summaryChapter} onChange={(e) => setSummaryChapter(e.target.value)}>
              <option value="">全部章节</option>{d.pages.map((p) => <option key={p.pageNo} value={p.pageNo}>{chapterTitle(p)}</option>)}
            </select></Field>
            <div className="pill-tabs reader-tool-tabs" role="group" aria-label="摘要视图">
              {([{ id: 'list', label: '摘要列表' }, { id: 'mindmap', label: '脑图' }, { id: 'markdown', label: 'Markdown' }] as const).map((item) => <button key={item.id} className={view === item.id ? 'active' : ''} aria-pressed={view === item.id} onClick={() => setView(item.id)}>{item.label}</button>)}
            </div>
            {view === 'mindmap' && <LiteratureMindMap key={summaryChapter} map={conceptMap} onChapter={jump} onEvidence={jumpToEvidence} />}
            {view === 'markdown' && <pre className="mindmap reader-markdown">{literatureConceptMarkdown(conceptMap)}</pre>}
            {view === 'list' && (!summaries.length ? <div className="notice">选定章节没有可提取的原文。</div> : <div className="stack">
              {summaries.map((item) => <div key={item.page} className="reader-result"><button className="link-btn" onClick={() => jump(item.page)}>第 {item.page} 页 · {item.chapter}</button><p>{item.text}</p></div>)}
            </div>)}
          </div>}
          {tool === 'quiz' && <div className="stack">
            <Field label="出题范围"><select className="select" name="quizScope" value={quizScope} onChange={(e) => setQuizScope(e.target.value)}>
              <option value="">全部章节</option>{d.pages.map((p) => <option key={p.pageNo} value={p.pageNo}>{chapterTitle(p)}</option>)}
            </select></Field>
            <button className="btn btn-primary" onClick={generateQuizzes}>{generatedQuizzes ? '重新生成试题' : '生成试题'}</button>
            {generatedQuizzes && <>
              <Field label="按章节筛选"><select className="select" name="quizChapter" value={quizFilter} onChange={(e) => setQuizFilter(e.target.value)}>
                <option value="">全部已出题章节</option>{d.pages.filter((p) => generatedQuizzes.some((item) => item.page === p.pageNo)).map((p) => <option key={p.pageNo} value={p.pageNo}>{chapterTitle(p)}</option>)}
              </select></Field>
              <span className="caption" aria-live="polite">共 {quizzes?.length ?? 0} 道试题</span>
              {quizzes?.length ? quizzes.map(({ type: quizLabel, ...item }) => <div key={item.id} className="reader-result">
                <span className="caption">{item.chapter} · {quizLabel}</span>
                <p><b>{item.stem}</b></p>
                <details><summary>查看参考答案</summary><p>{item.answer}</p></details>
                <button className="link-btn" onClick={() => jump(item.page, '', item.paragraph)}>查看第 {item.page} 页原文</button>
              </div>) : <div className="notice">当前章节没有可用于出题的原文。</div>}
            </>}
          </div>}
          {tool === 'search' && <div className="stack">
            <Field label="全文检索"><input className="input" name="documentSearch" placeholder="输入原文中的词语" value={search} onChange={(e) => setSearch(e.target.value)} /></Field>
            {search.trim() && (searchResults.length ? searchResults.map((item) => <button key={item.page + '-' + item.paragraph} className="toc-item" onClick={() => jump(item.page!, search.trim(), item.paragraph)}>第 {item.page} 页 · {item.text.slice(0, 85)}</button>) : <div className="notice">未找到匹配段落。</div>)}
          </div>}
          {tool === 'trans' && (pageTranslation.length
            ? <div className="translation-grid">{pageTranslation.map(({ source: original, target: translated }, i) => <Fragment key={i}><div lang={d.language}>{original}</div><div lang="zh-CN">{translated}</div></Fragment>)}</div>
            : <p className="caption">本页没有可用的对照译文。</p>)}
        </Card>
      </aside>}
      <section className="reader-body" id="literature-reading" aria-label="文献原文">
        <p className="caption" aria-live="polite">第 {page} / {d.pageCount} 页</p>
        <h2>{pageData && chapterTitle(pageData)}</h2>
        {pageData?.paragraphs.map((text, index) => <p key={index} id={'literature-paragraph-' + index} className={cx(paragraph === index && 'reader-source-active')}>{highlight(text, word)}</p>)}
        <FigureView key={page} figure={pageData?.figure} active={position.locate === 'figure'} />
        <div className="row reader-pagination">
          <button className="btn" disabled={page <= 1} onClick={() => jump(page - 1)}>上一页</button>
          <button className="btn" disabled={page >= d.pageCount} onClick={() => jump(page + 1)}>下一页</button>
        </div>
      </section>
    </div>
  </div>;
}
