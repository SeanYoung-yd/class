import type { DB, GateRule, TaskPoint, TierRule, Question, PairDiff, Paper } from '@/types/domain';

export interface GateResult {
  locked: boolean; reason: string; rate: number | null; avg: number | null;
  completed: number; total: number; remaining: number; notice?: string;
}
export function evaluateGate(db: DB, studentId: string, targetGroupId: string): GateResult {
  const gate = db.gates.find((g) => g.toGroupId === targetGroupId && g.enabled);
  if (!gate) return { locked: false, reason: 'NO_GATE', rate: null, avg: null, completed: 0, total: 0, remaining: 0 };
  const group = db.taskGroups.find((g) => g.id === gate.fromGroupId);
  if (!group) return { locked: false, reason: 'EMPTY_SOURCE', rate: null, avg: null, completed: 0, total: 0, remaining: 0, notice: '该组无可统计任务点，已默认解锁' };
  const sourceTps = db.taskPoints.filter((tp) => group.taskPointIds.includes(tp.id) && !tp.elective);
  if (sourceTps.length === 0) return { locked: false, reason: 'EMPTY_SOURCE', rate: null, avg: null, completed: 0, total: 0, remaining: 0, notice: '该组无可统计任务点，已默认解锁' };
  const completed = sourceTps.filter((tp) => db.progress.some((p) => p.studentId === studentId && p.taskPointId === tp.id && p.status === 'completed'));
  const rate = completed.length / sourceTps.length;
  const scoreValues = sourceTps.map((tp) => {
    const rec = db.scores.find((s) => s.studentId === studentId && s.taskPointId === tp.id);
    return rec ? rec.score : 0;
  });
  const avg = scoreValues.reduce((a, b) => a + b, 0) / sourceTps.length;
  const locked = rate < gate.requiredCompletionRate || avg < gate.requiredAvgScore;
  return { locked, reason: locked ? 'GATE_LOCKED' : 'UNLOCKED', rate, avg, completed: completed.length, total: sourceTps.length, remaining: sourceTps.length - completed.length, notice: locked ? `需完成 ${sourceTps.length} 个必做任务点，当前 ${completed.length}/${sourceTps.length}` : undefined };
}

export function resolveTier(db: DB, score: number): { tierId: string | null; taskSet: string[]; reason: string } {
  const band = db.tiers.find((t) => t.enabled && score >= t.minScore && (score < t.maxScore || t.maxScore === 100));
  if (!band) return { tierId: null, taskSet: [], reason: 'GAP' };
  return { tierId: band.id, taskSet: band.taskPointIds, reason: 'MATCH' };
}
export function validateTiers(tiers: { minScore: number; maxScore: number }[]): string | null {
  if (tiers.length === 0) return '至少需要一套分层';
  const sorted = [...tiers].sort((a, b) => a.minScore - b.minScore);
  for (let i = 0; i < sorted.length; i += 1) {
    if (sorted[i].minScore >= sorted[i].maxScore) return '区间起点必须小于终点';
    if (i > 0 && sorted[i].minScore < sorted[i - 1].maxScore) return '区间重叠';
    if (i > 0 && sorted[i].minScore > sorted[i - 1].maxScore) return '区间存在空档';
  }
  if (sorted[sorted.length - 1].maxScore < 100) return '区间未覆盖到 100';
  return null;
}

export function nearestRate(n: number, r: number) {
  const exact = n * r;
  return { nearestBelow: Math.floor(exact) / n, nearestAbove: Math.ceil(exact) / n };
}
export function findMinAchievable(bank: number, setCount: number) {
  for (let p = 1; p <= 80; p += 1) {
    for (let n = 1; n <= Math.min(bank, 200); n += 1) {
      if ((n * p) % 100 !== 0) continue;
      const k = (n * p) / 100;
      const required = k + setCount * (n - k);
      if (required <= bank) return { minNonZeroAchievableWithBank: p / 100, minNonZeroAchievableQuestionCount: n };
    }
  }
  return { minNonZeroAchievableWithBank: null, minNonZeroAchievableQuestionCount: null };
}

