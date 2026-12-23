import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { Card, Field, PageHeader, StateView, Tabs, cx, useToast } from '@/components/ui';
import { useCid } from '../common';
import { safeUrl } from './literatureTools';
import { frontierCatalog, frontierConferences, frontierJournals, frontierScholars } from '@/data/academic-frontier';
import { doiUrl, filterFrontierConferences, frontierTopics, normalizeDoi, preprintSourceIds, preprintSources, rankFrontier, type FrontierPaper, type FrontierTopic, type PreprintSource } from '@/domain/academicFrontier';
import { readFrontierPreferences, saveFrontierPreferences, type FrontierPreferences } from './frontierPreferences';
import { ExternalLink, FrontierDialog, frontierPath, insightRequest, paperActionLabels, usePublications, type Capabilities, type Dialog, type PaperAction } from './FrontierDialogs';
import { request } from '@/api/client';
import './academic-frontier.css';

const tabs = [
  { key: 'interest', label: '研究兴趣' }, { key: 'journal', label: '学术期刊' }, { key: 'scholar', label: '学者' },
  { key: 'conference', label: '学术顶会' }, { key: 'preprint', label: '预印本' }
] as const;
type Tab = typeof tabs[number]['key'];
const languages: Record<string, string> = { zh: '中文', en: '英文', und: '语种未标注' };
const countFormat = new Intl.NumberFormat('zh-CN');
const indexDateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' });

function uniquePapers(papers: readonly FrontierPaper[]) {
  return [...new Map(papers.map((paper) => [(paper.doi ?? paper.id).toLowerCase(), paper])).values()];
}

export function AcademicFrontierPage() {
  const cid = useCid();
  const userId = useSession((state) => state.user?.userId);
  const storageKey = 'educourse.frontier.v1:' + cid + ':' + (userId ?? '');
  return <FrontierWorkspace key={storageKey} cid={cid} storageKey={storageKey} />;
}

