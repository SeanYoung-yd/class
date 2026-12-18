import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, StatCard, InfoNote, StatusTag, Progress, Field, Modal, DataTable, cx, useToast } from '@/components/ui';
import { ENROLL_MODE_LABEL, PUBLISH_TARGET_LABEL, TASK_POINT_TYPE_LABEL, TASK_POINT_TYPE_ORDER, enrollModeLabel, keyOfLabel, publishTargetLabel, resourceTypeLabel, taskPointTypeLabel, tierLabel } from '@/data/labels';
import { MediaPlayer, fmt } from '@/renderers/MediaPlayer';
import { useAsyncAction, useCid, fmtDate } from '../common';


export function CompetencyPage() {
  const cid = useCid(); const user = useSession((s) => s.user);
  const q = useQuery({ queryKey: ['competency', cid], queryFn: () => api.competency.tree(cid) });
  const [open, setOpen] = useState<Record<string, boolean>>({ 'JG-01': true, 'JOB-01': true, 'PROJ-01': true });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const c = q.data.counts; const isStudent = user?.role === 'student';
  return <div>
    <PageHeader eyebrow="课程设计 · 岗位能力图谱" title="岗位能力图谱" sub="五层结构：岗位群 → 岗位 → 项目 → 任务 → 任务点；教师/学生点击同一对象进入不同模式。" actions={<span className="tag blue">{isStudent ? '学习态' : '建设态'}</span>} />
    <div className="grid grid-5" style={{ marginBottom: 14 }}>
      <StatCard label="岗位群 / 岗位" value={`${c.jobGroups} / ${c.jobs}`} note="侦查岗位群 · 刑事侦查员" accent />
      <StatCard label="项目" value={c.projects} note="现场勘查 / 侦查措施 / 讯问证据" />
      <StatCard label="任务" value={c.tasks} note="9 个教学任务" />
      <StatCard label="任务点" value={c.taskPoints} note="17 类可选 · 12 个门禁点" />
      <StatCard label="类型分布" value={Object.entries(c.types).map(([k, v]) => `${taskPointTypeLabel(k)} ${v}`).join(' · ')} note="按类型统计" />
    </div>
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px', alignItems: 'start' }}>
      <div className="stack">
        {q.data.groups.map((g: any) => <Card key={g.id} title={`${g.name} · ${g.jobs[0]?.name ?? ''}`} meta={`${g.id} · 岗位群`} actions={<span className="tag blue">五层结构</span>}>
          {g.jobs.map((job: any) => <div key={job.id} style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: 12 }}>
            <div className="between"><b>{job.name}</b><span className="mono caption">{job.id}</span></div>
            {job.projects.map((p: any) => <div key={p.id} style={{ marginTop: 10, borderLeft: '3px solid var(--color-primary)', paddingLeft: 12 }}>
              <div className="between" style={{ width: '100%', padding: '4px 0' }}>
                <span><Link to={`/c/${cid}/design/competency/projects/${p.id}`} style={{ fontWeight: 600 }}>{p.name}</Link> <span className="mono caption">{p.id} · {p.projectKey}</span></span>
                <button className="btn btn-sm" aria-expanded={!!open[p.id]} onClick={() => setOpen((s) => ({ ...s, [p.id]: !s[p.id] }))}>{open[p.id] ? '收起任务' : `展开 ${p.tasks.length} 个任务`} {open[p.id] ? '▾' : '▸'}</button>
              </div>
              {open[p.id] && <div className="stack" style={{ gap: 6, marginTop: 4 }}>
                {p.tasks.map((t: any) => <div key={t.id} style={{ border: '1px solid #EDF1F5', borderRadius: 6, padding: '8px 10px' }}>
                  <div className="between"><Link to={`/c/${cid}/design/competency/tasks/${t.id}`} style={{ fontWeight: 600 }}>{t.name}</Link><span className="mono caption">{t.id}</span></div>
                  <div className="row" style={{ marginTop: 4 }}>{t.taskPoints.map((tp: any) => <Link key={tp.id} to={`/c/${cid}/design/competency/taskpoints/${tp.id}`} className="tag blue">{tp.id} · {taskPointTypeLabel(tp.type)}</Link>)}</div>
                </div>)}
              </div>}
            </div>)}
          </div>)}
        </Card>)}
      </div>
      <div className="stack">
        <Card title="双角色落点" meta="同一路由，按角色切换建设态与学习态">
          <div className="rp-stat"><span>教师 · 项目</span><b>任务列表编辑</b></div>
          <div className="rp-stat"><span>教师 · 任务</span><b>项目编辑</b></div>
          <div className="rp-stat"><span>教师 · 任务点</span><b>资源/规则编辑</b></div>
          <div className="rp-stat"><span>学生 · 全部</span><b>学习态 / 锁定提示</b></div>
          <div className="caption" style={{ marginTop: 6 }}>对象详情不增加导航层级，高亮停留在岗位能力图谱。</div>
        </Card>
        <Card title="数据一致性">
          <div className="caption">列表与统计同源；项目标识为空时显示空态“未关联项目标识”，不返回服务错误。</div>
          <div className="btn-row" style={{ marginTop: 8 }}><Link className="btn" to={`/c/${cid}/design/tasks`}>任务与闯关</Link><Link className="btn" to={`/c/${cid}/design/tasks/tiers`}>高阶分层</Link></div>
        </Card>
      </div>
    </div>
  </div>;
}

