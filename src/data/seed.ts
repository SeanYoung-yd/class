import { withBundledMedia } from './course-media';
import { QUESTION_CONTEXTS, QUESTION_PERSPECTIVES } from './question-contexts';
import { createTeachingModels } from './teaching-models';
import type {
  DB, Student, KnowledgePoint, GraphNode, GraphEdge, TaskPoint, Progress, Question, Paper,
  DedupHit, DedupReport, Literature, LiteraturePage, PublicItem, ExhibitionBoard, Model3D,
  PracticeAsset, StarChain, Course, Chapter, TaskGroup, GateRule, TierRule, Project, Task
} from '@/types/domain';
import { PUBLIC_LIBRARY } from '@/data/public-library';
import { HANDOUT_PAGES, HANDOUT_PDF_NAME, HANDOUT_TITLE } from '@/data/handout';

export const DEMO_SEED = 20261209;
export const SCHEMA_VERSION = 2;
export const SEED_VERSION = '2026.12.4';
export const TEACHING_NOW = '2026-12-09T08:30:00+08:00';
export const CLASS_ID = 'CLASS-01';
export const SECOND_CLASS_ID = 'CLASS-02';
export const COURSE_ID = 'COURSE-CSI-001';
export const SHELL_ID = 'COURSE-CSI-SHELL';

