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
              <div className="between" style={{ width: '100%', padding: '4px 0' }}>
                <span><Link to={`/c/${cid}/design/competency/projects/${p.id}`} style={{ fontWeight: 600 }}>{p.name}</Link> <span className="mono caption">{p.id} · {p.projectKey}</span></span>
                <button className="btn btn-sm" aria-expanded={!!open[p.id]} onClick={() => setOpen((s) => ({ ...s, [p.id]: !s[p.id] }))}>{open[p.id] ? '收起任务' : `展开 ${p.tasks.length} 个任务`} {open[p.id] ? '▾' : '▸'}</button>
              </div>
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
  if (q.isError || !q.data) return <StateView kind="error" />;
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
    <PageHeader eyebrow="岗位能力图谱 · 任务点" title={d.name} id={tpid} sub={`${TYPE_NAME[d.type]} · ${d.durationSec}s · 有效时长 ${d.effectiveDurationSec}s · ${isStudent ? '学习态' : '建设态'}`} actions={<><span className={cx('tag', d.status === 'published' ? 'green' : 'gray')}>{d.status}</span>{d.elective && <span className="tag orange">选学</span>}<Link className="btn" to={`/c/${cid}/design/competency/tasks/${d.taskId}`}>返回任务</Link></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    {locked && <div className="notice warn" style={{ marginBottom: 12 }}><b>任务点锁定：</b>{locked.notice ?? '需完成前置任务点'}；当前 {locked.completed}/{locked.total}。锁定状态下不返回学习内容。</div>}
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px', alignItems: 'start' }}>
      <div className="stack">
        {isStudent && <Card title="学习内容" meta={locked ? '锁定：不展示内容' : '按任务点类型呈现；完成学习动作后才可提交'}>
          {locked ? <StateView kind="locked" description={locked.notice} /> : !learning ? <StateView kind="empty" title="未绑定学习内容" description="请联系教师绑定资源后再学习。" /> : <>
            {learning.kind === 'video' && <div className="stack">
              <div style={{ background: '#0F233A', color: '#D6E4F2', borderRadius: 8, padding: 18 }}>
                <div className="between"><b>{learning.title}</b><span className="tag blue">演示播放器</span></div>
                <div style={{ marginTop: 10, height: 8, background: 'rgba(255,255,255,.18)', borderRadius: 4 }}><div style={{ width: `${Math.min(100, (watchedSec / Math.max(1, learning.durationSec)) * 100)}%`, height: '100%', background: '#C9A227', borderRadius: 4 }} /></div>
                <div className="between" style={{ marginTop: 6, fontSize: 11.5 }}><span>{formatClock(watchedSec)} / {formatClock(learning.durationSec)}</span><span>需观看 ≥ {formatClock(learning.requireWatchSec)}</span></div>
              </div>
              <div className="row"><button className="btn btn-primary" onClick={() => setPlaying((v) => !v)}>{playing ? '暂停' : watchedSec >= learning.durationSec ? '重新播放' : '播放'}</button><button className="btn" onClick={() => { setWatchedSec(0); setPlaying(false); }}>重置进度</button><span className="caption">播放进度由页面计时模拟；未达到 80% 无法提交完成。</span></div>
              <div className="notice">片段范围 {learning.startSec}–{learning.endSec} 秒；有效时长 {learning.effectiveDurationSec} 秒。分数按实际观看进度计算（60–100）。</div>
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
            {learning.kind === 'homework' && <div className="stack">
              <div className="notice">作业要求：{learning.prompt}</div>
              <Field label={`提交内容（至少 ${learning.requireChars} 字）`}><textarea className="textarea" style={{ minHeight: 140 }} value={submission} onChange={(e) => setSubmission(e.target.value)} placeholder="请结合课堂内容提交作业正文（演示评分，不真实提交到外部系统）" /></Field>
              <div className="caption">已输入 {submission.trim().length} 字；提交后按完整度生成演示分数。</div>
            </div>}
          </>}
        </Card>}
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
          <div className="btn-row" style={{ marginTop: 10 }}><Link className="btn" to={`/c/${cid}/design/graph/G-001`}>打开图谱</Link>{!isStudent && <Link className="btn" to={`/c/${cid}/content/media/video/${d.type === 'video' ? d.id : 'TP-001'}`}>视频/记录</Link>}</div>
        </Card>
      </div>
      <div className="stack">
        <Card title={isStudent ? '学习与完成' : '教师编辑'}>
          {isStudent ? <>
            <div className="rp-stat"><span>我的进度</span><b>{d.progress?.status === 'completed' ? '已完成' : d.progress?.status ?? '未开始'}</b></div>
            <div className="rp-stat"><span>我的成绩</span><b>{d.materializedScore ?? lastResult?.score ?? '未生成'}</b></div>
            <div className="rp-stat"><span>完成条件</span><b>{ready ? '已满足' : '未满足'}</b></div>
            <button className="btn btn-primary" style={{ width: '100%', marginTop: 10 }} disabled={busy || !!locked || !ready || d.progress?.status === 'completed'} onClick={complete}>{d.progress?.status === 'completed' ? '已完成' : locked ? '未解锁' : !ready ? '请先完成学习动作' : busy ? '提交中…' : '提交并生成成绩'}</button>
            <div className="caption" style={{ marginTop: 8 }}>{learning?.kind === 'video' ? '需观看 ≥ 80% 才能提交；成绩按观看进度计算。' : learning?.kind === 'doc' ? '需阅读全部页面；成绩按阅读完成计入。' : learning?.kind === 'quiz' ? '需作答全部题目；成绩按正确率计算。' : '需提交 ≥ 30 字作业；成绩按完整度计算。'}提交后写入学习记录、成绩，并同步班级看板与分层。</div>
            {lastResult && <div className="notice success" style={{ marginTop: 10 }}>本次得分 <b>{lastResult.score}</b>；学生综合成绩 <b>{lastResult.studentOverall}</b>；班级平均分 <b>{lastResult.overview?.avgScore}</b>；预警人数 <b>{lastResult.overview?.warnings}</b>。<div className="caption" style={{ marginTop: 4 }}>成绩、看板、分层与预警同源更新；可到学情看板核对。</div></div>}
            {d.progress && <div className="caption" style={{ marginTop: 6 }}>最近更新：{d.progress.updatedAt?.slice(0, 19).replace('T', ' ')}</div>}
          </> : <>
            <Field label="任务点名称"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={elective} onChange={(e) => setElective(e.target.checked)} />选学（不计入完成率分母）</label>
            <button className="btn btn-primary" style={{ width: '100%', marginTop: 10 }} disabled={busy} onClick={() => run(() => api.competency.updateTaskpoint(cid, tpid, { name, elective }), '任务点已保存')}>保存任务点</button>
            <div className="notice" style={{ marginTop: 10 }}>教师预览学生学习态不写记录；请使用 STU-01/STU-02 完成学习。</div>
          </>}
        </Card>
        <Card title="演示落点"><div className="caption">AC-14 学生落点 / AC-47 节点反查 / AC-48 资源规则绑定 / AC-49 完成→成绩→看板。锁定不返回学习内容。</div><div className="btn-row" style={{ marginTop: 8 }}><Link className="btn" to={`/c/${cid}/student/tasks`}>学生任务列表</Link></div></Card>
      </div>
    </div>
  </div>;
}

function formatClock(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
