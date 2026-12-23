import { z } from 'zod';
import type { DB, Progress, Question as BankQuestion, Score, TaskPoint } from '@/types/domain';
import {
  averageScore, currentMemory, initialRun, latestResults, matchesCondition, conditionLabel, practiceSchema,
  questionSchema, roleSchema, validatePractice, type Ladder, type PracticeConfig, type PracticeResult, type PracticeRole,
  type PracticeRun, type StoredPractice, type Turn,
} from '@/domain/learningPractice';
import { practiceTemplate } from '@/domain/learningPracticeTemplates';
import type { Route } from '../router';
import { createItem, patchItem, patchMeta } from '../db';
import { availableModelAi, completeCourseAi } from '../model-ai';
import { recomputeStudentScore } from '../rules';
import { requireStudentTask, studentCanAccess, taskPointGate } from './design';
import { courseObject, courseOf, MockError, ok, requireTeacher, type Ctx } from './util';

const endpoint = '/courses/:cid/taskpoints/:tpid/learning-practice';
const validation = (message: string) => new MockError(422, 'VALIDATION_FAILED', message);
const stale = () => new MockError(409, 'STALE_VERSION', '任务配置或进度已更新，请刷新后继续');
const getConfigs = (db: DB) => (db.meta.learningPractices ?? {}) as Record<string, StoredPractice>;
const getRuns = (db: DB) => (db.meta.learningPracticeRuns ?? {}) as Record<string, PracticeRun>;
const getCompletedRuns = (db: DB) => (db.meta.learningPracticeCompletedRuns ?? {}) as Record<string, PracticeRun>;

function context(ctx: Ctx) {
  const { db, cid, course, session } = courseOf(ctx);
  const point = courseObject(db.taskPoints, ctx.params.tpid, cid, '任务点不存在');
  if (point.type !== 'ai_practice') throw validation('请选择 AI 实践类型的任务点');
  if (session.role === 'student') {
    requireStudentTask(db, session.studentId ?? '', point);
    const gate = taskPointGate(db, session.studentId ?? '', point);
    if (gate?.locked) throw new MockError(403, 'TASKPOINT_LOCKED', gate.notice ?? '任务点未解锁');
  } else requireTeacher(ctx);
  const key = cid + '/' + point.id;
  return { db, cid, course, session, point, key, saved: getConfigs(db)[key] };
}

function studentContext(ctx: Ctx) {
  const c = context(ctx);
  const sid = c.session.studentId;
  if (c.session.role !== 'student' || !sid) throw new MockError(403, 'PREVIEW_READONLY', '请使用学生账号参与实践');
  if (!c.saved?.config.published) throw new MockError(404, 'NOT_FOUND', '教师尚未发布该实践任务');
  const runKey = c.key + '/' + sid;
  const previous = getRuns(c.db)[runKey];
  const run = previous?.revision === c.saved.revision ? previous : initialRun(c.saved);
  if (ctx.body?.revision !== run.revision || ctx.body?.version !== run.version) throw stale();
  return { ...c, sid, saved: c.saved, runKey, run };
}

function asStudent(config: PracticeConfig, run: PracticeRun): PracticeConfig {
  if (config.kind !== 'ladder') return config;
  return { ...config, dimensions: config.dimensions.map((dimension) => ({
    ...dimension, question: run.path.includes(dimension.id) ? { ...dimension.question, answer: '' } : { prompt: '', options: [], answer: '' },
  })) };
}

