import { PRODUCT } from '@/data/labels';

export interface NavModule { key: string; name: string; path: string; nonDemo?: boolean }
export interface NavWorkspace { key: string; name: string; modules: NavModule[]; independent?: boolean }

export function workspaces(cid: string): NavWorkspace[] {
  if (cid === 'COURSE-CSI-SHELL') return [];
  return [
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
      { key: 'practice', name: 'AI 实践空间', path: `/c/${cid}/teaching/practice` },
      { key: 'activities', name: '课堂活动', path: `/c/${cid}/teaching/activities` },
      { key: 'notices', name: '通知中心', path: `/c/${cid}/notifications` }
    ]},
    { key: 'assessment', name: '考核评价', modules: [
      { key: 'questions', name: '题库', path: `/c/${cid}/assessment/questions` },
      { key: 'papers', name: '组卷与阅卷', path: `/c/${cid}/assessment/papers` },
      { key: 'exams', name: '考试管理', path: `/c/${cid}/assessment/exams` },
      { key: 'grading', name: '阅卷', path: `/c/${cid}/assessment/grading` },
      { key: 'peer', name: '作业互评', path: `/c/${cid}/assessment/peer` },
      { key: 'dedup', name: '作业智能查重', path: `/c/${cid}/assessment/dedup` }
    ]},
    { key: 'analytics', name: '学习分析', modules: [
      { key: 'dashboard', name: '学情看板', path: `/c/${cid}/analytics/dashboard` },
      { key: 'literature', name: '文献阅读', path: `/c/${cid}/research/literature` },
      { key: 'chains', name: '知识星链', path: `/c/${cid}/research/chains` }
    ]},
    { key: 'student', name: '我的学习', modules: [
      { key: 'student-tasks', name: '我的任务', path: `/c/${cid}/student/tasks` },
      { key: 'student-grades', name: '我的成绩', path: `/c/${cid}/student/grades` },
      { key: 'student-practice', name: '实践入口', path: `/c/${cid}/student/practice` },
      { key: 'student-exams', name: '考试作答', path: `/c/${cid}/student/exams` },
      { key: 'peer', name: '作业互评', path: `/c/${cid}/assessment/peer` },
      { key: 'literature', name: '课程文献', path: `/c/${cid}/research/literature` },
      { key: 'recommendations', name: '资源推荐', path: `/c/${cid}/student/recommendations` }
    ]}
  ];
}
export function studentWorkspaces(cid: string): NavWorkspace[] {
  return workspaces(cid).filter((workspace) => workspace.key === 'student');
}
export function resolveNav(cid: string, pathname: string, role?: string): { workspace: NavWorkspace | null; module: NavModule | null } {
  const list = role === 'student' ? studentWorkspaces(cid) : workspaces(cid);
  let best: { workspace: NavWorkspace; module: NavModule } | null = null;
  for (const w of list) for (const m of w.modules) {
    if (pathname === m.path || pathname.startsWith(m.path + '/')) {
      if (!best || m.path.length > best.module.path.length) best = { workspace: w, module: m };
    }
  }
  return best ?? { workspace: null, module: null };
}
export function moduleLabel(pathname: string): string {
  const exact: [string, string][] = [
    ['/assessment/questions', '题库'], ['/assessment/papers', '组卷与阅卷'], ['/assessment/exams', '考试监控'],
    ['/assessment/grading', '阅卷'], ['/assessment/peer', '互评'], ['/assessment/dedup', '作业智能查重'],
    ['/analytics/dashboard', '学情看板'], ['/analytics/students', '学生档案'], ['/analytics/import', '自定义维度与导入'],
    ['/research/literature', '文献阅读'], ['/research/chains', '知识星链'], ['/research/outputs', '成果与海报'], ['/research/jobs', '并行任务'],
    ['/admin/compliance', '合规材料'], ['/admin/tender-response', '采购条款响应'], ['/admin/score-sheet', '现场核验记录'],
    ['/admin/ai-review', 'AI 生成内容审核'], ['/admin/integration', '统一认证与教务同步'], ['/admin/asset-spec', '素材规格'],
    ['/settings', '平台设置'], ['/admin/data-reset', '数据重置'], ['/m/exhibition', '虚拟展厅'],
    ['/notifications', '通知中心'], ['/overview', '课程首页'], ['/student/tasks', '我的任务'], ['/student/grades', '我的成绩'], ['/student/exams', '考试作答'], ['/student/practice', '实践入口'],
    ['/content/media/decks', '课件阅读'], ['/content/media/microcourse', '微课'], ['/content/media/video', '视频任务点'],
    ['/content/models', '3D 模型与热点'], ['/content/kb/documents', '文档与知识切片'], ['/content/kb/public', '公共库'],
    ['/design/competency/projects', '项目详情'], ['/design/competency/tasks', '任务详情'], ['/design/competency/taskpoints', '任务点详情'],
    ['/design/tasks/groups', '门禁组规则'], ['/design/tasks/tiers', '高阶分层'], ['/design/portal/exhibition', '虚拟展厅'],
    ['/design/portal/boards', '展板管理'], ['/design/portal/benchmark', '对标课程'], ['/design/graph', '知识图谱'],
    ['/teaching/attendance', '课堂与考勤'], ['/teaching/practice', 'AI 实践空间']
  ];
  for (const [prefix, label] of exact) if (pathname.includes(prefix)) return label;
  if (pathname.startsWith('/courses')) return '课程列表';
  if (pathname.startsWith('/admin')) return '平台设置';
  return '课程';
}