export function ProjectPage() {
  const cid = useCid(); const { pid = '' } = useParams(); const user = useSession((s) => s.user);
  const q = useQuery({ queryKey: ['project', cid, pid], queryFn: () => api.competency.project(cid, pid) });
  const { run, busy } = useAsyncAction();
  const [edit, setEdit] = useState(false); const [key, setKey] = useState(''); const [name, setName] = useState('');
  useEffect(() => { if (q.data) { setKey(q.data.projectKey); setName(q.data.name); } }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const isStudent = user?.role === 'student';
  return <div>
    <PageHeader eyebrow="岗位能力图谱 · 项目" title={q.data.name} id={pid} sub={`${q.data.description} · ${q.data.tasks.length} 个任务`} actions={<><Link className="btn" to={`/c/${cid}/design/competency`}>返回岗位图谱</Link>{!isStudent && <button className="btn" onClick={() => setEdit(true)}>编辑项目</button>}</>} />
    {!q.data.projectKey && <div className="notice warn">未关联项目标识（项目标识为空）。请教师先关联项目标识。</div>}
    <div className="grid grid-3" style={{ marginBottom: 14 }}><StatCard label="项目标识" value={q.data.projectKey || '缺失'} /><StatCard label="任务数" value={q.data.tasks.length} /><StatCard label="任务点" value={q.data.tasks.reduce((s: number, t: any) => s + t.taskPointCount, 0)} /></div>
    <Card title="任务列表" meta={isStudent ? '学习态：点击任务进入学习' : '建设态：点击任务进入编辑'}>
      <div className="grid grid-3">{q.data.tasks.map((t: any) => <Link key={t.id} to={`/c/${cid}/design/competency/tasks/${t.id}`} className="card card-pad" style={{ boxShadow: 'none' }}>
        <div className="between"><span className="mono caption">{t.id}</span><span className="tag blue">{t.taskPointCount} 任务点</span></div>
        <h3 style={{ marginTop: 6 }}>{t.name}</h3><div className="caption" style={{ marginTop: 4 }}>{t.description}</div>
      </Link>)}</div>
    </Card>
    <Modal open={edit} title="编辑项目" onClose={() => setEdit(false)} footer={<><button className="btn" onClick={() => setEdit(false)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.competency.updateProject(cid, pid, { projectKey: key, name }), '项目已保存'); if (r) { setEdit(false); q.refetch(); } }}>保存</button></>}>
      <div className="stack"><Field label="项目名称"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field><Field label="项目标识" hint="修改后岗位图谱与任务引擎即时同步"><input className="input" value={key} onChange={(e) => setKey(e.target.value)} /></Field></div>
    </Modal>
  </div>;
}

