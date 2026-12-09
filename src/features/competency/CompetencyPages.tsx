import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, StatCard, DemoBadge, InfoNote, StatusTag, Progress, Field, Modal, DataTable, cx } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';

const TYPE_NAME: Record<string, string> = { video: '视频', doc: '文档', quiz: '测验', homework: '作业' };

export function CompetencyPage() {
  const cid = useCid(); const user = useSession((s) => s.user);
  const q = useQuery({ queryKey: ['competency', cid], queryFn: () => api.competency.tree(cid) });
  const [open, setOpen] = useState<Record<string, boolean>>({ 'JG-01': true, 'JOB-01': true, 'PROJ-01': true });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const c = q.data.counts; const isStudent = user?.role === 'student';
  return <div>
    <PageHeader eyebrow="课程设计 · ● 演示项 02" title="岗位能力图谱" sub="五层结构：岗位群 → 岗位 → 项目 → 任务 → 任务点；教师/学生点击同一对象进入不同模式。" actions={<><DemoBadge type="演示数据" /><span className="tag blue">{isStudent ? '学习态' : '建设态'}</span></>} />
    <div className="grid grid-5" style={{ marginBottom: 14 }}>
      <StatCard label="岗位群 / 岗位" value={`${c.jobGroups} / ${c.jobs}`} note="侦查岗位群 · 刑事侦查员" accent />
      <StatCard label="项目" value={c.projects} note="现场勘查 / 侦查措施 / 讯问证据" />
      <StatCard label="任务" value={c.tasks} note="9 个教学任务" />
      <StatCard label="任务点" value={c.taskPoints} note="4 类型 · 12 门禁点" />
      <StatCard label="类型分布" value={Object.values(c.types).join(' / ')} note="video / doc / quiz / homework" />
    </div>
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px', alignItems: 'start' }}>
      <div className="stack">
        {q.data.groups.map((g: any) => <Card key={g.id} title={`${g.name} · ${g.jobs[0]?.name ?? ''}`} meta={`${g.id} · 岗位群`} actions={<span className="tag blue">五层结构</span>}>
          {g.jobs.map((job: any) => <div key={job.id} style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: 12 }}>
            <div className="between"><b>{job.name}</b><span className="mono caption">{job.id}</span></div>
            {job.projects.map((p: any) => <div key={p.id} style={{ marginTop: 10, borderLeft: '3px solid var(--color-primary)', paddingLeft: 12 }}>
              <button className="between" style={{ width: '100%', border: 0, background: 'transparent', padding: '4px 0', textAlign: 'left' }} onClick={() => setOpen((s) => ({ ...s, [p.id]: !s[p.id] }))}>
                <span><b>{p.name}</b> <span className="mono caption">{p.id} · {p.projectKey}</span></span><span className="caption">{p.tasks.length} 任务 {open[p.id] ? '▾' : '▸'}</span>
              </button>
              {open[p.id] && <div className="stack" style={{ gap: 6, marginTop: 4 }}>
                {p.tasks.map((t: any) => <div key={t.id} style={{ border: '1px solid #EDF1F5', borderRadius: 6, padding: '8px 10px' }}>
                  <div className="between"><Link to={`/c/${cid}/design/competency/tasks/${t.id}`} style={{ fontWeight: 600 }}>{t.name}</Link><span className="mono caption">{t.id}</span></div>
                  <div className="row" style={{ marginTop: 4 }}>{t.taskPoints.map((tp: any) => <Link key={tp.id} to={`/c/${cid}/design/competency/taskpoints/${tp.id}`} className="tag blue">{tp.id} · {TYPE_NAME[tp.type]}</Link>)}</div>
                </div>)}
              </div>}
            </div>)}
          </div>)}
        </Card>)}
      </div>
      <div className="stack">
        <Card title="双角色落点" meta="同一路由，mode 由角色决定">
          <div className="rp-stat"><span>教师 · 项目</span><b>任务列表编辑</b></div>
          <div className="rp-stat"><span>教师 · 任务</span><b>项目编辑</b></div>
          <div className="rp-stat"><span>教师 · 任务点</span><b>资源/规则编辑</b></div>
          <div className="rp-stat"><span>学生 · 全部</span><b>学习态 / 锁定提示</b></div>
          <div className="caption" style={{ marginTop: 6 }}>对象详情不增加导航层级，高亮停留在岗位能力图谱。</div>
        </Card>
        <Card title="数据一致性">
          <div className="caption">列表与统计同源；`projectKey` 为空时显示空态“未关联项目标识”，不返回 500。</div>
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
    {!q.data.projectKey && <div className="notice warn">未关联项目标识（projectKey 为空）。请教师先关联项目标识。</div>}
    <div className="grid grid-3" style={{ marginBottom: 14 }}><StatCard label="项目标识" value={q.data.projectKey || '缺失'} /><StatCard label="任务数" value={q.data.tasks.length} /><StatCard label="任务点" value={q.data.tasks.reduce((s: number, t: any) => s + t.taskPointCount, 0)} /></div>
    <Card title="任务列表" meta={isStudent ? '学习态：点击任务进入学习' : '建设态：点击任务进入编辑'}>
      <div className="grid grid-3">{q.data.tasks.map((t: any) => <Link key={t.id} to={`/c/${cid}/design/competency/tasks/${t.id}`} className="card card-pad" style={{ boxShadow: 'none' }}>
        <div className="between"><span className="mono caption">{t.id}</span><span className="tag blue">{t.taskPointCount} 任务点</span></div>
        <h3 style={{ marginTop: 6 }}>{t.name}</h3><div className="caption" style={{ marginTop: 4 }}>{t.description}</div>
      </Link>)}</div>
    </Card>
    <Modal open={edit} title="编辑项目" onClose={() => setEdit(false)} footer={<><button className="btn" onClick={() => setEdit(false)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.competency.updateProject(cid, pid, { projectKey: key, name }), '项目已保存'); if (r) { setEdit(false); q.refetch(); } }}>保存</button></>}>
      <div className="stack"><Field label="项目名称"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field><Field label="projectKey" hint="修改后岗位图谱与任务引擎即时同步"><input className="input" value={key} onChange={(e) => setKey(e.target.value)} /></Field></div>
    </Modal>
  </div>;
}

