import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/api';
import { BRAND, resolveNav, workspaces, studentWorkspaces, moduleLabel } from './navigation';
import { PRODUCT } from '@/data/labels';
import { useSession } from './session';
import { subscribe } from '@/mock/events';
import { reloadDb } from '@/mock/db';
import { cx } from '@/components/ui';
import { formatTeachingTime } from '@/domain/clock';
import type { NavModule, NavWorkspace } from './navigation';

const ROLE_LABEL: Record<string, string> = { teacher: '教师', student: '学生', course_admin: '课程管理员', maintenance: '维护人员' };

function useCid() {
  const loc = useLocation();
  return loc.pathname.match(/\/c\/([^/]+)/)?.[1] ?? 'COURSE-CSI-001';
}

export function AppShell() {
  const loc = useLocation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const user = useSession((s) => s.user);
  const logout = useSession((s) => s.logout);
  const cid = useCid();
  const resolved = useMemo(() => resolveNav(cid, loc.pathname, user?.role), [cid, loc.pathname, user?.role]);
  const fallback = useMemo(() => fallbackNav(cid, loc.pathname), [cid, loc.pathname]);
  const current = resolved.module ? resolved : fallback;
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [panelOpen, setPanelOpen] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [syncState, setSyncState] = useState('已保存');

  const overview = useQuery({ queryKey: ['course-overview', cid], queryFn: () => api.courses.overview(cid), enabled: !!user });
  const courseName = overview.data?.course?.name ?? (cid === 'COURSE-CSI-SHELL' ? '刑事侦查学（章节壳）' : '刑事侦查学');
  const counts = overview.data?.counts ?? {};
  const teachingNow = overview.data?.teachingNow;

  useEffect(() => {
    const w = current.workspace?.key ?? 'design';
    setOpenGroups((s) => ({ ...s, [w]: true }));
  }, [current.workspace?.key]);

  useEffect(() => { setMobileNavOpen(false); }, [loc.pathname]);

  useEffect(() => {
    setPanelOpen(false);
    const label = moduleLabel(loc.pathname);
    const moduleName = current.module?.name ?? (label !== '课程' ? label : '课程');
    document.title = `${moduleName} · ${current.workspace?.name ?? '课程'} · ${BRAND}`;
    const main = document.getElementById('main-content');
    if (main) main.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [loc.pathname, current.module?.name, current.workspace?.name]);

  useEffect(() => {
    const on = () => setOffline(false); const off = () => setOffline(true);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    const unsub = subscribe((e) => {
      if (e.type === 'data.reset') {
        logout();
        window.location.hash = '#/login';
        window.location.reload();
        return;
      }
      reloadDb();
      setSyncState('已保存');
      qc.invalidateQueries();
      setTimeout(() => setSyncState('已保存'), 1600);
    });
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); unsub(); };
  }, [qc]);

  const wsList = user?.role === 'student' ? studentWorkspaces(cid) : workspaces(cid).filter((w) => w.key !== 'student');
  const activePath = loc.pathname;
  const previewMode = user?.role === 'teacher' && activePath.includes('/student/');
  const breadcrumbObject = (() => {
    const segs = activePath.split('/').filter(Boolean);
    const last = segs[segs.length - 1] ?? '';
    if (current.module && last && last !== current.module.key && /^(TP|PROJ|TASK|G|DOC|LIT|CHAIN|SHEET|EXAM|PAPER|MODEL|BRD|STU|PPTX)-/.test(last)) return last;
    return null;
  })();

  function switchCourse(nextCid: string) {
    if (nextCid === cid) return;
    const key = current.module?.key;
    if (key) {
      const target = workspaces(nextCid).flatMap((w) => w.modules).find((m) => m.key === key);
      if (target) { nav(target.path); return; }
    }
    nav(`/c/${nextCid}/overview`);
  }
  function doLogout() { logout(); qc.clear(); window.location.hash = '#/login'; window.location.reload(); }

  return (
    <div className={cx('app-shell', collapsed && 'collapsed')}>
      <a className="skip-link" href="#main-content">跳到主内容</a>
      <aside className={cx('sidebar', mobileNavOpen && 'mobile-open')} aria-label="工作区导航">
        <Link className="brand" to="/courses" aria-label={`${PRODUCT.name}首页`}>
          <div className="brand-mark">EC</div>
          <div><div className="brand-name">EduCourse</div><div className="brand-sub">智课平台</div></div>
        </Link>
        <div className="sidebar-scroll">
          <nav aria-label="工作区与模块">
            {wsList.map((w) => {
              const isActive = current.workspace?.key === w.key;
              const open = openGroups[w.key] ?? isActive;
              return (
                <div key={w.key} className="nav-group">
                  <button className={cx('nav-group-btn', isActive && 'active')} aria-expanded={open} onClick={() => setOpenGroups((s) => ({ ...s, [w.key]: !open }))}>
                    <span className="nav-group-label"><span className={cx('nav-dot', w.independent && 'gold')} /><span className="nav-text">{w.name}</span>{w.independent && <span className="nav-tag">独立</span>}</span>
                    <span className="nav-caret" aria-hidden="true">{open ? '▾' : '▸'}</span>
                  </button>
                  {open && <div className="nav-modules">
                    {w.modules.map((m) => <NavLink key={m.key} to={m.path} className={({ isActive: a }) => cx('nav-module', (a || activePath.startsWith(m.path + '/')) && 'active')} end={false}>
                      <span>{m.name}</span>
                    </NavLink>)}
                  </div>}
                </div>
              );
            })}
          </nav>
        </div>
        <div className="sidebar-foot">EduCourse 智课平台<br />v2.0</div>
      </aside>
      {mobileNavOpen && <button className="sidebar-mask" aria-label="关闭导航菜单" onClick={() => setMobileNavOpen(false)} />}

      <header className="topbar">
        <div className="topbar-left">
          <button className="mobile-menu-btn" aria-label="打开导航菜单" aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen((v) => !v)}>☰</button>
          <button className="collapse-btn" aria-label={collapsed ? '展开导航' : '折叠导航'} onClick={() => setCollapsed((v) => !v)}>{collapsed ? '»' : '«'}</button>
          <select className="course-switch" aria-label="切换课程" value={cid} onChange={(e) => switchCourse(e.target.value)}>
            <option value="COURSE-CSI-001">刑事侦查学</option>
            <option value="COURSE-CSI-SHELL">刑事侦查学（章节壳）</option>
          </select>
          <nav className="breadcrumbs" aria-label="面包屑">
            <Link to={`/c/${cid}/overview`}>{courseName}</Link>
            {current.workspace && <><span className="sep">/</span><span>{current.workspace.name}</span></>}
            {current.module && <><span className="sep">/</span><Link to={current.module.path}>{current.module.name}</Link></>}
            {!current.module && <><span className="sep">/</span><span className="current">{moduleLabel(loc.pathname)}</span></>}
            {breadcrumbObject && <><span className="sep">/</span><span className="current mono">{breadcrumbObject}</span></>}
          </nav>
        </div>
        <div className="topbar-right">
          <span className="clock-badge" title="全系统统一使用教学日历时间">教学日历 {formatTeachingTime(teachingNow)}</span>
          <span className="sync-state" title="保存状态"><span className="sync-dot" />{syncState}</span>
          <button className="btn btn-sm panel-btn" aria-label="打开辅助面板" aria-expanded={panelOpen} onClick={() => setPanelOpen((v) => !v)}>辅助面板</button>
          <div className="user-chip">
            <div className="avatar" aria-hidden="true">{user?.name?.slice(0, 1) ?? '?'}</div>
            <div className="user-meta">{user?.name ?? '未登录'}<small>{ROLE_LABEL[user?.role ?? ''] ?? ''} · {user?.account}</small></div>
          </div>
          <button className="btn btn-sm" onClick={doLogout}>退出</button>
        </div>
      </header>

      {previewMode && <div className="notice warn no-print" style={{ position: 'fixed', top: 56, left: 0, right: 0, zIndex: 30, borderRadius: 0 }} role="status">教师正在以学生视角预览，预览不产生学习记录。</div>}
      {offline && <div className="notice warn no-print" style={{ position: 'fixed', top: 56, left: 0, right: 0, zIndex: 30, borderRadius: 0 }} role="status">当前网络已断开，本地页面与课程数据仍可查看；在线服务将在恢复后继续。</div>}

      <div className={cx('workarea', (!current.module || !panelOpen) && 'no-right')}>
        <div className="main-col">
          <main className="main-scroll" id="main-content" tabIndex={-1}>
            <div className="main-inner"><Outlet context={{ cid, courseName, counts }} /></div>
          </main>
          <footer className="context-footer">
            <span>{PRODUCT.name} {PRODUCT.version}</span>
            <span>教学日历 {formatTeachingTime(teachingNow)}</span>
          </footer>
        </div>
        {current.module && panelOpen && <aside className="right-panel open" aria-label="辅助面板">
          <div className="between" style={{ marginBottom: 8 }}><h3 style={{ margin: 0 }}>辅助面板</h3><button className="close-btn" aria-label="关闭辅助面板" onClick={() => setPanelOpen(false)}>×</button></div>
          <ModulePanel module={current.module} workspace={current.workspace} counts={counts} courseName={courseName} role={user?.role ?? 'teacher'} />
        </aside>}
      </div>
    </div>
  );
}

