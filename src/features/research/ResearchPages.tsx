import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { request } from '@/api/client';
import { isApiError } from '@/api/errors';
import type { ChainResource, Deliverable, Literature, StarChain } from '@/types/domain';
import { PageRequestError } from '@/components/PageRequestError';
import { PageHeader, Card, Loading, StateView, Field, FileDropzone, Modal, DataTable, StatusTag, Progress, useToast } from '@/components/ui';
import { GraphCanvas } from '@/renderers/GraphCanvas';
import { downloadBlob, generatePdf } from '@/lib/pdf';
import { getMedia, putMedia } from '@/lib/mediaStore';
import { detectionFormats, readDetectionFile } from '../dedup/parseDocx';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { parseReferences, safeUrl, type ExternalReference, type Passage } from './literatureTools';

type ChainView = StarChain & { canEdit: boolean; subscribed: boolean; resourceCount: number; messageCount: number; joinModes: { key: string; name: string }[] };
type LiteratureOption = Pick<Literature, 'id' | 'title' | 'language' | 'authors'>;
const types = ['报告', '幻灯片', '教案'];

function retryChainRead(failureCount: number, error: Error) {
  if (failureCount >= 2) return false;
  if (isApiError(error)) return [408, 500, 502, 503, 504].includes(error.status);
  return error instanceof TypeError || error.name === 'AbortError';
}

export function ChainsPage() {
  const cid = useCid();
  const nav = useNavigate();
  const q = useQuery({ queryKey: ['chains', cid], queryFn: () => api.research.chains(cid) as Promise<ChainView[]>, retry: retryChainRead });
  const { run, busy } = useAsyncAction();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [team, setTeam] = useState(true);
  const [subscribedOnly, setSubscribedOnly] = useState(false);
  if (q.isPending) return <Loading />;
  if (q.isError) return <PageRequestError query={q} />;
  const items = (q.data ?? []).filter((item) => !subscribedOnly || item.subscribed);
  return <div>
    <PageHeader title="知识星链" sub="组织文献与教学资料，发布团队链并开展研讨。" actions={<><Link className="btn" to={`/c/${cid}/research/outputs`}>成果与海报</Link><button className="btn btn-primary" onClick={() => setOpen(true)}>新建星链</button></>} />
    <div className="pill-tabs" style={{ marginBottom: 12 }}><button className={subscribedOnly ? '' : 'active'} onClick={() => setSubscribedOnly(false)}>全部星链</button><button className={subscribedOnly ? 'active' : ''} onClick={() => setSubscribedOnly(true)}>我的订阅</button></div>
    {items.length ? <div className="grid grid-2">{items.map((item) => <Card key={item.id} title={item.name} meta={`${item.type === 'team' ? '团队链' : '个人链'} · ${item.resourceCount} 项资源 · ${item.messageCount} 条消息`} actions={<span className={`tag ${item.published ? 'green' : 'gray'}`}>{item.published ? '已发布' : '未发布'}</span>}>
      <p>{item.description}</p>
      <div className="btn-row"><Link className="btn btn-primary" to={`/c/${cid}/research/chains/${item.id}`}>打开星链</Link>
        {item.published && !item.canEdit && <button className="btn" disabled={busy || item.subscribed} onClick={() => run(() => api.research.subscribe(cid, item.id), '已订阅星链')}>{item.subscribed ? '已订阅' : '订阅'}</button>}</div>
    </Card>)}</div> : <StateView kind="empty" title={subscribedOnly ? '暂无订阅' : '暂无知识星链'} />}
    <Modal open={open} title="新建知识星链" onClose={() => setOpen(false)} footer={<><button className="btn" onClick={() => setOpen(false)}>取消</button><button className="btn btn-primary" disabled={busy || !name.trim()} onClick={async () => {
      const result = await run(() => api.research.createChain(cid, { name, description, type: team ? 'team' : 'personal' }), '星链已创建');
      if (result) nav(`/c/${cid}/research/chains/${result.id}`);
    }}>创建</button></>}>
      <div className="stack"><Field label="名称"><input className="input" value={name} onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="类型"><select className="select" value={team ? '团队链' : '个人链'} onChange={(event) => setTeam(event.target.value === '团队链')}><option>团队链</option><option>个人链</option></select></Field>
        <Field label="简介"><textarea className="textarea" value={description} onChange={(event) => setDescription(event.target.value)} /></Field>
      </div>
    </Modal>
  </div>;
}