function saveRun(ctx: Ctx, before: ReturnType<typeof studentContext>, next: PracticeRun, completed = false) {
  const current = studentContext(ctx);
  if (current.run.version !== before.run.version) throw stale();
  const { db, cid, point, sid, runKey } = before;
  if (completed) {
    const score = averageScore(latestResults(next));
    const old = db.scores.find((entry) => entry.courseId === cid && entry.taskPointId === point.id && entry.studentId === sid);
    if (!old || old.score <= score) {
      const grade: Score = { id: old?.id ?? 'SCORE-' + sid + '-' + point.id, courseId: cid, studentId: sid, taskPointId: point.id, score, maxScore: 100, gradedAt: db.meta.teachingNow };
      if (old) patchItem('scores', old.id, grade as unknown as Record<string, unknown>);
      else createItem('scores', grade);
    }
  }
  if (next.results.length || Object.keys(next.turns).length) {
    const old = db.progress.find((entry) => entry.courseId === cid && entry.taskPointId === point.id && entry.studentId === sid);
    if (completed || old?.status !== 'completed') {
      const progress: Progress = {
        id: old?.id ?? 'PRG-' + sid + '-' + point.id, courseId: cid, studentId: sid, taskPointId: point.id,
        status: completed ? 'completed' : 'in_progress',
        score: completed ? db.scores.find((entry) => entry.courseId === cid && entry.taskPointId === point.id && entry.studentId === sid)?.score ?? null : null,
        maxScore: 100, updatedAt: db.meta.teachingNow,
      };
      if (old) patchItem('progress', old.id, progress as unknown as Record<string, unknown>);
      else createItem('progress', progress);
    }
    if (completed) {
      const student = courseObject(db.students, sid, cid);
      recomputeStudentScore(db, sid);
      patchItem('students', sid, { overallScore: student.overallScore, completionRate: student.completionRate, band: student.band });
    }
  }
  const run = { ...next, version: current.run.version + 1 };
  const finished = completed ? run : current.run.current === null ? current.run : undefined;
  patchMeta({
    learningPracticeRuns: { ...getRuns(db), [runKey]: run },
    ...(finished ? { learningPracticeCompletedRuns: { ...getCompletedRuns(db), [runKey]: finished } } : {})
  });
  return ok({ config: asStudent(current.saved.config, run), revision: run.revision, run, courseName: current.course.name });
}

const normalized = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');

function resemblance(answer: string, expected: string) {
  const left = normalized(answer), right = normalized(expected);
  if (!left || !right) return 0;
  if (left === right) return 100;
  function bigrams(value: string) {
    return new Set(value.length < 2 ? [value] : Array.from({ length: value.length - 1 }, (_, index) => value.slice(index, index + 2)));
  }
  const a = bigrams(left), b = bigrams(right);
  return Math.round(200 * [...a].filter((item) => b.has(item)).length / (a.size + b.size));
}

const evaluation = z.object({ score: z.number().int().min(0).max(100), feedback: z.string().min(1).max(500) });

async function evaluateAnswer(config: Ladder, prompt: string, answer: string, expected: string) {
  if (config.mode === 'quiz') {
    const correct = answer === expected;
    return { score: correct ? 100 : 0, feedback: correct ? '选择正确。' : '暂未答对，请重新核对本层知识点。', source: 'rules' } as const;
  }
  if (availableModelAi()) {
    const graded = await completeCourseAi('你是教学评估员。对比题干、参考答案和学生回答，只返回 JSON {score,feedback}。score 是 0–100 的语义相似度整数，feedback 为学习建议，不复述参考答案。', JSON.stringify({ prompt, expected, answer }), undefined, evaluation, '语义相似度');
    return { ...graded, source: 'model' } as const;
  }
  const score = resemblance(answer, expected);
  return { score, feedback: '已按文本相似度试评。可根据题干补足关键概念并重试。', source: 'rules' } as const;
}

function formatBank(question: BankQuestion, mode: Ladder['mode']) {
  if (mode === 'open') return { prompt: question.stem, options: [], answer: question.referenceAnswer || question.answer };
  const options = question.options.map((item) => item.replace(/^[A-Z][.．、]\s*/, ''));
  const index = question.answer.trim().toUpperCase().charCodeAt(0) - 65;
  const answer = options[index] ?? options.find((item) => item === question.answer);
  return answer && options.length > 1 ? { prompt: question.stem, options, answer } : null;
}

const questionResponse = z.object({ questions: z.array(questionSchema).min(1).max(5) });
function preparedQuestions(reference: string, config: Ladder) {
  const lines = reference.split(/[\n。！？!?；;]/).map((item) => item.trim()).filter((item) => item.length >= 8 && item.length <= 120);
  return config.dimensions.flatMap((dimension, index) => {
    const answer = lines[index % lines.length];
    if (!answer) return [];
    const prompt = config.mode === 'quiz' ? '围绕「' + dimension.name + '」，以下哪项能在指定资料中找到依据？' : '围绕「' + dimension.name + '」，请概述指定资料第 ' + ((index % lines.length) + 1) + ' 个核心要点。';
    const distractors = ['直接忽略材料原文中的限定条件', '无需核验来源即可给出结论'];
    return [{ prompt, options: config.mode === 'quiz' ? [distractors[0], answer, distractors[1]] : [], answer }];
  });
}