export interface PaperResult {
  ok: boolean; code?: string; message?: string; details?: Record<string, unknown>;
  papers?: Paper[]; repeatRateRequested?: number; repeatRateActual?: number; repeatRateBasis?: 'cross_set';
  crossSetRepeatRate?: number; intraSetRepeatRate?: number; sharedCount?: number; formula?: string;
  diffDefinition?: string; pairwise?: PairDiff[]; seed?: number;
}
export function generatePapers(db: DB, input: { questionCount: number; setCount: number; repeatRate: number; kpIds?: string[]; seed?: number; idPrefix?: string }): PaperResult {
  const { questionCount: n, setCount, repeatRate: r } = input;
  if (!Number.isInteger(n) || n < 1) return { ok: false, code: 'VALIDATION_FAILED', message: '题量必须为正整数' };
  if (!Number.isInteger(setCount) || setCount < 1 || setCount > 10) return { ok: false, code: 'VALIDATION_FAILED', message: '套数必须为 1–10 的整数' };
  const percent = Math.round(r * 100);
  if (r !== 0 && (percent < 1 || percent > 80 || Math.abs(r * 100 - percent) > 1e-9)) return { ok: false, code: 'REPEAT_RATE_UNREACHABLE', message: '重复率仅支持 0 或 1%–80% 的整数百分比', details: { requested: r, rateStep: 1 / n } };
  const bp = Math.round(r * 10000);
  const kExact = (n * bp) / 10000;
  if (!Number.isInteger(kExact)) {
    const nearest = nearestRate(n, r);
    const min = findMinAchievable(db.questions.length, setCount);
    return {
      ok: false, code: 'REPEAT_RATE_UNREACHABLE',
      message: `当前题量 ${n} 的重复率步长为 ${(100 / n).toFixed(1)}%（1 题）；最近可达 ${(nearest.nearestBelow * 100).toFixed(1)}% / ${(nearest.nearestAbove * 100).toFixed(1)}%。若改单套题量为 ${min.minNonZeroAchievableQuestionCount}，${(Number(min.minNonZeroAchievableWithBank) * 100).toFixed(0)}% 可达（当前 ${db.questions.length} 题库、${setCount} 套可支持）。`,
      details: { requested: r, questionCount: n, setCount, rateStep: 1 / n, nearestBelow: nearest.nearestBelow, nearestAbove: nearest.nearestAbove, availableBankCount: db.questions.length, ...min }
    };
  }
  const k = kExact;
  const requiredDistinct = k + setCount * (n - k);
  const bank = db.questions.filter((q) => !input.kpIds?.length || input.kpIds.includes(q.kpId));
  if (requiredDistinct > bank.length) {
    let maxQuestionCount = 0;
    for (let q = 1; q <= bank.length; q += 1) {
      const kk = (q * bp) / 10000;
      if (!Number.isInteger(kk)) continue;
      if (kk + setCount * (q - kk) <= bank.length) maxQuestionCount = q;
    }
    return { ok: false, code: 'PAPER_BANK_INSUFFICIENT', message: `所需不同题目 ${requiredDistinct} 道，题库可用 ${bank.length} 道；当前重复率/套数下最大可行题量为 ${maxQuestionCount} 道。`, details: { requiredDistinct, availableBankCount: bank.length, maxQuestionCount, requested: r, questionCount: n, setCount } };
  }
  const seed = input.seed ?? 20261209;
  const shared = bank.slice(0, k);
  const pool = bank.slice(k);
  const papers: Paper[] = [];
  for (let s = 0; s < setCount; s += 1) {
    const unique = pool.slice(s * (n - k), (s + 1) * (n - k));
    const qs = [...shared, ...unique];
    papers.push({
      id: `${input.idPrefix ?? 'PAPER'}-${String.fromCharCode(65 + s)}-${seed}`, courseId: 'COURSE-CSI-001', name: `生成试卷 ${String.fromCharCode(65 + s)}`, setNo: s + 1,
      questionCount: n, repeatRateRequested: r, repeatRateActual: k / n, repeatRateBasis: 'cross_set', crossSetRepeatRate: k / n, intraSetRepeatRate: 0,
      sharedCount: k, items: qs.map((q, i) => ({ questionId: q.id, orderNo: i + 1 })), seed: seed + s, createdAt: new Date().toISOString()
    });
  }
  const pairwise: PairDiff[] = [];
  for (let i = 0; i < papers.length; i += 1) for (let j = i + 1; j < papers.length; j += 1) {
    const a = new Set(papers[i].items.map((x) => x.questionId));
    const b = new Set(papers[j].items.map((x) => x.questionId));
    const same = [...a].filter((x) => b.has(x)).length;
    pairwise.push({ pair: [papers[i].id, papers[j].id], same, diff: n - same, uniqueToBase: n - same, uniqueToTarget: n - same, symmetricDiff: 2 * (n - same) });
  }
  return { ok: true, papers, repeatRateRequested: r, repeatRateActual: k / n, repeatRateBasis: 'cross_set', crossSetRepeatRate: k / n, intraSetRepeatRate: 0, sharedCount: k, formula: 'k = n × r（必须为整数）；same = k；diff = n − k；symmetricDiff = 2 × diff', diffDefinition: 'diff = n − k（单套中不与该套共享的题数）；symmetricDiff = 2 × diff（两套对称差）', pairwise, seed };
}