export function TaskPage() {
  const cid = useCid(); const { tid = '' } = useParams(); const user = useSession((s) => s.user);
  const q = useQuery({ queryKey: ['task', cid, tid], queryFn: () => api.competency.task(cid, tid) });
  const { run, busy } = useAsyncAction();
  const [edit, setEdit] = useState(false); const [name, setName] = useState('');
  useEffect(() => { if (q.data) setName(q.data.name); }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const isStudent = user?.role === 'student';
  return <div>
    <PageHeader eyebrow="岗位能力图谱 · 任务" title={q.data.name} id={tid} sub={`${q.data.description} · 所属项目 ${q.data.project?.name ?? ''}`} actions={<><Link className="btn" to={`/c/${cid}/design/competency/projects/${q.data.projectId}`}>返回项目</Link>{!isStudent && <button className="btn" onClick={() => setEdit(true)}>编辑任务</button>}</>} />
    <Card title="任务点" meta={`${q.data.taskPoints.length} 个 · 类型覆盖 video/doc/quiz/homework`}>
      <DataTable<any> rows={q.data.taskPoints} rowKey={(r) => r.id} columns={[
        { key: 'id', title: 'ID', render: (r) => <Link className="mono" to={`/c/${cid}/design/competency/taskpoints/${r.id}`}>{r.id}</Link> },
        { key: 'name', title: '名称', render: (r) => <Link to={`/c/${cid}/design/competency/taskpoints/${r.id}`}>{r.name}</Link> },
        { key: 'type', title: '类型', render: (r) => <span className="tag blue">{TYPE_NAME[r.type]}</span> },
        { key: 'duration', title: '时长', align: 'right', render: (r) => `${r.effectiveDurationSec}s` },
        { key: 'elective', title: '选学', render: (r) => r.elective ? <span className="tag orange">选学</span> : <span className="caption">必做</span> }
      ]} />
    </Card>
    <Modal open={edit} title="编辑任务" onClose={() => setEdit(false)} footer={<><button className="btn" onClick={() => setEdit(false)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.competency.updateTask(cid, tid, { name }), '任务已保存'); if (r) { setEdit(false); q.refetch(); } }}>保存</button></>}>
      <Field label="任务名称"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
    </Modal>
  </div>;
}

