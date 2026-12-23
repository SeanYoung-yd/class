import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '@/api/api';
import { request } from '@/api/client';
import { useSession } from '@/app/session';
import { Field, Modal, StateView, cx } from '@/components/ui';
import { useAsyncAction } from '../common';
import { safeUrl } from './literatureTools';
import { frontierCatalog, frontierJournals } from '@/data/academic-frontier';
import { doiUrl, readingColumns, type FrontierInsight, type FrontierInsightRequest, type FrontierPaper, type FrontierTopic, type PreprintSource } from '@/domain/academicFrontier';
import { PosterDialog } from './FrontierPoster';

export type PaperAction = 'preview' | 'reading' | 'translate' | 'interpret' | 'chain' | 'rating' | 'vpn' | 'original';
export type Dialog =
  | { kind: PaperAction; paper: FrontierPaper }
  | { kind: 'compare' | 'poster'; papers: FrontierPaper[] }
  | { kind: 'issues'; journal: typeof frontierJournals[number] }
  | { kind: 'chat'; subject: 'journal' | 'scholar'; id: string; name: string }
  | { kind: 'directory'; name: string; link: string };

export const paperActionLabels: Record<PaperAction, string> = {
  preview: 'AI 速览', reading: 'AI 阅读', translate: '摘要翻译', interpret: 'AI 解读',
  chain: '加入知识星链', rating: '评价', vpn: 'VPN 解析', original: 'DOI 查看全文'
};
export interface Capabilities { ai: boolean; vpn?: string; scholarDirectory?: string }
interface PublicationQuery { topic?: FrontierTopic; source?: PreprintSource; journal?: string; issue?: string; q?: string }

export function frontierPath(cid: string, operation: string) {
  return '/courses/' + encodeURIComponent(cid) + '/research/frontier/' + operation;
}

export function usePublications(cid: string, filter: PublicationQuery, enabled: boolean) {
  return useQuery({
    queryKey: ['frontier-publications', cid, filter],
    queryFn: ({ signal }) => request<{ items: FrontierPaper[]; live: boolean }>('GET', frontierPath(cid, 'publications'), undefined,
      { query: { ...filter }, signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]) }),
    enabled, staleTime: 300_000, refetchInterval: enabled ? 1_200_000 : false, retry: false
  });
}

export function ExternalLink({ href, children, className, onClick }: { href: string; children: ReactNode; className?: string; onClick?: () => void }) {
  return <a className={className} href={href} target="_blank" rel="noreferrer" onClick={onClick}>{children}</a>;
}

function paperUrl(paper: FrontierPaper) {
  return safeUrl(paper.url) || doiUrl(paper.doi ?? '');
}

export function insightRequest(cid: string, body: FrontierInsightRequest) {
  return request<FrontierInsight>('POST', frontierPath(cid, 'insight'), body, { timeoutMs: 95_000 });
}

function QueryAlert({ error, retry }: { error: Error | null; retry: () => void }) {
  return error ? <div className="notice warn" role="alert">{error.message} <button className="link-btn" onClick={retry}>重试</button></div> : null;
}

