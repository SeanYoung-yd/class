import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { Card, DataTable, Field, InlineError, Loading, Modal, PageHeader, Pagination, StateView, Toggle } from '@/components/ui';
import type { PeerAssignmentDetail, PeerConfiguration, PeerResult, PeerReviewItem, PeerWeight } from '@/types/domain';
import { fmtDate, useAsyncAction, useCid } from '../common';

export default function PeerPage() {
  const cid = useCid();
  const user = useSession((state) => state.user);
  const isStudent = user?.role === 'student';
  const [page, setPage] = useState(1);
  const weights = useQuery({ queryKey: ['peer-weights', cid], queryFn: () => api.peer.weights(cid) });
  const config = useQuery({ queryKey: ['peer-configuration', cid, user?.account], queryFn: () => api.peer.configuration(cid), enabled: !isStudent });
  const list = useQuery({
    queryKey: ['peer-assignments', cid, user?.account, page], queryFn: () => api.peer.assignments(cid, page),
    refetchOnWindowFocus: 'always'
  });
  const lastPage = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : page;
  useEffect(() => { if (page > lastPage) setPage(lastPage); }, [page, lastPage]);
  if (weights.isLoading || list.isLoading || config.isLoading) return <Loading />;
  if (!weights.data || !list.data || (!isStudent && !config.data)) return <StateView kind="error" />;
  const reviews = list.data.reviewsToDo ?? [];
  const pending = reviews.filter((review) => review.score === null);
  const submitted = reviews.filter((review) => review.score !== null);
  const { teacherWeight, studentWeight, participationWeight } = weights.data;
  return <div>
    <PageHeader eyebrow={isStudent ? '我的学习' : '考核评价'} title="作业互评" actions={isStudent && <button className="btn" disabled={list.isFetching} onClick={() => list.refetch()}>刷新任务</button>} />
    <div className="stack">
      {config.data && !isStudent && <PeerConfigurationCard key={cid} cid={cid} config={config.data} />}
      {isStudent && <>
        <Card title="待互评" meta={`${pending.length} 份作业`}>
          {pending.length ? <div className="grid grid-2">{pending.map((item) => <PeerReviewCard key={item.id} cid={cid} item={item} />)}</div>
            : <StateView kind="empty" title="暂无待评作业" description="教师分配作业后，会出现在这里。" />}
        </Card>
        {submitted.length > 0 && <Card title="已提交互评" meta={`${submitted.length} 份作业`}>
          <div className="grid grid-2">{submitted.map((item) => <PeerReviewCard key={item.id} cid={cid} item={item} />)}</div>
        </Card>}
      </>}
      <div className={isStudent ? 'stack' : 'workspace-split'}>
        <Card title={isStudent ? '我的作业互评结果' : '互评任务与结果'} meta={`最终分 = 教师评分 × ${teacherWeight}% + 互评均分 × ${studentWeight}% + 参与率 × ${participationWeight}%`}>
          <DataTable<PeerResult> rows={list.data.items} rowKey={(row) => row.id} empty="暂无互评结果" columns={[
            { key: 'title', title: '作业' },
            ...(!isStudent ? [{ key: 'studentName', title: '提交人' }] : []),
            { key: 'teacherScore', title: '教师评分', align: 'right', render: (row) => row.teacherScore ?? '待评分' },
            { key: 'score', title: '互评均分', align: 'right', render: (row) => row.score ?? '待评分' },
            { key: 'participation', title: '评阅参与率', align: 'right', render: (row) => row.reviewerCount ? `${row.submittedCount}/${row.reviewerCount} · ${Math.round(row.participation)}%` : '未分配 · 0%' },
            { key: 'total', title: '最终分', align: 'right', render: (row) => row.total ?? '待评定' }
          ]} />
          {list.data.total > list.data.pageSize && <Pagination page={page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />}
        </Card>
        {!isStudent && <PeerWeightsCard key={`${cid}/${teacherWeight}/${studentWeight}/${participationWeight}`} cid={cid} weights={weights.data} />}
      </div>
    </div>
  </div>;
}

function PeerConfigurationCard({ cid, config }: { cid: string; config: PeerConfiguration }) {
  const [selected, setSelected] = useState('');
  const [reviewing, setReviewing] = useState('');
  const assignment = config.assignments.find((item) => item.id === selected) ?? config.assignments[0];
  return <Card title="分配互评作业" actions={assignment && <button className="btn btn-sm" onClick={() => setReviewing(assignment.id)}>查看作业与评阅</button>}>
    {assignment ? <div className="stack">
      <Field label="选择已提交的作业">
        <select className="select" value={assignment.id} onChange={(event) => setSelected(event.target.value)}>
          {config.assignments.map((item) => <option key={item.id} value={item.id}>
            {item.title} · {item.studentName} · {fmtDate(item.submittedAt)} · {item.id}{item.reviewerIds.length ? ` · 已分配 ${item.reviewerIds.length} 人` : ''}
          </option>)}
        </select>
      </Field>
      <ReviewerForm key={`${assignment.id}/${assignment.reviewerIds.join(',')}`} cid={cid} assignment={assignment} students={config.students} />
    </div> : <StateView kind="empty" title="暂无可分配的作业" description="学生提交或教师导入作业后即可分配评阅人。" />}
    {reviewing && <AssignmentReviewModal key={reviewing} cid={cid} assignmentId={reviewing} onClose={() => setReviewing('')} />}
  </Card>;
}

function AssignmentReviewModal({ cid, assignmentId, onClose }: { cid: string; assignmentId: string; onClose: () => void }) {
  const query = useQuery({ queryKey: ['peer-assignment-review', cid, assignmentId], queryFn: () => api.peer.assignmentReview(cid, assignmentId) });
  return <Modal open title={query.data?.title ?? '作业评阅'} onClose={onClose} wide>
    {query.data ? <AssignmentReview key={`${assignmentId}/${query.data.teacherScore}`} cid={cid} assignmentId={assignmentId} detail={query.data} />
      : query.isLoading ? <Loading /> : <StateView kind="error" title="作业详情暂不可用" />}
  </Modal>;
}

function AssignmentReview({ cid, assignmentId, detail }: { cid: string; assignmentId: string; detail: PeerAssignmentDetail }) {
  const [score, setScore] = useState(detail.teacherScore?.toString() ?? '');
  const { run, busy, error } = useAsyncAction();
  return <div className="stack">
    <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{detail.content}</p>
    {detail.taskPointId ? <div className="row">
      <span>教师评分 {detail.teacherScore ?? '待评分'}</span>
      <Link className="btn btn-sm" to={`/c/${cid}/design/competency/taskpoints/${detail.taskPointId}`}>去作业任务点评分</Link>
    </div> : <div className="row" style={{ alignItems: 'end' }}>
      <Field label="教师评分"><input className="input" type="number" min={0} max={100} step={0.1} value={score} onChange={(event) => setScore(event.target.value)} /></Field>
      <button className="btn btn-primary" disabled={busy || !score || Number(score) < 0 || Number(score) > 100 || Number(score) === detail.teacherScore} onClick={() => run(() => api.peer.gradeAssignment(cid, assignmentId, Number(score)), '教师评分已保存')}>保存教师评分</button>
    </div>}
    {error && <InlineError>{error}</InlineError>}
    <DataTable rows={detail.reviews.map((review) => ({ ...review, id: review.reviewer }))} empty="暂无已提交的互评" columns={[
      { key: 'reviewerName', title: '评阅学生' }, { key: 'score', title: '评分' }, { key: 'comment', title: '互评意见' }
    ]} />
  </div>;
}

function ReviewerForm({ cid, assignment, students }: { cid: string; assignment: PeerConfiguration['assignments'][number]; students: PeerConfiguration['students'] }) {
  const [reviewers, setReviewers] = useState(assignment.reviewerIds);
  const { run, busy } = useAsyncAction();
  const eligible = students.filter((student) => student.id !== assignment.studentId);
  const changed = reviewers.length !== assignment.reviewerIds.length || reviewers.some((id) => !assignment.reviewerIds.includes(id));
  return <>
    <div className="stack" role="group" aria-label="评阅学生">
      <strong>评阅学生</strong>
      {eligible.length ? <div className="btn-row">{eligible.map((student) => <Toggle key={student.id} label={`${student.name}（${student.id}）`} disabled={busy} checked={reviewers.includes(student.id)} onChange={(checked) => setReviewers((ids) => checked ? [...ids, student.id] : ids.filter((id) => id !== student.id))} />)}</div>
        : <p className="caption">本课程暂无可评阅这份作业的其他学生。</p>}
    </div>
    <p className="caption">取消勾选会撤回该学生的待评任务。已提交的评分与意见会保留。</p>
    <div><button className="btn btn-primary" disabled={busy || !changed} onClick={async () => {
      const saved = await run(() => api.peer.saveConfiguration(cid, assignment.id, reviewers), '互评分配已保存');
      if (saved) setReviewers(saved.reviewerIds);
    }}>保存互评分配</button></div>
  </>;
}

function PeerWeightsCard({ cid, weights }: { cid: string; weights: PeerWeight }) {
  const [draft, setDraft] = useState(weights);
  const { run, busy } = useAsyncAction();
  const sum = draft.teacherWeight + draft.studentWeight + draft.participationWeight;
  const valid = sum === 100 && [draft.teacherWeight, draft.studentWeight, draft.participationWeight].every((value) => value >= 0 && value <= 100);
  return <Card title="权重配置" meta={`当前合计 ${sum}%`}>
    <div className="stack">
      <Field label="教师评分权重（%）"><input className="input" type="number" min={0} max={100} value={draft.teacherWeight} onChange={(event) => setDraft({ ...draft, teacherWeight: Number(event.target.value) })} /></Field>
      <Field label="学生互评权重（%）"><input className="input" type="number" min={0} max={100} value={draft.studentWeight} onChange={(event) => setDraft({ ...draft, studentWeight: Number(event.target.value) })} /></Field>
      <Field label="参与率权重（%）"><input className="input" type="number" min={0} max={100} value={draft.participationWeight} onChange={(event) => setDraft({ ...draft, participationWeight: Number(event.target.value) })} /></Field>
      {!valid && <InlineError>每项权重须在 0%–100% 之间，三项合计为 100%。</InlineError>}
      <button className="btn btn-primary" disabled={busy || !valid} onClick={() => run(() => api.peer.saveWeights(cid, draft), '互评权重已保存')}>保存权重</button>
    </div>
  </Card>;
}

function PeerReviewCard({ cid, item }: { cid: string; item: PeerReviewItem }) {
  const { run, busy } = useAsyncAction();
  const [score, setScore] = useState('');
  const [comment, setComment] = useState('');
  const submitted = item.score !== null;
  return <Card title={item.title}>
    <div className="stack">
      <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{item.content}</p>
      {submitted ? <>
        <strong>评分 {item.score} 分</strong>
        <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{item.comment}</p>
      </> : <>
        <Field label="互评分数"><input className="input" type="number" min={0} max={100} value={score} onChange={(event) => setScore(event.target.value)} /></Field>
        <Field label="互评意见"><textarea className="textarea" maxLength={1000} value={comment} onChange={(event) => setComment(event.target.value)} /></Field>
        <button className="btn btn-primary" disabled={busy || score === '' || Number(score) < 0 || Number(score) > 100 || !comment.trim()} onClick={() => run(() => api.peer.review(cid, item.id, Number(score), comment), '互评已提交')}>提交互评</button>
      </>}
    </div>
  </Card>;
}
