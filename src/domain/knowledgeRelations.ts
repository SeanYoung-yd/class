import type { KnowledgeRelationType, KpRelation } from '@/types/domain';

export const KNOWLEDGE_RELATION_LABELS: Record<KnowledgeRelationType, string> = {
  prerequisite: '前置',
  successor: '后置',
  related: '关联',
  custom: '自定义',
};

export function isKnowledgeRelationType(value: unknown): value is KnowledgeRelationType {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(KNOWLEDGE_RELATION_LABELS, value);
}

export function knowledgeRelationType({ relation, relationType }: Pick<KpRelation, 'relation' | 'relationType'>): KnowledgeRelationType {
  if (relationType) return relationType;
  if (relation === '前置' || relation === '前后衔接') return 'prerequisite';
  if (relation === '后置') return 'successor';
  if (relation === '关联') return 'related';
  return 'custom';
}
