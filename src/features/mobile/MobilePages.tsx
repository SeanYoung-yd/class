import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { Loading, StateView, StatusTag, cx, useToast } from '@/components/ui';
import { PRODUCT, taskPointTypeLabel } from '@/data/labels';

const TITLES: Record<string, string> = { graph: '知识图谱', outline: '课程大纲', map: '学习地图' };

export function MobileLearnPage() {
  const cid = useCid(); const { view = 'graph' } = useParams(); const user = useSession((s) => s.user);
  const graph = useQuery({ queryKey: ['mobile-graph', cid], queryFn: () => api.graphs.get(cid, 'G-001'), enabled: view === 'graph' });
  const tree = useQuery({ queryKey: ['mobile-tree', cid], queryFn: () => api.competency.tree(cid), enabled: view !== 'graph' });
  const path = useQuery({ queryKey: ['mobile-path', cid, user?.studentId], queryFn: () => api.rules.learningPath(cid, user?.studentId ?? 'STU-01'), enabled: view === 'map' });
  const { run, busy } = useAsyncActionMobile();
  const { push } = useToast();
  const [answerOpen, setAnswerOpen] = useState(false);
  const title = TITLES[view] ?? '课程学习';
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · 我的学习 · ${PRODUCT.name}`;
    return () => { document.title = previous; };
  }, [title]);

  async function checkIn() {
    const r = await run(() => api.attendance.enter(cid), '已记录签到');
    if (r) push('success', '签到成功，已写入课堂考勤');
  }
  return <div className="mobile-learn">
    <header className="mobile-top"><Link to={`/c/${cid}/overview`} aria-label="返回课程">←</Link><b>{title}</b><span className="caption">刑事侦查学</span></header>
    <main className="mobile-main">
      {view === 'graph' && (graph.isLoading ? <Loading /> : graph.isError || !graph.data ? <StateView kind="error" /> : <div className="stack">
        <div className="mobile-card"><div className="between"><b>知识图谱</b><span className="tag">{graph.data.nodes.length} 节点</span></div><div className="caption" style={{ marginTop: 4 }}>只读浏览；可点击节点查看名称与层级。</div></div>
        {[0, 1, 2, 3].map((level) => <section key={level} className="mobile-card"><h3>{level === 0 ? '根节点' : level === 1 ? '章' : level === 2 ? '节' : '知识点'}</h3>
          <div className="mobile-node-list">{(graph.data.nodes as any[]).filter((n) => n.level === level).map((n) => <div key={n.id} className="mobile-node"><span>{n.name}</span><span className="caption">{n.id}</span></div>)}</div>
        </section>)}
      </div>)}
      {view === 'outline' && (tree.isLoading ? <Loading /> : tree.isError || !tree.data ? <StateView kind="error" /> : <div className="stack">
        {tree.data.groups.map((g: any) => <section key={g.id} className="mobile-card"><h3>{g.name}</h3>{g.jobs.map((job: any) => <div key={job.id}>{job.projects.map((p: any) => <div key={p.id} style={{ marginTop: 8 }}><b>{p.name}</b>{p.tasks.map((t: any) => <details key={t.id}><summary>{t.name}</summary><div className="stack" style={{ gap: 4 }}>{t.taskPoints.map((tp: any) => <Link key={tp.id} className="mobile-node" to={`/c/${cid}/design/competency/taskpoints/${tp.id}`}><span>{tp.name}</span><span className="caption">{taskPointTypeLabel(tp.type)}</span></Link>)}</div></details>)}</div>)}</div>)}</section>)}
      </div>)}
      {view === 'map' && (path.isLoading ? <Loading /> : path.isError || !path.data ? <StateView kind="error" /> : <div className="stack">
        <div className="mobile-card"><div className="between"><b>{path.data.student.name} 的学习地图</b><StatusTag status={path.data.tierLabel === '高阶拓展' ? 'in_progress' : 'not_started'} label={path.data.tierLabel} /></div><div className="caption">本档可见 {path.data.visibleTaskPointCount} 个任务点；课程必做完成率 {path.data.student.completionRate}%。</div></div>
        {path.data.taskPoints.map((tp: any) => <div key={tp.id} className="mobile-card mobile-task"><div className="between"><b>{tp.name}</b><StatusTag status={tp.progress?.status ?? (tp.locked ? 'failed' : 'not_started')} /></div><div className="caption">{tp.typeLabel} · {tp.inTier ? '本档分层' : '非分层'}{tp.locked ? ' · 未通过' : ''}</div><Link className="btn btn-sm" to={`/c/${cid}/design/competency/taskpoints/${tp.id}`}>查看任务</Link></div>)}
      </div>)}
    </main>
    <nav className="mobile-bottom" aria-label="移动端入口">
      <Link className={cx(view === 'graph' && 'active')} to={`/m/c/${cid}/graph`}>图谱</Link>
      <Link className={cx(view === 'outline' && 'active')} to={`/m/c/${cid}/outline`}>大纲</Link>
      <Link className={cx(view === 'map' && 'active')} to={`/m/c/${cid}/map`}>地图</Link>
      <button disabled={busy} onClick={checkIn}>签到</button>
      <button onClick={() => setAnswerOpen(true)}>抢答</button>
    </nav>
    {answerOpen && <div className="mobile-sheet" role="dialog" aria-label="抢答">
      <b>课堂抢答</b>
      <div className="caption" style={{ marginTop: 6 }}>抢答活动由教师发起；当前没有进行中的抢答，请留意课堂通知。</div>
      <button className="btn btn-primary" style={{ marginTop: 10 }} onClick={() => setAnswerOpen(false)}>知道了</button>
    </div>}
  </div>;
}

function useCid() { const { cid = 'COURSE-CSI-001' } = useParams(); return cid; }

function useAsyncActionMobile() {
  const [busy, setBusy] = useState(false);
  const run = async <T,>(fn: () => Promise<T>, success: string) => {
    setBusy(true);
    try { const r = await fn(); void success; return r; }
    catch (e: any) { return null; }
    finally { setBusy(false); }
  };
  return { run, busy };
}
