import type { Route } from '../router';
import { getDb, counts, patchItem, patchMeta, getAudit, resetLearningData } from '../db';
import { ok, requireSession, courseOf, paginate, MockError, requireTeacher } from './util';
import { CAPABILITY } from '@/data/capability';
import { courseCounts } from '../selectors/roster';
import { portalView } from '../selectors/portal';

const ACCOUNTS: Record<string, { password: string; role: 'teacher' | 'student'; name: string; studentId: string | null }> = {
  'T-01': { password: 'edu2026', role: 'teacher', name: '张老师', studentId: null },
  'STU-01': { password: 'edu2026', role: 'student', name: '陈雨', studentId: 'STU-01' },
  'STU-02': { password: 'edu2026', role: 'student', name: '李明', studentId: 'STU-02' }
};
const COURSE_IDS = ['COURSE-CSI-001', 'COURSE-CSI-SHELL'];
const challenges = new Map<string, { answer: string; expiresAt: number }>();

export const coreRoutes: Route[] = [
  { method: 'GET', pattern: '/auth/captcha', handler: () => {
    const now = Date.now();
    for (const [id, challenge] of challenges) if (challenge.expiresAt <= now) challenges.delete(id);
    if (challenges.size >= 32) challenges.delete(challenges.keys().next().value!);
    const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16).padStart(8, '0')).join('');
    const random = crypto.getRandomValues(new Uint8Array(2));
    const first = random[0] % 9 + 1;
    const second = random[1] % 9 + 1;
    challenges.set(id, { answer: String(first + second), expiresAt: now + 180_000 });
    return ok({ id, prompt: `${first} + ${second} = ?` });
  }},
  { method: 'POST', pattern: '/auth/login', handler: (ctx) => {
    const captcha = ctx.body?.captcha;
    const challenge = challenges.get(captcha?.id);
    if (challenge) challenges.delete(captcha.id);
    if (!challenge || challenge.expiresAt <= Date.now() || challenge.answer !== String(captcha?.answer ?? '').trim()) {
      throw new MockError(422, 'VALIDATION_FAILED', '验证码错误或已过期，请重新输入');
    }
    const account = String(ctx.body?.account ?? '').trim();
    const password = String(ctx.body?.password ?? '');
    const found = ACCOUNTS[account];
    if (!found || found.password !== password) throw new MockError(401, 'AUTH_REQUIRED', '账号或密码错误');
    const expiresAt = new Date(Date.now() + 8 * 3600_000).toISOString();
    const user = { userId: account, account, name: found.name, role: found.role, courseIds: found.role === 'student' ? COURSE_IDS.slice(0, 1) : COURSE_IDS, studentId: found.studentId, expiresAt };
    return ok(user);
  }},
  { method: 'GET', pattern: '/auth/me', handler: (ctx) => ok(requireSession(ctx)) },
  { method: 'POST', pattern: '/auth/logout', handler: () => ok({ ok: true }) },
  { method: 'POST', pattern: '/auth/maintenance', handler: (ctx) => {
    const user = requireTeacher(ctx);
    return ok({ ...user, role: ctx.body?.enabled === true ? 'maintenance' : 'teacher' });
  }},
  { method: 'GET', pattern: '/auth/sso/start', handler: () => ok({ mode: 'local', authorizeUrl: null, notice: '统一身份认证尚未接入，可使用本地账号登录' }) },
  { method: 'GET', pattern: '/auth/sso/callback', handler: () => ok({ mode: 'local', mapped: false, notice: '统一身份认证回调未启用，请使用本地账号' }) },
  { method: 'GET', pattern: '/courses', handler: (ctx) => {
    const s = requireSession(ctx); const db = getDb();
    return ok(db.courses.filter((c) => s.courseIds.includes(c.id)).map((c) => ({ ...c, role: s.role, capability: CAPABILITY })));
  }},
  { method: 'GET', pattern: '/courses/:cid/context', handler: (ctx) => {
    const { db, cid, course, session } = courseOf(ctx);
    const module = String(ctx.query.module ?? '课程首页');
    return ok({ courseId: cid, courseName: course.name, workspace: String(ctx.query.workspace ?? '公共'), module, role: session.role, version: 2, demoAttribute: 'demo', stats: courseCounts(db), course });
  }},
  { method: 'GET', pattern: '/courses/:cid/nav', handler: (ctx) => {
    const { db, cid, course } = courseOf(ctx);
    return ok({
      course, courseId: cid,
      workspaces: [
        { key: 'design', name: '课程设计', modules: [
          { key: 'graph', name: '知识图谱', path: `/c/${cid}/design/graph` },
          { key: 'competency', name: '岗位能力图谱', path: `/c/${cid}/design/competency` },
          { key: 'tasks', name: '任务与闯关', path: `/c/${cid}/design/tasks` },
          { key: 'portal', name: '课程门户与展厅', path: `/c/${cid}/design/portal` }
        ]},
        { key: 'content', name: '内容资源', modules: [
          { key: 'kb', name: '课程知识库', path: `/c/${cid}/content/kb` },
          { key: 'media', name: '富媒体课程制作', path: `/c/${cid}/content/media` },
          { key: 'video', name: '视频任务点', path: `/c/${cid}/content/media/video/TP-001` },
          { key: 'models', name: '3D 模型与热点', path: `/c/${cid}/content/models` }
        ]},
        { key: 'teaching', name: '教学运行', modules: [
          { key: 'attendance', name: '课堂与考勤', path: `/c/${cid}/teaching/attendance` },
          { key: 'practice', name: 'AI 实践空间', path: `/c/${cid}/teaching/practice` }
        ]},
        { key: 'assessment', name: '考核评价', modules: [
          { key: 'questions', name: '题库', path: `/c/${cid}/assessment/questions` },
          { key: 'papers', name: '组卷与阅卷', path: `/c/${cid}/assessment/papers` },
          { key: 'dedup', name: '作业智能查重', path: `/c/${cid}/assessment/dedup` }
        ]},
        { key: 'analytics', name: '学习分析', modules: [
          { key: 'dashboard', name: '学情看板', path: `/c/${cid}/analytics/dashboard` }
        ]},
        { key: 'research', name: 'AI 科研助手', independent: true, modules: [
          { key: 'literature', name: '文献阅读', path: `/c/${cid}/research/literature` },
          { key: 'chains', name: '知识星链与文献管理', path: `/c/${cid}/research/chains` }
        ]}
      ],
      counts: courseCounts(db),
      pending: { notices: db.notifications.filter((n) => !n.read).length }
    });
  }},
  { method: 'GET', pattern: '/courses/:cid/overview', handler: (ctx) => {
    const { db, cid, course, session } = courseOf(ctx);
    const c = courseCounts(db);
    const emptyCounts = { ...c, kps: 0, nodes: 0, edges: 0, projects: 0, tasks: 0, taskPoints: 0, gatePoints: 0, groups: 0, tiers: 0, chunks: 0, characters: 0, models: 0, assets: 0, questions: 0, students: 0, warnings: 0, literatures: 0, chains: 0, boards: 0, pathBoards: 0, records: 0, scores: 0, seeds: 0, submitted: 0 };
    const stats = course.shell ? emptyCounts : c;
    const notifications = db.notifications.filter((n) => n.courseId === cid && (session.role !== 'student' || n.userId === session.studentId)).slice().reverse();
    return ok({
      course, counts: stats, capability: CAPABILITY, role: session.role,
      teachingNow: db.meta.teachingNow,
      lastUpdated: db.meta.teachingNow,
      links: course.shell ? [] : [
        { name: '知识图谱', path: `#/c/${cid}/design/graph`, stat: `${stats.nodes} 节点` },
        { name: '岗位能力图谱', path: `#/c/${cid}/design/competency`, stat: '3 项目 · 9 任务' },
        { name: '任务与闯关', path: `#/c/${cid}/design/tasks`, stat: `${stats.groups} 个门禁组 · ${stats.gatePoints} 个门禁任务点` },
        { name: '课程门户与展厅', path: `#/c/${cid}/design/portal`, stat: `${stats.boards} 块展板` },
        { name: '课程知识库', path: `#/c/${cid}/content/kb`, stat: `${stats.chunks} 个知识切片` },
        { name: '富媒体课程制作', path: `#/c/${cid}/content/media`, stat: `${db.decks.length} 份课件` },
        { name: '课堂与考勤', path: `#/c/${cid}/teaching/attendance`, stat: `${db.attendance.length} 条记录` },
        { name: 'AI 实践空间', path: `#/c/${cid}/teaching/practice`, stat: '6 组情境' },
        { name: '题库与组卷', path: `#/c/${cid}/assessment/papers`, stat: `${stats.questions} 道题` },
        { name: '学情看板', path: `#/c/${cid}/analytics/dashboard`, stat: `${stats.students} 名学生 · ${stats.warnings} 条预警` },
        { name: '文献阅读', path: `#/c/${cid}/research/literature`, stat: `${stats.literatures} 篇` },
        { name: '知识星链', path: `#/c/${cid}/research/chains`, stat: `${stats.chains} 条链` }
      ],
      portal: portalView(db, cid),
      unreadCount: notifications.filter((notice) => !notice.read).length,
      notifications: notifications.slice(0, 5)
    });
  }},
  { method: 'GET', pattern: '/courses/:cid/notifications', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const items = db.notifications.filter((n) => n.courseId === cid && (session.role !== 'student' || n.userId === session.studentId)).slice().reverse();
    return ok(paginate(items, ctx.query));
  }},
  { method: 'POST', pattern: '/courses/:cid/notifications/:nid/read', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const n = db.notifications.find((x) => x.id === ctx.params.nid && x.courseId === cid && x.userId === session.userId);
    if (!n) throw new MockError(404, 'NOT_FOUND', '通知不存在');
    patchItem('notifications', n.id, { read: true }, { actor: ctx.session?.userId ?? 'unknown', action: '通知已读', detail: n.title });
    return ok({ ...n, read: true });
  }},
  { method: 'GET', pattern: '/admin/demo/status', handler: (ctx) => { requireTeacher(ctx); const db = getDb(); return ok({ counts: counts(), seedVersion: db.meta.seedVersion, schemaVersion: db.meta.schemaVersion, teachingNow: db.meta.teachingNow, memoryOnly: false, audit: getAudit().slice(0, 20) }); }},
  { method: 'POST', pattern: '/admin/demo/reset', handler: (ctx) => {
    const s = requireTeacher(ctx);
    const db = resetLearningData();
    patchMeta({ lastResetAt: new Date().toISOString(), lastResetBy: s.userId, lastResetCounts: counts() });
    return ok({ ok: true, counts: counts(), seedVersion: db.meta.seedVersion, teachingNow: db.meta.teachingNow });
  }},
  { method: 'GET', pattern: '/health', handler: () => ok({ status: 'ok', mode: 'local', time: new Date().toISOString(), checks: { localStorage: typeof localStorage !== 'undefined', canvas2d: true, webgl: 'supported_or_fallback' } }) }
];