const shortText = z.string().trim().min(1).max(4000);
const fileSchema = z.object({ name: z.string().trim().min(1).max(240), storageKey: z.string().max(240) });
const submission = z.object({ node: z.string().min(1).max(80), response: shortText, file: fileSchema.optional() });
const dialogue = z.object({ node: z.string().min(1).max(80), response: shortText });
const messageSchema = z.object({ text: z.string().min(1).max(700) });

function dialogueContext(config: PracticeConfig, nodeId: string) {
  if (config.kind === 'story') {
    const chapter = config.chapters.find(({ id }) => id === nodeId);
    if (chapter) return { plot: chapter.plot, roles: config.roles.filter(({ agent }) => agent), hint: chapter.points.join('、'), learner: config.roles.find(({ agent }) => !agent)?.id ?? 'learner' };
  }
  if (config.kind === 'chain') {
    const node = config.nodes.find((entry) => entry.id === nodeId && entry.type === 'dialog');
    if (node) return { plot: node.plot || node.requirements, roles: config.roles.filter((role) => role.agent && node.roles.includes(role.id)), hint: node.hint || node.requirements, learner: 'learner' };
  }
  throw validation('当前节点没有开放情景对话');
}

async function roleResponses(roles: PracticeRole[], text: string, context: { plot: string; hint: string }, memory: Record<string, string>, turns: Turn[]) {
  if (!availableModelAi()) {
    return roles.map((role, index) => ({
      role: role.id,
      text: index % 2 === 0 ? '我记下了「' + text.slice(0, 100) + '」。作为' + role.identity + '，我想知道你会用什么依据支持这一步。'
        : '请在接下来的说明中注意「' + context.hint.slice(0, 110) + '」，并交代其他人如何复核。',
    }));
  }
  const schema = z.object({ responses: z.array(z.object({ role: z.string(), text: z.string().min(1).max(700) })).max(12) });
  const { responses } = await completeCourseAi('你负责课堂情景对话。按每个指定角色的身份、性格、当前章节与上下文分别给出一条中文回应，只输出 JSON {responses:[{role,text}]}，role 必须是指定角色的 id。', JSON.stringify({ roles, text, ...context, memory, turns: turns.slice(-10) }), undefined, schema, '角色回应');
  return roles.map((role) => {
    const generated = responses.find((entry) => entry.role === role.id);
    if (!generated) throw new MockError(502, 'MODEL_AI_INVALID_RESULT', 'AI 未返回完整的角色回应，请重试');
    return generated;
  });
}

