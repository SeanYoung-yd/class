import type { Route } from '../router';
import type { Graph, GraphEdge, GraphNode, KnowledgePoint, KpRelation, ProblemGraph, Progress, Score, LearningRecord, TaskGroup, TaskPoint, TierRule, Task, SessionUser } from '@/types/domain';
import { getDb, patchItem, patchMeta, createItem, deleteItem, replaceCollection, counts, reloadDb } from '../db';
import { taskLearningChanged } from '../persistence';
import { ok, courseOf, requireSession, requireTeacher, studentSelf, num, paginate, MockError, courseObject, type Ctx } from './util';
import { evaluateGate, resolveTier, validateTiers, validateGraph, gateSummary, recomputeStudentScore } from '../rules';
import { validateTierBinding, tierIntersection, visibleTaskPointIds } from '@/domain/tiers';
import { isKnowledgeRelationType, knowledgeRelationType, KNOWLEDGE_RELATION_LABELS } from '@/domain/knowledgeRelations';
import { portalDraft, portalView } from '../selectors/portal';
import { completeCourseAi } from '../model-ai';
import { isPortalMaterialKey, portalPlanSchema } from '@/domain/portalMaterials';
import { computeCompletion } from '../selectors/student';
import { tierLabel, taskPointTypeLabel, TASK_POINT_TYPE_LABEL, TASK_POINT_GRADE_TYPES } from '@/data/labels';
import { taskResourceCatalog, taskResourcePages } from '../selectors/taskResources';
import { taskResourceKey } from '@/domain/taskResources';
import { CHECKIN_SECONDS, gradeSampleRows, SAMPLE_ROSTER, type TaskCheckinSession, type TaskGradeRow } from '@/domain/taskPointResults';

function graphSummary(g: Graph) {
  return { id: g.id, courseId: g.courseId, name: g.name, source: g.source, nodeCount: g.nodes.length, edgeCount: g.edges.length, maxLevel: Math.max(0, ...g.nodes.map((n) => n.level)), form: g.form, version: g.version, updatedAt: g.updatedAt, aiGenerated: !!g.aiGenerated, reviewStatus: g.reviewStatus ?? null };
}
function statsOf(g: Graph) { return { nodeCount: g.nodes.length, edgeCount: g.edges.length, maxLevel: Math.max(0, ...g.nodes.map((n) => n.level)) }; }
function newGraphId(prefix: string) { return `${prefix}-${crypto.randomUUID().slice(0, 8)}`; }
function tpOf(db: ReturnType<typeof getDb>, id: string, cid?: string) {
  const tp = db.taskPoints.find((t) => t.id === id && (!cid || t.courseId === cid));
  if (!tp) throw new MockError(404, 'NOT_FOUND', '任务点不存在');
  return tp;
}
function quizQuestionsFor(db: ReturnType<typeof getDb>, tp: TaskPoint) {
  const courseQuestions = db.questions.filter((q) => q.courseId === tp.courseId);
  const byKp = courseQuestions.filter((q) => q.kpId === tp.sourceKpId);
  const pool = byKp.length >= 3 ? byKp : courseQuestions;
  const offset = ((Number(tp.id.split('-')[1]) || 0) * 3) % Math.max(1, pool.length - 2);
  return pool.slice(offset, offset + 3);
}
function learningFor(db: ReturnType<typeof getDb>, tp: TaskPoint) {
  if (tp.type === 'video') {
    const asset = db.videoAssets.find((a) => a.taskPointId === tp.id);
    return { kind: 'video', title: asset?.name ?? tp.name, durationSec: asset?.durationSec ?? tp.durationSec, effectiveDurationSec: asset ? Math.max(0, asset.endSec - asset.startSec) : tp.effectiveDurationSec, startSec: asset?.startSec ?? 0, endSec: asset?.endSec ?? tp.effectiveDurationSec, assetId: asset?.id ?? null, requireWatchSec: Math.ceil((asset ? Math.max(0, asset.endSec - asset.startSec) : tp.effectiveDurationSec) * 0.8) };
  }
  if (tp.type === 'doc') {
    const doc = db.documents.find((d) => d.id === tp.resourceId && d.courseId === tp.courseId) ?? db.documents.find((d) => d.courseId === tp.courseId);
    const start = ((Number(tp.id.split('-')[1]) || 0) * 2) % Math.max(1, (doc?.chunks.length ?? 1) - 2);
    const pages = (doc?.chunks ?? []).slice(start, start + 3).map((c) => ({ chunkId: c.id, title: c.title, content: c.content, page: c.pageStart }));
    return { kind: 'doc', documentId: doc?.id ?? null, documentName: doc?.name ?? '课程文档', pages, requirePages: pages.length };
  }
  if (tp.type === 'quiz') {
    const items = quizQuestionsFor(db, tp).map((q) => ({ questionId: q.id, stem: q.stem, type: q.type, options: q.options }));
    return { kind: 'quiz', items, requireAll: true };
  }
  return { kind: 'homework', prompt: tp.description, requireChars: 30 };
}
function gradeQuiz(db: ReturnType<typeof getDb>, tp: TaskPoint, answers: Record<string, string>) {
  const items = quizQuestionsFor(db, tp);
  let correct = 0;
  items.forEach((q) => {
    const given = String(answers?.[q.id] ?? '').toUpperCase().split(',').map((x) => x.trim()).filter(Boolean).sort().join(',');
    const right = q.answer.toUpperCase().split(',').map((x) => x.trim()).filter(Boolean).sort().join(',');
    if (given === right) correct += 1;
  });
  return { correct, total: items.length, score: Math.round((correct / items.length) * 100) };
}
function progressOf(db: ReturnType<typeof getDb>, sid: string, tpid: string) {
  return db.progress.find((p) => p.studentId === sid && p.taskPointId === tpid);
}
function gateStatusFor(db: ReturnType<typeof getDb>, sid: string, groupId: string): { groupId: string; locked: boolean; reason: string; completed: number; total: number; rate: number | null; avg?: number | null; remaining?: number; notice?: string } {
  const group = db.taskGroups.find((g) => g.id === groupId);
  if (!group) return { groupId, locked: false, reason: 'NO_GROUP', completed: 0, total: 0, rate: null };
  const incoming = db.gates.find((g) => g.toGroupId === groupId && g.enabled);
  if (!incoming) {
    const required = group.taskPointIds
      .map((id) => db.taskPoints.find((point) => point.id === id))
      .filter((point): point is NonNullable<typeof point> => !!point && !point.elective);
    const completed = required.filter((point) => progressOf(db, sid, point.id)?.status === 'completed').length;
    return { groupId, locked: false, reason: 'NO_GATE', completed, total: required.length, rate: required.length ? completed / required.length : 1, remaining: required.length - completed };
  }
  const r = evaluateGate(db, sid, groupId);
  return { groupId, ...r };
}

type DesignWorkspace = { folders: { id: string; name: string; taskIds: string[] }[]; pbl: { mode: string; groups: { id: string; name: string; studentIds: string[] }[] }; checkins: string[] };
function workspace(db: ReturnType<typeof getDb>, cid: string): DesignWorkspace {
  return (db.meta.designWorkspace as Record<string, DesignWorkspace> | undefined)?.[cid] ?? { folders: [], pbl: { mode: '固定分组', groups: [] }, checkins: [] };
}
function saveWorkspace(db: ReturnType<typeof getDb>, cid: string, next: DesignWorkspace) {
  patchMeta({ designWorkspace: { ...(db.meta.designWorkspace as object ?? {}), [cid]: next } });
}

type StoredCheckin = TaskCheckinSession & { attempts: Record<string, number> };

function checkins(db: ReturnType<typeof getDb>) {
  return (db.meta.taskCheckinSessions ?? {}) as Record<string, StoredCheckin>;
}

function checkinKey(point: TaskPoint) { return `${point.courseId}/${point.id}`; }

function activeCheckin(session: StoredCheckin | undefined, now = Date.now()) {
  return session && !session.endedAt && Date.parse(session.endsAt) > now ? session : undefined;
}

function saveCheckin(db: ReturnType<typeof getDb>, point: TaskPoint, session: StoredCheckin) {
  patchMeta({ taskCheckinSessions: { ...checkins(db), [checkinKey(point)]: session } });
}

function publicCheckin(session: StoredCheckin): TaskCheckinSession {
  const { attempts: _, ...visible } = session;
  return { ...visible, endedAt: session.endedAt ?? (activeCheckin(session) ? null : session.endsAt) };
}

export function studentCanAccess(db: ReturnType<typeof getDb>, sid: string, tp: TaskPoint) {
  const student = db.students.find((s) => s.id === sid && s.courseId === tp.courseId);
  const task = db.tasks.find((t) => t.id === tp.taskId && t.courseId === tp.courseId);
  if (!student || !task || !task.publishedAt || tp.status !== 'published') return false;
  const tier = resolveTier(db, student.overallScore);
  if (tp.tierSetIds.length && !tp.tierSetIds.includes(tier.tierId ?? '')) return false;
  return task.publishTargets.some((target) => target.type === 'individual' ? target.ids.includes(sid) : target.type === 'class' ? target.ids.includes(student.classId) : workspace(db, tp.courseId).pbl.groups.some((group) => target.ids.includes(group.id) && group.studentIds.includes(sid)));
}

function taskGradeRows(db: ReturnType<typeof getDb>, point: TaskPoint, studentId?: string): TaskGradeRow[] {
  if (point.sample) return gradeSampleRows(point);
  const matches = (entry: { courseId: string; taskPointId: string; studentId: string }) =>
    entry.courseId === point.courseId && entry.taskPointId === point.id && (!studentId || entry.studentId === studentId);
  const scores = new Map(db.scores.filter(matches).map((score) => [score.studentId, score]));
  const progress = new Map(db.progress.filter(matches).map((item) => [item.studentId, item]));
  const records = new Map(db.records.filter((record) => matches(record) && ['progress_complete', 'check_in'].includes(record.event))
    .map((record) => [record.studentId, record]));
  return db.students.filter((student) => (!studentId || student.id === studentId) && studentCanAccess(db, student.id, point)).map(({ id, name, studentNo }) => {
    const mark = scores.get(id);
    const state = progress.get(id);
    const latest = records.get(id);
    const work = db.assignments.find((item) => item.courseId === point.courseId && item.id === `WORK-${point.id}-${id}`);
    const observed = latest?.positionSec;
    const done = state?.status === 'completed' || Boolean(mark);
    const details = [
      point.type === 'video' && observed != null ? `观看时长 · ${Math.floor(observed / 60)} 分 ${observed % 60} 秒` : '',
      point.type === 'doc' && latest ? '阅读进度 · 100%' : '',
      latest?.event === 'check_in' ? '签到状态 · 已签到' : '',
      work?.content ?? ''
    ].filter(Boolean);
    return {
      id, name, studentNo, score: mark?.score ?? state?.score ?? null,
      submittedAt: work?.submittedAt ?? latest?.at ?? (done ? state?.updatedAt ?? mark?.gradedAt : null) ?? null,
      status: done ? 'completed' : work ? 'pending' : state?.status === 'in_progress' ? 'started' : 'not_started',
      detail: details.join('\n') || (done ? '已完成任务流程' : work ? '已提交，等待教师批阅' : state?.status === 'in_progress' ? '已开始任务' : '尚未开始任务')
    };
  });
}

