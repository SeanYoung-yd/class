import type { Route } from '../router';
import type { Graph, GraphEdge, GraphNode, Progress, Score, LearningRecord, TaskPoint } from '@/types/domain';
import { getDb, patchItem, patchMeta, createItem, deleteItem, replaceCollection, counts } from '../db';
import { ok, courseOf, requireSession, requireTeacher, studentSelf, num, paginate, MockError } from './util';
import { evaluateGate, resolveTier, validateTiers, validateGraph, gateSummary } from '../rules';

function graphSummary(g: Graph) {
  return { id: g.id, courseId: g.courseId, name: g.name, source: g.source, nodeCount: g.nodes.length, edgeCount: g.edges.length, maxLevel: Math.max(0, ...g.nodes.map((n) => n.level)), form: g.form, version: g.version, updatedAt: g.updatedAt, aiGenerated: !!g.aiGenerated, reviewStatus: g.reviewStatus ?? null };
}
function statsOf(g: Graph) { return { nodeCount: g.nodes.length, edgeCount: g.edges.length, maxLevel: Math.max(0, ...g.nodes.map((n) => n.level)) }; }
function newGraphId(prefix: string) { return `${prefix}-${String(Date.now()).slice(-6)}`; }
function tpOf(db: ReturnType<typeof getDb>, id: string) {
  const tp = db.taskPoints.find((t) => t.id === id);
  if (!tp) throw new MockError(404, 'NOT_FOUND', '任务点不存在');
  return tp;
}
function progressOf(db: ReturnType<typeof getDb>, sid: string, tpid: string) {
  return db.progress.find((p) => p.studentId === sid && p.taskPointId === tpid);
}
function gateStatusFor(db: ReturnType<typeof getDb>, sid: string, groupId: string): { groupId: string; locked: boolean; reason: string; completed: number; total: number; rate: number | null; avg?: number | null; remaining?: number; notice?: string } {
  const group = db.taskGroups.find((g) => g.id === groupId);
  if (!group) return { groupId, locked: false, reason: 'NO_GROUP', completed: 0, total: 0, rate: null };
  const incoming = db.gates.find((g) => g.toGroupId === groupId && g.enabled);
  if (!incoming) return { groupId, locked: false, reason: 'NO_GATE', completed: 0, total: group.taskPointIds.length, rate: null };
  const r = evaluateGate(db, sid, groupId);
  return { groupId, ...r };
}