export function TaskPage() {
  const cid = useCid(); const { tid = '' } = useParams(); const user = useSession((s) => s.user);
  const q = useQuery({ queryKey: ['task', cid, tid], queryFn: () => api.competency.task(cid, tid) });
  const { run, busy } = useAsyncAction();
  const [edit, setEdit] = useState(false); const [name, setName] = useState('');
  const enrollQ = useQuery({ queryKey: ['enrollments', cid], queryFn: () => api.enrollment.list(cid) });
  const [enrollMode, setEnrollMode] = useState('review'); const [capacity, setCapacity] = useState(3);
  useEffect(() => { const c = enrollQ.data?.campaigns?.[0]; if (c) { setEnrollMode(c.mode); setCapacity(c.capacity ?? 3); } }, [enrollQ.data]);
  const [createOpen, setCreateOpen] = useState(false); const [tpName, setTpName] = useState(''); const [tpType, setTpType] = useState('checkin'); const [publishOpen, setPublishOpen] = useState(false); const [targetType, setTargetType] = useState('class'); const [targetId, setTargetId] = useState('CLASS-01');
  const { push } = useToast();
  useEffect(() => { if (q.data) setName(q.data.name); }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const isStudent = user?.role === 'student';
  return <div>
    <PageHeader eyebrow="岗位能力图谱 · 任务" title={q.data.name} id={tid} sub={`${q.data.description} · 所属项目 ${q.data.project?.name ?? ''}`} actions={<><Link className="btn" to={`/c/${cid}/design/competency/projects/${q.data.projectId}`}>返回项目</Link>{!isStudent && <><button className="btn" onClick={() => setPublishOpen(true)}>发布/克隆</button><button className="btn" onClick={() => setCreateOpen(true)}>新建任务点</button><button className="btn" onClick={() => setEdit(true)}>编辑任务</button></>}</>} />
    <Card title="任务点" meta={`${q.data.taskPoints.length} 个 · 支持 17 类任务点`}>
      <DataTable<any> rows={q.data.taskPoints} rowKey={(r) => r.id} columns={[
        { key: 'id', title: '编号', render: (r) => <Link className="mono" to={`/c/${cid}/design/competency/taskpoints/${r.id}`}>{r.id}</Link> },
        { key: 'name', title: '名称', render: (r) => <Link to={`/c/${cid}/design/competency/taskpoints/${r.id}`}>{r.name}</Link> },
        { key: 'type', title: '类型', render: (r) => <span className="tag blue">{taskPointTypeLabel(r.type)}</span> },
        { key: 'duration', title: '时长', align: 'right', render: (r) => `${r.effectiveDurationSec}s` },
        { key: 'elective', title: '选学', render: (r) => r.elective ? <span className="tag orange">选学</span> : <span className="caption">必做</span> }
      ]} />
    </Card>
    <Card title="报名管理" meta="开放 / 审核 / 定向三档；报名信息可查看与导出">
      <div className="grid grid-3">
        <Field label="报名方式"><select className="select" value={enrollModeLabel(enrollMode)} onChange={(e) => setEnrollMode(keyOfLabel(ENROLL_MODE_LABEL, e.target.value, 'review'))}>{Object.keys(ENROLL_MODE_LABEL).map((key) => <option key={key} value={ENROLL_MODE_LABEL[key]}>{ENROLL_MODE_LABEL[key]}</option>)}</select></Field>
        <Field label="名额"><input className="input" type="number" min={1} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} /></Field>
        <div className="field"><span className="field-label">操作</span><div className="btn-row"><button className="btn btn-primary" disabled={busy} onClick={async () => { const campaign = enrollQ.data?.campaigns?.[0]; if (!campaign) return; const r = await run(() => api.enrollment.saveCampaign(cid, campaign.id, { mode: enrollMode, capacity }), '报名设置已保存'); if (r) enrollQ.refetch(); }}>保存报名设置</button><button className="btn" onClick={async () => { const r = await api.enrollment.export(cid); const csv = ['学生编号,姓名,状态,报名时间,备注', ...r.rows.map((x: any) => [x.studentId, x.studentName, x.status, x.createdAt, x.note].map((v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))].join('\n'); const a = document.createElement('a'); a.href = `data:text/csv;charset=utf-8,\ufeff${encodeURIComponent(csv)}`; a.download = r.fileName; a.click(); }}>导出报名信息</button></div></div>
      </div>
      <DataTable rows={enrollQ.data?.enrollments ?? []} rowKey={(r: any) => r.id} columns={[{ key: 'studentName', title: '学生' }, { key: 'status', title: '状态', render: (r: any) => <span className={cx('tag', r.status === 'approved' ? 'green' : r.status === 'rejected' ? 'red' : 'orange')}>{r.status === 'approved' ? '已通过' : r.status === 'rejected' ? '已驳回' : '待审核'}</span> }, { key: 'createdAt', title: '报名时间' }]} empty={<div className="caption">暂无报名记录；学生可在“我的任务”页提交报名。</div>} />
    </Card>
    <Modal open={edit} title="编辑任务" onClose={() => setEdit(false)} footer={<><button className="btn" onClick={() => setEdit(false)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.competency.updateTask(cid, tid, { name }), '任务已保存'); if (r) { setEdit(false); q.refetch(); } }}>保存</button></>}>
      <Field label="任务名称"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
    </Modal>
    <Modal open={createOpen} title="新建任务点" onClose={() => setCreateOpen(false)} footer={<><button className="btn" onClick={() => setCreateOpen(false)}>取消</button><button className="btn btn-primary" disabled={busy || !tpName.trim()} onClick={async () => { const r = await run(() => api.competency.createTaskpoint(cid, { taskId: tid, name: tpName, type: tpType }), '任务点已创建'); if (r) { setCreateOpen(false); setTpName(''); q.refetch(); } }}>创建</button></>}>
      <div className="stack"><Field label="任务点名称"><input className="input" value={tpName} onChange={(e) => setTpName(e.target.value)} /></Field><Field label="任务点类型（17 类）"><select className="select" value={taskPointTypeLabel(tpType)} onChange={(e) => setTpType(keyOfLabel(TASK_POINT_TYPE_LABEL, e.target.value, 'checkin'))}>{TASK_POINT_TYPE_ORDER.map((t) => <option key={t} value={TASK_POINT_TYPE_LABEL[t]}>{TASK_POINT_TYPE_LABEL[t]}</option>)}</select></Field><InfoNote>视频、文档、测验、作业提供完整学习流程；其他类型可创建、展示与签到。</InfoNote></div>
    </Modal>
    <Modal open={publishOpen} title="发布与克隆" onClose={() => setPublishOpen(false)} footer={<><button className="btn" onClick={() => setPublishOpen(false)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.competency.publishTask(cid, tid, { targets: [{ type: targetType, ids: [targetId] }] }), '任务已发布'); if (r) setPublishOpen(false); }}>发布</button></>}>
      <div className="stack"><Field label="发布对象"><select className="select" value={publishTargetLabel(targetType)} onChange={(e) => setTargetType(keyOfLabel(PUBLISH_TARGET_LABEL, e.target.value, 'class'))}>{Object.keys(PUBLISH_TARGET_LABEL).map((key) => <option key={key} value={PUBLISH_TARGET_LABEL[key]}>{PUBLISH_TARGET_LABEL[key]}</option>)}</select></Field><Field label="对象"><select className="select" value={targetId} onChange={(e) => setTargetId(e.target.value)}><option value="CLASS-01">刑事侦查学 2026 级</option><option value="STU-01">陈雨</option><option value="STU-02">李明</option><option value="STU-31">萧然</option></select></Field><div className="divider" /><div className="between"><span>克隆给自己或同事，克隆后与原任务独立。</span><button className="btn" disabled={busy} onClick={async () => { const r = await run(() => api.competency.cloneTask(cid, tid, { owner: 'self' }), '任务已克隆'); if (r) { push('success', `已克隆为 ${r.task.id}`); setPublishOpen(false); } }}>克隆任务</button></div></div>
    </Modal>
  </div>;
}

