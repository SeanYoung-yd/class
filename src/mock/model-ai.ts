import { z } from 'zod';
import { modelSpecSchema, partLabelsSchema, type InspectModel, type ModelGeneration } from '@/domain/model3d';
import { MockError } from './handlers/util';

type ImageInput = { type: 'image_url'; image_url: { url: string } };
const image = (url: string): ImageInput => ({ type: 'image_url', image_url: { url } });

function configuration() {
  if (!import.meta.env.SSR || !process.env.EDUCOURSE_MODEL_AI_KEY?.trim()) return null;
  return {
    key: process.env.EDUCOURSE_MODEL_AI_KEY.trim(),
    url: (process.env.EDUCOURSE_MODEL_AI_URL || 'https://ai.mthreadstone.cn/v1').replace(/\/+$/, ''),
    model: process.env.EDUCOURSE_MODEL_AI_MODEL || 'qwen3.8-flash'
  };
}

export function availableModelAi() {
  return !!configuration();
}

export async function completeCourseAi<T>(system: string, user: string, reference: string | undefined, schema: z.ZodType<T>, purpose: string, signal = AbortSignal.timeout(90_000)) {
  const config = configuration();
  if (!config) throw new MockError(503, 'MODEL_AI_UNAVAILABLE', '请在平台服务端配置 AI 网关。');
  let response: Response;
  try {
    response = await fetch(config.url + '/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + config.key, 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        model: config.model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: reference ? [{ type: 'text', text: user }, image(reference)] : user }
        ],
        temperature: 0.15,
        max_tokens: 6500
      })
    });
  } catch {
    throw new MockError(502, 'MODEL_AI_REQUEST_FAILED', 'AI 网关连接失败或超时，请稍后重试。');
  }
  if (!response.ok) {
    throw new MockError(response.status === 429 ? 429 : 502, 'MODEL_AI_REQUEST_FAILED', `AI 网关暂未完成请求（${response.status}），请稍后重试。`);
  }
  const payload = await response.json().catch(() => null);
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content === 'string' && content.length < 150_000) {
    try {
      const parsed = schema.safeParse(JSON.parse(content.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, '')));
      if (parsed.success) return parsed.data;
    } catch { /* JSON must match the model contract. */ }
  }
  throw new MockError(502, 'MODEL_AI_INVALID_RESULT', `AI 返回的${purpose}不完整，请重试。`);
}

export function generateModel(input: ModelGeneration) {
  const reference = input.mode === 'image' ? input.image : undefined;
  return completeCourseAi(
    '你是课程教学三维模型设计师。根据用户描述或参考图规划可旋转的三维实体，图片模式先观察主体轮廓、颜色、部件与连接关系，推断必要背面和厚度。' +
    '输出一个 JSON 对象，中文 name、description，parts 是 1 至 30 个真实三维部件，每个包含中文 name、教学简介 intro、shape、size、position、color，可选 rotation、opacity。' +
    'shape 仅使用 box、sphere、cylinder、cone、torus、capsule、prism。size 是正数 XYZ 包围尺寸，取 0.015 到 20，position 是相对共同原点的 XYZ，取 -20 到 20。Y 向上，Z 为正面。' +
    'cylinder、cone、capsule、prism 的轴线默认沿 Y，torus 的孔朝 Z。rotation 是 XYZ 角度数组，color 是 #RRGGBB，opacity 可在 0.08 到 1 之间。' +
    '确保按照真实部件的比例和位置组合，必要时用多个几何物体表达曲面或结构。清楚区分教学示意和实物尺寸。不要使用地板、背景平面、像素浮雕、代码、网址或 Markdown。' +
    '格式示例 {"name":"活塞示意","description":"观察活塞顶部与连杆的连接。","parts":[{"name":"活塞顶部","intro":"为气体压力提供作用面。","shape":"cylinder","size":[1,0.4,1],"position":[0,1,0],"color":"#9CAAB8"}]}',
    input.mode === 'text' ? input.prompt : input.prompt || '为参考图主体建立带有教学部件说明的三维结构模型。',
    reference,
    modelSpecSchema, '模型结构'
  );
}

export async function describeModelParts(name: string, description: string, input: InspectModel) {
  const result = await completeCourseAi(
    '你是教学三维部件识别员。结合模型名称、各网格的原名、三维尺寸、中心位置和有编号的截图识别教学部件。' +
    '仅输出 JSON 对象 {"parts":[{"id":"part-1","name":"中文部件名称","intro":"简明教学说明"}]}。id 必须来自输入，每个 id 只能出现一次。' +
    '只返回辨认出的部件，忽略场景底板、纯装饰重复零件和无法辨认的网格。说明只使用能由输入或常识推定的事实。',
    JSON.stringify({ name, description, parts: input.parts }),
    input.image,
    partLabelsSchema, '部件信息'
  );
  const allowed = new Set(input.parts.map((part) => part.id));
  return result.parts.filter(({ id }) => allowed.delete(id));
}