export const designRoutes: Route[] = [
  // Graphs
  { method: 'GET', pattern: '/courses/:cid/graphs', handler: (ctx) => { const { db, cid } = courseOf(ctx); return ok(db.graphs.filter((g) => g.courseId === cid).map(graphSummary)); }},
  { method: 'POST', pattern: '/courses/:cid/graphs/generate', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid, course } = courseOf(ctx); if (course.shell) throw new MockError(422, 'VALIDATION_FAILED', '章节壳不支持生成图谱；请选择主课'); const base = db.graphs[0];
    const source = ['ai','chapters','import'].includes(ctx.body?.source) ? ctx.body.source : 'ai';
    const id = newGraphId(source === 'ai' ? 'G-AI' : source === 'import' ? 'G-IMP' : 'G-CH');
    const graph: Graph = { id, courseId: cid, name: ctx.body?.name || (source === 'ai' ? 'AI 生成图谱（缓存结果）' : source === 'import' ? '导入图谱' : '章节转化图谱'), source, sourceKpId: null, nodes: base.nodes.map((n) => ({ ...n })), edges: base.edges.map((e) => ({ ...e })), form: 'tree', version: 1, updatedAt: new Date().toISOString(), aiGenerated: source === 'ai', reviewStatus: source === 'ai' ? 'pending' : undefined };
    createItem('graphs', graph, { actor: ctx.session?.userId ?? 'unknown', action: '新建图谱', detail: graph.name });
    return ok({ graph, summary: graphSummary(graph), notice: source === 'ai' ? '已使用缓存结果（AI 演示）' : source === 'import' ? '导入成功，无半成品' : '章节转化成功，已关联资源' });
  }},
  { method: 'POST', pattern: '/courses/:cid/graphs/import', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const base = db.graphs[0];
    let nodes: GraphNode[] | null = null; let edges: GraphEdge[] | null = null;
    if (typeof ctx.body?.json === 'string' && ctx.body.json.trim()) {
      try { const parsed = JSON.parse(ctx.body.json); nodes = parsed.nodes; edges = parsed.edges; } catch { throw new MockError(422, 'VALIDATION_FAILED', 'JSON 格式错误：请检查字段与括号'); }
    } else if (Array.isArray(ctx.body?.nodes)) { nodes = ctx.body.nodes; edges = ctx.body.edges ?? []; }
    if (!nodes?.length) { nodes = base.nodes.map((n) => ({ ...n })); edges = base.edges.map((e) => ({ ...e })); }
    const err = validateGraph(nodes, edges ?? []);
    if (err) throw new MockError(422, 'VALIDATION_FAILED', `导入校验失败：${err}`);
    const graph: Graph = { id: newGraphId('G-IMP'), courseId: cid, name: ctx.body?.name || '导入图谱', source: 'import', nodes, edges: edges ?? base.edges, form: 'tree', version: 1, updatedAt: new Date().toISOString() };
    createItem('graphs', graph, { actor: ctx.session?.userId ?? 'unknown', action: '导入图谱', detail: graph.name });
    return ok({ graph, summary: graphSummary(graph), imported: nodes.length });
  }},
  { method: 'POST', pattern: '/courses/:cid/graphs/from-chapters', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid, course } = courseOf(ctx); if (course.shell) throw new MockError(422, 'VALIDATION_FAILED', '章节壳不支持章节转化'); const base = db.graphs[0];
    const graph: Graph = { ...base, id: newGraphId('G-CH'), courseId: cid, name: '章节一键转化图谱', source: 'chapters', version: 1, updatedAt: new Date().toISOString(), nodes: base.nodes.map((n) => ({ ...n })), edges: base.edges.map((e) => ({ ...e })) };
    createItem('graphs', graph, { actor: ctx.session?.userId ?? 'unknown', action: '章节转化图谱', detail: graph.name });
    return ok({ graph, summary: graphSummary(graph), linkedResources: db.kps.reduce((s, k) => s + k.resourceIds.length, 0) });
  }},
  { method: 'GET', pattern: '/courses/:cid/graphs/:gid', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const g = db.graphs.find((x) => x.id === ctx.params.gid && x.courseId === cid);
    if (!g) throw new MockError(404, 'NOT_FOUND', '图谱不存在');
    return ok({ ...g, stats: statsOf(g), mode: ctx.session?.role === 'student' ? 'learn' : 'edit' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/graphs/:gid', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const g = db.graphs.find((x) => x.id === ctx.params.gid);
    if (!g) throw new MockError(404, 'NOT_FOUND', '图谱不存在');
    const nodes = ctx.body?.nodes ?? g.nodes; const edges = ctx.body?.edges ?? g.edges;
    const err = validateGraph(nodes, edges);
    if (err) throw new MockError(422, 'VALIDATION_FAILED', err);
    if (ctx.body?.version != null && Number(ctx.body.version) !== g.version) throw new MockError(409, 'STALE_VERSION', '图谱已被其他页面修改，请刷新后重试');
    const next = { ...g, name: ctx.body?.name ?? g.name, nodes, edges, form: ctx.body?.form ?? g.form, version: g.version + 1, updatedAt: new Date().toISOString() };
    patchItem('graphs', g.id, next, { actor: ctx.session?.userId ?? 'unknown', action: '保存图谱', detail: next.name });
    return ok({ ...next, stats: statsOf(next), mode: 'edit' });
  }},
  { method: 'POST', pattern: '/courses/:cid/graphs/:gid/beautify', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const g = db.graphs.find((x) => x.id === ctx.params.gid);
    if (!g) throw new MockError(404, 'NOT_FOUND', '图谱不存在');
    const instruction = String(ctx.body?.instruction ?? '');
    const supported = /配色|样式|强调|警务蓝|核心/.test(instruction);
    if (!supported) return ok({ applied: false, message: '仅支持配色/节点样式/强调核心节点三类指令，未修改数据', graph: { ...g, stats: statsOf(g) } });
    const blue = /警务蓝|蓝|配色/.test(instruction);
    const emphasize = /强调|核心/.test(instruction);
    const nodes = g.nodes.map((n, i) => ({ ...n, style: { ...(n.style ?? {}), fill: blue ? (i === 0 ? '#1B4F8A' : i < 6 ? '#2A67A8' : '#E8F1FB') : (i === 0 ? '#C9A227' : '#E8F1FB'), stroke: blue ? '#123A66' : '#B26A00', emphasized: emphasize && (n.level <= 1 || i === 0), text: blue ? '#FFFFFF' : '#1F2937' } }));
    const next = { ...g, nodes, version: g.version + 1, updatedAt: new Date().toISOString() };
    patchItem('graphs', g.id, next, { actor: ctx.session?.userId ?? 'unknown', action: '图谱美化', detail: instruction });
    return ok({ applied: true, message: `已应用“${instruction}”；节点/关系数量未变更`, graph: { ...next, stats: statsOf(next) }, paletteCount: 3 });
  }},
  { method: 'GET', pattern: '/courses/:cid/graphs/:gid/problem', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); let p = db.problems.find((x) => x.courseId === cid);
    if (!p) { p = { id: 'PROB-001', courseId: cid, coreQuestion: '如何构建以证据为核心的侦查证明体系？', children: [], version: 1 }; }
    return ok({ ...p, mode: ctx.session?.role === 'student' ? 'learn' : 'edit' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/graphs/:gid/problem', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const p = db.problems.find((x) => x.courseId === cid);
    if (!p) throw new MockError(404, 'NOT_FOUND', '问题图谱不存在');
    if (!ctx.body?.coreQuestion || !Array.isArray(ctx.body?.children) || ctx.body.children.length !== 5) throw new MockError(422, 'VALIDATION_FAILED', '问题图谱需 1 个核心问题与 5 个子问题');
    const next = { ...p, coreQuestion: String(ctx.body.coreQuestion), children: ctx.body.children.map((c: any, i: number) => ({ question: String(c.question ?? ''), answer: String(c.answer ?? ''), orderNo: i + 1 })), version: p.version + 1 };
    patchItem('problems', p.id, next, { actor: ctx.session?.userId ?? 'unknown', action: '保存问题图谱', detail: next.coreQuestion });
    return ok(next);
  }},
  { method: 'POST', pattern: '/courses/:cid/graphs/:gid/sync/preview', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const g = db.graphs.find((x) => x.id === ctx.params.gid);
    if (!g) throw new MockError(404, 'NOT_FOUND', '图谱不存在');
    const target = db.graphs.find((x) => x.id === 'G-SHELL');
    const targetNames = new Set((target?.nodes ?? []).map((n) => n.name));
    const add = g.nodes.filter((n) => !targetNames.has(n.name));
    return ok({ targetCourseId: 'COURSE-CSI-SHELL', targetCourseName: '刑事侦查学（章节壳）', total: g.nodes.length, addCount: add.length, updateCount: 0, conflictCount: 0, add: add.slice(0, 20), condition: 'AC-09 条件项；Q-02 未确认前不计入通过率', mode: 'preview' });
  }},
  { method: 'POST', pattern: '/courses/:cid/graphs/:gid/sync', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const g = db.graphs.find((x) => x.id === ctx.params.gid);
    if (!g) throw new MockError(404, 'NOT_FOUND', '图谱不存在');
    let target = db.graphs.find((x) => x.id === 'G-SHELL');
    if (!target) {
      target = { id: 'G-SHELL', courseId: 'COURSE-CSI-SHELL', name: '章节壳同步图谱', source: 'sync', nodes: g.nodes.map((n) => ({ ...n })), edges: g.edges.map((e) => ({ ...e })), form: 'tree', version: 1, updatedAt: new Date().toISOString() };
      createItem('graphs', target, { actor: ctx.session?.userId ?? 'unknown', action: '跨课程同步', detail: '首次同步到课程壳' });
    } else {
      const seen = new Set(target.nodes.map((n) => n.name)); const add = g.nodes.filter((n) => !seen.has(n.name));
      const next = { ...target, nodes: [...target.nodes, ...add], version: target.version + 1, updatedAt: new Date().toISOString() };
      patchItem('graphs', target.id, next, { actor: ctx.session?.userId ?? 'unknown', action: '跨课程同步', detail: `新增 ${add.length} 个节点` });
      target = next;
    }
    return ok({ ok: true, targetCourseId: 'COURSE-CSI-SHELL', nodeCount: target.nodes.length, added: g.nodes.length, dedup: true, condition: 'AC-09 条件项' });
  }},
  { method: 'POST', pattern: '/courses/:cid/graphs/:gid/taskpoints', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const node = db.graphs.find((g) => g.id === ctx.params.gid)?.nodes.find((n) => n.id === ctx.body?.nodeId);
    if (!node) throw new MockError(404, 'NOT_FOUND', '节点不存在');
    const max = db.taskPoints.reduce((m, t) => Math.max(m, Number(t.id.split('-')[1])), 0);
    const tp: TaskPoint = { id: `TP-${String(max + 1).padStart(3, '0')}`, courseId: cid, taskId: 'TASK-09', projectId: 'PROJ-03', name: `${node.name}（由节点生成）`, type: 'doc', resourceId: null, durationSec: 300, effectiveDurationSec: 300, elective: false, tierTag: null, status: 'draft', generatedFromNodeId: node.id, sourceKpId: node.sourceKpId, gateGroupIds: [], tierSetIds: [], orderNo: max + 1, description: '由知识图谱节点生成的任务点。' };
    createItem('taskPoints', tp, { actor: ctx.session?.userId ?? 'unknown', action: '节点生成任务点', detail: tp.name });
    if (node.sourceKpId) { const kp = db.kps.find((k) => k.id === node.sourceKpId); if (kp) patchItem('kps', kp.id, { resourceIds: [...kp.resourceIds, tp.id] }); }
    return ok(tp);
  }},
  // Competency
  { method: 'GET', pattern: '/courses/:cid/competency/tree', handler: (ctx) => {
    const { db, cid } = courseOf(ctx);
    const groups = db.jobGroups.filter((x) => x.courseId === cid).map((jg) => ({ ...jg, jobs: db.jobs.filter((j) => j.jobGroupId === jg.id).map((j) => ({ ...j, projects: db.projects.filter((p) => p.jobId === j.id).map((p) => ({ ...p, tasks: db.tasks.filter((t) => t.projectId === p.id).map((t) => ({ ...t, taskPoints: db.taskPoints.filter((tp) => tp.taskId === t.id) })) })) })) }));
    const typeCounts = db.taskPoints.reduce((acc, tp) => { acc[tp.type] = (acc[tp.type] ?? 0) + 1; return acc; }, {} as Record<string, number>);
    return ok({ groups, counts: { jobGroups: db.jobGroups.length, jobs: db.jobs.length, projects: db.projects.length, tasks: db.tasks.length, taskPoints: db.taskPoints.length, types: typeCounts }, mode: ctx.session?.role === 'student' ? 'learn' : 'edit' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/projects/:pid', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const p = db.projects.find((x) => x.id === ctx.params.pid); if (!p) throw new MockError(404, 'NOT_FOUND', '项目不存在');
    const key = String(ctx.body?.projectKey ?? p.projectKey).trim(); if (!key) throw new MockError(422, 'VALIDATION_FAILED', 'projectKey 不能为空');
    return ok(patchItem('projects', p.id, { name: ctx.body?.name ?? p.name, projectKey: key, description: ctx.body?.description ?? p.description }, { actor: ctx.session?.userId ?? 'unknown', action: '编辑项目', detail: p.id }));
  }},
  { method: 'PUT', pattern: '/courses/:cid/tasks/:tid', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const t = db.tasks.find((x) => x.id === ctx.params.tid); if (!t) throw new MockError(404, 'NOT_FOUND', '任务不存在');
    return ok(patchItem('tasks', t.id, { name: ctx.body?.name ?? t.name, description: ctx.body?.description ?? t.description }, { actor: ctx.session?.userId ?? 'unknown', action: '编辑任务', detail: t.id }));
  }},
  { method: 'GET', pattern: '/courses/:cid/projects/:pid', handler: (ctx) => {
    const { db } = courseOf(ctx); const p = db.projects.find((x) => x.id === ctx.params.pid);
    if (!p) throw new MockError(404, 'NOT_FOUND', '项目不存在');
    return ok({ ...p, tasks: db.tasks.filter((t) => t.projectId === p.id).map((t) => ({ ...t, taskPointCount: db.taskPoints.filter((tp) => tp.taskId === t.id).length })), mode: ctx.session?.role === 'student' ? 'learn' : 'edit' });
  }},
  { method: 'GET', pattern: '/courses/:cid/tasks/:tid', handler: (ctx) => {
    const { db } = courseOf(ctx); const t = db.tasks.find((x) => x.id === ctx.params.tid);
    if (!t) throw new MockError(404, 'NOT_FOUND', '任务不存在');
    return ok({ ...t, project: db.projects.find((p) => p.id === t.projectId), taskPoints: db.taskPoints.filter((tp) => tp.taskId === t.id), mode: ctx.session?.role === 'student' ? 'learn' : 'edit' });
  }},
  { method: 'GET', pattern: '/courses/:cid/taskpoints/:tpid', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const tp = tpOf(db, ctx.params.tpid);
    const session = requireSession(ctx); const sid = session.role === 'student' ? session.studentId : String(ctx.query.studentId ?? 'STU-01');
    const incoming = db.taskGroups.find((g) => g.taskPointIds.includes(tp.id));
    const gate = incoming ? gateStatusFor(db, sid ?? 'STU-01', incoming.id) : null;
    const locked = session.role === 'student' && gate ? gate.locked : false;
    return ok({ ...tp, resource: locked ? null : (tp.resourceId ? db.resources.find((r) => r.id === tp.resourceId) ?? null : null), rule: { gateGroupIds: tp.gateGroupIds, tierSetIds: tp.tierSetIds, elective: tp.elective }, mode: session.role === 'student' ? 'learn' : 'edit', locked: locked ? { reason: gate?.reason ?? 'GATE_LOCKED', rate: gate?.rate ?? null, completed: gate?.completed ?? 0, total: gate?.total ?? 0, notice: gate?.notice } : null, sourceKp: tp.sourceKpId ? db.kps.find((k) => k.id === tp.sourceKpId) : null, generatedFromNode: tp.generatedFromNodeId, progress: db.progress.find((p) => p.studentId === sid && p.taskPointId === tp.id) ?? null });
  }},
  { method: 'PUT', pattern: '/courses/:cid/taskpoints/:tpid', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const tp = tpOf(db, ctx.params.tpid);
    const patch: Record<string, unknown> = {};
    ['name','description','type','elective','tierTag','durationSec','effectiveDurationSec','resourceId'].forEach((k) => { if (ctx.body?.[k] !== undefined) patch[k] = ctx.body[k]; });
    const next = patchItem('taskPoints', tp.id, patch, { actor: ctx.session?.userId ?? 'unknown', action: '编辑任务点', detail: tp.id });
    return ok(next);
  }},
  { method: 'PUT', pattern: '/courses/:cid/taskpoints/:tpid/elective', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const tp = tpOf(db, ctx.params.tpid);
    const next = patchItem('taskPoints', tp.id, { elective: !!ctx.body?.elective }, { actor: ctx.session?.userId ?? 'unknown', action: '切换选学', detail: `${tp.id} elective=${!!ctx.body?.elective}` });
    return ok({ taskPoint: next, summary: gateSummary(db) });
  }},
  { method: 'GET', pattern: '/courses/:cid/taskpoints/:tpid/chain', handler: (ctx) => {
    const { db } = courseOf(ctx); const tp = tpOf(db, ctx.params.tpid);
    return ok({ taskPoint: tp, node: db.graphs[0]?.nodes.find((n) => n.id === tp.generatedFromNodeId) ?? null, kp: db.kps.find((k) => k.id === tp.sourceKpId) ?? null, resource: db.resources.find((r) => r.id === tp.resourceId) ?? null, records: db.records.filter((r) => r.taskPointId === tp.id).length, scores: db.scores.filter((s) => s.taskPointId === tp.id).length });
  }},
  // Rules
  { method: 'GET', pattern: '/courses/:cid/task-groups', handler: (ctx) => {
    const { db } = courseOf(ctx); const sid = ctx.session?.role === 'student' ? ctx.session.studentId ?? 'STU-01' : String(ctx.query.studentId ?? 'STU-01');
    const groups = db.taskGroups.map((g) => ({ ...g, status: gateStatusFor(db, sid, g.id), taskPoints: db.taskPoints.filter((tp) => g.taskPointIds.includes(tp.id)), completedCount: db.taskPoints.filter((tp) => g.taskPointIds.includes(tp.id) && !tp.elective && progressOf(db, sid, tp.id)?.status === 'completed').length, totalCount: db.taskPoints.filter((tp) => g.taskPointIds.includes(tp.id) && !tp.elective).length }));
    return ok({ groups, gates: db.gates, summary: gateSummary(db), studentId: sid, mode: ctx.session?.role === 'student' ? 'learn' : 'edit' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/task-groups/:gid/gate', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const gate = db.gates.find((g) => g.fromGroupId === ctx.params.gid || g.id === ctx.params.gid);
    if (!gate) throw new MockError(404, 'NOT_FOUND', '门禁规则不存在');
    const rate = num(ctx.body?.requiredCompletionRate, gate.requiredCompletionRate); const avg = num(ctx.body?.requiredAvgScore, gate.requiredAvgScore);
    if (rate < 0 || rate > 1) throw new MockError(422, 'VALIDATION_FAILED', '完成率必须在 0–1 之间');
    if (avg < 0 || avg > 100) throw new MockError(422, 'VALIDATION_FAILED', '平均分必须在 0–100 之间');
    const next = patchItem('gates', gate.id, { requiredCompletionRate: rate, requiredAvgScore: avg, enabled: ctx.body?.enabled ?? gate.enabled }, { actor: ctx.session?.userId ?? 'unknown', action: '保存门禁规则', detail: gate.id });
    return ok({ gate: next, summary: gateSummary(db) });
  }},
  { method: 'GET', pattern: '/courses/:cid/tiers', handler: (ctx) => { const { db } = courseOf(ctx); return ok({ tiers: db.tiers.map((t) => ({ ...t, taskPoints: db.taskPoints.filter((tp) => t.taskPointIds.includes(tp.id)) })), mode: ctx.session?.role === 'student' ? 'learn' : 'edit' }); }},
  { method: 'PUT', pattern: '/courses/:cid/tiers', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const incoming = (ctx.body?.tiers ?? []) as any[];
    const err = validateTiers(incoming.map((t) => ({ minScore: Number(t.minScore), maxScore: Number(t.maxScore) })));
    if (err) throw new MockError(422, 'VALIDATION_FAILED', err);
    const next = incoming.map((t, i) => ({ ...db.tiers.find((x) => x.id === t.id) ?? { courseId: ctx.params.cid, enabled: true }, id: t.id ?? `TIER-${i + 1}`, name: t.name ?? `分层 ${i + 1}`, minScore: Number(t.minScore), maxScore: Number(t.maxScore), taskPointIds: t.taskPointIds ?? [], enabled: t.enabled ?? true }));
    replaceCollection('tiers', next, { actor: ctx.session?.userId ?? 'unknown', action: '保存分层规则', detail: `${next.length} 套` });
    return ok({ tiers: next });
  }},
  { method: 'GET', pattern: '/courses/:cid/learning-path/:sid', handler: (ctx) => {
    const { db } = courseOf(ctx); const sid = ctx.params.sid; studentSelf(ctx, sid);
    const student = db.students.find((s) => s.id === sid); if (!student) throw new MockError(404, 'NOT_FOUND', '学生不存在');
    const tier = resolveTier(db, student.overallScore);
    const list = db.taskPoints.map((tp) => {
      const group = db.taskGroups.find((g) => g.taskPointIds.includes(tp.id));
      const gate = group ? gateStatusFor(db, sid, group.id) : { locked: false, notice: '' };
      return { ...tp, progress: progressOf(db, sid, tp.id) ?? null, groupId: group?.id ?? null, locked: !!gate.locked, lockReason: gate.locked ? gate.notice : null, inTier: tier.taskSet.includes(tp.id) };
    });
    const gates = db.taskGroups.map((g) => gateStatusFor(db, sid, g.id));
    return ok({ student, tier: { ...tier, name: db.tiers.find((t) => t.id === tier.tierId)?.name ?? '基础集合' }, taskPoints: list, gates });
  }},
  { method: 'GET', pattern: '/courses/:cid/groups/:gid/status', handler: (ctx) => {
    const { db } = courseOf(ctx); const sid = String(ctx.query.studentId ?? (ctx.session?.role === 'student' ? ctx.session.studentId : 'STU-01'));
    return ok(gateStatusFor(db, sid ?? 'STU-01', ctx.params.gid));
  }},
  { method: 'POST', pattern: '/courses/:cid/progress', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const s = requireSession(ctx);
    if (s.role !== 'student') throw new MockError(403, 'PREVIEW_READONLY', '教师预览不产生学习记录；请使用学生账号完成');
    const tp = tpOf(db, String(ctx.body?.taskPointId ?? ctx.body?.tpid ?? '')); const sid = s.studentId as string;
    const group = db.taskGroups.find((g) => g.taskPointIds.includes(tp.id));
    if (group) { const gate = gateStatusFor(db, sid, group.id); if (gate.locked) throw new MockError(403, 'TASKPOINT_LOCKED', gate.notice ?? '任务点未解锁', gate); }
    const existing = db.progress.find((p) => p.studentId === sid && p.taskPointId === tp.id);
    const now = new Date().toISOString();
    if (existing) {
      if (existing.status !== 'completed') patchItem('progress', existing.id, { status: 'completed', updatedAt: now });
    } else {
      const p: Progress = { id: `PRG-${sid}-${tp.id}`, courseId: cid, studentId: sid, taskPointId: tp.id, status: 'completed', score: tp.type === 'video' || tp.type === 'quiz' ? 85 : null, maxScore: 100, updatedAt: now };
      createItem('progress', p, { actor: s.userId, action: '完成任务点', detail: tp.id });
    }
    const rec: LearningRecord = { id: `REC-${Date.now().toString(36)}`, courseId: cid, studentId: sid, taskPointId: tp.id, event: 'completed', at: now, positionSec: tp.type === 'video' ? tp.effectiveDurationSec : null, videoVersionId: tp.id === 'TP-001' ? 'VV-001' : null, source: 'student_action' };
    createItem('records', rec, { actor: s.userId, action: '学习记录', detail: tp.id });
    if ((tp.type === 'video' || tp.type === 'quiz') && !db.scores.some((x) => x.studentId === sid && x.taskPointId === tp.id)) {
      const sc: Score = { id: `SCORE-${sid}-${tp.id}`, courseId: cid, studentId: sid, taskPointId: tp.id, score: 85, maxScore: 100, gradedAt: now };
      createItem('scores', sc, { actor: s.userId, action: '成绩生成', detail: tp.id });
    }
    const gates = db.taskGroups.map((g) => gateStatusFor(db, sid, g.id));
    return ok({ progress: db.progress.find((p) => p.studentId === sid && p.taskPointId === tp.id), gates, taskPoint: tp, chain: { studentId: sid, taskPointId: tp.id, kpId: tp.sourceKpId } });
  }},
  // Portal / exhibition
  { method: 'GET', pattern: '/courses/:cid/portal', handler: (ctx) => {
    const { db, cid, course } = courseOf(ctx); const p = (db.meta as any).portal ?? { intro: course.description, images: 3, promo: '1 段片花（演示占位）', published: true, embedded: true, updatedAt: db.meta.demoNow };
    return ok({ ...p, course, boards: db.boards.filter((b) => b.courseId === cid).length, mode: ctx.session?.role === 'student' ? 'learn' : 'edit' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/portal', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const next = { intro: String(ctx.body?.intro ?? '').slice(0, 600), images: num(ctx.body?.images, 3), promo: String(ctx.body?.promo ?? '1 段片花（演示占位）'), published: !!ctx.body?.published, embedded: !!ctx.body?.embedded, updatedAt: new Date().toISOString() };
    patchMeta({ portal: next }); return ok({ ...next, boards: db.boards.filter((b) => b.courseId === cid).length });
  }},
  { method: 'GET', pattern: '/courses/:cid/exhibition', handler: (ctx) => { const { db, cid, course } = courseOf(ctx); const boards = db.boards.filter((b) => b.courseId === cid); return ok({ course, boards, pathBoards: boards.filter((b) => b.pathOrder != null), stats: exhibitionStats(db, cid), mode: ctx.session?.role === 'student' ? 'learn' : 'edit' }); }},
  { method: 'GET', pattern: '/courses/:cid/exhibition/stats', handler: (ctx) => { const { db, cid } = courseOf(ctx); return ok(exhibitionStats(db, cid)); }},
  { method: 'GET', pattern: '/courses/:cid/exhibition/boards', handler: (ctx) => { const { db, cid } = courseOf(ctx); let items = db.boards.filter((b) => b.courseId === cid); if (ctx.query.zone) items = items.filter((b) => b.zone === ctx.query.zone); if (ctx.query.path === '1') items = items.filter((b) => b.pathOrder != null); return ok(paginate(items, { ...ctx.query, pageSize: ctx.query.pageSize ?? 100 })); }},
  { method: 'POST', pattern: '/courses/:cid/exhibition/boards', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const max = db.boards.reduce((m, b) => Math.max(m, Number(b.id.split('-')[1])), 0);
    const board = { id: `BRD-${String(max + 1).padStart(3, '0')}`, courseId: cid, zone: String(ctx.body?.zone ?? '自由展区'), pathOrder: ctx.body?.pathOrder ?? null, title: String(ctx.body?.title ?? '新建展板'), brief: String(ctx.body?.brief ?? ''), narration: String(ctx.body?.narration ?? ''), status: '草稿', imageHint: '展板示意图' };
    createItem('boards', board, { actor: ctx.session?.userId ?? 'unknown', action: '新建展板', detail: board.title });
    return ok(board);
  }},
  { method: 'PUT', pattern: '/courses/:cid/exhibition/boards/:bid', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const b = db.boards.find((x) => x.id === ctx.params.bid); if (!b) throw new MockError(404, 'NOT_FOUND', '展板不存在');
    return ok(patchItem('boards', b.id, { ...ctx.body, id: b.id, courseId: b.courseId }, { actor: ctx.session?.userId ?? 'unknown', action: '编辑展板', detail: b.title }));
  }},
  { method: 'DELETE', pattern: '/courses/:cid/exhibition/boards/:bid', handler: (ctx) => { requireTeacher(ctx); const { db } = courseOf(ctx); deleteItem('boards', ctx.params.bid, { actor: ctx.session?.userId ?? 'unknown', action: '删除展板', detail: ctx.params.bid }); return ok({ ok: true, remaining: db.boards.length }); }},
  { method: 'POST', pattern: '/courses/:cid/exhibition/events', handler: () => ok({ accepted: true, note: '本地演示事件，未上报外部' }) },
  { method: 'GET', pattern: '/courses/:cid/benchmarks', handler: (ctx) => { const { db } = courseOf(ctx); return ok(db.benchmarks); }},
];

function exhibitionStats(db: ReturnType<typeof getDb>, cid: string) {
  const boards = db.boards.filter((b) => b.courseId === cid); const path = boards.filter((b) => b.pathOrder != null);
  return { targetBoards: db.meta.boardTarget, pathTargetBoards: 4, totalBoards: boards.length, pathBoards: path.length, freeBoards: boards.length - path.length, measureStatus: 'built', pathComplete: path.length === 4, note: '展板记录已生成；素材未执行规格校验，条件项' };
}
