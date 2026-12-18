import type { DB, TierRule } from '@/types/domain';

export type TierValidation = { ok: true } | { ok: false; code: string; message: string };

/** 两档真实绑定不变量：仅 2 档、任务点存在且无交集、合计 6、分数区间覆盖 0–100。 */
export function validateTierBinding(db: DB, cid: string, incoming: TierRule[]): TierValidation {
  if (incoming.length !== 2) return { ok: false, code: 'TIER_COUNT_INVALID', message: '高阶分层必须为 2 档' };
  const courseTp = new Set(db.taskPoints.filter((t) => t.courseId === cid).map((t) => t.id));
  const seen = new Set<string>();
  for (const tier of incoming) {
    for (const id of tier.taskPointIds) {
      if (!courseTp.has(id)) return { ok: false, code: 'TIER_REFERENCE_INVALID', message: `分层集合引用了不存在的任务点 ${id}，请刷新后重选` };
      if (seen.has(id)) return { ok: false, code: 'TIER_OVERLAP', message: '两档分层集合存在重叠任务点，请取消重复项' };
      seen.add(id);
    }
  }
  if (seen.size !== 6) return { ok: false, code: 'TIER_TOTAL_INVALID', message: `两档集合合计必须为 6 个任务点，当前 ${seen.size} 个` };
  const ranges = [...incoming].sort((a, b) => a.minScore - b.minScore);
  if (ranges[0].minScore !== 0 || ranges[1].maxScore !== 100 || ranges[0].maxScore !== ranges[1].minScore) {
    return { ok: false, code: 'TIER_RANGE_INVALID', message: '分数区间必须覆盖 0–100，且不重叠、不留空档' };
  }
  return { ok: true };
}

export function tierIntersection(tiers: { taskPointIds: string[] }[]): number {
  const seen = new Set<string>();
  let dup = 0;
  for (const t of tiers) for (const id of t.taskPointIds) { if (seen.has(id)) dup += 1; else seen.add(id); }
  return dup;
}

/** 学生可见任务点：21 个非分层任务 + 本人档 3 个；另一档不下发。 */
export function visibleTaskPointIds(db: DB, tier: TierRule | null, allIds: string[]): string[] {
  const tiered = new Set(db.tiers.flatMap((t) => t.taskPointIds));
  const base = allIds.filter((id) => !tiered.has(id));
  return [...base, ...(tier?.taskPointIds ?? [])];
}
