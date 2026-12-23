import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '@/api/client';
import { useSession } from '@/app/session';
import { downloadBlob } from '@/lib/pdf';
import { Card, Field, InfoNote, PageHeader, Progress, Tabs } from '@/components/ui';
import { useCid } from '../common';
import { ResearchAgentReport, ResearchReferences } from './ResearchAgentReport';
import { ResearchAgentTools } from './ResearchAgentTools';
import {
  editTopics, identifyIntent, makeOutline, makeTopics, newDraft, newId, skillIds, skills, sourceIds, sources,
  type Draft, type GenerationSnapshot, type GenerationStart, type GenerationStatus, type ResearchOptions, type SectionResult, type Skill
} from './researchAgent';
import type { ResearchExport } from './researchAgentExport';
import './researchAgent.css';

const navigation = [
  { key: 'home', label: '任务智能体' },
  { key: 'skills', label: '技能广场' },
  { key: 'research', label: 'DeepResearch 深度研究' },
  { key: 'report', label: '研究报告' },
  { key: 'mcp', label: 'MCP 配置' },
  { key: 'tools', label: '工具集' }
];

const topics = ['电子证据的审查要点', '课程形成性评价的设计', '文献引文与研究证据核验'];
const outputMappings: { skill: Skill; format: ResearchExport; label: string }[] = [
  { skill: 'slides', format: 'pptx', label: '下载 PPT' },
  { skill: 'website', format: 'html', label: '下载展示网页' },
  { skill: 'blog', format: 'md', label: '下载博客草稿' }
];

type Attachment = { id: string; title: string } & ({ kind: 'text'; text: string } | { kind: 'image'; data: string });
type Phase = 'idle' | GenerationStatus;
type PreparedOutput = { blob: Blob; fileName: string; skill: Skill };

function loadDraft(key: string): Draft {
  try {
    const value = localStorage.getItem(key);
    return value ? { ...newDraft(), ...JSON.parse(value) } : newDraft();
  } catch {
    return newDraft();
  }
}

function asDataUri(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('图片读取失败。'));
    reader.readAsDataURL(file);
  });
}

function contextSummary(draft: Draft, attachmentCount: number) {
  if (draft.chainId) return attachmentCount ? '所选知识星链与附加资料' : '所选知识星链';
  return [...draft.searchSources.map((id) => sources[id]), ...(attachmentCount ? ['上传资料'] : [])].join('、') || '未选择资源';
}

function ProcessPanel({ draft, phase, current, attachmentCount, open, outputs }: {
  draft: Draft; phase: Phase; current: string; attachmentCount: number; open: boolean; outputs: PreparedOutput[];
}) {
  if (!open) return null;
  const events = Object.values(draft.results).flatMap((result) => result.events);
  const plan = draft.mode === 'outline'
    ? draft.outline.map((item) => ({ id: item.id, question: item.title }))
    : draft.topics;
  return <aside className="agent-process" aria-label="调用过程">
    <h2>调用过程</h2>
    <section>
      <h3>大模型思考过程</h3>
      <span className="agent-process-subtitle">执行摘要</span>
      <p>{draft.intent ? '识别任务为「' + draft.intent.label + '」。检索范围为' + contextSummary(draft, attachmentCount) + '。' : '发送研究问题后显示意图、选定的检索范围和执行步骤。'}</p>
      {current && <p>当前处理 {current}</p>}
    </section>
    <section>
      <h3>任务列表</h3>
      {plan.length ? <ol>{plan.map(({ id, question }) => <li key={id}>
        <span className={'agent-process-dot' + (draft.results[id] ? ' completed' : '')} />
        <span>{question}</span><small>{draft.results[id] ? '完成' : current === question ? '处理中' : '待处理'}</small>
      </li>)}</ol> : <p>暂无任务。</p>}
    </section>
    <section>
      <h3>技能和工具调用</h3>
      {draft.intent && <div className="agent-tags">{draft.intent.skills.map((skill) => <span className="tag blue" key={skill}>{skills[skill].label}</span>)}</div>}
      {outputs.length > 0 && <ul>{outputs.map((item) => <li key={item.skill}><strong>{skills[item.skill].label}</strong><span>文件已生成</span></li>)}</ul>}
      {events.length ? <ul>{events.slice(-8).map(({ label, detail }, index) => <li key={index}><strong>{label}</strong><span>{detail}</span></li>)}</ul> : <p>工具结果会随研究进度显示。</p>}
    </section>
    <section>
      <h3>沙箱</h3>
      <p>当前研究使用隔离工作区。附件、检索结果及导出文件在此任务中处理。</p>
      <div className="agent-tags">
        <span className="tag gray">{attachmentCount} 个输入文件</span>
        <span className="tag blue">{Object.keys(draft.results).length} 个研究结果</span>
        {draft.report && <span className="tag green">报告已生成</span>}
        {outputs.length > 0 && <span className="tag green">{outputs.length} 个技能产物</span>}
      </div>
      {phase === 'paused' && <p>暂停期间保留本轮已完成的研究结果。</p>}
    </section>
  </aside>;
}

