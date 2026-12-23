import { LearningPractice } from '@/features/practice/LearningPractice';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { api } from '@/api/api';
import { request } from '@/api/client';
import { isApiError, toMessage } from '@/api/errors';
import { GroupWorkspace, TaskFolders, useTaskWorkspace } from './TaskWorkspace';
import type { TaskPoint, TaskPointType } from '@/types/domain';
import { useSession } from '@/app/session';
import { competencyNodePath, parentPage } from '@/app/navigation';
import { usePageParent } from '@/app/usePageParent';
import { PageHeader, Card, Loading, StateView, StatCard, InfoNote, StatusTag, TaskProgressTag, Progress, Field, Modal, DataTable, Pagination, Tabs, cx, useToast } from '@/components/ui';
import { ENROLL_MODE_LABEL, PUBLISH_TARGET_LABEL, TASK_POINT_TYPE_LABEL, TASK_POINT_TYPE_ORDER, enrollModeLabel, keyOfLabel, publishTargetLabel, resourceTypeLabel, taskPointTypeLabel, tierLabel } from '@/data/labels';
import { useVideoAttendance } from '@/features/attendance/useVideoAttendance';
import { MediaPlayer, fmt } from '@/renderers/MediaPlayer';
import { EmbeddedModels } from '@/features/models3d/ModelPages';
import { useAsyncAction, useCid, fmtDate } from '../common';
import './competency.css';
import { useTaskPointDialogs } from './TaskPointActions';
import { StudentTaskPointCheckin } from './TaskPointCheckinDialog';
import { TaskResourceList, TaskResourcePicker } from './TaskResourceReferences';

const relationLabels = { projects: '项目', tasks: '任务', taskpoints: '任务点' } as const;
const relationLayers = ['projects', 'tasks', 'taskpoints'] as const;
type RelationLayer = typeof relationLayers[number];
type RelationNode = { id: string; name: string };

export function CompetencyPage() {
  const cid = useCid(); const user = useSession((s) => s.user);
  const [search, setSearch] = useSearchParams();
  const projectId = search.get('projectId') ?? '';
  const all = useQuery({ queryKey: ['competency', cid, user?.userId], queryFn: () => api.competency.tree(cid) });
  const filtered = useQuery({ queryKey: ['competency', cid, user?.userId, projectId], queryFn: () => api.competency.tree(cid, projectId), enabled: !!projectId });
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [activeLayer, setActiveLayer] = useState<RelationLayer>();
  const isStudent = user?.role === 'student';
  const managed = useTaskPointDialogs(cid, user?.role === 'teacher' || user?.role === 'maintenance');
  if (all.isLoading) return <Loading />;
  if (all.isError || !all.data) return <StateView kind="error" actions={<button className="btn" onClick={() => all.refetch()}>重试</button>} />;
  const projects = all.data.groups.flatMap((group: any) => group.jobs.flatMap((job: any) => job.projects));
  const q = projectId ? filtered : all;
  const c = q.data?.counts;
  const visibleProjects = q.data?.groups.flatMap((group: any) => group.jobs.flatMap((job: any) => job.projects)) ?? [];
  const visibleTasks = visibleProjects.flatMap((project: any) => project.tasks);
  const relations: Record<RelationLayer, RelationNode[]> = {
    projects: visibleProjects,
    tasks: visibleTasks,
    taskpoints: visibleTasks.flatMap((task: any) => task.taskPoints)
  };
  const context = `?${new URLSearchParams(projectId ? { from: 'competency', projectId } : { from: 'competency' })}`;
  return <div>
    <PageHeader eyebrow="课程设计" title="岗位能力图谱" sub="点击项目、任务或任务点名称打开对应页面。" actions={<Field label="关联项目"><select className="select" value={projectId} onChange={(e) => setSearch(e.target.value ? { projectId: e.target.value } : {})}><option value="">全部项目</option>{projectId && !projects.some((project: any) => project.id === projectId) && <option value={projectId}>当前项目</option>}{projects.map((project: any) => <option key={project.id} value={project.id}>{project.name} · {project.projectKey}</option>)}</select></Field>} />
    {q.isLoading ? <Loading /> : q.isError || !c ? <StateView kind="error" actions={<button className="btn" onClick={() => q.refetch()}>重试</button>} /> : <>
    <div className="competency-counts">
      <StatCard label="岗位群 / 岗位" value={`${c.jobGroups} / ${c.jobs}`} accent />
      {relationLayers.map((layer) => <button key={layer} type="button" className="stat-card competency-stat-link"
        aria-label={`查看${relationLabels[layer]}列表`} aria-haspopup="dialog" disabled={!relations[layer].length} onClick={() => setActiveLayer(layer)}>
        <span className="stat-label">{relationLabels[layer]}</span>
        <span className="stat-value">{relations[layer].length}</span>
        <span className="stat-note">查看列表 →</span>
      </button>)}
    </div>
    <div className="workspace-split competency-workspace">
      <div className="stack">
        {!q.data.groups.length && <StateView kind="empty" title={projectId ? '没有找到可访问的关联项目' : '暂无可查看的岗位与任务'} />}
        {q.data.groups.map((g: any) => <Card key={g.id} title={g.name} meta={`${g.id} · 岗位群`}>
          {g.jobs.map((job: any) => <div key={job.id} style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: 12 }}>
            <div className="between"><b>{job.name}</b><span className="mono caption">{job.id}</span></div>
            {job.projects.map((p: any) => {
              const expanded = open[p.id] ?? (Boolean(projectId) || p.id === projects[0]?.id);
              return <div key={p.id} style={{ marginTop: 10, borderLeft: '3px solid var(--color-primary)', paddingLeft: 12 }}>
              <div className="between" style={{ width: '100%', padding: '4px 0' }}>
                <span><Link className="link-btn" to={competencyNodePath(cid, 'projects', p.id, context)}>{p.name}</Link> <span className="mono caption">{p.id} · {p.projectKey}</span></span>
                {!!p.tasks.length && <button className="btn btn-sm" aria-expanded={expanded} onClick={() => setOpen((s) => ({ ...s, [p.id]: !expanded }))}>{expanded ? '收起任务' : `展开 ${p.tasks.length} 个任务`}</button>}
              </div>
              {expanded && <div className="stack" style={{ gap: 6, marginTop: 4 }}>
                {p.tasks.map((t: any) => <div key={t.id} style={{ border: '1px solid #EDF1F5', borderRadius: 6, padding: '8px 10px' }}>
                  <div className="between"><Link className="link-btn" to={competencyNodePath(cid, 'tasks', t.id, context)}>{t.name}</Link><span className="mono caption">{t.id}</span></div>
                  <div className="row" style={{ marginTop: 4 }}>{t.taskPoints.map((tp: any) => <span className="row" key={tp.id}><Link className="link-btn" to={competencyNodePath(cid, 'taskpoints', tp.id, context)}>{tp.name}</Link><span className="tag blue">{taskPointTypeLabel(tp.type)}</span></span>)}</div>
                </div>)}
              </div>}
            </div>;
            })}
          </div>)}
        </Card>)}
      </div>
      <aside className="stack" aria-label="图谱概况与操作">
        <Card title="类型分布">
          {Object.keys(c.types).length > 0 ? <dl className="competency-types">
            {Object.entries(c.types).map(([type, count]) => <div key={type}>
              <dt>{taskPointTypeLabel(type)}</dt><dd>{String(count)}</dd>
            </div>)}
          </dl> : <p className="caption">暂无任务点</p>}
        </Card>
        <Card title={isStudent ? '学习指引' : '任务管理'} bodyClass="stack">
          {!isStudent && <div className="btn-row">
            <Link className="btn" to={`/c/${cid}/design/tasks`}>任务与闯关</Link>
            <Link className="btn" to={`/c/${cid}/design/tasks/tiers`}>高阶分层</Link>
          </div>}
          <details className="competency-guide">
            <summary>查看操作指引</summary>
            <div className="competency-guide-items">
              {!isStudent && <>
                <div className="rp-stat"><span>教师 · 项目</span><b>任务列表编辑</b></div>
                <div className="rp-stat"><span>教师 · 任务</span><b>项目编辑</b></div>
                <div className="rp-stat"><span>教师 · 任务点</span><b>资源/规则编辑</b></div>
              </>}
              <div className="rp-stat"><span>学生 · 全部</span><b>学习态 / 锁定提示</b></div>
            </div>
          </details>
        </Card>
      </aside>
    </div>
    </>}
    {activeLayer === 'taskpoints' && !isStudent ? <TaskPointListDialog cid={cid} context={context} onClose={() => setActiveLayer(undefined)}
      points={relations.taskpoints as TaskPoint[]} actions={managed.actions} /> : activeLayer && <Modal open title={`${relationLabels[activeLayer]}列表`} onClose={() => setActiveLayer(undefined)}>
      <ul className="competency-relation-list">
        {relations[activeLayer].map(({ id, name }) => <li key={id} className="between">
          <Link className="link-btn" to={competencyNodePath(cid, activeLayer, id, context)}>{name}</Link>
          <span className="mono caption">{id}</span>
        </li>)}
      </ul>
    </Modal>}
    {managed.dialogs}
  </div>;
}