export function FrontierDialog({ cid, dialog, capabilities, close, rating, saveRating }: {
  cid: string; dialog: Dialog; capabilities?: Capabilities; close: () => void;
  rating?: number; saveRating: (paper: FrontierPaper, score: number) => void;
}) {
  if (dialog.kind === 'poster') return <PosterDialog papers={dialog.papers} close={close} />;
  if (dialog.kind === 'compare') return <ReadingDialog cid={cid} papers={dialog.papers} title="多篇对比速读" close={close} />;
  if (dialog.kind === 'issues') return <IssueDialog cid={cid} journal={dialog.journal} close={close} />;
  if (dialog.kind === 'chat') return <ChatDialog cid={cid} dialog={dialog} close={close} />;
  if (dialog.kind === 'directory') {
    const link = capabilities?.scholarDirectory && safeUrl(capabilities.scholarDirectory.replace('{name}', encodeURIComponent(dialog.name)));
    return <Modal open title="对接单位学者库" onClose={close} footer={<button className="btn" onClick={close}>关闭</button>}>
      <div className="stack"><b>{dialog.name}</b>{link ? <ExternalLink href={link} className="btn btn-primary">打开单位学者库</ExternalLink>
        : <><p>单位学者库当前使用预设机构入口。</p><ExternalLink href={dialog.link} className="btn btn-primary">查看预设机构档案</ExternalLink></>}</div>
    </Modal>;
  }
  if (!('paper' in dialog)) return null;
  const { paper, kind } = dialog;
  if (kind === 'chain') return <ChainDialog cid={cid} paper={paper} close={close} />;
  if (kind === 'rating') return <RatingDialog paper={paper} rating={rating ?? 0} close={close} save={saveRating} />;
  if (kind === 'vpn' || kind === 'original') {
    const original = paperUrl(paper);
    const entry = capabilities?.vpn;
    let proxy: string | undefined;
    if (entry && original) {
      if (entry.includes('{url}')) proxy = safeUrl(entry.replace('{url}', encodeURIComponent(original)));
      else {
        const url = new URL(entry);
        url.searchParams.set('url', original);
        proxy = safeUrl(url.href);
      }
    }
    return <Modal open title={paperActionLabels[kind]} onClose={close} footer={<button className="btn" onClick={close}>关闭</button>}>
      <div className="stack"><b>{paper.title}</b>
        {kind === 'vpn' && (proxy ? <ExternalLink className="btn btn-primary" href={proxy}>通过机构 VPN 打开原文</ExternalLink>
          : <p>当前使用预设解析。{original ? '可访问下方的原文地址。' : '机构馆藏可根据文献题名查找。'}</p>)}
        {kind === 'original' && !paper.doi && <p>该条目未登记 DOI。</p>}
        <SourceLink paper={paper} cid={cid} close={close} />
        {!original && !paper.literatureId && <ExternalLink href={'https://search.crossref.org/?q=' + encodeURIComponent(paper.title)}>按题名查找原文</ExternalLink>}
      </div>
    </Modal>;
  }
  if (kind === 'translate') return <TranslationDialog cid={cid} paper={paper} close={close} />;
  return <ReadingDialog cid={cid} papers={[paper]} title={paperActionLabels[kind]} close={close} />;
}

function SourceLink({ paper, cid, close }: { paper: FrontierPaper; cid: string; close: () => void }) {
  const original = paperUrl(paper);
  const { source: sourceLabel } = paper;
  if (paper.literatureId) return <Link className="btn btn-sm" to={'/c/' + cid + '/research/literature/' + encodeURIComponent(paper.literatureId)} onClick={close}>打开课程原文</Link>;
  return original ? <ExternalLink className="btn btn-sm" href={original}>打开来源 · {sourceLabel}</ExternalLink> : null;
}

function ReadingDialog({ cid, papers, title, close }: { cid: string; papers: FrontierPaper[]; title: string; close: () => void }) {
  const query = useQuery({
    queryKey: ['frontier-reading', cid, papers.map(({ id }) => id)],
    queryFn: () => insightRequest(cid, { action: 'compare', ids: papers.map(({ id }) => id),
      papers: papers.filter((paper) => !paper.literatureId).map(({ id, title, authors, abstract, doi }) => ({
        id, title: title.slice(0, 500), authors: authors.slice(0, 500), abstract: abstract?.slice(0, 5000), doi
      })) }),
    retry: false, staleTime: 300_000
  });
  const answer = query.data;
  const rows = answer && 'rows' in answer ? answer.rows : [];
  return <Modal open wide title={title} onClose={close} footer={<button className="btn" onClick={close}>关闭</button>}>
    <div className="stack">
      {query.isFetching && <p role="status">正在从文献生成速读内容…</p>}
      <QueryAlert error={query.error} retry={() => void query.refetch()} />
      {answer && <span className="caption">{answer.source === 'model' ? 'AI 生成，请核对来源' : '根据文献目录和可用原文摘录'}</span>}
      {!!rows.length && <div className="table-wrap"><table className="data frontier-comparison"><thead><tr>
        <th>文献</th>{readingColumns.map((entry) => <th key={entry.key}>{entry.title}</th>)}
      </tr></thead><tbody>{papers.map((paper) => {
        const row = rows.find(({ id }) => id === paper.id);
        return <tr key={paper.id}><th scope="row">{paper.title}<div className="caption">{paper.authors}</div></th>
          {readingColumns.map(({ key, title }) => <td key={key} data-label={title}>{row?.[key] ?? '没有可用内容'}</td>)}</tr>;
      })}</tbody></table></div>}
      <div className="btn-row">{papers.map((paper) => <SourceLink key={paper.id} paper={paper} cid={cid} close={close} />)}</div>
    </div>
  </Modal>;
}

