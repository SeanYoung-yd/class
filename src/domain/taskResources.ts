import type { MediaBlock, VideoAsset } from '@/types/domain';

export type TaskResourceKind = 'knowledge' | 'slides' | 'document' | 'video';

export interface TaskResourceRef {
  courseId: string;
  kind: TaskResourceKind;
  id: string;
}

export interface TaskResourceEntry extends TaskResourceRef {
  name: string;
  courseName: string;
}

export interface TaskResourcePage {
  title: string;
  text: string;
}

export interface TaskResourcePreview {
  entry: TaskResourceEntry;
  pages: TaskResourcePage[];
  video?: VideoAsset;
  blocks?: MediaBlock[];
}

export const TASK_RESOURCE_KIND_LABEL: Record<TaskResourceKind, string> = {
  knowledge: '知识库文档',
  slides: '课程课件',
  document: '富媒体文档',
  video: '课程视频'
};

export function taskResourceKey(ref: TaskResourceRef) {
  return JSON.stringify([ref.courseId, ref.kind, ref.id]);
}
