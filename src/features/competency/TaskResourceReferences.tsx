import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { request } from '@/api/client';
import { Card, DataTable, Field, Loading, Modal, StateView, Tabs } from '@/components/ui';
import { TASK_RESOURCE_KIND_LABEL, taskResourceKey } from '@/domain/taskResources';
import type { TaskResourceEntry, TaskResourcePreview, TaskResourceRef } from '@/domain/taskResources';
import { MediaPlayer } from '@/renderers/MediaPlayer';
import { MediaBlockView } from '../media/MediaPages';
import { useAsyncAction } from '../common';

const sourceTabs = [{ key: 'current', label: '当前课下资源' }, { key: 'other', label: '当前登录用户的其他课程资源' }];

interface ResourceOptions {
  options: TaskResourceEntry[];
  selected: TaskResourceRef[];
  courses: { id: string; name: string }[];
}

export function TaskResourcePicker({ cid, point, onClose }: { cid: string; point: { id: string; name: string }; onClose: () => void }) {
  const [source, setSource] = useState('current');
  const [course, setCourse] = useState('');
  const [search, setSearch] = useState('');
  const { run, busy, error } = useAsyncAction();
  const base = `/courses/${cid}/taskpoints/${point.id}`;
  const catalog = useQuery({
    queryKey: ['task-resource-options', cid, point.id],
    queryFn: () => request<ResourceOptions>('GET', `${base}/resource-options`)
  });
  const courses = catalog.data?.courses.filter((item) => item.id !== cid) ?? [];
  const otherCourse = course || courses[0]?.id;
  const addCourse = source === 'current' ? cid : otherCourse;
  const rows = (catalog.data?.options ?? []).filter((entry) => entry.courseId === addCourse &&
    (!search.trim() || entry.name.toLowerCase().includes(search.trim().toLowerCase())));
  const selected = new Set(catalog.data?.selected.map(taskResourceKey));
  const missing = (catalog.data?.selected ?? []).filter((ref) => !catalog.data?.options.some((option) => taskResourceKey(option) === taskResourceKey(ref)));
  async function change(entry: TaskResourceRef, attach: boolean) {
    await run(() => request('PUT', `${base}/resource-refs`, { key: taskResourceKey(entry), attach }), attach ? '资源已引用' : '引用已移除');
  }
  return <Modal open wide title={`资源引用 · ${point.name}`} onClose={onClose} closeDisabled={busy}
    footer={<><span className="caption">已引用 {selected.size} 项</span><button className="btn btn-primary" disabled={busy} onClick={onClose}>完成</button></>}>
    <div className="stack">
      <Tabs items={sourceTabs} value={source} onChange={(value) => { setSource(value); setSearch(''); }} />
      <div className="row" style={{ alignItems: 'end' }}>
        {source === 'other' && <Field label="来源课程"><select className="select" value={otherCourse ?? ''} onChange={(event) => setCourse(event.target.value)}>
          {courses.length ? courses.map(({ id, name }) => <option key={id} value={id}>{name}</option>) : <option value="">暂无其他课程</option>}
        </select></Field>}
        <Field label="检索资源"><input className="input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="资源名称" /></Field>
        {addCourse && <Link className="btn" to={`/c/${addCourse}/content/media`}>添加</Link>}
      </div>
      {error && <div className="notice danger" role="alert">{error}</div>}
      {catalog.isLoading ? <Loading /> : catalog.isError ? <StateView kind="error" actions={<button className="btn" onClick={() => catalog.refetch()}>重试</button>} /> :
        <DataTable rows={rows} rowKey={taskResourceKey} columns={[
          { key: 'name', title: '资源名称' },
          { key: 'kind', title: '类型', render: (entry) => TASK_RESOURCE_KIND_LABEL[entry.kind] },
          { key: 'courseName', title: '来源课程' },
          { key: 'operation', title: '操作', render: (entry) => {
            const attached = selected.has(taskResourceKey(entry));
            return <button className="btn btn-sm" disabled={busy} onClick={() => change(entry, !attached)}>{attached ? '取消引用' : '引用'}</button>;
          } }
        ]} empty={<div className="caption">没有符合条件的课程资源</div>} />}
      {missing.map((entry) => <div key={taskResourceKey(entry)} className="between notice warn">
        <span>引用的资源已移除或当前账号无权管理</span><button className="btn btn-sm" disabled={busy} onClick={() => change(entry, false)}>取消引用</button>
      </div>)}
    </div>
  </Modal>;
}

export function TaskResourceList({ cid, tpid }: { cid: string; tpid: string }) {
  const base = `/courses/${cid}/taskpoints/${tpid}/resource-refs`;
  const [current, setCurrent] = useState<TaskResourceEntry>();
  const [page, setPage] = useState(0);
  const list = useQuery({
    queryKey: ['task-resource-list', cid, tpid],
    queryFn: () => request<{ entries: TaskResourceEntry[] }>('GET', base)
  });
  const key = current ? taskResourceKey(current) : '';
  const preview = useQuery({
    queryKey: ['task-resource-preview', cid, tpid, key],
    queryFn: () => request<TaskResourcePreview>('GET', base, undefined, { query: { key } }),
    enabled: !!key
  });
  const result = preview.data;
  return <Card title="引用资源">
    {list.isLoading ? <Loading /> : list.isError ? <StateView kind="error" /> : list.data?.entries.length ?
      <div className="stack">{list.data.entries.map((entry) => <div key={taskResourceKey(entry)} className="between">
        <div><b>{entry.name}</b><div className="caption">{entry.courseName} · {TASK_RESOURCE_KIND_LABEL[entry.kind]}</div></div>
        <button className="btn btn-sm" onClick={() => { setCurrent(entry); setPage(0); }}>查看资源</button>
      </div>)}</div> : <div className="caption">暂无可查看的引用资源</div>}
    {current && <Modal open wide title={current.name} onClose={() => setCurrent(undefined)} footer={<>
      {!!result?.pages.length && <>
        <button className="btn" disabled={!page} onClick={() => setPage((index) => index - 1)}>上一页</button>
        <span>{page + 1} / {result.pages.length}</span>
        <button className="btn" disabled={page + 1 >= result.pages.length} onClick={() => setPage((index) => index + 1)}>下一页</button>
      </>}
      <button className="btn" onClick={() => setCurrent(undefined)}>返回</button>
    </>}>
      <div className="caption" style={{ marginBottom: 12 }}>来源课程 · {current.courseName}</div>
      {preview.isLoading ? <Loading /> : preview.isError ? <StateView kind="error" /> :
        result?.video ? <MediaPlayer asset={result.video} /> : result?.blocks?.length ? <MediaBlockView blocks={result.blocks} cid={current.courseId} /> : result?.pages[page] ? <article className="stack">
          <h3>{result.pages[page].title}</h3><p className="prewrap">{result.pages[page].text || '此页没有可提取的文字。'}</p>
        </article> : <StateView kind="empty" title="暂无文字预览" />}
    </Modal>}
  </Card>;
}