export function ChainDetailPage() {
  const cid = useCid();
  const { chainId = '' } = useParams();
  const q = useQuery({ queryKey: ['chain', cid, chainId], queryFn: () => api.research.chain(cid, chainId) as Promise<ChainView>, retry: retryChainRead, refetchInterval: 2500 });
  const literature = useQuery({ queryKey: ['literatures', cid], queryFn: () => api.research.literatures(cid) as Promise<LiteratureOption[]> });
  const { run, busy, error } = useAsyncAction();
  const { push } = useToast();
  const [msg, setMsg] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [resource, setResource] = useState<ChainResource | null>(null);
  const [questionMode, setQuestionMode] = useState('chain');
  const [literatureIds, setLiteratureIds] = useState<string[]>([]);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<{ question: string; matches: Passage[] } | null>(null);
  if (q.isPending) return <Loading />;
  if (q.isError || !q.data) return <PageRequestError query={q} back={<Link className="btn" to={`/c/${cid}/research/chains`}>返回星链</Link>} />;
  const chain = q.data;
  const modeNames: Record<string, string> = { chain: '知识链问答', single: '单篇对话', multi: '多篇对话', prompt: '自定义指令' };
  const mustSelect = questionMode !== 'chain';
  const required = questionMode === 'multi' ? 2 : 1;
  async function ask() {
    const response = await run(() => request<NonNullable<typeof answer>>('POST', `/courses/${cid}/research/chains/${chainId}/ask`, { question, mode: questionMode, literatureIds }));
    if (response) setAnswer(response);
  }
  async function downloadSource(item: ChainResource & { storageKey?: string }) {
    const file = item.storageKey ? await getMedia(item.storageKey) : undefined;
    if (file) downloadBlob(file, item.title);
    else if (item.content) downloadBlob(new Blob([item.content], { type: 'text/plain;charset=utf-8' }), `${item.title}.txt`);
    else push('error', '没有可下载的文件');
  }
  return <div>
    <PageHeader title={chain.name} sub={`${chain.type === 'team' ? '团队链' : '个人链'} · ${chain.resources.length} 项资源 · ${chain.subscribers} 位订阅者`} actions={<>
      {chain.canEdit && chain.type === 'team' && <button className="btn" disabled={busy} onClick={() => run(() => api.research.publish(cid, chainId), chain.published ? '已取消发布' : '星链已发布')}>{chain.published ? '取消发布' : '发布团队链'}</button>}
      {!chain.canEdit && chain.published && <button className="btn" disabled={busy || chain.subscribed} onClick={() => run(() => api.research.subscribe(cid, chainId), '已订阅星链')}>{chain.subscribed ? '已订阅' : '订阅'}</button>}
      <Link className="btn" to={`/c/${cid}/research/chains`}>返回星链</Link>
    </>} />
    {error && <div className="notice danger" role="alert">{error}</div>}
    <div className="stack">
      <Card title="链内资源" actions={chain.canEdit && <button className="btn btn-primary" onClick={() => setAddOpen(true)}>加入资源</button>}>
        <DataTable rows={chain.resources} columns={[
          { key: 'title', title: '资源', render: (item) => <button className="link-btn" onClick={() => setResource(item)}>{item.title}</button> },
          { key: 'resourceType', title: '来源' }, { key: 'meta', title: '资料信息' },
          { key: 'download', title: '访问', render: (item) => item.url ? <a href={item.url} target="_blank" rel="noreferrer">打开来源</a> : item.content ? <button className="link-btn" onClick={() => downloadSource(item)}>下载</button> : '—' }
        ]} />
      </Card>
      <div className="grid grid-2">
        <Card title="文献问答" meta="查找原文段落并保留出处">
          <div className="stack"><Field label="对话方式"><select className="select" value={modeNames[questionMode]} onChange={(event) => { setQuestionMode(Object.keys(modeNames).find((key) => modeNames[key] === event.target.value) ?? 'chain'); setAnswer(null); setLiteratureIds([]); }}>{Object.values(modeNames).map((name) => <option key={name}>{name}</option>)}</select></Field>
            {mustSelect && <LiteratureSelection items={literature.data ?? []} selected={literatureIds} setSelected={setLiteratureIds} single={questionMode === 'single'} />}
            <Field label={questionMode === 'prompt' ? '检索指令' : '问题'}><textarea className="textarea" value={question} onChange={(event) => setQuestion(event.target.value)} /></Field>
            <button className="btn btn-primary" disabled={busy || !question.trim() || (mustSelect && literatureIds.length < required)} onClick={ask}>查找文献依据</button>
            {answer && <div className="stack"><b>{answer.question}</b>{answer.matches.length ? answer.matches.map((match, index) => <div key={index}><div className="caption">{match.title}{match.page ? ` · 第 ${match.page} 页` : ''}</div><p>{match.text}</p></div>) : <p>没有匹配段落，可以更换关键词或选择其他文献。</p>}</div>}
          </div>
        </Card>
        <Card title="团队研讨" meta={`${chain.messages.length} 条消息`}>
          <div className="stack">{chain.messages.map((message) => <div className="notice" key={message.id}><div className="between"><b>{message.author}</b><span className="caption">{fmtDate(message.at)}</span></div><div style={{ overflowWrap: 'anywhere' }}>{message.content}</div></div>)}</div>
          {(chain.canEdit || chain.subscribed) && <div className="row" style={{ marginTop: 10 }}><input className="input" value={msg} aria-label="研讨消息" onChange={(event) => setMsg(event.target.value)} /><button className="btn btn-primary" disabled={busy || !msg.trim()} onClick={async () => { const result = await run(() => api.research.message(cid, chainId, msg), '消息已发布'); if (result) setMsg(''); }}>发送</button></div>}
        </Card>
      </div>
    </div>
    {addOpen && <AddResourceModal cid={cid} chain={chain} literature={literature.data ?? []} onClose={() => setAddOpen(false)} />}
    <Modal open={!!resource} title={resource?.title ?? '资源详情'} onClose={() => setResource(null)} wide>
      <p>{resource?.meta}</p><p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{resource?.content || '可通过来源链接查看资源全文。'}</p>
      {resource?.url && <a href={resource.url} target="_blank" rel="noreferrer">打开来源</a>}
    </Modal>
  </div>;
}