export function TaskPointPage() {
  const cid = useCid(); const { tpid = '' } = useParams(); const user = useSession((s) => s.user);
  const q = useQuery({ queryKey: ['taskpoint', cid, tpid], queryFn: () => api.competency.taskpoint(cid, tpid) });
  const chain = useQuery({ queryKey: ['tp-chain', cid, tpid], queryFn: () => api.competency.chain(cid, tpid) });
  const { run, busy, error } = useAsyncAction();
  const [name, setName] = useState(''); const [elective, setElective] = useState(false);
  useEffect(() => { if (q.data) { setName(q.data.name); setElective(q.data.elective); } }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data; const isStudent = user?.role === 'student'; const locked = d.locked;
  return <div>
    <PageHeader eyebrow="岗位能力图谱 · 任务点" title={d.name} id={tpid} sub={`${TYPE_NAME[d.type]} · ${d.durationSec}s · 有效时长 ${d.effectiveDurationSec}s · ${isStudent ? '学习态' : '建设态'}`} actions={<><span className={cx('tag', d.status === 'published' ? 'green' : 'gray')}>{d.status}</span>{d.elective && <span className="tag orange">选学</span>}<Link className="btn" to={`/c/${cid}/design/competency/tasks/${d.taskId}`}>返回任务</Link></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    {locked && <div className="notice warn" style={{ marginBottom: 12 }}><b>任务点锁定：</b>{locked.notice ?? '需完成前置任务点'}；当前 {locked.completed}/{locked.total}。锁定状态下不返回资源内容。</div>}
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px', alignItems: 'start' }}>
      <div className="stack">
        <Card title="基本信息">
          <div className="grid grid-3" style={{ gap: 10 }}>
            <div><div className="caption">任务点 ID</div><div className="mono">{d.id}</div></div>
            <div><div className="caption">类型</div><div>{TYPE_NAME[d.type]}</div></div>
            <div><div className="caption">时长 / 有效</div><div>{d.durationSec}s / {d.effectiveDurationSec}s</div></div>
            <div><div className="caption">来源知识点</div><div className="mono">{d.sourceKpId ?? '—'}</div></div>
            <div><div className="caption">来源节点</div><div className="mono">{d.generatedFromNodeId ?? '—'}</div></div>
            <div><div className="caption">选学</div><div>{d.elective ? '是（不计入分母）' : '否'}</div></div>
          </div>
          <p className="muted" style={{ marginTop: 10, fontSize: 12.5 }}>{d.description}</p>
        </Card>
        <Card title="资源与规则" meta={locked ? '锁定态不展示资源内容' : '资源绑定后学生端按规则呈现'}>
          {locked ? <StateView kind="locked" description={locked.notice} /> : <div className="grid grid-2" style={{ gap: 10 }}>
            <div className="card card-pad" style={{ boxShadow: 'none' }}><div className="caption">资源</div><b>{d.resource?.name ?? '未绑定资源'}</b><div className="caption">{d.resource ? `${d.resource.type} · ${d.resource.size}` : '请教师绑定资源'}</div></div>
            <div className="card card-pad" style={{ boxShadow: 'none' }}><div className="caption">规则</div><b>门禁组：{d.rule.gateGroupIds.join(', ') || '无'}</b><div className="caption">分层集合：{d.rule.tierSetIds.join(', ') || '无'} · 选学：{d.rule.elective ? '是' : '否'}</div></div>
          </div>}
        </Card>
        <Card title="来源与被引用（数据贯通）" meta="同一稳定 ID 双向可查">
          <div className="grid grid-3" style={{ gap: 10 }}>
            <div><div className="caption">知识点</div><Link className="mono" to={`/c/${cid}/design/graph/G-001`}>{chain.data?.kp?.name ?? d.sourceKpId ?? '—'}</Link></div>
            <div><div className="caption">图谱节点</div><div className="mono">{chain.data?.node?.id ?? d.generatedFromNodeId ?? '—'}</div></div>
            <div><div className="caption">学习记录 / 成绩</div><div>{chain.data?.records ?? 0} / {chain.data?.scores ?? 0}</div></div>
          </div>
          <div className="btn-row" style={{ marginTop: 10 }}><Link className="btn" to={`/c/${cid}/design/graph/G-001`}>打开图谱</Link><Link className="btn" to={`/c/${cid}/content/media/video/${d.type === 'video' ? d.id : 'TP-001'}`}>视频/记录</Link></div>
        </Card>
      </div>
      <div className="stack">
        <Card title={isStudent ? '学习与完成' : '教师编辑'}>
          {isStudent ? <>
            <div className="rp-stat"><span>我的进度</span><b>{d.progress?.status === 'completed' ? '已完成' : d.progress?.status ?? '未开始'}</b></div>
            <div className="rp-stat"><span>状态</span><b>{locked ? '锁定' : '可学习'}</b></div>
            <button className="btn btn-primary" style={{ width: '100%', marginTop: 10 }} disabled={busy || !!locked || d.progress?.status === 'completed'} onClick={() => run(() => api.rules.complete(cid, tpid), '已完成任务点，记录与成绩已生成')}>{d.progress?.status === 'completed' ? '已完成' : locked ? '未解锁' : busy ? '提交中…' : '标记完成'}</button>
            <div className="caption" style={{ marginTop: 8 }}>完成后生成 LearningRecord，视频/测验生成成绩，并刷新看板与闯关。</div>
          </> : <>
            <Field label="任务点名称"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={elective} onChange={(e) => setElective(e.target.checked)} />选学（不计入完成率分母）</label>
            <button className="btn btn-primary" style={{ width: '100%', marginTop: 10 }} disabled={busy} onClick={() => run(() => api.competency.updateTaskpoint(cid, tpid, { name, elective }), '任务点已保存')}>保存任务点</button>
            <div className="notice" style={{ marginTop: 10 }}>教师预览学生学习态不写记录；请使用 STU-01/STU-02 完成学习。</div>
          </>}
        </Card>
        <Card title="演示落点"><div className="caption">AC-14 学生落点 / AC-47 节点反查 / AC-48 资源规则绑定；锁定不返回资源。</div><div className="btn-row" style={{ marginTop: 8 }}><Link className="btn" to={`/c/${cid}/student/tasks`}>学生任务列表</Link></div></Card>
      </div>
    </div>
  </div>;
}