function fallbackNav(cid: string, pathname: string): { workspace: NavWorkspace | null; module: NavModule | null } {
  const label = moduleLabel(pathname);
  const mk = (key: string, name: string, path: string): NavModule => ({ key, name, path });
  if (pathname.includes('/overview')) return { workspace: { key: 'course', name: '公共', modules: [] }, module: mk('overview', '课程首页', pathname) };
  if (pathname.includes('/notifications')) return { workspace: { key: 'course', name: '公共', modules: [] }, module: mk('notifications', '通知中心', pathname) };
  if (pathname.includes('/assessment/grading')) return { workspace: { key: 'assessment', name: '考核评价', modules: [] }, module: mk('papers', '阅卷', pathname) };
  if (pathname.includes('/assessment/peer')) return { workspace: { key: 'assessment', name: '考核评价', modules: [] }, module: mk('papers', '互评', pathname) };
  if (pathname.includes('/assessment/exams')) return { workspace: { key: 'assessment', name: '考核评价', modules: [] }, module: mk('papers', '考试监控', pathname) };
  if (pathname.includes('/analytics/students')) return { workspace: { key: 'analytics', name: '学习分析', modules: [] }, module: mk('dashboard', '学生档案', pathname) };
  if (pathname.includes('/analytics/import')) return { workspace: { key: 'analytics', name: '学习分析', modules: [] }, module: mk('dashboard', '自定义维度与导入', pathname) };
  if (pathname.includes('/research/outputs')) return { workspace: { key: 'research', name: 'AI 科研助手', modules: [] }, module: mk('chains', '成果与海报', pathname) };
  if (pathname.includes('/research/jobs')) return { workspace: { key: 'research', name: 'AI 科研助手', modules: [] }, module: mk('chains', '并行任务', pathname) };
  if (pathname.includes('/student/')) return { workspace: { key: 'student', name: '我的学习', modules: [] }, module: mk('student', label, pathname) };
  if (pathname.startsWith('/admin') || pathname.startsWith('/settings') || pathname.startsWith('/demo/settings') || pathname.includes('/admin/')) return { workspace: { key: 'admin', name: '平台设置', modules: [] }, module: mk('admin', label, pathname) };
  return { workspace: null, module: null };
}