function ResultCard({ index, result }: { index: number; result: SectionResult }) {
  return <article className="agent-result">
    <div className="agent-result-head"><span className="agent-step">{index + 1}</span><h3>{result.question}</h3>
      <span className="tag green">{result.mode === 'model' ? '模型摘要' : '资料摘录'}</span></div>
    <dl>
      <div><dt>问题陈述</dt><dd>{result.question}</dd></div>
      <div><dt>研究发现</dt><dd>{result.findings}</dd></div>
      <div><dt>结论</dt><dd>{result.conclusion}</dd></div>
      <div><dt>参考文献</dt><dd><ResearchReferences references={result.references} /></dd></div>
    </dl>
  </article>;
}

function Workspace({ cid, account }: { cid: string; account: string }) {
  const path = '/courses/' + encodeURIComponent(cid) + '/research/agent';
  const key = 'educourse.research.agent.v1:' + cid + ':' + account;
  const queryClient = useQueryClient();
  const generationKey = ['researchAgentGeneration', cid, account];
  const settings = useQuery({ queryKey: ['researchAgent', cid, account], queryFn: () => request<ResearchOptions>('GET', path + '/options') });
  const generationQuery = useQuery({
    queryKey: generationKey,
    queryFn: () => request<GenerationSnapshot | null>('GET', path + '/generation'),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === 'running' || status === 'pausing' ? 1000 : 4000;
    }
  });
  const [draft, setDraft] = useState(() => loadDraft(key));
  const [selectedTab, setTab] = useState<string>();
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [outputs, setOutputs] = useState<PreparedOutput[]>([]);
  const [edit, setEdit] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [persisted, setPersisted] = useState(true);
  const [processOpen, setProcessOpen] = useState(true);
  const [checkingMcp, setCheckingMcp] = useState(false);
  const [readingFiles, setReadingFiles] = useState(false);
  const [preferredSkill, setPreferredSkill] = useState<Skill>();
  const [sending, setSending] = useState(false);
  const snapshot = generationQuery.data;
  const generation = snapshot?.id === draft.generation?.id && draft.generation?.hidden ? undefined : snapshot;
  const phase = generation?.status ?? 'idle';
  const busy = phase === 'running' || phase === 'pausing';
  const canResume = phase === 'paused' || phase === 'error';
  const sessionLocked = generationQuery.isPending || sending || busy || canResume;
  const current = generation?.current ?? '';
  const tab = selectedTab ?? (draft.topic || generation ? 'research' : 'home');
  const rememberedAttachments = sessionLocked && !attachments.length ? generation?.attachmentNames ?? [] : [];
  const finished = generation?.status === 'done' && generation.report ? generation : null;

  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(draft)); setPersisted(true); } catch { setPersisted(false); }
  }, [draft, key]);
  useEffect(() => {
    if (!snapshot) return;
    setDraft((previous) => {
      const sameRun = previous.generation?.id === snapshot.id;
      if (sameRun && previous.generation!.revision >= snapshot.revision) return previous;
      return {
        ...previous,
        ...(!sameRun && {
          prompt: previous.topic === snapshot.topic ? previous.prompt : snapshot.topic,
          topic: snapshot.topic, mode: snapshot.mode, intent: snapshot.intent,
          searchSources: snapshot.searchSources, chainId: snapshot.chainId,
          ...(snapshot.mode === 'task'
            ? { topics: snapshot.plan.map(({ id, question }) => ({ id, question })) }
            : { outline: snapshot.plan.map(({ id, title, level }) => ({ id, title, level })) })
        }),
        results: snapshot.results, report: snapshot.report,
        generation: { id: snapshot.id, revision: snapshot.revision }
      };
    });
  }, [snapshot]);

  useEffect(() => {
    setOutputs([]);
    if (!finished?.report) return;
    const report = finished.report;
    const mapping = outputMappings.filter(({ skill }) => finished.intent.skills.includes(skill));
    if (!mapping.length) return;
    let cancelled = false;
    void import('./researchAgentExport').then(async ({ createResearchOutput, reshapeOutcome }) => {
      const files = await Promise.allSettled(mapping.map(async ({ skill, format }) => ({
        skill, ...await createResearchOutput(skill === 'blog' ? reshapeOutcome(report, '博客') : report, format)
      })));
      if (!cancelled) setOutputs(files.flatMap((file) => file.status === 'fulfilled' ? [file.value] : []));
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [finished]);

  function update(patch: Partial<Draft>) { setDraft((previous) => ({ ...previous, ...patch })); }

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = draft.prompt.trim();
    if (!question || sessionLocked) return;
    const topic = question.replace(/[？?。]+$/u, '').trim().slice(0, 140) || question;
    const intent = identifyIntent(question, preferredSkill);
    setOutputs([]);
    setError('');
    setFeedback('');
    update({ topic, intent, topics: makeTopics(topic), outline: makeOutline(), results: {}, report: null,
      generation: draft.generation && { ...draft.generation, hidden: true } });
    setTab('research');
  }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setReadingFiles(true);
    setError('');
    const next = [...attachments];
    const errors: string[] = [];
    for (const file of Array.from(files).slice(0, 7)) {
      try {
        const base = { id: newId(), title: file.name.slice(0, 200) };
        if (['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
          if (next.some((item) => item.kind === 'image')) throw new Error('每次研究可附加 1 张图。');
          if (!file.size || file.size > 1_100_000) throw new Error('图片需为非空文件且小于 1.1 MB。');
          next.push({ ...base, kind: 'image', data: await asDataUri(file) });
        } else {
          if (next.filter((item) => item.kind === 'text').length >= 5) throw new Error('每次研究最多附加 5 份文档。');
          if (!/\.(pdf|docx|txt|md)$/iu.test(file.name) || !file.size || file.size > 8 * 1024 * 1024) throw new Error('请选择 8 MB 以内的 TXT、Markdown、PDF 或 DOCX 文档。');
          const contents = /\.md$/iu.test(file.name) ? await file.text() : await (await import('../dedup/parseDocx')).readDetectionFile(file);
          if (!contents.trim() || contents.trim().length > 24000) throw new Error('文档需含可识别文本，正文最多 24000 字。');
          next.push({ ...base, kind: 'text', text: contents.trim() });
        }
      } catch (cause) {
        errors.push(file.name + '：' + (cause as Error).message);
      }
    }
    setAttachments(next);
    setReadingFiles(false);
    if (errors.length) setError(errors.join('\n'));
  }

  function applyTaskEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!edit.trim() || sessionLocked) return;
    setFeedback('');
    try {
      const result = editTopics(draft.topics, edit);
      const previous = new Map(draft.topics.map((task) => [task.id, task.question]));
      const results = Object.fromEntries(Object.entries(draft.results).filter(([id]) => result.topics.some((task) => task.id === id && task.question === previous.get(id))));
      update({ topics: result.topics, results });
      setFeedback(result.message);
      setEdit('');
      setError('');
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  function editOutline(id: string, changes: Partial<Draft['outline'][number]>) {
    update({ outline: draft.outline.map((item) => item.id === id ? { ...item, ...changes } : item) });
  }

  async function sendGeneration(command: ({ action: 'start' } & GenerationStart) | { action: 'pause' | 'resume' | 'cancel'; id: string }) {
    setSending(true);
    setError('');
    try {
      const next = await request<GenerationSnapshot>('POST', path + '/generation', command);
      await queryClient.cancelQueries({ queryKey: generationKey });
      queryClient.setQueryData<GenerationSnapshot | null>(generationKey, (previous) =>
        previous?.id === next.id && previous.revision > next.revision ? previous : next);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSending(false);
      void generationQuery.refetch();
    }
  }

  function start() {
    if (sessionLocked || !generationQuery.isSuccess) return;
    const plan = draft.mode === 'task'
      ? draft.topics.map(({ id, question }) => ({ id, question, title: question, level: 1 as const }))
      : draft.outline.map(({ id, title, level }) => ({ id, question: title.trim(), title: title.trim(), level }));
    if (!plan.length || plan.some(({ title }) => !title)) {
      setError('请至少保留一条任务或大纲标题，并填写所有标题。');
      return;
    }
    if (!draft.chainId && !draft.searchSources.length && !attachments.length) {
      setError('请选择至少一种检索源，或添加研究附件。');
      return;
    }
    const image = attachments.find((item) => item.kind === 'image');
    void sendGeneration({
      action: 'start', id: newId(), plan, mode: draft.mode, intent: draft.intent ?? identifyIntent(draft.topic),
      input: {
        topic: draft.topic, sources: draft.searchSources, chainId: draft.chainId,
        documents: attachments.flatMap((item) => item.kind === 'text' ? [{ title: item.title, text: item.text }] : []),
        image: image && { title: image.title, data: image.data }
      }
    });
  }

  async function connect() {
    setCheckingMcp(true);
    setError('');
    setFeedback('');
    try {
      const { tools, mode } = await request<{ tools: Draft['mcpTools']; mode: 'live' | 'preset' }>('POST', path + '/mcp/connect', undefined, { timeoutMs: 27000 });
      update({ mcpMode: mode, mcpTools: tools });
      setFeedback(mode === 'live' ? '已连接。工具清单已更新。' : '已启用预设工具清单，可前往工具集运行。');
    } catch (cause) {
      update({ mcpMode: 'off', mcpTools: [] });
      setError((cause as Error).message);
    } finally { setCheckingMcp(false); }
  }

  const results = Object.values(draft.results);
  const items = draft.mode === 'outline' ? draft.outline : draft.topics;
  const completedSections = generation ? Object.keys(generation.results).length : 0;
  const totalSections = generation?.plan.length ?? 0;
  const shownProgress = totalSections ? Math.round(100 * completedSections / totalSections) : 0;
  const showProcess = tab === 'home' || tab === 'research';

  return <div className="research-agent">
    <PageHeader eyebrow="科研工作区" title="任务智能体与 DeepResearch"
      actions={showProcess && <button className="btn" aria-pressed={processOpen} onClick={() => setProcessOpen(!processOpen)}>{processOpen ? '收起调用过程' : '查看调用过程'}</button>} />
    <Tabs items={navigation} value={tab} onChange={(value) => { setError(''); setFeedback(''); setTab(value); }} />
    {error && <InfoNote tone="danger">{error}</InfoNote>}
    {generation?.error && <InfoNote tone="danger">{generation.error}</InfoNote>}
    {generationQuery.isError && <InfoNote tone="warn">暂时无法同步研究进度。<button className="link-btn" onClick={() => void generationQuery.refetch()}>重新连接</button></InfoNote>}
    {!persisted && <InfoNote tone="warn">此浏览器无法保存草稿，下载报告后再离开页面。</InfoNote>}
    {tab === 'skills' && <Card title="技能广场">
      <div className="agent-skill-grid">{skillIds.map((id) => <article className="agent-skill-card" key={id}>
        <span className={'agent-skill-icon agent-skill-' + id} aria-hidden="true">{skills[id].icon}</span>
        <h3>{skills[id].label}</h3><p>{skills[id].detail}</p>
        <button className="btn" disabled={draft.pinned.includes(id)} onClick={() => update({ pinned: [...draft.pinned, id] })}>
          {draft.pinned.includes(id) ? '已添加到首页' : '添加到首页'}
        </button>
      </article>)}</div>
    </Card>}
    {tab === 'mcp' && <Card title="MCP 配置">
      <div className="stack">
        <div className="agent-connector">
          <div><h3>{settings.data?.connector.name ?? '课程研究工具服务'}</h3><p>Streamable HTTP · HTTPS</p></div>
          <span className={'tag ' + (draft.mcpMode !== 'off' ? 'green' : 'gray')}>{draft.mcpMode === 'live' ? '已连接' : draft.mcpMode === 'preset' ? '预设工具已启用' : '未启用'}</span>
        </div>
        {!settings.data?.connector.available && <InfoNote>内置预设工具可直接使用。外部 MCP 连接使用平台管理员配置的服务地址和访问凭据。</InfoNote>}
        <div className="btn-row">
          <button className="btn btn-primary" disabled={checkingMcp || settings.isPending} onClick={() => void connect()}>
            {checkingMcp ? '正在检查' : settings.data?.connector.available ? '检查连接并启用' : '启用预设工具'}
          </button>
          {draft.mcpMode !== 'off' && <button className="btn" disabled={checkingMcp} onClick={() => update({ mcpMode: 'off', mcpTools: [] })}>停用连接</button>}
        </div>
        {feedback && <p role="status">{feedback}</p>}
        <h3>可用工具</h3>
        {draft.mcpMode === 'preset' && <div className="btn-row"><button className="btn" onClick={() => setTab('tools')}>打开工具集</button></div>}
        {draft.mcpMode !== 'off' && draft.mcpTools.length ? <ul>{draft.mcpTools.map((tool) => <li key={tool.name}><b>{tool.name}</b> {tool.description}</li>)}</ul>
          : <p className="agent-muted">连接后可查看服务公布的工具。</p>}
      </div>
    </Card>}
    {tab === 'tools' && <ResearchAgentTools onPrompt={(prompt) => { update({ prompt }); setTab('home'); }} />}
    {tab === 'report' && (draft.report ? <div className="stack">
      {draft.intent?.skills.some((id) => id !== 'research') && <Card title="调用成果">
        <div className="btn-row">{outputMappings.filter(({ skill }) => draft.intent?.skills.includes(skill)).map(({ format, label, skill }) => (
          <button className="btn" key={format} onClick={async () => {
            if (!draft.report) return;
            setError('');
            const output = draft.report === finished?.report ? outputs.find((item) => item.skill === skill) : undefined;
            try {
              if (output) downloadBlob(output.blob, output.fileName);
              else {
                const { exportResearch, reshapeOutcome } = await import('./researchAgentExport');
                await exportResearch(skill === 'blog' ? reshapeOutcome(draft.report, '博客') : draft.report, format);
              }
            } catch (cause) { setError((cause as Error).message); }
          }}>{label}</button>
        ))}</div>
      </Card>}
      <ResearchAgentReport key={draft.report.blocks[0]?.id ?? draft.topic} report={draft.report} path={path} model={!!settings.data?.model} onChange={(report) => { setOutputs([]); update({ report }); }} />
    </div> : <Card title="研究报告"><p className="agent-muted">完成研究任务或大纲生成后，报告会出现在这里。</p>
      <button className="btn" onClick={() => setTab(draft.topic ? 'research' : 'home')}>返回研究工作区</button></Card>)}
    {showProcess && <div className={'agent-layout' + (processOpen ? ' agent-with-process' : '')}>
      <div className="stack">
        {tab === 'home' && <>
          <section className="agent-composer">
            <span className="agent-composer-label">科研助理</span>
            <h2>你想研究什么？</h2>
            <p>输入研究问题，或提出需要生成的报告、PPT、网站和博客。</p>
            <form className="stack" onSubmit={prepare}>
              <Field label="研究问题">
                <textarea className="input agent-textarea" maxLength={140} value={draft.prompt} onChange={(event) => { update({ prompt: event.target.value }); setPreferredSkill(undefined); }} rows={4}
                  placeholder="例：研究电子证据的审查要点，并生成课堂汇报 PPT" />
              </Field>
              <div className="between">
                <span className="caption">{preferredSkill ? '已选技能 · ' + skills[preferredSkill].label : draft.prompt.length + ' / 140'}</span>
                <button className="btn btn-primary" disabled={!draft.prompt.trim() || sessionLocked}>分析需求</button>
              </div>
            </form>
          </section>
          <Card title="首页技能" actions={<button className="btn btn-sm" onClick={() => setTab('skills')}>技能广场</button>}>
            <div className="agent-action-grid">{draft.pinned.map((id) => <div className="agent-pinned" key={id}>
              <button className="btn" aria-pressed={preferredSkill === id} onClick={() => setPreferredSkill(id)}>{skills[id].label}</button>
              {id !== 'research' && <button className="btn btn-sm" aria-label={'移除 ' + skills[id].label} onClick={() => {
                if (preferredSkill === id) setPreferredSkill(undefined);
                update({ pinned: draft.pinned.filter((item) => item !== id) });
              }}>移除</button>}
            </div>)}</div>
          </Card>
          <Card title="常用研究主题"><div className="btn-row">{topics.map((topic) => <button className="btn" key={topic} onClick={() => update({ prompt: topic })}>{topic}</button>)}</div></Card>
        </>}
        {tab === 'research' && (draft.topic ? <>
          <Card title={draft.topic} meta={draft.intent && <span className="tag blue">识别为：{draft.intent.label} · 调用技能 {draft.intent.skills.length} 个</span>}>
            <div className="agent-settings">
              <fieldset disabled={sessionLocked}>
                <legend>检索源设置</legend>
                <div className="agent-options">{sourceIds.map((id) => <label key={id}><input type="checkbox" checked={draft.searchSources.includes(id)}
                  disabled={!!draft.chainId} onChange={(event) => update({
                    searchSources: event.target.checked ? [...draft.searchSources, id] : draft.searchSources.filter((item) => item !== id)
                  })} />{sources[id]}</label>)}</div>
              </fieldset>
              <Field label="知识星链" hint={draft.chainId ? '检索限定在所选星链与上传资料。' : undefined}>
                <select className="select" disabled={sessionLocked} value={draft.chainId} onChange={(event) => update({ chainId: event.target.value })}>
                  <option value="">使用勾选的检索源</option>
                  {settings.data?.chains.map(({ id, name, count }) => <option key={id} value={id}>{name} · {count} 项资源</option>)}
                  {draft.chainId && !settings.data?.chains.some(({ id }) => id === draft.chainId) && <option value={draft.chainId}>先前选择的星链</option>}
                </select>
              </Field>
            </div>
            {settings.isError && <InfoNote tone="warn">未能读取平台研究选项。<button className="link-btn" onClick={() => void settings.refetch()}>重试</button></InfoNote>}
            <div className="agent-uploads">
              <div className="btn-row">
                <label className="btn agent-upload-label" aria-disabled={sessionLocked || readingFiles}>上传文件
                  <input type="file" aria-label="上传研究文件" accept=".txt,.md,.docx,.pdf" multiple disabled={sessionLocked || readingFiles} onChange={(event) => { void addFiles(event.target.files); event.currentTarget.value = ''; }} />
                </label>
                <label className="btn agent-upload-label" aria-disabled={sessionLocked || readingFiles}>上传图片
                  <input type="file" aria-label="上传研究图片" accept="image/png,image/jpeg,image/webp" disabled={sessionLocked || readingFiles} onChange={(event) => { void addFiles(event.target.files); event.currentTarget.value = ''; }} />
                </label>
                {readingFiles && <span role="status">正在读取附件</span>}
              </div>
              {!!attachments.length && <ul className="agent-attachment-list">{attachments.map((file) => <li key={file.id}>
                {file.kind === 'image' && <img src={file.data} alt="" />}
                <span>{file.title}</span><button className="link-btn" disabled={sessionLocked} onClick={() => setAttachments((previous) => previous.filter((item) => item.id !== file.id))}>移除</button>
              </li>)}</ul>}
              {!!rememberedAttachments.length && <ul className="agent-attachment-list">{rememberedAttachments.map((name, index) =>
                <li key={index}><span>{name}</span><span className="caption">本次研究附件</span></li>)}</ul>}
            </div>
          </Card>
          <Card title="研究方案">
            <div className="agent-mode" aria-label="研究模式">
              <button className="btn" aria-pressed={draft.mode === 'task'} disabled={sessionLocked} onClick={() => update({ mode: 'task' })}>任务模式</button>
              <button className="btn" aria-pressed={draft.mode === 'outline'} disabled={sessionLocked} onClick={() => update({ mode: 'outline' })}>大纲模式</button>
            </div>
            {draft.mode === 'task' ? <div className="stack">
              <ol className="agent-plan">{draft.topics.map((item, index) => <li key={item.id}>
                <span className="agent-step">{index + 1}</span><b>{item.question}</b>
                {draft.results[item.id] && <span className="tag green">完成</span>}
              </li>)}</ol>
              <form className="agent-task-form" onSubmit={applyTaskEdit}>
                <Field label="自然语言编辑任务" hint="例如：新增 样本选择，删除第 2 项，修改第 1 项为 研究范围。">
                  <input className="input" value={edit} maxLength={260} disabled={sessionLocked} onChange={(event) => setEdit(event.target.value)} />
                </Field>
                <button className="btn" disabled={!edit.trim() || sessionLocked}>应用指令</button>
              </form>
              {feedback && <p className="agent-feedback" role="status">{feedback}</p>}
            </div> : <div className="stack">
              <ol className="agent-outline">{draft.outline.map(({ id, level, title }, index) => <li className={'outline-level-' + level} key={id}>
                <span className="agent-step">{index + 1}</span>
                <select className="select" aria-label={'标题 ' + (index + 1) + ' 级别'} value={level} disabled={sessionLocked} onChange={(event) => editOutline(id, { level: Number(event.target.value) as 1 | 2 | 3 })}>
                  <option value={1}>一级标题</option><option value={2}>二级标题</option><option value={3}>三级标题</option>
                </select>
                <input className="input" aria-label={'大纲标题 ' + (index + 1)} maxLength={160} value={title} disabled={sessionLocked} onChange={(event) => editOutline(id, { title: event.target.value })} />
                <button className="btn btn-sm" disabled={sessionLocked} aria-label={'删除标题 ' + (index + 1)} onClick={() => update({ outline: draft.outline.filter((item) => item.id !== id) })}>删除</button>
              </li>)}</ol>
              <div className="btn-row"><button className="btn" disabled={draft.outline.length >= 10 || sessionLocked}
                onClick={() => update({ outline: [...draft.outline, { id: newId(), level: 1, title: '' }] })}>添加标题</button></div>
            </div>}
            <div className="agent-generation stack">
              {(totalSections > 0 || draft.report) && <div className="stack">
                <div className="between"><b>报告生成进度</b><span role="status">{
                  phase === 'pausing' ? '当前小节结束后暂停' : phase === 'paused' ? '已暂停' :
                    phase === 'error' ? '生成已中断，可继续' : phase === 'cancelled' ? '本次生成已结束，已保留检索结果' :
                      phase === 'done' || (!totalSections && draft.report) ? '报告已生成' : completedSections + ' / ' + totalSections + ' 小节'
                }</span></div>
                <Progress value={!totalSections && draft.report ? 100 : shownProgress} />
                {busy && <p className="caption">离开或刷新页面后，仍可回到本次研究查看进度。</p>}
              </div>}
              <div className="btn-row">
                {!sessionLocked && <button className="btn btn-primary" disabled={readingFiles || !items.length || !generationQuery.isSuccess} onClick={start}>{draft.mode === 'outline' ? '根据大纲生成文档' : '开始检索并生成报告'}</button>}
                {busy && generation && <button className="btn" disabled={phase === 'pausing' || sending} onClick={() => void sendGeneration({ action: 'pause', id: generation.id })}>暂停生成</button>}
                {canResume && generation && <>
                  <button className="btn btn-primary" disabled={sending} onClick={() => void sendGeneration({ action: 'resume', id: generation.id })}>继续生成</button>
                  <button className="btn" disabled={sending} onClick={() => void sendGeneration({ action: 'cancel', id: generation.id })}>结束本次生成</button>
                </>}
                {draft.report && <button className="btn" onClick={() => setTab('report')}>查看研究报告</button>}
              </div>
            </div>
          </Card>
          <Card title="检索结果" meta={results.length + ' 条'}>
            {results.length ? <div className="stack">{results.map((result, index) => <ResultCard key={result.question + ':' + index} index={index} result={result} />)}</div>
              : <p className="agent-muted">每完成一项检索，这里会显示证据、结论及出处。</p>}
          </Card>
        </> : <Card title="DeepResearch"><p className="agent-muted">先输入一个研究问题，再选择任务模式或大纲模式。</p>
          <button className="btn" onClick={() => setTab('home')}>输入研究问题</button></Card>)}
      </div>
      <ProcessPanel draft={draft} phase={phase} attachmentCount={attachments.length || rememberedAttachments.length} current={current} open={processOpen} outputs={outputs} />
    </div>}
  </div>;
}

export function ResearchAgentPage() {
  const cid = useCid();
  const account = useSession((state) => state.user?.userId) ?? '';
  return <Workspace key={cid + ':' + account} cid={cid} account={account} />;
}
