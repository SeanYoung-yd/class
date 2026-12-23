import type { TaskPointType } from '@/types/domain';

export const PRODUCT = {
  name: '智慧课程平台',
  mark: 'EduCourse',
  subtitle: 'AI 课程建设与教学运行平台',
  version: 'v1.0'
} as const;

export const TASK_POINT_TYPE_LABEL: Record<TaskPointType, string> = {
  video: '视频', doc: '文档', quiz: '测验', homework: '作业',
  checkin: '签到', discussion: '主题讨论', live: '直播', survey: '问卷', vote: '投票',
  quick_answer: '抢答', experiment: '实验', training: '实训', case: '案例',
  reading: '阅读', audio: '音频', image: '图片', external_link: '外部链接',
  course: '课程', chapter: '章节', knowledge: '知识点', offline_class: '线下课堂',
  online_class: '线上课堂', ai_practice: 'AI 实践', self_test: '自测',
  approval: '审批', task: '任务', custom: '自定义'
};

export const TASK_POINT_TYPE_ORDER: TaskPointType[] = [
  'video', 'doc', 'course', 'chapter', 'knowledge', 'offline_class', 'online_class',
  'discussion', 'ai_practice', 'homework', 'quiz', 'self_test', 'survey', 'approval',
  'task', 'custom', 'checkin'
];

export const TASK_POINT_GRADE_TYPES: ReadonlySet<TaskPointType> = new Set([
  'video', 'doc', 'online_class', 'offline_class', 'discussion', 'survey', 'approval', 'custom',
  'homework', 'live'
]);

export function taskPointTypeLabel(type: string): string {
  return (TASK_POINT_TYPE_LABEL as Record<string, string>)[type] ?? '课程内容';
}

export const LEARNING_STATUS_LABEL = {
  not_started: '未开始', in_progress: '进行中', completed: '已完成', failed: '未通过'
} as const;

export function learningStatusLabel(status?: string | null): string {
  if (status === 'completed') return '已完成';
  if (status === 'in_progress') return '进行中';
  if (status === 'failed') return '未通过';
  return '未开始';
}

export function publishLabel(published: boolean): string { return published ? '已发布' : '未发布'; }
export function noticeLabel(status: string): string { return status === '已下发' ? '已下发' : '待下发'; }
export const MATERIAL_LABEL = {
  empty: '素材待上传', pending: '待检测', passed: '检测通过', failed: '检测未通过'
} as const;
export function materialLabel(status?: string): string {
  if (status === 'passed') return '检测通过';
  if (status === 'failed') return '检测未通过';
  if (status === 'partial') return '待检测';
  return '素材待上传';
}
export const TIER_LABEL: Record<string, string> = { 'TIER-LOW': '基础强化', 'TIER-HIGH': '高阶拓展' };
export function tierLabel(id?: string | null, fallback = '基础强化'): string {
  if (!id) return fallback;
  return TIER_LABEL[id] ?? fallback;
}
export const REVIEW_LABEL = { pending: '待审核', approved: '已审核通过', rejected: '已驳回' } as const;
export function reviewLabel(status?: string): string {
  if (status === 'approved') return '已审核通过';
  if (status === 'rejected') return '已驳回';
  return '待审核';
}
export const SOURCE_LABEL: Record<string, string> = {
  course: '课程数据', manual: '本地上传', camera: '摄像头抓拍',
  upload: '本地上传', algorithm: '算法比对', preset: '课程数据'
};
export function sourceLabel(source?: string): string { return SOURCE_LABEL[source ?? ''] ?? '课程数据'; }

/** 通用业务状态显示：内部英文状态统一映射为中文，已是中文的业务状态原样显示。 */
const BUSINESS_STATUS_LABEL: Record<string, string> = {
  not_started: '未开始', in_progress: '进行中', completed: '已完成', failed: '未通过',
  queued: '排队中', running: '进行中', succeeded: '已完成', success: '已完成',
  pending: '待处理', approved: '已审核通过', rejected: '已驳回', draft: '草稿',
  published: '已发布', parsed: '已解析', provided: '已提供', not_applicable: '不适用'
};
export function businessValueLabel(status?: string | null, fallback = '待处理'): string {
  if (!status) return fallback;
  if (/[\u4e00-\u9fa5]/.test(status)) return status;
  return BUSINESS_STATUS_LABEL[status] ?? fallback;
}

export function statusTone(status?: string): 'gray' | 'blue' | 'green' | 'red' | 'orange' | 'locked' | 'unavailable' {
  if (status === 'locked' || status === '已锁定') return 'locked';
  if (status === 'unavailable' || status === '不可用') return 'unavailable';
  if (status === 'pending' || status === '待审核') return 'orange';
  if (status === 'running') return 'blue';
  if (status === 'success' || status === 'succeeded' || status === 'approved' || status === 'published') return 'green';
  if (status === 'completed' || status === '已完成') return 'green';
  if (status === 'in_progress' || status === '进行中') return 'blue';
  if (status === 'failed' || status === '未通过') return 'red';
  return 'gray';
}

/** 内部枚举只用于数据层与接口，页面必须经下列映射显示业务中文。 */
export const GRAPH_FORM_LABEL: Record<string, string> = {
  direct: '知识导图', network: '网状图', tree: '树状图', timeline: '时间轴',
  ring: '环形图', matrix: '矩阵图', fishbone: '鱼骨图', ladder: '思维阶梯'
};
export function graphFormLabel(form?: string | null): string {
  return GRAPH_FORM_LABEL[form ?? ''] ?? '知识导图';
}

