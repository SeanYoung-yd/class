import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { request } from '@/api/client';
import { useSession } from '@/app/session';
import { Card, Field, Loading, PageHeader, StateView } from '@/components/ui';
import { GraphCanvas } from '@/renderers/GraphCanvas';
import type { Chapter, GraphNode, KnowledgePoint, ProblemGraph, ProblemNode } from '@/types/domain';
import { useAsyncAction, useCid } from '../common';
import { microcoursePath } from './KnowledgeSearch';

type Comparison = ProblemNode & { connected: boolean; response: string };
type Problem = Pick<ProblemGraph, 'coreQuestion' | 'children'>;

export function ProblemGraphPage() {
  const cid = useCid();
  const { gid = 'G-001' } = useParams();
  const role = useSession((state) => state.user?.role);
  const problem = useQuery<Problem>({ queryKey: ['problem', cid, gid], queryFn: () => api.graphs.problem(cid, gid) });
  const chapters = useQuery({ queryKey: ['graph-chapters', cid], queryFn: () => request<Chapter[]>('GET', `/courses/${cid}/graph-chapters`) });
  const knowledge = useQuery<{ items: KnowledgePoint[] }>({ queryKey: ['problem-kps', cid], queryFn: () => api.rules.kps(cid) });
  const [draft, setDraft] = useState<Problem | null>(null);
  const { run, busy, error } = useAsyncAction();
  if (problem.isLoading || chapters.isLoading || knowledge.isLoading) return <Loading />;
  if (problem.isError || chapters.isError || knowledge.isError || !problem.data) return <StateView kind="error" />;
  const canEdit = role === 'teacher' || role === 'maintenance';
  const chapterList = chapters.data ?? [];
  const points = knowledge.data?.items ?? [];
  function update(orderNo: number, changes: Partial<ProblemNode>) {
    setDraft((previous) => previous && { ...previous, children: previous.children.map((item) => item.orderNo === orderNo ? { ...item, ...changes } : item) });
  }
  async function save() {
    if (!draft) return;
    const response = await run(() => api.graphs.saveProblem(cid, gid, draft), '问题图谱已保存');
    if (response) {
      await problem.refetch();
      setDraft(null);
    }
  }
  return <div className="stack">
    <PageHeader title="问题图谱" sub="围绕核心问题建立联系，提交后查看参考答案并自评。" actions={<>
      <Link className="btn" to={`/c/${cid}/design/graph/${gid}`}>返回图谱</Link>
      {canEdit && <button className="btn" disabled={busy} onClick={() => setDraft(draft ? null : problem.data!)}>{draft ? '返回探索' : '编辑问题与内容组'}</button>}
    </>} />
    {error && <div className="notice danger" role="alert">{error}</div>}
    {draft ? <Card title="编辑问题图谱"><div className="stack">
      <Field label="核心问题"><input className="input" name="coreQuestion" value={draft.coreQuestion} onChange={(event) => setDraft({ ...draft, coreQuestion: event.target.value })} placeholder="输入本课的核心问题" /></Field>
      {draft.children.map((item) => <section key={item.orderNo} className="card card-pad stack">
        <div className="between"><h3>子问题 {item.orderNo}</h3>{draft.children.length > 1 && <button className="link-btn danger" onClick={() => setDraft({ ...draft, children: draft.children.filter((entry) => entry.orderNo !== item.orderNo) })}>移除</button>}</div>
        <Field label="问题"><input className="input" name={`question-${item.orderNo}`} value={item.question} onChange={(event) => update(item.orderNo, { question: event.target.value })} placeholder="输入子问题" /></Field>
        <Field label="参考答案"><textarea className="textarea" name={`reference-${item.orderNo}`} value={item.answer} onChange={(event) => update(item.orderNo, { answer: event.target.value })} placeholder="输入学生提交后可查看的答案" /></Field>
        <div className="grid grid-2">
          <Field label="所属章节"><select className="select" value={item.chapterId ?? ''} onChange={(event) => update(item.orderNo, { chapterId: event.target.value })}><option value="">未分配</option>{chapterList.map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.level > 1 && '　'}{chapter.name}</option>)}</select></Field>
          <Field label="自定义内容组"><input className="input" name={`contentGroup-${item.orderNo}`} value={item.contentGroup ?? ''} onChange={(event) => update(item.orderNo, { contentGroup: event.target.value })} placeholder="输入组名，如证据审查" /></Field>
        </div>
      </section>)}
      <div className="btn-row">
        <button className="btn" disabled={draft.children.length >= 30} onClick={() => setDraft({ ...draft, children: [...draft.children, { orderNo: Math.max(0, ...draft.children.map((item) => item.orderNo)) + 1, question: '', answer: '' }] })}>新增子问题</button>
        <button className="btn btn-primary" disabled={busy} onClick={save}>保存问题图谱</button>
      </div>
    </div></Card> : <ProblemExploration key={`${cid}/${gid}`} cid={cid} gid={gid} problem={problem.data} chapters={chapterList} points={points} />}
  </div>;
}

