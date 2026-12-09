import type { DB, GateRule, TaskPoint, TierRule, Question, PairDiff, Paper, Warning } from '@/types/domain';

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
  diffDefinition?: string; pairwise?: PairDiff[]; seed?: number; emptyBank?: boolean;
}
export function generatePapers(db: DB, input: { questionCount: number; setCount: number; repeatRate: number; courseId?: string; kpIds?: string[]; seed?: number; idPrefix?: string }): PaperResult {
  const { questionCount: n, setCount, repeatRate: r } = input;
  // 课程作用域是唯一题目来源：显式入参优先；直接调用未传时回退到主课（非课程壳），
  // 绝不把其他课程题库当作当前课程题库。
  const courseId = input.courseId ?? db.courses.find((c) => !c.shell)?.id ?? db.courses[0]?.id;
  if (!courseId) return { ok: false, code: 'VALIDATION_FAILED', message: '课程不存在' };
  const courseBank = db.questions.filter((q) => q.courseId === courseId);
  if (!Number.isInteger(n) || n < 1) return { ok: false, code: 'VALIDATION_FAILED', message: '题量必须为正整数' };
  if (!Number.isInteger(setCount) || setCount < 1 || setCount > 10) return { ok: false, code: 'VALIDATION_FAILED', message: '套数必须为 1–10 的整数' };
  const percent = Math.round(r * 100);
  if (r !== 0 && (percent < 1 || percent > 80 || Math.abs(r * 100 - percent) > 1e-9)) return { ok: false, code: 'REPEAT_RATE_UNREACHABLE', message: '重复率仅支持 0 或 1%–80% 的整数百分比', details: { requested: r, rateStep: 1 / n } };
  const bp = Math.round(r * 10000);
  const kExact = (n * bp) / 10000;
  if (!Number.isInteger(kExact)) {
    const nearest = nearestRate(n, r);
    const min = findMinAchievable(courseBank.length, setCount);
    const message = courseBank.length === 0
      ? `当前课程题库为空，无法计算重复率可达题量；请先建设本课程题库（请求题量 ${n}、重复率 ${(r * 100).toFixed(1)}%）。`
      : `当前题量 ${n} 的重复率步长为 ${(100 / n).toFixed(1)}%（1 题）；最近可达 ${(nearest.nearestBelow * 100).toFixed(1)}% / ${(nearest.nearestAbove * 100).toFixed(1)}%。若改单套题量为 ${min.minNonZeroAchievableQuestionCount}，${(Number(min.minNonZeroAchievableWithBank) * 100).toFixed(0)}% 可达（当前 ${courseBank.length} 题库、${setCount} 套可支持）。`;
    return {
      ok: false, code: 'REPEAT_RATE_UNREACHABLE', message,
      details: { requested: r, questionCount: n, setCount, rateStep: 1 / n, nearestBelow: nearest.nearestBelow, nearestAbove: nearest.nearestAbove, availableBankCount: courseBank.length, ...min }
    };
  }
  const k = kExact;
  const seed = input.seed ?? 20261209;
  // 空题库课程（如仅含章节的条件性课程壳）不借用其他课程题目：生成 0 题占位试卷，
  // 使写操作归属当前 :cid，同时明确提示需先建设本课程题库。
  if (courseBank.length === 0) {
    const idPrefix = input.idPrefix ?? 'PAPER';
    const papers: Paper[] = Array.from({ length: setCount }, (_, s) => ({
      id: `${idPrefix}-${String.fromCharCode(65 + s)}-${seed}`, courseId, name: `生成试卷 ${String.fromCharCode(65 + s)}`, setNo: s + 1,
      questionCount: 0, repeatRateRequested: r, repeatRateActual: 0, repeatRateBasis: 'cross_set', crossSetRepeatRate: 0, intraSetRepeatRate: 0,
      sharedCount: 0, items: [], seed: seed + s, createdAt: db.meta.demoNow
    }));
    const pairwise: PairDiff[] = [];
    for (let i = 0; i < papers.length; i += 1) for (let j = i + 1; j < papers.length; j += 1) {
      pairwise.push({ pair: [papers[i].id, papers[j].id], same: 0, diff: 0, uniqueToBase: 0, uniqueToTarget: 0, symmetricDiff: 0 });
    }
    return { ok: true, papers, repeatRateRequested: r, repeatRateActual: 0, repeatRateBasis: 'cross_set', crossSetRepeatRate: 0, intraSetRepeatRate: 0, sharedCount: 0, formula: 'k = n × r（必须为整数）；same = k；diff = n − k；symmetricDiff = 2 × diff', diffDefinition: 'diff = n − k（单套中不与该套共享的题数）；symmetricDiff = 2 × diff（两套对称差）', pairwise, seed, emptyBank: true };
  }
  const requiredDistinct = k + setCount * (n - k);
  const bank = courseBank.filter((q) => !input.kpIds?.length || input.kpIds.includes(q.kpId));
  if (requiredDistinct > bank.length) {
    let maxQuestionCount = 0;
    for (let q = 1; q <= bank.length; q += 1) {
      const kk = (q * bp) / 10000;
      if (!Number.isInteger(kk)) continue;
      if (kk + setCount * (q - kk) <= bank.length) maxQuestionCount = q;
    }
    return { ok: false, code: 'PAPER_BANK_INSUFFICIENT', message: `所需不同题目 ${requiredDistinct} 道，题库可用 ${bank.length} 道；当前重复率/套数下最大可行题量为 ${maxQuestionCount} 道。`, details: { requiredDistinct, availableBankCount: bank.length, maxQuestionCount, requested: r, questionCount: n, setCount } };
  }
  const shared = bank.slice(0, k);
  const pool = bank.slice(k);
  const papers: Paper[] = [];
  for (let s = 0; s < setCount; s += 1) {
    const unique = pool.slice(s * (n - k), (s + 1) * (n - k));
    const qs = [...shared, ...unique];
    papers.push({
      id: `${input.idPrefix ?? 'PAPER'}-${String.fromCharCode(65 + s)}-${seed}`, courseId, name: `生成试卷 ${String.fromCharCode(65 + s)}`, setNo: s + 1,
      questionCount: n, repeatRateRequested: r, repeatRateActual: k / n, repeatRateBasis: 'cross_set', crossSetRepeatRate: k / n, intraSetRepeatRate: 0,
      sharedCount: k, items: qs.map((q, i) => ({ questionId: q.id, orderNo: i + 1 })), seed: seed + s, createdAt: db.meta.demoNow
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
export function recomputeStudentScore(db: DB, studentId: string): number {
  const student = db.students.find((s) => s.id === studentId);
  if (!student) return 0;
  const scores = db.scores.filter((s) => s.studentId === studentId);
  if (scores.length) {
    const avg = scores.reduce((sum, s) => sum + s.score, 0) / scores.length;
    student.overallScore = Math.round(avg * 10) / 10;
    student.band = student.overallScore >= 80 ? 'high' : student.overallScore < 60 ? 'low' : 'mid';
  }
  const mandatory = db.taskPoints.filter((tp) => tp.courseId === student.courseId && !tp.elective);
  const done = mandatory.filter((tp) => db.progress.some((p) => p.studentId === studentId && p.taskPointId === tp.id && p.status === 'completed')).length;
  student.completionRate = Math.round((done / Math.max(1, mandatory.length)) * 1000) / 10;
  return student.overallScore;
}

export function validateExamWindow(exam: { startAt: string; endAt: string; codeExpiresAt: string; accessCode: string }, nowIso: string, code: string) {
  const now = new Date(nowIso).getTime();
  const start = new Date(exam.startAt).getTime();
  const end = new Date(exam.endAt).getTime();
  const codeEnd = new Date(exam.codeExpiresAt).getTime();
  if (code !== exam.accessCode) return { ok: false, code: 'CODE_INVALID', message: '考试码错误，请向监考教师确认' };
  if (Number.isNaN(now) || Number.isNaN(start) || Number.isNaN(end) || Number.isNaN(codeEnd)) return { ok: false, code: 'EXAM_TIME_INVALID', message: '考试时间配置不合法，请联系管理员' };
  if (now < start) return { ok: false, code: 'EXAM_NOT_STARTED', message: `考试尚未开始（开始时间 ${new Date(exam.startAt).toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' })}）` };
  if (now > codeEnd) return { ok: false, code: 'CODE_EXPIRED', message: `考试码已过期（有效期至 ${new Date(exam.codeExpiresAt).toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' })}）` };
  if (now > end) return { ok: false, code: 'EXAM_ENDED', message: `考试已结束（结束时间 ${new Date(exam.endAt).toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' })}）` };
  return { ok: true, code: 'OK', message: '开考条件校验通过' };
}

export function dedupSegments(hits: { sentence: string; similarity: number }[]) {
  if (!hits.length) return [{ label: '全文', rate: 0 }];
  return hits.map((h, i) => ({ label: `第 ${i + 1} 段 · ${h.sentence.slice(0, 10)}${h.sentence.length > 10 ? '…' : ''}`, rate: Math.round(h.similarity * 1000) / 10 }));
}
export function dedupOverall(segments: { rate: number }[]) {
  if (!segments.length) return 0;
  return Math.round((segments.reduce((s, x) => s + x.rate, 0) / segments.length) * 10) / 10;
}

/**
 * 看板与预警共用的学生集合：同一 range 窗口、同一 scope、同一课程。
 * overview 与 warnings 必须调用本函数，禁止各自维护筛选逻辑（R-11）。
 */
export function scopeStudents(db: DB, scope = '班级', range = '本学期', courseId?: string) {
  let students = courseId ? db.students.filter((s) => s.courseId === courseId) : db.students;
  if (scope === '分组') students = students.filter((_, i) => i % 2 === 0);
  const days = range === '近 7 天' ? 7 : range === '近 30 天' ? 30 : null;
  const cutoff = days == null ? null : new Date(db.meta.demoNow).getTime() - days * 86_400_000;
  if (cutoff != null) {
    const active = new Set<string>();
    db.progress.forEach((p) => { if ((!courseId || p.courseId === courseId) && new Date(p.updatedAt).getTime() >= cutoff) active.add(p.studentId); });
    db.scores.forEach((s) => { if ((!courseId || s.courseId === courseId) && new Date(s.gradedAt).getTime() >= cutoff) active.add(s.studentId); });
    students = students.filter((s) => active.has(s.id));
  }
  return { students, cutoff, days };
}

export function warningItems(db: DB, opts: { scope?: string; range?: string; courseId?: string } = {}) {
  const scope = opts.scope ?? '班级'; const range = opts.range ?? '本学期';
  const threshold = Number((db.meta as any).warningThreshold ?? 60);
  const { students } = scopeStudents(db, scope, range, opts.courseId);
  const items: Warning[] = students.filter((s) => s.overallScore < threshold).map((s) => {
    const seeded = db.warnings.find((w) => w.studentId === s.id && (!opts.courseId || w.courseId === opts.courseId));
    return seeded
      ? { ...seeded, score: s.overallScore, weakPoint: s.weakPoint }
      : { id: `WARN-${s.id}`, courseId: s.courseId, studentId: s.id, studentName: s.name, score: s.overallScore, weakPoint: s.weakPoint, status: '待下发', notifiedAt: null };
  });
  return { items, threshold, total: items.length, scope, timeRange: range, studentCount: students.length };
}

export function overview(db: DB, scope = '班级', range = '本学期', courseId?: string) {
  const { students, cutoff } = scopeStudents(db, scope, range, courseId);
  const studentIds = new Set(students.map((s) => s.id));
  const avg = students.length ? Math.round((students.reduce((s, x) => s + x.overallScore, 0) / students.length) * 10) / 10 : 0;
  const mandatory = db.taskPoints.filter((tp) => !tp.elective && (!courseId || tp.courseId === courseId));
  const total = students.length * mandatory.length;
  const completed = db.progress.filter((p) => p.status === 'completed' && studentIds.has(p.studentId) && (cutoff == null || new Date(p.updatedAt).getTime() >= cutoff) && mandatory.some((tp) => tp.id === p.taskPointId)).length;
  const completionRate = total ? Math.round((completed / total) * 1000) / 10 : 0;
  const dist = [
    { band: '0–59', count: students.filter((s) => s.overallScore < 60).length },
    { band: '60–69', count: students.filter((s) => s.overallScore >= 60 && s.overallScore < 70).length },
    { band: '70–79', count: students.filter((s) => s.overallScore >= 70 && s.overallScore < 80).length },
    { band: '80–89', count: students.filter((s) => s.overallScore >= 80 && s.overallScore < 90).length },
    { band: '90–100', count: students.filter((s) => s.overallScore >= 90).length }
  ];
  const delta = (avg - 76.4) * 0.6;
  const weak = ['KP-001','KP-002','KP-003','KP-004','KP-005'].map((kp, i) => ({ kpId: kp, name: db.kps.find((k) => k.id === kp)?.name ?? kp, rate: Math.round(Math.max(0, Math.min(100, [58.2, 61.5, 64.8, 67.3, 70.1][i] + delta)) * 10) / 10 })).sort((a, b) => a.rate - b.rate);
  const threshold = Number((db.meta as any).warningThreshold ?? 60);
  return { avgScore: avg, completionRate, distribution: dist, weakPoints: weak, studentCount: students.length, warningCount: students.filter((s) => s.overallScore < threshold).length, scope, timeRange: range, empty: students.length === 0, calculatedAt: new Date().toISOString() };
}
export function gateSummary(db: DB, courseId?: string) {
  const points = db.taskPoints.filter((tp) => !courseId || tp.courseId === courseId);
  const configured = points.filter((tp) => tp.gateGroupIds.length > 0).length;
  const active = points.filter((tp) => tp.gateGroupIds.length > 0 && !tp.elective).length;
  return { configured, active, elective: points.filter((tp) => tp.gateGroupIds.length > 0 && tp.elective).map((tp) => tp.id) };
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