function TaskPointListDialog({ cid, points, context, actions, onClose }: {
  cid: string; points: TaskPoint[]; context: string; actions: (point: TaskPoint) => React.ReactNode; onClose: () => void;
}) {
  const samples = points.filter(({ sample }) => sample).sort((left, right) => left.orderNo - right.orderNo);
  const [tab, setTab] = useState(samples.length ? 'examples' : 'all');
  const [page, setPage] = useState(1);
  const rows = tab === 'examples' ? samples : points;
  return <Modal open wide title="任务点列表" onClose={onClose} footer={<button className="btn" onClick={onClose}>关闭</button>}>
    <div className="task-point-example-list">
      {samples.length > 0 && <Tabs value={tab} onChange={(next) => { setTab(next); setPage(1); }}
        items={[{ key: 'examples', label: '八类任务点教学样例', count: samples.length }, { key: 'all', label: '全部任务点', count: points.length }]} />}
      <DataTable rows={rows.slice((page - 1) * 8, page * 8)} columns={[
        { key: 'name', title: '任务点名称', render: (point) => <Link className="link-btn" to={competencyNodePath(cid, 'taskpoints', point.id, context)}>{point.name}</Link> },
        { key: 'type', title: '类型', render: (point) => <span className="tag blue">{taskPointTypeLabel(point.type)}</span> },
        { key: 'actions', title: '操作', render: (point) => <div className="task-result-actions">{actions(point)}</div> }
      ]} />
      {rows.length > 8 && <Pagination page={page} pageSize={8} total={rows.length} onPage={setPage} />}
    </div>
  </Modal>;
}

