import type { DB, Paper, PairDiff, Question } from '@/types/domain';

export const MAX_PAPER_RATE_PERCENT = 80;
export const PAPER_RATE_INPUT_MESSAGE = `重复率请输入 0%–${MAX_PAPER_RATE_PERCENT}% 的整数`;

export function isPaperRatePercent(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_PAPER_RATE_PERCENT;
}

export interface PaperPlan {
  ratePercent: number; setCount: number; n: number; k: number;
  diff: number; symmetricDiff: number; uniqueQuestionCount: number; bankAvailable: number;
}
export interface PaperBatch {
  id: string;
  papers: Omit<Paper, 'items'>[];
  createdAt: string;
  pairwise: PairDiff[];
  uniqueQuestionCount: number;
}
export type PlanResult =
  | { ok: true; plan: PaperPlan }
  | { ok: false; code: 'PAPER_RATE_INVALID' | 'PAPER_BANK_INSUFFICIENT'; message: string; details?: Record<string, unknown> };

/**
 * 给定重复率自动推导单套题量 n：
 * - r ∈ [0,80] 整数；
 * - k = n·r/100 必须为整数；
 * - 三套共享 k 道、每套独有 n−k 道，唯一题 k + 3(n−k) 不超过题库；
 * - 取 ≤100 的最大可行题量，保证题目覆盖与差异可解释。
 */
export function derivePaperPlan(input: { bankAvailable: number; ratePercent: number; setCount?: number; maxN?: number }): PlanResult {
  const setCount = input.setCount ?? 3;
  const rate = input.ratePercent;
  const bank = input.bankAvailable;
  const maxN = input.maxN ?? 100;
  if (!isPaperRatePercent(rate)) {
    return { ok: false, code: 'PAPER_RATE_INVALID', message: PAPER_RATE_INPUT_MESSAGE };
  }
  if (bank < 1) {
    return { ok: false, code: 'PAPER_BANK_INSUFFICIENT', message: '当前课程题库为空，请先建设题库', details: { bankAvailable: 0 } };
  }
  for (let n = Math.min(maxN, bank); n >= 1; n -= 1) {
    const k = (n * rate) / 100;
    if (!Number.isInteger(k)) continue;
    const required = k + setCount * (n - k);
    if (required <= bank) {
      return { ok: true, plan: { ratePercent: rate, setCount, n, k, diff: n - k, symmetricDiff: 2 * (n - k), uniqueQuestionCount: required, bankAvailable: bank } };
    }
  }
  return {
    ok: false, code: 'PAPER_BANK_INSUFFICIENT',
    message: rate === 0
      ? `当前题库只有 ${bank} 道可用题，生成 ${setCount} 套题目互不重复的试卷至少需要 ${setCount} 道，请扩充题库`
      : `当前题库 ${bank} 道，无法按 ${rate}% 生成 ${setCount} 套完整试卷；请降低重复率或扩充题库`,
    details: { bankAvailable: bank, ratePercent: rate, setCount }
  };
}

export interface GeneratedPapers {
  papers: Paper[]; pairwise: PairDiff[]; plan: PaperPlan;
  formula: string; diffDefinition: string;
}

export function generateAdaptivePapers(db: DB, input: { courseId: string; ratePercent: number; setCount?: number; seed?: number; idPrefix?: string; kpIds?: string[] }): { ok: true; data: GeneratedPapers } | { ok: false; code: string; message: string; details?: Record<string, unknown> } {
  const setCount = input.setCount ?? 3;
  const stems = new Set<string>();
  const bank = db.questions.filter((q) => {
    if (q.courseId !== input.courseId || (input.kpIds?.length && !input.kpIds.includes(q.kpId))) return false;
    const stem = q.stem.normalize('NFKC').replace(/\s+/g, '').trim();
    if (stems.has(stem)) return false;
    stems.add(stem);
    return true;
  });
  const planResult = derivePaperPlan({ bankAvailable: bank.length, ratePercent: input.ratePercent, setCount });
  if (!planResult.ok) return { ok: false, code: planResult.code, message: planResult.message, details: planResult.details };
  const plan = planResult.plan;
  const seed = input.seed ?? 20261209;
  // 洗牌保证同 r/seed 可复现；共享题与独有题分区，三套独有题互不重叠。
  const pool = [...bank].sort((a, b) => a.fingerprint.localeCompare(b.fingerprint));
  const ordered = deterministicShuffle(pool, seed);
  const shared = ordered.slice(0, plan.k);
  const rest = ordered.slice(plan.k);
  const papers: Paper[] = [];
  for (let s = 0; s < setCount; s += 1) {
    const unique = rest.slice(s * plan.diff, (s + 1) * plan.diff);
    const qs = [...shared, ...unique];
    papers.push({
      id: `${input.idPrefix ?? 'PAPER'}-R${plan.ratePercent}-${String.fromCharCode(65 + s)}-${seed}`, courseId: input.courseId,
      name: `刑事侦查学综合卷 ${String.fromCharCode(65 + s)}`, setNo: s + 1,
      questionCount: plan.n, repeatRateRequested: plan.ratePercent / 100, repeatRateActual: plan.k / plan.n,
      repeatRateBasis: 'cross_set', crossSetRepeatRate: plan.k / plan.n, intraSetRepeatRate: 0,
      sharedCount: plan.k, items: qs.map((q, i) => ({ questionId: q.id, orderNo: i + 1 })), seed: seed + s, createdAt: db.meta.teachingNow
    });
  }
  const pairwise: PairDiff[] = [];
  for (let i = 0; i < papers.length; i += 1) for (let j = i + 1; j < papers.length; j += 1) {
    const a = new Set(papers[i].items.map((x) => x.questionId));
    const b = new Set(papers[j].items.map((x) => x.questionId));
    const same = [...a].filter((x) => b.has(x)).length;
    pairwise.push({ pair: [papers[i].id, papers[j].id], same, diff: plan.n - same, uniqueToBase: plan.n - same, uniqueToTarget: plan.n - same, symmetricDiff: 2 * (plan.n - same) });
  }
  return {
    ok: true,
    data: {
      papers, pairwise, plan,
      formula: '共同题 = 题量 × 重复率；每套独有 = 题量 − 共同题；两套差异合计 = 2 × 每套独有',
      diffDefinition: '两套差异合计为两套各自独有题数之和；同一道共同题只计一次'
    }
  };
}

function deterministicShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let state = seed >>> 0;
  const rand = () => { state = (state + 0x6D2B79F5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = arr.length - 1; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

export function uniqueQuestionCheck(questions: Question[]): string | null {
  const stems = new Set<string>();
  const fps = new Set<string>();
  for (const q of questions) {
    if (stems.has(q.stem)) return `题干重复：${q.id}`;
    if (fps.has(q.fingerprint)) return `题目指纹重复：${q.id}`;
    stems.add(q.stem); fps.add(q.fingerprint);
  }
  return null;
}
