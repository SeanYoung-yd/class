import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { businessValueLabel } from '@/data/labels';
import { PageHeader, Card, StatCard, StateView, Loading, Field, Progress } from '@/components/ui';
import { fmtDate, useAsyncAction } from '../common';
import { httpMode, request } from '@/api/client';

export function CoursesPage() {
  const q = useQuery({ queryKey: ['courses'], queryFn: () => api.courses.list() });
  return <div>
    <PageHeader title="我的课程" />
    {q.isLoading ? <Loading /> : q.isError ? <StateView kind="error" actions={<button className="btn" onClick={() => q.refetch()}>重试</button>} /> : (
      <div className="grid grid-2">
        {q.data?.map((c) => <article className="card" key={c.id} style={{ overflow: 'hidden' }}>
          <div style={{ height: 8, background: c.shell ? '#9AA4B2' : 'var(--color-primary)' }} />
          <div className="card-body">
            <div className="between"><span className="tag blue">{c.college}</span><span className="caption">{c.term}</span></div>
            <h2 style={{ marginTop: 10 }}>{c.name}</h2>
            <p className="muted" style={{ marginTop: 6, minHeight: 48 }}>{c.description}</p>
            <dl className="grid grid-3" style={{ marginTop: 12, gap: 8 }}>
              <div><dt className="caption">课程编号</dt><dd className="mono" style={{ margin: 0 }}>{c.id}</dd></div>
              <div><dt className="caption">学院</dt><dd style={{ margin: 0 }}>{c.college}</dd></div>
              <div><dt className="caption">状态</dt><dd style={{ margin: 0 }}>{businessValueLabel(c.status)}</dd></div>
            </dl>
            <div className="btn-row" style={{ marginTop: 16 }}>
              <Link className="btn btn-primary" to={`/c/${c.id}/overview`}>进入课程</Link>
              {!c.shell && <Link className="btn" to={`/c/${c.id}/design/graph`}>知识图谱</Link>}
              <Link className="btn" to={`/c/${c.id}/design/portal`}>课程门户</Link>
            </div>
          </div>
        </article>)}
      </div>
    )}
  </div>;
}