export const LEARNING_EVENT_LABEL: Record<string, string> = {
  video_start: '开始观看', video_play: '继续播放', video_pause_resume: '暂停后继续',
  video_end: '观看结束', video_complete: '完成学习', video_completed: '完成学习',
  capture_enter: '进入抓拍', capture_video_start: '抓拍开始', capture_playing: '抓拍进行中',
  capture_pause: '抓拍暂停', capture_end: '抓拍结束',
  checkin: '签到', attendance_enter: '进入课程', progress_complete: '提交学习'
};
export function learningEventLabel(event?: string | null): string {
  return LEARNING_EVENT_LABEL[event ?? ''] ?? '学习活动';
}

export const LITERATURE_STATUS_LABEL: Record<string, string> = {
  parsed: '已解析', pending: '待解析', failed: '解析失败', partial: '解析中'
};
export function literatureStatusLabel(status?: string | null): string {
  return LITERATURE_STATUS_LABEL[status ?? ''] ?? '已解析';
}

export const QUESTION_TYPE_LABEL: Record<string, string> = {
  single: '单选', multiple: '多选', judge: '判断', short_answer: '简答'
};
export function questionTypeLabel(type?: string | null): string {
  return QUESTION_TYPE_LABEL[type ?? ''] ?? '简答';
}
export function questionTypeKey(label: string): string {
  return Object.keys(QUESTION_TYPE_LABEL).find((key) => QUESTION_TYPE_LABEL[key] === label) ?? '';
}

export const ROLE_LABEL: Record<string, string> = {
  teacher: '教师', student: '学生', course_admin: '课程管理员', maintenance: '维护人员'
};
export function roleLabel(role?: string | null): string {
  if (role && /[\u4e00-\u9fa5]/.test(role)) return role;
  return ROLE_LABEL[role ?? ''] ?? '访客';
}

export const ENROLL_MODE_LABEL: Record<string, string> = {
  open: '开放报名', review: '报名审核', info: '填报信息', invite: '定向邀请'
};
export function enrollModeLabel(mode?: string | null): string {
  return ENROLL_MODE_LABEL[mode ?? ''] ?? '报名审核';
}

export const PUBLISH_TARGET_LABEL: Record<string, string> = {
  class: '班级', group: '分组', individual: '个人'
};
export function publishTargetLabel(type?: string | null): string {
  return PUBLISH_TARGET_LABEL[type ?? ''] ?? '班级';
}

export const CHAIN_TYPE_LABEL: Record<string, string> = {
  team: '团队链', personal: '个人链'
};
export function chainTypeLabel(type?: string | null): string {
  return CHAIN_TYPE_LABEL[type ?? ''] ?? '团队链';
}

export const PRACTICE_TASK_TYPE_LABEL: Record<string, string> = {
  quiz: '答题闯关', match: '知识连线'
};
export function practiceTaskTypeLabel(type?: string | null): string {
  return PRACTICE_TASK_TYPE_LABEL[type ?? ''] ?? '答题闯关';
}

export const ATTENDANCE_STRATEGY_LABEL: Record<string, string> = {
  interval: '定时', random: '随机'
};
export function attendanceStrategyLabel(strategy?: string | null): string {
  return ATTENDANCE_STRATEGY_LABEL[strategy ?? ''] ?? '定时';
}

export const FAILURE_POLICY_LABEL: Record<string, string> = {
  continue_with_exception: '记录异常后继续', block: '不允许继续'
};
export function failurePolicyLabel(policy?: string | null): string {
  return FAILURE_POLICY_LABEL[policy ?? ''] ?? '记录异常后继续';
}

export const DIMENSION_EXPRESSION_LABEL: Record<string, string> = {
  video_completion: '视频完成率', homework_avg: '作业平均分', quiz_avg: '测验平均分',
  attendance_rate: '考勤到课率', dedup_rate: '作业相似度'
};
export function dimensionExpressionLabel(expression?: string | null): string {
  return DIMENSION_EXPRESSION_LABEL[expression ?? ''] ?? '考勤到课率';
}

export const AI_MODE_LABEL: Record<string, string> = {
  cached: '知识库检索', hybrid: '检索优先，规则补充', live: '模型服务（需接入）'
};
export const RECOGNITION_MODE_LABEL: Record<string, string> = {
  algorithm: '算法比对', manual: '人工核验'
};
export const CAPTURE_MODE_LABEL: Record<string, string> = {
  camera: '摄像头抓拍', upload: '本地上传'
};
export const ACADEMIC_SEARCH_LABEL: Record<string, string> = {
  local: '本地索引', remote: '外部服务（需接入）'
};
export const SSO_MODE_LABEL: Record<string, string> = {
  local: '本地账号', oidc: '统一身份认证（需接入）'
};

/** 由显示文案反查内部枚举值，避免把英文枚举写进 option 的 value 属性。 */
export function keyOfLabel<K extends string>(map: Record<K, string>, label: string, fallback: K): K {
  return (Object.keys(map) as K[]).find((key) => map[key] === label) ?? fallback;
}

export const RESOURCE_TYPE_LABEL: Record<string, string> = {
  video: '视频', pdf: '文档', doc: '文档', interactive: '互动内容',
  image: '图片', audio: '音频', link: '外部链接'
};
export function resourceTypeLabel(type?: string | null): string {
  return RESOURCE_TYPE_LABEL[type ?? ''] ?? '课程资料';
}

export const WORKSPACE_LABEL: Record<string, string> = {
  design: '课程设计', content: '内容资源', teaching: '教学运行', assessment: '考核评价', analytics: '学习分析', research: 'AI 科研助手', student: '我的学习', admin: '平台设置'
};

export const PAGE_SIZE = 20;