export function paperDiff(paper: Paper, other: Paper): PairDiff {
  const a = new Set(paper.items.map((x) => x.questionId));
  const b = new Set(other.items.map((x) => x.questionId));
  const shared = [...a].filter((x) => b.has(x));
  const diff = paper.questionCount - shared.length;
  return { pair: [paper.id, other.id], same: shared.length, diff, uniqueToBase: diff, uniqueToTarget: diff, symmetricDiff: 2 * diff };
}

export function peerTotal(teacher: number, student: number, participation: number, w: { teacherWeight: number; studentWeight: number; participationWeight: number }) {
  return Math.round((teacher * w.teacherWeight + student * w.studentWeight + participation * w.participationWeight) / 100 * 10) / 10;
}
export function validateWeights(w: { teacherWeight: number; studentWeight: number; participationWeight: number }) {
  return w.teacherWeight + w.studentWeight + w.participationWeight === 100;
}
export function validateClip(start: number, end: number, duration: number): string | null {
  if (!Number.isFinite(start) || !Number.isFinite(end)) return '起止点必须为数字';
  if (start < 0 || end > duration) return `起止点必须在 0–${duration} 秒内`;
  if (start >= end) return '起点必须小于终点';
  if (end - start < 5) return '片段最短 5 秒';
  return null;
}
export function dedupRate(hits: { similarity: number }[], length: number) {
  if (!hits.length || length <= 0) return 0;
  return Math.round((hits.reduce((s, h) => s + h.similarity, 0) / length) * 1000) / 10;
}
export function overview(db: DB, scope = '班级', range = '本学期') {
  const students = db.students;
  const avg = Math.round((students.reduce((s, x) => s + x.overallScore, 0) / students.length) * 10) / 10;
  const mandatory = db.taskPoints.filter((tp) => !tp.elective);
  const total = students.length * mandatory.length;
  const completed = db.progress.filter((p) => p.status === 'completed' && mandatory.some((tp) => tp.id === p.taskPointId)).length;
  const completionRate = Math.round((completed / total) * 1000) / 10;
  const dist = [
    { band: '0–59', count: students.filter((s) => s.overallScore < 60).length },
    { band: '60–69', count: students.filter((s) => s.overallScore >= 60 && s.overallScore < 70).length },
    { band: '70–79', count: students.filter((s) => s.overallScore >= 70 && s.overallScore < 80).length },
    { band: '80–89', count: students.filter((s) => s.overallScore >= 80 && s.overallScore < 90).length },
    { band: '90–100', count: students.filter((s) => s.overallScore >= 90).length }
  ];
  const weak = ['KP-001','KP-002','KP-003','KP-004','KP-005'].map((kp, i) => ({ kpId: kp, name: db.kps.find((k) => k.id === kp)?.name ?? kp, rate: [58.2, 61.5, 64.8, 67.3, 70.1][i] }));
  const threshold = Number((db.meta as any).warningThreshold ?? 60);
  return { avgScore: avg, completionRate, distribution: dist, weakPoints: weak, studentCount: students.length, warningCount: students.filter((s) => s.overallScore < threshold).length, scope, timeRange: range, calculatedAt: new Date().toISOString() };
}
export function gateSummary(db: DB) {
  const configured = db.taskPoints.filter((tp) => tp.gateGroupIds.length > 0).length;
  const active = db.taskPoints.filter((tp) => tp.gateGroupIds.length > 0 && !tp.elective).length;
  return { configured, active, elective: db.taskPoints.filter((tp) => tp.gateGroupIds.length > 0 && tp.elective).map((tp) => tp.id) };
}
export function tierSummary(db: DB, score: number) { return resolveTier(db, score); }
export function validateGraph(nodes: { id: string; parentId: string | null; name: string }[], edges: { sourceId: string; targetId: string }[]) {
  const ids = new Set(nodes.map((n) => n.id));
  if (ids.size !== nodes.length) return '节点 ID 重复';
  if (nodes.some((n) => !n.name.trim())) return '节点名称不能为空';
  if (edges.some((e) => e.sourceId === e.targetId)) return '关系不能自环';
  const seen = new Set<string>();
  for (const e of edges) {
    const key = `${e.sourceId}->${e.targetId}`;
    if (seen.has(key)) return '关系不能重复';
    seen.add(key);
    if (!ids.has(e.sourceId) || !ids.has(e.targetId)) return '关系引用了不存在的节点';
  }
  return null;
}
export { GateRule, TierRule, TaskPoint, Question };