function competencyTasks(db: ReturnType<typeof getDb>, cid: string, session: SessionUser) {
  const isStudent = session.role === 'student';
  const pointsByTask = new Map<string, TaskPoint[]>();
  for (const point of db.taskPoints) {
    if (point.courseId !== cid || (isStudent && !studentCanAccess(db, session.studentId ?? '', point))) continue;
    const points = pointsByTask.get(point.taskId) ?? [];
    if (isStudent) {
      const { resourceRefs, ...visiblePoint } = point;
      points.push(visiblePoint);
    } else {
      points.push(point);
    }
    pointsByTask.set(point.taskId, points);
  }
  return db.tasks.filter((task) => task.courseId === cid)
    .sort((a, b) => a.orderNo - b.orderNo)
    .map((task) => ({ ...task, taskPoints: (pointsByTask.get(task.id) ?? []).sort((a, b) => a.orderNo - b.orderNo) }))
    .filter((task) => !isStudent || task.taskPoints.length > 0);
}
export function taskPointGate(db: ReturnType<typeof getDb>, sid: string, tp: TaskPoint) {
  const group = db.taskGroups.find((entry) => entry.courseId === tp.courseId && entry.taskPointIds.includes(tp.id));
  return group ? gateStatusFor(db, sid, group.id) : null;
}
export function requireStudentTask(db: ReturnType<typeof getDb>, sid: string, tp: TaskPoint) {
  if (!studentCanAccess(db, sid, tp)) throw new MockError(404, 'NOT_FOUND', '对象不存在或无权访问');
}
function learningProgressContext(ctx: Ctx) {
  const { db, cid, session } = courseOf(ctx);
  const sid = session.studentId;
  if (session.role !== 'student' || !sid) throw new MockError(403, 'PREVIEW_READONLY', '请使用学生账号记录学习进度');
  const tp = tpOf(db, String(ctx.body?.taskPointId ?? ctx.body?.tpid ?? ''), cid);
  requireStudentTask(db, sid, tp);
  if (!['video', 'doc', 'quiz', 'homework'].includes(tp.type)) throw new MockError(422, 'VALIDATION_FAILED', '本任务点由教师确认完成');
  const gate = taskPointGate(db, sid, tp);
  if (gate?.locked) throw new MockError(403, 'TASKPOINT_LOCKED', gate.notice ?? '任务点未解锁', gate);
  return { db, cid, session, sid, tp };
}
function knowledgeVisible(db: ReturnType<typeof getDb>, kp: KnowledgePoint, sid?: string | null) {
  const classIds = (db.meta.resourceMetadata as Record<string, Record<string, { classIds?: string[] }>> | undefined)?.[kp.courseId]?.[`kp:${kp.id}`]?.classIds;
  return !sid || !classIds?.length || classIds.includes(db.students.find((student) => student.id === sid)?.classId ?? '');
}
function knowledgeGraphEdges(db: ReturnType<typeof getDb>, nodes: GraphNode[]): GraphEdge[] {
  const nodeByKp = new Map(nodes.flatMap((node) => node.sourceKpId ? [[node.sourceKpId, node.id]] : []));
  return db.kpRelations.flatMap((relation) => {
    const sourceId = nodeByKp.get(relation.fromKpId);
    const targetId = nodeByKp.get(relation.toKpId);
    if (!sourceId || !targetId) return [];
    return [{ id: relation.id, sourceId, targetId, relationType: knowledgeRelationType(relation), label: relation.relation }];
  });
}
function hiddenGraphPointIds(db: ReturnType<typeof getDb>, session: SessionUser) {
  return new Set(db.kps.filter((point) => !session.courseIds.includes(point.courseId) || !knowledgeVisible(db, point, session.studentId)).map((point) => point.id));
}

function graphForViewer(db: ReturnType<typeof getDb>, graph: Graph, hiddenPointIds: ReadonlySet<string>) {
  const nodes = graph.nodes.filter((node) => !node.sourceKpId || !hiddenPointIds.has(node.sourceKpId));
  const nodeIds = new Set(nodes.map((node) => node.id));
  const edges = graph.edges.filter((edge) => nodeIds.has(edge.sourceId) && nodeIds.has(edge.targetId));
  const knowledgeEdges = knowledgeGraphEdges(db, nodes);
  return { graph: { ...graph, nodes, edges }, knowledgeEdges, nodeIds };
}

function selectedGraphNodes(graph: Graph, body: any) {
  if (!Array.isArray(body?.nodeIds)) return graph.nodes;
  const ids = new Set(body.nodeIds.map(String));
  if (!ids.size || [...ids].some((id) => !graph.nodes.some((n) => n.id === id))) throw new MockError(422, 'VALIDATION_FAILED', '请选择有效的图谱节点');
  return graph.nodes.filter((n) => ids.has(n.id));
}
function chapterGraph(db: ReturnType<typeof getDb>, cid: string, chapterId?: string): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const base = db.graphs.find((g) => g.courseId === cid);
  if (!chapterId) return { nodes: base?.nodes.map((n) => ({ ...n })) ?? [], edges: base?.edges.map((e) => ({ ...e })) ?? [] };
  const chapter = db.chapters.find((c) => c.courseId === cid && c.id === chapterId);
  if (!chapter) throw new MockError(422, 'VALIDATION_FAILED', '所选章节不存在');
  const points = db.kps.filter((k) => k.courseId === cid && (k.chapterId === chapterId || k.sectionId === chapterId));
  const nodes: GraphNode[] = points.map((k) => ({ id: `GN-${k.id}`, name: k.name, sourceKpId: k.id, level: 3, parentId: null }));
  const edges = nodes.slice(1).map((n, i) => ({ id: `GE-CH-${i}`, sourceId: nodes[i].id, targetId: n.id, relationType: 'related', label: '关联' }));
  return { nodes, edges };
}