function AddResourceModal({ cid, chain, literature, onClose }: { cid: string; chain: ChainView; literature: LiteratureOption[]; onClose: () => void }) {
  const { run, busy, error } = useAsyncAction();
  const [mode, setMode] = useState('file');
  const [status, setStatus] = useState('');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [local, setLocal] = useState(false);
  const [records, setRecords] = useState<(ExternalReference & { storageKey?: string })[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  function setResults(items: typeof records) { setRecords(items); setSelected(items.map((_, index) => index)); }
  async function capture(fn: () => Promise<typeof records>) {
    setLoading(true); setStatus(''); setResults([]);
    try { setResults(await fn()); }
    catch (e) { setStatus(e instanceof Error ? e.message : '资源无法读取'); }
    finally { setLoading(false); }
  }
  async function fromFile(file: File) {
    await capture(async () => {
      const content = await readDetectionFile(file);
      const key = `chain/${chain.id}/${crypto.randomUUID()}`;
      const stored = await putMedia(key, file);
      if (!stored.persisted) setStatus('文件保存在当前会话，全文已随资源保存。');
      return [{ title: file.name, meta: `${Math.ceil(file.size / 1024)} KB`, content, storageKey: key }];
    });
  }
  async function lookup() {
    await capture(async () => {
      if (mode === 'tool') {
        if (/^(users|groups)\/\d+$/.test(input.trim())) {
          const response = await fetch(`https://api.zotero.org/${input.trim()}/items/top?limit=20`, { signal: AbortSignal.timeout(6000), credentials: 'omit' });
          if (!response.ok) throw new Error('Zotero 公共文库读取失败，请检查编号或导入导出文件');
          const data = await response.json() as { data: { title?: string; abstractNote?: string; url?: string; date?: string } }[];
          return data.flatMap(({ data: item }) => item.title ? [{ title: item.title, content: item.abstractNote, url: safeUrl(item.url), meta: `Zotero · ${item.date ?? ''}` }] : []);
        }
        const data = parseReferences(input);
        if (!data.length) throw new Error('未找到 RIS 或 BibTeX 书目，请核对导出格式');
        return data.slice(0, 50);
      }
      if (mode === 'url') {
        const url = safeUrl(input);
        if (!url) throw new Error('请输入完整的 HTTP 或 HTTPS 网址');
        try {
          const response = await fetch(url, { signal: AbortSignal.timeout(6000), credentials: 'omit' });
          if (!response.ok) throw new Error('网页无法访问');
          if (!/^text\//i.test(response.headers.get('content-type') ?? '')) throw new Error('网址需要指向可读取的网页或纯文本');
          const dom = new DOMParser().parseFromString((await response.text()).slice(0, 500000), 'text/html');
          dom.querySelectorAll('script,style,nav,footer').forEach((node) => node.remove());
          const content = (dom.querySelector('main,article')?.textContent || dom.body.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 20000);
          if (!content) throw new Error('网页没有可提取的正文');
          return [{ title: dom.title || new URL(url).hostname, content, url, meta: new URL(url).hostname }];
        } catch { throw new Error('网页暂不可读取，可能需要登录、网络连接或网站跨域授权'); }
      }
      if (local) {
        const items = literature.filter((item) => `${item.title} ${item.authors}`.toLowerCase().includes(input.trim().toLowerCase()));
        return Promise.all(items.map(async (item) => {
          const detail = await api.research.literature(cid, item.id);
          return { title: detail.title, content: detail.pages.flatMap((page) => page.paragraphs).join('\n').slice(0, 20000), meta: detail.authors };
        }));
      }
      try {
        const search = new URLSearchParams({ search: input.trim(), per_page: '10', select: 'display_name,doi,publication_year,abstract_inverted_index' });
        const response = await fetch(`https://api.openalex.org/works?${search}`, { credentials: 'omit', signal: AbortSignal.timeout(6000) });
        if (!response.ok) throw new Error('学术检索失败');
        const result = await response.json() as { results: { display_name: string; doi: string | null; publication_year: number; abstract_inverted_index: Record<string, number[]> | null }[] };
        return result.results.flatMap((item) => {
          const url = safeUrl(item.doi ?? undefined);
          if (!url) return [];
          const words: string[] = [];
          for (const [word, positions] of Object.entries(item.abstract_inverted_index ?? {})) positions.forEach((position) => { words[position] = word; });
          return [{ title: item.display_name, content: words.join(' '), url, meta: `OpenAlex · ${item.publication_year ?? ''}` }];
        });
      } catch { throw new Error('OpenAlex 不可用，请检查网络或切换课程文献检索'); }
    });
  }
  const active = chain.joinModes.find((item) => item.key === mode);
  return <Modal open title="加入链内资源" onClose={onClose} wide footer={<><button className="btn" onClick={onClose}>取消</button><button className="btn btn-primary" disabled={busy || loading || !selected.length} onClick={async () => {
    const result = await run(() => api.research.addResource(cid, chain.id, { mode, items: records.filter((_, index) => selected.includes(index)) }), '资源已加入星链');
    if (result) onClose();
  }}>加入所选资源</button></>}>
    <div className="stack">
      <Field label="资源来源"><select className="select" value={active?.name} onChange={(event) => { setMode(chain.joinModes.find((item) => item.name === event.target.value)?.key ?? 'file'); setInput(''); setResults([]); setStatus(''); }}>{chain.joinModes.map((item) => <option key={item.key}>{item.name}</option>)}</select></Field>
      {mode === 'file' ? <FileDropzone accept={detectionFormats} maxSize={50 * 1024 * 1024} onFile={fromFile} progress={records.length ? 100 : undefined} /> :
        <Field label={mode === 'url' ? '网页地址' : mode === 'tool' ? 'RIS、BibTeX 或 Zotero 公共文库编号' : '检索关键词'} hint={mode === 'tool' ? '公共文库编号格式为 users/123 或 groups/123。私有文库可从 Zotero 导出 RIS 或 BibTeX 后导入。' : undefined}>
          {mode === 'tool' ? <textarea className="textarea" value={input} onChange={(event) => setInput(event.target.value)} /> : <input className="input" value={input} onChange={(event) => setInput(event.target.value)} />}
        </Field>}
      {mode === 'tool' && <input type="file" accept=".ris,.bib,.txt" aria-label="选择 Zotero 导出文件" onChange={async (event) => { const file = event.target.files?.[0]; if (file) setInput((await file.text()).slice(0, 500000)); }} />}
      {mode === 'academic' && <label><input type="checkbox" checked={local} onChange={(event) => setLocal(event.target.checked)} /> 检索课程文献</label>}
      {mode !== 'file' && <button className="btn" disabled={loading || !input.trim()} onClick={lookup}>{loading ? '处理中…' : mode === 'academic' ? '检索' : '读取'}</button>}
      {(status || error) && <div className="notice" role="status">{status || error}</div>}
      {records.map((item, index) => <label key={index} className="row"><input type="checkbox" checked={selected.includes(index)} onChange={(event) => setSelected((items) => event.target.checked ? [...items, index] : items.filter((id) => id !== index))} /> {item.title} <span className="caption">{item.meta}</span></label>)}
    </div>
  </Modal>;
}

function LiteratureSelection({ items, selected, setSelected, single }: { items: LiteratureOption[]; selected: string[]; setSelected: (items: string[]) => void; single?: boolean }) {
  return <div className="stack" style={{ gap: 6 }}>{items.map((item) => <label className="row" key={item.id}><input type={single ? 'radio' : 'checkbox'} name={single ? 'single-literature' : undefined} checked={selected.includes(item.id)} onChange={(event) => setSelected(single ? [item.id] : event.target.checked ? [...selected, item.id] : selected.filter((id) => id !== item.id))} />{item.title}</label>)}</div>;
}

type GraphResult = { nodes: { id: string; label: string; type: string }[]; edges: { source: string; target: string; pages: number[] }[] };
type DigestResult = { items: { id: string; title: string; chapters: { chapter: string; text: string; page: number }[] }[] };

export function OutputsPage() {
  const cid = useCid();
  const deliverables = useQuery({ queryKey: ['deliverables', cid], queryFn: () => api.research.deliverables(cid) });
  const literature = useQuery({ queryKey: ['literatures', cid], queryFn: () => api.research.literatures(cid) as Promise<LiteratureOption[]> });
  const { run, busy, error } = useAsyncAction();
  const { push } = useToast();
  const [selected, setSelected] = useState<string[]>([]);
  const [selectedNode, setSelectedNode] = useState('');
  const [graph, setGraph] = useState<GraphResult | null>(null);
  const [digest, setDigest] = useState<DigestResult | null>(null);
  const [translation, setTranslation] = useState<{ source: string; target: string; page: number }[]>([]);
  const [edit, setEdit] = useState<Partial<Deliverable> | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [title, setTitle] = useState('刑事侦查学研究成果');
  const [authors, setAuthors] = useState('云南警官学院侦查学院');
  const [abstract, setAbstract] = useState('整理现场勘查与证据审查的课程文献，归纳教学目标与研究问题。');
  const [poster, setPoster] = useState<{ title: string; authors: string; abstract: string } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!poster || !canvas.current) return;
    const ctx = canvas.current.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#F5F7FA'; ctx.fillRect(0, 0, 640, 900);
    ctx.fillStyle = '#143A68'; ctx.fillRect(0, 0, 640, 240);
    ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 34px sans-serif'; wrap(ctx, poster.title, 40, 78, 550, 44);
    ctx.fillStyle = '#D2E5FF'; ctx.font = '20px sans-serif'; wrap(ctx, poster.authors, 40, 196, 550, 30);
    ctx.fillStyle = '#1668DC'; ctx.font = 'bold 26px sans-serif'; ctx.fillText('研究摘要', 40, 300);
    ctx.fillStyle = '#223343'; ctx.font = '22px sans-serif'; wrap(ctx, poster.abstract, 40, 350, 560, 36);
    ctx.fillStyle = '#1668DC'; ctx.fillRect(40, 815, 560, 2);
    ctx.fillStyle = '#33485D'; ctx.font = '16px sans-serif'; ctx.fillText('智慧课程平台 · 学术海报', 40, 858);
  }, [poster]);
  async function download(item: Deliverable) {
    if (!item.content) { push('error', '成果正文为空，请编辑后下载'); return; }
    setDownloading(true);
    try {
      if (item.type === '幻灯片') {
        const { default: PptxGenJS } = await import('pptxgenjs');
        const deck = new PptxGenJS(); deck.layout = 'LAYOUT_WIDE'; deck.title = item.name;
        const cover = deck.addSlide(); cover.background = { color: '143A68' };
        cover.addText(item.name, { x: .6, y: 1.4, w: 12, h: 2, color: 'FFFFFF', fontSize: 33, bold: true, fontFace: 'Microsoft YaHei' });
        const lines = item.content.split('\n').map((line) => line.replace(/^#+\s*/, '')).filter(Boolean);
        for (const [index, line] of lines.entries()) {
          const slide = deck.addSlide(); slide.background = { color: 'F5F7FA' };
          slide.addText(`${item.name} · ${index + 1}`, { x: .6, y: .5, w: 12, h: .8, color: '1668DC', fontSize: 22, bold: true });
          slide.addText(line, { x: .6, y: 1.5, w: 12, h: 4.7, color: '223343', fontSize: 18, fontFace: 'Microsoft YaHei', valign: 'top', fit: 'shrink' });
        }
        await deck.writeFile({ fileName: `${item.name}.pptx` });
      } else {
        const lines = item.content.split('\n').flatMap((line) => line.match(/[\s\S]{1,110}/g) ?? []);
        const pages = Array.from({ length: Math.ceil(lines.length / 9) }, (_, index) => ({ pageNo: index + 1, title: item.name, paragraphs: lines.slice(index * 9, (index + 1) * 9) }));
        const pdf = await generatePdf(pages, `${item.name}.pdf`, item.name); downloadBlob(pdf.blob, pdf.fileName);
      }
    } catch { push('error', '成果文件无法生成，请检查内容后重试'); }
    finally { setDownloading(false); }
  }
  if (deliverables.isLoading || literature.isLoading) return <Loading />;
  if (deliverables.isError || literature.isError) return <StateView kind="error" />;
  const option = literature.data?.find((item) => selected.length === 1 && item.id === selected[0] && item.language === 'en');
  return <div>
    <PageHeader title="成果与海报" actions={<Link className="btn" to={`/c/${cid}/research/jobs`}>并行任务</Link>} />
    {error && <div className="notice danger" role="alert">{error}</div>}
    <div className="grid grid-2">
      <Card title="文献速览与知识图谱">
        <div className="stack"><LiteratureSelection items={literature.data ?? []} selected={selected} setSelected={(items) => { setSelected(items); setTranslation([]); }} />
          <div className="btn-row"><button className="btn btn-primary" disabled={busy || !selected.length} onClick={async () => { const result = await run(() => api.research.digest(cid, { literatureIds: selected })); if (result) setDigest(result); }}>生成{selected.length > 1 ? '多篇' : '单篇'}速览</button>
            <button className="btn" disabled={busy || !selected.length} onClick={async () => { const result = await run(() => api.research.buildGraph(cid, selected)); if (result) { setGraph(result); setSelectedNode(''); } }}>生成知识图谱</button>
            {option && <button className="btn" disabled={busy} onClick={async () => { const result = await run(() => api.research.translation(cid, option.id)); if (result) setTranslation(result.segments); }}>查看英文对照</button>}</div>
          {digest?.items.map((item) => <details key={item.id} open><summary>{item.title} · 章节摘要</summary>{item.chapters.map((chapter) => <p key={chapter.page}><b>第 {chapter.page} 页 · {chapter.chapter}</b><br />{chapter.text}</p>)}</details>)}
          {translation.map(({ page, source: original, target: chinese }) => <article key={page}><b>第 {page} 页</b><p lang="en">{original}</p><p>{chinese}</p></article>)}
        </div>
      </Card>
      <Card title="学术海报"><div className="stack">
        <Field label="标题"><input className="input" value={title} onChange={(event) => setTitle(event.target.value)} /></Field>
        <Field label="作者"><input className="input" value={authors} onChange={(event) => setAuthors(event.target.value)} /></Field>
        <Field label="摘要"><textarea className="textarea" maxLength={420} value={abstract} onChange={(event) => setAbstract(event.target.value)} /></Field>
        <div className="btn-row"><button className="btn btn-primary" disabled={busy || !title.trim() || !abstract.trim()} onClick={async () => { const result = await run(() => api.research.poster(cid, { title, authors, abstract }), '海报已生成'); if (result) setPoster(result); }}>生成海报</button>
          <button className="btn" disabled={!poster} onClick={() => canvas.current?.toBlob((blob) => blob && downloadBlob(blob, `${poster?.title ?? '学术海报'}.png`))}>下载 PNG</button></div>
        {poster && <canvas ref={canvas} width={640} height={900} style={{ maxWidth: 420, width: '100%', height: 'auto' }} aria-label="学术海报预览" />}
      </div></Card>
    </div>
    {graph && <Card title="文献知识图谱" meta={`${graph.nodes.length} 个节点 · ${graph.edges.length} 条联系`}>
      <GraphCanvas form="tree" height={430} nodes={graph.nodes.map((node) => ({ id: node.id, name: node.label, level: node.type === '文献' ? 0 : 1, parentId: null, sourceKpId: null }))} edges={graph.edges.map((edge, index) => ({ id: String(index), sourceId: edge.source, targetId: edge.target, relationType: '来源', label: `第 ${edge.pages.join('、')} 页` }))} selectedId={selectedNode} onSelect={setSelectedNode} />
      {graph.edges.filter((edge) => edge.source === selectedNode || edge.target === selectedNode).map((edge) => <p key={`${edge.source}-${edge.target}`}><Link to={`/c/${cid}/research/literature/${edge.source}`}>{graph.nodes.find((node) => node.id === edge.source)?.label}</Link> · 第 {edge.pages.join('、')} 页</p>)}
    </Card>}
    <Card title="成果管理" actions={<button className="btn" onClick={() => setEdit({ name: '', type: '报告', content: '', status: '草稿' })}>新建成果</button>}>
      <DataTable rows={deliverables.data ?? []} columns={[
        { key: 'name', title: '名称' }, { key: 'type', title: '类型' }, { key: 'status', title: '状态', render: (item) => <StatusTag status={item.status} /> },
        { key: 'updatedAt', title: '更新于', render: (item) => fmtDate(item.updatedAt) },
        { key: 'actions', title: '操作', render: (item) => <div className="btn-row"><button className="btn btn-sm" onClick={() => setEdit(item)}>编辑</button><button className="btn btn-sm" disabled={downloading || !item.content} onClick={() => download(item)}>下载</button><button className="btn btn-sm danger" onClick={() => { if (window.confirm('删除该成果及其正文？')) run(() => api.research.deleteDeliverable(cid, item.id), '成果已删除'); }}>删除</button></div> }
      ]} />
    </Card>
    <Modal open={!!edit} title={edit?.id ? '编辑成果' : '新建成果'} onClose={() => setEdit(null)} wide footer={<><button className="btn" onClick={() => setEdit(null)}>取消</button><button className="btn btn-primary" disabled={busy || !edit?.name?.trim()} onClick={async () => {
      if (!edit) return;
      const result = await run(() => edit.id ? api.research.updateDeliverable(cid, edit.id, edit) : api.research.createDeliverable(cid, edit), '已保存');
      if (result) setEdit(null);
    }}>保存</button></>}>
      {edit && <div className="stack"><Field label="名称"><input className="input" value={edit.name} onChange={(event) => setEdit({ ...edit, name: event.target.value })} /></Field>
        <Field label="类型"><select className="select" value={edit.type} onChange={(event) => setEdit({ ...edit, type: event.target.value })}>{types.map((label) => <option key={label}>{label}</option>)}</select></Field>
        <Field label="状态"><select className="select" value={edit.status} onChange={(event) => setEdit({ ...edit, status: event.target.value })}><option>草稿</option><option>已完成</option></select></Field>
        <Field label="正文"><textarea className="textarea" rows={12} value={edit.content ?? ''} onChange={(event) => setEdit({ ...edit, content: event.target.value })} /></Field></div>}
    </Modal>
  </div>;
}

export function JobsPage() {
  const cid = useCid();
  const jobs = useQuery({ queryKey: ['jobs', cid], queryFn: () => api.research.jobs(cid), refetchInterval: 800 });
  const literature = useQuery({ queryKey: ['literatures', cid], queryFn: () => api.research.literatures(cid) as Promise<LiteratureOption[]> });
  const { run, busy } = useAsyncAction();
  const [selected, setSelected] = useState<string[]>([]);
  const [type, setType] = useState('报告');
  const [name, setName] = useState('');
  if (jobs.isLoading || literature.isLoading) return <Loading />;
  if (jobs.isError || literature.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader title="并行任务" sub="按所选文献整理报告、幻灯片或教案，可分别查看进度。" actions={<Link className="btn" to={`/c/${cid}/research/outputs`}>返回成果</Link>} />
    <Card title="新建成果任务"><div className="stack">
      <div className="grid grid-2"><Field label="成果名称"><input className="input" value={name} onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="成果类型"><select className="select" value={type} onChange={(event) => setType(event.target.value)}>{types.map((item) => <option key={item}>{item}</option>)}</select></Field></div>
      <LiteratureSelection items={literature.data ?? []} selected={selected} setSelected={setSelected} />
      <button className="btn btn-primary" disabled={busy || !selected.length} onClick={async () => { const item = await run(() => api.research.createJob(cid, { name, type, literatureIds: selected }), '已提交成果任务'); if (item) setName(''); }}>提交任务</button>
    </div></Card>
    <div className="grid grid-2" style={{ marginTop: 16 }}>{jobs.data?.items?.map((job) => <Card key={job.id} title={job.name} meta={fmtDate(job.createdAt)} actions={<StatusTag status={job.status} />}>
      <Progress value={job.progress} label={job.message} />
      <div className="btn-row" style={{ marginTop: 10 }}>
        {job.status === 'failed' && <button className="btn btn-sm" disabled={busy} onClick={() => run(() => api.research.retryJob(cid, job.id), '已重新提交任务')}>重试</button>}
        {(job.status === 'queued' || job.status === 'running') && <button className="btn btn-sm" disabled={busy} onClick={() => run(() => api.research.cancelJob(cid, job.id), '任务已取消')}>取消</button>}
        {job.status === 'succeeded' && <Link className="btn btn-sm" to={`/c/${cid}/research/outputs`}>查看成果</Link>}
      </div>
    </Card>)}</div>
  </div>;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
  let line = '';
  for (const character of text) {
    if (ctx.measureText(line + character).width > maxWidth || character === '\n') {
      ctx.fillText(line, x, y); line = character === '\n' ? '' : character; y += lineHeight;
    } else line += character;
  }
  ctx.fillText(line, x, y);
}
