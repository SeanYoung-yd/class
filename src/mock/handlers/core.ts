import type { Route } from '../router';
import { getDb, counts, patchItem, patchMeta, getAudit, resetAll } from '../db';
import { ok, requireSession, courseOf, paginate, MockError, requireTeacher } from './util';
import { CAPABILITY } from '@/data/capability';

const ACCOUNTS: Record<string, { password: string; role: 'teacher' | 'student'; name: string; studentId: string | null }> = {
  'T-01': { password: 'demo123', role: 'teacher', name: '张老师', studentId: null },
  'STU-01': { password: 'demo123', role: 'student', name: '陈雨', studentId: 'STU-01' },
  'STU-02': { password: 'demo123', role: 'student', name: '李明', studentId: 'STU-02' }
};
const COURSE_IDS = ['COURSE-CSI-001', 'COURSE-CSI-SHELL'];

export const coreRoutes: Route[] = [
  { method: 'POST', pattern: '/auth/login', handler: (ctx) => {
    const account = String(ctx.body?.account ?? '').trim();
    const password = String(ctx.body?.password ?? '');
    const found = ACCOUNTS[account];
    if (!found || found.password !== password) throw new MockError(401, 'AUTH_REQUIRED', '账号或密码错误，请使用登录页演示账号');
    const expiresAt = new Date(Date.now() + 8 * 3600_000).toISOString();
    const user = { userId: account, account, name: found.name, role: found.role, courseIds: COURSE_IDS, studentId: found.studentId, expiresAt };
    return ok(user);
  }},
  { method: 'GET', pattern: '/auth/me', handler: (ctx) => ok(requireSession(ctx)) },
  { method: 'POST', pattern: '/auth/logout', handler: () => ok({ ok: true }) },
  { method: 'GET', pattern: '/auth/sso/start', handler: () => ok({ mode: 'mock', authorizeUrl: null, notice: 'SSO 为本地 Mock，未接入真实 IdP' }) },
  { method: 'GET', pattern: '/auth/sso/callback', handler: () => ok({ mode: 'mock', mapped: false, notice: 'SSO 回调占位；未执行真实联调' }) },
  { method: 'GET', pattern: '/courses', handler: (ctx) => {
    const s = requireSession(ctx); const db = getDb();
    return ok(db.courses.filter((c) => s.courseIds.includes(c.id)).map((c) => ({ ...c, role: s.role, capability: CAPABILITY })));
  }},
  { method: 'GET', pattern: '/courses/:cid/context', handler: (ctx) => {
    const { db, cid, course, session } = courseOf(ctx);
    const module = String(ctx.query.module ?? '课程首页');
    return ok({ courseId: cid, courseName: course.name, workspace: String(ctx.query.workspace ?? '公共'), module, role: session.role, version: 1, demoAttribute: module === '学情看板' ? 'non_demo' : 'demo', stats: counts(), course });
  }},
  { method: 'GET', pattern: '/courses/:cid/nav', handler: (ctx) => {
    const { db, cid, course } = courseOf(ctx);
    return ok({
      course, courseId: cid,
      workspaces: [
        { key: 'design', name: '课程设计', modules: [
          { key: 'graph', name: '知识图谱', path: `/c/${cid}/design/graph`, demo: true },
          { key: 'competency', name: '岗位能力图谱', path: `/c/${cid}/design/competency`, demo: true },
          { key: 'tasks', name: '任务与闯关', path: `/c/${cid}/design/tasks`, demo: true },
          { key: 'portal', name: '课程门户与展厅', path: `/c/${cid}/design/portal`, demo: true }
        ]},
        { key: 'content', name: '内容资源', modules: [
          { key: 'kb', name: '课程知识库', path: `/c/${cid}/content/kb`, demo: true },
          { key: 'media', name: '富媒体课程制作', path: `/c/${cid}/content/media`, demo: true },
          { key: 'video', name: '视频任务点', path: `/c/${cid}/content/media/video/TP-001`, demo: true },
          { key: 'models', name: '3D 模型与热点', path: `/c/${cid}/content/models`, demo: true }
        ]},
        { key: 'teaching', name: '教学运行', modules: [
          { key: 'attendance', name: '课堂与考勤', path: `/c/${cid}/teaching/attendance`, demo: true },
          { key: 'practice', name: 'AI 实践空间', path: `/c/${cid}/teaching/practice`, demo: true }
        ]},
        { key: 'assessment', name: '考核评价', modules: [
          { key: 'questions', name: '题库', path: `/c/${cid}/assessment/questions`, demo: true },
          { key: 'papers', name: '组卷与阅卷', path: `/c/${cid}/assessment/papers`, demo: true },
          { key: 'dedup', name: '作业智能查重', path: `/c/${cid}/assessment/dedup`, demo: true }
        ]},
        { key: 'analytics', name: '学习分析', modules: [
          { key: 'dashboard', name: '学情看板', path: `/c/${cid}/analytics/dashboard`, demo: false, nonDemo: true }
        ]},
        { key: 'research', name: 'AI 科研助手', modules: [
          { key: 'literature', name: '文献阅读', path: `/c/${cid}/research/literature`, demo: true },
          { key: 'chains', name: '知识星链与文献管理', path: `/c/${cid}/research/chains`, demo: true }
        ]}
      ],
      capability: CAPABILITY,
      counts: counts(),
      pending: { notices: db.notifications.filter((n) => !n.read).length }
    });
  }},
  { method: 'GET', pattern: '/courses/:cid/overview', handler: (ctx) => {
    const { db, cid, course, session } = courseOf(ctx);
    const emptyCounts = { kps: 0, nodes: 0, edges: 0, projects: 0, tasks: 0, taskPoints: 0, gatePoints: 0, groups: 0, tiers: 0, chunks: 0, public: db.publicItems.length, models: 0, assets: 0, questions: 0, students: 0, warnings: 0, literatures: 0, chains: 0, boards: 0, pathBoards: 0, records: 0, scores: 0, seeds: 0, submitted: 0 };
    return ok({
      course,
      counts: course.shell ? emptyCounts : counts(),
      capability: CAPABILITY,
      role: session.role,
      lastUpdated: db.meta.demoNow,
      links: course.shell ? [] : [
        { name: '知识图谱', path: `#/c/${cid}/design/graph`, stat: `${counts().nodes} 节点` },
        { name: '岗位能力图谱', path: `#/c/${cid}/design/competency`, stat: '3/9/27' },
        { name: '任务与闯关', path: `#/c/${cid}/design/tasks`, stat: '3 组 · 12 门禁点' },
        { name: '课程门户与展厅', path: `#/c/${cid}/design/portal`, stat: '40 展板' },
        { name: '课程知识库', path: `#/c/${cid}/content/kb`, stat: '56 切片' },
        { name: '富媒体课程制作', path: `#/c/${cid}/content/media`, stat: '8 页演示' },
        { name: '课堂与考勤', path: `#/c/${cid}/teaching/attendance`, stat: '12 条抓拍' },
        { name: 'AI 实践空间', path: `#/c/${cid}/teaching/practice`, stat: '6 组对话' },
        { name: '组卷与阅卷', path: `#/c/${cid}/assessment/papers`, stat: '200 题库' },
        { name: '学情看板（非演示）', path: `#/c/${cid}/analytics/dashboard`, stat: '40 人 · 2 预警', nonDemo: true },
        { name: '文献阅读', path: `#/c/${cid}/research/literature`, stat: '2 篇' },
        { name: '知识星链', path: `#/c/${cid}/research/chains`, stat: '4 条链' }
      ],
      notifications: db.notifications.filter((n) => n.courseId === cid && (session.role === 'teacher' || n.userId === session.studentId)).slice(0, 5)
    });
  }},
  { method: 'GET', pattern: '/courses/:cid/notifications', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const items = db.notifications.filter((n) => n.courseId === cid && (session.role === 'teacher' || n.userId === session.studentId));
    return ok(paginate(items, ctx.query));
  }},
  { method: 'POST', pattern: '/courses/:cid/notifications/:nid/read', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const n = db.notifications.find((x) => x.id === ctx.params.nid && x.courseId === cid);
    if (!n) throw new MockError(404, 'NOT_FOUND', '通知不存在');
    patchItem('notifications', n.id, { read: true }, { actor: ctx.session?.userId ?? 'unknown', action: '通知已读', detail: n.title });
    return ok({ ...n, read: true });
  }},
  { method: 'GET', pattern: '/admin/demo/status', handler: (ctx) => { requireTeacher(ctx); const db = getDb(); return ok({ counts: counts(), seedVersion: db.meta.seedVersion, schemaVersion: db.meta.schemaVersion, demoNow: db.meta.demoNow, memoryOnly: false, audit: getAudit().slice(0, 20) }); }},
  { method: 'POST', pattern: '/admin/demo/reset', handler: (ctx) => {
    const s = requireTeacher(ctx);
    const db = resetAll();
    patchMeta({ lastResetAt: new Date().toISOString(), lastResetBy: s.userId });
    return ok({ ok: true, counts: counts(), seedVersion: db.meta.seedVersion, requireRelogin: true });
  }},
  { method: 'GET', pattern: '/health', handler: () => ok({ status: 'ok', mode: 'mock', time: new Date().toISOString(), checks: { localStorage: typeof localStorage !== 'undefined', canvas2d: true, webgl: 'not_required' } }) }
];
