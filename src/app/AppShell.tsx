import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/api';
import { BRAND } from './navigation';
import { resolveNav, workspaces, moduleLabel } from './navigation';
import { useSession } from './session';
import { CAPABILITY } from '@/data/capability';
import { subscribe } from '@/mock/events';
import { reloadDb } from '@/mock/db';
import { cx, DemoBadge, NonDemoTag } from '@/components/ui';
import type { NavModule, NavWorkspace } from './navigation';

const ROLE_LABEL: Record<string, string> = { teacher: '教师', student: '学生', course_admin: '课程管理员', maintenance: '维护' };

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
  const resolved = useMemo(() => resolveNav(cid, loc.pathname), [cid, loc.pathname]);
  const fallback = useMemo(() => fallbackNav(cid, loc.pathname), [cid, loc.pathname]);
  const current = resolved.module ? resolved : fallback;
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [panelOpen, setPanelOpen] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [syncState, setSyncState] = useState('本地同步');

  const overview = useQuery({ queryKey: ['course-overview', cid], queryFn: () => api.courses.overview(cid), enabled: !!user });
  const courseName = overview.data?.course?.name ?? (cid === 'COURSE-CSI-SHELL' ? '刑事侦查学（章节壳）' : '刑事侦查学');
  const counts = overview.data?.counts ?? {};

  useEffect(() => {
    const w = current.workspace?.key ?? 'design';
    setOpenGroups((s) => ({ ...s, [w]: true }));
  }, [current.workspace?.key]);

  useEffect(() => { setMobileNavOpen(false); }, [loc.pathname]);

  useEffect(() => {
    setPanelOpen(false);
    const label = moduleLabel(loc.pathname);
    const moduleName = label !== '课程' ? label : (current.module?.name ?? '课程');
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
      setSyncState('已同步');
      qc.invalidateQueries();
      setTimeout(() => setSyncState('本地同步'), 1800);
    });
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); unsub(); };
  }, [qc]);

  const wsList = (() => {
    let list = workspaces(cid);
    if (user?.role !== 'student') list = list.filter((w) => w.key !== 'student');
    if (user?.role === 'student') {
      const allowed: Record<string, string[]> = { design: ['graph', 'competency', 'portal'], content: ['models'], teaching: ['attendance', 'practice'], assessment: ['peer'], student: ['student-tasks', 'student-grades', 'student-practice', 'student-exams'] };
      list = list.map((w) => ({ ...w, modules: w.modules.filter((m) => (allowed[w.key] ?? []).includes(m.key)) })).filter((w) => w.modules.length);
      list = [...list.filter((w) => w.key === 'student'), ...list.filter((w) => w.key !== 'student')];
    }
    return list;
  })();
  const activePath = loc.pathname;
  const previewMode = user?.role === 'teacher' && activePath.includes('/student/');
  const breadcrumbObject = (() => {
    const segs = activePath.split('/').filter(Boolean);
    const last = segs[segs.length - 1] ?? '';
    if (current.module && last && last !== current.module.key && !/^\d+$/.test(last)) {
      if (/^(TP|PROJ|TASK|G|DOC|LIT|CHAIN|SHEET|EXAM|PAPER|MODEL|BRD|STU|FLOW)-/.test(last) || last.length > 8) return last;
    }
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
        <div className="brand">
          <div className="brand-mark">EC</div>
          <div><div className="brand-name">EduCourse</div><div className="brand-sub">智课平台 · 演示系统</div></div>
        </div>
        <div className="sidebar-scroll">
          <nav aria-label="五工作区与 AI 科研助手">
            {wsList.map((w) => {
              const isActive = current.workspace?.key === w.key;
              const open = openGroups[w.key] ?? isActive;
              return (
                <div key={w.key} className="nav-group">
                  <button className={cx('nav-group-btn', isActive && 'active')} aria-expanded={open} onClick={() => setOpenGroups((s) => ({ ...s, [w.key]: !open }))}>
                    <span className="nav-group-label"><span className={cx('nav-dot', w.independent && 'gold')} style={w.independent ? { background: '#C9A227' } : undefined} /><span className="nav-text">{w.name}</span>{w.independent && <span className="nav-tag">独立</span>}</span>
                    <span className="nav-caret" aria-hidden="true">{open ? '▾' : '▸'}</span>
                  </button>
                  {open && <div className="nav-modules">
                    {w.modules.map((m) => <NavLink key={m.key} to={m.path} className={({ isActive: a }) => cx('nav-module', (a || activePath.startsWith(m.path + '/')) && 'active')} end={false}>
                      <span>{m.name}</span>{m.nonDemo ? <span className="nav-tag">非演示</span> : null}
                    </NavLink>)}
                  </div>}
                </div>
              );
            })}
          </nav>
          <div style={{ marginTop: 14, padding: '0 8px' }}>
            <div className="rp-note" style={{ color: '#8DA7C3', fontSize: 10.5 }}>{CAPABILITY.demo} 项现场演示 + 学情看板 1 项非演示</div>
          </div>
        </div>
        <div className="sidebar-foot">EduCourse 智课平台<br />演示数据 · 本地 Mock · 非生产环境</div>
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
          <span className="sync-state" title="本地 Mock 数据通过 BroadcastChannel 同步"><span className="sync-dot" />{syncState}</span>
          <button className="btn btn-sm" aria-label="打开辅助面板" onClick={() => setPanelOpen((v) => !v)}>辅助面板</button>
          <div className="user-chip">
            <div className="avatar" aria-hidden="true">{user?.name?.slice(0, 1) ?? '?'}</div>
            <div className="user-meta">{user?.name ?? '未登录'}<small>{ROLE_LABEL[user?.role ?? ''] ?? ''} · {user?.account}</small></div>
          </div>
          <button className="btn btn-sm" onClick={doLogout}>退出</button>
        </div>
      </header>

      {previewMode && <div className="notice warn no-print" style={{ position: 'fixed', top: 56, left: 0, right: 0, zIndex: 30, borderRadius: 0 }} role="status">预览（不产生记录）：教师正在查看学生学习态；所有写接口将拒绝并标注 PREVIEW_READONLY。</div>}
      {offline && <div className="notice warn no-print" style={{ position: 'fixed', top: 56, left: 0, right: 0, zIndex: 30, borderRadius: 0 }} role="status">离线模式：本地页面与 Mock 数据继续可用；外部 AI/检索/SSO 将降级并标注。</div>}

      <div className={cx('workarea', !current.module && 'no-right')}>
        <div className="main-col">
          <main className="main-scroll" id="main-content" tabIndex={-1}>
            <div className="main-inner"><Outlet context={{ cid, courseName, counts }} /></div>
          </main>
          <footer className="context-footer">
            <span>当前课程 · {courseName} · {current.workspace?.name ?? '公共'} · {current.module?.name ?? moduleLabel(loc.pathname)}</span>
            <span>14 项现场演示 + 学情看板 1 项非演示 · Mock 数据</span>
          </footer>
        </div>
        {current.module && <aside className={cx('right-panel', panelOpen && 'open')} aria-label="辅助面板">
          <ModulePanel module={current.module} workspace={current.workspace} counts={counts} courseName={courseName} role={user?.role ?? 'teacher'} />
        </aside>}
      </div>
    </div>
  );
}

