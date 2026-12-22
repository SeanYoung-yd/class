import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { CLASSROOM_ENTRY, competencyNodePath, mobileLearningPath, parentPage } from '@/app/navigation';
import { useSession } from '@/app/session';
import { Loading, StateView, StatusTag, TaskProgressTag, cx } from '@/components/ui';
import { GraphCanvas } from '@/renderers/GraphCanvas';
import { PRODUCT, taskPointTypeLabel } from '@/data/labels';

const TITLES: Record<string, string> = { graph: '知识图谱', outline: '课程大纲', map: '学习地图' };

export function MobileLearnPage() {
  const cid = useCid(); const { view = 'graph' } = useParams(); const user = useSession((s) => s.user);
  const { pathname, search } = useLocation();
  const fromClassroom = new URLSearchParams(search).get('entry') === 'classroom';
  const back = parentPage(pathname, user?.role === 'student', search);
  const childSearch = `?mobileView=${encodeURIComponent(view)}${fromClassroom ? `&${CLASSROOM_ENTRY}` : ''}`;
  const graph = useQuery({ queryKey: ['mobile-graph', cid], queryFn: () => api.graphs.get(cid, 'G-001'), enabled: view === 'graph' });
  const tree = useQuery({ queryKey: ['competency', cid, user?.userId], queryFn: () => api.competency.tree(cid), enabled: view === 'outline' });
  const path = useQuery({ queryKey: ['mobile-path', cid, user?.studentId], queryFn: () => api.rules.learningPath(cid, user?.studentId ?? 'STU-01'), enabled: view === 'map' });
  const [selected, setSelected] = useState<string>();
  const title = TITLES[view] ?? '课程学习';
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · 我的学习 · ${PRODUCT.name}`;
    return () => { document.title = previous; };
  }, [title]);

  return <div className="mobile-learn">
    <header className="mobile-top">{back && <Link to={back} aria-label="返回课堂活动">←</Link>}<b>{title}</b><span className="caption">刑事侦查学</span></header>
    <main className="mobile-main">
      {view === 'graph' && (graph.isLoading ? <Loading /> : graph.isError || !graph.data ? <StateView kind="error" /> : <section className="mobile-card mobile-graph stack">
        <GraphCanvas nodes={graph.data.nodes} edges={graph.data.edges} form="direct" height={460} selectedId={selected} onSelect={setSelected} />
        <div className="row">
          <Link className="btn btn-sm" to={`/c/${cid}/design/graph/G-001${childSearch}`}>在工作区查看</Link>
          <p aria-live="polite">{graph.data.nodes.find((node) => node.id === selected)?.name ?? ''}</p>
        </div>
      </section>)}
      {view === 'outline' && (tree.isLoading ? <Loading /> : tree.isError || !tree.data ? <StateView kind="error" /> : <div className="stack">
        {tree.data.groups.map((group: any) => <section key={group.id} className="mobile-card stack">
          <h3>{group.name}</h3>
          {group.jobs.map((job: any) => <div className="stack" key={job.id}>
            <b>{job.name}</b>
            {job.projects.map((project: any) => <div className="stack" key={project.id}>
              <Link className="link-btn" to={competencyNodePath(cid, 'projects', project.id, childSearch)}>{project.name}</Link>
              {project.tasks.map((task: any) => <div key={task.id}>
                <Link className="link-btn" to={competencyNodePath(cid, 'tasks', task.id, childSearch)}>{task.name}</Link>
                <details><summary>查看任务点（{task.taskPoints.length}）</summary><div className="stack" style={{ gap: 4 }}>
                  {task.taskPoints.map((point: any) => <Link key={point.id} className="mobile-node" to={competencyNodePath(cid, 'taskpoints', point.id, childSearch)}><span>{point.name}</span><span className="caption">{taskPointTypeLabel(point.type)}</span></Link>)}
                </div></details>
              </div>)}
            </div>)}
          </div>)}
        </section>)}
      </div>)}
      {view === 'map' && (path.isLoading ? <Loading /> : path.isError || !path.data ? <StateView kind="error" /> : <div className="stack">
        <div className="mobile-card"><div className="between"><b>{path.data.student.name} 的学习地图</b><StatusTag status={path.data.tierLabel === '高阶拓展' ? 'in_progress' : 'not_started'} label={path.data.tierLabel} /></div><div className="caption">本档可见 {path.data.visibleTaskPointCount} 个任务点 · 课程必做完成率 {path.data.completion.rate}%</div></div>
        {path.data.taskPoints.map((tp: any) => <div key={tp.id} className="mobile-card mobile-task"><div className="between"><b>{tp.name}</b><TaskProgressTag status={tp.progress?.status} locked={tp.locked} /></div><div className="caption">{tp.typeLabel} · {tp.inTier ? '本档分层' : '非分层'}{tp.locked ? ' · 已锁定' : ''}</div><Link className="btn btn-sm" to={competencyNodePath(cid, 'taskpoints', tp.id, childSearch)}>查看任务</Link></div>)}
      </div>)}
    </main>
    <nav className="mobile-bottom" aria-label="移动端入口">
      <Link className={cx(view === 'graph' && 'active')} to={mobileLearningPath(cid, 'graph', fromClassroom)}>图谱</Link>
      <Link className={cx(view === 'outline' && 'active')} to={mobileLearningPath(cid, 'outline', fromClassroom)}>大纲</Link>
      <Link className={cx(view === 'map' && 'active')} to={mobileLearningPath(cid, 'map', fromClassroom)}>地图</Link>
      <Link to={`/c/${cid}/teaching/activities`}>课堂</Link>
      <Link to={`/c/${cid}/notifications${childSearch}`}>通知</Link>
    </nav>
  </div>;
}

function useCid() { const { cid = 'COURSE-CSI-001' } = useParams(); return cid; }