export function OverviewPage() {
  const { cid = 'COURSE-CSI-001' } = useParams();
  const q = useQuery({ queryKey: ['course-overview', cid], queryFn: () => api.courses.overview(cid) });
  const user = useSession((state) => state.user);
  if (user?.role === 'student') return <StudentOverview cid={cid} sid={user.studentId!} />;
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" actions={<button className="btn" onClick={() => q.refetch()}>重试</button>} />;
  const d = q.data;
  return <div>
    <PageHeader eyebrow={`${d.course.college} · ${d.course.term}`} title={d.course.name} id={d.course.id} sub={d.course.description} actions={<span className="tag green">{businessValueLabel(d.course.status)}</span>} />
    <div className="grid grid-4" style={{ marginBottom: 16 }}>
      <StatCard label="知识点 / 图谱" value={d.counts.kps} unit="个" note={`${d.counts.nodes} 节点 · ${d.counts.edges} 关系 · 8 形态`} accent />
      <StatCard label="项目 / 任务 / 任务点" value={`${d.counts.projects} / ${d.counts.tasks} / ${d.counts.taskPoints}`} note="任务点覆盖 17 类内容形态" />
      <StatCard label="题库 / 学生" value={d.counts.questions} unit="题" note={`${d.counts.students} 名学生 · ${d.counts.warnings} 条预警`} />
      <StatCard label="知识切片 / 模型" value={`${d.counts.chunks} / ${d.counts.models}`} note={`${d.counts.public} 条公共资源`} />
    </div>
    <div className="grid grid-2" style={{ alignItems: 'start' }}>
      <Card title="课程工作区">
        {d.links.length === 0 ? <StateView kind="empty" title="暂无课程资源" description="可从主课程的知识图谱工作台同步知识点。" /> : <div className="grid grid-2" style={{ gap: 8 }}>
          {d.links.map((l: any) => <Link key={l.path} to={l.path.replace(/^#/, '')} className="card" style={{ padding: '10px 12px', boxShadow: 'none', display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 14 }}>{l.name}</span><span className="caption">{l.stat}</span>
          </Link>)}
        </div>}
      </Card>
      <div className="stack">
        <Card title="建设概况" meta="课程资源与运行数据">
          <div className="grid grid-2" style={{ gap: 8 }}>
            <div className="rp-stat"><span>任务点</span><b>{d.counts.taskPoints} 个</b></div>
            <div className="rp-stat"><span>门禁组</span><b>{d.counts.groups} 个</b></div>
            <div className="rp-stat"><span>知识节点</span><b>{d.counts.nodes} 个</b></div>
            <div className="rp-stat"><span>展板</span><b>{d.counts.boards} 块</b></div>
            <div className="rp-stat"><span>课程简介</span><b>当前 {d.portal?.introLength ?? 0} 字</b></div>
          </div>
        </Card>
        <Card title="最近通知" actions={<Link className="link-btn" to={`/c/${cid}/notifications`}>全部通知</Link>}>
          {d.notifications.length === 0 ? <StateView kind="empty" title="暂无通知" /> : <div className="stack" style={{ gap: 8 }}>{d.notifications.slice(0, 3).map((n: any) => <div key={n.id} className="between" style={{ borderBottom: '1px solid #EDF1F5', paddingBottom: 6 }}><div><b style={{ fontSize: 14 }}>{n.title}</b><div className="caption">{n.body}</div></div><span className="caption">{fmtDate(n.at)}</span></div>)}</div>}
        </Card>
      </div>
    </div>
  </div>;
}

function StudentOverview({ cid, sid }: { cid: string; sid: string }) {
  const course = useQuery({ queryKey: ['course-overview', cid], queryFn: () => api.courses.overview(cid) });
  const path = useQuery({ queryKey: ['learning-path', cid, sid], queryFn: () => api.rules.learningPath(cid, sid) });
  const notifications = useQuery({ queryKey: ['notifications', cid, sid], queryFn: () => api.notifications.list(cid), refetchInterval: httpMode === 'http' ? 5000 : false });
  const media = useQuery({ queryKey: ['published-media', cid, sid], queryFn: () => api.media.docs(cid) });
  if (course.isLoading || path.isLoading) return <Loading />;
  if (!course.data || !path.data) return <StateView kind="error" />;
  const base = `/c/${cid}`;
  const available = path.data.taskPoints.filter((task: any) => !task.elective);
  const completed = available.filter((task: any) => task.progress?.status === 'completed').length;
  const todo = available.filter((task: any) => !task.locked && task.progress?.status !== 'completed').slice(0, 5);
  const newest = notifications.data?.items.slice(0, 4) ?? [];
  return <>
    <PageHeader title="学习首页" sub={`${path.data.student.name} · ${path.data.tierLabel}`} actions={<Link className="btn" to={`/m/c/${cid}/graph`}>学习视图</Link>} />
    <div className="grid grid-2">
      <Card title="我的课程">
        <h3>{course.data.course.name}</h3>
        <p className="muted">{course.data.course.term}</p>
        <div className="btn-row" style={{ marginTop: 12 }}>
          <Link className="btn btn-primary" to={`${base}/student/tasks`}>继续学习</Link>
          <Link className="btn" to={`${base}/student/recommendations`}>资源推荐</Link>
        </div>
        {!!media.data?.length && <div className="stack" style={{ marginTop: 12 }}>{media.data.slice(0, 4).map((doc) =>
          <Link key={doc.id} to={`${base}/content/media/docs/${doc.id}`}>{doc.name}</Link>
        )}</div>}
      </Card>
      <Card title="学习进度" actions={<Link className="link-btn" to={`${base}/student/grades`}>我的成绩</Link>}>
        <Progress value={available.length ? completed / available.length * 100 : 0} label={`已完成 ${completed} / ${available.length} 个必做任务点`} />
      </Card>
      <Card title="待办任务" actions={<Link className="link-btn" to={`${base}/student/tasks`}>全部任务</Link>}>
        <div className="stack">
          {todo.length ? todo.map((task: any) => <Link key={task.id} className="rp-stat" to={`${base}/design/competency/taskpoints/${task.id}`}>{task.name}</Link>)
            : <p className="caption">当前没有待办任务</p>}
          <Link className="link-btn" to={`${base}/student/exams`}>我的考试</Link>
          <Link className="link-btn" to={`${base}/teaching/activities`}>课堂活动</Link>
        </div>
      </Card>
      <Card title="通知" actions={<Link className="link-btn" to={`${base}/notifications`}>查看全部</Link>}>
        <div className="stack">{newest.length ? newest.map((notice) => <div key={notice.id} className="rp-stat"><b>{notice.title}</b><span>{notice.read ? '已读' : '未读'}</span></div>) : <p className="caption">暂无通知</p>}</div>
      </Card>
    </div>
  </>;
}

export function NotificationsPage() {
  const { cid = 'COURSE-CSI-001' } = useParams();
  const q = useQuery({ queryKey: ['notifications', cid], queryFn: () => api.notifications.list(cid, { pageSize: 50 }), refetchInterval: httpMode === 'http' ? 5000 : false });
  const user = useSession((s) => s.user);
  const teacher = user?.role !== 'student';
  const roster = useQuery({
    queryKey: ['notification-roster', cid], enabled: teacher,
    queryFn: () => request<{ roster: { id: string; name: string; completionRate: number }[] }>('GET', `/courses/${cid}/classroom`)
  });
  const [recipients, setRecipients] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const { run, busy } = useAsyncAction();
  const names = new Map(roster.data?.roster.map((student) => [student.id, student.name]));
  const unread = q.data?.items.filter((notice) => !notice.read).length ?? 0;
  return <div>
    <PageHeader title="通知中心" />
    {teacher && <Card title="发送通知" className="notice-compose">
      <form className="stack" onSubmit={async (event) => {
        event.preventDefault();
        const sent = await run(() => request('POST', `/courses/${cid}/notifications`, { title, body, studentIds: recipients }), '通知已发送');
        if (sent) { setTitle(''); setBody(''); setRecipients([]); }
      }}>
        <fieldset><legend>接收学生</legend><div className="row">{roster.data?.roster.map((student) => <label key={student.id} className="check"><input type="checkbox" checked={recipients.includes(student.id)} onChange={(event) =>
          setRecipients((selected) => event.target.checked ? [...selected, student.id] : selected.filter((id) => id !== student.id))} />{student.name}</label>)}
          <button type="button" className="link-btn" onClick={() => setRecipients(roster.data?.roster.filter((student) => student.completionRate < 60).map((student) => student.id) ?? [])}>选中进度低于 60% 的学生</button>
        </div></fieldset>
        <Field label="标题"><input className="input" value={title} required maxLength={100} onChange={(event) => setTitle(event.target.value)} /></Field>
        <Field label="内容"><textarea className="textarea" value={body} required maxLength={2000} onChange={(event) => setBody(event.target.value)} /></Field>
        <button className="btn btn-primary" type="submit" disabled={busy || !recipients.length}>发送通知</button>
      </form>
    </Card>}
    <Card title="通知列表" meta={`${q.data?.total ?? 0} 条 · 本页未读 ${unread} 条`}>
      {q.isLoading ? <Loading /> : q.isError ? <StateView kind="error" /> : q.data?.items.length === 0 ? <StateView kind="empty" title="暂无通知" description="预警通知下发后会出现在这里。" /> : <div className="stack">{q.data?.items.map((n) => <div key={n.id} style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: 12, background: n.read ? '#fff' : '#F8FBFF' }}>
        <div className="between"><b>{n.title}</b><span className="caption">{teacher && names.has(n.userId) ? `${names.get(n.userId)} · ` : ''}{fmtDate(n.at)} · {n.read ? '已读' : '未读'}</span></div>
        <p className="muted" style={{ marginTop: 4 }}>{n.body}</p>
        {!n.read && n.userId === user?.userId && <button className="btn btn-sm" style={{ marginTop: 8 }} onClick={() => run(() => api.notifications.read(cid, n.id), '已标记为已读')}>标记已读</button>}
      </div>)}</div>}
    </Card>
  </div>;
}