function ModulePanel({ module, workspace, counts, courseName, role }: { module: NavModule; workspace: NavWorkspace | null; counts: any; courseName: string; role: string }) {
  return <>
    <div className="rp-section">
      <h3>当前页面</h3>
      <div className="rp-stat"><span>课程</span><b>{courseName}</b></div>
      <div className="rp-stat"><span>工作区</span><b>{workspace?.name}</b></div>
      <div className="rp-stat"><span>模块</span><b>{module.name}</b></div>
    </div>
    {role === 'student' && module.key === 'dashboard' ? <div className="rp-section"><h3>模块统计</h3><p className="rp-note">学生账号不展示班级看板指标，请到“我的成绩”查看本人数据。</p></div> : <PanelStats moduleKey={module.key} counts={counts} />}
    <div className="rp-section">
      <h3>使用提示</h3>
      <p className="rp-note">数据保存在当前浏览器，退出登录不会丢失；教师修改后学生页面同步更新。</p>
    </div>
  </>;
}

function PanelStats({ moduleKey, counts }: { moduleKey: string; counts: any }) {
  const map: Record<string, [string, string][]> = {
    graph: [['知识点', counts.kps ?? 0], ['图谱节点', counts.nodes ?? 0], ['关系边', counts.edges ?? 0], ['层级', '4 层']],
    competency: [['项目', counts.projects ?? 0], ['任务', counts.tasks ?? 0], ['任务点', counts.taskPoints ?? 0], ['类型', '17 类']],
    tasks: [['门禁组', counts.groups ?? 0], ['门禁任务点', counts.gatePoints ?? 0], ['高阶分层', counts.tiers ?? 0]],
    portal: [['展板', counts.boards ?? 0], ['路径展板', counts.pathBoards ?? 0], ['自由展板', Math.max(0, (counts.boards ?? 0) - (counts.pathBoards ?? 0))]],
    kb: [['文档', '3'], ['知识切片', counts.chunks ?? 0], ['公共库', counts.public ?? 0]],
    media: [['课件', '8 页'], ['微课', '8:00'], ['视频', '4 个']],
    video: [['时长', '600 秒'], ['片段', '30–570 秒'], ['学习记录', counts.records ?? 0]],
    models: [['模型', counts.models ?? 0], ['精模型', '3'], ['热点', '8 / 模型'], ['渲染', 'WebGL']],
    attendance: [['考勤记录', '12'], ['定时策略', '600 秒'], ['随机范围', '300–900 秒']],
    practice: [['情境', '6 组'], ['评分维度', '4 × 25'], ['布展', '60 项']],
    questions: [['题库', counts.questions ?? 0], ['题型', '4 类'], ['知识点', '5']],
    papers: [['题库', counts.questions ?? 0], ['套数', '3'], ['自动题量', '按重复率推导']],
    dedup: [['作业', '3'], ['库', '5'], ['逐句高亮', '支持']],
    dashboard: [['学生', counts.students ?? 0], ['预警', counts.warnings ?? 0], ['完成记录', counts.submitted ?? 0]],
    literature: [['文献', counts.literatures ?? 0], ['讲义', '18 页'], ['图表', '18 页']]
  };
  const rows = map[moduleKey] ?? [['状态', '就绪']];
  return <div className="rp-section"><h3>模块统计</h3>{rows.map(([k, v]) => <div className="rp-stat" key={String(k)}><span>{k}</span><b>{String(v)}</b></div>)}</div>;
}