const COURSE_PARENT_ROUTES: [RegExp, string][] = [
  [/^\/design\/graph\/([^/]+)\/problem$/, '/design/graph/$1'],
  [/^\/design\/competency\/(?:projects|tasks|taskpoints)\//, '/design/competency'],
  [/^\/design\/tasks\//, '/design/tasks'],
  [/^\/design\/portal\//, '/design/portal'],
  [/^\/content\/kb\//, '/content/kb'],
  [/^\/content\/media\//, '/content/media'],
  [/^\/content\/models\//, '/content/models'],
  [/^\/teaching\/practice\//, '/teaching/practice'],
  [/^\/assessment\/(?:papers\/|exams\/|grading$)/, '/assessment/papers'],
  [/^\/assessment\/grading\//, '/assessment/grading'],
  [/^\/assessment\/dedup\//, '/assessment/dedup'],
  [/^\/analytics\/(?:students\/|import$)/, '/analytics/dashboard'],
  [/^\/research\/literature\//, '/research/literature'],
  [/^\/research\/(?:chains\/|outputs$|jobs$)/, '/research/chains'],
  [/^\/student\/exams\//, '/student/exams'],
  [/^\/design\/graph\//, '/design/graph'],
];

export function parentPage(pathname: string, student: boolean): string | null {
  const path = pathname.replace(/\/+$/, '');
  if (!path || path === '/courses') return null;
  if (path.startsWith('/admin/')) return student ? '/courses' : '/settings';
  const [, cid, relative] = path.match(/^\/c\/([^/]+)(\/.*)?$/) ?? [];
  if (!cid) return '/courses';
  if (!relative || relative === '/overview') return null;
  const course = `/c/${cid}`;
  if (student && /^\/(?:content\/media\/|design\/competency\/taskpoints\/)/.test(relative)) return course + '/student/tasks';
  if (student && relative.startsWith('/analytics/')) return course + '/student/grades';
  const rule = COURSE_PARENT_ROUTES.find(([pattern]) => pattern.test(relative));
  if (!rule) return course + '/overview';
  const [pattern, parent] = rule;
  return course + (parent.includes('$1') ? relative.replace(pattern, parent) : parent);
}

export const BRAND = PRODUCT.name;
