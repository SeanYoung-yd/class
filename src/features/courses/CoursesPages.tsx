import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { CAPABILITY } from '@/data/capability';
import { PageHeader, Card, StatCard, StateView, Loading, DemoBadge, NonDemoTag, InfoNote, cx } from '@/components/ui';
import { fmtDate } from '../common';

export function CoursesPage() {
  const user = useSession((s) => s.user);
  const q = useQuery({ queryKey: ['courses'], queryFn: () => api.courses.list() });
  return <div>
    <PageHeader eyebrow="我的课程" title="课程列表" sub={`${CAPABILITY.label}。演示主课《刑事侦查学》贯通六个环节；课程壳用于条件性跨课程同步。`} actions={<><DemoBadge type="演示数据" /><Link className="btn" to="/demo/settings">演示设置</Link></>} />
    {q.isLoading ? <Loading /> : q.isError ? <StateView kind="error" actions={<button className="btn" onClick={() => q.refetch()}>重试</button>} /> : (
      <div className="grid grid-2">
        {q.data?.map((c) => <article className="card" key={c.id} style={{ overflow: 'hidden' }}>
          <div style={{ height: 8, background: c.shell ? '#8DA7C3' : 'linear-gradient(90deg,#1B4F8A,#2A67A8 60%,#C9A227)' }} />
          <div className="card-body">
            <div className="between"><span className="tag blue">{c.shell ? '章节壳 · 条件项' : '主课'}</span><span className="caption">{c.term}</span></div>
            <h2 style={{ marginTop: 10 }}>{c.name}</h2>
            <p className="muted" style={{ marginTop: 6, minHeight: 42, fontSize: 12.5 }}>{c.description}</p>
            <dl className="grid grid-3" style={{ marginTop: 12, gap: 8 }}>
              <div><dt className="caption">课程编号</dt><dd className="mono" style={{ margin: 0 }}>{c.id}</dd></div>
              <div><dt className="caption">学院</dt><dd style={{ margin: 0 }}>{c.college}</dd></div>
              <div><dt className="caption">状态</dt><dd style={{ margin: 0 }}>{c.status}</dd></div>
            </dl>
            <div className="btn-row" style={{ marginTop: 16 }}>
              <Link className="btn btn-primary" to={`/c/${c.id}/overview`}>进入课程</Link>
              {!c.shell && <Link className="btn" to={`/c/${c.id}/design/graph`}>知识图谱</Link>}
              <Link className="btn" to={`/c/${c.id}/design/portal`}>课程门户</Link>
            </div>
            {c.shell && <div className="caption" style={{ marginTop: 8 }}>AC-09 条件项；Q-02 未确认前不计入通过率</div>}
          </div>
        </article>)}
      </div>
    )}
    <div style={{ marginTop: 16 }}><InfoNote tone="warn">当前登录：{user?.name}（{user?.role === 'teacher' ? '教师' : '学生'}）。学生账号只看到本人学习数据；教师预览学生态不产生记录。演示账号仅 3 个，无课程管理员账号（Q-FE-08 默认）。</InfoNote></div>
  </div>;
}