export function ProjectPage() {
  const cid = useCid(); const { pid = '' } = useParams(); const user = useSession((s) => s.user);
  const { pathname, search } = useLocation();
  const isStudent = user?.role === 'student';
  const backPath = parentPage(pathname, isStudent, search) ?? `/c/${cid}/design/competency`;
  const backLabel = backPath.startsWith('/m/') ? '返回课程大纲' : '返回岗位图谱';
  const q = useQuery({ queryKey: ['project', cid, pid, user?.userId], queryFn: () => api.competency.project(cid, pid) });
  const { run, busy } = useAsyncAction();
  const [edit, setEdit] = useState(false); const [key, setKey] = useState(''); const [name, setName] = useState('');
  useEffect(() => { if (q.data) { setKey(q.data.projectKey); setName(q.data.name); } }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" title={isApiError(q.error) && q.error.status === 404 ? '项目不存在或无权访问' : undefined} actions={<Link className="btn" to={backPath}>{backLabel}</Link>} />;
  return <div>
    <PageHeader eyebrow={isStudent ? '任务引擎 · 项目学习' : '任务引擎 · 任务列表编辑'} title={q.data.name} id={pid} sub={`${q.data.description} · ${q.data.tasks.length} 个任务`} actions={<><Link className="btn" to={backPath}>{backLabel}</Link>{!isStudent && <button className="btn" onClick={() => setEdit(true)}>编辑项目</button>}</>} />
    {!q.data.projectKey && <div className="notice warn">未关联项目标识（项目标识为空）。请教师先关联项目标识。</div>}
    <div className="grid grid-3" style={{ marginBottom: 14 }}><StatCard label="项目标识" value={q.data.projectKey || '缺失'} /><StatCard label="任务数" value={q.data.tasks.length} /><StatCard label="任务点" value={q.data.tasks.reduce((s: number, t: any) => s + t.taskPointCount, 0)} /></div>
    <Card title="任务列表" meta={isStudent ? '学习态：点击任务进入学习' : '建设态：点击任务进入编辑'}>
      <div className="grid grid-3">{q.data.tasks.map((t: any) => <Link key={t.id} to={competencyNodePath(cid, 'tasks', t.id, search)} className="card card-pad" style={{ boxShadow: 'none' }}>
        <div className="between"><span className="mono caption">{t.id}</span><span className="tag blue">{t.taskPointCount} 任务点</span></div>
        <h3 style={{ marginTop: 6 }}>{t.name}</h3><div className="caption" style={{ marginTop: 4 }}>{t.description}</div>
      </Link>)}</div>
    </Card>
    {!isStudent && <TaskFolders cid={cid} tasks={q.data.tasks} onChange={() => q.refetch()} />}
    <Modal open={edit} title="编辑项目" onClose={() => setEdit(false)} footer={<><button className="btn" onClick={() => setEdit(false)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.competency.updateProject(cid, pid, { projectKey: key, name }), '项目已保存'); if (r) { setEdit(false); q.refetch(); } }}>保存</button></>}>
      <div className="stack"><Field label="项目名称"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field><Field label="项目标识" hint="修改后岗位图谱与任务引擎即时同步"><input className="input" value={key} onChange={(e) => setKey(e.target.value)} /></Field></div>
    </Modal>
  </div>;
}