export const designRoutes: Route[] = [
  // Graphs
  { method: 'GET', pattern: '/courses/:cid/graphs', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const hiddenPointIds = hiddenGraphPointIds(db, session);
    return ok(db.graphs.filter((g) => g.courseId === cid && (session.role !== 'student' || g.reviewStatus !== 'pending')).map((g) => {
      const { graph, knowledgeEdges } = graphForViewer(db, g, hiddenPointIds);
      const summary = graphSummary(graph);
      return { ...summary, edgeCount: g.edges.length, baseEdgeCount: summary.edgeCount, knowledgeEdgeCount: knowledgeEdges.length, totalEdgeCount: summary.edgeCount + knowledgeEdges.length };
    }));
  }},
  { method: 'POST', pattern: '/courses/:cid/graphs/generate', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid, course } = courseOf(ctx); if (course.shell) throw new MockError(422, 'VALIDATION_FAILED', '章节壳不支持生成图谱；请选择主课'); const base = chapterGraph(db, cid, ctx.body?.chapterId);
    const source = ['ai','chapters','import'].includes(ctx.body?.source) ? ctx.body.source : 'ai';
    const id = newGraphId(source === 'ai' ? 'G-AI' : source === 'import' ? 'G-IMP' : 'G-CH');
    const graph: Graph = { id, courseId: cid, name: ctx.body?.name || (source === 'ai' ? 'AI 生成知识图谱' : source === 'import' ? '导入图谱' : '章节转化图谱'), source, sourceKpId: null, nodes: base.nodes.map((n) => ({ ...n })), edges: base.edges.map((e) => ({ ...e })), form: 'tree', version: 1, updatedAt: new Date().toISOString(), aiGenerated: source === 'ai', reviewStatus: source === 'ai' ? 'pending' : undefined };
    createItem('graphs', graph, { actor: ctx.session?.userId ?? 'unknown', action: '新建图谱', detail: graph.name });
    return ok({ graph, summary: graphSummary(graph), notice: source === 'ai' ? '已生成知识图谱建议，审核后可发布' : source === 'import' ? '导入成功，节点与关系已校验' : '章节转化成功，已关联资源' });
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
    requireTeacher(ctx); const { db, cid, course } = courseOf(ctx); if (course.shell) throw new MockError(422, 'VALIDATION_FAILED', '章节壳不支持章节转化'); const base = chapterGraph(db, cid, ctx.body?.chapterId);
    const graph: Graph = { ...base, id: newGraphId('G-CH'), courseId: cid, name: '章节生成图谱', source: 'chapters', form: 'tree', version: 1, updatedAt: new Date().toISOString() };
    createItem('graphs', graph, { actor: ctx.session?.userId ?? 'unknown', action: '章节转化图谱', detail: graph.name });
    return ok({ graph, summary: graphSummary(graph), linkedResources: db.kps.filter((k) => graph.nodes.some((n) => n.sourceKpId === k.id)).reduce((count, k) => count + k.resourceIds.length, 0) });
  }},
  { method: 'GET', pattern: '/courses/:cid/graphs/:gid', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx); const g = db.graphs.find((x) => x.id === ctx.params.gid && x.courseId === cid);
    if (!g || ctx.session?.role === 'student' && g.reviewStatus === 'pending') throw new MockError(404, 'NOT_FOUND', '图谱不存在');
    const { graph, knowledgeEdges, nodeIds } = graphForViewer(db, g, hiddenGraphPointIds(db, session));
    const references = db.taskPoints.filter((tp) => tp.courseId === cid && tp.generatedFromNodeId && nodeIds.has(tp.generatedFromNodeId)).map((tp) => ({ taskPointId: tp.id, name: tp.name, nodeId: tp.generatedFromNodeId }));
    return ok({ ...graph, knowledgeEdges, stats: statsOf({ ...graph, edges: [...graph.edges, ...knowledgeEdges] }), references: session.studentId ? [] : references, mode: session.role === 'student' ? 'learn' : 'edit' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/graphs/:gid', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const g = courseObject(db.graphs, ctx.params.gid, cid, '图谱不存在');
    const nodes = ctx.body?.nodes ?? g.nodes; const edges = ctx.body?.edges ?? g.edges;
    const err = validateGraph(nodes, edges);
    if (err) throw new MockError(422, 'VALIDATION_FAILED', err);
    const nodeIds = new Set(nodes.map((n: GraphNode) => n.id));
    const danglingParent = nodes.find((n: GraphNode) => n.parentId && !nodeIds.has(n.parentId));
    if (danglingParent) throw new MockError(422, 'VALIDATION_FAILED', `节点 ${danglingParent.id} 的父节点不存在，请先迁移子节点`);
    const removed = g.nodes.filter((n) => !nodeIds.has(n.id)).map((n) => n.id);
    const referenced = db.taskPoints.filter((tp) => tp.courseId === g.courseId && tp.generatedFromNodeId && removed.includes(tp.generatedFromNodeId));
    if (referenced.length) throw new MockError(422, 'NODE_REFERENCED', `节点被 ${referenced.length} 个任务点引用（${referenced.slice(0, 3).map((t) => t.id).join('、')}），请先迁移或解除引用`, { references: referenced.map((t) => ({ taskPointId: t.id, name: t.name, nodeId: t.generatedFromNodeId })) });
    if (ctx.body?.version != null && Number(ctx.body.version) !== g.version) throw new MockError(409, 'STALE_VERSION', '图谱已被其他页面修改，请刷新后重试');
    const next = { ...g, name: ctx.body?.name ?? g.name, nodes, edges, reviewStatus: ctx.body?.publish && g.aiGenerated ? 'approved' as const : g.reviewStatus, form: ctx.body?.form ?? g.form, version: g.version + 1, updatedAt: new Date().toISOString() };
    patchItem('graphs', g.id, next, { actor: ctx.session?.userId ?? 'unknown', action: '保存图谱', detail: next.name });
    return ok({ ...next, stats: statsOf(next), mode: 'edit' });
  }},
  { method: 'POST', pattern: '/courses/:cid/graphs/:gid/beautify', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const g = courseObject(db.graphs, ctx.params.gid, cid, '图谱不存在');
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
    const { db, cid, session } = courseOf(ctx);
    const graph = courseObject(db.graphs, ctx.params.gid, cid, '图谱不存在');
    if (session.role === 'student' && graph.reviewStatus === 'pending') throw new MockError(404, 'NOT_FOUND', '图谱不存在');
    const problem = db.problems.find((item) => item.courseId === cid);
    const children = problem?.children ?? [];
    return ok({ ...problem, coreQuestion: problem?.coreQuestion ?? graph.name, children: children.map((item) => ({ ...item, answer: session.role === 'student' ? '' : item.answer })) });
  }},
  { method: 'POST', pattern: '/courses/:cid/graphs/:gid/problem/compare', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const graph = courseObject(db.graphs, ctx.params.gid, cid, '图谱不存在');
    if (session.role === 'student' && graph.reviewStatus === 'pending') throw new MockError(404, 'NOT_FOUND', '图谱不存在');
    const problem = db.problems.find((item) => item.courseId === cid);
    if (!problem) throw new MockError(404, 'NOT_FOUND', '问题图谱不存在');
    const answers = ctx.body?.answers ?? {};
    const connected = ctx.body?.connectedOrderNos;
    if (connected === undefined) {
      return ok(problem.children.filter((item) => String(answers[item.orderNo] ?? '').trim()).map((item) => ({ ...item, response: String(answers[item.orderNo]).trim() })));
    }
    const chapterId = String(ctx.body?.chapterId ?? '');
    const group = String(ctx.body?.contentGroup ?? '');
    const chapterIds = new Set(db.chapters.filter((chapter) => chapter.courseId === cid && (chapter.id === chapterId || chapter.parentId === chapterId)).map((chapter) => chapter.id));
    const visible = problem.children.filter((item) => (!chapterId || chapterIds.has(item.chapterId ?? '')) && (!group || item.contentGroup === group));
    if (!Array.isArray(connected) || !connected.length || connected.some((orderNo) => !visible.some((item) => item.orderNo === orderNo))) {
      throw new MockError(422, 'VALIDATION_FAILED', '请连接当前范围内的至少一个子问题');
    }
    const links = new Set<number>(connected);
    return ok(visible.map((item) => ({
      ...item,
      connected: links.has(item.orderNo),
      response: links.has(item.orderNo) ? String(answers[item.orderNo] ?? '').trim() : '',
    })));
  }},
  { method: 'PUT', pattern: '/courses/:cid/graphs/:gid/problem', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); courseObject(db.graphs, ctx.params.gid, cid, '图谱不存在');
    const problem = db.problems.find((item) => item.courseId === cid);
    const coreQuestion = String(ctx.body?.coreQuestion ?? '').trim();
    if (!coreQuestion || !Array.isArray(ctx.body?.children) || !ctx.body.children.length || ctx.body.children.length > 30) throw new MockError(422, 'VALIDATION_FAILED', '请填写核心问题和 1 至 30 个子问题');
    const children: ProblemGraph['children'] = ctx.body.children.map((item: Record<string, unknown> | null, index: number) => ({
      question: String(item?.question ?? '').trim(),
      answer: String(item?.answer ?? '').trim(),
      chapterId: String(item?.chapterId ?? ''),
      contentGroup: String(item?.contentGroup ?? '').trim(),
      orderNo: index + 1,
    }));
    if (children.some((item) => !item.question || !item.answer)) throw new MockError(422, 'VALIDATION_FAILED', '请填写全部子问题及标准答案');
    const chapterIds = new Set(db.chapters.filter((chapter) => chapter.courseId === cid).map((chapter) => chapter.id));
    if (children.some((item) => item.chapterId && !chapterIds.has(item.chapterId))) throw new MockError(422, 'VALIDATION_FAILED', '请选择本课程的章节');
    const next: ProblemGraph = { id: problem?.id ?? newGraphId('PROB'), courseId: cid, coreQuestion, children, version: (problem?.version ?? 0) + 1 };
    if (problem) patchItem('problems', problem.id, { ...next });
    else createItem('problems', next);
    return ok(next);
  }},
  { method: 'GET', pattern: '/courses/:cid/graph-chapters', handler: (ctx) => {
    const { db, cid } = courseOf(ctx);
    return ok(db.chapters.filter((c) => c.courseId === cid).map((c) => ({ ...c, knowledgeCount: db.kps.filter((k) => k.courseId === cid && (k.chapterId === c.id || k.sectionId === c.id)).length })));
  }},
  { method: 'POST', pattern: '/courses/:cid/graphs/:gid/sync/preview', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const g = courseObject(db.graphs, ctx.params.gid, cid, '图谱不存在');
    const targetCourse = db.courses.find((c) => c.id !== cid && c.id === (ctx.body?.courseId ?? 'COURSE-CSI-SHELL') && ctx.session!.courseIds.includes(c.id));
    if (!targetCourse) throw new MockError(422, 'VALIDATION_FAILED', '请选择可同步的其他课程');
    const target = db.graphs.find((x) => x.id === (ctx.body?.graphId ?? 'G-SHELL') && x.courseId === targetCourse.id);
    const selected = selectedGraphNodes(g, ctx.body);
    const targetNames = new Set((target?.nodes ?? []).map((n) => n.name));
    const add = selected.filter((n) => !targetNames.has(n.name));
    return ok({ targetCourseId: targetCourse.id, targetCourseName: targetCourse.name, total: selected.length, addCount: add.length, conflictCount: selected.length - add.length, nodes: g.nodes, add, mode: 'preview' });
  }},
  { method: 'POST', pattern: '/courses/:cid/graphs/:gid/sync', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const g = courseObject(db.graphs, ctx.params.gid, cid, '图谱不存在');
    const selected = selectedGraphNodes(g, ctx.body);
    const targetCourse = db.courses.find((c) => c.id !== cid && c.id === (ctx.body?.courseId ?? 'COURSE-CSI-SHELL') && ctx.session!.courseIds.includes(c.id));
    if (!targetCourse) throw new MockError(422, 'VALIDATION_FAILED', '请选择可同步的其他课程');
    const target = db.graphs.find((x) => x.id === (ctx.body?.graphId ?? 'G-SHELL') && x.courseId === targetCourse.id);
    const existing = target?.nodes ?? [];
    const seen = new Map(existing.map((n) => [n.name, n.id]));
    const mapped = new Map<string, string>();
    const add: GraphNode[] = [];
    selected.forEach((node) => {
      const id = seen.get(node.name) ?? `${g.id}-${node.id}`;
      mapped.set(node.id, id);
      if (!seen.has(node.name)) { add.push({ ...node, id }); seen.set(node.name, id); }
    });
    const addedNodes = add.map((n) => ({ ...n, parentId: n.parentId ? mapped.get(n.parentId) ?? null : null }));
    const existingEdges = target?.edges ?? [];
    const edges = g.edges.filter((e) => mapped.has(e.sourceId) && mapped.has(e.targetId)).map((e) => ({ ...e, id: `${g.id}-${e.id}`, sourceId: mapped.get(e.sourceId)!, targetId: mapped.get(e.targetId)! })).filter((e) => !existingEdges.some((other) => other.sourceId === e.sourceId && other.targetId === e.targetId && other.label === e.label));
    const next: Graph = { id: target?.id ?? (targetCourse.shell ? 'G-SHELL' : newGraphId('G-SYNC')), courseId: targetCourse.id, name: target?.name ?? '跨课程同步图谱', source: target?.source ?? 'sync', nodes: [...existing, ...addedNodes], edges: [...existingEdges, ...edges], form: target?.form ?? 'tree', version: (target?.version ?? 0) + 1, updatedAt: db.meta.teachingNow };
    if (target) patchItem('graphs', target.id, { ...next });
    else createItem('graphs', next);
    return ok({ ok: true, targetCourseId: next.courseId, nodeCount: next.nodes.length, added: add.length, conflictCount: selected.length - add.length, dedup: true, notice: `同步完成，新增 ${add.length} 个节点，已存在 ${selected.length - add.length} 个节点` });
  }},
  { method: 'POST', pattern: '/courses/:cid/graphs/:gid/taskpoints', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const graph = courseObject(db.graphs, ctx.params.gid, cid, '图谱不存在'); const node = graph.nodes.find((n) => n.id === ctx.body?.nodeId);
    if (!node) throw new MockError(404, 'NOT_FOUND', '节点不存在');
    const max = db.taskPoints.reduce((m, t) => Math.max(m, Number(t.id.split('-')[1])), 0);
    const tp: TaskPoint = { id: `TP-${String(max + 1).padStart(3, '0')}`, courseId: cid, taskId: 'TASK-09', projectId: 'PROJ-03', name: `${node.name}（由节点生成）`, type: 'doc', resourceId: null, durationSec: 300, effectiveDurationSec: 300, elective: false, tierTag: null, status: 'draft', generatedFromNodeId: node.id, sourceKpId: node.sourceKpId, gateGroupIds: [], tierSetIds: [], orderNo: max + 1, description: '由知识图谱节点生成的任务点。' };
    createItem('taskPoints', tp, { actor: ctx.session?.userId ?? 'unknown', action: '节点生成任务点', detail: tp.name });
    if (node.sourceKpId) { const kp = db.kps.find((k) => k.id === node.sourceKpId); if (kp) patchItem('kps', kp.id, { resourceIds: [...kp.resourceIds, tp.id] }); }
    return ok(tp);
  }},
  // Competency
  { method: 'GET', pattern: '/courses/:cid/competency/tree', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const projectId = String(ctx.query.projectId ?? '');
    const isStudent = session.role === 'student';
    const trimEmptyBranches = isStudent || Boolean(projectId);
    const tasks = competencyTasks(db, cid, session);
    const projects = db.projects.filter((project) => project.courseId === cid && (!projectId || project.id === projectId || project.projectKey === projectId))
      .sort((a, b) => a.orderNo - b.orderNo)
      .map((project) => ({ ...project, tasks: tasks.filter((task) => task.projectId === project.id) }))
      .filter((project) => !isStudent || project.tasks.length > 0);
    const jobs = db.jobs.filter((job) => job.courseId === cid)
      .map((job) => ({ ...job, projects: projects.filter((project) => project.jobId === job.id && project.jobGroupId === job.jobGroupId) }))
      .filter((job) => !trimEmptyBranches || job.projects.length > 0);
    const groups = db.jobGroups.filter((group) => group.courseId === cid)
      .map((group) => ({ ...group, jobs: jobs.filter((job) => job.jobGroupId === group.id) }))
      .filter((group) => !trimEmptyBranches || group.jobs.length > 0);
    const visibleJobs = groups.flatMap((group) => group.jobs);
    const visibleProjects = visibleJobs.flatMap((job) => job.projects);
    const visibleTasks = visibleProjects.flatMap((project) => project.tasks);
    const visiblePoints = visibleTasks.flatMap((task) => task.taskPoints);
    const types: Record<string, number> = {};
    for (const { type } of visiblePoints) types[type] = (types[type] ?? 0) + 1;
    return ok({ groups, counts: { jobGroups: groups.length, jobs: visibleJobs.length, projects: visibleProjects.length, tasks: visibleTasks.length, taskPoints: visiblePoints.length, types }, mode: isStudent ? 'learn' : 'edit' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/projects/:pid', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const p = db.projects.find((x) => x.id === ctx.params.pid && x.courseId === cid); if (!p) throw new MockError(404, 'NOT_FOUND', '项目不存在');
    const key = String(ctx.body?.projectKey ?? p.projectKey).trim(); if (!key) throw new MockError(422, 'VALIDATION_FAILED', '项目标识不能为空');
    return ok(patchItem('projects', p.id, { name: ctx.body?.name ?? p.name, projectKey: key, description: ctx.body?.description ?? p.description }, { actor: ctx.session?.userId ?? 'unknown', action: '编辑项目', detail: p.id }));
  }},
  { method: 'PUT', pattern: '/courses/:cid/tasks/:tid', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const t = db.tasks.find((x) => x.id === ctx.params.tid && x.courseId === cid); if (!t) throw new MockError(404, 'NOT_FOUND', '任务不存在');
    return ok(patchItem('tasks', t.id, { name: ctx.body?.name ?? t.name, description: ctx.body?.description ?? t.description }, { actor: ctx.session?.userId ?? 'unknown', action: '编辑任务', detail: t.id }));
  }},
  { method: 'GET', pattern: '/courses/:cid/projects/:pid', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const project = courseObject(db.projects, ctx.params.pid, cid, '项目不存在');
    const tasks = competencyTasks(db, cid, session).filter((task) => task.projectId === project.id)
      .map(({ taskPoints, ...task }) => ({ ...task, taskPointCount: taskPoints.length }));
    if (session.role === 'student' && !tasks.length) throw new MockError(404, 'NOT_FOUND', '项目不存在或无权访问');
    return ok({ ...project, tasks, mode: session.role === 'student' ? 'learn' : 'edit' });
  }},
  { method: 'GET', pattern: '/courses/:cid/tasks/:tid', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const task = courseObject(competencyTasks(db, cid, session), ctx.params.tid, cid, '任务不存在或无权访问');
    const optInIds = ((db.meta.taskOptIns as Record<string, Record<string, string[]>> | undefined)?.[session.studentId ?? ''] ?? {})[task.id] ?? [];
    const pointIds = new Set(task.taskPoints.map((point) => point.id));
    const taskGroups: Pick<TaskGroup, 'id' | 'name' | 'taskPointIds'>[] = db.taskGroups.filter((group) => group.courseId === cid)
      .sort((a, b) => a.orderNo - b.orderNo)
      .map(({ id, name, taskPointIds }) => ({ id, name, taskPointIds: taskPointIds.filter((pointId) => pointIds.has(pointId)) }))
      .filter((group) => group.taskPointIds.length > 0);
    return ok({ ...task, optInIds, project: db.projects.find((project) => project.courseId === cid && project.id === task.projectId), taskGroups, mode: session.role === 'student' ? 'learn' : 'edit' });
  }},
  { method: 'GET', pattern: '/courses/:cid/taskpoints/:tpid', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const tp = tpOf(db, ctx.params.tpid, cid);
    const session = requireSession(ctx); const sid = session.role === 'student' ? session.studentId : String(ctx.query.studentId ?? 'STU-01');
    if (session.role === 'student' && sid) {
      requireStudentTask(db, sid, tp);
      const tier = resolveTier(db, db.students.find((s) => s.id === sid)?.overallScore ?? 0);
      if (tp.tierSetIds.length && !tp.tierSetIds.includes(tier.tierId ?? '')) throw new MockError(404, 'NOT_FOUND', '对象不存在或无权访问');
    }
    const gate = taskPointGate(db, sid ?? 'STU-01', tp);
    const locked = session.role === 'student' && gate ? gate.locked : false;
    const realType = ['video','doc','quiz','homework'].includes(tp.type);
    const checkinSession = tp.type === 'custom' ? checkins(db)[checkinKey(tp)] : undefined;
    const legacyCheckin = tp.type === 'custom' && workspace(db, cid).checkins.includes(tp.id);
    const checkinOpen = tp.type === 'checkin' || Boolean(activeCheckin(checkinSession) || legacyCheckin);
    const checkinReleased = tp.type === 'custom' && session.role !== 'student' ? Boolean(checkinSession || legacyCheckin) : undefined;
    const learning = locked ? null : realType ? learningFor(db, tp) : { kind: 'generic', typeLabel: taskPointTypeLabel(tp.type), checkinOpen, notice: tp.description };
    const modelEmbeds = locked ? [] : (tp.modelEmbeds ?? []);
    const embeddedModels = modelEmbeds.flatMap((embed) => {
      const model = db.models.find((item) => item.courseId === cid && item.id === embed.modelId);
      return model ? [{ ...embed, name: model.name }] : [];
    });
    const submissions = tp.type === 'homework' ? db.assignments.filter((item) => item.courseId === cid &&
      item.id === `WORK-${tp.id}-${item.studentId}` &&
      (session.role !== 'student' || (!locked && item.studentId === sid))) : [];
    return ok({ ...tp, checkinReleased, resourceRefs: locked ? [] : tp.resourceRefs ?? [], modelEmbeds, embeddedModels, typeLabel: taskPointTypeLabel(tp.type), resource: locked ? null : (tp.resourceId ? db.resources.find((r) => r.id === tp.resourceId) ?? null : null), learning, submissions, rule: { gateGroupIds: tp.gateGroupIds, tierSetIds: tp.tierSetIds, elective: tp.elective }, mode: session.role === 'student' ? 'learn' : 'edit', locked: locked ? { reason: gate?.reason ?? 'GATE_LOCKED', rate: gate?.rate ?? null, completed: gate?.completed ?? 0, total: gate?.total ?? 0, notice: gate?.notice } : null, sourceKp: tp.sourceKpId ? db.kps.find((k) => k.id === tp.sourceKpId) : null, generatedFromNode: tp.generatedFromNodeId, progress: db.progress.find((p) => p.studentId === sid && p.taskPointId === tp.id) ?? null, materializedScore: db.scores.find((s) => s.studentId === sid && s.taskPointId === tp.id)?.score ?? null });
  }},
  { method: 'POST', pattern: '/courses/:cid/taskpoints', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const name = String(ctx.body?.name ?? '').trim();
    const type = String(ctx.body?.type ?? '');
    if (!name) throw new MockError(422, 'VALIDATION_FAILED', '任务点名称不能为空');
    const validTypes = Object.keys(TASK_POINT_TYPE_LABEL);
    if (!validTypes.includes(type)) throw new MockError(422, 'VALIDATION_FAILED', '请选择任务点类型');
    const task = db.tasks.find((t) => t.id === String(ctx.body?.taskId ?? '') && t.courseId === cid) ?? db.tasks.find((t) => t.courseId === cid);
    if (!task) throw new MockError(422, 'VALIDATION_FAILED', '请先创建所属任务');
    const max = db.taskPoints.reduce((m, t) => Math.max(m, Number(t.id.split('-')[1]) || 0), 0);
    const tp: TaskPoint = { id: `TP-${String(max + 1).padStart(3, '0')}`, courseId: cid, taskId: task.id, projectId: task.projectId, name, type: type as TaskPoint['type'], resourceId: null, durationSec: 300, effectiveDurationSec: 300, elective: false, tierTag: null, status: 'published', generatedFromNodeId: null, sourceKpId: null, gateGroupIds: [], tierSetIds: [], orderNo: max + 1, description: String(ctx.body?.description ?? '') || `${name}的任务点说明。` };
    createItem('taskPoints', tp, { actor: ctx.session?.userId ?? 'unknown', action: '新建任务点', detail: tp.name });
    return ok({ ...tp, typeLabel: taskPointTypeLabel(tp.type) });
  }},
  { method: 'POST', pattern: '/courses/:cid/taskpoints/:tpid/check-in', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const s = requireSession(ctx);
    if (s.role !== 'student' || !s.studentId) throw new MockError(403, 'PREVIEW_READONLY', '请使用学生账号签到');
    const tp = tpOf(db, ctx.params.tpid, cid);
    requireStudentTask(db, s.studentId, tp);
    const group = db.taskGroups.find((g) => g.courseId === cid && g.taskPointIds.includes(tp.id));
    if (group && gateStatusFor(db, s.studentId, group.id).locked) throw new MockError(403, 'TASKPOINT_LOCKED', '请先完成前置任务');
    const session = tp.type === 'custom' ? checkins(db)[checkinKey(tp)] : undefined;
    if (session) {
      const now = Date.now();
      if (!activeCheckin(session, now)) throw new MockError(422, 'CHECKIN_CLOSED', '本轮签到已结束，请联系教师');
      if (ctx.body?.sessionId && ctx.body.sessionId !== session.id) throw new MockError(422, 'CHECKIN_CLOSED', '该二维码已失效，请扫描当前二维码');
      const studentId = s.studentId;
      const row = session.rows.find((row) => row.id === studentId);
      if (!row) throw new MockError(403, 'FORBIDDEN', '你不在本轮签到名单中');
      if (row.signedAt) return ok({ ok: true, idempotent: true, message: '本轮已签到' });
      if ((session.attempts[studentId] ?? 0) >= 8) throw new MockError(429, 'CHECKIN_ATTEMPTS', '本轮尝试次数已用完，请联系教师');
      if (!/^\d{6}$/.test(ctx.body?.code ?? '') || ctx.body.code !== session.code) {
        saveCheckin(db, tp, { ...session, attempts: { ...session.attempts, [studentId]: (session.attempts[studentId] ?? 0) + 1 } });
        throw new MockError(422, 'CHECKIN_CODE', '签到码不正确，请核对后重试');
      }
      saveCheckin(db, tp, {
        ...session, rows: session.rows.map((entry) => entry.id === studentId ? { ...entry, signedAt: new Date(now).toISOString() } : entry)
      });
      if (tp.sample) return ok({ ok: true, idempotent: false, message: '教学样例签到成功' });
    } else if (tp.type !== 'checkin' && !(tp.type === 'custom' && workspace(db, cid).checkins.includes(tp.id))) {
      throw new MockError(422, 'CHECKIN_CLOSED', '教师尚未发放签到');
    }
    const existing = db.progress.find((p) => p.studentId === s.studentId && p.taskPointId === tp.id && p.status === 'completed');
    if (existing) return ok({ ok: true, idempotent: true, progress: existing, message: '今日已签到' });
    const now = db.meta.teachingNow;
    const progress: Progress = { id: `PRG-${s.studentId}-${tp.id}`, courseId: cid, studentId: s.studentId, taskPointId: tp.id, status: 'completed', score: 100, maxScore: 100, updatedAt: now };
    const previous = progressOf(db, s.studentId, tp.id);
    if (previous) patchItem('progress', previous.id, { status: progress.status, score: progress.score, updatedAt: now });
    else createItem('progress', progress, { actor: s.userId, action: '任务点签到', detail: tp.id });
    createItem('records', { id: `REC-${Date.now().toString(36)}`, courseId: cid, studentId: s.studentId, taskPointId: tp.id, event: 'check_in', at: now, positionSec: null, videoVersionId: null, source: 'student_action' }, { actor: s.userId, action: '签到', detail: tp.id });
    return ok({ ok: true, idempotent: false, progress, message: '签到成功' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/taskpoints/:tpid', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const tp = tpOf(db, ctx.params.tpid, cid);
    const patch: Partial<TaskPoint> = {};
    if (ctx.body?.type !== undefined && !Object.prototype.hasOwnProperty.call(TASK_POINT_TYPE_LABEL, ctx.body.type)) throw new MockError(422, 'VALIDATION_FAILED', '请选择任务点类型');
    if (ctx.body?.name !== undefined && !String(ctx.body.name).trim()) throw new MockError(422, 'VALIDATION_FAILED', '任务点名称不能为空');
    (['name','description','type','elective','tierTag','durationSec','effectiveDurationSec','resourceId'] as const).forEach((k) => {
      if (ctx.body?.[k] !== undefined) Object.assign(patch, { [k]: ctx.body[k] });
    });
    const learningChanged = !tp.learningEdited && taskLearningChanged(tp, patch);
    if (learningChanged) patch.learningEdited = true;
    const next = patchItem('taskPoints', tp.id, patch, { actor: ctx.session?.userId ?? 'unknown', action: '编辑任务点', detail: tp.id });
    if (learningChanged) reloadDb();
    return ok(next);
  }},
  { method: 'PUT', pattern: '/courses/:cid/taskpoints/:tpid/elective', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const tp = tpOf(db, ctx.params.tpid, cid);
    const next = patchItem('taskPoints', tp.id, { elective: !!ctx.body?.elective }, { actor: ctx.session?.userId ?? 'unknown', action: '切换选学', detail: `${tp.id} elective=${!!ctx.body?.elective}` });
    return ok({ taskPoint: next, summary: gateSummary(db, cid) });
  }},
  { method: 'GET', pattern: '/courses/:cid/taskpoints/:tpid/chain', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const tp = tpOf(db, ctx.params.tpid, cid);
    const { resourceRefs, ...taskPoint } = tp;
    return ok({ taskPoint, node: db.graphs[0]?.nodes.find((n) => n.id === tp.generatedFromNodeId) ?? null, kp: db.kps.find((k) => k.id === tp.sourceKpId) ?? null, resource: db.resources.find((r) => r.id === tp.resourceId) ?? null, records: db.records.filter((r) => r.taskPointId === tp.id).length, scores: db.scores.filter((s) => s.taskPointId === tp.id).length });
  }},
  { method: 'GET', pattern: '/courses/:cid/taskpoints/:tpid/resource-options', handler: (ctx) => {
    const teacher = requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const tp = tpOf(db, ctx.params.tpid, cid);
    return ok({ options: taskResourceCatalog(db, teacher.courseIds), selected: tp.resourceRefs ?? [],
      courses: db.courses.filter(({ id }) => teacher.courseIds.includes(id)).map(({ id, name }) => ({ id, name })) });
  }},
  { method: 'PUT', pattern: '/courses/:cid/taskpoints/:tpid/resource-refs', handler: (ctx) => {
    const teacher = requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const tp = tpOf(db, ctx.params.tpid, cid);
    const key = ctx.body?.key;
    const attach = ctx.body?.attach;
    if (typeof key !== 'string' || typeof attach !== 'boolean') throw new MockError(422, 'VALIDATION_FAILED', '请选择资源');
    const refs = tp.resourceRefs ?? [];
    const previous = refs.find((item) => taskResourceKey(item) === key);
    if (attach) {
      if (previous) return ok(refs);
      if (refs.length >= 20) throw new MockError(422, 'VALIDATION_FAILED', '一个任务点最多引用 20 项资源');
      const entry = taskResourceCatalog(db, teacher.courseIds).find((item) => taskResourceKey(item) === key);
      if (!entry) throw new MockError(404, 'NOT_FOUND', '资源不存在或无权引用');
      const next = [...refs, { kind: entry.kind, courseId: entry.courseId, id: entry.id }];
      return ok(patchItem('taskPoints', tp.id, { resourceRefs: next }).resourceRefs);
    }
    if (!previous) return ok(refs);
    return ok(patchItem('taskPoints', tp.id, { resourceRefs: refs.filter((item) => item !== previous) }).resourceRefs);
  }},
  { method: 'GET', pattern: '/courses/:cid/taskpoints/:tpid/resource-refs', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const tp = tpOf(db, ctx.params.tpid, cid);
    if (session.role === 'student') {
      requireStudentTask(db, session.studentId ?? '', tp);
      if (taskPointGate(db, session.studentId ?? '', tp)?.locked) throw new MockError(403, 'TASKPOINT_LOCKED', '请先完成前置任务');
    } else {
      requireTeacher(ctx);
    }
    const refs = tp.resourceRefs ?? [];
    const keys = new Set(refs.map(taskResourceKey));
    const restrictions = db.meta.resourceMetadata as Record<string, Record<string, { classIds?: string[] }>> | undefined;
    const student = db.students.find((item) => item.id === session.studentId && item.courseId === cid);
    const allowedByClass = (courseId: string, id: string) => {
      if (session.role !== 'student') return true;
      const classes = restrictions?.[courseId]?.[id]?.classIds ?? [];
      return !classes.length || courseId === cid && classes.includes(student?.classId ?? '');
    };
    const entries = taskResourceCatalog(db, refs.map(({ courseId }) => courseId)).filter((item) => {
      if (!keys.has(taskResourceKey(item))) return false;
      if (session.role !== 'student') return true;
      if (!allowedByClass(item.courseId, item.id)) return false;
      if (item.kind === 'video') {
        const asset = db.videoAssets.find((video) => video.id === item.id && video.courseId === item.courseId);
        return !!asset && allowedByClass(asset.courseId, asset.taskPointId);
      }
      if (item.kind !== 'knowledge') return true;
      const source = db.documents.find((doc) => doc.id === item.id && doc.courseId === item.courseId)?.sourceLiteratureId;
      return !source || db.literatures.some((lit) => lit.courseId === item.courseId && lit.id === source && lit.publishedToStudents);
    });
    if (ctx.query.key === undefined) return ok({ entries });
    const selected = entries.find((item) => taskResourceKey(item) === ctx.query.key);
    if (!selected) throw new MockError(404, 'NOT_FOUND', '引用的资源不可查看');
    const video = selected.kind === 'video' ? db.videoAssets.find((asset) => asset.id === selected.id && asset.courseId === selected.courseId) : undefined;
    const media = selected.kind === 'document' ? db.mediaDocs.find((doc) => doc.id === selected.id && doc.courseId === selected.courseId && doc.status === 'published') : undefined;
    const blocks = media?.blocks.filter((block) => allowedByClass(media.courseId, block.id)).map((block) =>
      block.url?.startsWith('course-deck:') && !session.courseIds.includes(media.courseId)
        ? { id: block.id, type: 'text', text: (block.caption || '嵌入课件') + '（请联系教师单独引用此课件）' }
        : block);
    return ok({ entry: selected, pages: taskResourcePages(db, selected, session.role === 'student'), video, blocks });
  }},
  // 知识点检索、标签与跨课关联
  { method: 'GET', pattern: '/courses/:cid/kps', handler: (ctx) => {
    const { db, cid } = courseOf(ctx);
    const q = String(ctx.query.q ?? '').trim();
    const tag = String(ctx.query.tag ?? '').trim();
    const category = String(ctx.query.category ?? '').trim();
    const allCourses = ctx.query.allCourses === true || ctx.query.allCourses === 'true';
    const scope = db.kps.filter((point) => (allCourses ? ctx.session!.courseIds.includes(point.courseId) : point.courseId === cid) && knowledgeVisible(db, point, ctx.session?.studentId));
    const items = scope.filter((point) =>
      (!q || point.name.includes(q) || point.description.includes(q) || point.category.includes(q) || point.tags.some((label) => label.includes(q))) &&
      (!tag || point.tags.includes(tag)) && (!category || point.category === category));
    const tags = [...new Set(['重点', '难点', '考点', ...scope.flatMap((point) => point.tags)])];
    const categories = [...new Set(['事实性', '概念性', '程序性', '元认知', ...scope.map((point) => point.category)])];
    const courses = db.courses.filter((course) => allCourses ? ctx.session!.courseIds.includes(course.id) : course.id === cid).map(({ id, name }) => ({ id, name }));
    const page = ctx.query.page != null || ctx.query.pageSize != null ? paginate(items, ctx.query) : { items, total: items.length };
    return ok({ ...page, tags, categories, courses, empty: items.length === 0 });
  }},
  { method: 'PUT', pattern: '/courses/:cid/kps/:kpid', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const kp = db.kps.find((k) => k.id === ctx.params.kpid && k.courseId === cid);
    if (!kp) throw new MockError(404, 'NOT_FOUND', '知识点不存在');
    const tags = Array.isArray(ctx.body?.tags) ? ctx.body.tags.map(String).filter(Boolean) : kp.tags;
    return ok(patchItem('kps', kp.id, { tags, category: String(ctx.body?.category ?? kp.category) }, { actor: ctx.session?.userId ?? 'unknown', action: '编辑知识点标签', detail: kp.id }));
  }},
  { method: 'GET', pattern: '/courses/:cid/kps/:kpid/relations', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const kp = db.kps.find((k) => k.id === ctx.params.kpid && k.courseId === cid);
    if (!kp || !knowledgeVisible(db, kp, ctx.session?.studentId)) throw new MockError(404, 'NOT_FOUND', '知识点不存在');
    const related = db.kpRelations.filter((r) => r.fromKpId === kp.id || r.toKpId === kp.id).map((r) => ({ ...r, relationType: knowledgeRelationType(r), direction: r.fromKpId === kp.id ? 'out' : 'in', other: db.kps.find((k) => k.id === (r.fromKpId === kp.id ? r.toKpId : r.fromKpId)) }));
    const term = kp.name.split('·').slice(-1)[0] ?? kp.name;
    const resources = [{ id: kp.id, name: kp.name, kind: '知识词条' }, ...db.publicItems.filter((item) => item.title.includes(term) || item.title.includes(kp.name.split('·')[0])).slice(0, 12).map((item) => ({ id: item.id, name: item.title, kind: item.sourceType })), ...db.literatures.filter((item) => item.courseId === cid && item.pages.some((page) => page.title.includes(term))).map((item) => ({ id: item.id, name: item.title, kind: '论著' }))];
    return ok({ kp, resources, relations: related.filter((item) => item.other && ctx.session!.courseIds.includes(item.other.courseId) && knowledgeVisible(db, item.other, ctx.session?.studentId)), relatedKps: db.kps.filter((k) => kp.relatedKpIds.includes(k.id) && ctx.session!.courseIds.includes(k.courseId) && knowledgeVisible(db, k, ctx.session?.studentId)) });
  }},
  { method: 'POST', pattern: '/courses/:cid/kps/:kpid/relations', handler: (ctx) => {
    const session = requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const kp = courseObject(db.kps, ctx.params.kpid, cid, '知识点不存在');
    const target = db.kps.find((point) => point.id === ctx.body?.toKpId && session.courseIds.includes(point.courseId));
    if (!target) throw new MockError(404, 'NOT_FOUND', '关联知识点不存在');
    if (kp.id === target.id) throw new MockError(422, 'VALIDATION_FAILED', '请选择另一个知识点');
    const requestedType: unknown = ctx.body?.relationType;
    if (requestedType != null && !isKnowledgeRelationType(requestedType)) throw new MockError(422, 'VALIDATION_FAILED', '请选择有效的关系类型');
    const name = String(ctx.body?.relation ?? '关联').trim();
    const type = requestedType ?? knowledgeRelationType({ relation: name });
    const label = type === 'custom' ? name : KNOWLEDGE_RELATION_LABELS[type];
    if (type === 'custom' && (!label || label.length > 60 || !String(ctx.body?.relation ?? '').trim())) throw new MockError(422, 'VALIDATION_FAILED', '请输入 1 至 60 字的自定义关系名称');
    const prior = db.kpRelations.find((relation) =>
      knowledgeRelationType(relation) === type &&
      (type !== 'custom' || relation.relation === label) &&
      ((relation.fromKpId === kp.id && relation.toKpId === target.id) ||
       (type === 'related' && relation.fromKpId === target.id && relation.toKpId === kp.id)));
    if (prior) return ok({ ...prior, idempotent: true });
    const relation: KpRelation = { id: newGraphId('KPR'), courseId: cid, fromKpId: kp.id, toKpId: target.id, relation: label, relationType: type };
    return ok(createItem('kpRelations', relation, { actor: session.userId, action: '新建知识点关联', detail: relation.id }));
  }},
  { method: 'DELETE', pattern: '/courses/:cid/kps/:kpid/relations/:rid', handler: (ctx) => {
    const session = requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const kp = courseObject(db.kps, ctx.params.kpid, cid, '知识点不存在');
    const relation = db.kpRelations.find((item) => item.id === ctx.params.rid && (item.fromKpId === kp.id || item.toKpId === kp.id));
    const otherId = relation?.fromKpId === kp.id ? relation?.toKpId : relation?.fromKpId;
    if (!relation || !db.kps.some((point) => point.id === otherId && session.courseIds.includes(point.courseId))) {
      throw new MockError(404, 'NOT_FOUND', '知识点关联不存在');
    }
    deleteItem('kpRelations', relation.id, { actor: session.userId, action: '删除知识点关联', detail: relation.relation });
    return ok({ ok: true });
  }},
  // 任务发布、克隆、报名
  { method: 'POST', pattern: '/courses/:cid/tasks/:tid/publish', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const task = db.tasks.find((t) => t.id === ctx.params.tid && t.courseId === cid);
    if (!task) throw new MockError(404, 'NOT_FOUND', '任务不存在');
    const targets = Array.isArray(ctx.body?.targets) ? ctx.body.targets : task.publishTargets;
    const learners = db.students.filter((s) => s.courseId === cid);
    const targetIds: Record<string, Set<string>> = { class: new Set(learners.map((s) => s.classId)), group: new Set(workspace(db, cid).pbl.groups.map((g) => g.id)), individual: new Set(learners.map((s) => s.id)) };
    const valid = targets.length > 0 && targets.every((t: any) => t && Array.isArray(t.ids) && t.ids.length > 0 && Object.prototype.hasOwnProperty.call(targetIds, t.type) && t.ids.every((id: string) => targetIds[t.type].has(id)));
    if (!valid) throw new MockError(422, 'VALIDATION_FAILED', '请选择发布对象（班级/分组/个人）');
    const selected = Array.isArray(ctx.body?.taskPointIds) ? [...new Set<string>(ctx.body.taskPointIds.map(String))] : null;
    const points = db.taskPoints.filter((tp) => tp.courseId === cid && tp.taskId === task.id);
    if (selected && (!selected.length || selected.some((id) => !points.some((tp) => tp.id === id)))) throw new MockError(422, 'VALIDATION_FAILED', '请选择当前任务的学习资源');
    for (const point of points) patchItem('taskPoints', point.id, { status: !selected || selected.includes(point.id) ? 'published' : 'draft' });
    return ok(patchItem('tasks', task.id, { publishTargets: targets, publishedAt: db.meta.teachingNow }, { actor: ctx.session?.userId ?? 'unknown', action: '发布任务', detail: task.id }));
  }},
  { method: 'POST', pattern: '/courses/:cid/tasks/:tid/clone', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const task = db.tasks.find((t) => t.id === ctx.params.tid && t.courseId === cid);
    if (!task) throw new MockError(404, 'NOT_FOUND', '任务不存在');
    const maxTask = db.tasks.reduce((m, t) => Math.max(m, Number(t.id.split('-')[1]) || 0), 0);
    const owner = String(ctx.body?.owner ?? 'self').trim();
    const cloned: Task & { owner: string } = { ...task, owner: owner === 'self' ? ctx.session!.account : owner, id: `TASK-${String(maxTask + 1).padStart(2, '0')}`, name: `${task.name}（副本）`, publishTargets: [], publishedAt: null, orderNo: maxTask + 1 };
    createItem('tasks', cloned, { actor: ctx.session?.userId ?? 'unknown', action: '克隆任务', detail: `${task.id}→${cloned.id}` });
    const sourceTps = db.taskPoints.filter((tp) => tp.taskId === task.id);
    let maxTp = db.taskPoints.reduce((m, t) => Math.max(m, Number(t.id.split('-')[1]) || 0), 0);
    sourceTps.forEach((tp, i) => {
      maxTp += 1;
      createItem('taskPoints', { ...tp, id: `TP-${String(maxTp).padStart(3, '0')}`, taskId: cloned.id, name: `${tp.name}（副本）`, orderNo: i + 1, tierSetIds: [], tierTag: null, gateGroupIds: [] }, { actor: ctx.session?.userId ?? 'unknown', action: '克隆任务点', detail: cloned.id });
    });
    return ok({ task: cloned, taskPointCount: sourceTps.length, independent: true });
  }},
  { method: 'GET', pattern: '/courses/:cid/enrollments', handler: (ctx) => {
    const { db, cid } = courseOf(ctx);
    const campaigns = db.enrollmentCampaigns.filter((c) => c.courseId === cid &&
      (ctx.session?.role !== 'student' || c.mode !== 'invite' || c.inviteeIds.includes(ctx.session.studentId ?? '')))
      .map((campaign) => ({ ...campaign, taskName: db.tasks.find((task) => task.id === campaign.taskId)?.name ?? '课程任务' }));
    const enrollments = db.enrollments.filter((e) => e.courseId === cid && (ctx.session?.role !== 'student' || e.studentId === ctx.session.studentId)).map((e) => ({ ...e, studentName: db.students.find((s) => s.id === e.studentId)?.name ?? e.studentId }));
    return ok({ campaigns, enrollments, total: enrollments.length });
  }},
  { method: 'PUT', pattern: '/courses/:cid/enrollments/campaigns/:id', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const campaign = db.enrollmentCampaigns.find((c) => c.id === ctx.params.id && c.courseId === cid);
    if (!campaign) throw new MockError(404, 'NOT_FOUND', '报名活动不存在');
    const mode = ['open', 'review', 'invite', 'info'].includes(String(ctx.body?.mode)) ? ctx.body.mode : campaign.mode;
    const capacity = ctx.body?.capacity === null || ctx.body?.capacity === '' ? null : num(ctx.body?.capacity, campaign.capacity ?? 0);
    if (capacity != null && capacity < 1) throw new MockError(422, 'VALIDATION_FAILED', '报名名额必须大于 0');
    const deadline = ctx.body?.deadline ? String(ctx.body.deadline) : campaign.deadline;
    const inviteeIds = Array.isArray(ctx.body?.inviteeIds) ? ctx.body.inviteeIds.map(String) : campaign.inviteeIds;
    if (mode === 'invite' && !inviteeIds.length) throw new MockError(422, 'VALIDATION_FAILED', '定向报名至少选择一名学生');
    return ok(patchItem('enrollmentCampaigns', campaign.id, { mode, capacity, deadline, inviteeIds }, { actor: ctx.session?.userId ?? 'unknown', action: '保存报名设置', detail: campaign.id }));
  }},
  { method: 'POST', pattern: '/courses/:cid/enrollments', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const s = requireSession(ctx);
    const campaign = db.enrollmentCampaigns.find((c) => c.id === String(ctx.body?.campaignId ?? 'ENR-001') && c.courseId === cid);
    if (!campaign) throw new MockError(404, 'NOT_FOUND', '报名活动不存在');
    const sid = s.role === 'student' ? s.studentId : String(ctx.body?.studentId ?? 'STU-01');
    if (!sid) throw new MockError(403, 'FORBIDDEN', '请使用学生账号报名');
    const existing = db.enrollments.find((e) => e.campaignId === campaign.id && e.studentId === sid);
    if (existing) return ok({ enrollment: existing, idempotent: true, message: '已提交过报名' });
    if (campaign.mode === 'invite' && campaign.inviteeIds.length && !campaign.inviteeIds.includes(sid)) throw new MockError(403, 'FORBIDDEN', '该活动为定向报名，你不在邀请范围');
    if (campaign.capacity != null && db.enrollments.filter((e) => e.campaignId === campaign.id).length >= campaign.capacity) throw new MockError(422, 'CAPACITY_FULL', '报名名额已满');
    if (campaign.deadline && new Date(db.meta.teachingNow) > new Date(campaign.deadline)) throw new MockError(422, 'DEADLINE_PASSED', '报名已截止');
    if (String(campaign.mode) === 'info' && !String(ctx.body?.note ?? '').trim()) throw new MockError(422, 'VALIDATION_FAILED', '请填写报名说明');
    const status = campaign.mode === 'review' ? 'pending' as const : 'approved' as const;
    const enrollment = { id: newGraphId('ENR'), campaignId: campaign.id, courseId: cid, studentId: sid, status, info: { name: db.students.find((x) => x.id === sid)?.name ?? '', note: String(ctx.body?.note ?? '').slice(0, 2000) }, createdAt: db.meta.teachingNow };
    createItem('enrollments', enrollment, { actor: s.userId, action: '提交报名', detail: campaign.id });
    return ok({ enrollment, mode: campaign.mode, message: campaign.mode === 'review' ? '已提交，等待教师审核' : campaign.mode === 'invite' ? '定向报名成功' : '报名成功' });
  }},
  { method: 'GET', pattern: '/courses/:cid/enrollments/export', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const rows = db.enrollments.filter((e) => e.courseId === cid).map((e) => ({ studentId: e.studentId, campaignId: e.campaignId, studentName: db.students.find((s) => s.id === e.studentId)?.name ?? e.studentId, status: e.status, createdAt: e.createdAt, note: e.info.note ?? '' }));
    return ok({ rows, fileName: `刑事侦查学_报名信息_${new Date(db.meta.teachingNow).toISOString().slice(0, 10).replace(/-/g, '')}.csv` });
  }},
  { method: 'POST', pattern: '/courses/:cid/enrollments/campaigns', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const task = courseObject(db.tasks, String(ctx.body?.taskId ?? ''), cid, '任务不存在');
    const existing = db.enrollmentCampaigns.find((campaign) => campaign.taskId === task.id);
    if (existing) return ok(existing);
    return ok(createItem('enrollmentCampaigns', { id: newGraphId('ENR'), courseId: cid, taskId: task.id, mode: 'open', capacity: null, deadline: null, inviteeIds: [], createdAt: db.meta.teachingNow }));
  }},
  { method: 'PUT', pattern: '/courses/:cid/enrollments/:eid/review', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const entry = courseObject(db.enrollments, ctx.params.eid, cid, '报名记录不存在');
    const status = ctx.body?.approved ? 'approved' : 'rejected';
    return ok(patchItem('enrollments', entry.id, { status }));
  }},
  { method: 'GET', pattern: '/courses/:cid/design-workspace', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const state = workspace(db, cid);
    return ok({ ...(session.role === 'student' ? { pbl: { mode: state.pbl.mode, groups: state.pbl.groups.map(({ id, name }) => ({ id, name })) } } : state), students: session.role === 'student' ? [] : db.students.filter((s) => s.courseId === cid).map(({ id, name, classId }) => ({ id, name, classId })) });
  }},
  { method: 'PUT', pattern: '/courses/:cid/design-workspace/folders', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const current = workspace(db, cid);
    if (typeof ctx.body?.name === 'string') {
      const name = String(ctx.body.name).trim();
      if (!name || current.folders.some((folder) => folder.name === name)) throw new MockError(422, 'VALIDATION_FAILED', '请输入未使用的文件夹名称');
      saveWorkspace(db, cid, { ...current, folders: [...current.folders, { id: newGraphId('FOLDER'), name, taskIds: [] }] });
    } else {
      const task = courseObject(db.tasks, String(ctx.body?.taskId ?? ''), cid, '任务不存在');
      const folderId = String(ctx.body?.folderId ?? '');
      if (folderId && !current.folders.some((folder) => folder.id === folderId)) throw new MockError(404, 'NOT_FOUND', '文件夹不存在');
      const folders = current.folders.map((folder) => ({ ...folder, taskIds: [...folder.taskIds.filter((id) => id !== task.id), ...(folder.id === folderId ? [task.id] : [])] }));
      saveWorkspace(db, cid, { ...current, folders });
    }
    return ok(workspace(db, cid));
  }},
  { method: 'PUT', pattern: '/courses/:cid/design-workspace/pbl', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const current = workspace(db, cid);
    const mode = String(ctx.body?.mode ?? '');
    if (!['固定分组', '自选分组', '组长建组', '随机分组', '面对面建组', '不分组'].includes(mode)) throw new MockError(422, 'VALIDATION_FAILED', '请选择分组方式');
    const students = db.students.filter((s) => s.courseId === cid).map((student) => student.id);
    const groups = mode === '不分组' ? [] : Array.from({ length: Math.min(students.length || 2, Math.floor(Math.max(1, Math.min(20, num(ctx.body?.count, 2))))) }, (_, i) => ({ id: `PBL-${i + 1}`, name: `第 ${i + 1} 组`, studentIds: [] as string[] }));
    if (mode === '随机分组') {
      for (let i = students.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [students[i], students[j]] = [students[j], students[i]]; }
    }
    if (mode === '固定分组' || mode === '随机分组') students.forEach((id, i) => groups[i % groups.length]?.studentIds.push(id));
    if (mode === '组长建组') groups.splice(0, groups.length);
    const pbl = { mode, groups };
    saveWorkspace(db, cid, { ...current, pbl });
    return ok(pbl);
  }},
  { method: 'POST', pattern: '/courses/:cid/design-workspace/pbl/join', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    if (session.role !== 'student' || !session.studentId) throw new MockError(403, 'FORBIDDEN', '请使用学生账号加入分组');
    const sid = session.studentId;
    const current = workspace(db, cid);
    const { mode, groups } = current.pbl;
    const groupId = String(ctx.body?.groupId ?? '');
    const requested = groups.find((group) => group.id === groupId);
    if (!['自选分组', '组长建组', '面对面建组'].includes(mode)) throw new MockError(422, 'VALIDATION_FAILED', '当前分组由教师统一安排');
    const name = String(ctx.body?.name ?? '').trim();
    if (!requested && (!name || mode !== '组长建组' || groups.some((group) => group.name === name))) throw new MockError(422, 'VALIDATION_FAILED', '请选择分组或输入未使用的组名');
    const group = requested ?? { id: newGraphId('PBL'), name, studentIds: [] };
    const nextGroups = (requested ? groups : [...groups, group]).map((entry) => ({ ...entry, studentIds: [...entry.studentIds.filter((id) => id !== sid), ...(entry.id === group.id ? [sid] : [])] }));
    saveWorkspace(db, cid, { ...current, pbl: { mode, groups: nextGroups } });
    return ok({ groupId: group.id });
  }},
  { method: 'PUT', pattern: '/courses/:cid/tasks/:tid/electives', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    if (session.role !== 'student' || !session.studentId) throw new MockError(403, 'FORBIDDEN', '请使用学生账号选择学习内容');
    const task = courseObject(db.tasks, ctx.params.tid, cid, '任务不存在');
    const sid = session.studentId;
    const ids = Array.isArray(ctx.body?.ids) ? [...new Set<string>(ctx.body.ids.map(String))] : [];
    if (ids.some((id) => !db.taskPoints.some((tp) => tp.id === id && tp.taskId === task.id && tp.elective && studentCanAccess(db, sid, tp)))) throw new MockError(422, 'VALIDATION_FAILED', '请选择可学习的选修任务点');
    const previous = db.meta.taskOptIns as Record<string, Record<string, string[]>> | undefined;
    patchMeta({ taskOptIns: { ...previous, [sid]: { ...previous?.[sid], [task.id]: ids } } });
    return ok({ ids });
  }},
  { method: 'PUT', pattern: '/courses/:cid/tasks/:tid/order', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const task = courseObject(db.tasks, ctx.params.tid, cid, '任务不存在');
    const items = db.tasks.filter((item) => item.projectId === task.projectId).sort((a,b) => a.orderNo - b.orderNo);
    const current = items.findIndex((item) => item.id === task.id);
    const next = current + (ctx.body?.direction === 'up' ? -1 : 1);
    if (next >= 0 && next < items.length) {
      [items[current], items[next]] = [items[next], items[current]];
      items.forEach((item, index) => patchItem('tasks', item.id, { orderNo: index + 1 }));
    }
    return ok({ order: items.map((item) => item.id) });
  }},
  { method: 'POST', pattern: '/courses/:cid/taskpoints/:tpid/sign-in-release', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const tp = tpOf(db, ctx.params.tpid, cid);
    if (tp.type !== 'custom') throw new MockError(422, 'VALIDATION_FAILED', '仅自定义任务点支持发放签到');
    const state = workspace(db, cid);
    if (state.checkins.includes(tp.id)) return ok({ released: true });
    saveWorkspace(db, cid, { ...state, checkins: [...state.checkins, tp.id] });
    for (const student of db.students.filter((entry) => studentCanAccess(db, entry.id, tp))) {
      createItem('notifications', { id: newGraphId('NOTICE'), courseId: cid, userId: student.id, title: '任务签到', body: `请在任务点「${tp.name}」完成签到。`, at: db.meta.teachingNow, read: false, warningId: null });
    }
    return ok({ released: true });
  }},
  { method: 'GET', pattern: '/courses/:cid/taskpoints/:tpid/offline-grade', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const tp = tpOf(db, ctx.params.tpid, cid);
    if (session.role === 'student' && session.studentId && !tp.sample) {
      requireStudentTask(db, session.studentId, tp);
      return ok(taskGradeRows(db, tp, session.studentId));
    }
    requireTeacher(ctx);
    return ok(taskGradeRows(db, tp));
  }},
  { method: 'PUT', pattern: '/courses/:cid/taskpoints/:tpid/offline-grade', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const tp = tpOf(db, ctx.params.tpid, cid);
    if (!TASK_POINT_GRADE_TYPES.has(tp.type)) throw new MockError(422, 'VALIDATION_FAILED', '该任务点类型不开放线下录分');
    if (tp.sample) throw new MockError(422, 'VALIDATION_FAILED', '教学样例成绩用于预览');
    const student = courseObject(db.students, String(ctx.body?.studentId ?? ''), cid, '学生不存在');
    if (!studentCanAccess(db, student.id, tp)) throw new MockError(404, 'NOT_FOUND', '该学生不属于任务点发布范围');
    const score = num(ctx.body?.score, -1);
    if (ctx.body?.score === '' || score < 0 || score > 100) throw new MockError(422, 'VALIDATION_FAILED', '请输入 0 至 100 分');
    const previous = db.scores.find((item) => item.studentId === student.id && item.taskPointId === tp.id);
    const grade = { id: previous?.id ?? `SCORE-${student.id}-${tp.id}`, courseId: cid, studentId: student.id, taskPointId: tp.id, score, maxScore: 100, gradedAt: db.meta.teachingNow };
    if (previous) patchItem('scores', previous.id, grade);
    else createItem('scores', grade);
    const progress = progressOf(db, student.id, tp.id);
    if (progress) patchItem('progress', progress.id, { score, updatedAt: db.meta.teachingNow });
    recomputeStudentScore(db, student.id);
    patchItem('students', student.id, { overallScore: student.overallScore, completionRate: student.completionRate, band: student.band });
    return ok(grade);
  }},
  { method: 'GET', pattern: '/courses/:cid/taskpoints/:tpid/sign-in-session', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const point = tpOf(db, ctx.params.tpid, cid);
    if (point.type !== 'custom') throw new MockError(422, 'VALIDATION_FAILED', '仅自定义任务点支持发放签到');
    const state = checkins(db)[checkinKey(point)];
    if (session.role === 'student' && session.studentId) {
      requireStudentTask(db, session.studentId, point);
      return ok({
        active: Boolean(activeCheckin(state)), signed: Boolean(state?.rows.find(({ id }) => id === session.studentId)?.signedAt),
        legacy: !state && workspace(db, cid).checkins.includes(point.id), id: state?.id ?? null
      });
    }
    requireTeacher(ctx);
    return ok(state ? publicCheckin(state) : null);
  }},
  { method: 'POST', pattern: '/courses/:cid/taskpoints/:tpid/sign-in-session', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const point = tpOf(db, ctx.params.tpid, cid);
    if (point.type !== 'custom') throw new MockError(422, 'VALIDATION_FAILED', '仅自定义任务点支持发放签到');
    const existing = checkins(db)[checkinKey(point)];
    if (ctx.body?.action === 'end') {
      if (!existing || existing.id !== ctx.body?.id) throw new MockError(409, 'CHECKIN_CHANGED', '签到轮次已更新，请重试');
      const ended = { ...existing, endedAt: publicCheckin(existing).endedAt ?? new Date().toISOString() };
      saveCheckin(db, point, ended);
      return ok(publicCheckin(ended));
    }
    if (ctx.body?.action !== 'start') throw new MockError(422, 'VALIDATION_FAILED', '请选择发起或结束签到');
    if (existing && activeCheckin(existing)) return ok(publicCheckin(existing));
    const now = Date.now();
    const sample = Boolean(point.sample && ctx.body?.sample === true);
    const roster = sample ? SAMPLE_ROSTER : db.students.filter((student) => studentCanAccess(db, student.id, point) && !taskPointGate(db, student.id, point)?.locked);
    if (!roster.length) throw new MockError(422, 'VALIDATION_FAILED', '请先将任务点发布给可以参加签到的学生');
    const started: StoredCheckin = {
      id: crypto.randomUUID(),
      code: String(100_000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900_000),
      startedAt: new Date(now).toISOString(), endsAt: new Date(now + CHECKIN_SECONDS * 1000).toISOString(), endedAt: null,
      sample, attempts: {},
      rows: roster.map(({ id, name, studentNo }, index) => ({
        id, name, studentNo, signedAt: sample && index < 2 ? `2026-12-23T09:4${index + 1}:00+08:00` : null
      }))
    };
    saveCheckin(db, point, started);
    return ok(publicCheckin(started));
  }},
  // Rules
  { method: 'GET', pattern: '/courses/:cid/task-groups', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const sid = ctx.session?.role === 'student' ? ctx.session.studentId ?? 'STU-01' : String(ctx.query.studentId ?? 'STU-01');
    const groups = db.taskGroups.filter((g) => g.courseId === cid).map((g) => ({ ...g, status: gateStatusFor(db, sid, g.id), taskPoints: db.taskPoints.filter((tp) => g.taskPointIds.includes(tp.id)), completedCount: db.taskPoints.filter((tp) => g.taskPointIds.includes(tp.id) && !tp.elective && progressOf(db, sid, tp.id)?.status === 'completed').length, totalCount: db.taskPoints.filter((tp) => g.taskPointIds.includes(tp.id) && !tp.elective).length }));
    return ok({ groups, gates: db.gates.filter((g) => g.courseId === cid), summary: gateSummary(db, cid), studentId: sid, mode: ctx.session?.role === 'student' ? 'learn' : 'edit' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/task-groups/:gid/gate', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const gate = db.gates.find((g) => g.courseId === cid && (g.fromGroupId === ctx.params.gid || g.id === ctx.params.gid));
    if (!gate) throw new MockError(404, 'NOT_FOUND', '门禁规则不存在');
    const rate = num(ctx.body?.requiredCompletionRate, gate.requiredCompletionRate); const avg = num(ctx.body?.requiredAvgScore, gate.requiredAvgScore);
    if (rate < 0 || rate > 1) throw new MockError(422, 'VALIDATION_FAILED', '完成率必须在 0–1 之间');
    if (avg < 0 || avg > 100) throw new MockError(422, 'VALIDATION_FAILED', '平均分必须在 0–100 之间');
    const next = patchItem('gates', gate.id, { requiredCompletionRate: rate, requiredAvgScore: avg, enabled: ctx.body?.enabled ?? gate.enabled }, { actor: ctx.session?.userId ?? 'unknown', action: '保存门禁规则', detail: gate.id });
    return ok({ gate: next, summary: gateSummary(db, cid) });
  }},
  { method: 'GET', pattern: '/courses/:cid/tiers', handler: (ctx) => {
    const { db, cid } = courseOf(ctx);
    const tiers = db.tiers.filter((t) => t.courseId === cid).map((t) => ({ ...t, label: tierLabel(t.id), taskPoints: db.taskPoints.filter((tp) => tp.courseId === cid && t.taskPointIds.includes(tp.id)) }));
    const all = tiers.flatMap((t) => t.taskPointIds);
    return ok({ tiers, allTaskPoints: db.taskPoints.filter((tp) => tp.courseId === cid).map((tp) => ({ id: tp.id, name: tp.name, taskId: tp.taskId, projectId: tp.projectId, type: tp.type, typeLabel: taskPointTypeLabel(tp.type) })), total: new Set(all).size, intersection: tierIntersection(tiers), validation: validateTierBinding(db, cid, tiers), mode: ctx.session?.role === 'student' ? 'learn' : 'edit' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/tiers', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const incoming = (ctx.body?.tiers ?? []) as any[];
    const next: TierRule[] = incoming.map((t, i) => ({
      id: String(t.id ?? `TIER-${i + 1}`), courseId: cid,
      name: tierLabel(String(t.id ?? '')), minScore: Number(t.minScore), maxScore: Number(t.maxScore),
      taskPointIds: Array.isArray(t.taskPointIds) ? t.taskPointIds.map(String) : [],
      enabled: t.enabled ?? true, revision: Number(t.revision ?? 1)
    }));
    const check = validateTierBinding(db, cid, next);
    if (!check.ok) throw new MockError(422, check.code, check.message);
    const range = validateTiers(next.map((t) => ({ minScore: t.minScore, maxScore: t.maxScore })));
    if (range) throw new MockError(422, 'TIER_RANGE_INVALID', range);
    const applied = next.map((t) => ({ ...t, revision: t.revision + 1 }));
    replaceCollection('tiers', applied, { actor: ctx.session?.userId ?? 'unknown', action: '保存分层规则', detail: `${applied.length} 档` });
    for (const tp of db.taskPoints.filter((t) => t.courseId === cid)) {
      const ids = applied.filter((t) => t.taskPointIds.includes(tp.id)).map((t) => t.id);
      patchItem('taskPoints', tp.id, { tierSetIds: ids, tierTag: ids[0] ?? null });
    }
    return ok({ tiers: applied, total: 6, intersection: 0, validation: { ok: true } });
  }},
  { method: 'PATCH', pattern: '/courses/:cid/tiers/:tierId', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const tier = db.tiers.find((t) => t.id === ctx.params.tierId && t.courseId === cid);
    if (!tier) throw new MockError(404, 'NOT_FOUND', '分层不存在');
    if (ctx.body?.revision != null && Number(ctx.body.revision) !== tier.revision) throw new MockError(409, 'STALE_VERSION', '该分层已在其他页面修改，请刷新后重试');
    const others = db.tiers.filter((t) => t.courseId === cid && t.id !== tier.id);
    const incoming = [...others, { ...tier, taskPointIds: Array.isArray(ctx.body?.taskPointIds) ? ctx.body.taskPointIds.map(String) : tier.taskPointIds }];
    const check = validateTierBinding(db, cid, incoming);
    if (!check.ok) throw new MockError(422, check.code, check.message);
    const updated = { ...tier, taskPointIds: incoming.find((t) => t.id === tier.id)!.taskPointIds, revision: tier.revision + 1 };
    patchItem('tiers', tier.id, updated, { actor: ctx.session?.userId ?? 'unknown', action: '保存单档分层', detail: tier.id });
    for (const tp of db.taskPoints.filter((t) => t.courseId === cid)) {
      const ids = db.tiers.filter((t) => t.courseId === cid).filter((t) => t.taskPointIds.includes(tp.id)).map((t) => t.id);
      patchItem('taskPoints', tp.id, { tierSetIds: ids, tierTag: ids[0] ?? null });
    }
    return ok({ tier: updated, tiers: db.tiers.filter((t) => t.courseId === cid), total: 6, intersection: 0, validation: { ok: true } });
  }},
  { method: 'GET', pattern: '/courses/:cid/learning-path/:sid', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const sid = ctx.params.sid; studentSelf(ctx, sid);
    const student = db.students.find((s) => s.id === sid && s.courseId === cid); if (!student) throw new MockError(404, 'NOT_FOUND', '学生不存在');
    const tier = resolveTier(db, student.overallScore);
    const tierRule = db.tiers.find((t) => t.id === tier.tierId) ?? null;
    const allCourseTps = db.taskPoints.filter((tp) => !tp.sample && tp.courseId === cid && studentCanAccess(db, sid, tp));
    const visible = new Set(visibleTaskPointIds(db, tierRule, allCourseTps.map((t) => t.id)));
    const list = allCourseTps.filter((tp) => visible.has(tp.id)).map((tp) => {
      const group = db.taskGroups.find((g) => g.taskPointIds.includes(tp.id));
      const gate = group ? gateStatusFor(db, sid, group.id) : { locked: false, notice: '' };
      return { ...tp, typeLabel: taskPointTypeLabel(tp.type), progress: progressOf(db, sid, tp.id) ?? null, groupId: group?.id ?? null, locked: !!gate.locked, lockReason: gate.locked ? gate.notice : null, inTier: tierRule?.taskPointIds.includes(tp.id) ?? false };
    });
    const gates = db.taskGroups.filter((g) => g.courseId === cid).sort((a, b) => a.orderNo - b.orderNo).map((g) => {
      const status = gateStatusFor(db, sid, g.id);
      const incoming = db.gates.find((gate) => gate.toGroupId === g.id && gate.enabled);
      const prerequisite = incoming ? db.taskGroups.find((group) => group.id === incoming.fromGroupId) : undefined;
      return { ...status, name: g.name, prerequisite: prerequisite ? { name: prerequisite.name, completed: status.completed, total: status.total } : null };
    });
    const tieredIds = new Set(db.tiers.flatMap((t) => t.taskPointIds));
    const baseCount = allCourseTps.filter((tp) => !tieredIds.has(tp.id)).length;
    return ok({
      student, tier: { ...tier, tierId: tier.tierId, label: tierLabel(tier.tierId), name: tierLabel(tier.tierId), taskSet: tierRule?.taskPointIds ?? [] },
      taskPoints: list, sampleTaskPoints: ctx.session?.role === 'teacher' || ctx.session?.role === 'maintenance'
        ? db.taskPoints.filter((point) => point.courseId === cid && point.sample) : [],
      gates, completion: computeCompletion(db, cid, sid), baseTaskPointCount: baseCount, tierTaskPointCount: list.filter((tp) => tp.inTier).length,
      visibleTaskPointCount: list.length, tierLabel: tierLabel(tier.tierId), otherTierHidden: true
    });
  }},
  { method: 'GET', pattern: '/courses/:cid/groups/:gid/status', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const group = courseObject(db.taskGroups, ctx.params.gid, cid, '分组不存在'); const sid = String(ctx.query.studentId ?? (ctx.session?.role === 'student' ? ctx.session.studentId : 'STU-01'));
    return ok(gateStatusFor(db, sid ?? 'STU-01', group.id));
  }},
  { method: 'POST', pattern: '/courses/:cid/progress/start', handler: (ctx) => {
    const { db, cid, session, sid, tp } = learningProgressContext(ctx);
    const previous = progressOf(db, sid, tp.id);
    if (previous && previous.status !== 'not_started') return ok(previous);
    const progress: Progress = { id: `PRG-${sid}-${tp.id}`, courseId: cid, studentId: sid, taskPointId: tp.id, status: 'in_progress', score: null, maxScore: 100, updatedAt: db.meta.teachingNow };
    return ok(previous ? patchItem('progress', previous.id, { status: progress.status, updatedAt: progress.updatedAt })
      : createItem('progress', progress, { actor: session.userId, action: '开始学习', detail: tp.id }));
  }},
  { method: 'POST', pattern: '/courses/:cid/progress', handler: (ctx) => {
    const { db, cid, session: s, sid, tp } = learningProgressContext(ctx);
    let score: number | null; let learningEvidence: Record<string, unknown>;
    if (tp.type === 'video') {
      const asset = db.videoAssets.find((a) => a.taskPointId === tp.id);
      const effective = asset ? Math.max(0, asset.endSec - asset.startSec) : tp.effectiveDurationSec;
      const required = Math.ceil(effective * 0.8);
      const watched = Math.max(0, Math.min(Number(ctx.body?.watchedSec ?? 0), asset?.durationSec ?? tp.durationSec));
      if (!Number.isFinite(watched) || watched < required) throw new MockError(422, 'LEARNING_INCOMPLETE', `视频学习未完成：需观看至少 ${required} 秒`, { required, watched });
      score = Math.min(100, Math.round(60 + 40 * Math.min(1, watched / Math.max(1, effective))));
      learningEvidence = { watchedSec: Math.floor(watched), requiredSec: required, videoVersionId: asset?.currentVersionId ?? null };
    } else if (tp.type === 'doc') {
      const learning = learningFor(db, tp) as { pages: unknown[]; requirePages: number; documentId: string | null };
      const readPages = Number(ctx.body?.readPages ?? 0);
      if (!Number.isFinite(readPages) || readPages < learning.requirePages) throw new MockError(422, 'LEARNING_INCOMPLETE', `文档学习未完成：需阅读全部 ${learning.requirePages} 页`, { requiredPages: learning.requirePages, readPages });
      score = 100; learningEvidence = { readPages, documentId: learning.documentId };
    } else if (tp.type === 'quiz') {
      const graded = gradeQuiz(db, tp, (ctx.body?.answers ?? {}) as Record<string, string>);
      if (Object.keys(ctx.body?.answers ?? {}).length < graded.total) throw new MockError(422, 'LEARNING_INCOMPLETE', `测验未完成：需作答全部 ${graded.total} 题`, { required: graded.total, answered: Object.keys(ctx.body?.answers ?? {}).length });
      score = graded.score; learningEvidence = { correct: graded.correct, total: graded.total, answers: ctx.body.answers };
    } else {
      const submission = String(ctx.body?.submission ?? '').trim();
      if (submission.length < 30 || submission.length > 20_000) throw new MockError(422, 'LEARNING_INCOMPLETE', '请提交 30–20000 字的作业正文');
      const id = `WORK-${tp.id}-${sid}`;
      const prior = db.assignments.find((item) => item.id === id && item.courseId === cid);
      if (prior) return ok({ ok: true, pendingReview: true, idempotent: true, assignmentId: id });
      const student = courseObject(db.students, sid, cid, '学生不存在');
      createItem('assignments', { id, courseId: cid, studentId: sid, studentName: student.name, title: tp.name, content: submission, submittedAt: db.meta.teachingNow });
      score = null;
      learningEvidence = { submissionChars: submission.length, assignmentId: id };
    }
    const existing = db.progress.find((p) => p.studentId === sid && p.taskPointId === tp.id);
    const now = db.meta.teachingNow;
    if (existing) patchItem('progress', existing.id, { status: 'completed', score, updatedAt: now });
    else {
      const p: Progress = { id: `PRG-${sid}-${tp.id}`, courseId: cid, studentId: sid, taskPointId: tp.id, status: 'completed', score, maxScore: 100, updatedAt: now };
      createItem('progress', p, { actor: s.userId, action: '完成任务点', detail: tp.id });
    }
    const rec: LearningRecord = { id: newGraphId('REC'), courseId: cid, studentId: sid, taskPointId: tp.id, event: 'progress_complete', at: now, positionSec: tp.type === 'video' ? Number(learningEvidence.watchedSec ?? 0) : null, videoVersionId: String(learningEvidence.videoVersionId ?? '') || null, source: 'student_action' };
    createItem('records', rec, { actor: s.userId, action: '学习记录', detail: tp.id });
    if (score === null) return ok({ ok: true, pendingReview: true, learningEvidence });
    const existingScore = db.scores.find((x) => x.studentId === sid && x.taskPointId === tp.id);
    if (existingScore) patchItem('scores', existingScore.id, { score, gradedAt: now }, { actor: s.userId, action: '成绩更新', detail: tp.id });
    else {
      const sc: Score = { id: `SCORE-${sid}-${tp.id}`, courseId: cid, studentId: sid, taskPointId: tp.id, score, maxScore: 100, gradedAt: now };
      createItem('scores', sc, { actor: s.userId, action: '成绩生成', detail: tp.id });
    }
    const live = getDb();
    const studentOverall = recomputeStudentScore(live, sid);
    const student = live.students.find((st) => st.id === sid);
    if (student) patchItem('students', student.id, { overallScore: student.overallScore, completionRate: student.completionRate, band: student.band }, { actor: s.userId, action: '综合成绩复算', detail: `${sid} → ${student.overallScore}` });
    const liveAfter = getDb();
    const overviewSnapshot = { avgScore: liveAfter.students.length ? Math.round((liveAfter.students.reduce((sum, st) => sum + st.overallScore, 0) / liveAfter.students.length) * 10) / 10 : 0, warnings: liveAfter.students.filter((st) => st.overallScore < Number((liveAfter.meta as any).warningThreshold ?? 60)).length };
    const gates = liveAfter.taskGroups.filter((g) => g.courseId === cid).map((g) => gateStatusFor(liveAfter, sid, g.id));
    return ok({ progress: liveAfter.progress.find((p) => p.studentId === sid && p.taskPointId === tp.id), score, studentOverall, overview: overviewSnapshot, gates, taskPoint: tp, learning: learningEvidence, chain: { studentId: sid, taskPointId: tp.id, kpId: tp.sourceKpId } });
  }},
  // Portal / exhibition
  { method: 'GET', pattern: '/courses/:cid/portal', handler: (ctx) => {
    const { db, cid } = courseOf(ctx);
    const view = portalView(db, cid);
    return ok({ ...view, mode: ctx.session?.role === 'student' ? 'learn' : 'edit' });
  }},
  { method: 'GET', pattern: '/courses/:cid/portal/materials-draft', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, course } = courseOf(ctx);
    return ok(portalDraft(db, course));
  }},
  { method: 'POST', pattern: '/courses/:cid/portal/ai-draft', handler: async (ctx) => {
    requireTeacher(ctx);
    const { db, course } = courseOf(ctx);
    const context = portalDraft(db, course).intro;
    const plan = await completeCourseAi(
      '你为大学课程制作招生和学习导览。仅根据给出的课程名称、简介和章节撰写中文素材，避免添加未提供的学校承诺或案例细节。输出纯 JSON，包含 intro（课程简介，80 至 260 字），cover（headline 不超过 30 字，tagline 不超过 75 字），scenes（3 至 5 幕，每幕含 title 不超过 25 字、caption 不超过 95 字）。各幕应侧重不同的课程内容或学习目标，短句适合做动态字幕。',
      JSON.stringify({ course: course.name, context }), undefined, portalPlanSchema, '课程素材草稿'
    );
    return ok(plan);
  }},
  { method: 'PUT', pattern: '/courses/:cid/portal', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid, course } = courseOf(ctx);
    const current = portalView(db, cid);
    const intro = String(ctx.body?.intro ?? current.intro).trim();
    if (!intro) throw new MockError(422, 'VALIDATION_FAILED', '课程简介不能为空');
    const materials = portalDraft(db, course);
    const coverImage = String(ctx.body?.coverImage ?? current.coverImage);
    const promo = String(ctx.body?.promo ?? current.promo);
    if ((coverImage && coverImage !== materials.coverImage && coverImage !== current.coverImage && !isPortalMaterialKey(coverImage, cid, 'cover')) ||
      (promo && promo !== materials.promo && promo !== current.promo && !isPortalMaterialKey(promo, cid, 'promo'))) {
      throw new MockError(422, 'VALIDATION_FAILED', '请选择本课程的门户素材');
    }
    const next = { intro: Array.from(intro).slice(0, 1200).join(''), coverImage, promo,
      images: coverImage ? 1 : num(ctx.body?.images, current.images), published: !!(ctx.body?.published ?? current.published),
      embedded: !!(ctx.body?.embedded ?? current.embedded), updatedAt: db.meta.teachingNow };
    const portals = { ...(((db.meta as any).portals ?? {}) as Record<string, unknown>), [cid]: next };
    patchMeta({ portals });
    const view = portalView(getDb(), cid);
    return ok({ ...view, introLength: Array.from(intro).length });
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
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const b = courseObject(db.boards, ctx.params.bid, cid, '展板不存在');
    return ok(patchItem('boards', b.id, { ...ctx.body, id: b.id, courseId: b.courseId }, { actor: ctx.session?.userId ?? 'unknown', action: '编辑展板', detail: b.title }));
  }},
  { method: 'DELETE', pattern: '/courses/:cid/exhibition/boards/:bid', handler: (ctx) => { requireTeacher(ctx); const { db, cid } = courseOf(ctx); const b = courseObject(db.boards, ctx.params.bid, cid, '展板不存在'); deleteItem('boards', b.id, { actor: ctx.session?.userId ?? 'unknown', action: '删除展板', detail: b.id }); return ok({ ok: true, remaining: db.boards.filter((x) => x.courseId === cid).length }); }},
  { method: 'POST', pattern: '/courses/:cid/exhibition/events', handler: () => ok({ accepted: true, note: '本地事件，未上报外部' }) },
  { method: 'GET', pattern: '/courses/:cid/benchmarks', handler: (ctx) => { const { db } = courseOf(ctx); return ok(db.benchmarks); }},
];

function exhibitionStats(db: ReturnType<typeof getDb>, cid: string) {
  const boards = db.boards.filter((b) => b.courseId === cid); const path = boards.filter((b) => b.pathOrder != null);
  return { targetBoards: db.meta.boardTarget, pathTargetBoards: 4, totalBoards: boards.length, pathBoards: path.length, freeBoards: boards.length - path.length, measureStatus: 'built', pathComplete: path.length === 4, note: '展板记录与导览路径已生成；图片素材由内容方提供后替换' };
}
