import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/api';
import { httpMode } from '@/api/client';
import { BRAND, resolveNav, workspaces, studentWorkspaces, moduleLabel, parentPage } from './navigation';
import { PRODUCT } from '@/data/labels';
import { useSession } from './session';
import { currentCourseId } from './courseScope';
import { subscribe } from '@/mock/events';
import { reloadDb } from '@/mock/db';
import { cx, Loading } from '@/components/ui';
import { formatTeachingTime } from '@/domain/clock';
import type { NavModule, NavWorkspace } from './navigation';
import type { SetPageParent } from './usePageParent';
import type { MouseEvent } from 'react';

const ROLE_LABEL: Record<string, string> = { teacher: '教师', student: '学生', course_admin: '课程管理员', maintenance: '维护人员' };

export function AppShell() {
  const loc = useLocation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const user = useSession((s) => s.user);
  const logout = useSession((s) => s.logout);
  const cid = loc.pathname.match(/\/c\/([^/]+)/)?.[1] ?? currentCourseId(user) ?? 'COURSE-CSI-001';
  const resolved = useMemo(() => resolveNav(cid, loc.pathname, user?.role), [cid, loc.pathname, user?.role]);
  const fallback = useMemo(() => fallbackNav(cid, loc.pathname), [cid, loc.pathname]);
  const current = resolved.module ? resolved : fallback;
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [panelOpen, setPanelOpen] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [pageParent, setParent] = useState<{ key: string; path: string }>();
  const setPageParent = useCallback<SetPageParent>((path) => {
    const key = loc.key;
    setParent((current) => path ? { key, path } : current?.key === key ? undefined : current);
  }, [loc.key]);
  const navToggle = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLElement>(null);
  const drawerClose = useRef<HTMLButtonElement>(null);
  const mainContent = useRef<HTMLElement>(null);
  const closeDrawer = useCallback(() => {
    setMobileNavOpen(false);
    navToggle.current?.focus({ preventScroll: true });
  }, []);

  const courses = useQuery({ queryKey: ['courses'], queryFn: api.courses.list, enabled: !!user });
  const overview = useQuery({ queryKey: ['course-overview', cid], queryFn: () => api.courses.overview(cid), enabled: !!user, refetchInterval: httpMode === 'http' ? 5000 : false });
  const courseName = overview.data?.course?.name ?? (cid === 'COURSE-CSI-SHELL' ? '侦查程序与证据' : '刑事侦查学');
  const counts = overview.data?.counts ?? {};
  const teachingNow = overview.data?.teachingNow;
  const unreadCount = overview.data?.unreadCount ?? 0;

  useEffect(() => {
    const defaultGroup = user?.role === 'student' ? 'student' : 'design';
    const w = current.workspace?.key === 'course' ? defaultGroup : current.workspace?.key ?? defaultGroup;
    setOpenGroups((s) => ({ ...s, [w]: true }));
  }, [current.workspace?.key, user?.role]);

  useEffect(() => { setMobileNavOpen(false); }, [loc.pathname]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    drawerClose.current?.focus({ preventScroll: true });
    const compact = window.matchMedia('(max-width: 1023px)');
    function handleResize(event: MediaQueryListEvent) {
      if (!event.matches) {
        setMobileNavOpen(false);
        mainContent.current?.focus({ preventScroll: true });
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeDrawer();
      }
      if (event.key !== 'Tab') return;
      const controls = drawer.current?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)');
      if (!controls?.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      const focused = document.activeElement;
      if (!drawer.current?.contains(focused) || focused === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
    compact.addEventListener('change', handleResize);
    document.addEventListener('keydown', handleKey);
    return () => {
      compact.removeEventListener('change', handleResize);
      document.removeEventListener('keydown', handleKey);
    };
  }, [mobileNavOpen, closeDrawer]);

  useEffect(() => {
    setPanelOpen(false);
    const label = moduleLabel(loc.pathname);
    const moduleName = current.module?.name ?? (label !== '课程' ? label : '课程');
    document.title = `${moduleName} · ${BRAND}`;
    mainContent.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [loc.pathname, current.module?.name, current.workspace?.name]);

  useEffect(() => {
    const on = () => setOffline(false); const off = () => setOffline(true);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    const unsub = subscribe(() => {
      reloadDb();
      qc.invalidateQueries();
    });
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); unsub(); };
  }, [qc]);

  const wsList = user?.role === 'student' ? studentWorkspaces(cid) : workspaces(cid).filter((w) => w.key !== 'student');
  const activePath = loc.pathname;
  const parentPath = pageParent?.key === loc.key ? pageParent.path : parentPage(activePath, user?.role === 'student', loc.search);
  const previewMode = user?.role === 'teacher' && activePath.includes('/student/');

  function handleNavLink(event: MouseEvent<HTMLAnchorElement>) {
    if (mobileNavOpen && event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      setMobileNavOpen(false);
      mainContent.current?.focus({ preventScroll: true });
    }
  }

  function switchCourse(nextCid: string) {
    if (nextCid === cid) return;
    const key = current.module?.key;
    if (key) {
      const target = workspaces(nextCid).flatMap((w) => w.modules).find((m) => m.key === key);
      if (target) { nav(target.path); return; }
    }
    nav(`/c/${nextCid}/overview`);
  }
  async function doLogout() {
    await api.auth.logout().catch(() => undefined);
    logout();
    qc.clear();
    nav('/login', { replace: true });
  }

  return (
    <div className={cx('app-shell', collapsed && 'collapsed')}>
      <a className="skip-link" href="#main-content" onClick={(event) => { event.preventDefault(); mainContent.current?.focus(); }}>跳到主内容</a>
      <aside ref={drawer} id="course-navigation" className={cx('sidebar', mobileNavOpen && 'mobile-open')} aria-label="工作区导航" role={mobileNavOpen ? 'dialog' : undefined} aria-modal={mobileNavOpen || undefined}>
        <Link className="brand" to="/courses" aria-label={`${PRODUCT.name}首页`} onClick={handleNavLink}>
          <div className="brand-mark">EC</div>
          <div><div className="brand-name">{PRODUCT.name}</div><div className="brand-sub">{PRODUCT.mark}</div></div>
        </Link>
        {mobileNavOpen && <button type="button" ref={drawerClose} className="sidebar-close" aria-label="关闭导航菜单" onClick={closeDrawer}>×</button>}
        <div className="sidebar-scroll">
          <nav aria-label="工作区与模块">
            <NavLink className={({ isActive }) => cx('nav-module', 'sidebar-home', isActive && 'active')} to={`/c/${cid}/overview`} end onClick={handleNavLink}>
              {user?.role === 'student' ? '学习首页' : '课程首页'}
            </NavLink>
            {wsList.map((w) => {
              const isActive = current.workspace?.key === w.key;
              const open = openGroups[w.key] ?? isActive;
              const compact = collapsed && !mobileNavOpen;
              return (
                <div key={w.key} className="nav-group">
                  <button type="button" className={cx('nav-group-btn', isActive && 'active')} aria-expanded={!compact && open} onClick={() => {
                    if (compact) setCollapsed(false);
                    setOpenGroups((s) => ({ ...s, [w.key]: compact || !open }));
                  }}>
                    <span className="nav-group-label"><span className="nav-text">{w.name}</span></span>
                    <span className={cx('nav-caret', open && 'expanded')} aria-hidden="true" />
                  </button>
                  {open && <div className="nav-modules">
                    {w.modules.map((m) => <NavLink key={m.key} to={m.path} className={({ isActive: a }) => cx('nav-module', (a || activePath.startsWith(m.path + '/')) && 'active')} end={false} onClick={handleNavLink}>
                      <span>{m.name}</span>
                    </NavLink>)}
                  </div>}
                </div>
              );
            })}
            {user?.role !== 'student' && <NavLink className={({ isActive }) => cx('nav-module settings-link', isActive && 'active')} to="/settings" onClick={handleNavLink}>平台设置</NavLink>}
          </nav>
        </div>
      </aside>
      {mobileNavOpen && <button className="sidebar-mask" aria-hidden="true" tabIndex={-1} onClick={closeDrawer} />}

      <header className="topbar">
        <div className="topbar-left">
          <button type="button" ref={navToggle} className="mobile-menu-btn" aria-label="打开导航菜单" aria-controls="course-navigation" aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen(true)}><span aria-hidden="true" className="menu-icon" /></button>
          <button type="button" className="collapse-btn" aria-label={collapsed ? '展开导航' : '折叠导航'} title={collapsed ? '展开导航' : '折叠导航'} onClick={() => setCollapsed((v) => !v)}><span aria-hidden="true">{collapsed ? '»' : '«'}</span></button>
          <Link className="topbar-product" to="/courses">{PRODUCT.name}</Link>
          <select className="course-switch" aria-label="切换课程" value={cid} onChange={(e) => switchCourse(e.target.value)}>
            {(courses.data ?? [overview.data?.course]).filter(Boolean).map((course: { id: string; name: string }) => <option key={course.id} value={course.id}>{course.name}</option>)}
          </select>
          <nav className="breadcrumbs" aria-label="面包屑">
            {current.workspace && current.workspace.key !== 'course' && <><span className="breadcrumb-group">{current.workspace.name}</span><span className="sep" aria-hidden="true">/</span></>}
            <span className="current" aria-current="page">{activePath === current.module?.path ? current.module.name : moduleLabel(activePath) === '课程' ? current.module?.name ?? '课程首页' : moduleLabel(activePath)}</span>
          </nav>
        </div>
        <div className="topbar-right">
          <span className="topbar-product-mark">{PRODUCT.mark}</span>
          <span className="clock-badge" title="全系统统一使用教学日历时间">教学日历 {formatTeachingTime(teachingNow)}</span>
          <button className="btn btn-sm panel-btn" aria-label="打开辅助面板" aria-expanded={panelOpen} onClick={() => setPanelOpen((v) => !v)}>辅助面板</button>
          <div className="user-chip">
            <div className="avatar" aria-hidden="true">{user?.name?.slice(0, 1) ?? '?'}</div>
            <div className="user-meta">{user?.name ?? '未登录'}<small>{ROLE_LABEL[user?.role ?? ''] ?? ''} · {user?.account}</small></div>
          </div>
          <Link className="btn btn-sm topbar-notices" to={`/c/${cid}/notifications`} aria-label={unreadCount ? `通知，${unreadCount} 条未读` : '通知'}>通知{unreadCount > 0 && <span className="notice-count">{unreadCount}</span>}</Link>
          <button className="btn btn-sm" onClick={doLogout}>退出</button>
        </div>
      </header>

      <div className={cx('workarea', (!current.module || !panelOpen) && 'no-right')}>
        <div className="main-col">
          <main ref={mainContent} className="main-scroll" id="main-content" tabIndex={-1}>
            <div className="main-inner">
              {parentPath && <Link className="btn btn-sm btn-ghost page-back no-print" to={parentPath}><span aria-hidden="true">←</span> 返回上一级</Link>}
              {(previewMode || offline) && <div className="shell-notices no-print">
                {previewMode && <div className="notice warn" role="status">教师正在以学生视角预览，预览不产生学习记录。</div>}
                {offline && <div className="notice warn" role="status">当前网络已断开，本地页面与课程数据仍可查看；在线服务将在恢复后继续。</div>}
              </div>}
              <Suspense fallback={<Loading />}>
                <Outlet context={{ cid, courseName, counts, setPageParent }} />
              </Suspense>
            </div>
          </main>
          <footer className="context-footer">
            <span>{PRODUCT.name} {PRODUCT.version}</span>
          </footer>
        </div>
        {current.module && panelOpen && <aside className="right-panel open" aria-label="辅助面板">
          <div className="between" style={{ marginBottom: 8 }}><h3 style={{ margin: 0 }}>辅助面板</h3><button className="close-btn" aria-label="关闭辅助面板" onClick={() => setPanelOpen(false)}>×</button></div>
          <p>课程：{courseName}<br />工作区：{current.workspace?.name}<br />页面：{current.module.name}</p>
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
  if (pathname.includes('/research/outputs')) return { workspace: { key: 'research', name: '学习分析', modules: [] }, module: mk('chains', '成果与海报', pathname) };
  if (pathname.includes('/research/jobs')) return { workspace: { key: 'research', name: '学习分析', modules: [] }, module: mk('chains', '并行任务', pathname) };
  if (pathname.includes('/student/')) return { workspace: { key: 'student', name: '我的学习', modules: [] }, module: mk('student', label, pathname) };
  if (pathname.startsWith('/admin') || pathname.startsWith('/settings') || pathname.startsWith('/demo/settings') || pathname.includes('/admin/')) return { workspace: { key: 'admin', name: '平台设置', modules: [] }, module: mk('admin', label, pathname) };
  return { workspace: null, module: null };
}