function TranslationDialog({ cid, paper, close }: { cid: string; paper: FrontierPaper; close: () => void }) {
  const query = useQuery({
    queryKey: ['frontier-translate', cid, paper.id],
    queryFn: () => insightRequest(cid, { action: 'translate', id: paper.id, title: paper.title.slice(0, 500), abstract: paper.abstract?.slice(0, 5000) }),
    retry: false, staleTime: 300_000
  });
  const answer = query.data;
  return <Modal open wide title="摘要翻译" onClose={close} footer={<button className="btn" onClick={close}>关闭</button>}>
    <div className="stack"><h3>{paper.title}</h3>
      {paper.abstract && <div><b>来源摘要摘录</b><p>{paper.abstract}</p></div>}
      {query.isFetching && <p role="status">正在读取摘要译文…</p>}
      <QueryAlert error={query.error} retry={() => void query.refetch()} />
      {answer && 'text' in answer && <div><b>{answer.source === 'model' ? 'AI 译文' : '预设中文速览或课程文献译文'}</b><p>{answer.text}</p></div>}
      <SourceLink paper={paper} cid={cid} close={close} />
    </div>
  </Modal>;
}

function ChatDialog({ cid, dialog, close }: { cid: string; dialog: Extract<Dialog, { kind: 'chat' }>; close: () => void }) {
  const [text, setText] = useState('');
  const [turns, setTurns] = useState<{ question: string; answer: string; ai: boolean }[]>([]);
  const { run, busy, error } = useAsyncAction();
  return <Modal open wide title={(dialog.subject === 'journal' ? '期刊对话' : '学者对话') + ' · ' + dialog.name} onClose={close}
    footer={<button className="btn" onClick={close}>关闭</button>}>
    <div className="stack">{turns.map((turn, index) => <div className="frontier-chat" key={index}><b>{turn.question}</b><p>{turn.answer}</p>
      <span className="caption">{turn.ai ? 'AI 回答 · 请核对原文' : '来源目录资料'}</span></div>)}
      <form className="stack" onSubmit={async (event) => {
        event.preventDefault();
        const question = text.trim(); if (!question || busy) return;
        const answer = await run(() => insightRequest(cid, { action: 'chat', subject: dialog.subject, id: dialog.id, question }));
        if (answer && 'text' in answer) { setTurns((previous) => [...previous, { question, answer: answer.text, ai: answer.source === 'model' }]); setText(''); }
      }}>
        <Field label="输入学术问题"><input className="input" maxLength={600} value={text} onChange={(event) => setText(event.target.value)} placeholder="例如：主要关注哪些研究方向？" /></Field>
        {error && <div className="notice warn" role="alert">{error}</div>}
        <button className="btn btn-primary" disabled={!text.trim() || busy}>{busy ? '正在查阅资料…' : '发送'}</button>
      </form>
    </div>
  </Modal>;
}

