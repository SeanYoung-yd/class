import { BRAND_NAME } from '@/data/capability';

export interface NavModule { key: string; name: string; path: string; demo: boolean; nonDemo?: boolean }
export interface NavWorkspace { key: string; name: string; modules: NavModule[]; independent?: boolean }

export function workspaces(cid: string): NavWorkspace[] {
  if (cid === 'COURSE-CSI-SHELL') return [];
  return [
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
    { key: 'student', name: '学生端', modules: [
      { key: 'student-tasks', name: '我的任务', path: `/c/${cid}/student/tasks`, demo: false },
      { key: 'student-grades', name: '我的成绩', path: `/c/${cid}/student/grades`, demo: false },
      { key: 'student-practice', name: '实践入口', path: `/c/${cid}/student/practice`, demo: true },
      { key: 'student-exams', name: '考试作答', path: `/c/${cid}/student/exams/EXAM-001`, demo: false }
    ]},
    { key: 'research', name: 'AI 科研助手', independent: true, modules: [
      { key: 'literature', name: '文献阅读', path: `/c/${cid}/research/literature`, demo: true },
      { key: 'chains', name: '知识星链与文献管理', path: `/c/${cid}/research/chains`, demo: true }
    ]}
  ];
}
export function resolveNav(cid: string, pathname: string): { workspace: NavWorkspace | null; module: NavModule | null } {
  let best: { workspace: NavWorkspace; module: NavModule } | null = null;
  for (const w of workspaces(cid)) for (const m of w.modules) {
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
    ['/analytics/dashboard', '学情看板'], ['/analytics/students', '学生档案'], ['/analytics/import', '自定义维度/导入'],
    ['/research/literature', '文献阅读'], ['/research/chains', '知识星链'], ['/research/outputs', '成果与海报'], ['/research/jobs', '并行任务'],
    ['/admin/compliance', '合规证据包'], ['/admin/tender-response', '招标响应表'], ['/admin/score-sheet', '现场演示评分表'],
    ['/admin/ai-review', 'AI 生成与审核'], ['/admin/integration', '统一认证/教务同步'], ['/admin/asset-spec', '资产规格'],
    ['/demo/settings', '演示设置'], ['/admin/demo-reset', '演示重置'], ['/m/exhibition', '移动展厅'], ['/auth/sso', 'SSO 回调'],
    ['/notifications', '通知中心'], ['/overview', '课程首页'], ['/student/tasks', '学生任务'], ['/student/grades', '个人成绩与进度'], ['/student/exams', '考试作答'], ['/student/practice', '实践入口'],
    ['/content/media/decks', '幻灯片/章节内容'], ['/content/media/microcourse', '微课'], ['/content/media/video', '视频任务点'],
    ['/content/models', '3D 模型与热点'], ['/content/kb/documents', '文档与切片'], ['/content/kb/public', '公共库'],
    ['/design/competency/projects', '项目详情'], ['/design/competency/tasks', '任务详情'], ['/design/competency/taskpoints', '任务点详情'],
    ['/design/tasks/groups', '分组规则'], ['/design/tasks/tiers', '高阶分层'], ['/design/portal/exhibition', '虚拟展厅'],
    ['/design/portal/boards', '展板管理'], ['/design/portal/benchmark', '对标清单'], ['/design/graph', '知识图谱'],
    ['/teaching/attendance', '课堂与考勤'], ['/teaching/practice', 'AI 实践空间'], ['/assessment/dedup', '作业智能查重']
  ];
  for (const [prefix, label] of exact) if (pathname.includes(prefix)) return label;
  if (pathname.startsWith('/courses')) return '课程列表';
  if (pathname.startsWith('/admin')) return '后台与合规';
  return '课程';
}
export const BRAND = BRAND_NAME;
export const DEMO_ACCOUNTS = [
  { account: 'T-01', role: '教师', name: '张老师', note: '建课、内容、考核、分析、科研' },
  { account: 'STU-01', role: '学生 A（高分）', name: '陈雨', note: '学习、考试、实践；88.5 分' },
  { account: 'STU-02', role: '学生 B（预警）', name: '李明', note: '低分预警；55.2 分' }
];
