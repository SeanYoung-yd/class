import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, InfoNote, Loading, StateView, cx } from '@/components/ui';
import { practiceLabels, type PracticeConfig, type PracticeKind } from '@/domain/learningPractice';
import { useAsyncAction } from '../common';
import { ChainEditor } from './ChainEditor';
import { LadderEditor } from './LadderEditor';
import { PracticeLearner, PracticeReport } from './PracticeLearner';
import { SelectField } from './PracticeFields';
import { StoryEditor } from './StoryEditor';
import { practiceApi, type PracticeRequest, type PracticeView } from './learningPracticeApi';
import { practiceTemplate } from '@/domain/learningPracticeTemplates';
import './learningPractice.css';

const types = Object.entries(practiceLabels) as [PracticeKind, string][];
const descriptions = {
  ladder: '围绕核心问题配置认知维度，学生答对后逐层解锁。',
  story: '配置智能体角色、分支章节与可重玩的剧情路径。',
  chain: '连接实践节点与记忆映射，按真实学习路径汇总评价。',
};

export function LearningPractice({ cid, tpid, pointName, student }: { cid: string; tpid: string; pointName: string; student: boolean }) {
  const api = practiceApi(cid, tpid);
  const key = ['learning-practice', cid, tpid, student] as const;
  const q = useQuery({ queryKey: key, queryFn: api.read, retry: false });
  const qc = useQueryClient();
  const view = q.data;
  return <section className="learning-practice" aria-label="AI 实践任务">
    {q.isLoading ? <Loading /> : q.isError || !view
      ? <StateView kind="error" title="实践任务读取失败" actions={<button className="btn" onClick={() => q.refetch()}>重新读取</button>} />
      : student ? view.config && view.run ? <>
        <header className="practice-banner">
          <div><span className="practice-kicker">AI 实践 · {view.courseName}</span><h2>{view.config.title}</h2><p>{practiceLabels[view.config.kind]}</p></div>
          <span className="practice-status">{view.run.current ? '学习进行中' : '本次实践已完成'}</span>
        </header>
        <PracticeLearner key={view.revision} config={view.config} run={view.run} api={api} cid={cid} tpid={tpid} update={(current) => qc.setQueryData<PracticeView>(key, current)} />
      </> : <Card title="AI 实践"><p>教师尚未发布该实践任务。</p></Card>
        : <PracticeEditor key={view.revision} init={view} pointName={pointName} api={api} queryKey={key} refresh={() => void q.refetch()} />}
  </section>;
}

function PracticeEditor({ init, pointName, api, queryKey, refresh }: {
  init: PracticeView; pointName: string; api: PracticeRequest; queryKey: readonly unknown[]; refresh: () => void;
}) {
  const [draft, setDraft] = useState<PracticeConfig | null>(init.config);
  const [selectedReport, pickReport] = useState(init.reports?.[0]?.studentId ?? '');
  const { run, busy, error } = useAsyncAction();
  const report = init.reports?.find(({ studentId }) => studentId === selectedReport) ?? init.reports?.[0];
  function selectKind(kind: PracticeKind) {
    if (draft?.kind !== kind) setDraft(practiceTemplate(kind, pointName));
  }
  async function save(published: boolean) {
    if (!draft) return;
    const result = await run(() => api.save(init.revision, { ...draft, published }), published ? '实践任务已发布' : '实践草稿已保存');
    if (result) refresh();
  }
  const changed = JSON.stringify(draft) !== JSON.stringify(init.config);
  return <div className="stack">
    <header className="practice-banner">
      <div><span className="practice-kicker">AI 实践 · {init.courseName}</span><h2>{draft ? practiceLabels[draft.kind] : '配置课程实践'}</h2><p>{draft ? draft.title : '为该任务点选择一种实践类型'}</p></div>
      <span className="practice-status">{init.config?.published ? '已发布' : '待发布'}</span>
    </header>
    {(!init.config?.published || !draft) && <div className="practice-template-grid" aria-label="选择实践模板">
      {types.map(([id, name]) => <button aria-pressed={draft?.kind === id} className={cx('practice-type', draft?.kind === id && 'is-selected')} key={id} onClick={() => selectKind(id)}><b>{name}</b><small>{descriptions[id]}</small></button>)}
    </div>}
    {draft && <>
      <div className="between practice-editor-actions">
        <span className="caption">{changed ? '有未保存的配置' : '当前配置已保存'}</span>
        <div className="row">
          {!init.config?.published && <button className="btn" disabled={busy || !changed} onClick={() => save(false)}>保存草稿</button>}
          <button className="btn btn-primary" disabled={busy || !changed && !!init.config?.published} onClick={() => save(true)}>{busy ? '正在保存…' : init.config?.published ? '保存发布版本' : '发布实践任务'}</button>
        </div>
      </div>
      {error && <InfoNote tone="danger">{error}</InfoNote>}
      <div className="practice-editor">
        {draft.kind === 'ladder' && <LadderEditor key="ladder" config={draft} change={setDraft} courseName={init.courseName} api={api} queryKey={queryKey} />}
        {draft.kind === 'story' && <StoryEditor key="story" config={draft} change={setDraft} />}
        {draft.kind === 'chain' && <ChainEditor key="chain" config={draft} change={setDraft} api={api} queryKey={queryKey} onPublish={() => { if (!busy) void save(true); }} />}
      </div>
      {report && init.config && <Card title="学生实践评价">
        <SelectField label="选择学生报告" value={report.studentId} options={(init.reports ?? []).map(({ studentId, name }) => [studentId, name] as const)} onChange={pickReport} />
        <PracticeReport config={init.config} run={report.run} />
      </Card>}
    </>}
  </div>;
}