function IssueDialog({ cid, journal, close }: { cid: string; journal: typeof frontierJournals[number]; close: () => void }) {
  const [month, setMonth] = useState('');
  const [issue, setIssue] = useState('');
  const query = usePublications(cid, { journal: journal.id, issue: issue || undefined }, !!issue);
  const catalog = frontierCatalog.filter((paper) => paper.journalId === journal.id && (!issue || paper.published?.startsWith(issue)));
  const list = query.data?.items.length ? query.data.items : catalog;
  return <Modal open wide title={'按期查看文章 · ' + journal.name} onClose={close} footer={<button className="btn" onClick={close}>关闭</button>}>
    <div className="stack">
      <form className="frontier-filters" onSubmit={(event) => { event.preventDefault(); if (month === issue) void query.refetch(); else setIssue(month); }}>
        <Field label="选择出版月"><input className="input" type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></Field>
        <button className="btn btn-primary" disabled={!month}>查询当月文章</button>
        <ExternalLink className="btn" href={journal.issuesUrl}>出版社卷期目录</ExternalLink>
      </form>
      {query.isFetching && <p role="status">正在查询期刊索引…</p>}
      {(query.isError || query.data?.live === false) && <div className="notice warn">索引连接失败。可通过出版社目录查看卷期。</div>}
      {!!issue && !query.isFetching && !list.length && <StateView kind="empty" title="该月暂无收录文章" />}
      {list.map((paper) => <div className="frontier-chat" key={paper.id}>
        <div className="caption">{paper.published}</div><ExternalLink href={paperUrl(paper) || journal.issuesUrl}>{paper.title}</ExternalLink>
      </div>)}
    </div>
  </Modal>;
}

function ChainDialog({ cid, paper, close }: { cid: string; paper: FrontierPaper; close: () => void }) {
  const user = useSession((state) => state.user);
  const chains = useQuery({ queryKey: ['frontier-chains', cid, user?.userId], queryFn: () => api.research.chains(cid) });
  const available = (chains.data ?? []).filter((item) => item.owner === user?.userId);
  const [id, setId] = useState('');
  const { run, error, busy } = useAsyncAction();
  return <Modal open title="加入知识星链" onClose={close} footer={<>
    <button className="btn" onClick={close}>取消</button>
    <button className="btn btn-primary" disabled={!id || busy} onClick={async () => {
      const result = await run(() => api.research.addResource(cid, id, { mode: 'academic', title: paper.title,
        meta: [paper.source, paper.authors, paper.published, paper.preset ? '预设条目' : ''].filter(Boolean).join(' · '), url: paperUrl(paper),
        content: paper.abstract || (paper.literatureId ? paper.title + ' · 课程文献 ' + paper.literatureId : undefined) }), '已加入知识星链');
      if (result) close();
    }}>加入</button>
  </>}>
    <div className="stack"><b>{paper.title}</b>
      <Field label="选择可编辑的知识星链"><select className="select" value={id} onChange={(event) => setId(event.target.value)}>
        <option value="">请选择</option>{available.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></Field>
      {chains.isFetching && <p role="status">正在加载知识星链…</p>}
      <QueryAlert error={chains.error} retry={() => void chains.refetch()} />
      {chains.isSuccess && !available.length && <Link to={'/c/' + cid + '/research/chains'}>前往知识星链创建</Link>}
      {error && <div className="notice warn" role="alert">{error}</div>}
    </div>
  </Modal>;
}

function RatingDialog({ paper, rating, close, save }: { paper: FrontierPaper; rating: number; close: () => void; save: (paper: FrontierPaper, rating: number) => void }) {
  const [value, setValue] = useState(rating);
  return <Modal open title="评价文献" onClose={close} footer={<>
    <button className="btn" onClick={close}>取消</button><button className="btn btn-primary" disabled={!value} onClick={() => save(paper, value)}>保存评价</button>
  </>}>
    <div className="stack"><b>{paper.title}</b><div className="btn-row" aria-label="评分">
      {[1, 2, 3, 4, 5].map((score) => <button key={score} className={cx('btn', score === value && 'btn-primary')} aria-pressed={score === value} onClick={() => setValue(score)}>{score} 分</button>)}
    </div></div>
  </Modal>;
}