function ProblemExploration({ cid, gid, problem, chapters, points }: { cid: string; gid: string; problem: Problem; chapters: Chapter[]; points: KnowledgePoint[] }) {
  const [unit, setUnit] = useState('');
  const [section, setSection] = useState('');
  const [group, setGroup] = useState('');
  const [exploring, setExploring] = useState(false);
  const [coreActive, setCoreActive] = useState(false);
  const [links, setLinks] = useState<number[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [comparison, setComparison] = useState<Comparison[] | null>(null);
  const [assessment, setAssessment] = useState('');
  const { run, busy, error } = useAsyncAction();

  const chapterId = section || unit;
  const scopeItems = problem.children.filter((item) => !chapterId || item.chapterId === chapterId || chapters.some((chapter) => chapter.id === item.chapterId && chapter.parentId === chapterId));
  const groups = [...new Set(scopeItems.flatMap((item) => item.contentGroup ? [item.contentGroup] : []))];
  const visible = scopeItems.filter((item) => !group || item.contentGroup === group);
  const allowedChapters = new Set(visible.flatMap((item) => item.chapterId ? [item.chapterId] : []));
  const related = points.filter((point) =>
    (!chapterId || point.chapterId === chapterId || point.sectionId === chapterId) &&
    (allowedChapters.has(point.chapterId) || allowedChapters.has(point.sectionId)));
  const graphNodes: GraphNode[] = [
    { id: 'root', name: problem.coreQuestion, parentId: null, level: 0, sourceKpId: null },
    ...visible.map((item) => ({ id: String(item.orderNo), name: item.question, parentId: 'root', level: 1, sourceKpId: null })),
  ];
  const graphEdges = visible.filter((item) => !exploring || links.includes(item.orderNo)).map((item) => ({
    id: `link-${item.orderNo}`, sourceId: 'root', targetId: String(item.orderNo), relationType: 'related', label: '问题关联',
  }));

  function resetComparison() { setComparison(null); setAssessment(''); }
  function restart() {
    setCoreActive(false);
    setLinks([]);
    setAnswers({});
    resetComparison();
  }
  function selectNode(id: string) {
    if (!exploring || busy) return;
    if (id === 'root') { setCoreActive((active) => !active); return; }
    if (!coreActive) return;
    const orderNo = Number(id);
    setLinks((previous) => previous.includes(orderNo) ? previous.filter((number) => number !== orderNo) : [...previous, orderNo]);
    resetComparison();
  }
  async function submit() {
    const result = await run(() => request<Comparison[]>('POST', `/courses/${cid}/graphs/${gid}/problem/compare`, {
      chapterId, contentGroup: group, connectedOrderNos: links, answers,
    }));
    if (result) { setAssessment(''); setComparison(result); }
  }
  return <>
    <Card title="探索范围"><div className="grid grid-3">
      <Field label="教学单元"><select className="select" value={unit} disabled={busy} onChange={(event) => { setUnit(event.target.value); setSection(''); setGroup(''); restart(); }}><option value="">全部单元</option>{chapters.filter((chapter) => chapter.level === 1).map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.name}</option>)}</select></Field>
      <Field label="小节"><select className="select" value={section} disabled={!unit || busy} onChange={(event) => { setSection(event.target.value); setGroup(''); restart(); }}><option value="">{unit ? '本单元全部小节' : '先选择教学单元'}</option>{chapters.filter((chapter) => chapter.parentId === unit).map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.name}</option>)}</select></Field>
      <Field label="内容组"><select className="select" value={group} disabled={busy || !groups.length} onChange={(event) => { setGroup(event.target.value); restart(); }}><option value="">全部内容组</option>{groups.map((label) => <option key={label}>{label}</option>)}</select></Field>
    </div></Card>
    {!visible.length ? <StateView kind="empty" title="当前范围没有问题" description="选择其他教学单元、小节或内容组。" /> : <>
      <Card title="问题网络" meta={exploring ? `已连接 ${links.length} / ${visible.length} 个子问题` : `${visible.length} 个子问题`}>
        <div className="stack">
          <div className="btn-row">
            <button className="btn btn-primary" disabled={busy} onClick={() => { setExploring(!exploring); restart(); }}>{exploring ? '退出探索模式' : '开启探索模式'}</button>
            {exploring && <button className="btn" disabled={busy || !links.length} onClick={restart}>清除连线</button>}
          </div>
          {exploring && <p className="caption" aria-live="polite">{coreActive ? '选择子问题添加连线，再次选择可取消。' : '先选择核心问题，再连接子问题。'}</p>}
          <GraphCanvas nodes={graphNodes} edges={graphEdges} form="network" height={360} onSelect={selectNode}
            pressedIds={exploring ? [...(coreActive ? ['root'] : []), ...links.map(String)] : undefined} />
          {exploring && <details>
            <summary>用列表连线</summary>
            <div className="stack">
              <button className="btn" aria-pressed={coreActive} onClick={() => selectNode('root')} disabled={busy}>核心问题 · {problem.coreQuestion}</button>
              {visible.map((item) => <label className="check" key={item.orderNo}>
                <input type="checkbox" checked={links.includes(item.orderNo)} disabled={busy || !coreActive} onChange={() => selectNode(String(item.orderNo))} />{item.question}
              </label>)}
            </div>
          </details>}
        </div>
      </Card>
      <Card title="相关知识点" meta={`${related.length} 个知识点`}>
        {related.length ? <div className="row">{related.map((point) => <Link className="tag blue" key={point.id} to={microcoursePath(point, gid, true)}>{point.name}</Link>)}</div> : <p className="caption">当前范围暂无关联知识点。</p>}
      </Card>
      {exploring && <Card title="提交与对照"><div className="stack">
        {error && <div className="notice danger" role="alert">{error}</div>}
        {!links.length && <p className="caption">连接至少一个子问题后可提交。</p>}
        {visible.filter((item) => links.includes(item.orderNo)).map((item) => <Field key={item.orderNo} label={item.question}>
          <textarea className="textarea" name={`answer-${item.orderNo}`} value={answers[item.orderNo] ?? ''} disabled={busy} placeholder="输入你对这个问题的理解（选填）" onChange={(event) => { setAnswers((previous) => ({ ...previous, [item.orderNo]: event.target.value })); resetComparison(); }} />
        </Field>)}
        <div className="btn-row"><button className="btn btn-primary" disabled={busy || !links.length} onClick={submit}>{busy ? '正在提交…' : '提交并查看对照'}</button></div>
        {comparison && <section className="stack" aria-live="polite">
          <h3>参考对照</h3>
          <p>本次连接 {comparison.filter((item) => item.connected).length} 条，参考网络有 {comparison.length} 条。</p>
          {comparison.map((item) => <article className="card card-pad stack" key={item.orderNo}>
            <div className="between"><strong>{item.question}</strong><span className={`tag ${item.connected ? 'green' : 'gray'}`}>{item.connected ? '已连接' : '未连接'}</span></div>
            <p>我的回答 · {item.response || '未填写'}</p>
            <p>参考答案 · {item.answer}</p>
          </article>)}
          <Field label="我的自评"><select className="select" value={assessment} onChange={(event) => setAssessment(event.target.value)}><option value="">选择掌握程度</option><option>已掌握</option><option>需要复习部分内容</option><option>需要重新梳理</option></select></Field>
        </section>}
      </div></Card>}
    </>}
  </>;
}