export const learningPracticeRoutes: Route[] = [
  { method: 'GET', pattern: '/courses/:cid/learning-practices', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const student = session.role === 'student';
    if (!student) requireTeacher(ctx);
    const points = db.taskPoints.filter((point) => point.courseId === cid && point.type === 'ai_practice').flatMap((point) => {
      const config = getConfigs(db)[cid + '/' + point.id]?.config;
      if (student && (!config?.published || !studentCanAccess(db, session.studentId ?? '', point))) return [];
      return [{ id: point.id, title: config?.title ?? point.name, kind: config?.kind ?? null, published: config?.published ?? false }];
    });
    const tasks = student ? [] : db.tasks.filter((item) => item.courseId === cid).map(({ id, name, publishedAt }) => ({ id, name, published: !!publishedAt }));
    return ok({ points, tasks });
  }},
  { method: 'POST', pattern: '/courses/:cid/learning-practices', handler: (ctx) => {
    const teacher = requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const kind = z.enum(['ladder', 'story', 'chain']).safeParse(ctx.body?.kind);
    if (!kind.success) throw validation('请选择实践类型');
    const task = courseObject(db.tasks, String(ctx.body?.taskId ?? ''), cid, '课程任务不存在');
    const config = practiceTemplate(kind.data, '');
    const order = db.taskPoints.reduce((max, point) => Math.max(max, Number(point.id.split('-')[1]) || 0), 0) + 1;
    const point: TaskPoint = {
      id: 'TP-' + String(order).padStart(3, '0'), courseId: cid, taskId: task.id, projectId: task.projectId,
      name: config.title, type: 'ai_practice', description: '课程 AI 实践任务', resourceId: null, durationSec: 300,
      effectiveDurationSec: 300, elective: false, tierTag: null, status: 'published', generatedFromNodeId: null,
      sourceKpId: null, gateGroupIds: [], tierSetIds: [], orderNo: order,
    };
    createItem('taskPoints', point, { actor: teacher.userId, action: '新增 AI 实践任务点', detail: point.name });
    patchMeta({ learningPractices: { ...getConfigs(db), [cid + '/' + point.id]: { revision: 1, config } } });
    return ok({ id: point.id });
  }},
  { method: 'GET', pattern: endpoint, handler: (ctx) => {
    const { saved, session, course, db, key, cid, point } = context(ctx);
    const courseName = course.name;
    if (session.role !== 'student') {
      const reports = saved ? db.students.filter((student) => student.courseId === cid && studentCanViewReport(db, cid, point.id, student.id))
        .flatMap((student) => {
          const studentKey = key + '/' + student.id;
          const current = getRuns(db)[studentKey];
          const run = current?.current === null ? current : getCompletedRuns(db)[studentKey];
          return run?.revision === saved.revision && !run.current ? [{ studentId: student.id, name: student.name, run }] : [];
        }) : [];
      return ok({ config: saved?.config ?? null, revision: saved?.revision ?? 0, courseName, reports });
    }
    if (!saved?.config.published) return ok({ config: null, revision: 0, courseName });
    const previous = getRuns(db)[key + '/' + session.studentId];
    const run = previous?.revision === saved.revision ? previous : initialRun(saved);
    return ok({ config: asStudent(saved.config, run), revision: saved.revision, run, courseName });
  }},
  { method: 'PUT', pattern: endpoint, handler: (ctx) => {
    requireTeacher(ctx);
    const { db, key, saved, course } = context(ctx);
    if ((saved?.revision ?? 0) !== ctx.body?.revision) throw stale();
    const parsed = practiceSchema.safeParse(ctx.body?.config);
    if (!parsed.success) throw validation('请检查必填项、字数和数量限制：' + parsed.error.issues[0].path.join(' / '));
    const issue = validatePractice(parsed.data);
    if (issue) throw validation(issue);
    const revision = saved && JSON.stringify(saved.config) === JSON.stringify(parsed.data) ? saved.revision : (saved?.revision ?? 0) + 1;
    patchMeta({ learningPractices: { ...getConfigs(db), [key]: { revision, config: parsed.data } } });
    return ok({ config: parsed.data, revision, courseName: course.name });
  }},
  { method: 'GET', pattern: endpoint + '/course-roles', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, cid } = context(ctx);
    return ok((db.meta.learningPracticeCourseRoles as Record<string, PracticeRole[]> | undefined)?.[cid] ?? []);
  }},
  { method: 'PUT', pattern: endpoint + '/course-roles', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, cid } = context(ctx);
    const roles = z.array(roleSchema).max(30).safeParse(ctx.body?.roles);
    if (!roles.success || new Set(roles.data.map(({ id }) => id)).size !== roles.data.length) throw validation('请检查课程角色必填项，角色编号需唯一');
    patchMeta({ learningPracticeCourseRoles: { ...(db.meta.learningPracticeCourseRoles as object ?? {}), [cid]: roles.data } });
    return ok(roles.data);
  }},
  { method: 'GET', pattern: endpoint + '/sources', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, cid } = context(ctx);
    return ok({
      documents: db.documents.filter((item) => item.courseId === cid && item.chunks.length).map(({ id, name }) => ({ id, name })),
      questions: db.questions.filter((item) => item.courseId === cid).map(({ id, stem, type }) => ({ id, name: stem, type })),
      roles: Object.entries(getConfigs(db)).filter(([key]) => key.startsWith(cid + '/')).flatMap(([, saved]) => saved.config.kind === 'story' ? saved.config.roles : []),
    });
  }},
  { method: 'POST', pattern: endpoint + '/questions', handler: async (ctx) => {
    requireTeacher(ctx);
    const { db, cid } = context(ctx);
    const parsed = practiceSchema.safeParse(ctx.body?.config);
    if (!parsed.success || parsed.data.kind !== 'ladder') throw validation('请先填写核心问题、维度和题目配置');
    const config = parsed.data;
    let reference = '';
    let label = '模型出题';
    if (config.source === 'bank') {
      const ids = z.array(z.string()).min(config.dimensions.length).max(5).safeParse(ctx.body?.questionIds);
      if (!ids.success || new Set(ids.data).size !== config.dimensions.length) throw validation('请选择与认知维度数量相同的题目');
      const questions = ids.data.map((id) => formatBank(courseObject(db.questions, id, cid, '题库题目不存在'), config.mode));
      if (questions.some((question) => !question)) throw validation('所选题目不能转换为当前题型，请重新选择');
      return ok({ questions, label: ids.data.join('、'), origin: 'bank' });
    }
    if (config.source === 'attachment') {
      if (typeof ctx.body?.excerpt !== 'string' || ctx.body.excerpt.trim().length < 15) throw validation('请先读取含正文的附件');
      reference = ctx.body.excerpt.slice(0, 10000);
      label = String(ctx.body?.fileName ?? '课程附件').slice(0, 240);
    }
    if (config.source === 'knowledge') {
      const document = courseObject(db.documents, String(ctx.body?.documentId ?? ''), cid, '知识库文档不存在');
      reference = document.chunks.slice(0, 12).map(({ content }) => content).join('\n').slice(0, 10000);
      label = document.name.slice(0, 240);
    }
    if (availableModelAi()) {
      const result = await completeCourseAi('你为教师出题。只返回 JSON {questions:[{prompt,options,answer}]}。按认知维度顺序每个维度一题。客观题的正确答案必须逐字等于某一选项，主观题的选项为空数组。难度级别按要求。引用资料时只能依据给定资料。', JSON.stringify({ core: config.core, mode: config.mode === 'quiz' ? '客观题' : '主观题', dimensions: config.dimensions.map(({ name, points }) => ({ name, points })), difficulty: config.difficulty, reference }), undefined, questionResponse, '阶梯题目');
      if (result.questions.length !== config.dimensions.length || result.questions.some((question) => config.mode === 'quiz' && (!question.options.includes(question.answer) || question.options.length < 2))) throw validation('生成题目与认知维度或题型不匹配，请重试');
      return ok({ ...result, label, origin: 'model' });
    }
    if (!reference) {
      const questions = config.dimensions.map(({ name, points }) => {
        const answer = points.join('、');
        return {
          prompt: config.mode === 'quiz' ? '围绕「' + config.core + '」，哪个选项包含「' + name + '」的关键知识点？' : '围绕「' + config.core + '」，请说明「' + name + '」需要覆盖的关键知识点。',
          options: config.mode === 'quiz' ? ['跳过本维度直接给出结论', answer, '只根据个人印象判断'] : [],
          answer,
        };
      });
      return ok({ questions, label: '预设出题草稿', origin: 'preset' });
    }
    const questions = preparedQuestions(reference, config);
    if (questions.length !== config.dimensions.length) throw validation('资料中未提取到适合出题的短段落，请使用有正文的资料或从题库选题');
    return ok({ questions, label, origin: 'extract' });
  }},
  { method: 'POST', pattern: endpoint + '/answer', handler: async (ctx) => {
    const state = studentContext(ctx);
    const parsed = submission.safeParse(ctx.body);
    const { config } = state.saved;
    const { run } = state;
    if (!parsed.success || parsed.data.node !== run.current) throw validation('只能提交当前解锁节点的有效答案');
    if (run.results.length >= 200) throw validation('本次实践已达到作答上限，请重开练习');
    const { node: id, response, file } = parsed.data;
    let result: PracticeResult;
    let next: string | null;
    if (config.kind === 'ladder') {
      const index = config.dimensions.findIndex((entry) => entry.id === id);
      const dimension = config.dimensions[index];
      if (!dimension) throw validation('认知维度不存在');
      if (config.mode === 'quiz' && !dimension.question.options.includes(response)) throw validation('请从题目选项中选择答案');
      const graded = await evaluateAnswer(config, dimension.question.prompt, response, dimension.question.answer);
      const passed = config.mode === 'quiz' ? graded.score === 100 : graded.score >= config.threshold;
      result = { node: id, response, ...graded, passed };
      next = passed ? config.dimensions[index + 1]?.id ?? null : id;
    } else {
      const item = config.kind === 'story' ? config.chapters.find(({ id: entry }) => entry === id) : config.nodes.find(({ id: entry }) => entry === id);
      if (!item) throw validation('节点不存在');
      if ('type' in item && item.type === 'upload' && !file) throw validation('请先上传节点作品');
      if (file && (!('type' in item) || item.type !== 'upload' || !file.storageKey.startsWith('practice/' + state.cid + '/' + state.point.id + '/' + state.sid + '/') || !/^[a-f0-9-]{36}$/i.test(file.storageKey.split('/').pop() ?? '') || file.storageKey.split('/').length !== 5)) throw validation('作品文件无效');
      const rubric = 'rubric' in item ? item.rubric.split(/[、，,；;\n]+/).map((word) => word.trim()).filter(Boolean).slice(0, 12) : item.points;
      const hit = rubric.filter((word) => normalized(response).includes(normalized(word)));
      const score = Math.round(60 + 40 * hit.length / Math.max(1, rubric.length));
      const learner = config.kind === 'story' ? config.roles.find(({ agent }) => !agent)?.id : 'learner';
      const sent = (run.turns[id] ?? []).filter((turn) => turn.role === learner).length;
      const outgoing = config.edges.filter(({ from }) => from === id);
      const eligible = outgoing.filter(({ condition }) => matchesCondition(condition, response, score, sent));
      const edge = eligible.find(({ condition }) => condition.kind !== 'submit') ?? eligible[0];
      const met = matchesCondition(item.condition, response, score, sent);
      const passed = met && (outgoing.length === 0 || !!edge);
      next = passed ? edge?.to ?? null : id;
      let feedback = hit.length ? '已覆盖：' + hit.join('、') + '。' : '建议根据节点要求补充具体依据。';
      const omitted = rubric.filter((word) => !hit.includes(word));
      if (omitted.length) feedback += ' 可完善：' + omitted.join('、') + '。';
      if (!met) feedback += ' 完成条件：' + conditionLabel(item.condition) + '。';
      else if (!passed) feedback += ' 当前内容未满足后续分支条件。';
      result = { node: id, response, score, feedback, passed, source: 'rules', ...(file ? { file } : {}) };
    }
    const results = [...run.results, result];
    const path = next && next !== id ? [...run.path, next] : run.path;
    const achievements = config.kind === 'story' && !next ? config.achievements.filter((item) => item.path.join('/') === path.join('/')).map(({ id }) => id) : run.achievements;
    return saveRun(ctx, state, { ...run, path, results, current: next, achievements, memory: config.kind === 'chain' ? currentMemory(config, next, results) : {} }, !next);
  }},
  { method: 'POST', pattern: endpoint + '/dialogue', handler: async (ctx) => {
    const state = studentContext(ctx);
    const parsed = dialogue.safeParse(ctx.body);
    if (!parsed.success || parsed.data.node !== state.run.current) throw validation('请在当前章节或情景节点输入对话');
    const { node, response } = parsed.data;
    const context = dialogueContext(state.saved.config, node);
    const turns = state.run.turns[node] ?? [];
    if (turns.length >= 240) throw validation('本节点已达到对话记录上限，请提交节点');
    const replies = await roleResponses(context.roles, response, context, state.run.memory, turns);
    return saveRun(ctx, state, { ...state.run, turns: { ...state.run.turns, [node]: [...turns, { role: context.learner, text: response }, ...replies] } });
  }},
  { method: 'POST', pattern: endpoint + '/assist', handler: async (ctx) => {
    const state = studentContext(ctx);
    const { current } = state.run;
    const mode = z.enum(['hint', 'rewrite', 'continue']).safeParse(ctx.body?.mode);
    if (!mode.success || !current) throw validation('请在有效的对话节点请求辅助');
    const c = dialogueContext(state.saved.config, current);
    const text = String(ctx.body?.text ?? '').slice(0, 4000);
    if (availableModelAi()) {
      const result = await completeCourseAi('你是课堂对话辅助。按照 hint（提示）、rewrite（改写）、continue（继续追问）给出一条可编辑的中文发言建议，不代替学生提交。只返回 JSON {text}。', JSON.stringify({ mode: mode.data, text, plot: c.plot, hint: c.hint, memory: state.run.memory }), undefined, messageSchema, '对话辅助建议');
      return ok({ ...result, source: 'model' });
    }
    const hints = {
      hint: '我想先确认「' + c.hint + '」涉及哪些材料，然后说明我的判断依据。',
      rewrite: text ? '我的处理建议是：' + text.replace(/[。！？!?]+$/, '').slice(0, 600) + '。我会补充依据和复核步骤。' : '我会先说明自己的处理方向，再用具体的材料或记录说明理由。',
      continue: '还想请两位补充：针对「' + c.hint + '」，下一步要核对什么信息？',
    };
    return ok({ text: hints[mode.data], source: 'rules' });
  }},
  { method: 'POST', pattern: endpoint + '/restart', handler: (ctx) => {
    const state = studentContext(ctx);
    return saveRun(ctx, state, initialRun(state.saved));
  }},
];

function studentCanViewReport(db: DB, courseId: string, taskPointId: string, studentId: string) {
  return db.progress.some((entry) => entry.courseId === courseId && entry.taskPointId === taskPointId && entry.studentId === studentId && entry.status === 'completed');
}
