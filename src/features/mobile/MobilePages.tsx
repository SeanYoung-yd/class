import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { Loading, StateView, StatusTag, cx } from '@/components/ui';
import { GraphCanvas } from '@/renderers/GraphCanvas';
import { PRODUCT, taskPointTypeLabel } from '@/data/labels';

const TITLES: Record<string, string> = { graph: '知识图谱', outline: '课程大纲', map: '学习地图' };

export function MobileLearnPage() {
  const cid = useCid(); const { view = 'graph' } = useParams(); const user = useSession((s) => s.user);
  const graph = useQuery({ queryKey: ['mobile-graph', cid], queryFn: () => api.graphs.get(cid, 'G-001'), enabled: view === 'graph' });
  const tree = useQuery({ queryKey: ['mobile-tree', cid], queryFn: () => api.competency.tree(cid), enabled: view !== 'graph' });
  const path = useQuery({ queryKey: ['mobile-path', cid, user?.studentId], queryFn: () => api.rules.learningPath(cid, user?.studentId ?? 'STU-01'), enabled: view === 'map' });
  const [selected, setSelected] = useState<string>();
  const title = TITLES[view] ?? '课程学习';
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · 我的学习 · ${PRODUCT.name}`;
    return () => { document.title = previous; };
  }, [title]);

  return <div className="mobile-learn">
    <header className="mobile-top"><Link to={`/c/${cid}/overview`} aria-label="返回课程">←</Link><b>{title}</b><span className="caption">刑事侦查学</span></header>
    <main className="mobile-main">
      {view === 'graph' && (graph.isLoading ? <Loading /> : graph.isError || !graph.data ? <StateView kind="error" /> : <section className="mobile-card mobile-graph stack">
        <GraphCanvas nodes={graph.data.nodes} edges={graph.data.edges} form="direct" height={460} selectedId={selected} onSelect={setSelected} />
        <div className="row">
          <Link className="btn btn-sm" to={`/c/${cid}/design/graph/G-001`}>在工作区查看</Link>
          <p aria-live="polite">{graph.data.nodes.find((node) => node.id === selected)?.name ?? ''}</p>
        </div>
      </section>)}
      {view === 'outline' && (tree.isLoading ? <Loading /> : tree.isError || !tree.data ? <StateView kind="error" /> : <div className="stack">
        {tree.data.groups.map((g: any) => <section key={g.id} className="mobile-card"><h3>{g.name}</h3>{g.jobs.map((job: any) => <div key={job.id}>{job.projects.map((p: any) => <div key={p.id} style={{ marginTop: 8 }}><b>{p.name}</b>{p.tasks.map((t: any) => <details key={t.id}><summary>{t.name}</summary><div className="stack" style={{ gap: 4 }}>{t.taskPoints.map((tp: any) => <Link key={tp.id} className="mobile-node" to={`/c/${cid}/design/competency/taskpoints/${tp.id}`}><span>{tp.name}</span><span className="caption">{taskPointTypeLabel(tp.type)}</span></Link>)}</div></details>)}</div>)}</div>)}</section>)}
      </div>)}
      {view === 'map' && (path.isLoading ? <Loading /> : path.isError || !path.data ? <StateView kind="error" /> : <div className="stack">
        <div className="mobile-card"><div className="between"><b>{path.data.student.name} 的学习地图</b><StatusTag status={path.data.tierLabel === '高阶拓展' ? 'in_progress' : 'not_started'} label={path.data.tierLabel} /></div><div className="caption">本档可见 {path.data.visibleTaskPointCount} 个任务点；课程必做完成率 {path.data.student.completionRate}%。</div></div>
        {path.data.taskPoints.map((tp: any) => <div key={tp.id} className="mobile-card mobile-task"><div className="between"><b>{tp.name}</b><StatusTag status={tp.progress?.status ?? (tp.locked ? 'locked' : 'not_started')} /></div><div className="caption">{tp.typeLabel} · {tp.inTier ? '本档分层' : '非分层'}{tp.locked ? ' · 已锁定' : ''}</div><Link className="btn btn-sm" to={`/c/${cid}/design/competency/taskpoints/${tp.id}`}>查看任务</Link></div>)}
      </div>)}
    </main>
    <nav className="mobile-bottom" aria-label="移动端入口">
      <Link className={cx(view === 'graph' && 'active')} to={`/m/c/${cid}/graph`}>图谱</Link>
      <Link className={cx(view === 'outline' && 'active')} to={`/m/c/${cid}/outline`}>大纲</Link>
      <Link className={cx(view === 'map' && 'active')} to={`/m/c/${cid}/map`}>地图</Link>
      <Link to={`/c/${cid}/teaching/activities`}>课堂</Link>
      <Link to={`/c/${cid}/notifications`}>通知</Link>
    </nav>
  </div>;
}

function useCid() { const { cid = 'COURSE-CSI-001' } = useParams(); return cid; }
