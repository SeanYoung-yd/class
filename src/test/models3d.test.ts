import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { publicModelCatalog } from '@/data/public-model-catalog';
import { modelSpecSchema, type ModelSpec } from '@/domain/model3d';
import { reloadDb, resetAll } from '@/mock/db';
import { mockRequest } from '@/mock/router';
import { buildModelGeometry, collectModelParts, normalizeModel } from '@/renderers/three/ModelGeometry';
import type { SessionUser } from '@/types/domain';

const main = '/courses/COURSE-CSI-001';
const shell = '/courses/COURSE-CSI-SHELL';
const model = '/models/MODEL-REF-COURSE-CSI-001-MODEL-004';
const teacher: SessionUser = {
  userId: 'T-01', account: 'T-01', name: '教师', role: 'teacher', studentId: null,
  courseIds: ['COURSE-CSI-001', 'COURSE-CSI-SHELL'], expiresAt: '2099-01-01T00:00:00Z'
};
const student: SessionUser = { ...teacher, role: 'student', userId: 'STU-02', studentId: 'STU-02' };
const spec: ModelSpec = {
  name: '杠杆',
  description: '观察支点和杠杆臂。',
  parts: [{ name: '支点', intro: '杠杆绕支点转动。', shape: 'prism', size: [1, 1, 1], position: [0, 1, 0], color: '#3388dd' }]
};
const call = (method: string, path: string, body?: unknown, session = teacher) => mockRequest(method, path, body, {}, session);

beforeEach(() => resetAll());
afterEach(() => { resetAll(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('教学 3D 模型', () => {
  it('公开浏览 126 个模板，独立复用到课程，实物部件可定位', async () => {
    expect(await call('GET', shell + '/models?scope=public')).toMatchObject({ data: { total: 126 } });
    expect(await call('GET', shell + '/models/MODEL-004')).toMatchObject({ error: { status: 404 } });
    expect(await call('GET', shell + '/models/MODEL-004?public=1')).toMatchObject({ data: { mode: 'learn' } });
    expect(await call('POST', main + '/models/MODEL-004/reuse', undefined, student)).toMatchObject({ error: { status: 403 } });
    const first = await call('POST', main + '/models/MODEL-004/reuse');
    expect(first).toEqual(await call('POST', main + '/models/MODEL-004/reuse'));
    expect(new Set(publicModelCatalog.map(({ id }) => id)).size).toBe(117);
    for (const entry of publicModelCatalog) {
      const content = normalizeModel(buildModelGeometry(modelSpecSchema.parse(entry.spec)));
      const parts = collectModelParts(content);
      expect(parts).toHaveLength(entry.spec.parts.length);
      for (const { point } of parts) expect(Object.values(point).every(Number.isFinite)).toBe(true);
      content.traverse((object) => {
        if ('geometry' in object && 'material' in object) {
          (object.geometry as { dispose(): void }).dispose();
          (object.material as { dispose(): void }).dispose();
        }
      });
    }
  });

  it('真实请求形状区分文生与图生，并且重复提交只保存一个模型', async () => {
    vi.stubEnv('EDUCOURSE_MODEL_AI_KEY', 'test-gateway-key');
    const fetchGateway = vi.fn(async (_url: string, _options: RequestInit) =>
      Response.json({ choices: [{ message: { content: JSON.stringify(spec) } }] }));
    vi.stubGlobal('fetch', fetchGateway);
    const text = { mode: 'text', prompt: '杠杆和支点的关系', requestId: 'text-001' };
    const reference = { mode: 'image', image: 'data:image/png;base64,AA==', requestId: 'image-001' };
    expect(await call('POST', main + '/models/generate', text, student)).toMatchObject({ error: { status: 403 } });
    expect(await call('POST', main + '/models/generate', { ...reference, image: 'https://example.com/p.png' }))
      .toMatchObject({ error: { status: 422 } });
    const [one, two] = await Promise.all([call('POST', main + '/models/generate', text), call('POST', main + '/models/generate', text)]);
    expect(one).toEqual(two);
    expect(one).toMatchObject({ data: { aiGenerated: true, generationMode: 'text', spec } });
    expect(await call('POST', main + '/models/generate', reference)).toMatchObject({ data: { generationMode: 'image', spec } });
    expect(fetchGateway).toHaveBeenCalledTimes(2);
    const imageRequest = JSON.parse(String(fetchGateway.mock.calls[1][1].body));
    expect(imageRequest.messages[1].content[1]).toEqual({ type: 'image_url', image_url: { url: reference.image } });
    reloadDb();
    expect(await call('GET', main + '/models/MODEL-AI-COURSE-CSI-001-image-001')).toMatchObject({ data: { spec } });
  });

  it('将热点与嵌入关系持久化，学生可在允许访问的任务点读取', async () => {
    await call('POST', main + '/models/MODEL-004/reuse');
    const hotspot = { id: 'test-spot', name: '顶点', intro: '三条棱的交点', media: '图文', x: 0, y: 1, z: 0, narration: true };
    expect(await call('PUT', main + model + '/hotspots', { hotspots: [hotspot] })).toMatchObject({ data: { hotspots: [hotspot] } });
    expect(await call('POST', main + model + '/embed', { taskPointId: 'TP-001', autoplay: true }, student))
      .toMatchObject({ error: { status: 403 } });
    expect(await call('POST', main + model + '/embed', { taskPointId: 'invalid' })).toMatchObject({ error: { status: 404 } });
    await call('POST', main + model + '/embed', { taskPointId: 'TP-001', autoplay: true });
    await call('POST', main + model + '/embed', { taskPointId: 'TP-001', autoplay: true });
    reloadDb();
    expect(await call('GET', main + '/taskpoints/TP-001', undefined, student)).toMatchObject({
      data: { embeddedModels: [{ modelId: model.split('/').at(-1), autoplay: true }] }
    });
    expect(await call('GET', main + model, undefined, student)).toMatchObject({ data: { hotspots: [hotspot] } });
    await call('POST', main + model + '/embed', { taskPointId: 'TP-001', enabled: false });
    expect(await call('GET', main + '/taskpoints/TP-001', undefined, student)).toMatchObject({ data: { embeddedModels: [] } });
  });
});
