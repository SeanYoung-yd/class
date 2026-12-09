export const BRAND_NAME = 'EduCourse 智课平台';
export const CAPABILITY = {
  demo: 14,
  nonDemo: 1,
  modules: 15,
  demoScore: 16,
  split: [3, 6, 7] as [number, number, number],
  label: '14 项现场演示能力 + 学情看板 1 项非演示能力（共 15 个功能模块）',
  shortLabel: '14 项现场演示 + 1 项非演示',
  demoItems: [
    '知识图谱', '岗位能力图谱', '任务与闯关', '课程虚拟展厅', '课程知识库', '富媒体课程制作',
    '视频任务点虚拟剪辑', '3D 模型与知识热点', '课堂与考勤', 'AI 实践空间', '组卷与阅卷',
    '作业智能查重', '文献阅读', '知识星链与文献管理'
  ],
  nonDemoItems: ['学情看板']
};
export const SCORE_SHEET = [
  { group: '模块完整', score: 3, items: ['知识图谱', '岗位能力图谱', '任务与闯关'] },
  { group: '功能完整', score: 6, items: ['课程虚拟展厅', '课程知识库', '富媒体课程制作', '视频任务点虚拟剪辑', '3D 模型与知识热点', '课堂与考勤'] },
  { group: '操作与运行', score: 7, items: ['AI 实践空间', '组卷与阅卷', '作业智能查重', '文献阅读', '知识星链与文献管理'] }
];
export const NIS_ITEMS = [
  'NIS-01 AI 教案/课件/出题/批阅独立流程（未纳入）',
  'NIS-02 虚拟数字人（未纳入；现有 AI 实践智能体不等同数字人）',
  'NIS-03 毒品检验与鉴定虚拟仿真六大模块（未纳入）',
  'NIS-04 教室端超级黑板（未纳入）',
  'NIS-05 17 种任务点类型（仅实现 4 类，枚举可扩展）',
  'NIS-06 AI 科研助手 DeepResearch（未纳入）',
  'NIS-07 课程申报与成果培育（未纳入）',
  'NIS-08 其他未列明招标功能（待确认）'
];
