import { z } from 'zod';
import { createPublicModels } from '@/data/teaching-models';
import {
  inspectModelSchema, modelGenerationSchema, modelHotspotSchema, type ModelEmbedTarget
} from '@/domain/model3d';
import type { Model3D } from '@/types/domain';
import { createItem, patchItem } from '../db';
import { availableModelAi, describeModelParts, generateModel } from '../model-ai';
import type { Route } from '../router';
import { courseObject, courseOf, MockError, ok, paginate, requireTeacher } from './util';

const hotspotList = z.array(modelHotspotSchema).max(120)
  .refine((spots) => new Set(spots.map((spot) => spot.id)).size === spots.length);
const embedInput = z.object({
  taskPointId: z.string().min(1),
  autoplay: z.boolean().default(false),
  enabled: z.boolean().default(true)
});
const generationInProgress = new Map<string, Promise<Model3D>>();

function read<T>(schema: z.ZodType<T>, body: unknown, error: string) {
  const result = schema.safeParse(body);
  if (!result.success) throw new MockError(422, 'VALIDATION_FAILED', error);
  return result.data;
}

export const modelRoutes: Route[] = [
  { method: 'GET', pattern: '/courses/:cid/models', handler: (ctx) => {
    const { db, cid } = courseOf(ctx);
    const scope = ctx.query.scope;
    const publicModels = scope === 'public' || scope === 'course' ? createPublicModels(cid) : [];
    const publicIds = new Set(publicModels.map(({ id }) => id));
    let items = scope === 'public' ? publicModels : db.models.filter((model) => model.courseId === cid);
    if (scope === 'course') items.sort((a, b) => Number(publicIds.has(a.id)) - Number(publicIds.has(b.id)));
    if (ctx.query.category) items = items.filter((model) => model.category === ctx.query.category);
    const query = String(ctx.query.q ?? '').trim().toLocaleLowerCase();
    if (query) items = items.filter((model) => `${model.name} ${model.category} ${model.description}`.toLocaleLowerCase().includes(query));
    const page = paginate(items, { ...ctx.query, pageSize: ctx.query.pageSize ?? 12 });
    return ok({ ...page, items: page.items.map(({ spec, ...model }) => ({
      ...model, publicModel: publicIds.has(model.id), partCount: spec?.parts.length ?? 0
    })) }, { total: page.total });
  }},
  { method: 'GET', pattern: '/courses/:cid/models/status', handler: (ctx) => {
    requireTeacher(ctx);
    courseOf(ctx);
    return ok({ generation: availableModelAi() });
  }},
  { method: 'GET', pattern: '/courses/:cid/models/:mid', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const publicModel = ctx.query.public === '1';
    const model = courseObject(publicModel ? createPublicModels(cid) : db.models, ctx.params.mid, cid, '模型不存在');
    return ok({ ...model, mode: publicModel || session.role === 'student' ? 'learn' : 'edit', renderer: 'webgl',
      scene: { kind: model.category === '现场重建' ? 'scene' : 'model', camera: 'perspective', orbit: true,
        zoom: [0.6, 3], layers: ['结构', '表面', '痕迹'] } });
  }},
  { method: 'POST', pattern: '/courses/:cid/models/:mid/reuse', handler: (ctx) => {
    const actor = requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const template = courseObject(createPublicModels(cid), ctx.params.mid, cid, '公共模型不存在');
    const id = `MODEL-REF-${cid}-${template.id}`;
    const existing = db.models.find((model) => model.id === id);
    return ok(existing ?? createItem('models', { ...template, id, templateId: template.id },
      { actor: actor.userId, action: '复用公共三维模型', detail: template.name }));
  }},
  { method: 'POST', pattern: '/courses/:cid/models/generate', handler: async (ctx) => {
    const actor = requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const input = read(modelGenerationSchema, ctx.body, '请填写模型描述，或选择 10 MB 以内的 PNG、JPEG、WebP 参考图。');
    const id = `MODEL-AI-${cid}-${input.requestId}`;
    const existing = db.models.find((model) => model.id === id);
    if (existing) return ok(existing);
    let pending = generationInProgress.get(id);
    if (!pending) {
      if (generationInProgress.size >= 4) throw new MockError(429, 'MODEL_AI_BUSY', '当前有多项建模请求正在处理，请稍后重试。');
      pending = generateModel(input).then((spec) => createItem('models', {
        id, courseId: cid, name: spec.name, description: spec.description, category: 'AI 教学模型',
        hotspots: [], rich: true, spec, aiGenerated: true, generationMode: input.mode
      }, { actor: actor.userId, action: '生成三维教学模型', detail: spec.name }));
      generationInProgress.set(id, pending);
      pending.then(() => generationInProgress.delete(id), () => generationInProgress.delete(id));
    }
    return ok(await pending);
  }},
  { method: 'PUT', pattern: '/courses/:cid/models/:mid/hotspots', handler: (ctx) => {
    const actor = requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const model = courseObject(db.models, ctx.params.mid, cid, '模型不存在');
    const hotspots = read(hotspotList, ctx.body?.hotspots, '请检查热点数量、名称和内容。');
    return ok(patchItem('models', model.id, { hotspots },
      { actor: actor.userId, action: '保存模型热点', detail: `${hotspots.length} 个` }));
  }},
  { method: 'POST', pattern: '/courses/:cid/models/:mid/detect', handler: async (ctx) => {
    requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const model = courseObject(db.models, ctx.params.mid, cid, '模型不存在');
    const input = read(inspectModelSchema, ctx.body, '没有可识别的部件，请先打开有效的三维模型。');
    if (!availableModelAi()) return ok({ parts: [], source: 'geometry' });
    return ok({ parts: await describeModelParts(model.name, model.description, input), source: 'ai' });
  }},
  { method: 'GET', pattern: '/courses/:cid/models/:mid/targets', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const model = courseObject(db.models, ctx.params.mid, cid, '模型不存在');
    const targets: ModelEmbedTarget[] = db.taskPoints.filter((point) => point.courseId === cid)
      .map((point) => {
        const kp = db.kps.find((item) => item.courseId === cid && item.id === point.sourceKpId);
        const chapter = db.chapters.find((item) => item.courseId === cid && item.id === kp?.chapterId);
        const task = db.tasks.find((item) => item.courseId === cid && item.id === point.taskId);
        return { id: point.id, name: point.name, section: chapter?.name ?? '', task: task?.name ?? '',
          embedded: point.modelEmbeds?.find((embed) => embed.modelId === model.id) };
      });
    return ok(targets);
  }},
  { method: 'POST', pattern: '/courses/:cid/models/:mid/embed', handler: (ctx) => {
    const actor = requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const model = courseObject(db.models, ctx.params.mid, cid, '模型不存在');
    const { taskPointId, autoplay, enabled } = read(embedInput, ctx.body, '请选择本课程的任务点。');
    const point = courseObject(db.taskPoints, taskPointId, cid, '任务点不存在');
    const embeds = point.modelEmbeds ?? [];
    const existing = embeds.find((item) => item.modelId === model.id);
    if (enabled ? existing?.autoplay !== autoplay : existing) {
      if (enabled && !existing && embeds.length >= 20) throw new MockError(422, 'VALIDATION_FAILED', '单个任务点最多嵌入 20 个模型。');
      const modelEmbeds = enabled && existing
        ? embeds.map((item) => item.modelId === model.id ? { modelId: model.id, autoplay } : item)
        : embeds.filter((item) => item.modelId !== model.id);
      if (enabled && !existing) modelEmbeds.push({ modelId: model.id, autoplay });
      patchItem('taskPoints', taskPointId, { modelEmbeds },
        { actor: actor.userId, action: enabled ? '嵌入三维教学模型' : '移除三维教学模型', detail: model.name });
    }
    return ok({ embeddedAt: taskPointId, enabled });
  }}
];