export function OverviewPage() {
  const { cid = 'COURSE-CSI-001' } = useParams();
  const q = useQuery({ queryKey: ['course-overview', cid], queryFn: () => api.courses.overview(cid) });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" actions={<button className="btn" onClick={() => q.refetch()}>重试</button>} />;
  const d = q.data;
  return <div>
    <PageHeader eyebrow={`${d.course.college} · ${d.course.term}`} title={d.course.name} id={d.course.id} sub={d.course.description} actions={<><span className="tag green">{d.course.status}</span><DemoBadge type="演示数据" /></>} />
    <div className="grid grid-4" style={{ marginBottom: 16 }}>
      <StatCard label="知识点 / 图谱" value={d.counts.kps} unit="个" note={`${d.counts.nodes} 节点 · ${d.counts.edges} 关系 · 8 形态`} accent />
      <StatCard label="岗位任务点" value={d.counts.taskPoints} unit="个" note={`${d.counts.projects} 项目 · ${d.counts.tasks} 任务 · 4 类型`} />
      <StatCard label="题库 / 学生" value={d.counts.questions} unit="题" note={`${d.counts.students} 名学生 · ${d.counts.warnings} 名预警`} />
      <StatCard label="公共库 / 模型 / 素材" value={d.counts.public} unit="条" note={`${d.counts.models} 模型 · ${d.counts.assets} 素材`} />
    </div>
    <div className="grid grid-2" style={{ alignItems: 'start' }}>
      <Card title="六环节入口" meta={d.course.shell ? "章节壳仅含章节结构；不承载演示模块与内容数据" : "14 项现场演示 + 学情看板 1 项非演示；相邻模块切换 ≤2 次点击"}>
        {d.links.length === 0 ? <StateView kind="empty" title="章节壳无演示模块" description="该课程仅用于跨课程同步目标（AC-09 条件项）。" /> : <div className="grid grid-2" style={{ gap: 8 }}>
          {d.links.map((l: any) => <Link key={l.path} to={l.path.replace(/^#/, '')} className="card" style={{ padding: '10px 12px', boxShadow: 'none', display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 12.5 }}>{l.name}{l.nonDemo && <span style={{ marginLeft: 6 }}><NonDemoTag /></span>}</span><span className="caption">{l.stat}</span>
          </Link>)}
        </div>}
      </Card>
      <div className="stack">
        <Card title="演示基线与边界" meta="Mock 数据可一键重置">
          <div className="grid grid-2" style={{ gap: 8 }}>
            <div className="rp-stat"><span>现场演示能力</span><b>{CAPABILITY.demo} 项</b></div>
            <div className="rp-stat"><span>非演示能力</span><b>学情看板 1 项</b></div>
            <div className="rp-stat"><span>评分构成</span><b>3 + 6 + 7 = 16 分</b></div>
            <div className="rp-stat"><span>主线时长</span><b>≤ 25:00</b></div>
            <div className="rp-stat"><span>展板</span><b>目标 40 / 路径 4</b></div>
            <div className="rp-stat"><span>微课</span><b>目标 8:00 · 未校验</b></div>
          </div>
          <div style={{ marginTop: 10 }}><InfoNote tone="warn">视频规格、微课、40 块展板与 5 门对标为条件项；未取得真实素材/证据时不写“已通过”。</InfoNote></div>
        </Card>
        <Card title="最近通知" actions={<Link className="link-btn" to={`/c/${cid}/notifications`}>全部通知</Link>}>
          {d.notifications.length === 0 ? <StateView kind="empty" title="暂无通知" /> : <div className="stack" style={{ gap: 8 }}>{d.notifications.slice(0, 3).map((n: any) => <div key={n.id} className="between" style={{ borderBottom: '1px solid #EDF1F5', paddingBottom: 6 }}><div><b style={{ fontSize: 12.5 }}>{n.title}</b><div className="caption">{n.body}</div></div><span className="caption">{fmtDate(n.at)}</span></div>)}</div>}
        </Card>
      </div>
    </div>
    <div style={{ marginTop: 16 }}><InfoNote>演示建议：从左侧“课程设计 → 知识图谱”开始；每条路径均为真实页面操作，数据贯通同一稳定 ID。</InfoNote></div>
  </div>;
}

export function NotificationsPage() {
  const { cid = 'COURSE-CSI-001' } = useParams();
  const q = useQuery({ queryKey: ['notifications', cid], queryFn: () => api.notifications.list(cid, { pageSize: 50 }) });
  const user = useSession((s) => s.user);
  return <div>
    <PageHeader eyebrow="公共" title="通知中心" sub="督学通知与课程更新；学生仅见本人通知。通知已读状态写入本地 Mock 数据。" actions={<DemoBadge type="站内信 · 演示" />} />
    <Card title="通知列表" meta={`当前账号：${user?.name} · ${q.data?.total ?? 0} 条`}>
      {q.isLoading ? <Loading /> : q.isError ? <StateView kind="error" /> : q.data?.items.length === 0 ? <StateView kind="empty" title="暂无通知" description="预警通知下发后会出现在这里。" /> : <div className="stack">{q.data?.items.map((n) => <div key={n.id} style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: 12, background: n.read ? '#fff' : '#F8FBFF' }}>
        <div className="between"><b>{n.title}</b><span className="caption">{fmtDate(n.at)} · {n.read ? '已读' : '未读'}</span></div>
        <p className="muted" style={{ marginTop: 4, fontSize: 12.5 }}>{n.body}</p>
        {!n.read && <button className="btn btn-sm" style={{ marginTop: 8 }} onClick={async () => { await api.notifications.read(cid, n.id); q.refetch(); }}>标记已读</button>}
      </div>)}</div>}
    </Card>
  </div>;
}