function fallbackNav(cid: string, pathname: string): { workspace: NavWorkspace | null; module: NavModule | null } {
  const label = moduleLabel(pathname);
  const mk = (key: string, name: string, path: string): NavModule => ({ key, name, path, demo: true });
  if (pathname.includes('/overview')) return { workspace: { key: 'course', name: '公共', modules: [] }, module: mk('overview', '课程首页', pathname) };
  if (pathname.includes('/notifications')) return { workspace: { key: 'course', name: '公共', modules: [] }, module: mk('notifications', '通知中心', pathname) };
  if (pathname.includes('/assessment/grading')) return { workspace: { key: 'assessment', name: '考核评价', modules: [] }, module: mk('papers', '阅卷', pathname) };
  if (pathname.includes('/assessment/peer')) return { workspace: { key: 'assessment', name: '考核评价', modules: [] }, module: mk('papers', '互评', pathname) };
  if (pathname.includes('/assessment/exams')) return { workspace: { key: 'assessment', name: '考核评价', modules: [] }, module: mk('papers', '考试监控', pathname) };
  if (pathname.includes('/analytics/students')) return { workspace: { key: 'analytics', name: '学习分析', modules: [] }, module: mk('dashboard', '学生档案', pathname) };
  if (pathname.includes('/analytics/import')) return { workspace: { key: 'analytics', name: '学习分析', modules: [] }, module: mk('dashboard', '自定义维度/导入', pathname) };
  if (pathname.includes('/research/outputs')) return { workspace: { key: 'research', name: 'AI 科研助手', modules: [] }, module: mk('chains', '成果与海报', pathname) };
  if (pathname.includes('/research/jobs')) return { workspace: { key: 'research', name: 'AI 科研助手', modules: [] }, module: mk('chains', '并行任务', pathname) };
  if (pathname.includes('/student/')) return { workspace: { key: 'student', name: '学生端', modules: [] }, module: mk('student', label, pathname) };
  if (pathname.startsWith('/admin') || pathname.startsWith('/demo') || pathname.includes('/admin/')) return { workspace: { key: 'admin', name: '后台', modules: [] }, module: mk('admin', label, pathname) };
  return { workspace: null, module: null };
}

