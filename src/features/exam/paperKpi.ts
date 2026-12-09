import type { Paper } from '@/types/domain';

/**
 * 试卷详情 KPI 以本卷 sharedCount（跨套共同题）为准，
 * 不能取 pairwise[0]：种子卷常排在比较列表首位，会把“与 PAPER-A 对比”误当成本次组卷结果（D-03）。
 */
export function paperKpi(paper: Pick<Paper, 'sharedCount' | 'questionCount'>) {
  const same = paper.sharedCount;
  const diff = paper.questionCount - same;
  return { same, diff, symmetricDiff: 2 * diff };
}
