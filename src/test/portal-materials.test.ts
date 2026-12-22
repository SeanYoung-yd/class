import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { portalMaterialKey } from '@/domain/portalMaterials';
import { reloadDb, resetAll } from '@/mock/db';
import { mockRequest } from '@/mock/router';
import type { SessionUser } from '@/types/domain';

const cid = 'COURSE-CSI-001';
const otherCourse = 'COURSE-CSI-SHELL';
const path = `/courses/${cid}/portal`;
const teacher: SessionUser = { userId: 'T-01', account: 'T-01', name: '教师', role: 'teacher', studentId: null, courseIds: [cid, otherCourse], expiresAt: '2099-01-01T00:00:00Z' };
const student: SessionUser = { ...teacher, role: 'student', studentId: 'STU-01', userId: 'STU-01' };
const call = (method: string, url = path, body?: unknown, session = teacher) => mockRequest(method, url, body, {}, session);

beforeEach(() => resetAll());
afterEach(() => { resetAll(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('教师生成的门户草稿需要保存才对学生可见，跨课素材无法混用', async () => {
  const plan = {
    intro: '通过课程学习掌握现场记录、证据固定和案情分析，结合课堂讨论和分组实践形成完整的学习记录。',
    cover: { headline: '证据与现场', tagline: '从课堂方法到现场练习' },
    scenes: ['观察现场', '整理材料', '复核记录'].map((title) => ({ title, caption: `课程活动包括${title}与小组讨论。` }))
  };
  const before = await call('GET', path, undefined, student);
  vi.stubEnv('EDUCOURSE_MODEL_AI_KEY', 'test-gateway-key');
  const gateway = vi.fn(async (_url: string, options: RequestInit) => {
    expect(String(options.body)).toContain('刑事侦查学');
    return Response.json({ choices: [{ message: { content: JSON.stringify(plan) } }] });
  });
  vi.stubGlobal('fetch', gateway);
  expect(await call('POST', `${path}/ai-draft`, undefined, student)).toMatchObject({ error: { status: 403 } });
  expect(await call('POST', `${path}/ai-draft`)).toMatchObject({ data: plan });
  expect(gateway).toHaveBeenCalledTimes(1);
  expect(await call('GET', path, undefined, student)).toEqual(before);

  const id = 'f69a7547-15ab-4cbd-aecf-411c1a5b60ff';
  const coverImage = portalMaterialKey(cid, id, 'cover');
  const promo = portalMaterialKey(cid, id, 'promo');
  expect(await call('PUT', `/courses/${otherCourse}/portal`, { intro: plan.intro, coverImage, promo })).toMatchObject({ error: { status: 422 } });
  await call('PUT', path, { intro: plan.intro, coverImage, promo });
  reloadDb();
  expect(await call('GET', path, undefined, student)).toMatchObject({ data: { intro: plan.intro, coverImage, promo } });
});