function ModulePanel({ module, workspace, counts, courseName, role }: { module: NavModule; workspace: NavWorkspace | null; counts: any; courseName: string; role: string }) {
  return <>
    <div className="rp-section">
      <h3>当前上下文</h3>
      <div className="rp-stat"><span>课程</span><b>{courseName}</b></div>
      <div className="rp-stat"><span>工作区</span><b>{workspace?.name}</b></div>
      <div className="rp-stat"><span>模块</span><b>{module.name}</b></div>
      {module.nonDemo ? <div style={{ marginTop: 6 }}><NonDemoTag /></div> : <div style={{ marginTop: 6 }}><DemoBadge type="● 现场演示" /></div>}
    </div>
    {role === 'student' && module.key === 'dashboard' ? <div className="rp-section"><h3>模块统计</h3><p className="rp-note">学生账号不展示班级看板指标；请使用“学生端 → 我的成绩”查看本人数据。</p></div> : <PanelStats moduleKey={module.key} counts={counts} />}
    <div className="rp-section">
      <h3>口径与状态</h3>
      <p className="rp-note">数据来自浏览器内 Mock 层；页面标识“演示数据/等效呈现/未校验”处不代表真实采集或生产指标。</p>
      <p className="rp-note" style={{ marginTop: 6 }}>状态：本地同步可用；无外链/CDN；刷新与 Hash 深链可用。</p>
    </div>
  </>;
}

function PanelStats({ moduleKey, counts }: { moduleKey: string; counts: any }) {
  const map: Record<string, [string, string][]> = {
    graph: [['知识点', counts.kps ?? 64], ['图谱节点', counts.nodes ?? 82], ['关系边', counts.edges ?? 93], ['最大层级', '3（含根 4 层）'], ['形态', '8 种']],
    competency: [['项目', counts.projects ?? 3], ['任务', counts.tasks ?? 9], ['任务点', counts.taskPoints ?? 27], ['类型', 'video/doc/quiz/homework']],
    tasks: [['分组', '3'], ['配置门禁点', '12'], ['生效门禁点', '按选学动态'], ['分层', '2 套'], ['初始完成', '2/4']],
    portal: [['展板', counts.boards ?? 40], ['路径展板', '4'], ['自由展板', '36'], ['简介', '约 300 字']],
    kb: [['文档', '3'], ['切片', counts.chunks ?? 56], ['问答', '6 组带引用'], ['公共库', counts.public ?? 520]],
    media: [['幻灯片', '8 页'], ['微课', '8:00 目标'], ['视频', '3 / 10 分钟'], ['测验块', '1']],
    video: [['时长', '600 秒'], ['片段', '30–570 秒'], ['历史记录', '12'], ['历史成绩', '8']],
    models: [['模型库', counts.models ?? 120], ['精模型', '3'], ['热点', '8 / 模型'], ['渲染', '2.5D 等效']],
    attendance: [['历史抓拍', '12'], ['定时策略', '600 秒'], ['随机范围', '300–900 秒'], ['失败策略', '2 种']],
    practice: [['情境对话', '6 组'], ['评分维度', '4 × 25'], ['布展', '60 项'], ['素材库', counts.assets ?? 520]],
    questions: [['题库', counts.questions ?? 200], ['知识点', '5'], ['题型', '3'], ['单选/多选/判断', '100/50/50']],
    papers: [['套数', '3'], ['题量', '20'], ['20% 差异', '4/16/32'], ['不可达', '1%/2%/3%']],
    dedup: [['作业', '3'], ['库', '5'], ['逐句高亮', '支持'], ['无命中', '0.0%']],
    dashboard: [['学生', counts.students ?? 40], ['预警', '2'], ['平均分', '76.4'], ['完成率', '78.5%'], ['标注', '非演示']],
    literature: [['文献', '2'], ['中文/英文', '18 / 16 页'], ['词云', '3 类'], ['AI 标识', '有']],
    chains: [['星链', '4'], ['团队/个人', '2 / 2'], ['加入方式', '4'], ['成果', '3']]
  };
  const rows = map[moduleKey] ?? [['状态', '就绪']];
  return <div className="rp-section"><h3>模块统计</h3>{rows.map(([k, v]) => <div className="rp-stat" key={String(k)}><span>{k}</span><b>{String(v)}</b></div>)}</div>;
}