export function mulberry32(seed: number) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function createRng(scope: string) {
  let h = DEMO_SEED;
  for (let i = 0; i < scope.length; i += 1) h = Math.imul(h ^ scope.charCodeAt(i), 16777619) >>> 0;
  return mulberry32(h);
}
export function pad(n: number, len = 3) { return String(n).padStart(len, '0'); }
export function at(minutes: number, date = '2026-12-09T08:30:00+08:00') {
  return new Date(new Date(date).getTime() + minutes * 60_000).toISOString();
}
function svgData(label: string, tone = '#1B4F8A') {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="300"><rect width="480" height="300" fill="#EEF3F9"/><rect x="18" y="18" width="444" height="264" rx="10" fill="#fff" stroke="${tone}" stroke-width="2"/><circle cx="95" cy="105" r="38" fill="${tone}" opacity=".18"/><path d="M70 105h50M95 80v50" stroke="${tone}" stroke-width="5"/><text x="150" y="100" font-family="sans-serif" font-size="22" fill="#1F2937">${label}</text><text x="150" y="134" font-family="sans-serif" font-size="14" fill="#5B6675">课堂考勤记录</text><text x="150" y="158" font-family="sans-serif" font-size="12" fill="#9AA4B2">智慧课程平台</text><rect x="150" y="180" width="220" height="40" rx="6" fill="#EAF2FB"/><text x="166" y="206" font-family="sans-serif" font-size="13" fill="#1F4E8C">教学日历记录</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function createSeed(): DB {
  const courses: Course[] = [
    { id: COURSE_ID, code: 'CSI-2026', name: '刑事侦查学', college: '侦查学院', term: '2026-2027 学年第一学期', status: '建设中', shell: false, description: '《刑事侦查学》是侦查学专业核心课程，面向公安实战需求，围绕现场勘查、侦查措施、讯问规范与证据审查构建课程体系。课程以证据为核心，设置5章12节64个知识点、27个任务点与3组门禁，配套虚拟展厅、3D模型、微课与AI实践场景，形成“知识学习—任务训练—情境实践—考核评价—学情反馈”的闭环。课程团队坚持程序意识、证据意识与实战能力并重，通过案例研判、模拟演练与过程性评价，帮助学生掌握现场处置、证据固定、讯问取证与案件串并等关键能力，并依托学习分析持续改进教学。课程同时提供可下载讲义、文献阅读与知识星链，支持教师开展混合式教学与教学研究，持续沉淀可复用的课程资源。', cover: '#1F4E8C' },
    { id: SHELL_ID, code: 'CSI-SHELL', name: '侦查程序与证据', college: '侦查学院', term: '2026-2027 学年第一学期', status: '建设中', shell: true, description: '围绕侦查程序、证据收集与审查组织课程章节。', cover: '#6B7280' }
  ];

  const chapterSpecs: { name: string; sections: string[] }[] = [
    { name: '绪论与侦查基础', sections: ['侦查学概述', '侦查原则', '侦查程序'] },
    { name: '犯罪现场勘查', sections: ['现场保护', '现场访问', '现场勘验'] },
    { name: '侦查措施', sections: ['调查访问', '侦查实验', '技术侦查'] },
    { name: '侦查讯问', sections: ['讯问策略'] },
    { name: '案件侦查与证据', sections: ['证据体系', '案件串并'] }
  ];
  const chapters: Chapter[] = [];
  const sections: Chapter[] = [];
  chapterSpecs.forEach((c, ci) => {
    const chId = `CH-${pad(ci + 1, 2)}`;
    chapters.push({ id: chId, courseId: COURSE_ID, parentId: null, name: c.name, level: 1, orderNo: ci + 1 });
    c.sections.forEach((s, si) => {
      sections.push({ id: `SEC-${pad(sections.length + 1, 2)}`, courseId: COURSE_ID, parentId: chId, name: s, level: 2, orderNo: si + 1 });
    });
  });

  const kpNames = ['概念与对象','侦查任务','基本原则','程序启动','立案审查','侦查终结','现场保护范围','痕迹物证','现场访问对象','访问笔录','勘验检查','现场分析','调查访问方法','询问技巧','侦查实验规则','技术侦查措施','电子数据','讯问准备','讯问策略','供述审查','证据种类','证据链','非法证据排除','案件串并','并案条件','协作机制','侦查文书','卷宗制作','强制措施','辨认规则','搜查扣押','鉴定意见','视听资料','证人保护','未成年人案件','涉外案件','网络犯罪','经济犯罪','毒品犯罪','命案侦查','盗窃案件','诈骗案件','现场重建','心理痕迹','行为分析','情报导侦','大数据侦查','阵地控制','特情工作','追逃缉捕','审讯心理','谎言识别','口供补强','证据审查','证明标准','疑罪从无','程序违法','救济途径','案例研判','模拟演练','综合实训','课程思政','警务伦理','侦查监督'];
  const kps: KnowledgePoint[] = [];
  const perSection = Math.ceil(64 / sections.length);
  let kpIndex = 0;
  sections.forEach((sec, si) => {
    const count = si < 4 ? 6 : 5;
    for (let j = 0; j < count && kpIndex < 64; j += 1) {
      kpIndex += 1;
      const name = kpNames[kpIndex - 1] ?? `知识点 ${kpIndex}`;
      const category = ['现场勘查','侦查措施','讯问取证','证据审查'][kpIndex % 4];
      const tags = [sec.name, category, kpIndex % 2 === 0 ? '程序规范' : '实务要点'];
      kps.push({ id: `KP-${pad(kpIndex)}`, courseId: COURSE_ID, chapterId: sec.parentId as string, sectionId: sec.id, name: `${sec.name}·${name}`, description: `${name}的核心概念、规则与侦查实务要点。`, level: 3, orderNo: j + 1, resourceIds: [`RES-${pad(kpIndex)}`], tags, category, relatedKpIds: [`KP-${pad(((kpIndex + 5) % 64) + 1)}`] });
    }
  });
  while (kps.length < 64) {
    const n = kps.length + 1;
    kps.push({ id: `KP-${pad(n)}`, courseId: COURSE_ID, chapterId: 'CH-05', sectionId: 'SEC-12', name: `综合知识点 ${n}`, description: '综合实训知识点。', level: 3, orderNo: n, resourceIds: [], tags: ['综合实训'], category: '综合实训', relatedKpIds: [] });
  }

  const nodes: GraphNode[] = [{ id: 'GN-0001', name: '刑事侦查学知识体系', level: 0, parentId: null, sourceKpId: null }];
  const edges: GraphEdge[] = [];
  let gn = 1;
  for (const ch of chapters) {
    gn += 1; const id = `GN-${String(gn).padStart(4, '0')}`;
    nodes.push({ id, name: ch.name, level: 1, parentId: 'GN-0001', sourceKpId: null });
    edges.push({ id: `GE-${String(edges.length + 1).padStart(3, '0')}`, sourceId: 'GN-0001', targetId: id, relationType: 'contains', label: '包含' });
  }
  const chNode = new Map<string, string>();
  nodes.filter((n) => n.level === 1).forEach((n, i) => chNode.set(chapters[i].id, n.id));
  for (const sec of sections) {
    gn += 1; const id = `GN-${String(gn).padStart(4, '0')}`;
    nodes.push({ id, name: sec.name, level: 2, parentId: chNode.get(sec.parentId as string) ?? 'GN-0001', sourceKpId: null });
    edges.push({ id: `GE-${String(edges.length + 1).padStart(3, '0')}`, sourceId: chNode.get(sec.parentId as string) ?? 'GN-0001', targetId: id, relationType: 'contains', label: '包含' });
  }
  const secNode = new Map<string, string>();
  nodes.filter((n) => n.level === 2).forEach((n, i) => secNode.set(sections[i].id, n.id));
  for (const kp of kps) {
    gn += 1; const id = `GN-${String(gn).padStart(4, '0')}`;
    nodes.push({ id, name: kp.name, level: 3, parentId: secNode.get(kp.sectionId) ?? 'GN-0001', sourceKpId: kp.id });
    edges.push({ id: `GE-${String(edges.length + 1).padStart(3, '0')}`, sourceId: secNode.get(kp.sectionId) ?? 'GN-0001', targetId: id, relationType: 'contains', label: '包含' });
  }
  const cross = [[5,14],[9,22],[13,29],[18,33],[24,40],[27,45],[31,48],[36,52],[39,55],[43,58],[47,61],[50,64]];
  cross.forEach(([a, b], i) => {
    edges.push({ id: `GE-${String(edges.length + 1).padStart(3, '0')}`, sourceId: `GN-${String(18 + a).padStart(4, '0')}`, targetId: `GN-${String(18 + b).padStart(4, '0')}`, relationType: 'related', label: `关联${i + 1}` });
  });

  const graphs = [{
    id: 'G-001', courseId: COURSE_ID, name: '刑事侦查学知识图谱', source: 'chapters' as const, sourceKpId: null,
    nodes, edges, form: 'tree' as const, version: 1, updatedAt: at(0), aiGenerated: false
  }];

  const problems = [{
    id: 'PROB-001', courseId: COURSE_ID,
    coreQuestion: '如何构建以证据为核心的刑事侦查证明体系？',
    children: [
      { question: '现场勘查如何保证证据的合法性与完整性？', answer: '依法保护现场、规范制作勘验笔录、同步录音录像、见证人签名，形成完整证据链。', orderNo: 1, chapterId: 'SEC-04', contentGroup: '证据完整性' },
      { question: '侦查措施适用需要满足哪些条件？', answer: '严格依照法定条件、审批权限与期限适用，并接受检察监督。', orderNo: 2, chapterId: 'CH-03', contentGroup: '程序规范' },
      { question: '讯问中如何避免非法取证？', answer: '保障律师帮助权、全程同步录音录像、禁止诱供逼供，落实非法证据排除规则。', orderNo: 3, chapterId: 'SEC-10', contentGroup: '程序规范' },
      { question: '证据链断裂时如何补强？', answer: '通过客观证据补强、重新鉴定、补充侦查与证人证言印证完成补强。', orderNo: 4, chapterId: 'SEC-11', contentGroup: '证据完整性' },
      { question: '案件串并需要哪些证据支撑？', answer: '以痕迹、作案手段、时空关联与电子数据等多元证据支撑并案判断。', orderNo: 5, chapterId: 'SEC-12', contentGroup: '综合研判' }
    ],
    version: 1
  }];

  const jobGroups = [{ id: 'JG-01', courseId: COURSE_ID, name: '侦查岗位群' }];
  const jobs = [{ id: 'JOB-01', courseId: COURSE_ID, jobGroupId: 'JG-01', name: '刑事侦查员' }];
  const projectSpecs = [
    { name: '现场勘查能力项目', tasks: ['现场保护与初步处置','现场访问与信息收集','现场勘验与痕迹提取'] },
    { name: '侦查措施运用项目', tasks: ['调查访问实施','侦查实验组织','技术侦查与电子数据'] },
    { name: '讯问与证据审查项目', tasks: ['讯问准备与实施','证据审查与补强','案件串并与卷宗'] }
  ];
  const projects: Project[] = []; const tasks: Task[] = [];
  projectSpecs.forEach((p, i) => {
    const pid = `PROJ-${pad(i + 1, 2)}`;
    projects.push({ id: pid, courseId: COURSE_ID, jobGroupId: 'JG-01', jobId: 'JOB-01', name: p.name, projectKey: `PK-${pad(i + 1, 2)}`, description: `${p.name}的能力训练与评价。`, orderNo: i + 1 });
    p.tasks.forEach((t, j) => tasks.push({ id: `TASK-${pad(i * 3 + j + 1, 2)}`, courseId: COURSE_ID, projectId: pid, name: t, orderNo: j + 1, description: `${t}的任务说明与学习要求。`, publishTargets: [{ type: 'class', ids: [CLASS_ID, SECOND_CLASS_ID] }], publishedAt: at(-200) }));
  });
  const tpTypes: TaskPoint['type'][] = ['video','doc','quiz','video','video','doc','homework','quiz','doc','video','quiz','doc','video','doc','homework','video','doc','quiz','video','doc','homework','quiz','video','doc','homework','quiz','doc'];
  const taskPoints: TaskPoint[] = [];
  const tpNames = ['现场保护教学视频','现场保护规范文档','现场保护知识测验','现场处置教学视频','现场访问示范视频','访问笔录模板','现场访问综合作业','现场访问流程测验','痕迹提取操作文档','痕迹提取教学视频','痕迹提取测验','勘验笔录规范','调查访问教学视频','调查访问提纲','调查访问实训作业','侦查实验教学视频','侦查实验规则文档','侦查实验测验','技术侦查概述视频','电子数据提取文档','电子数据实训作业','辨认规则测验','讯问示范视频','讯问笔录规范','讯问模拟作业','证据审查测验','案件串并文档'];
  taskPoints.push(...tpTypes.map((type, i) => {
    const projectId = projects[Math.floor(i / 9)].id; const taskId = tasks[Math.floor(i / 3)].id;
    return { id: `TP-${pad(i + 1)}`, courseId: COURSE_ID, taskId, projectId, name: tpNames[i], type, resourceId: type === 'doc' ? `RES-${pad(i + 1)}` : null, durationSec: type === 'video' ? (i === 0 ? 600 : 480) : type === 'quiz' ? 120 : 300, effectiveDurationSec: type === 'video' ? (i === 0 ? 540 : 480) : type === 'quiz' ? 120 : 300, elective: false, tierTag: null, status: 'published', generatedFromNodeId: `GN-${String(19 + i).padStart(4, '0')}`, sourceKpId: kps[i].id, gateGroupIds: i < 12 ? [`TG-${pad(Math.floor(i / 4) + 1, 2)}`] : [], tierSetIds: [], orderNo: i + 1, description: `${tpNames[i]}的任务点说明，绑定资源与评价规则。` } as TaskPoint;
  }));
  const groupTpIds = [['TP-001','TP-002','TP-003','TP-005'],['TP-004','TP-006','TP-007','TP-008'],['TP-009','TP-010','TP-011','TP-012']];
  const taskGroups: TaskGroup[] = groupTpIds.map((ids, i) => ({ id: `TG-${pad(i + 1, 2)}`, courseId: COURSE_ID, name: `${['现场勘查','侦查措施','讯问证据'][i]}门禁组`, description: `${['现场勘查','侦查措施','讯问证据'][i]}阶段任务点前置条件`, orderNo: i + 1, taskPointIds: ids }));
  const gates: GateRule[] = [
    { id: 'GATE-01', courseId: COURSE_ID, fromGroupId: 'TG-01', toGroupId: 'TG-02', requiredCompletionRate: 1, requiredAvgScore: 0, enabled: true },
    { id: 'GATE-02', courseId: COURSE_ID, fromGroupId: 'TG-02', toGroupId: 'TG-03', requiredCompletionRate: 1, requiredAvgScore: 0, enabled: true }
  ];
  const tiers: TierRule[] = [
    { id: 'TIER-LOW', courseId: COURSE_ID, name: '基础强化', minScore: 0, maxScore: 60, taskPointIds: ['TP-015','TP-025','TP-026'], enabled: true, revision: 1 },
    { id: 'TIER-HIGH', courseId: COURSE_ID, name: '高阶拓展', minScore: 60, maxScore: 100, taskPointIds: ['TP-016','TP-017','TP-027'], enabled: true, revision: 1 }
  ];
  taskPoints[14].tierTag = 'TIER-LOW'; taskPoints[24].tierTag = 'TIER-LOW'; taskPoints[25].tierTag = 'TIER-LOW';
  taskPoints[15].tierTag = 'TIER-HIGH'; taskPoints[16].tierTag = 'TIER-HIGH'; taskPoints[26].tierTag = 'TIER-HIGH';
  [14,24,25].forEach((i) => taskPoints[i].tierSetIds.push('TIER-LOW'));
  [15,16,26].forEach((i) => taskPoints[i].tierSetIds.push('TIER-HIGH'));

  // 2 名可登录学生与页面人数一致；姓名/薄弱项/分数是唯一规范来源。
  const STUDENT_SPECS = [
    { id: 'STU-01', name: '陈雨', account: 'STU-01', studentNo: '20261001', score: 88.5, weakPoint: '证据审查', band: 'high' as const, scores: [84.0, 86.0, 88.0, 91.0, 93.5] },
    { id: 'STU-02', name: '李明', account: 'STU-02', studentNo: '20261002', score: 55.2, weakPoint: '现场勘验', band: 'low' as const, scores: [48.0, 52.0, 56.0, 58.0, 62.0] },
  ];
  const students: Student[] = STUDENT_SPECS.map((x) => ({
    id: x.id, name: x.name, studentNo: x.studentNo, classId: x.id === 'STU-02' ? SECOND_CLASS_ID : CLASS_ID, courseId: COURSE_ID,
    account: x.account, band: x.band, avatar: x.name.slice(0, 1), overallScore: x.score, completionRate: 0, weakPoint: x.weakPoint
  }));
  const progress: Progress[] = [];
  const mandatory = taskPoints.filter((tp) => tp.id !== 'TP-005');
  const completionPlan: Record<string, number> = { 'STU-01': 12, 'STU-02': 9 };
  students.forEach((st, si) => {
    const count = completionPlan[st.id] ?? 0;
    const completedIds = mandatory.slice(0, count).map((tp) => tp.id);
    completedIds.forEach((tpid, k) => {
      progress.push({ id: `PRG-${st.id}-${tpid}`, courseId: COURSE_ID, studentId: st.id, taskPointId: tpid, status: 'completed', score: null, maxScore: 100, updatedAt: at(-(30 - si) * 4320 + k) });
    });
    st.completionRate = Math.round((completedIds.length / 27) * 1000) / 10;
  });

  // 每人 5 条成绩明细，均值等于基线分；成绩趋势点由这 5 条派生，不再另造 5 点。
  const scores: DB['scores'] = [];
  const scoreDates = [-40, -30, -20, -10, 0];
  students.forEach((st) => {
    const spec = STUDENT_SPECS.find((x) => x.id === st.id)!;
    spec.scores.forEach((score, i) => {
      scores.push({ id: `SCORE-${st.id}-${String(i + 1).padStart(2, '0')}`, courseId: COURSE_ID, studentId: st.id, taskPointId: `TP-${String((i + 1) * 2).padStart(3, '0')}`, score, maxScore: 100, gradedAt: at(scoreDates[i]) });
    });
  });

  const resources = taskPoints.map((tp, i) => ({ id: `RES-${pad(i + 1)}`, courseId: COURSE_ID, name: `${tp.name}资源包`, type: tp.type === 'video' ? 'video' : tp.type === 'doc' ? 'pdf' : 'interactive', url: `local://resource/${i + 1}`, size: `${(i + 1) * 1.2} MB`, checksum: `sha256-demo-${pad(i + 1)}`, source: '自制教学素材', license: '课程内部使用' }));

  const videoAssets: DB['videoAssets'] = [
    { id: 'VID-001', courseId: COURSE_ID, taskPointId: 'TP-001', name: '现场保护教学视频', durationSec: 600, startSec: 30, endSec: 570, currentVersionId: 'VV-001', versions: [{ id: 'VV-001', assetId: 'VID-001', versionNo: 1, name: '现场保护教学视频', durationSec: 600, createdAt: at(-1440), isCurrent: true }], file: null, subtitles: null, measured: null, verifyStatus: 'not_run', specValid: false, specValidReason: '等待内容方提供授权视频文件', declared: { width: 1920, height: 1080, fps: 25, videoCodec: 'H.264', audioCodec: 'AAC', subtitleMaxCharsPerLine: 14, isMicrocourse: false } },
    { id: 'VID-002', courseId: COURSE_ID, taskPointId: 'TP-003', name: '现场访问示范视频', durationSec: 480, startSec: 0, endSec: 480, currentVersionId: 'VV-002', versions: [{ id: 'VV-002', assetId: 'VID-002', versionNo: 1, name: '现场访问示范视频', durationSec: 480, createdAt: at(-1200), isCurrent: true }], file: null, subtitles: null, measured: null, verifyStatus: 'not_run', specValid: false, specValidReason: '等待内容方提供授权视频文件', declared: { width: 1920, height: 1080, fps: 25, videoCodec: 'H.264', audioCodec: 'AAC', subtitleMaxCharsPerLine: 14, isMicrocourse: false } },
    { id: 'VID-003', courseId: COURSE_ID, taskPointId: 'TP-004', name: '现场处置教学视频', durationSec: 300, startSec: 0, endSec: 300, currentVersionId: 'VV-003', versions: [{ id: 'VV-003', assetId: 'VID-003', versionNo: 1, name: '现场处置教学视频', durationSec: 300, createdAt: at(-900), isCurrent: true }], file: null, subtitles: null, measured: null, verifyStatus: 'not_run', specValid: false, specValidReason: '等待内容方提供授权视频文件', declared: { width: 1920, height: 1080, fps: 25, videoCodec: 'H.264', audioCodec: 'AAC', subtitleMaxCharsPerLine: 14, isMicrocourse: false } },
    { id: 'VID-004', courseId: COURSE_ID, taskPointId: '', name: '微课：现场保护要点', durationSec: 480, startSec: 0, endSec: 480, currentVersionId: 'VV-004', versions: [{ id: 'VV-004', assetId: 'VID-004', versionNo: 1, name: '微课：现场保护要点', durationSec: 480, createdAt: at(-600), isCurrent: true }], file: null, subtitles: null, measured: null, verifyStatus: 'not_run', specValid: false, specValidReason: '等待内容方提供授权微课文件', declared: { width: 1920, height: 1080, fps: 25, videoCodec: 'H.264', audioCodec: 'AAC', subtitleMaxCharsPerLine: 14, isMicrocourse: true } }
  ];
  videoAssets.push({ ...videoAssets[3],
    id: 'VID-PROCEDURE-01', courseId: SHELL_ID, name: '证据审查与材料交接教学视频',
    currentVersionId: 'VV-PROCEDURE-01',
    versions: [{ id: 'VV-PROCEDURE-01', assetId: 'VID-PROCEDURE-01', versionNo: 1, name: '证据审查与材料交接教学视频', durationSec: 480, createdAt: at(-600), isCurrent: true }],
  });
  kps.find((point) => point.id === 'KP-007')?.resourceIds.push('VID-004');
  videoAssets.forEach((asset, index) => {
    videoAssets[index] = withBundledMedia(asset);
    const point = taskPoints.find((item) => item.id === asset.taskPointId);
    if (point) {
      point.durationSec = videoAssets[index].durationSec;
      point.effectiveDurationSec = videoAssets[index].endSec - videoAssets[index].startSec;
    }
  });
  const records: DB['records'] = Array.from({ length: 12 }, (_, i) => ({
    id: `REC-${String(i + 1).padStart(4, '0')}`, courseId: COURSE_ID, studentId: students[i % students.length].id, taskPointId: 'TP-001',
    event: ['video_start','video_play','video_pause_resume','video_end','capture_enter','capture_video_start','capture_playing','capture_pause','capture_end','video_complete','video_play','video_end'][i],
    at: at(-600 + i * 23), positionSec: Math.min(600, 30 + i * 40), videoVersionId: 'VV-001', source: 'baseline_preset'
  }));
  const assetSpecs: DB['assetSpecs'] = videoAssets.map((asset, index) => ({
    assetId: `ASSET-${pad(index + 1)}`, name: asset.name,
    declared: { ...asset.declared, durationSec: asset.durationSec },
    measured: asset.measured, verifyStatus: asset.specValid ? 'passed' : 'not_run',
    specValid: asset.specValid, specValidReason: asset.specValidReason, evidencePath: asset.bundledUrl ?? null
  }));

  const chunkDocs: Record<string, number> = { 'DOC-001': 22, 'DOC-002': 18, 'DOC-003': 16 };
  const documents = Object.entries(chunkDocs).map(([id, count], di) => {
    const docName = ['《刑事侦查学》课程讲义', '现场勘查操作规范', '侦查讯问与证据审查案例集'][di];
    const chunks = Array.from({ length: count }, (_, i) => ({ id: `CHUNK-${di + 1}-${pad(i + 1, 2)}`, documentId: id, title: `${docName} 第 ${i + 1} 节`, content: `本切片摘自${docName}第 ${i + 1} 部分，围绕${kps[(i * 3 + di) % 64].name}展开，说明现场处置、证据固定与程序规范要求。片段长度约 300–600 字，重叠 10%，保留页码。`, pageStart: Math.max(1, Math.floor(i * 0.8) + 1), pageEnd: Math.max(1, Math.floor(i * 0.8) + 2), contentHash: `hash-${di}-${i}`, orderNo: i + 1 }));
    return { id, courseId: COURSE_ID, name: docName, type: 'PDF', pageCount: [28, 22, 19][di], status: 'parsed', importedAt: at(-2200 + di * 60), chunks };
  });
  const qaPairs = Array.from({ length: 6 }, (_, i) => {
    const chunk = documents[i % 3].chunks[i * 2];
    return { id: `QA-${pad(i + 1, 2)}`, courseId: COURSE_ID, question: ['现场保护的核心要求是什么？','现场访问笔录应包含哪些要素？','痕迹物证如何固定与提取？','侦查实验需要满足什么条件？','讯问录音录像有哪些规范？','证据链断裂如何补强？'][i], answer: ['先期到达现场后应立即划定保护范围、设置警戒、禁止无关人员进入，并记录原始状态。','应载明访问时间、地点、访问人、被访问人、问答内容、签名与见证情况。','按类别使用照相、录像、提取、封装与送检，制作提取笔录并保证保管链完整。','依照法定审批程序，在与原事件相似条件下进行，禁止有伤风化或危险行为。','全程同步、不中断、不剪辑，讯问人与被讯问人同时出现在画面中。','通过客观证据、鉴定意见、补充侦查与证人证言相互印证完成补强。'][i], citations: [{ chunkId: chunk.id, documentId: chunk.documentId, documentName: documents[i % 3].name, page: chunk.pageStart }], aiGenerated: true, source: 'cached' as const, reviewStatus: (i === 0 ? 'approved' : 'pending') as 'approved' | 'pending' };
  });

  const publicItems: PublicItem[] = PUBLIC_LIBRARY;

  const deckPages = Array.from({ length: 8 }, (_, i) => ({ pageNo: i + 1, title: ['课程导入','现场保护','现场访问','现场勘验','痕迹提取','笔录制作','案例分析','本章测验'][i], body: [`第 ${i + 1} 页幻灯片内容，采用 HTML/CSS 预渲染，免插件逐页展示。`, '本页含图文混排、要点列表与教学提示。', '页面为预渲染只读幻灯片页，非在线 PPT 编辑。'], imageHint: `预渲染示意图 ${i + 1}`, quizId: i === 7 ? 'QUIZ-DECK-01' : undefined }));
  const decks = [{ id: 'DECK-001', courseId: COURSE_ID, name: '第一章 现场勘查幻灯片', pageCount: 8, startPage: 2, endPage: 6, pages: deckPages, microcourse: false }];

  const attendance = Array.from({ length: 12 }, (_, i) => {
    const st = students[i < 6 ? 0 : 1];
    const scenes = ['进入课程','视频开始','播放中定时','暂停再播','播放中随机','视频结束'];
    return {
      id: `ATT-${pad(i + 1)}`, courseId: COURSE_ID, studentId: st.id, scene: scenes[i % 6],
      trigger: i % 6 === 2 ? '定时触发' : i % 6 === 4 ? '随机触发' : '课程事件',
      policy: i % 6 === 2 ? 'interval:600' : i % 6 === 4 ? 'random:300-900' : 'event',
      result: 'unverified' as const, source: 'manual' as const, at: at(-720 + i * 37),
      image: '',
      note: '历史考勤记录，未采集现场画面'
    };
  });
  const practiceAssets: PracticeAsset[] = Array.from({ length: 520 }, (_, i) => ({ id: `PAS-${pad(i + 1)}`, courseId: COURSE_ID, name: `${['警戒带','勘查箱','相机','指纹刷','物证袋','记录板','手电','测距仪'][i % 8]} ${i + 1}`, category: ['勘查装备','取证工具','现场标识','文书'][i % 4], spec: `教学素材 ${i + 1}` }));
  const practice = [{
    id: 'SCN-001', courseId: COURSE_ID, topic: '入室盗窃案现场处置', template: '现场处置综合实训', status: 'in_progress',
    dialogTurns: [
      { turnNo: 1, role: 'agent' as const, content: '你到达现场后首先做什么？', mode: 'text' as const, contextTag: '现场保护' },
      { turnNo: 2, role: 'student' as const, content: '先划定警戒范围并确认人员安全。', mode: 'text' as const, contextTag: '现场保护' },
      { turnNo: 3, role: 'agent' as const, content: '进入现场前还需要完成哪些记录？', mode: 'text' as const, contextTag: '原始状态' },
      { turnNo: 4, role: 'student' as const, content: '记录到达时间、现场原始状态、天气与在场人员。', mode: 'text' as const, contextTag: '原始状态' },
      { turnNo: 5, role: 'agent' as const, content: '现场访问应重点了解哪些内容？', mode: 'text' as const, contextTag: '现场访问' },
      { turnNo: 6, role: 'student' as const, content: '了解发现经过、现场变动、可疑人员与物品。', mode: 'text' as const, contextTag: '现场访问' },
      { turnNo: 7, role: 'agent' as const, content: '痕迹物证如何固定与提取？', mode: 'text' as const, contextTag: '痕迹提取' },
      { turnNo: 8, role: 'student' as const, content: '先照相录像固定，再按类别提取、封装并制作提取笔录。', mode: 'text' as const, contextTag: '痕迹提取' },
      { turnNo: 9, role: 'agent' as const, content: '如何保证证据保管链完整？', mode: 'text' as const, contextTag: '证据固定' },
      { turnNo: 10, role: 'student' as const, content: '逐环节登记提取人、封装人、送检人与时间，避免断链。', mode: 'text' as const, contextTag: '证据固定' },
      { turnNo: 11, role: 'agent' as const, content: '请复盘本次处置中最需要改进的环节。', mode: 'text' as const, contextTag: '复盘总结' },
      { turnNo: 12, role: 'student' as const, content: '现场访问与勘验同步推进时，应补强笔录与见证人记录。', mode: 'text' as const, contextTag: '复盘总结' }
    ],
    rubric: [{ dimension: '程序规范', score: 21, comment: '程序基本完整' }, { dimension: '证据意识', score: 20, comment: '需加强保管链记录' }, { dimension: '处置决策', score: 19, comment: '处置顺序合理' }, { dimension: '沟通表达', score: 22, comment: '表达清楚' }],
    total: 82,
    layout: Array.from({ length: 60 }, (_, i) => ({ id: `BOOTH-${pad(i + 1)}`, assetId: practiceAssets[i].id, category: practiceAssets[i].category, name: practiceAssets[i].name, x: 40 + (i % 10) * 48, y: 40 + Math.floor(i / 10) * 60, scale: 1, rotation: 0 })),
    interactive: [{ id: 'IT-001', type: 'quiz', question: '进入现场前首先应做什么？', options: ['直接进入', '划定警戒并记录原始状态', '先询问嫌疑人'], answer: '划定警戒并记录原始状态' }, { id: 'IT-002', type: 'match', question: '将左侧工具与右侧用途一一连线', answer: '指纹刷-痕迹提取|物证袋-证据封装|相机-现场照相|记录板-原始记录', pairs: [{ left: '指纹刷', right: '痕迹提取' }, { left: '物证袋', right: '证据封装' }, { left: '相机', right: '现场照相' }, { left: '记录板', right: '原始记录' }] }]
  }];
  const models: Model3D[] = Array.from({ length: 120 }, (_, i) => ({ id: `MODEL-${pad(i + 1)}`, courseId: COURSE_ID, name: ['入户门锁痕迹模型','现场血迹分布模型','足迹提取模型'][i] ?? `侦查教学模型 ${i + 1}`, category: ['痕迹物证','现场重建','工具痕迹','生物物证'][i % 4], description: `${['入户门锁痕迹','现场血迹分布','足迹提取'][i] ?? '侦查教学'}三维模型，支持旋转、缩放与热点查看。`, rich: i < 3, aiGenerated: false, templateId: i < 2 ? `TPL-${i + 1}` : undefined, hotspots: i < 3 ? Array.from({ length: 8 }, (_, h) => ({ id: `HS-${i + 1}-${h + 1}`, name: ['门锁结构','锁芯痕迹','把手接触面','门框擦痕','地面足迹','入口方向','光照条件','提取要点'][h], x: Math.cos((h / 8) * Math.PI * 2) * 0.6, y: Math.sin((h / 8) * Math.PI * 2) * 0.4, z: 0.5, intro: `热点 ${h + 1}：${['门锁结构','锁芯痕迹','把手接触面','门框擦痕','地面足迹','入口方向','光照条件','提取要点'][h]}的知识说明。`, media: h % 2 === 0 ? '图文' : '音视频' })) : [] }));

  // 360 道题：题干与指纹唯一；1% 需要 298 道唯一题，题库留有 62 道余量。
  const questions: Question[] = Array.from({ length: 360 }, (_, i) => {
    const type: Question['type'] = i < 180 ? 'single' : i < 270 ? 'multiple' : i < 354 ? 'judge' : 'short_answer';
    const [topic, caseFact, correct, additional, incorrect, distractor] = QUESTION_CONTEXTS[i % QUESTION_CONTEXTS.length];
    const perspective = QUESTION_PERSPECTIVES[Math.floor(i / QUESTION_CONTEXTS.length)];
    const kpId = kps.find((point) => point.name.includes(topic))?.id ?? kps[i % kps.length].id;
    const judgeCorrect = i % 3 !== 0;
    const prompt = type === 'single' ? '哪一项符合规范？' : type === 'multiple' ? '应同时采取哪些做法？' :
      type === 'judge' ? `“${judgeCorrect ? correct : incorrect}”是否符合要求？` : '请说明核验步骤、记录要素与适用限制。';
    const stem = `${topic}。情境中${caseFact}。${perspective}，${prompt}`;
    const choices = type === 'multiple' ? [correct, additional, incorrect, distractor] :
      [correct, incorrect, distractor, `等到课程结束再处理${topic}记录`];
    const shift = Math.floor(i / 3) % choices.length;
    const reordered = [...choices.slice(shift), ...choices.slice(0, shift)];
    const options = type === 'judge' ? ['正确','错误'] : type === 'short_answer' ? [] : reordered;
    const answer = type === 'judge' ? judgeCorrect ? '正确' : '错误' : type === 'short_answer' ?
      `${correct}。同时${additional}，说明材料来源和未能核实的情况。` :
      reordered.map((option, index) => option === correct || (type === 'multiple' && option === additional) ?
        String.fromCharCode(65 + index) : '').filter(Boolean).join(',');
    const rubricPoints = type === 'short_answer' ? [
      { point: '程序规范', max: 25, keywords: ['程序','审批','依法'] },
      { point: '证据固定', max: 25, keywords: ['固定','提取','保全'] },
      { point: '保管链', max: 20, keywords: ['保管链','封装','送检'] },
      { point: '权利保障', max: 15, keywords: ['权利','告知','见证'] },
      { point: '表达完整', max: 15, keywords: ['记录','签名','时间'] }
    ] : undefined;
    return {
      id: `Q-${String(i + 1).padStart(4, '0')}`, courseId: COURSE_ID, kpId, type, stem, options,
      answer,
      difficulty: ['易','中','难'][i % 3], fingerprint: `FP-${String(i + 1).padStart(4, '0')}-${((i + 1) * 7919) % 100003}`,
      referenceAnswer: type === 'short_answer' ? answer : undefined,
      rubricPoints
    };
  });
  const paperIds = ['PAPER-A','PAPER-B','PAPER-C'];
  const paperShared = ['Q-0001','Q-0002','Q-0003','Q-0004'];
  const papers: Paper[] = paperIds.map((id, i) => {
    const unique = Array.from({ length: 16 }, (_, j) => `Q-${String(5 + i * 16 + j).padStart(4, '0')}`);
    const ids = [...paperShared, ...unique];
    return { id, courseId: COURSE_ID, name: `刑事侦查学综合卷 ${String.fromCharCode(65 + i)}`, setNo: i + 1, questionCount: 20, repeatRateRequested: 0.2, repeatRateActual: 0.2, repeatRateBasis: 'cross_set' as const, crossSetRepeatRate: 0.2, intraSetRepeatRate: 0, sharedCount: 4, items: ids.map((qid, k) => ({ questionId: qid, orderNo: k + 1 })), seed: DEMO_SEED + i, createdAt: at(-300 + i) };
  });
  const exams = [{ id: 'EXAM-001', courseId: COURSE_ID, name: '刑事侦查学期中考试', paperId: 'PAPER-A', startAt: at(0), endAt: at(110), ipAllowlist: ['10.0.0.0/8','127.0.0.1'], accessCode: '384915', codeExpiresAt: at(120), seed: DEMO_SEED, status: '进行中', durationMin: 90 }];
  const proctorEvents: DB['proctorEvents'] = [];

  const PER_QUESTION_SCORES = [9.0, 8.5, 8.6, 8.7, 8.4, 8.8, 8.5, 8.6, 8.4, 9.0];
  const answerSheets = Array.from({ length: students.length }, (_, i) => ({ id: `SHEET-00${i + 1}`, courseId: COURSE_ID, examId: 'EXAM-001', studentId: students[i].id, studentName: students[i].name, status: i === 0 ? '已阅' : '待阅', score: i === 0 ? 86.5 : null, comment: i === 0 ? '程序规范较好，证据链说明需补充。' : '', annotations: i === 0 ? [{ id: 'ANN-001', x: 0.18, y: 0.22, w: 0.24, h: 0.08, color: '#C62828', note: '此处缺少见证人签名说明', questionId: questions[0].id }] : [], image: svgData(`${students[i].name} · 手写答卷`, '#5B6675'), answers: questions.slice(0, 10).map((q, qi) => ({ questionId: q.id, answer: ['A','B','C','D','A','B','C','A','D','B'][qi], score: i === 0 ? PER_QUESTION_SCORES[qi] : null })) }));
  const reviewQuestion = questions.find((question) => question.id === 'Q-0355')!;
  const reviewAnswer = '首先分别询问参与人员，记录各自的辨认依据及观察条件。其次核对辨认笔绿，注明时间、在场人员和各次辨认的结果。最后列出尚未确认的情况，保留原始记录和材料，以便复核。';
  papers.push({
    id: 'PAPER-REVIEW-PRACTICE', courseId: COURSE_ID, name: '主观题阅卷练习卷', setNo: 0,
    questionCount: 1, repeatRateRequested: 0, repeatRateActual: 0, repeatRateBasis: 'cross_set',
    crossSetRepeatRate: 0, intraSetRepeatRate: 0, sharedCount: 0,
    items: [{ questionId: reviewQuestion.id, orderNo: 1 }], seed: DEMO_SEED, createdAt: at(-1440)
  });
  exams.push({
    id: 'EXAM-REVIEW-PRACTICE', courseId: COURSE_ID, name: '主观题阅卷练习', paperId: 'PAPER-REVIEW-PRACTICE',
    startAt: at(-1440), endAt: at(-1410), ipAllowlist: [], accessCode: '', codeExpiresAt: at(-1410),
    seed: DEMO_SEED, status: '已结束', durationMin: 30
  });
  answerSheets.unshift({
    id: 'SHEET-REVIEW-PRACTICE', courseId: COURSE_ID, examId: 'EXAM-REVIEW-PRACTICE',
    studentId: students[0].id, studentName: students[0].name, status: '待阅', score: null, comment: '',
    annotations: [], image: '', answers: [{ questionId: reviewQuestion.id, answer: reviewAnswer, score: null }]
  });

  const peerAssignments = Array.from({ length: students.length }, (_, i) => ({ id: `PEER-00${i + 1}`, courseId: COURSE_ID, studentId: students[i].id, reviewerCount: 4, submittedCount: i === 0 ? 4 : i === 1 ? 3 : 2, score: [88.5, 55.2, 57.8][i], teacherScore: [90, 58, 60][i] }));

  const assignmentContents = [
    '现场保护是勘查工作的第一步。到达现场后应当立即划定保护范围，设置警戒带，禁止无关人员进入。现场访问应当及时进行，重点了解案件发现经过、现场变动情况和可疑人员。现场勘验应当依法制作笔录，对痕迹物证进行固定提取，保证证据保管链完整。',
    '侦查实验应当依照法定程序进行，在与原事件相似条件下重复试验。实验前应当制定方案，明确目的、方法和安全措施。实验中应当禁止有伤风化、侮辱人格或者有危险的行为。实验应当制作笔录，由参加人员签名。',
    '讯问犯罪嫌疑人应当保障其饮食和休息权利，全程同步录音录像，不得以威胁、引诱、欺骗等非法方法获取口供。讯问笔录应当交被讯问人核对，确认无误后签名捺指印。对未成年人讯问应当通知法定代理人到场。'
  ];
  const assignments = assignmentContents.map((content, i) => ({ id: `ASSIGN-00${i + 1}`, courseId: COURSE_ID, studentId: students[i % students.length].id, studentName: students[i % students.length].name, title: ['现场保护与访问作业','侦查实验组织作业','讯问规范作业'][i], content, submittedAt: at(-180 + i * 20) }));
  // 每份作业的命中句必须是自身正文的连续子串；start/end 由正文实际位置推导，避免手工偏移错位（D-01）。
  const dedupHitSpecs: Record<number, Omit<DedupHit, 'id' | 'start' | 'end'>[]> = {
    0: [
      { library: 'BOOK', sentence: '现场保护是勘查工作的第一步。', sourceType: '图书', sourceTitle: '刑事侦查学教程', sourceSnippet: '现场保护是勘查工作的第一步，应当立即划定保护范围。', similarity: 0.93 },
      { library: 'NON_BOOK', sentence: '现场访问应当及时进行，重点了解案件发现经过', sourceType: '期刊', sourceTitle: '侦查实务研究', sourceSnippet: '现场访问应及时开展，重点了解案件发现经过与现场变动。', similarity: 0.81 },
      { library: 'LAW', sentence: '现场勘验应当依法制作笔录', sourceType: '法律法规', sourceTitle: '刑事诉讼法', sourceSnippet: '勘验、检查应当制作笔录，由参加勘验、检查的人和见证人签名。', similarity: 0.76 },
      { library: 'SELF', sentence: '保证证据保管链完整。', sourceType: '自建库', sourceTitle: '本校课程作业库', sourceSnippet: '证据保管链应完整记录提取、封装、送检各环节。', similarity: 0.66 }
    ],
    2: [
      { library: 'BOOK', sentence: '讯问犯罪嫌疑人应当保障其饮食和休息权利', sourceType: '图书', sourceTitle: '刑事侦查学教程', sourceSnippet: '讯问应当保障犯罪嫌疑人的饮食和休息权利。', similarity: 0.88 },
      { library: 'LAW', sentence: '全程同步录音录像', sourceType: '法律法规', sourceTitle: '刑事诉讼法', sourceSnippet: '讯问犯罪嫌疑人，应当全程同步录音录像。', similarity: 0.72 },
      { library: 'SELF', sentence: '对未成年人讯问应当通知法定代理人到场。', sourceType: '自建库', sourceTitle: '本校课程作业库', sourceSnippet: '对未成年人讯问，应当通知法定代理人到场。', similarity: 0.69 }
    ]
  };
  const dedupReports: DedupReport[] = assignments.map((a, i) => {
    const hitSpecs = dedupHitSpecs[i] ?? [];
    if (!hitSpecs.length) return { id: `DEDUP-00${i + 1}`, assignmentId: a.id, courseId: COURSE_ID, library: 'ALL', overallRate: 0, segmentRates: [{ label: '全文', rate: 0 }], hits: [], createdAt: at(-100 + i), version: 1 };
    const hits: DedupHit[] = hitSpecs.map((spec, idx) => {
      const start = a.content.indexOf(spec.sentence);
      if (start < 0) throw new Error(`种子数据错误：查重命中句不在作业 ${a.id} 正文中`);
      return { ...spec, id: `HIT-${i}-${idx + 1}`, start, end: start + spec.sentence.length };
    });
    const segmentRates = hits.map((h, idx) => ({ label: `第 ${idx + 1} 段 · ${h.sentence.slice(0, 10)}${h.sentence.length > 10 ? '…' : ''}`, rate: Math.round(h.similarity * 1000) / 10 }));
    const overall = Math.round((segmentRates.reduce((s, x) => s + x.rate, 0) / segmentRates.length) * 10) / 10;
    return { id: `DEDUP-00${i + 1}`, assignmentId: a.id, courseId: COURSE_ID, library: 'ALL', overallRate: overall, segmentRates, hits, createdAt: at(-100 + i), version: 1 };
  });

  const warnings = [
    { id: 'WARN-01', courseId: COURSE_ID, studentId: 'STU-02', studentName: '李明', score: 55.2, weakPoint: '现场勘验', status: '待下发', notifiedAt: null },
  ];
  const notifications = [
    { id: 'NOTICE-0001', courseId: COURSE_ID, userId: 'STU-02', title: '督学提醒', body: '你的综合成绩低于预警阈值，请关注现场勘验薄弱项并完成补学任务。', at: at(-60), read: false, warningId: 'WARN-01' },
    { id: 'NOTICE-0002', courseId: COURSE_ID, userId: 'STU-01', title: '课程更新', body: '第三章侦查措施新增 1 个任务点，请按顺序学习。', at: at(-30), read: false, warningId: null }
  ];
  const dimensions = [{ id: 'DIM-001', courseId: COURSE_ID, name: '视频完成率', expression: 'video_completion', enabled: true, value: '78.5%' }, { id: 'DIM-002', courseId: COURSE_ID, name: '作业平均分', expression: 'homework_avg', enabled: true, value: '81.2' }];

  const zhParagraphs = [
    '刑事侦查学是研究侦查活动规律、侦查措施与证据运用的应用性学科。课程以证据为核心，贯通现场勘查、侦查措施、讯问与证据审查等环节。',
    '现场保护是侦查工作的起点。先期到达现场的民警应当立即划定保护范围，设置警戒，禁止无关人员进入，并记录现场的原始状态。',
    '现场访问应当及时、个别进行，重点了解案件发现经过、现场变动情况、可疑人员与物品，并依法制作访问笔录。',
    '现场勘验应当依照法定程序进行，运用照相、录像、绘图、提取等方法固定痕迹物证，保证证据的客观性与保管链完整。',
    '侦查实验用于验证案件中的特定事实。实验应当在与原事件相似条件下进行，制定安全预案，禁止有伤风化或者危险的行为。',
    '技术侦查措施应当严格依照法定条件和审批权限适用，电子数据提取应当保证完整性、真实性与可追溯性。',
    '讯问犯罪嫌疑人应当保障其合法权利，全程同步录音录像，禁止以威胁、引诱、欺骗等非法方法获取口供。',
    '证据审查应当围绕合法性、真实性与关联性展开，对非法证据依法排除，对证据链薄弱环节进行补强。',
    '案件串并应当综合痕迹物证、作案手段、时空关联与电子数据等多维信息，避免仅凭单一特征作出判断。',
    '课程实训以真实案例为蓝本，通过模拟现场、角色扮演与复盘研讨，训练学生的程序意识、证据意识与处置能力。'
  ];
  const EN_TITLES = ['Introduction to Criminal Investigation','Evidence-Based Investigation','Scene Protection and First Response','Witness Interviewing','Crime Scene Examination','Trace Evidence Collection','Biological Evidence and Chain of Custody','Digital Evidence Integrity','Investigative Experiments','Technical Surveillance Oversight','Interrogation Preparation','Lawful Interviewing','Evidence Legality Review','Authenticity and Relevance','Evidence Chain Construction','Case Linking and Collaboration'];
  const makePages = (count: number, lang: 'zh' | 'en'): LiteraturePage[] => Array.from({ length: count }, (_, i) => ({ pageNo: i + 1, title: lang === 'zh' ? `第 ${i + 1} 页 · ${['绪论','现场保护','现场访问','现场勘验','侦查措施','讯问规范','证据审查'][i % 7]}` : `${i + 1}. ${EN_TITLES[i % EN_TITLES.length]}`, paragraphs: lang === 'zh' ? [zhParagraphs[i % zhParagraphs.length], zhParagraphs[(i + 3) % zhParagraphs.length]] : ['Criminal investigation is an applied discipline that studies the patterns of investigative activity, investigative measures and the use of evidence.', 'Scene protection is the starting point of investigation. Officers should immediately define the protected area, set up cordons and record the original condition of the scene.', 'Evidence review should focus on legality, authenticity and relevance, and weak links in the evidence chain should be strengthened.'] }));
  const wordCloud = [
    { term: '侦查员', type: 'person' as const, count: 18, pages: [1,2,5,8], context: '侦查员应当依法开展现场处置。' },
    { term: '见证人', type: 'person' as const, count: 12, pages: [3,6,9], context: '勘验检查应当有见证人签名。' },
    { term: '云南警官学院', type: 'org' as const, count: 9, pages: [1,10], context: '云南警官学院侦查学院课程团队。' },
    { term: '公安机关', type: 'org' as const, count: 15, pages: [2,4,7], context: '公安机关应当依法立案侦查。' },
    { term: '昆明', type: 'place' as const, count: 6, pages: [4,8], context: '昆明市某区发生入室盗窃案。' },
    { term: '现场', type: 'place' as const, count: 31, pages: [2,3,4,5], context: '现场保护与现场访问是勘查基础。' },
    { term: '证据链', type: 'org' as const, count: 11, pages: [6,9,12], context: '证据链应当完整闭合。' },
    { term: '讯问室', type: 'place' as const, count: 7, pages: [7,11], context: '讯问室内应当全程同步录音录像。' }
  ];
  const literatureBase = (id: string, title: string, authors: string, language: 'zh' | 'en', pageCount: number, category: string): Literature => ({
    id, courseId: COURSE_ID, title, authors, language, pageCount, category, status: 'parsed',
    documentKind: language === 'zh' ? 'handout' : 'paper', pdfFileName: language === 'zh' ? HANDOUT_PDF_NAME : 'Criminal_Investigation_Practical_Guide.pdf',
    pages: language === 'zh' ? HANDOUT_PAGES : makePages(pageCount, language),
    defaultQuestions: ['本文的核心研究问题是什么？','现场保护与证据固定的关系是什么？','文章提出了哪些程序规范建议？','研究方法与样本有哪些局限？'],
    wordCloud, summaries: [
      { chapter: '第一章 绪论', text: '本章界定刑事侦查学的研究对象，提出以证据为核心的侦查观。', pages: [1,2,3] },
      { chapter: '第二章 现场勘查', text: '本章讨论现场保护、现场访问与现场勘验的规范流程。', pages: [4,5,6,7] },
      { chapter: '第三章 侦查措施', text: '本章分析调查访问、侦查实验与技术侦查的适用条件。', pages: [8,9,10,11] },
      { chapter: '第四章 证据审查', text: '本章提出证据链审查与非法证据排除的操作要点。', pages: [12,13,14] }
    ],
    mindmap: '# 刑事侦查学\n## 现场勘查\n### 现场保护\n### 现场访问\n### 现场勘验\n## 侦查措施\n### 调查访问\n### 侦查实验\n## 证据审查\n### 合法性\n### 真实性\n### 关联性',
    generatedQuizzes: Array.from({ length: 6 }, (_, i) => ({ id: `LQ-${id}-${i + 1}`, chapter: ['第一章','第二章','第三章','第四章'][i % 4], type: i % 3 === 0 ? '单选' : i % 3 === 1 ? '多选' : '判断', stem: ['现场保护的首要任务是什么？','现场访问应当遵循哪些原则？','侦查实验应当满足什么条件？','讯问录音录像的要求是什么？','证据审查包括哪些维度？','案件串并可以依据哪些信息？'][i], options: ['依法固定并记录','直接清理现场','仅口头报告','等待媒体到场'], answer: i % 3 === 2 ? '正确' : 'A', page: [2,4,7,9,12,14][i] })),
    translation: language === 'en' ? [
      { source: 'Scene protection is the starting point of investigation.', target: '现场保护是侦查工作的起点。', page: 2 },
      { source: 'Evidence review should focus on legality, authenticity and relevance.', target: '证据审查应当围绕合法性、真实性与关联性展开。', page: 6 },
      { source: 'Interrogation should be recorded synchronously throughout the process.', target: '讯问应当全程同步录音录像。', page: 9 }
    ] : [],
    aiGenerated: true, reviewStatus: 'approved'
  });
  const literatures = [
    literatureBase('LIT-001', HANDOUT_TITLE, '云南警官学院侦查学院课程团队', 'zh', 18, '课程讲义'),
    literatureBase('LIT-002', 'Criminal Investigation and Evidence Review: A Practical Guide', 'Academic Research Team', 'en', 16, '英文文献')
  ];
  const chains: StarChain[] = [
    { id: 'CHAIN-01', courseId: COURSE_ID, name: '现场勘查教学研究团队链', type: 'team', owner: 'T-01', published: true, subscribers: 0, description: '团队共享现场勘查教学资源与研究进展。', resources: [{ id: 'CR-01', resourceType: '本地文件', title: '现场勘查规范汇编', meta: 'PDF · 2.4 MB' }, { id: 'CR-02', resourceType: '文献工具', title: '现场勘查文献 BibTeX', meta: 'BibTeX · 18 条' }], messages: [{ id: 'CM-01', author: 'T-01', content: '本周研讨聚焦现场保护规范。', at: at(-90) }, { id: 'CM-02', author: 'STU-01', content: '已上传课程讲义供参考。', at: at(-80) }] },
    { id: 'CHAIN-02', courseId: COURSE_ID, name: '证据审查专题链', type: 'team', owner: '课程研究组', published: true, subscribers: 0, description: '围绕证据链与非法证据排除的专题资源。', resources: [{ id: 'CR-03', resourceType: '学术检索', title: '证据链研究文献 12 篇', meta: '本地检索' }], messages: [{ id: 'CM-03', author: 'T-01', content: '检索结果已加入链内。', at: at(-70) }] },
    { id: 'CHAIN-03', courseId: COURSE_ID, name: '我的侦查措施笔记', type: 'personal', owner: 'T-01', published: false, subscribers: 0, description: '个人文献与案例摘录。', resources: [{ id: 'CR-04', resourceType: '网址解析', title: '侦查措施研究专题', meta: '本地样例' }], messages: [] },
    { id: 'CHAIN-04', courseId: COURSE_ID, name: '讯问规范个人链', type: 'personal', owner: 'T-01', published: false, subscribers: 0, description: '讯问规范与案例复盘。', resources: [{ id: 'CR-05', resourceType: '本地文件', title: '讯问笔录模板', meta: 'DOCX · 120 KB' }], messages: [] }
  ];
  const deliverables = [
    { id: 'DEL-001', courseId: COURSE_ID, name: '现场勘查教学研究报告', type: '报告', status: '已完成', updatedAt: at(-200), content: '## 教学目标\n识别需要优先固定的现场信息。\n## 教学活动\n先观察现场平面图并记录原始状态，再以小组为单位复核保护范围。\n## 评价依据\n记录完整性、程序合规性与组内复核质量。' },
    { id: 'DEL-002', courseId: COURSE_ID, name: '证据审查专题幻灯片', type: '幻灯片', status: '已完成', updatedAt: at(-150), content: '## 证据审查\n围绕合法性、真实性与关联性开展审查。\n## 保管链复核\n核对每次提取、封装、移交和送检的时间及责任人。' },
    { id: 'DEL-003', courseId: COURSE_ID, name: '讯问规范教学设计', type: '教案', status: '草稿', updatedAt: at(-90), content: '## 课前阅读\n阅读本章关于程序告知的规定。\n## 课堂讨论\n分析如何保障陈述的自愿性并完整记录告知过程。\n## 课后练习\n对照课程笔录模板完成一次规范性审查。' }
  ];
  const researchJobs: DB['researchJobs'] = [
    { id: 'JOB-R01', courseId: COURSE_ID, name: '多篇文献速览', status: 'succeeded', progress: 100, createdAt: at(-40), message: '已生成 2 篇文献速览' },
    { id: 'JOB-R02', courseId: COURSE_ID, name: '知识图谱抽取', status: 'running', progress: 62, createdAt: at(-15), message: '正在抽取概念与共现关系' }
  ];

  const boards: ExhibitionBoard[] = Array.from({ length: 40 }, (_, i) => {
    const pathOrder = i < 4 ? i + 1 : null;
    const zones = ['现场勘查','侦查措施','讯问规范','证据审查'];
    return { id: `BRD-${pad(i + 1)}`, courseId: COURSE_ID, zone: pathOrder ? zones[i] : zones[i % 4], pathOrder, title: pathOrder ? `${zones[i]}导览展板` : `${zones[i % 4]}自由展板 ${i + 1}`, brief: `本展板展示${zones[i % 4]}的教学目标、关键知识点与实训成果，配有讲解词与课程资料入口。`, narration: `欢迎来到${zones[i % 4]}展区。本展板介绍该模块的核心知识、教学方法与评价方式。`, status: '已发布', imageHint: `展板示意图 ${i + 1}` };
  });
  const mediaDocs = [{
    id: 'MDOC-001', courseId: COURSE_ID, name: '现场保护学习笔记', status: 'published' as const, updatedAt: at(-30),
    blocks: [
      { id: 'BLK-001', type: 'heading' as const, text: '现场保护：图文混排内容' },
      { id: 'BLK-002', type: 'text' as const, text: '现场保护是勘查工作的第一步。到达现场后应立即划定保护范围、设置警戒，并记录现场原始状态。' },
      { id: 'BLK-003', type: 'image' as const, url: svgData('现场保护示意'), caption: '图 1 · 现场警戒范围示意' },
      { id: 'BLK-004', type: 'video' as const, url: '', caption: '现场保护要点 · 素材待上传' },
      { id: 'BLK-005', type: 'audio' as const, url: '', caption: '展板讲解词 · 素材待上传' },
      { id: 'BLK-006', type: 'quiz' as const, text: '现场保护的第一步是什么？', options: ['划定警戒范围并记录原始状态', '直接进入现场', '先清理现场'], answer: '划定警戒范围并记录原始状态' }
    ]
  }];
  const benchmarks = [
    { id: 'BM-01', name: '刑事侦查学', school: '中国人民公安大学', dimensions: { content: 95, resource: 92, teaching: 90, technology: 88 }, source: '公开课程资料', note: '内容维度领先' },
    { id: 'BM-02', name: '侦查学原理', school: '中国刑事警察学院', dimensions: { content: 92, resource: 88, teaching: 89, technology: 85 }, source: '公开课程资料', note: '实训体系完整' },
    { id: 'BM-03', name: '犯罪现场勘查', school: '西南政法大学', dimensions: { content: 88, resource: 86, teaching: 87, technology: 84 }, source: '公开课程资料', note: '案例资源丰富' },
    { id: 'BM-04', name: '证据法学', school: '中国政法大学', dimensions: { content: 90, resource: 89, teaching: 86, technology: 83 }, source: '公开课程资料', note: '证据审查深入' },
    { id: 'BM-05', name: '侦查讯问学', school: '云南警官学院', dimensions: { content: 85, resource: 82, teaching: 84, technology: 80 }, source: '校内课程', note: '区域特色鲜明' }
  ];
  const compliance = [
    ['CMP-01','平台安全等级保护','测评在准备中，材料由合规负责人提供'],
    ['CMP-02','传输链路 TLS 证书','等待运维提供证书链与扫描报告'],
    ['CMP-03','数据不出境与不用于第三方训练','需合规配置截图与第三方清单'],
    ['CMP-04','统一身份认证对接','等待学校统一认证平台联调'],
    ['CMP-05','AI 生成内容标识与审核','已有页面与审核记录模板，真实审核证据待补'],
    ['CMP-06','教务数据同步','等待教务系统开放接口']
  ].map(([code,title,note]) => ({ code, title, status: 'pending' as const, evidencePath: null, owner: '合规负责人（待指定）', note, updatedAt: at(-10) }));
  const aiGenerations = [
    { id: 'AI-001', courseId: COURSE_ID, title: '知识图谱 AI 生成建议', module: '知识图谱', source: 'cached' as const, aiGenerated: true, reviewStatus: 'approved' as const, reviewer: '审核员', reviewedAt: at(-20), note: '已审核的课程建议' },
    { id: 'AI-002', courseId: COURSE_ID, title: '知识库问答：现场保护要求', module: '课程知识库', source: 'cached' as const, aiGenerated: true, reviewStatus: 'pending' as const, reviewer: null, reviewedAt: null, note: '等待责任教师审核' },
    { id: 'AI-003', courseId: COURSE_ID, title: 'AI 实践评分反馈草稿', module: 'AI 实践空间', source: 'cached' as const, aiGenerated: true, reviewStatus: 'rejected' as const, reviewer: '审核员', reviewedAt: at(-15), note: '审核意见：反馈表述需修订' }
  ];
  const tenderItems: DB['tenderItems'] = [
    ...Array.from({ length: 12 }, (_, i) => ({ id: `TR-STAR-${pad(i + 1, 2)}`, tier: 'star' as const, weight: 1, title: `★ 指标 ${i + 1}`, clause: '待核对（招标文件原件未随本节点提供）', response: '待核对', status: '待核对' })),
    ...Array.from({ length: 19 }, (_, i) => ({ id: `TR-TRI-${pad(i + 1, 2)}`, tier: 'triangle' as const, weight: 1, title: `▲ 指标 ${i + 1}`, clause: '待核对', response: '待核对', status: '待核对' })),
    ...Array.from({ length: 9 }, (_, i) => ({ id: `TR-NOR-${pad(i + 1, 2)}`, tier: 'normal' as const, weight: 1, title: `一般技术指标 ${i + 1}`, clause: '待核对', response: '待核对', status: '待核对' })),
    ...['知识图谱','岗位能力图谱','任务与闯关','虚拟展厅','课程知识库','富媒体课程制作','视频任务点','3D 模型与热点','课堂与考勤','AI 实践空间','组卷与阅卷','作业智能查重','文献阅读','知识星链'].map((t, i) => ({ id: `TR-DEMO-${pad(i + 1, 2)}`, tier: 'demo' as const, weight: i < 3 ? 3 : i < 9 ? 6 : 7, title: `● 功能核验：${t}`, clause: '功能条款以采购文件为准', response: '页面已提供；现场操作待验收', status: '待验收' }))
  ];

  const procedureChapters: Chapter[] = [
    { id: 'CH-PROCEDURE-01', courseId: SHELL_ID, parentId: null, name: '证据收集与审查', level: 1, orderNo: 1 },
    { id: 'SEC-PROCEDURE-01', courseId: SHELL_ID, parentId: 'CH-PROCEDURE-01', name: '证据审查与材料交接', level: 2, orderNo: 1 },
  ];
  const procedurePoints: KnowledgePoint[] = [
    { id: 'KP-PROCEDURE-01', courseId: SHELL_ID, chapterId: 'CH-PROCEDURE-01', sectionId: 'SEC-PROCEDURE-01', name: '证据审查与材料交接', description: '审查证据来源、提取记录及交接记录之间的一致性，保持材料可追溯。', resourceIds: ['VID-PROCEDURE-01'], tags: ['证据审查', '材料交接'], category: '程序性', level: 3, orderNo: 1, relatedKpIds: [] },
  ];

  return {
    courses, chapters: [...chapters, ...sections, ...procedureChapters], kps: [...kps, ...procedurePoints], graphs, problems, jobGroups, jobs, projects, tasks, taskPoints, taskGroups, gates, tiers,
    students, progress, records, scores, resources, videoAssets, assetSpecs, documents, qaPairs, publicItems, decks, attendance, practice, models: [...createTeachingModels(COURSE_ID), ...models], practiceAssets,
    questions, papers, exams, proctorEvents, answerSheets, aiGrades: [], mediaDocs, pptxDecks: [], peerWeights: [{ id: 'PW-001', courseId: COURSE_ID, teacherWeight: 40, studentWeight: 30, participationWeight: 30 }], peerAssignments,
    assignments, dedupReports, warnings, notifications, dimensions, imports: [], literatures, chains, deliverables, researchJobs, boards, benchmarks, compliance, aiGenerations, tenderItems,
    kpRelations: [
      { id: 'KPR-01', courseId: COURSE_ID, fromKpId: 'KP-001', toKpId: 'KP-006', relation: '前后衔接' },
      { id: 'KPR-02', courseId: COURSE_ID, fromKpId: 'KP-012', toKpId: 'KP-023', relation: '证据关联' }
    ],
    classroomActivities: [], classroomResponses: [], classroomMessages: [],
    enrollmentCampaigns: [{ id: 'ENR-001', courseId: COURSE_ID, taskId: 'TASK-03', mode: 'review', capacity: 3, deadline: at(1440), inviteeIds: students.map((student) => student.id), createdAt: at(-60) }],
    enrollments: [],
    notificationsRead: {},
    meta: {
      seedVersion: SEED_VERSION, schemaVersion: SCHEMA_VERSION, teachingNow: TEACHING_NOW, classId: CLASS_ID,
      kbSync: { lastSyncAt: TEACHING_NOW, mode: 'initial', version: 1, appliedBatches: 0 },
      kbIncrementalQueue: [
        { documentId: 'DOC-001', chunks: [
          { id: 'CHUNK-1-23', documentId: 'DOC-001', title: '现场保护范围动态调整补充', content: '现场保护范围应随勘查进展动态调整，中心现场与外围关联区域分别设置警戒，并记录调整时间与原因。', pageStart: 24, pageEnd: 25, contentHash: 'hash-doc1-new-23', orderNo: 23 },
          { id: 'CHUNK-1-24', documentId: 'DOC-001', title: '痕迹物证防污染补充', content: '提取不同类别痕迹应更换工具与手套，避免交叉污染；对生物物证应低温保存并及时送检。', pageStart: 25, pageEnd: 26, contentHash: 'hash-doc1-new-24', orderNo: 24 }
        ] },
        { documentId: 'DOC-002', chunks: [
          { id: 'CHUNK-2-19', documentId: 'DOC-002', title: '现场访问笔录补正规则', content: '访问笔录出现笔误时应当由被访问人确认并签名，不得直接涂改；补充访问应另行制作笔录。', pageStart: 20, pageEnd: 21, contentHash: 'hash-doc2-new-19', orderNo: 19 }
        ] }
      ],
      warningThreshold: 60, boardTarget: 40, microcourseEnabled: true,
      lastSyncAt: TEACHING_NOW, syncMode: 'initial', kbVersion: 1,
      attendancePolicy: { sceneEnter: true, videoNodes: true, strategy: 'interval', intervalSec: 600, randomRange: [300, 900], failurePolicy: 'continue_with_exception', recognition: 'manual' }
    }
  };
}
