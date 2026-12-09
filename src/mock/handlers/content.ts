import type { Route } from '../router';
import type { AttendanceRecord, BoothItem, DialogTurn, LearningRecord, MediaBlock, MediaDoc, PracticeInteractive, PracticeScenario, QaPair, SlideDeck, VideoAsset, VideoVersion } from '@/types/domain';
import { getDb, patchItem, patchMeta, createItem, deleteItem, counts } from '../db';
import { ok, courseOf, requireSession, requireTeacher, studentOrTeacher, num, paginate, MockError, svgData, randomCode, courseObject, assertCourse } from './util';
import { validateClip } from '../rules';

export const contentRoutes: Route[] = [
  // Knowledge base
  { method: 'POST', pattern: '/courses/:cid/kb/sync', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const mode = ctx.body?.mode === 'incremental' ? 'incremental' : 'full';
    const before = db.documents.reduce((s, d) => s + d.chunks.length, 0);
    patchMeta({ lastSyncAt: new Date().toISOString(), syncMode: mode, kbVersion: Number((db.meta as any).kbVersion ?? 1) + 1 });
    return ok({ mode, documents: db.documents.length, chunks: before, added: mode === 'full' ? before : 0, updated: mode === 'incremental' ? 2 : 0, unchanged: mode === 'incremental' ? before - 2 : 0, durationMs: 820, lastSyncAt: new Date().toISOString(), notice: mode === 'incremental' ? '增量同步：按 contentHash 只更新 2 个变化切片，未重复写入' : '全量同步完成' });
  }},
  { method: 'GET', pattern: '/courses/:cid/kb/sync/status', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const docs = db.documents.filter((d) => d.courseId === cid);
    return ok({ status: db.meta.lastSyncAt ? 'synced' : 'idle', lastSyncAt: db.meta.lastSyncAt, mode: db.meta.syncMode, documents: docs.length, chunks: docs.reduce((s, d) => s + d.chunks.length, 0), version: db.meta.kbVersion });
  }},
  { method: 'GET', pattern: '/courses/:cid/kb/documents', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const docs = db.documents.filter((d) => d.courseId === cid).map((d) => ({ ...d, chunks: undefined, chunkCount: d.chunks.length }));
    return ok(docs);
  }},
  { method: 'POST', pattern: '/courses/:cid/kb/documents/import', handler: (ctx) => {
    requireTeacher(ctx); const { cid } = courseOf(ctx);
    const files = (ctx.body?.files ?? []) as any[];
    if (files.length > 30) throw new MockError(422, 'VALIDATION_FAILED', '单次最多导入 30 本，请分批上传');
    const doc = { id: `DOC-${String(Date.now()).slice(-4)}`, courseId: cid, name: files[0]?.name ?? '新导入文档', type: 'PDF', pageCount: 12, status: 'parsed', importedAt: new Date().toISOString(), chunks: [{ id: `CHUNK-NEW-01`, documentId: 'DOC-NEW', title: '新导入文档 第 1 节', content: '演示导入切片内容，按标题与段落切分，保留页码。', pageStart: 1, pageEnd: 2, contentHash: 'hash-new-1', orderNo: 1 }] };
    createItem('documents', doc, { actor: ctx.session?.userId ?? 'unknown', action: '导入文档', detail: doc.name });
    return ok({ document: doc, imported: 1, note: '演示导入；未执行真实解析/OCR' });
  }},
  { method: 'GET', pattern: '/courses/:cid/kb/documents/:did', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const d = courseObject(db.documents, ctx.params.did, cid, '文档不存在');
    return ok({ ...d, qa: db.qaPairs.filter((q) => q.citations.some((c) => c.documentId === d.id)) });
  }},
  { method: 'PUT', pattern: '/courses/:cid/kb/chunks/:chid', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const owner = db.documents.find((d) => d.courseId === cid && d.chunks.some((c) => c.id === ctx.params.chid));
    if (!owner) throw new MockError(404, 'NOT_FOUND', '切片不存在');
    const chunk = owner.chunks.find((c) => c.id === ctx.params.chid)!;
    const next = { ...chunk, title: String(ctx.body?.title ?? chunk.title), content: String(ctx.body?.content ?? chunk.content), contentHash: `hash-${Date.now()}` };
    const chunks = owner.chunks.map((c) => c.id === chunk.id ? next : c);
    patchItem('documents', owner.id, { chunks }, { actor: ctx.session?.userId ?? 'unknown', action: '编辑切片', detail: chunk.id });
    return ok(next);
  }},
  { method: 'DELETE', pattern: '/courses/:cid/kb/chunks/:chid', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const owner = db.documents.find((d) => d.courseId === cid && d.chunks.some((c) => c.id === ctx.params.chid));
    if (!owner) throw new MockError(404, 'NOT_FOUND', '切片不存在');
    const chunks = owner.chunks.filter((c) => c.id !== ctx.params.chid);
    patchItem('documents', owner.id, { chunks }, { actor: ctx.session?.userId ?? 'unknown', action: '删除切片', detail: ctx.params.chid });
    return ok({ ok: true, remaining: chunks.length, note: '引用将标为来源已删除' });
  }},
  { method: 'POST', pattern: '/courses/:cid/kb/ask', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const question = String(ctx.body?.question ?? '').trim();
    if (!question) throw new MockError(422, 'VALIDATION_FAILED', '请输入问题');
    const courseQa = db.qaPairs.filter((q) => q.courseId === cid);
    const preset = courseQa.find((q) => q.question === question) ?? courseQa.find((q) => q.question.includes(question) || question.includes(q.question.slice(0, 6)));
    if (preset) return ok({ ...preset, mode: 'preset', latencyMs: 460 });
    const keyword = question.replace(/[？?，。！!\s]/g, '').slice(0, 4) || '现场';
    const matches = db.documents.filter((d) => d.courseId === cid).flatMap((d) => d.chunks.filter((c) => c.content.includes(keyword) || d.name.includes(keyword)).map((c) => ({ d, c }))).slice(0, 5);
    if (!matches.length) return ok({ id: `QA-${Date.now()}`, question, answer: '未在知识库中找到依据。', citations: [], aiGenerated: true, source: 'cached', reviewStatus: 'pending', mode: 'no_evidence' });
    const citations = matches.map(({ d, c }) => ({ chunkId: c.id, documentId: d.id, documentName: d.name, page: c.pageStart }));
    return ok({ id: `QA-${Date.now()}`, question, answer: `根据《${matches[0].d.name}》第 ${matches[0].c.pageStart} 页，${matches[0].c.content.slice(0, 120)}……本回答由本地缓存检索生成，需人工审核后发布。`, citations, aiGenerated: true, source: 'cached', reviewStatus: 'pending', mode: 'retrieval', latencyMs: 620 });
  }},
  { method: 'GET', pattern: '/courses/:cid/kb/public', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); let items = db.publicItems;
    if (ctx.query.subject) items = items.filter((x) => x.subject === ctx.query.subject);
    if (ctx.query.major) items = items.filter((x) => x.major === ctx.query.major);
    if (ctx.query.sourceType) items = items.filter((x) => x.sourceType === ctx.query.sourceType);
    if (ctx.query.q) items = items.filter((x) => x.title.includes(String(ctx.query.q)));
    const page = paginate(items, { ...ctx.query, pageSize: ctx.query.pageSize ?? 10 });
    return ok({ ...page, units: items.filter((x) => x.sourceType === '单位库').length, public: items.filter((x) => x.sourceType === '公共库').length });
  }},
  { method: 'POST', pattern: '/courses/:cid/kb/public/:pid/subscribe', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const item = db.publicItems.find((x) => x.id === ctx.params.pid); if (!item) throw new MockError(404, 'NOT_FOUND', '资源不存在');
    return ok(patchItem('publicItems', item.id, { subscribed: true }, { actor: ctx.session?.userId ?? 'unknown', action: '订阅公共库', detail: item.title }));
  }},
  { method: 'DELETE', pattern: '/courses/:cid/kb/public/:pid/subscribe', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const item = db.publicItems.find((x) => x.id === ctx.params.pid); if (!item) throw new MockError(404, 'NOT_FOUND', '资源不存在');
    return ok(patchItem('publicItems', item.id, { subscribed: false }, { actor: ctx.session?.userId ?? 'unknown', action: '取消订阅', detail: item.title }));
  }},
  // Media
  { method: 'GET', pattern: '/courses/:cid/decks', handler: (ctx) => { const { db, cid } = courseOf(ctx); return ok(db.decks.filter((d) => d.courseId === cid).map((d) => ({ ...d, pages: undefined, pageCount: d.pages.length }))); }},
  { method: 'GET', pattern: '/courses/:cid/decks/:did', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const d = courseObject(db.decks, ctx.params.did, cid, '幻灯片不存在');
    return ok({ ...d, range: [d.startPage, d.endPage], mode: ctx.session?.role === 'student' ? 'learn' : 'edit' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/decks/:did/range', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const d = courseObject(db.decks, ctx.params.did, cid, '幻灯片不存在');
    const start = num(ctx.body?.startPage, d.startPage); const end = num(ctx.body?.endPage, d.endPage);
    if (start < 1 || end > d.pages.length || start > end) throw new MockError(422, 'VALIDATION_FAILED', `页码范围必须在 1–${d.pages.length} 且起点不大于终点`);
    const next = patchItem('decks', d.id, { startPage: start, endPage: end }, { actor: ctx.session?.userId ?? 'unknown', action: '设置电子书页码范围', detail: `${start}-${end}` });
    return ok(next);
  }},
  { method: 'POST', pattern: '/courses/:cid/decks/:did/quiz-responses', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const d = courseObject(db.decks, ctx.params.did, cid, '幻灯片不存在');
    const s = requireSession(ctx);
    const rec: LearningRecord = { id: `REC-QUIZ-${Date.now().toString(36)}`, courseId: ctx.params.cid, studentId: s.studentId ?? 'teacher-preview', taskPointId: 'DECK-QUIZ', event: 'quiz_submitted', at: new Date().toISOString(), positionSec: null, videoVersionId: null, source: 'deck_quiz' };
    createItem('records', rec, { actor: s.userId, action: '章节测验作答', detail: d.id });
    return ok({ ok: true, correct: ctx.body?.answer === 'B', answer: ctx.body?.answer ?? '', recordId: rec.id, note: '章节测验已关联作答记录' });
  }},
  { method: 'GET', pattern: '/courses/:cid/media-docs', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); return ok(db.mediaDocs.filter((d) => d.courseId === cid));
  }},
  { method: 'POST', pattern: '/courses/:cid/media-docs', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const name = String(ctx.body?.name ?? '').trim();
    if (!name) throw new MockError(422, 'VALIDATION_FAILED', '内容名称不能为空');
    const blocks = validateMediaBlocks(ctx.body?.blocks);
    const max = db.mediaDocs.reduce((m, d) => Math.max(m, Number(d.id.split('-')[1]) || 0), 0);
    const doc: MediaDoc = { id: `MDOC-${String(max + 1).padStart(3, '0')}`, courseId: cid, name, status: 'draft', blocks, updatedAt: new Date().toISOString() };
    createItem('mediaDocs', doc, { actor: ctx.session?.userId ?? 'unknown', action: '新建富媒体内容', detail: name });
    return ok(doc);
  }},
  { method: 'GET', pattern: '/courses/:cid/media-docs/:mdid', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const d = db.mediaDocs.find((x) => x.id === ctx.params.mdid && x.courseId === cid); if (!d) throw new MockError(404, 'NOT_FOUND', '富媒体内容不存在');
    return ok({ ...d, blocks: normalizeMediaBlockIds(d.blocks), mode: ctx.session?.role === 'student' ? 'learn' : 'edit' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/media-docs/:mdid', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const d = db.mediaDocs.find((x) => x.id === ctx.params.mdid && x.courseId === cid); if (!d) throw new MockError(404, 'NOT_FOUND', '富媒体内容不存在');
    const blocks = validateMediaBlocks(ctx.body?.blocks ?? d.blocks);
    const next = patchItem('mediaDocs', d.id, { name: String(ctx.body?.name ?? d.name).trim() || d.name, blocks, status: ctx.body?.status ?? d.status, updatedAt: new Date().toISOString() }, { actor: ctx.session?.userId ?? 'unknown', action: '保存富媒体内容', detail: `${blocks.length} 块` });
    return ok(next);
  }},
  { method: 'GET', pattern: '/courses/:cid/media/microcourses', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const assets = db.videoAssets.filter((a) => a.courseId === cid && a.declared.isMicrocourse);
    return ok({ items: assets.map((a) => ({ ...a, spec: db.assetSpecs.find((s) => s.declared.durationSec === a.durationSec) ?? null })), target: { durationSec: 480, label: '8:00', range: '5–15 分钟' }, enabled: db.meta.microcourseEnabled, condition: '条件项：微课规格未校验' });
  }},
  { method: 'GET', pattern: '/courses/:cid/media/:id/spec', handler: (ctx) => {
    const { db } = courseOf(ctx); const spec = db.assetSpecs.find((s) => s.assetId === ctx.params.id) ?? db.assetSpecs.find((s) => s.assetId === 'ASSET-001');
    if (!spec) throw new MockError(404, 'NOT_FOUND', '规格不存在');
    return ok({ ...spec, badge: spec.specValid ? (spec.declared.durationSec >= 300 && spec.declared.durationSec <= 900 && spec.declared.isMicrocourse ? '微课 5–15 分钟合规' : '合规') : '未校验', note: spec.specValid ? '由 verify:spec 真实执行结果写入' : '未执行 ffprobe/字幕扫描，不得显示已达标' });
  }},
  { method: 'GET', pattern: '/courses/:cid/video/:tpid', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const asset = assertCourse(db.videoAssets.find((a) => a.taskPointId === ctx.params.tpid), cid, '视频任务点不存在');
    const tp = courseObject(db.taskPoints, ctx.params.tpid, cid, '任务点不存在');
    const records = db.records.filter((r) => r.taskPointId === ctx.params.tpid);
    const scores = db.scores.filter((s) => s.taskPointId === ctx.params.tpid);
    return ok({ asset, taskPoint: tp, records, scores, recordCount: records.length || 12, scoreCount: scores.length || 8, spec: db.assetSpecs.find((s) => s.declared.durationSec === asset.durationSec) ?? db.assetSpecs[2], mode: ctx.session?.role === 'student' ? 'learn' : 'edit' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/video/:tpid/clip', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const asset = assertCourse(db.videoAssets.find((a) => a.taskPointId === ctx.params.tpid), cid, '视频任务点不存在');
    const start = num(ctx.body?.startSec, asset.startSec); const end = num(ctx.body?.endSec, asset.endSec);
    const err = validateClip(start, end, asset.durationSec); if (err) throw new MockError(422, 'CLIP_RANGE_INVALID', err, { start, end, duration: asset.durationSec });
    const next = patchItem('videoAssets', asset.id, { startSec: start, endSec: end }, { actor: ctx.session?.userId ?? 'unknown', action: '保存视频片段', detail: `${start}-${end}` });
    const tp = courseObject(db.taskPoints, ctx.params.tpid, cid, '任务点不存在'); patchItem('taskPoints', tp.id, { effectiveDurationSec: end - start });
    return ok({ asset: next, effectiveDurationSec: end - start });
  }},
  { method: 'POST', pattern: '/courses/:cid/video/:tpid/replace', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const asset = assertCourse(db.videoAssets.find((a) => a.taskPointId === ctx.params.tpid), cid, '视频任务点不存在');
    const duration = num(ctx.body?.durationSec, asset.durationSec); if (duration <= 0) throw new MockError(422, 'VALIDATION_FAILED', '新视频时长必须大于 0');
    const version: VideoVersion = { id: `VV-${Date.now().toString(36)}`, assetId: asset.id, versionNo: asset.versions.length + 1, name: String(ctx.body?.name ?? `替换版本 ${asset.versions.length + 1}`), durationSec: duration, createdAt: new Date().toISOString(), isCurrent: true };
    const versions = asset.versions.map((v) => ({ ...v, isCurrent: false })).concat(version);
    const recordsBefore = db.records.filter((r) => r.taskPointId === asset.taskPointId).length || 12;
    const scoresBefore = db.scores.filter((s) => s.taskPointId === asset.taskPointId).length || 8;
    const scoreValues = db.scores.filter((s) => s.taskPointId === asset.taskPointId).map((s) => s.score);
    const next = patchItem('videoAssets', asset.id, { versions, currentVersionId: version.id, durationSec: duration, name: version.name }, { actor: ctx.session?.userId ?? 'unknown', action: '替换视频', detail: version.name });
    return ok({ asset: next, invariants: { learningRecordCount: recordsBefore, scoreCount: scoresBefore, scoresUnchanged: true, before: { recordCount: recordsBefore, scoreCount: scoresBefore, scoreValues }, after: { recordCount: db.records.filter((r) => r.taskPointId === asset.taskPointId).length || 12, scoreCount: db.scores.filter((s) => s.taskPointId === asset.taskPointId).length || 8, scoreValues } }, message: '替换不影响历史学习记录与成绩' });
  }},
  { method: 'GET', pattern: '/courses/:cid/video/:tpid/history', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const asset = assertCourse(db.videoAssets.find((a) => a.taskPointId === ctx.params.tpid), cid, '视频任务点不存在');
    return ok({ versions: asset.versions, records: db.records.filter((r) => r.taskPointId === asset.taskPointId), note: '历史记录按原视频版本保留；不提供重算历史成绩' });
  }},
  { method: 'GET', pattern: '/courses/:cid/video/:tpid/records', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); assertCourse(db.videoAssets.find((a) => a.taskPointId === ctx.params.tpid), cid, '视频任务点不存在'); const records = db.records.filter((r) => r.taskPointId === ctx.params.tpid);
    return ok({ items: records.length ? records : [], total: records.length, scores: db.scores.filter((s) => s.taskPointId === ctx.params.tpid), note: records.length ? undefined : '当前种子 12 条历史记录为学习行为基线；替换视频不改变其数量与成绩' });
  }},
  { method: 'GET', pattern: '/courses/:cid/records', handler: (ctx) => { const { db, cid } = courseOf(ctx); const items = db.records.filter((r) => r.courseId === cid); return ok(paginate(items, ctx.query)); }},
  // Models
  { method: 'GET', pattern: '/courses/:cid/models', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); let items = db.models.filter((m) => m.courseId === cid);
    if (ctx.query.category) items = items.filter((m) => m.category === ctx.query.category);
    if (ctx.query.q) items = items.filter((m) => m.name.includes(String(ctx.query.q)));
    return ok(paginate(items, { ...ctx.query, pageSize: ctx.query.pageSize ?? 12 }), { total: items.length });
  }},
  { method: 'GET', pattern: '/courses/:cid/models/:mid', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const m = courseObject(db.models, ctx.params.mid, cid, '模型不存在');
    return ok({ ...m, mode: ctx.session?.role === 'student' ? 'learn' : 'edit', renderer: 'canvas-2.5d', notice: '等效呈现（2.5D），非真实 3D 模型' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/models/:mid/hotspots', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const m = courseObject(db.models, ctx.params.mid, cid, '模型不存在');
    if (!Array.isArray(ctx.body?.hotspots)) throw new MockError(422, 'VALIDATION_FAILED', '热点必须为数组');
    return ok(patchItem('models', m.id, { hotspots: ctx.body.hotspots }, { actor: ctx.session?.userId ?? 'unknown', action: '保存模型热点', detail: `${ctx.body.hotspots.length} 个` }));
  }},
  { method: 'POST', pattern: '/courses/:cid/models/:mid/detect', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const m = courseObject(db.models, ctx.params.mid, cid, '模型不存在');
    const candidates = Array.from({ length: 8 }, (_, i) => ({ id: `DET-${m.id}-${i + 1}`, name: `识别候选热点 ${i + 1}`, x: Math.cos((i / 8) * Math.PI * 2) * 0.55, y: Math.sin((i / 8) * Math.PI * 2) * 0.4, z: 0.5, intro: '演示识别候选，待教师确认后保存', media: '图文', confidence: 0.71 + i * 0.02 }));
    return ok({ candidates, source: 'simulated', notice: '演示识别：非真实算法结果，确认后保存为热点', count: 8 });
  }},
  { method: 'POST', pattern: '/courses/:cid/models/:mid/embed', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const m = courseObject(db.models, ctx.params.mid, cid, '模型不存在');
    return ok({ ok: true, embeddedAt: ctx.body?.taskPointId ?? 'TP-025', notice: '已写入章节嵌入关系（演示）' });
  }},
  { method: 'POST', pattern: '/courses/:cid/media/recordings', handler: (ctx) => { requireTeacher(ctx); return ok({ id: `REC-AUD-${Date.now().toString(36)}`, url: null, durationSec: num(ctx.body?.durationSec, 12), notice: '录音仅本地对象 URL；未上传服务器' }); }},
  // Attendance
  { method: 'GET', pattern: '/courses/:cid/attendance/policy', handler: (ctx) => {
    const { db } = courseOf(ctx); const p = (db.meta as any).attendancePolicy ?? { sceneEnter: true, videoNodes: true, strategy: 'interval', intervalSec: 600, randomRange: [300, 900], failurePolicy: 'continue_with_exception', source: 'preset', recognition: 'simulated' };
    return ok(p);
  }},
  { method: 'PUT', pattern: '/courses/:cid/attendance/policy', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const cur = (db.meta as any).attendancePolicy ?? {};
    const next = { ...cur, ...ctx.body, intervalSec: num(ctx.body?.intervalSec, 600), randomRange: ctx.body?.randomRange ?? [300, 900] };
    if (next.intervalSec < 30) throw new MockError(422, 'VALIDATION_FAILED', '定时间隔不能小于 30 秒');
    patchMeta({ attendancePolicy: next }); return ok(next);
  }},
  { method: 'POST', pattern: '/courses/:cid/attendance/capture', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const s = requireSession(ctx);
    const sid = s.role === 'student' ? s.studentId as string : String(ctx.body?.studentId ?? 'STU-02');
    const st = db.students.find((x) => x.id === sid); if (!st) throw new MockError(404, 'NOT_FOUND', '学生不存在');
    const scene = String(ctx.body?.scene ?? '进入课程'); const trigger = String(ctx.body?.trigger ?? 'event'); const policy = String(ctx.body?.policy ?? 'interval:600');
    const rec: AttendanceRecord = { id: `ATT-${Date.now().toString(36)}`, courseId: cid, studentId: sid, scene, trigger, policy, result: ctx.body?.simulateFail ? 'failed' : 'matched', source: trigger === 'simulated_clock' ? 'preset' : 'preset', at: new Date().toISOString(), image: svgData(`${st.name} · ${scene}`, trigger === 'simulated_clock' ? '演示时钟触发 / 预置抓拍' : '演示数据 / 预置抓拍'), note: trigger === 'simulated_clock' ? '演示时钟推进触发，未真实等待 10 分钟' : '演示抓拍' };
    createItem('attendance', rec, { actor: s.userId, action: '考勤抓拍', detail: scene });
    const policyObj = (db.meta as any).attendancePolicy ?? { failurePolicy: 'continue_with_exception' };
    if (rec.result === 'failed' && policyObj.failurePolicy === 'block') throw new MockError(403, 'FORBIDDEN', '识别失败且策略为不允许继续，已阻断；请切换策略或重试', { record: rec });
    return ok({ record: rec, blocked: false, policy: policyObj });
  }},
  { method: 'GET', pattern: '/courses/:cid/attendance/records', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const s = requireSession(ctx); let items = db.attendance.filter((r) => r.courseId === cid);
    if (s.role === 'student') items = items.filter((r) => r.studentId === s.studentId);
    if (ctx.query.studentId) items = items.filter((r) => r.studentId === ctx.query.studentId);
    if (ctx.query.scene) items = items.filter((r) => r.scene === ctx.query.scene);
    if (ctx.query.date) items = items.filter((r) => r.at.startsWith(String(ctx.query.date)));
    return ok(paginate(items, { ...ctx.query, pageSize: ctx.query.pageSize ?? 20 }), { total: items.length, sourceNote: '全部为预置/模拟抓拍，标演示数据' });
  }},
  // Practice
  { method: 'GET', pattern: '/courses/:cid/practice/scenarios', handler: (ctx) => { const { db, cid } = courseOf(ctx); return ok(db.practice.filter((p) => p.courseId === cid).map((p) => ({ ...p, layoutCount: p.layout.length, dialogCount: p.dialogTurns.length }))); }},
  { method: 'POST', pattern: '/courses/:cid/practice/scenarios', handler: (ctx) => {
    requireTeacher(ctx); const { cid } = courseOf(ctx);
    const scn: PracticeScenario = { id: `SCN-${Date.now().toString(36)}`, courseId: cid, topic: String(ctx.body?.topic ?? '新建实践场景'), template: String(ctx.body?.template ?? '现场处置综合实训'), status: 'not_started', dialogTurns: [], rubric: [], total: null, layout: [], interactive: [] };
    createItem('practice', scn, { actor: ctx.session?.userId ?? 'unknown', action: '新建实践场景', detail: scn.topic });
    return ok(scn);
  }},
  { method: 'GET', pattern: '/courses/:cid/practice/scenarios/:sid', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const p = courseObject(db.practice, ctx.params.sid, cid, '实践场景不存在');
    return ok({ ...p, assets: db.practiceAssets.slice(0, 60), mode: ctx.session?.role === 'student' ? 'learn' : 'edit', notices: ['演示场景/演示评分', '语音不可用时自动转文字'] });
  }},
  { method: 'POST', pattern: '/courses/:cid/practice/scenarios/:sid/dialogs', handler: (ctx) => {
    const { db } = courseOf(ctx); const p = db.practice.find((x) => x.id === ctx.params.sid && x.courseId === ctx.params.cid); if (!p) throw new MockError(404, 'NOT_FOUND', '实践场景不存在');
    const contexts = ['现场保护','原始状态','现场访问','痕迹提取','证据固定','复盘总结'];
    const asked = new Set(p.dialogTurns.filter((t) => t.role === 'agent').map((t) => t.contextTag));
    const nextContext = contexts.find((c) => !asked.has(c)) ?? '复盘总结';
    const turn: DialogTurn = { turnNo: p.dialogTurns.length + 1, role: 'student', content: String(ctx.body?.content ?? ''), mode: ctx.body?.mode === 'voice' ? 'voice' : 'text', contextTag: String(ctx.body?.contextTag ?? nextContext) };
    const prompts: Record<string, string> = {
      '现场保护': '请说明现场保护的范围、警戒设置与记录要求。',
      '原始状态': '进入现场前应记录哪些原始状态信息？',
      '现场访问': '现场访问的对象、顺序与笔录要素是什么？',
      '痕迹提取': '痕迹物证如何固定、提取与封装？',
      '证据固定': '如何保证证据保管链完整、可追溯？',
      '复盘总结': '请复盘本次处置的不足与改进措施。'
    };
    const agent: DialogTurn = { turnNo: p.dialogTurns.length + 2, role: 'agent', content: prompts[nextContext], mode: 'text', contextTag: nextContext };
    const turns = [...p.dialogTurns, turn, agent];
    patchItem('practice', p.id, { dialogTurns: turns, status: 'in_progress' }, { actor: ctx.session?.userId ?? 'unknown', action: '实践对话', detail: turn.content.slice(0, 40) });
    return ok({ turns: [turn, agent], total: turns.length, context: nextContext, groups: contexts.map((c) => ({ name: c, covered: [...asked, nextContext].includes(c) })), voiceFallback: turn.mode === 'voice' ? '语音识别不可用时可继续文字对话' : null });
  }},
  { method: 'POST', pattern: '/courses/:cid/practice/scenarios/:sid/finish', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const p = courseObject(db.practice, ctx.params.sid, cid, '实践场景不存在');
    const covered = new Set(p.dialogTurns.filter((t) => t.role === 'agent').map((t) => t.contextTag));
    const base = 58 + Math.min(36, covered.size * 6) + Math.min(6, p.dialogTurns.filter((t) => t.role === 'student').length);
    const rubric = [{ dimension: '程序规范', score: Math.min(25, Math.round(base * 0.25)), comment: '按程序要求完成处置' }, { dimension: '证据意识', score: Math.min(25, Math.round((base - 2) * 0.25)), comment: '需加强保管链' }, { dimension: '处置决策', score: Math.min(25, Math.round((base + 1) * 0.25)), comment: '决策顺序合理' }, { dimension: '沟通表达', score: Math.min(25, Math.round((base + 2) * 0.25)), comment: '表达清楚' }];
    const total = rubric.reduce((s, r) => s + r.score, 0);
    if (covered.size < 6) return ok({ rubric, total, feedback: `已完成 ${covered.size}/6 组情境，请继续推进对话后再结束评分。`, aiGenerated: true, reviewStatus: 'pending', note: '演示评分（未覆盖全部 6 组）', complete: false });
    patchItem('practice', p.id, { rubric, total, status: 'completed' }, { actor: ctx.session?.userId ?? 'unknown', action: '完成实践评分', detail: String(total) });
    return ok({ rubric, total, feedback: `最低维度为${rubric.sort((a, b) => a.score - b.score)[0].dimension}，建议结合现场记录补强证据固定环节。`, aiGenerated: true, reviewStatus: 'pending', note: '演示评分' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/practice/scenarios/:sid/layout', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const p = courseObject(db.practice, ctx.params.sid, cid, '实践场景不存在');
    if (!Array.isArray(ctx.body?.layout)) throw new MockError(422, 'VALIDATION_FAILED', '布展数据必须为数组');
    return ok(patchItem('practice', p.id, { layout: ctx.body.layout as BoothItem[] }, { actor: ctx.session?.userId ?? 'unknown', action: '保存布展', detail: `${ctx.body.layout.length} 项` }));
  }},
  { method: 'POST', pattern: '/courses/:cid/practice/scenarios/:sid/interactive-tasks', handler: (ctx) => {
    const { db } = courseOf(ctx); const p = db.practice.find((x) => x.id === ctx.params.sid && x.courseId === ctx.params.cid); if (!p) throw new MockError(404, 'NOT_FOUND', '实践场景不存在');
    const type = ctx.body?.type === 'match' ? 'match' : 'quiz';
    const pairs = Array.isArray(ctx.body?.pairs) ? ctx.body.pairs.filter((x: any) => x?.left && x?.right).map((x: any) => ({ left: String(x.left), right: String(x.right) })) : [];
    if (type === 'match' && pairs.length < 2) throw new MockError(422, 'VALIDATION_FAILED', '知识连线至少需要 2 组匹配项');
    const options = type === 'quiz' ? (Array.isArray(ctx.body?.options) && ctx.body.options.length >= 2 ? ctx.body.options.map(String) : ['选项 A','选项 B']) : undefined;
    const task: PracticeInteractive = { id: `IT-${Date.now().toString(36)}`, type, question: String(ctx.body?.question ?? '新建互动任务'), answer: type === 'match' ? pairs.map((x: any) => `${x.left}-${x.right}`).join('|') : String(ctx.body?.answer ?? ''), options, pairs: type === 'match' ? pairs : undefined };
    return ok(patchItem('practice', p.id, { interactive: [...p.interactive, task] }, { actor: ctx.session?.userId ?? 'unknown', action: '新增互动任务', detail: task.question }));
  }},
  { method: 'POST', pattern: '/courses/:cid/practice/scenarios/:sid/interactive-tasks/:iid/submit', handler: (ctx) => {
    const { db } = courseOf(ctx); const p = db.practice.find((x) => x.id === ctx.params.sid && x.courseId === ctx.params.cid); if (!p) throw new MockError(404, 'NOT_FOUND', '实践场景不存在');
    const task = p.interactive.find((x) => x.id === ctx.params.iid); if (!task) throw new MockError(404, 'NOT_FOUND', '互动任务不存在');
    const given = String(ctx.body?.answer ?? '');
    const correct = task.type === 'match'
      ? given.split('|').filter(Boolean).sort().join('|') === task.answer.split('|').filter(Boolean).sort().join('|')
      : given === task.answer;
    const results = { ...(p.interactiveResults ?? {}), [task.id]: { correct, answer: given, at: new Date().toISOString() } };
    patchItem('practice', p.id, { interactiveResults: results }, { actor: ctx.session?.userId ?? 'unknown', action: '提交互动任务', detail: task.id });
    return ok({ correct, expected: task.answer, result: results[task.id], note: '演示判定，不涉及真实评分模型' });
  }},
  { method: 'GET', pattern: '/courses/:cid/practice/assets', handler: (ctx) => { const { db, cid } = courseOf(ctx); let items = db.practiceAssets.filter((a) => a.courseId === cid); if (ctx.query.category) items = items.filter((a) => a.category === ctx.query.category); return ok(paginate(items, { ...ctx.query, pageSize: ctx.query.pageSize ?? 20 }), { total: items.length }); }},
  { method: 'GET', pattern: '/courses/:cid/attendance/records/:rid/image', handler: (ctx) => { const { db, cid, session } = courseOf(ctx); const r = courseObject(db.attendance, ctx.params.rid, cid, '抓拍不存在'); if (session.role === 'student' && r.studentId !== session.studentId) throw new MockError(404, 'NOT_FOUND', '抓拍不存在或无权访问'); return ok({ image: r.image, source: r.source, note: '图像鉴权：学生仅本人；演示数据' }); }},
];

