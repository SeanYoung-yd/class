import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PRODUCT, businessValueLabel } from '@/data/labels';
import { PageHeader, Card, StatCard, StateView, Loading, InfoNote } from '@/components/ui';
import { fmtDate } from '../common';

export function CoursesPage() {
  const user = useSession((s) => s.user);
  const q = useQuery({ queryKey: ['courses'], queryFn: () => api.courses.list() });
  return <div>
    <PageHeader eyebrow="我的课程" title="课程列表" sub="主课《刑事侦查学》贯通课程建设、内容资源、教学运行、考核评价与学习分析；章节壳仅用于知识框架同步。" />
    {q.isLoading ? <Loading /> : q.isError ? <StateView kind="error" actions={<button className="btn" onClick={() => q.refetch()}>重试</button>} /> : (
      <div className="grid grid-2">
        {q.data?.map((c) => <article className="card" key={c.id} style={{ overflow: 'hidden' }}>
          <div style={{ height: 8, background: c.shell ? '#9AA4B2' : 'var(--color-primary)' }} />
          <div className="card-body">
            <div className="between"><span className="tag blue">{c.shell ? '章节壳' : '主课'}</span><span className="caption">{c.term}</span></div>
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
            {c.shell && <div className="caption" style={{ marginTop: 8 }}>该课程只保留章节与知识框架，不承载教学运行数据。</div>}
          </div>
        </article>)}
      </div>
    )}
    <div style={{ marginTop: 16 }}><InfoNote>当前登录：{user?.name}（{user?.role === 'teacher' ? '教师' : '学生'}）。学生账号只看到本人学习数据；教师预览学生视角不产生学习记录。</InfoNote></div>
  </div>;
}

export function OverviewPage() {
  const { cid = 'COURSE-CSI-001' } = useParams();
  const q = useQuery({ queryKey: ['course-overview', cid], queryFn: () => api.courses.overview(cid) });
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
      <Card title="工作区入口" meta={d.course.shell ? '章节壳不承载功能模块' : '五个工作区与 AI 科研助手独立入口'}>
        {d.links.length === 0 ? <StateView kind="empty" title="章节壳无教学模块" description="该课程仅用于跨课程知识框架同步。" /> : <div className="grid grid-2" style={{ gap: 8 }}>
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
            <div className="rp-stat"><span>微课</span><b>8 分钟</b></div>
            <div className="rp-stat"><span>课程简介</span><b>当前 {d.portal?.introLength ?? 0} 字</b></div>
          </div>
        </Card>
        <Card title="最近通知" actions={<Link className="link-btn" to={`/c/${cid}/notifications`}>全部通知</Link>}>
          {d.notifications.length === 0 ? <StateView kind="empty" title="暂无通知" /> : <div className="stack" style={{ gap: 8 }}>{d.notifications.slice(0, 3).map((n: any) => <div key={n.id} className="between" style={{ borderBottom: '1px solid #EDF1F5', paddingBottom: 6 }}><div><b style={{ fontSize: 14 }}>{n.title}</b><div className="caption">{n.body}</div></div><span className="caption">{fmtDate(n.at)}</span></div>)}</div>}
        </Card>
      </div>
    </div>
    <div style={{ marginTop: 16 }}><InfoNote>建议从“课程设计 → 知识图谱”开始，按工作区顺序完成建课、教学、考核与分析。</InfoNote></div>
  </div>;
}

export function NotificationsPage() {
  const { cid = 'COURSE-CSI-001' } = useParams();
  const q = useQuery({ queryKey: ['notifications', cid], queryFn: () => api.notifications.list(cid, { pageSize: 50 }) });
  const user = useSession((s) => s.user);
  return <div>
    <PageHeader eyebrow="公共" title="通知中心" sub="督学通知与课程更新；学生仅见本人通知。" />
    <Card title="通知列表" meta={`当前账号：${user?.name} · ${q.data?.total ?? 0} 条`}>
      {q.isLoading ? <Loading /> : q.isError ? <StateView kind="error" /> : q.data?.items.length === 0 ? <StateView kind="empty" title="暂无通知" description="预警通知下发后会出现在这里。" /> : <div className="stack">{q.data?.items.map((n) => <div key={n.id} style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: 12, background: n.read ? '#fff' : '#F8FBFF' }}>
        <div className="between"><b>{n.title}</b><span className="caption">{fmtDate(n.at)} · {n.read ? '已读' : '未读'}</span></div>
        <p className="muted" style={{ marginTop: 4 }}>{n.body}</p>
        {!n.read && <button className="btn btn-sm" style={{ marginTop: 8 }} onClick={async () => { await api.notifications.read(cid, n.id); q.refetch(); }}>标记已读</button>}
      </div>)}</div>}
    </Card>
  </div>;
}
