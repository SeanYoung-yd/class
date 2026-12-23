import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { request } from '@/api/client';
import { useSession } from '@/app/session';
import { DataTable, Field, Loading, Modal, StateView } from '@/components/ui';
import { TASK_POINT_GRADE_TYPES, taskPointTypeLabel } from '@/data/labels';
import type { ManagedTaskPoint, TaskGradeRow } from '@/domain/taskPointResults';
import { fmtDate, useAsyncAction } from '../common';
import { downloadTaskPointCsv } from './taskPointCsv';
import './taskPointResults.css';

const gradeStatus = { completed: '已完成', started: '进行中', pending: '待批阅', not_started: '未开始' };

export function TaskPointGradeDialog({ cid, point, onClose, initialStudentId = '', readOnly = false }: {
  cid: string; point: ManagedTaskPoint; onClose: () => void; initialStudentId?: string; readOnly?: boolean;
}) {
  const endpoint = `/courses/${cid}/taskpoints/${point.id}/offline-grade`;
  const viewer = useSession((state) => state.user);
  const query = useQuery({
    queryKey: ['task-point-grades', cid, point.id, viewer?.userId, viewer?.role],
    queryFn: () => request<TaskGradeRow[]>('GET', endpoint)
  });
  const { run, busy, error } = useAsyncAction();
  const [studentId, setStudentId] = useState(initialStudentId);
  const [draft, setDraft] = useState<string>();
  const rows = query.data ?? [];
  const selected = rows.find(({ id }) => id === studentId);
  const score = draft ?? String(selected?.score ?? '');
  const valid = selected && score.trim() && Number(score) >= 0 && Number(score) <= 100;
  const graded = rows.flatMap(({ score }) => score == null ? [] : [score]);
  const submitted = rows.filter(({ submittedAt }) => Boolean(submittedAt)).length;
  const average = graded.length ? (graded.reduce((sum, mark) => sum + mark, 0) / graded.length).toFixed(1) : '待评分';
  const rate = rows.length ? (100 * rows.filter(({ status }) => status === 'completed').length / rows.length).toFixed(1) : '0.0';
  const typeLabel = taskPointTypeLabel(point.type);
  async function save() {
    const result = await run(() => request('PUT', endpoint, { studentId, score: Number(score) }), '成绩已保存');
    if (result) await query.refetch();
  }
  function exportGrades() {
    downloadTaskPointCsv(point.name + (point.sample ? '（教学样例）' : '') + '成绩', [
      ['任务点', '类型', '姓名', '学号', '得分', '提交时间', '状态', '明细', '记录来源'],
      ...rows.map((row) => [point.name, typeLabel, row.name, row.studentNo, row.score, row.submittedAt ? fmtDate(row.submittedAt) : null, gradeStatus[row.status], row.detail, point.sample ? '教学样例' : '课程记录'])
    ]);
  }
  return <Modal open wide title={`成绩 · ${point.name} · ${typeLabel}`} onClose={onClose} closeDisabled={busy}
    footer={<><button className="btn" disabled={busy} onClick={onClose}>关闭</button>
      <button className="btn btn-primary" disabled={!rows.length} onClick={exportGrades}>导出成绩（CSV）</button></>}>
    <div className="stack">
      {error && <div className="notice danger" role="alert">{error}</div>}
      {query.isLoading ? <Loading /> : query.isError ? <StateView kind="error" /> : <>
        {point.sample && <div className="notice">教学样例 · 用于查看考核流程。</div>}
        {!readOnly && <dl className="task-grade-totals">
          {[['应参与', rows.length + ' 人'], ['已提交', submitted + ' 人'], ['平均分', average], ['完成率', rate + '%']].map(([label, value]) =>
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>}
        <DataTable rows={rows} selectedKey={studentId} columns={[
          { key: 'name', title: '姓名' }, { key: 'studentNo', title: '学号' },
          { key: 'score', title: '得分', render: (row) => row.score ?? '未评分' },
          { key: 'submittedAt', title: '提交时间', render: (row) => row.submittedAt ? fmtDate(row.submittedAt) : '未提交' },
          { key: 'status', title: '状态', render: (row) => <span className={`tag ${row.status === 'completed' ? 'green' : row.status === 'pending' ? 'orange' : 'gray'}`}>{gradeStatus[row.status]}</span> },
          { key: 'detail', title: '操作', render: (row) => <button className="btn btn-sm" onClick={() => { setStudentId(row.id); setDraft(undefined); }}>查看明细</button> }
        ]} empty={<div className="caption">请先将任务点发布给学生。</div>} />
        {selected && <section className="stack task-grade-detail" aria-label="成绩明细">
          <div className="between"><strong>{selected.name} · 成绩明细</strong><button className="link-btn" onClick={() => setStudentId('')}>收起</button></div>
          <p>{selected.detail}</p>
          {!point.sample && !readOnly && TASK_POINT_GRADE_TYPES.has(point.type) && <div className="task-grade-edit">
            <Field label="成绩（0–100）"><input className="input" type="number" min={0} max={100} step="any" value={score} onChange={(event) => setDraft(event.target.value)} /></Field>
            <button className="btn btn-primary" disabled={busy || !valid} onClick={save}>保存成绩</button>
          </div>}
        </section>}
      </>}
    </div>
  </Modal>;
}