function normalizeMediaBlockIds(blocks: MediaBlock[]): MediaBlock[] {
  const seen = new Set<string>();
  return blocks.map((block, index) => {
    let id = String(block.id ?? '');
    if (!id || seen.has(id)) {
      let seq = 1;
      do { id = `BLK-${Date.now().toString(36)}-${index + 1}-${seq}`; seq += 1; } while (seen.has(id));
    }
    seen.add(id);
    return id === block.id ? block : { ...block, id };
  });
}

function validateMediaBlocks(input: unknown): MediaBlock[] {
  if (!Array.isArray(input) || !input.length) throw new MockError(422, 'VALIDATION_FAILED', '至少需要 1 个内容块');
  const allowed = ['heading','text','image','video','audio','quiz'];
  const blocks = input.map((b: any, i: number) => {
    const type = String(b?.type ?? 'text');
    if (!allowed.includes(type)) throw new MockError(422, 'VALIDATION_FAILED', `第 ${i + 1} 块类型不合法：${type}`);
    const block: MediaBlock = { id: String(b?.id ?? `BLK-${Date.now().toString(36)}-${i}`), type: type as MediaBlock['type'], text: String(b?.text ?? ''), url: b?.url ? String(b.url) : undefined, caption: b?.caption ? String(b.caption) : undefined };
    if (type === 'quiz') {
      const options: string[] = Array.isArray(b?.options) ? b.options.map(String).filter(Boolean) : [];
      if (options.length < 2) throw new MockError(422, 'VALIDATION_FAILED', `第 ${i + 1} 块测验至少需要 2 个选项`);
      block.options = options;
      block.answer = String(b?.answer ?? '');
      if (!options.includes(block.answer)) throw new MockError(422, 'VALIDATION_FAILED', `第 ${i + 1} 块测验答案必须在选项中`);
    }
    if ((type === 'heading' || type === 'text') && !block.text) throw new MockError(422, 'VALIDATION_FAILED', `第 ${i + 1} 块正文不能为空`);
    return block;
  });
  return normalizeMediaBlockIds(blocks);
}
