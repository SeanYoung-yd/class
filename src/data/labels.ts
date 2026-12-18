import type { TaskPointType } from '@/types/domain';

export const PRODUCT = {
  name: 'EduCourse 智课平台',
  subtitle: 'AI 课程建设与教学运行平台',
  version: 'v2.0'
} as const;

export const TASK_POINT_TYPE_LABEL: Record<TaskPointType, string> = {
  video: '视频', doc: '文档', quiz: '测验', homework: '作业',
  checkin: '签到', discussion: '讨论', live: '直播', survey: '问卷', vote: '投票',
  quick_answer: '抢答', experiment: '实验', training: '实训', case: '案例',
  reading: '阅读', audio: '音频', image: '图片', external_link: '外部链接'
};

export const TASK_POINT_TYPE_ORDER: TaskPointType[] = [
  'video', 'doc', 'quiz', 'homework', 'checkin', 'discussion', 'live', 'survey', 'vote',
  'quick_answer', 'experiment', 'training', 'case', 'reading', 'audio', 'image', 'external_link'
];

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

export function statusTone(status?: string): 'gray' | 'blue' | 'green' | 'red' {
  if (status === 'completed' || status === '已完成') return 'green';
  if (status === 'in_progress' || status === '进行中') return 'blue';
  if (status === 'failed' || status === '未通过') return 'red';
  return 'gray';
}

export const WORKSPACE_LABEL: Record<string, string> = {
  design: '课程设计', content: '内容资源', teaching: '教学运行', assessment: '考核评价', analytics: '学习分析', research: 'AI 科研助手', student: '我的学习', admin: '平台设置'
};

export const PAGE_SIZE = 20;
