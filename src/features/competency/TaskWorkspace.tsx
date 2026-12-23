import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { request } from '@/api/client';
import { Card, Field } from '@/components/ui';
import type { Task } from '@/types/domain';
import { useAsyncAction } from '../common';

export type TaskWorkspace = {
  folders: { id: string; name: string; taskIds: string[] }[];
  pbl: { mode: string; groups: { id: string; name: string; studentIds: string[] }[] };
  students: { id: string; name: string; classId: string }[];
  checkins?: string[];
};

export function useTaskWorkspace(cid: string) {
  return useQuery({ queryKey: ['task-workspace', cid], queryFn: () => request<TaskWorkspace>('GET', `/courses/${cid}/design-workspace`) });
}

const GROUP_MODES = ['固定分组', '自选分组', '组长建组', '随机分组', '面对面建组', '不分组'];

export function GroupWorkspace({ cid, student }: { cid: string; student?: boolean }) {
  const q = useTaskWorkspace(cid);
  const [count, setCount] = useState(2);
  const [name, setName] = useState('');
  const { run, busy, error } = useAsyncAction();
  const current = q.data?.pbl;
  if (!current) return null;
  const canJoin = ['自选分组', '组长建组', '面对面建组'].includes(current.mode);
  if (student && !canJoin) return null;
  async function change(method: string, operation: string, body: unknown) {
    const result = await run(() => request(method, `/courses/${cid}/design-workspace/pbl${operation}`, body), '已保存');
    if (result) q.refetch();
  }
  return <Card title="项目式学习分组" meta={`当前方式 ${current.mode}`}>
    <div className="stack">
      {error && <div className="notice danger" role="alert">{error}</div>}
      {!student && <><Field label="分组数量"><input className="input" type="number" min={1} max={20} value={count} onChange={(e) => setCount(Number(e.target.value))} /></Field><div className="btn-row">{GROUP_MODES.map((label) => <button key={label} className={`btn ${current.mode === label ? 'btn-primary' : ''}`} disabled={busy} onClick={() => change('PUT', '', { mode: label, count })}>{label}</button>)}</div></>}
      {student && current.mode === '组长建组' && <div className="btn-row"><Field label="小组名称"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field><button className="btn btn-primary" disabled={busy || !name.trim()} onClick={() => change('POST', '/join', { name })}>建立小组</button></div>}
      {current.groups.map((group) => <div key={group.id} className="between"><b>{group.name}</b>{student ? <button className="btn btn-sm" disabled={busy} onClick={() => change('POST', '/join', { groupId: group.id })}>加入</button> : <span>{group.studentIds.map((id) => q.data?.students.find((s) => s.id === id)?.name ?? id).join('、') || '待加入'}</span>}</div>)}
    </div>
  </Card>;
}

export function TaskFolders({ cid, tasks, onChange }: { cid: string; tasks: Task[]; onChange: () => void }) {
  const q = useTaskWorkspace(cid);
  const [name, setName] = useState('');
  const { run, busy, error } = useAsyncAction();
  const folders = q.data?.folders ?? [];
  const uncategorized = tasks.filter((task) => folders.every((folder) => !folder.taskIds.includes(task.id))).map((task) => task.id);
  async function update(body: { name: string } | { taskId: string; folderId: string }) {
    const result = await run(() => request('PUT', `/courses/${cid}/design-workspace/folders`, body), '已保存');
    if (result) { q.refetch(); if ('name' in body) setName(''); }
  }
  async function move(taskId: string, direction: 'up' | 'down') {
    const result = await run(() => request('PUT', `/courses/${cid}/tasks/${taskId}/order`, { direction }), '已保存');
    if (result) onChange();
  }
  return <Card title="任务归档" meta="拖动任务到文件夹，或使用任务右侧选择框。">
    <div className="stack">{error && <div className="notice danger" role="alert">{error}</div>}
      <div className="btn-row"><Field label="文件夹名称"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field><button className="btn" disabled={busy || !name.trim()} onClick={() => update({ name })}>新建文件夹</button></div>
      {[{ id: '', name: '未归档', taskIds: uncategorized }, ...folders].map((folder) => <section key={folder.id} className="card card-pad stack" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const taskId = e.dataTransfer.getData('text/plain'); if (tasks.some((task) => task.id === taskId)) update({ taskId, folderId: folder.id }); }}>
        <b>{folder.name}</b>{tasks.filter((task) => folder.taskIds.includes(task.id)).map((task) => <div key={task.id} className="between" draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', task.id)}>
          <Link to={`/c/${cid}/design/competency/tasks/${task.id}`}>{task.name}</Link><div className="btn-row"><button className="btn btn-sm" onClick={() => move(task.id, 'up')} disabled={busy} aria-label={`${task.name}上移`}>↑</button><button className="btn btn-sm" onClick={() => move(task.id, 'down')} disabled={busy} aria-label={`${task.name}下移`}>↓</button><select className="select" aria-label={`${task.name}所属文件夹`} value={folder.id} onChange={(e) => update({ taskId: task.id, folderId: e.target.value })}><option value="">未归档</option>{folders.map((entry) => <option value={entry.id} key={entry.id}>{entry.name}</option>)}</select></div>
        </div>)}
      </section>)}
    </div>
  </Card>;
}
