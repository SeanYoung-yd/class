import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { PageRequestError } from '@/components/PageRequestError';
import { useSession } from '@/app/session';
import { PageHeader, Card, StatCard, StateView, Loading, Field, Progress } from '@/components/ui';
import { fmtDate, useAsyncAction } from '../common';
import { httpMode, request } from '@/api/client';
import { CourseEntryCapture } from '@/features/attendance/CourseEntryCapture';
import './CoursesPages.css';

type CourseLink = { name: string; path: string; stat: string };

export function CoursesPage() {
  const q = useQuery({ queryKey: ['courses'], queryFn: () => api.courses.list() });
  const student = useSession((state) => state.user?.role === 'student');
  return <div>
    <PageHeader title="我的课程" />
    {q.isLoading ? <Loading /> : q.isError ? <StateView kind="error" actions={<button className="btn" onClick={() => q.refetch()}>重试</button>} /> : !q.data?.length ? <StateView title="暂无课程" /> : (
      <div className="courses-directory-grid">
        {q.data.map((c) => <article className="card courses-directory-card" key={c.id}>
          <div className="courses-directory-heading">
            <span>{c.college} · {c.term}</span>
            <h2>{c.name}</h2>
          </div>
          <div className="courses-directory-body">
            <p>{c.description}</p>
            <div className="courses-directory-id"><span>课程编号</span><span className="mono">{c.id}</span></div>
            <nav className="btn-row" aria-label={`${c.name}入口`}>
              <Link className="btn btn-primary" to={`/c/${c.id}/overview`} state={student ? { captureAttendance: true } : undefined}>进入课程</Link>
              {!c.shell && <Link className="btn" to={`/c/${c.id}/design/graph`}>知识图谱</Link>}
              <Link className="btn" to={`/c/${c.id}/design/portal`}>课程门户</Link>
            </nav>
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
  if (user?.role === 'student') return <StudentOverview key={cid} cid={cid} sid={user.studentId!} />;
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <PageRequestError query={q} back={<Link className="btn" to="/courses">返回课程列表</Link>} />;
  const d = q.data;
  const links: CourseLink[] = d.links;
  const graphLink = links.find((link) => link.path.endsWith('/design/graph'));
  const workspaces = links.filter((link) => link !== graphLink);
  return <div className="course-home">
    <header className="course-home-hero">
      <div className="course-home-intro">
        <div className="course-home-context">{d.course.college} · {d.course.term}</div>
        <h1>{d.course.name}</h1>
        <div className="course-home-meta"><span className="mono">{d.course.id}</span></div>
      </div>
    </header>
    {d.course.description && <details className="card course-home-description">
      <summary>课程简介</summary>
      <p>{d.course.description}</p>
    </details>}
    <div className="course-home-counts" aria-label="课程统计">
      <StatCard label="知识点" value={d.counts.kps} unit="个" accent />
      <StatCard label="任务点" value={d.counts.taskPoints} unit="个" note={`${d.counts.projects} 个项目 · ${d.counts.tasks} 项任务`} />
      <StatCard label="题库" value={d.counts.questions} unit="题" />
      <StatCard label="学生" value={d.counts.students} unit="人" note={`${d.counts.warnings} 条预警`} />
    </div>
    {graphLink && <Card title="知识图谱" className="course-home-graph-card" actions={<Link className="btn btn-primary" to={graphLink.path.replace(/^#/, '')}>打开图谱</Link>}>
      <p>{d.counts.nodes ? `${d.counts.nodes} 个节点（含课程、章、节） · ${d.counts.edges} 条基础关系` : `${d.counts.kps} 个知识点可供检索`}</p>
    </Card>}
    <div className="course-home-columns">
      <Card title="课程工作区">
        {workspaces.length === 0 ? <StateView kind="empty" title="暂无课程资源" description="可从主课程的知识图谱工作台同步知识点。" /> : <nav className="course-home-modules" aria-label="课程工作区">
          {workspaces.map((link) => <Link key={link.path} to={link.path.replace(/^#/, '')} className="course-home-module">
            <span><strong>{link.name}</strong><small>{link.stat}</small></span><span aria-hidden="true">›</span>
          </Link>)}
        </nav>}
      </Card>
      <div className="course-home-aside">
        <Card title="最近通知" actions={<Link className="link-btn" to={`/c/${cid}/notifications`}>全部通知</Link>}>
          {d.notifications.length === 0 ? <StateView kind="empty" title="暂无通知" /> : <ul className="course-home-list">{d.notifications.slice(0, 3).map((notice: { id: string; title: string; body: string; at: string }) =>
            <li key={notice.id} className="course-home-notice"><strong>{notice.title}</strong><span className="caption">{fmtDate(notice.at)}</span><p>{notice.body}</p></li>
          )}</ul>}
        </Card>
        <Card title="资源概况">
          <dl className="course-home-details">
            <div><dt>门禁组</dt><dd>{d.counts.groups} 个</dd></div>
            <div><dt>知识切片</dt><dd>{d.counts.chunks} 个</dd></div>
            <div><dt>公共素材</dt><dd>{d.counts.assets} 项</dd></div>
            <div><dt>公共知识库</dt><dd>{d.counts.publicKnowledge} 条</dd></div>
            <div><dt>展板</dt><dd>{d.counts.boards} 块</dd></div>
          </dl>
        </Card>
      </div>
    </div>
  </div>;
}

function StudentOverview({ cid, sid }: { cid: string; sid: string }) {
  const { state } = useLocation();
  const course = useQuery({ queryKey: ['course-overview', cid], queryFn: () => api.courses.overview(cid) });
  const path = useQuery({ queryKey: ['learning-path', cid, sid], queryFn: () => api.rules.learningPath(cid, sid) });
  const notifications = useQuery({ queryKey: ['notifications', cid, sid], queryFn: () => api.notifications.list(cid), refetchInterval: httpMode === 'http' ? 5000 : false });
  const media = useQuery({ queryKey: ['published-media', cid, sid], queryFn: () => api.media.docs(cid) });
  if (course.isLoading || path.isLoading) return <Loading />;
  if (!course.data || !path.data) return <PageRequestError query={!course.data ? course : path} back={<Link className="btn" to="/courses">返回课程列表</Link>} />;
  const base = `/c/${cid}`;
  const available = path.data.taskPoints.filter((task: any) => !task.elective);
  const { done, total, rate } = path.data.completion;
  const todo = available.filter((task: any) => !task.locked && task.progress?.status !== 'completed').slice(0, 5);
  const newest = notifications.data?.items.slice(0, 4) ?? [];
  return <div className="course-home">
    <header className="course-home-hero">
      <div className="course-home-intro">
        <div className="course-home-context">{path.data.student.name} · {path.data.tierLabel}</div>
        <h1>学习首页</h1>
        <p>{course.data.course.name} · {course.data.course.term}</p>
        <div className="btn-row course-home-hero-actions">
          <Link className="btn course-home-primary" to={`${base}/student/tasks`}>继续学习</Link>
          <Link className="btn course-home-secondary" to={`/m/c/${cid}/graph`}>查看知识图谱</Link>
          <CourseEntryCapture cid={cid} autoOpen={state?.captureAttendance === true} />
        </div>
      </div>
      <section className="course-home-graph course-home-progress" aria-labelledby="student-progress">
        <h2 id="student-progress">学习进度</h2>
        <p><strong>{rate}%</strong></p>
        <Progress value={rate} label={`已完成 ${done} 个 · 课程必做 ${total} 个`} />
        <Link className="course-home-detail-link" to={`${base}/student/grades`}>我的成绩 <span aria-hidden="true">›</span></Link>
      </section>
    </header>
    <div className="course-home-columns">
      <Card title="待办任务" actions={<Link className="link-btn" to={`${base}/student/tasks`}>全部任务</Link>}>
        {todo.length ? <ul className="course-home-list course-home-tasks">{todo.map((task: { id: string; name: string }) => <li key={task.id}>
          <Link to={`${base}/design/competency/taskpoints/${task.id}`}><strong>{task.name}</strong><span aria-hidden="true">›</span></Link>
        </li>)}</ul> : <StateView title="当前没有待办任务" description="" />}
        <nav className="btn-row course-home-task-actions" aria-label="其他学习活动">
          <Link className="btn" to={`${base}/student/exams`}>我的考试</Link>
          <Link className="btn" to={`${base}/design/graph/G-001/problem`}>问题图谱</Link>
        </nav>
      </Card>
      <div className="course-home-aside">
        <Card title="通知" actions={<Link className="link-btn" to={`${base}/notifications`}>查看全部</Link>}>
          {newest.length ? <ul className="course-home-list course-home-student-notices">{newest.map((notice) => <li key={notice.id}><strong>{notice.title}</strong><span className={notice.read ? 'tag' : 'tag blue'}>{notice.read ? '已读' : '未读'}</span></li>)}</ul> : <StateView title="暂无通知" description="" />}
        </Card>
        <Card title="课程资源" actions={<Link className="link-btn" to={`${base}/student/recommendations`}>资源推荐</Link>}>
          {media.data?.length ? <ul className="course-home-list course-home-tasks">{media.data.slice(0, 4).map((doc) => <li key={doc.id}>
            <Link to={`${base}/content/media/docs/${doc.id}`}>{doc.name}<span aria-hidden="true">›</span></Link>
          </li>)}</ul> : <StateView title="暂无已发布内容" description="" />}
        </Card>
      </div>
    </div>
  </div>;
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
  const [submitted, setSubmitted] = useState(false);
  const { run, busy } = useAsyncAction();
  const names = new Map(roster.data?.roster.map((student) => [student.id, student.name]));
  const unread = q.data?.unreadCount ?? 0;
  return <div>
    <PageHeader title="通知中心" />
    {teacher && <Card title="发送通知" className="notice-compose">
      <form className="stack" noValidate onSubmit={async (event) => {
        event.preventDefault();
        setSubmitted(true);
        if (!title.trim() || !body.trim() || !recipients.length) return;
        const sent = await run(() => request('POST', `/courses/${cid}/notifications`, { title, body, studentIds: recipients }), '通知已发送');
        if (sent) { setTitle(''); setBody(''); setRecipients([]); setSubmitted(false); }
      }}>
        <fieldset aria-describedby={submitted && !recipients.length ? 'notice-recipient-error' : undefined}><legend>接收学生 <span className="field-required" aria-hidden="true">*</span></legend><div className="row">{roster.data?.roster.map((student) => <label key={student.id} className="check"><input type="checkbox" name="studentIds" value={student.id} checked={recipients.includes(student.id)} onChange={(event) =>
          setRecipients((selected) => event.target.checked ? [...selected, student.id] : selected.filter((id) => id !== student.id))} />{student.name}</label>)}
          <button type="button" className="link-btn" onClick={() => setRecipients(roster.data?.roster.filter((student) => student.completionRate < 60).map((student) => student.id) ?? [])}>选中进度低于 60% 的学生</button>
        </div>{submitted && !recipients.length && <div className="field-error" id="notice-recipient-error" role="alert">请选择至少一名接收学生</div>}</fieldset>
        <Field label="标题" error={submitted && !title.trim() ? '请输入通知标题' : undefined}><input className="input" name="title" value={title} placeholder="输入通知标题，如 第三章学习提醒" required maxLength={100} onChange={(event) => setTitle(event.target.value)} /></Field>
        <Field label="内容" error={submitted && !body.trim() ? '请输入通知内容' : undefined}><textarea className="textarea" name="body" value={body} placeholder="填写通知内容，如 请于周五前完成第三章测验" required maxLength={2000} onChange={(event) => setBody(event.target.value)} /></Field>
        <button className="btn btn-primary" type="submit" disabled={busy}>发送通知</button>
      </form>
    </Card>}
    <Card title="通知列表" meta={`${q.data?.total ?? 0} 条 · 未读 ${unread} 条`}>
      {q.isLoading ? <Loading /> : q.isError ? <StateView kind="error" /> : q.data?.items.length === 0 ? <StateView kind="empty" title="暂无通知" description="预警通知下发后会出现在这里。" /> : <div className="stack">{q.data?.items.map((n) => <div key={n.id} style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: 12, background: n.read ? '#fff' : '#F8FBFF' }}>
        <div className="between"><b>{n.title}</b><span className="caption">{teacher && names.has(n.userId) ? `${names.get(n.userId)} · ` : ''}{fmtDate(n.at)} · {n.read ? '已读' : '未读'}</span></div>
        <p className="muted" style={{ marginTop: 4 }}>{n.body}</p>
        {!n.read && n.userId === user?.userId && <button className="btn btn-sm" style={{ marginTop: 8 }} onClick={() => run(() => api.notifications.read(cid, n.id), '已标记为已读')}>标记已读</button>}
      </div>)}</div>}
    </Card>
  </div>;
}