export function TaskPointPage() {
  const cid = useCid(); const { tpid = '' } = useParams(); const user = useSession((s) => s.user);
  const q = useQuery({ queryKey: ['taskpoint', cid, tpid], queryFn: () => api.competency.taskpoint(cid, tpid) });
  const chain = useQuery({ queryKey: ['tp-chain', cid, tpid], queryFn: () => api.competency.chain(cid, tpid) });
  const videoQ = useQuery({ queryKey: ['tp-video', cid, tpid], queryFn: () => api.video.get(cid, tpid), enabled: q.data?.type === 'video' });
  const { run, busy, error } = useAsyncAction();
  const [name, setName] = useState(''); const [elective, setElective] = useState(false);
  const [watchedSec, setWatchedSec] = useState(0); const [playing, setPlaying] = useState(false);
  const [readPages, setReadPages] = useState(0); const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submission, setSubmission] = useState(''); const [lastResult, setLastResult] = useState<any>(null);
  useEffect(() => { if (q.data) { setName(q.data.name); setElective(q.data.elective); } }, [q.data]);
  useEffect(() => { setWatchedSec(0); setPlaying(false); setReadPages(0); setAnswers({}); setSubmission(''); setLastResult(null); }, [tpid]);
  useEffect(() => {
    if (!playing || !q.data?.learning || q.data.learning.kind !== 'video') return;
    const duration = Number(q.data.learning.durationSec ?? q.data.durationSec ?? 600);
    const step = Math.max(5, Math.round(duration / 36));
    const timer = setInterval(() => setWatchedSec((v) => { const next = Math.min(duration, v + step); if (next >= duration) setPlaying(false); return next; }), 400);
    return () => clearInterval(timer);
  }, [playing, q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) {
    const status = (q.error as any)?.status;
    return status === 404
      ? <StateView kind="error" title="对象不存在或无权访问" description="该任务点不存在，或不属于你所在的分层。" actions={<Link className="btn" to={`/c/${cid}/student/tasks`}>返回我的任务</Link>} />
      : <StateView kind="error" actions={<button className="btn" onClick={() => q.refetch()}>重试</button>} />;
  }
  const d = q.data; const isStudent = user?.role === 'student'; const locked = d.locked;
  const learning = d.learning;
  const ready = (() => {
    if (!learning) return false;
    if (learning.kind === 'video') return watchedSec >= Number(learning.requireWatchSec ?? 0);
    if (learning.kind === 'doc') return readPages >= Number(learning.requirePages ?? 0);
    if (learning.kind === 'quiz') return learning.items.every((it: any) => !!(answers[it.questionId] ?? '').trim());
    return submission.trim().length >= Number(learning.requireChars ?? 30);
  })();
  async function complete() {
    if (!learning || !ready) return;
    const evidence = learning.kind === 'video' ? { watchedSec } : learning.kind === 'doc' ? { readPages } : learning.kind === 'quiz' ? { answers } : { submission };
    const r = await run(() => api.rules.complete(cid, tpid, evidence), '学习完成，成绩与看板已同步');
    if (r) { setLastResult(r); q.refetch(); chain.refetch(); }
  }
  function toggleAnswer(questionId: string, letter: string, multiple: boolean) {
    setAnswers((a) => {
      if (!multiple) return { ...a, [questionId]: letter };
      const current = (a[questionId] ?? '').split(',').filter(Boolean);
      const next = current.includes(letter) ? current.filter((x) => x !== letter) : [...current, letter].sort();
      return { ...a, [questionId]: next.join(',') };
    });
  }
  return <div>
    <PageHeader eyebrow="岗位能力图谱 · 任务点" title={d.name} id={tpid} sub={`${taskPointTypeLabel(d.type)} · ${d.durationSec}s · 有效时长 ${d.effectiveDurationSec}s · ${isStudent ? '学习态' : '建设态'}`} actions={<><span className={cx('tag', d.status === 'published' ? 'green' : 'gray')}>{d.status === 'published' ? '已发布' : '未发布'}</span>{d.elective && <span className="tag orange">选学</span>}<Link className="btn" to={`/c/${cid}/design/competency/tasks/${d.taskId}`}>返回任务</Link></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    {locked && <div className="notice warn" style={{ marginBottom: 12 }}><b>任务点锁定：</b>{locked.notice ?? '需完成前置任务点'}；当前 {locked.completed}/{locked.total}。锁定状态下不返回学习内容。</div>}
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px', alignItems: 'start' }}>
      <div className="stack">
        {isStudent && <Card title="学习内容" meta={locked ? '锁定：不展示内容' : '按任务点类型呈现；完成学习动作后才可提交'}>
          {locked ? <StateView kind="locked" description={locked.notice} /> : !learning ? <StateView kind="empty" title="未绑定学习内容" description="请联系教师绑定资源后再学习。" /> : <>
            {learning.kind === 'video' && <div className="stack">
              {videoQ.data?.asset ? <MediaPlayer asset={videoQ.data.asset} title={learning.title} startSec={learning.startSec} endSec={learning.endSec} onTime={(t) => setWatchedSec(Math.max(watchedSec, t))} /> : <StateView kind="empty" title="视频素材待上传" description="素材由内容方提供后上传，播放器会读取实测元数据。" />}
              <div className="between"><span className="caption">已观看 {formatClock(watchedSec)} / 需 ≥ {formatClock(learning.requireWatchSec)}</span><span className="caption">片段 {formatClock(learning.startSec)}–{formatClock(learning.endSec)}</span></div>
              <Progress value={Math.min(100, (watchedSec / Math.max(1, learning.requireWatchSec)) * 100)} label="观看进度" />
              <div className="caption">由播放器实际播放进度记录；达到要求后方可提交完成。</div>
            </div>}
            {learning.kind === 'doc' && <div className="stack">
              <div className="between"><b>{learning.documentName}</b><span className="tag blue">共 {learning.pages.length} 页需阅读</span></div>
              {learning.pages.map((page: any, i: number) => <article key={page.chunkId} style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: 12, background: i < readPages ? '#F4FAF6' : '#fff' }}>
                <div className="between"><b style={{ fontSize: 13 }}>{page.title}</b><span className="caption">第 {page.page} 页 · {i < readPages ? '已读' : '未读'}</span></div>
                <p style={{ marginTop: 8, fontSize: 13, lineHeight: 1.8 }}>{page.content}</p>
                {i === readPages && <button className="btn btn-sm" onClick={() => setReadPages(i + 1)}>标记本页已读</button>}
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
              <div className="notice">{learning.notice} 已创建并展示“{learning.typeLabel}”任务点。</div>
              <button className="btn btn-primary" disabled={busy || d.progress?.status === 'completed'} onClick={async () => { const r = await run(() => api.competency.checkIn(cid, tpid), '签到成功'); if (r) { setLastResult(r); q.refetch(); } }}>{d.progress?.status === 'completed' ? '已签到' : '签到'}</button>
              <div className="caption">签到写入学习记录，重复签到不会重复计数。</div>
            </div>}
            {learning.kind === 'homework' && <div className="stack">
              <div className="notice">作业要求：{learning.prompt}</div>
              <Field label={`提交内容（至少 ${learning.requireChars} 字）`}><textarea className="textarea" style={{ minHeight: 140 }} value={submission} onChange={(e) => setSubmission(e.target.value)} placeholder="请结合课堂内容提交作业正文" /></Field>
              <div className="caption">已输入 {submission.trim().length} 字；提交后按完整度生成分数。</div>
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
        <Card title="资源与规则" meta={locked ? '锁定态不展示资源内容' : '资源绑定后学生端按规则呈现'}>
          {locked ? <StateView kind="locked" description={locked.notice} /> : <div className="grid grid-2" style={{ gap: 10 }}>
            <div className="card card-pad" style={{ boxShadow: 'none' }}><div className="caption">资源</div><b>{d.resource?.name ?? '未绑定资源'}</b><div className="caption">{d.resource ? `${resourceTypeLabel(d.resource.type)} · ${d.resource.size}` : '请教师绑定资源'}</div></div>
            <div className="card card-pad" style={{ boxShadow: 'none' }}><div className="caption">规则</div><b>门禁组：{d.rule.gateGroupIds.join(', ') || '无'}</b><div className="caption">分层集合：{d.rule.tierSetIds.map((id: string) => tierLabel(id)).join('、') || '无'} · 选学：{d.rule.elective ? '是' : '否'}</div></div>
          </div>}
        </Card>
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
            <div className="rp-stat"><span>我的进度</span><b>{d.progress?.status === 'completed' ? '已完成' : '未开始'}</b></div>
            <div className="rp-stat"><span>我的成绩</span><b>{d.materializedScore ?? lastResult?.score ?? '未生成'}</b></div>
            <div className="rp-stat"><span>完成条件</span><b>{learning?.kind === 'generic' ? (d.progress?.status === 'completed' ? '已签到' : '点击签到') : ready ? '已满足' : '未满足'}</b></div>
            <button className="btn btn-primary" style={{ width: '100%', marginTop: 10 }} disabled={busy || !!locked || !ready || d.progress?.status === 'completed'} onClick={complete}>{d.progress?.status === 'completed' ? '已完成' : locked ? '未解锁' : !ready ? '请先完成学习动作' : busy ? '提交中…' : '提交并生成成绩'}</button>
            <div className="caption" style={{ marginTop: 8 }}>{learning?.kind === 'video' ? '需观看 ≥ 80% 才能提交；成绩按观看进度计算。' : learning?.kind === 'doc' ? '需阅读全部页面；成绩按阅读完成计入。' : learning?.kind === 'quiz' ? '需作答全部题目；成绩按正确率计算。' : '需提交 ≥ 30 字作业；成绩按完整度计算。'}提交后写入学习记录、成绩，并同步班级看板与分层。</div>
            {lastResult?.score != null && <div className="notice success" style={{ marginTop: 10 }}>本次得分 <b>{lastResult.score}</b>；学生综合成绩 <b>{lastResult.studentOverall}</b>；班级平均分 <b>{lastResult.overview?.avgScore}</b>；预警人数 <b>{lastResult.overview?.warnings}</b>。<div className="caption" style={{ marginTop: 4 }}>成绩、看板、分层与预警同源更新；可到学情看板核对。</div></div>}
            {d.progress && <div className="caption" style={{ marginTop: 6 }}>最近更新：{d.progress.updatedAt?.slice(0, 19).replace('T', ' ')}</div>}
          </> : <>
            <Field label="任务点名称"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={elective} onChange={(e) => setElective(e.target.checked)} />选学（不计入完成率分母）</label>
            <button className="btn btn-primary" style={{ width: '100%', marginTop: 10 }} disabled={busy} onClick={() => run(() => api.competency.updateTaskpoint(cid, tpid, { name, elective }), '任务点已保存')}>保存任务点</button>
            <div className="notice" style={{ marginTop: 10 }}>教师预览学生学习态不写记录；请使用 STU-01/STU-02 完成学习。</div>
          </>}
        </Card>
        <Card title="学习说明"><div className="caption">任务点与知识点、图谱节点、学习记录双向可查；锁定状态下不返回学习内容。</div><div className="btn-row" style={{ marginTop: 8 }}><Link className="btn" to={`/c/${cid}/student/tasks`}>学生任务列表</Link></div></Card>
      </div>
    </div>
  </div>;
}

function formatClock(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