export function TaskPage() {
  const cid = useCid(); const { tid = '' } = useParams(); const user = useSession((s) => s.user);
  const { pathname, search } = useLocation();
  const isStudent = user?.role === 'student';
  const q = useQuery({ queryKey: ['task', cid, tid, user?.userId], queryFn: () => api.competency.task(cid, tid) });
  const projectPath = q.data?.projectId ? competencyNodePath(cid, 'projects', q.data.projectId, search) : undefined;
  const backPath = parentPage(pathname, isStudent, search) ?? `/c/${cid}/design/competency`;
  const graphBack = new URLSearchParams(search).get('from') === 'competency' || backPath.startsWith('/m/');
  const backLabel = backPath.startsWith('/m/') ? '返回课程大纲' : '返回岗位图谱';
  usePageParent(graphBack ? backPath : projectPath);
  const { run, busy, error } = useAsyncAction();
  const workspace = useTaskWorkspace(cid);
  const [edit, setEdit] = useState(false); const [name, setName] = useState('');
  const enrollQ = useQuery({ queryKey: ['enrollments', cid], queryFn: () => api.enrollment.list(cid) });
  const campaign = enrollQ.data?.campaigns?.find((item: any) => item.taskId === tid);
  const [enrollMode, setEnrollMode] = useState('review'); const [capacity, setCapacity] = useState<number | ''>('');
  const [enrollNote, setEnrollNote] = useState('');
  useEffect(() => { setEnrollMode(campaign?.mode ?? 'open'); setCapacity(campaign?.capacity ?? ''); }, [campaign]);
  const [createOpen, setCreateOpen] = useState(false); const [tpName, setTpName] = useState(''); const [tpType, setTpType] = useState<TaskPointType>('video'); const [publishOpen, setPublishOpen] = useState(false); const [targetType, setTargetType] = useState('class'); const [targetId, setTargetId] = useState('CLASS-01');
  const [publishIds, setPublishIds] = useState<string[]>([]);
  const [cloneOwner, setCloneOwner] = useState('');
  const [optedIn, setOptedIn] = useState<string[]>([]);
  const managed = useTaskPointDialogs(cid, user?.role === 'teacher' || user?.role === 'maintenance');
  const [resourcePoint, setResourcePoint] = useState<TaskPoint>();
  const { push } = useToast();
  useEffect(() => { if (q.data) setOptedIn(q.data.optInIds ?? []); }, [q.data]);
  useEffect(() => { if (q.data) setName(q.data.name); }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" title={isApiError(q.error) && q.error.status === 404 ? '任务不存在或无权访问' : undefined} actions={<Link className="btn" to={backPath}>{backLabel}</Link>} />;
  const student = isStudent;
  const points = q.data.taskPoints as TaskPoint[];
  const groups = (q.data.taskGroups ?? []) as { id: string; name: string; taskPointIds: string[] }[];
  const grouped = new Set(groups.flatMap((group) => group.taskPointIds));
  const ungrouped = points.filter((point) => !grouped.has(point.id));
  const enrollments = (enrollQ.data?.enrollments ?? []).filter((item: any) => item.campaignId === campaign?.id);
  const enrollModes: Record<string, string> = { open: '开放报名', info: '填写信息', review: '报名审批', invite: '定向报名' };
  const targets = targetType === 'individual' ? workspace.data?.students ?? [] : targetType === 'group' ? workspace.data?.pbl.groups ?? [] : [...new Set(workspace.data?.students.map((student) => student.classId) ?? [])].map((id, i) => ({ id, name: `教学班 ${i + 1}` }));
  return <div className="stack">
    <PageHeader eyebrow={isStudent ? '任务引擎 · 任务分组学习' : '任务引擎 · 项目任务编辑'} title={q.data.name} id={tid} sub={`${q.data.description} · 所属项目 ${q.data.project?.name ?? ''}`} actions={<>{graphBack && <Link className="btn" to={backPath}>{backLabel}</Link>}{projectPath && <Link className="btn" to={projectPath}>返回项目</Link>}{!isStudent && <><button className="btn" onClick={() => { setPublishIds(points.map((point) => point.id)); setTargetId(targets[0]?.id ?? ''); setPublishOpen(true); }}>发布/克隆</button><button className="btn" onClick={() => setCreateOpen(true)}>新建任务点</button><button className="btn btn-primary" onClick={() => setEdit(true)}>编辑任务</button></>}</>} />
    {error && <div className="notice danger" role="alert">{error}</div>}
    {student && <Card title="任务分组学习" meta={`${points.length} 个可查看任务点`}>
      <div className="stack">{[...groups, ...(ungrouped.length ? [{ id: '', name: groups.length ? '其他任务点' : '任务点', taskPointIds: ungrouped.map(({ id }) => id) }] : [])].map((group) => <section key={group.id} className="stack">
        <h3>{group.id ? `${group.id} · ${group.name}` : group.name}</h3>
        {points.filter((point) => group.taskPointIds.includes(point.id)).map((point) => <div className="between" key={point.id}>
          <Link className="link-btn" to={competencyNodePath(cid, 'taskpoints', point.id, search)}>{point.name}</Link>
          {point.elective ? <label className="check"><input type="checkbox" checked={optedIn.includes(point.id)} onChange={(event) => { const ids = event.target.checked ? [...optedIn, point.id] : optedIn.filter((id) => id !== point.id); run(() => request('PUT', `/courses/${cid}/tasks/${tid}/electives`, { ids }), '已保存').then((result) => { if (result) setOptedIn(ids); }); }} />选学</label> : <span className="tag blue">{taskPointTypeLabel(point.type)}</span>}
        </div>)}
      </section>)}</div>
    </Card>}
    {!student && <Card title="任务点" meta={`${points.length} 个 · 支持 17 类任务点`}>
      <DataTable rows={points} rowKey={(r) => r.id} columns={[
        { key: 'id', title: '编号', render: (r) => <span className="mono">{r.id}</span> },
        { key: 'name', title: '名称', render: (r) => <Link className="link-btn" to={competencyNodePath(cid, 'taskpoints', r.id, search)}>{r.name}</Link> },
        { key: 'type', title: '类型', render: (r) => <span className="tag blue">{taskPointTypeLabel(r.type)}</span> },
        { key: 'duration', title: '时长', align: 'right', render: (r) => `${r.effectiveDurationSec}s` },
        { key: 'elective', title: '学习方式', render: (r) => r.elective ? <span className="tag orange">选学</span> : <span className="caption">必做</span> },
        { key: 'operations', title: '操作', render: (point) => <div className="btn-row">
            {managed.actions(point)}
            <button className="btn btn-sm" onClick={() => setResourcePoint(point)}>资源引用</button>
          </div> }
      ]} />
    </Card>}
    {managed.dialogs}
    {resourcePoint && <TaskResourcePicker cid={cid} point={resourcePoint} onClose={() => setResourcePoint(undefined)} />}
    <GroupWorkspace cid={cid} student={student} />
    {(campaign || !student) && <Card title={student ? '任务报名' : '报名管理'}>
      {student ? <div className="stack"><span className="caption">{enrollModes[enrollMode]}</span>{enrollments.length ? <span>报名状态：{enrollments[0].status === 'approved' ? '已通过' : enrollments[0].status === 'rejected' ? '未通过' : '待审核'}</span> : <><Field label="报名说明"><textarea className="textarea" value={enrollNote} onChange={(e) => setEnrollNote(e.target.value)} /></Field><button className="btn btn-primary" disabled={busy || enrollMode === 'info' && !enrollNote.trim()} onClick={async () => { const result = await run(() => api.enrollment.join(cid, { campaignId: campaign.id, note: enrollNote }), '报名已提交'); if (result) enrollQ.refetch(); }}>提交报名</button></>}</div> : <div className="stack">
        {!campaign && <button className="btn" disabled={busy} onClick={async () => { const result = await run(() => request('POST', `/courses/${cid}/enrollments/campaigns`, { taskId: tid }), '报名已开启'); if (result) enrollQ.refetch(); }}>开启报名</button>}
        {!!campaign && <div className="grid grid-3">
          <Field label="报名方式"><select className="select" value={enrollModes[enrollMode]} onChange={(e) => setEnrollMode(keyOfLabel(enrollModes, e.target.value, 'review'))}>{Object.values(enrollModes).map((label) => <option key={label}>{label}</option>)}</select></Field>
          <Field label="报名名额" hint="留空表示不限"><input className="input" type="number" min={1} value={capacity} onChange={(e) => setCapacity(e.target.value ? Number(e.target.value) : '')} /></Field>
          <div className="btn-row"><button className="btn btn-primary" disabled={busy} onClick={async () => { const result = await run(() => api.enrollment.saveCampaign(cid, campaign.id, { mode: enrollMode, capacity }), '已保存'); if (result) enrollQ.refetch(); }}>保存报名设置</button><button className="btn" onClick={async () => { const result = await run(() => api.enrollment.export(cid)); if (!result) return; const csv = ['学生编号,姓名,状态,报名时间,备注', ...result.rows.filter((row: any) => row.campaignId === campaign.id).map((row: any) => [row.studentId, row.studentName, row.status === 'approved' ? '已通过' : row.status === 'rejected' ? '未通过' : '待审核', row.createdAt, row.note].map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(','))].join('\n'); const link = document.createElement('a'); link.href = `data:text/csv;charset=utf-8,${encodeURIComponent('\ufeff' + csv)}`; link.download = result.fileName; link.click(); }}>导出报名信息</button></div>
        </div>}
        {!!campaign && <DataTable rows={enrollments} rowKey={(row: any) => row.id} columns={[
          { key: 'studentName', title: '学生' }, { key: 'status', title: '状态', render: (row: any) => row.status === 'approved' ? '已通过' : row.status === 'rejected' ? '未通过' : '待审核' }, { key: 'note', title: '报名说明', render: (row: any) => row.info.note || '—' },
          { key: 'review', title: '审批', render: (row: any) => row.status === 'pending' ? <div className="btn-row">{[true, false].map((approved) => <button key={String(approved)} className="btn btn-sm" disabled={busy} onClick={async () => { const result = await run(() => request('PUT', `/courses/${cid}/enrollments/${row.id}/review`, { approved }), '已保存'); if (result) enrollQ.refetch(); }}>{approved ? '通过' : '驳回'}</button>)}</div> : '—' }
        ]} empty={<div className="caption">暂无报名记录</div>} />}
      </div>}
    </Card>}
    <Modal open={edit} title="编辑任务" onClose={() => setEdit(false)} footer={<><button className="btn" onClick={() => setEdit(false)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.competency.updateTask(cid, tid, { name }), '任务已保存'); if (r) { setEdit(false); q.refetch(); } }}>保存</button></>}>
      <Field label="任务名称"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
    </Modal>
    <Modal open={createOpen} title="新建任务点" onClose={() => setCreateOpen(false)} footer={<><button className="btn" onClick={() => setCreateOpen(false)}>取消</button><button className="btn btn-primary" disabled={busy || !tpName.trim()} onClick={async () => { const r = await run(() => api.competency.createTaskpoint(cid, { taskId: tid, name: tpName, type: tpType }), '任务点已创建'); if (r) { setCreateOpen(false); setTpName(''); q.refetch(); } }}>创建</button></>}>
      <div className="stack"><Field label="任务点名称"><input className="input" value={tpName} onChange={(e) => setTpName(e.target.value)} /></Field><Field label="任务点类型（17 类）"><select className="select" value={taskPointTypeLabel(tpType)} onChange={(e) => setTpType(keyOfLabel(TASK_POINT_TYPE_LABEL, e.target.value, 'checkin'))}>{TASK_POINT_TYPE_ORDER.map((t) => <option key={t} value={TASK_POINT_TYPE_LABEL[t]}>{TASK_POINT_TYPE_LABEL[t]}</option>)}</select></Field></div>
    </Modal>
    <Modal open={publishOpen} title="发布与克隆" onClose={() => setPublishOpen(false)} footer={<><button className="btn" onClick={() => setPublishOpen(false)}>关闭</button><button className="btn btn-primary" disabled={busy || !targetId || !publishIds.length} onClick={async () => { const result = await run(() => api.competency.publishTask(cid, tid, { targets: [{ type: targetType, ids: [targetId] }], taskPointIds: publishIds }), '任务已发布'); if (result) { setPublishOpen(false); q.refetch(); } }}>发布任务包</button></>}>
      <div className="stack">
        <Field label="发布范围"><select className="select" value={publishTargetLabel(targetType)} onChange={(e) => { setTargetType(keyOfLabel(PUBLISH_TARGET_LABEL, e.target.value, 'class')); setTargetId(''); }}>{Object.values(PUBLISH_TARGET_LABEL).map((label) => <option key={label}>{label}</option>)}</select></Field>
        <Field label="发布对象"><select className="select" value={targetId} onChange={(e) => setTargetId(e.target.value)}><option value="">选择发布对象</option>{targets.map((target) => <option key={target.id} value={target.id}>{target.name}</option>)}</select></Field>
        <div className="stack">{q.data.taskPoints.map((point: TaskPoint) => <label className="check" key={point.id}><input type="checkbox" checked={publishIds.includes(point.id)} onChange={(e) => setPublishIds((ids) => e.target.checked ? [...ids, point.id] : ids.filter((id) => id !== point.id))} />{point.name}</label>)}</div>
        <div className="divider" /><Field label="副本接收人" hint="留空时克隆给自己"><input className="input" value={cloneOwner} onChange={(e) => setCloneOwner(e.target.value)} placeholder="同事账号" /></Field>
        <button className="btn" disabled={busy} onClick={async () => { const result = await run(() => api.competency.cloneTask(cid, tid, { owner: cloneOwner.trim() || 'self' }), '任务已克隆'); if (result) { push('success', `已克隆为 ${result.task.id}`); setPublishOpen(false); } }}>克隆任务</button>
      </div>
    </Modal>
  </div>;
}