function FrontierWorkspace({ cid, storageKey }: { cid: string; storageKey: string }) {
  const [preferences, setPreferences] = useState(() => readFrontierPreferences(storageKey));
  const [tab, setTab] = useState<Tab>('interest');
  const [order, setOrder] = useState('relevance');
  const [language, setLanguage] = useState('all');
  const [selection, setSelection] = useState<FrontierPaper[]>([]);
  const [dialog, setDialog] = useState<Dialog>();
  const [interest, setInterest] = useState<FrontierTopic | ''>('');
  const [conferenceTopic, setConferenceTopic] = useState<FrontierTopic | ''>('');
  const [dateRange, setDateRange] = useState({ start: '', end: '' });
  const [source, setSource] = useState<PreprintSource>('arxiv');
  const [preprintSearch, setPreprintSearch] = useState('');
  const [preprintQuery, setPreprintQuery] = useState('');
  const [onlyFollowing, setOnlyFollowing] = useState(false);
  const toast = useToast();
  useEffect(() => saveFrontierPreferences(storageKey, preferences), [storageKey, preferences]);

  const capabilities = useQuery({
    queryKey: ['frontier-capabilities', cid],
    queryFn: () => request<Capabilities>('GET', frontierPath(cid, 'capabilities')),
    staleTime: 60_000, retry: false
  });
  const courseDocuments = useQuery({
    queryKey: ['frontier-course-documents', cid, storageKey],
    queryFn: () => api.research.literatures(cid), staleTime: 30_000
  });
  const topic = interest || preferences.topics[0] || '开放科学';
  const publicInterest = usePublications(cid, { topic }, tab === 'interest');
  const preprints = usePublications(cid, { topic, source, q: preprintQuery }, tab === 'preprint');

  function update(change: (previous: FrontierPreferences) => FrontierPreferences) {
    setPreferences(change);
  }
  function toggleTopic(topic: FrontierTopic) {
    update((previous) => ({ ...previous, topics: previous.topics.includes(topic)
      ? previous.topics.filter((value) => value !== topic) : [...previous.topics, topic] }));
  }
  function isFollowing(id: string) { return preferences.following.includes(id); }
  function followingButton(id: string) {
    const active = isFollowing(id);
    return <button className={cx('btn btn-sm', active && 'btn-primary')} aria-pressed={active} onClick={() =>
      update((previous) => ({ ...previous, following: previous.following.includes(id)
        ? previous.following.filter((value) => value !== id) : [...previous.following, id] }))}>{active ? '已追踪' : '追踪'}</button>;
  }
  function markRead(paper: FrontierPaper) {
    update((previous) => {
      if (previous.seen.includes(paper.id)) return previous;
      const reads = { ...previous.reads };
      paper.topics.forEach((tag) => { reads[tag] = (reads[tag] ?? 0) + 1; });
      return { ...previous, reads, seen: [...previous.seen.slice(-999), paper.id] };
    });
  }
  function openAction(kind: PaperAction, paper: FrontierPaper) {
    if (kind === 'preview' || kind === 'reading' || kind === 'interpret') markRead(paper);
    setDialog({ kind, paper });
  }
  function selectPaper(paper: FrontierPaper) {
    setSelection((previous) => previous.some((item) => item.id === paper.id) ? previous.filter((item) => item.id !== paper.id) : [...previous, paper].slice(0, 5));
  }

  const localPapers: FrontierPaper[] = (courseDocuments.data ?? []).map((item) => {
    const url = safeUrl(item.sourceUrl);
    return { id: item.id, title: item.title, authors: item.authors, language: item.language, source: item.category, url,
      doi: url && /^https?:\/\/(?:dx\.)?doi\.org\//i.test(url) ? normalizeDoi(url) : undefined, literatureId: item.id, topics: ['课程教学'] };
  });
  const candidates = uniquePapers([...(publicInterest.data?.items ?? []), ...frontierCatalog, ...localPapers]);
  const trackedPapers = new Set([
    ...candidates.filter((paper) => (paper.journalId && isFollowing(paper.journalId)) || (paper.conferenceId && isFollowing(paper.conferenceId))
      || (paper.preprint && isFollowing('preprints:' + paper.preprint))).map(({ id }) => id),
    ...frontierScholars.filter(({ id }) => isFollowing(id)).flatMap(({ paperIds }) => paperIds)
  ]);
  const ranked = rankFrontier(candidates, preferences.topics, preferences.reads, trackedPapers);
  const recommendationInput = {
    action: 'recommend' as const, topics: preferences.topics,
    profile: frontierTopics.filter((tag) => (preferences.reads[tag] ?? 0) > 0),
    papers: ranked.filter(({ paper, score }) => score > 0 && !paper.literatureId && !paper.preset).slice(0, 8)
      .map(({ paper, tracked }) => ({ id: paper.id, title: paper.title.slice(0, 500), source: paper.source.slice(0, 200), tracked }))
  };
  const aiSuggestions = useQuery({
    queryKey: ['frontier-ai-recommendations', cid, storageKey, recommendationInput],
    queryFn: () => insightRequest(cid, recommendationInput),
    enabled: tab === 'interest' && !!capabilities.data?.ai && !!recommendationInput.papers.length,
    staleTime: 900_000, retry: false, refetchOnWindowFocus: false
  });
  const aiRanks = aiSuggestions.data && 'recommendations' in aiSuggestions.data ? aiSuggestions.data.recommendations : [];
  const aiReasons = new Map(aiRanks.map(({ id, reason }, index) => [id, { reason, index }]));
  const unread = ranked.filter(({ paper, score }) => score > 0 && !preferences.seen.includes(paper.id));
  const rows = ranked.filter(({ paper }) => (language === 'all' || paper.language === language) && (!interest || paper.topics.includes(interest)));
  if (order === 'publication-date') rows.sort((left, right) => (right.paper.published ?? '').localeCompare(left.paper.published ?? ''));
  else if (aiReasons.size) rows.sort((left, right) => (aiReasons.get(left.paper.id)?.index ?? 8) - (aiReasons.get(right.paper.id)?.index ?? 8));
  const sourcePapers = uniquePapers([...(preprints.data?.items ?? []), ...frontierCatalog.filter((item) =>
    item.preprint === source && (!preprintQuery || (item.title + ' ' + item.authors).toLowerCase().includes(preprintQuery.toLowerCase())))]);
  const invalidDates = Boolean(dateRange.start && dateRange.end && dateRange.start > dateRange.end);
  const conferences = invalidDates ? [] : filterFrontierConferences(frontierConferences, dateRange.start, dateRange.end, conferenceTopic);

  function paperRow(paper: FrontierPaper, reason?: string, selectable = true) {
    const { source: sourceLabel } = paper;
    const chosen = selection.some((item) => item.id === paper.id);
    const doi = paper.doi && doiUrl(paper.doi);
    return <article className="frontier-paper" key={paper.id}>
      <div className="frontier-paper-copy">
        {selectable && <input type="checkbox" aria-label={'选择 ' + paper.title} checked={chosen}
          disabled={selection.length >= 5 && !chosen} onChange={() => selectPaper(paper)} />}
        <div className="frontier-paper-text">
          <div className="row"><span className="tag blue">{sourceLabel}</span><span className="caption">{languages[paper.language] ?? paper.language}</span>
            {paper.published && <time className="caption" dateTime={paper.published}>{paper.published}</time>}{paper.preset && <span className="tag gray">预设</span>}</div>
          <h3>{paper.title}</h3>{paper.authors && <div className="caption">{paper.authors}</div>}
          {reason && <div className="frontier-reason">{reason}{!preferences.seen.includes(paper.id) && <span className="tag green">未读</span>}</div>}
        </div>
        <div className="frontier-paper-actions"><button className="btn btn-sm btn-primary" onClick={() => openAction('preview', paper)}>AI 速览</button>
          <button className="btn btn-sm" onClick={() => setDialog({ kind: 'poster', papers: [paper] })}>学术海报</button></div>
      </div>
      <div className="frontier-tools" aria-label="文献操作">
        {(['translate', 'interpret', 'chain', 'reading'] as const).map((key) => <button key={key} className="btn btn-sm" onClick={() => openAction(key, paper)}>{paperActionLabels[key]}</button>)}
        {doi ? <ExternalLink className="btn btn-sm" href={doi} onClick={() => markRead(paper)}>DOI 查看全文</ExternalLink>
          : <button className="btn btn-sm" onClick={() => openAction('original', paper)}>DOI 查看全文</button>}
        <button className="btn btn-sm" onClick={() => openAction('vpn', paper)}>VPN 解析</button>
        <button className="btn btn-sm" onClick={() => openAction('rating', paper)}>评价{preferences.ratings[paper.id] ? ' · ' + preferences.ratings[paper.id] : ''}</button>
      </div>
    </article>;
  }

  return <div className="frontier-page stack">
    <PageHeader eyebrow="科研工作台" title="学术前沿追踪" sub="按研究兴趣、期刊、学者、会议和开放预印本追踪文献。"
      actions={<button className="btn" onClick={() => { setTab('interest'); void publicInterest.refetch(); }}>刷新推荐</button>} />
    <Tabs value={tab} onChange={(value) => setTab(value as Tab)} items={tabs.map((entry) => ({ ...entry }))} />
    {tab === 'interest' && <>
      <div className="frontier-profile">
        <div><h2>用户画像与推荐</h2><p>推荐顺序结合研究兴趣与文献阅读记录。</p>
          <div className="btn-row">{frontierTopics.map((tag) => <button key={tag} className={cx('btn btn-sm', preferences.topics.includes(tag) && 'btn-primary')}
            aria-pressed={preferences.topics.includes(tag)} onClick={() => toggleTopic(tag)}>{tag}</button>)}</div>
          {frontierTopics.some((tag) => preferences.reads[tag]) && <p className="caption">阅读偏好 {frontierTopics.filter((tag) => preferences.reads[tag]).map((tag) => tag + ' ' + preferences.reads[tag] + ' 篇').join(' · ')}</p>}
        </div>
        <div className="frontier-unread"><small>自动推荐 · 未读</small><b>{unread.length}</b>
          <button className="link-btn" disabled={!unread.length} onClick={() => update((previous) => ({
            ...previous, seen: [...new Set([...previous.seen, ...unread.map(({ paper }) => paper.id)])].slice(-1000)
          }))}>全部标为已读</button></div>
      </div>
      <Card title="推荐文献" actions={<IndexStatus query={publicInterest} />}>
        <div className="frontier-filters">
          <TopicSelect label="兴趣范围" value={interest} change={setInterest} />
          <Field label="排序"><select className="select" value={order} onChange={(event) => setOrder(event.target.value)}><option value="relevance">相关性</option><option value="publication-date">出版时间</option></select></Field>
          <Field label="语种"><select className="select" value={language} onChange={(event) => setLanguage(event.target.value)}><option value="all">全部语种</option><option value="zh">中文</option><option value="en">英文</option></select></Field>
          <div className="frontier-bulk"><span className="caption">已选 {selection.length}/5</span>
            <button className="btn btn-primary" disabled={selection.length < 2} onClick={() => { selection.forEach(markRead); setDialog({ kind: 'compare', papers: selection }); }}>多篇对比速读</button>
            <button className="btn" disabled={!selection.length} onClick={() => setDialog({ kind: 'poster', papers: selection })}>导出学术海报</button>
            {!!selection.length && <button className="link-btn" onClick={() => setSelection([])}>清空</button>}</div>
        </div>
        <div className="frontier-list">
          {rows.length ? rows.map(({ paper, matched, fromHistory, tracked }) => paperRow(paper, [aiReasons.has(paper.id) ? 'AI 推荐 · ' + aiReasons.get(paper.id)?.reason : '', tracked ? '来自已追踪对象' : '', matched.length ? '匹配兴趣 ' + matched.join('、') : '',
            fromHistory.length ? '与你近期阅读的' + fromHistory.join('、') + '相关' : ''].filter(Boolean).join(' · ') || '来自' + paper.source))
            : <StateView kind="empty" title="当前筛选没有匹配的文献" />}
          {courseDocuments.isError && <div className="notice warn">课程文献读取失败。<button className="link-btn" onClick={() => void courseDocuments.refetch()}>重试</button></div>}
        </div>
      </Card>
    </>}

    {tab === 'journal' && <>
      <TrackFilter only={onlyFollowing} change={setOnlyFollowing} />
      <div className="frontier-cards">{frontierJournals.filter((item) => !onlyFollowing || isFollowing(item.id)).map((journal) => <Card key={journal.id}
        title={journal.name} meta={journal.publisher + ' · ISSN ' + journal.issn} actions={followingButton(journal.id)}>
        <div className="frontier-metrics">
          <div><small>影响因子 · {journal.year}</small><b>{journal.impact}</b><ExternalLink href={journal.metricsUrl}>出版方指标</ExternalLink></div>
          <div><small>核心收录</small><strong>{journal.index}</strong></div>
          <div><small>被引次数</small><b>{countFormat.format(journal.citations)}</b><ExternalLink href={journal.citationUrl}>OpenAlex · 2026-12-23</ExternalLink></div>
        </div>
        <div className="row">{journal.topics.map((tag) => <span className="tag blue" key={tag}>{tag}</span>)}</div>
        <div className="btn-row frontier-card-actions">
          <button className="btn btn-primary" onClick={() => setDialog({ kind: 'issues', journal })}>按期查看文章</button>
          <button className="btn" onClick={() => setDialog({ kind: 'chat', subject: 'journal', id: journal.id, name: journal.name })}>期刊对话</button>
        </div>
      </Card>)}</div>
      {onlyFollowing && !frontierJournals.some(({ id }) => isFollowing(id)) && <StateView kind="empty" title="你还没有追踪期刊" />}
    </>}
    {tab === 'scholar' && <>
      <TrackFilter only={onlyFollowing} change={setOnlyFollowing} />
      <div className="frontier-cards">{frontierScholars.filter((item) => !onlyFollowing || isFollowing(item.id)).map((scholar) => <Card key={scholar.id}
        title={<span className="frontier-scholar-title"><ScholarAvatar scholar={scholar} /><span>{scholar.name}<small>{scholar.organization}</small></span></span>}
        actions={followingButton(scholar.id)}>
        <dl className="frontier-scholar-facts"><dt>学科领域</dt><dd>{scholar.field}</dd><dt>研究方向</dt><dd>{scholar.directions.join('、')}</dd>
          <dt>成果量</dt><dd>{scholar.works === undefined ? '查看来源' : countFormat.format(scholar.works) + ' 项'} · <ExternalLink href={scholar.worksSource}>OpenAlex · 2026-12-23</ExternalLink></dd>
          <dt>收录库</dt><dd>{scholar.index}</dd></dl>
        <div className="btn-row frontier-card-actions">
          <button className="btn btn-primary" onClick={() => setDialog({ kind: 'chat', subject: 'scholar', id: scholar.id, name: scholar.name })}>学者对话</button>
          <button className="btn" onClick={() => setDialog({ kind: 'directory', name: scholar.name, link: scholar.url })}>对接单位学者库</button>
          <ExternalLink href={scholar.url} className="btn">机构主页</ExternalLink>
        </div>
      </Card>)}</div>
      {onlyFollowing && !frontierScholars.some(({ id }) => isFollowing(id)) && <StateView kind="empty" title="你还没有追踪学者" />}
    </>}
    {tab === 'conference' && <Card title="学术会议与论文">
      <div className="frontier-filters">
        <Field label="起始日期"><input className="input" type="date" value={dateRange.start} onChange={(event) => setDateRange({ ...dateRange, start: event.target.value })} /></Field>
        <Field label="结束日期"><input className="input" type="date" value={dateRange.end} onChange={(event) => setDateRange({ ...dateRange, end: event.target.value })} /></Field>
        <TopicSelect label="研究兴趣" value={conferenceTopic} change={setConferenceTopic} />
        <TrackFilter only={onlyFollowing} change={setOnlyFollowing} />
      </div>
      {invalidDates && <div className="notice warn" role="alert">结束日期应晚于或等于起始日期。</div>}
      <div className="frontier-list">{conferences.filter((item) => !onlyFollowing || isFollowing(item.id)).map((item) => {
        const paper = frontierCatalog.find(({ id }) => id === item.paperId);
        return <article className="frontier-paper frontier-conference" key={item.id}>
          <div><h3>{item.name}</h3><div className="caption">{item.date} 至 {item.end} · {item.location}</div>
            <div className="row">{item.topics.map((tag) => <span className="tag blue" key={tag}>{tag}</span>)}</div>
            {paper && <p>{paper.title}</p>}</div>
          <div className="btn-row">{followingButton(item.id)}<ExternalLink href={item.url} className="btn btn-sm">会议论文集</ExternalLink>
            {paper && <button className="btn btn-sm btn-primary" onClick={() => openAction('reading', paper)}>AI 阅读</button>}</div>
        </article>;
      })}</div>
      {!conferences.some((item) => !onlyFollowing || isFollowing(item.id)) && <StateView kind="empty" title="当前条件没有匹配的会议" />}
    </Card>}
    {tab === 'preprint' && <Card title="开放获取预印本" actions={<IndexStatus query={preprints} />}>
      <div className="frontier-sources" aria-label="预印本来源">
        {preprintSourceIds.map((id) => <button key={id} className={cx('btn', id === source && 'btn-primary')} aria-pressed={id === source} onClick={() => setSource(id)}>{preprintSources[id].label}</button>)}
      </div>
      <form className="frontier-filters" onSubmit={(event) => { event.preventDefault(); if (preprintQuery === preprintSearch.trim()) void preprints.refetch(); else setPreprintQuery(preprintSearch.trim()); }}>
        <Field label="检索预印本"><input className="input" maxLength={100} value={preprintSearch} onChange={(event) => setPreprintSearch(event.target.value)} placeholder="输入关键词" /></Field>
        <button className="btn btn-primary">检索</button>{followingButton('preprints:' + source)}
        <ExternalLink className="btn" href={preprintSources[source].url}>访问 {preprintSources[source].label}</ExternalLink>
      </form>
      <div className="frontier-list">{sourcePapers.map((paper) => paperRow(paper, undefined, false))}</div>
      {!sourcePapers.length && !preprints.isFetching && <StateView kind="empty" title="当前来源没有返回匹配的文献" />}
    </Card>}
    {dialog && <FrontierDialog cid={cid} dialog={dialog} capabilities={capabilities.data} close={() => setDialog(undefined)}
      rating={'paper' in dialog ? preferences.ratings[dialog.paper.id] : undefined}
      saveRating={(paper, score) => { update((previous) => ({ ...previous, ratings: { ...previous.ratings, [paper.id]: score } })); setDialog(undefined); toast.push('success', '评价已保存'); }} />}
  </div>;
}

function ScholarAvatar({ scholar }: { scholar: typeof frontierScholars[number] }) {
  const [loaded, setLoaded] = useState(false);
  return <span className="frontier-avatar" aria-label={scholar.name + ' 头像'}>
    {!loaded && scholar.initials}{scholar.photo && <img src={scholar.photo} alt="" referrerPolicy="no-referrer"
      className={loaded ? '' : 'frontier-avatar-loading'} onLoad={() => setLoaded(true)} onError={() => setLoaded(false)} />}
  </span>;
}

function TrackFilter({ only, change }: { only: boolean; change: (next: boolean) => void }) {
  return <label className="frontier-follow-filter"><input type="checkbox" checked={only} onChange={(event) => change(event.target.checked)} />只看已追踪</label>;
}

function TopicSelect({ label, value, change }: { label: string; value: FrontierTopic | ''; change: (topic: FrontierTopic | '') => void }) {
  return <Field label={label}><select className="select" value={value} onChange={(event) => change(event.target.value as FrontierTopic | '')}>
    <option value="">全部兴趣</option>{frontierTopics.map((tag) => <option key={tag}>{tag}</option>)}
  </select></Field>;
}

function IndexStatus({ query }: { query: ReturnType<typeof usePublications> }) {
  const { isFetching } = query;
  const [showRefresh, setShowRefresh] = useState(false);
  useEffect(() => {
    if (!isFetching) {
      setShowRefresh(false);
      return;
    }
    setShowRefresh(true);
    const timer = window.setTimeout(() => setShowRefresh(false), 1500);
    return () => window.clearTimeout(timer);
  }, [isFetching]);
  if (isFetching && showRefresh) return <span className="caption" role="status">正在更新公开索引…</span>;
  if (query.isError || query.data?.live === false) return <span className="caption" role="status">公开索引连接失败，显示已收录文献</span>;
  return query.data?.live ? <span className="caption" role="status">已更新 {indexDateFormat.format(query.dataUpdatedAt)}</span> : null;
}
