import type { TaskPoint } from '@/types/domain';

export type ManagedTaskPoint = Pick<TaskPoint, 'id' | 'name' | 'type' | 'sample'>;

export const TASK_POINT_GRADE_SAMPLES = [
  ['video', '现场保护教学视频', '观看时长', '08:36', '07:42'],
  ['doc', '现场保护规范文档', '阅读进度', '100%', '100%'],
  ['online_class', '现场勘查线上课堂', '在线时长', '43 分钟', '39 分钟'],
  ['offline_class', '现场勘查线下课堂', '签到状态', '已签到', '已签到'],
  ['discussion', '现场保护主题讨论', '发帖数', '4 条', '3 条'],
  ['survey', '现场保护问卷', '问卷记录', '已提交', '已提交'],
  ['approval', '现场勘查外出审批', '审批状态', '已通过', '已通过'],
  ['custom', '现场保护自定义任务', '提交内容', '已整理课堂观察笔记。', '已提交小组讨论记录。']
] as const;

export const gradeSamplePointId = (index: number) => 'TP-EXAMPLE-' + String(index + 1).padStart(2, '0');
export const GRADE_SAMPLE_TASK_ID = 'TASK-GRADE-SAMPLES';

export interface TaskGradeRow {
  id: string;
  name: string;
  studentNo: string;
  score: number | null;
  submittedAt: string | null;
  status: 'completed' | 'pending' | 'started' | 'not_started';
  detail: string;
}
export interface TaskCheckinRow {
  id: string;
  name: string;
  studentNo: string;
  signedAt: string | null;
}

export interface TaskCheckinSession {
  id: string;
  code: string;
  startedAt: string;
  endsAt: string;
  endedAt: string | null;
  rows: TaskCheckinRow[];
  sample: boolean;
}

export const CHECKIN_SECONDS = 60;

export const SAMPLE_ROSTER = [
  { id: 'STU-01', name: '陈雨', studentNo: '20261001' },
  { id: 'STU-02', name: '李明', studentNo: '20261002' },
  { id: 'SAMPLE-STU-03', name: '王强', studentNo: '20261003' }
] as const;

const SAMPLE_GRADES: Record<(typeof TASK_POINT_GRADE_SAMPLES)[number][0], readonly (readonly [number | null, TaskGradeRow['status']])[]> = {
  video: [[96, 'completed'], [89, 'completed'], [84, 'completed']],
  doc: [[100, 'completed'], [94, 'completed'], [null, 'started']],
  online_class: [[90, 'completed'], [null, 'pending'], [null, 'not_started']],
  offline_class: [[98, 'completed'], [88, 'completed'], [76, 'completed']],
  discussion: [[94, 'completed'], [83, 'completed'], [null, 'pending']],
  survey: [[88, 'completed'], [null, 'not_started'], [null, 'started']],
  approval: [[92.6, 'completed'], [80, 'completed'], [null, 'not_started']],
  custom: [[91, 'completed'], [null, 'pending'], [null, 'pending']]
};

export function gradeSampleRows(point: ManagedTaskPoint): TaskGradeRow[] {
  const sample = TASK_POINT_GRADE_SAMPLES.find(([type]) => type === point.type);
  if (!point.sample || !sample) return [];
  return SAMPLE_ROSTER.map((student, index) => {
    const [score, status] = SAMPLE_GRADES[sample[0]][index];
    const submitted = status === 'completed' || status === 'pending';
    const activity = [sample[3], sample[4], '已提交记录'][index];
    return {
      ...student, score, status,
      submittedAt: submitted ? `2026-12-23T09:4${index + 1}:00+08:00` : null,
      detail: submitted ? sample[2] + ' · ' + activity : status === 'started' ? '已开始任务' : '尚未开始任务'
    };
  });
}