export function TaskPointPage() {
  const cid = useCid(); const { tpid = '' } = useParams(); const user = useSession((s) => s.user);
  const { pathname, search } = useLocation();
  const queryClient = useQueryClient();
  const starting = useRef(new Set<string>());
  const toast = useToast();
  const q = useQuery({ queryKey: ['taskpoint', cid, tpid, user?.userId], queryFn: () => api.competency.taskpoint(cid, tpid) });
  const isStudent = user?.role === 'student';
  const taskPath = q.data?.taskId ? competencyNodePath(cid, 'tasks', q.data.taskId, search) : undefined;
  const graphPath = `/c/${cid}/design/competency`;
  const fallback = parentPage(pathname, isStudent, search) ?? graphPath;
  const fromGraph = new URLSearchParams(search).get('from') === 'competency';
  const taskParent = !isStudent && fallback === graphPath && !fromGraph ? taskPath : undefined;
  const backPath = taskParent ?? fallback;
  const backLabel = fallback.startsWith('/m/') ? (backPath.split('?')[0].endsWith('/map') ? '返回学习地图' : '返回课程大纲')
    : fallback.endsWith('/design/tasks') ? '返回任务与闯关'
    : fallback.endsWith('/teaching/practice') ? '返回 AI 实践空间'
    : fallback.endsWith('/student/practice') ? '返回实践入口'
    : fromGraph ? '返回岗位图谱' : isStudent ? '返回我的任务' : taskParent ? '返回任务' : '返回岗位图谱';
  usePageParent(taskParent);
  const capture = useVideoAttendance(cid, tpid, user?.role === 'student' && q.data?.type === 'video' && !q.data?.locked);
  const chain = useQuery({ queryKey: ['tp-chain', cid, tpid], queryFn: () => api.competency.chain(cid, tpid) });
  const videoQ = useQuery({ queryKey: ['tp-video', cid, tpid], queryFn: () => api.video.get(cid, tpid), enabled: q.data?.type === 'video' });
  const { run, busy, error } = useAsyncAction();
  const [name, setName] = useState(''); const [elective, setElective] = useState(false);
  const [watchedSec, setWatchedSec] = useState(0);
  const [details, setDetails] = useState('');
  const [pointType, setPointType] = useState<TaskPointType>('video');
  const managed = useTaskPointDialogs(cid, user?.role === 'teacher' || user?.role === 'maintenance');
  const [resourceOpen, setResourceOpen] = useState(false);
  const [readPages, setReadPages] = useState(0); const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submission, setSubmission] = useState(''); const [lastResult, setLastResult] = useState<any>(null);
  useEffect(() => { if (q.data) { setName(q.data.name); setElective(q.data.elective); setDetails(q.data.description); setPointType(q.data.type); } }, [q.data]);
  useEffect(() => { setWatchedSec(0); setReadPages(0); setAnswers({}); setSubmission(''); setLastResult(null); }, [tpid]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) {
    const status = (q.error as any)?.status;
    return status === 404
      ? <StateView kind="error" title="对象不存在或无权访问" description="该任务点不存在，或不属于你所在的分层。" actions={<Link className="btn" to={backPath}>{backLabel}</Link>} />
      : <StateView kind="error" actions={<button className="btn" onClick={() => q.refetch()}>重试</button>} />;
  }
  const d = q.data; const locked = d.locked;
  const learning = d.learning;
  async function startLearning() {
    const key = `${cid}/${tpid}/${user?.studentId}`;
    if (!isStudent || locked || (d.progress && d.progress.status !== 'not_started') || starting.current.has(key)) return;
    starting.current.add(key);
    try {
      await api.rules.start(cid, tpid);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['taskpoint', cid, tpid] }),
        queryClient.invalidateQueries({ queryKey: ['learning-path', cid, user?.studentId] }),
        queryClient.invalidateQueries({ queryKey: ['mobile-path', cid, user?.studentId] }),
        queryClient.invalidateQueries({ queryKey: ['student-profile', cid, user?.studentId] })
      ]);
    } catch (failure) {
      toast.push('error', toMessage(failure));
    } finally {
      starting.current.delete(key);
    }
  }
  const ready = (() => {
    if (!learning || learning.kind === 'generic') return false;
    if (learning.kind === 'video') return !capture.blocked && watchedSec >= Number(learning.requireWatchSec ?? 0);
    if (learning.kind === 'doc') return readPages >= Number(learning.requirePages ?? 0);
    if (learning.kind === 'quiz') return learning.items.every((it: any) => !!(answers[it.questionId] ?? '').trim());
    return submission.trim().length >= Number(learning.requireChars ?? 30);
  })();
  async function complete() {
    if (!learning || !ready) return;
    const evidence = learning.kind === 'video' ? { watchedSec } : learning.kind === 'doc' ? { readPages } : learning.kind === 'quiz' ? { answers } : { submission };
    const r = await run(() => api.rules.complete(cid, tpid, evidence), learning.kind === 'homework' ? '作业已提交，等待教师批阅' : '学习完成，成绩已同步');
    if (r) { setLastResult(r); q.refetch(); chain.refetch(); }
  }
  function toggleAnswer(questionId: string, letter: string, multiple: boolean) {
    void startLearning();
    setAnswers((a) => {
      if (!multiple) return { ...a, [questionId]: letter };
      const current = (a[questionId] ?? '').split(',').filter(Boolean);
      const next = current.includes(letter) ? current.filter((x) => x !== letter) : [...current, letter].sort();
      return { ...a, [questionId]: next.join(',') };
    });
  }
  return <div>
    <PageHeader title={d.name} id={tpid} sub={`${isStudent ? '任务点学习' : '任务点编辑'} · ${taskPointTypeLabel(d.type)} · ${d.durationSec}s · 有效时长 ${d.effectiveDurationSec}s`} actions={<><span className={cx('tag', d.status === 'published' ? 'green' : 'gray')}>{d.status === 'published' ? '已发布' : '未发布'}</span>{d.elective && <span className="tag orange">选学</span>}<Link className="btn" to={backPath}>{backLabel}</Link></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    {d.type === 'ai_practice' && !locked && <LearningPractice key={cid + '/' + tpid + '/' + user?.userId} cid={cid} tpid={tpid} pointName={d.name} student={isStudent} />}
    {locked && <div className="notice warn" style={{ marginBottom: 12 }}><b>任务点锁定：</b>{locked.notice ?? '需完成前置任务点'}；当前 {locked.completed}/{locked.total}。锁定状态下不返回学习内容。</div>}
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', alignItems: 'start' }}>
      <div className="stack">
        {!!d.embeddedModels?.length && <EmbeddedModels key={tpid} cid={cid} embeds={d.embeddedModels} onOpen={startLearning} />}
        {isStudent && d.type !== 'ai_practice' && <Card title="学习内容" meta={locked ? '锁定：不展示内容' : '按任务点类型呈现；完成学习动作后才可提交'}>
          {locked ? <StateView kind="locked" description={locked.notice} /> : !learning ? <StateView kind="empty" title="未绑定学习内容" description="请联系教师绑定资源后再学习。" /> : <>
            {learning.kind === 'video' && <div className="stack">
              {capture.controls}
              {!capture.blocked && (videoQ.data?.asset ? <MediaPlayer asset={videoQ.data.asset} title={learning.title} startSec={learning.startSec} endSec={learning.endSec} onPlaybackEvent={(event) => { capture.onPlaybackEvent(event); if (event === 'playing') void startLearning(); }} onTime={(t) => setWatchedSec((previous) => Math.max(previous, t - Number(learning.startSec ?? 0)))} /> : <StateView kind="empty" title="视频素材待上传" description="请联系教师上传视频。" />)}
              <div className="between"><span className="caption">已观看 {formatClock(watchedSec)} / 需 ≥ {formatClock(learning.requireWatchSec)}</span><span className="caption">片段 {formatClock(learning.startSec)}–{formatClock(learning.endSec)}</span></div>
              <Progress value={Math.min(100, (watchedSec / Math.max(1, learning.requireWatchSec)) * 100)} label="观看进度" />
              <div className="caption">由播放器实际播放进度记录；达到要求后方可提交完成。</div>
            </div>}
            {learning.kind === 'doc' && <div className="stack">
              <div className="between"><b>{learning.documentName}</b><span className="tag blue">共 {learning.pages.length} 页需阅读</span></div>
              {learning.pages.map((page: any, i: number) => <article key={page.chunkId} style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: 12, background: i < readPages ? '#F4FAF6' : '#fff' }}>
                <div className="between"><b style={{ fontSize: 13 }}>{page.title}</b><span className="caption">第 {page.page} 页 · {i < readPages ? '已读' : '未读'}</span></div>
                <p style={{ marginTop: 8, fontSize: 13, lineHeight: 1.8 }}>{page.content}</p>
                {i === readPages && <button className="btn btn-sm" onClick={() => { setReadPages(i + 1); void startLearning(); }}>标记本页已读</button>}
              </article>)}
              <div className="notice">阅读进度 {readPages}/{learning.requirePages} 页；全部阅读后才可提交完成。</div>
            </div>}
            {learning.kind === 'quiz' && <div className="stack">
              <div className="between"><b>章节测验</b><span className="tag blue">{learning.items.length} 题 · 全部作答后可提交</span></div>
              {learning.items.map((it: any) => <div key={it.questionId} style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: 12 }}>
                <div className="between"><b style={{ fontSize: 13 }}>{it.stem}</b><span className="tag">{it.type === 'single' ? '单选' : it.type === 'multiple' ? '多选' : '判断'}</span></div>
                <div className="row" style={{ marginTop: 8 }}>{it.options.map((o: string, i: number) => { const letter = String.fromCharCode(65 + i); const selected = (answers[it.questionId] ?? '').split(',').includes(letter); return <label key={letter} className="check"><input type={it.type === 'multiple' ? 'checkbox' : 'radio'} name={it.questionId} checked={selected} onChange={() => toggleAnswer(it.questionId, letter, it.type === 'multiple')} />{letter}. {o}</label>; })}</div>
              </div>)}
              <div className="caption">已作答 {learning.items.filter((it: any) => answers[it.questionId]).length}/{learning.items.length} 题；成绩由服务端按标准答案计算，不由“点击完成”固定给分。</div>
            </div>}
            {learning.kind === 'generic' && <div className="stack">
              <div className="notice">{learning.notice}</div>
              {d.type === 'custom' ? <StudentTaskPointCheckin key={tpid} cid={cid} tpid={tpid} onSigned={() => void q.refetch()} /> :
                learning.checkinOpen && <button className="btn btn-primary" disabled={busy || d.progress?.status === 'completed'} onClick={async () => { const r = await run(() => api.competency.checkIn(cid, tpid), '签到成功'); if (r) { setLastResult(r); q.refetch(); } }}>{d.progress?.status === 'completed' ? '已签到' : '签到'}</button>}
            </div>}
            {learning.kind === 'homework' && <div className="stack">
              <div className="notice">作业要求：{learning.prompt}</div>
              <Field label={`提交内容（至少 ${learning.requireChars} 字）`}><textarea className="textarea" style={{ minHeight: 140 }} maxLength={20000} disabled={!!d.submissions?.length} value={d.submissions?.[0]?.content ?? submission} onChange={(e) => { setSubmission(e.target.value); if (e.target.value.trim()) void startLearning(); }} placeholder="请结合课堂内容提交作业正文" /></Field>
              <div className="caption">已输入 {submission.trim().length} 字</div>
            </div>}
          </>}
        </Card>}
        <Card title="基本信息">
          <div className="grid grid-3" style={{ gap: 10 }}>
            <div><div className="caption">任务点 ID</div><div className="mono">{d.id}</div></div>
            <div><div className="caption">类型</div><div>{taskPointTypeLabel(d.type)}</div></div>
            <div><div className="caption">时长 / 有效</div><div>{d.durationSec}s / {d.effectiveDurationSec}s</div></div>
            <div><div className="caption">来源知识点</div><div className="mono">{d.sourceKpId ?? '—'}</div></div>
            <div><div className="caption">来源节点</div><div className="mono">{d.generatedFromNodeId ?? '—'}</div></div>
            <div><div className="caption">选学</div><div>{d.elective ? '是（不计入分母）' : '否'}</div></div>
          </div>
          <p className="muted" style={{ marginTop: 10, fontSize: 12.5 }}>{d.description}</p>
        </Card>
        <Card title="资源与规则" meta={locked ? '锁定态不展示资源内容' : '资源绑定后学生端按规则呈现'} actions={!isStudent && <button className="btn btn-sm" onClick={() => setResourceOpen(true)}>资源引用</button>}>
          {locked ? <StateView kind="locked" description={locked.notice} /> : <div className="grid grid-2" style={{ gap: 10 }}>
            <div className="card card-pad" style={{ boxShadow: 'none' }}><div className="caption">资源</div><b>{d.resource?.name ?? '未绑定资源'}</b><div className="caption">{d.resource ? `${resourceTypeLabel(d.resource.type)} · ${d.resource.size}` : '请教师绑定资源'}</div></div>
            <div className="card card-pad" style={{ boxShadow: 'none' }}><div className="caption">规则</div><b>门禁组：{d.rule.gateGroupIds.join(', ') || '无'}</b><div className="caption">分层集合：{d.rule.tierSetIds.map((id: string) => tierLabel(id)).join('、') || '无'} · 选学：{d.rule.elective ? '是' : '否'}</div></div>
          </div>}
        </Card>
        {!locked && !!d.resourceRefs?.length && <TaskResourceList key={tpid} cid={cid} tpid={tpid} />}
        {resourceOpen && <TaskResourcePicker key={tpid} cid={cid} point={d} onClose={() => setResourceOpen(false)} />}
        <Card title="来源与被引用（数据贯通）" meta="同一稳定 ID 双向可查">
          <div className="grid grid-3" style={{ gap: 10 }}>
            <div><div className="caption">知识点</div><Link className="mono" to={`/c/${cid}/design/graph/G-001`}>{chain.data?.kp?.name ?? d.sourceKpId ?? '—'}</Link></div>
            <div><div className="caption">图谱节点</div><div className="mono">{chain.data?.node?.id ?? d.generatedFromNodeId ?? '—'}</div></div>
            <div><div className="caption">学习记录 / 成绩</div><div>{chain.data?.records ?? 0} / {chain.data?.scores ?? 0}</div></div>
          </div>
          <div className="btn-row" style={{ marginTop: 10 }}><Link className="btn" to={`/c/${cid}/design/graph/G-001`}>打开图谱</Link>{!isStudent && <Link className="btn" to={`/c/${cid}/content/media/video/${d.type === 'video' ? d.id : 'TP-001'}`}>视频/记录</Link>}</div>
        </Card>
      </div>
      <div className="stack">
        <Card title={isStudent ? '学习与完成' : '教师编辑'}>
          {isStudent ? <>
            <div className="rp-stat"><span>我的进度</span><TaskProgressTag status={d.progress?.status} locked={!!locked} /></div>
            <div className="rp-stat"><span>我的成绩</span><b>{d.materializedScore ?? lastResult?.score ?? (d.submissions?.length ? '待批阅' : '未生成')}</b></div>
            <div className="rp-stat"><span>完成条件</span><b>{learning?.kind === 'generic' ? (d.progress?.status === 'completed' ? '已完成' : learning.checkinOpen ? '签到' : '按教师安排学习') : ready ? '已满足' : '未满足'}</b></div>
            {learning?.kind !== 'generic' && <button className="btn btn-primary" style={{ width: '100%', marginTop: 10 }} disabled={busy || !!locked || !ready || d.progress?.status === 'completed'} onClick={complete}>{d.progress?.status === 'completed' ? '已完成' : locked ? '未解锁' : !ready ? '请先完成学习动作' : busy ? '提交中…' : '提交学习记录'}</button>}
            {learning?.kind !== 'generic' && <div className="caption" style={{ marginTop: 8 }}>{learning?.kind === 'video' ? '需观看 ≥ 80% 才能提交；成绩按观看进度计算。' : learning?.kind === 'doc' ? '需阅读全部页面；成绩按阅读完成计入。' : learning?.kind === 'quiz' ? '需作答全部题目；成绩按正确率计算。' : '需提交至少 30 字的作业正文，教师批阅后可查看成绩。'}</div>}
            {lastResult?.score != null && <div className="notice success" style={{ marginTop: 10 }}>本次得分 <b>{lastResult.score}</b>；学生综合成绩 <b>{lastResult.studentOverall}</b>；班级平均分 <b>{lastResult.overview?.avgScore}</b>；预警人数 <b>{lastResult.overview?.warnings}</b>。<div className="caption" style={{ marginTop: 4 }}>成绩、看板、分层与预警同源更新；可到学情看板核对。</div></div>}
            {d.progress && <div className="caption" style={{ marginTop: 6 }}>最近更新：{d.progress.updatedAt?.slice(0, 19).replace('T', ' ')}</div>}
          </> : <>
            <Field label="任务点名称"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="任务点类型"><select className="select" value={taskPointTypeLabel(pointType)} onChange={(e) => setPointType(keyOfLabel(TASK_POINT_TYPE_LABEL, e.target.value, pointType))}>{[...new Set([pointType, ...TASK_POINT_TYPE_ORDER])].map((type) => <option key={type}>{taskPointTypeLabel(type)}</option>)}</select></Field><Field label="任务点说明"><textarea className="textarea" value={details} onChange={(e) => setDetails(e.target.value)} /></Field>
            <label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={elective} onChange={(e) => setElective(e.target.checked)} />选学（不计入完成率分母）</label>
            <button className="btn btn-primary" style={{ width: '100%', marginTop: 10 }} disabled={busy} onClick={async () => { const result = await run(() => api.competency.updateTaskpoint(cid, tpid, { name, elective, description: details, type: pointType }), '已保存'); if (result) q.refetch(); }}>保存任务点</button>
            <div className="btn-row" style={{ marginTop: 10 }}>{managed.actions(d, d.checkinReleased)}</div>
          </>}
        </Card>
        {!isStudent && d.type === 'homework' && <Card title="作业提交">
          <div className="stack">{d.submissions?.length ? d.submissions.map((item: { id: string; studentId: string; studentName: string; content: string }) =>
            <details key={item.id}><summary>{item.studentName}</summary><p className="prewrap">{item.content}</p>
              <button className="btn btn-sm" onClick={() => managed.gradeFor(d, item.studentId)}>选择该学生录分</button>
            </details>
          ) : <p className="caption">尚无学生提交作业</p>}</div>
        </Card>}
        <Card title="学习说明"><div className="caption">任务点与知识点、图谱节点、学习记录双向可查；锁定状态下不返回学习内容。</div><div className="btn-row" style={{ marginTop: 8 }}><Link className="btn" to={`/c/${cid}/student/tasks`}>学生任务列表</Link></div></Card>
      </div>
    </div>
    {managed.dialogs}
  </div>;
}

function formatClock(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
