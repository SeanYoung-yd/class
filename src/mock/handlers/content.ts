import type { Route } from '../router';
import type { KbDocument, AttendanceRecord, BoothItem, DialogTurn, LearningRecord, MediaBlock, MediaDoc, PracticeInteractive, PracticeScenario, VideoAsset, VideoVersion } from '@/types/domain';
import { getDb, patchItem, patchMeta, createItem, createItems, deleteItem } from '../db';
import { ok, courseOf, requireSession, requireTeacher, num, paginate, MockError, courseObject, assertCourse } from './util';
import { validateClip } from '../rules';
import { kbCounts } from '../selectors/roster';
import { requireStudentTask, taskPointGate } from './design';
import { playbackAttendanceEvents, videoAttendanceScenes, videoCaptureEnabled } from '@/domain/attendance';
import type { AttendancePolicy, VideoAttendanceEvent } from '@/domain/attendance';
import { additionalAttendanceExamples, withAttendanceComparisonExample } from '@/data/attendance-examples';
import { formatTeachingDate } from '@/domain/clock';
import { KB_IMPORT_BATCH_LIMIT } from '@/domain/kb';

function attendancePolicy(db: ReturnType<typeof getDb>, cid: string): AttendancePolicy {
  const meta = db.meta as typeof db.meta & { attendancePolicy?: AttendancePolicy; attendancePolicies?: Record<string, AttendancePolicy> };
  return {
    sceneEnter: true, videoNodes: true, strategy: 'interval', intervalSec: 600,
    randomRange: [300, 900], failurePolicy: 'continue_with_exception',
    ...meta.attendancePolicy, ...meta.attendancePolicies?.[cid], recognition: 'manual'
  };
}

function selectedAttendanceStudent(course: ReturnType<typeof courseOf>, studentId: unknown) {
  if (typeof studentId !== 'string' || !studentId) throw new MockError(422, 'VALIDATION_FAILED', '请先选择要登记考勤的学生');
  return courseObject(course.db.students, studentId, course.cid, '学生不存在').id;
}

function isAttendanceImage(image: unknown): image is string {
  return typeof image === 'string' && image.length <= 900_000 && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image);
}

function recordCapture(
  ctx: Parameters<typeof courseOf>[0],
  course: ReturnType<typeof courseOf>,
  sid: string,
  scene: string,
  trigger: string,
  policy: string,
  taskPointId?: string
) {
  const { db, cid, session } = course;
  const rawImage = ctx.body?.image;
  const image = isAttendanceImage(rawImage) ? rawImage : '';
  const uploaded = session.role !== 'student' && ctx.body?.source === 'upload';
  const source: AttendanceRecord['source'] = !image ? 'manual' : uploaded ? 'upload' : 'camera';
  const configuration = attendancePolicy(db, cid);
  const blocked = !image && session.role === 'student' && configuration.failurePolicy === 'block';
  const record: AttendanceRecord = {
    id: 'ATT-' + crypto.randomUUID(), courseId: cid, studentId: sid, scene, trigger, policy, taskPointId,
    result: !image && session.role === 'student' ? 'failed' : 'unverified', source, at: new Date().toISOString(), image,
    note: source === 'camera' ? '摄像头抓拍，待教师复核' : source === 'upload' ? '本地上传照片' : taskPointId ? '未采集画面，已记录' : '教师人工登记'
  };
  createItem('attendance', record, { actor: session.userId, action: '考勤记录', detail: scene });
  return ok({ record, blocked, policy: configuration });
}

let contentSequence = 0;
function uniqueContentId() { return `${Date.now().toString(36)}-${++contentSequence}`; }
function fingerprint(text: string) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function readableKbDocument(doc: KbDocument, role: string) {
  return !doc.sourceLiteratureId || role === 'teacher' || role === 'maintenance';
}
function allowsResource(ctx: Parameters<typeof courseOf>[0], id: string) {
  const { db, cid, session } = courseOf(ctx);
  if (session.role !== 'student') return true;
  const stored = db.meta.resourceMetadata as Record<string, Record<string, { classIds: string[] }>> | undefined;
  const rules = stored?.[cid]?.[id]?.classIds ?? [];
  const student = db.students.find((s) => s.id === session.studentId);
  return !rules.length || !!student && rules.includes(student.classId);
}
function requireResource(ctx: Parameters<typeof courseOf>[0], id: string) {
  if (!allowsResource(ctx, id)) throw new MockError(403, 'FORBIDDEN', '该资源暂未向所在班级开放');
}

function videoRevision(asset: VideoAsset, body: any) {
  const duration = num(body?.durationSec, asset.durationSec); if (!Number.isFinite(duration) || duration <= 0) throw new MockError(422, 'VALIDATION_FAILED', '新视频时长必须大于 0');
  const measured = body?.measured && Number(body.measured.width) > 0 ? { durationSec: Number(body.measured.durationSec ?? duration), width: Number(body.measured.width), height: Number(body.measured.height), bitrateKbps: Number(body.measured.bitrateKbps ?? 0), measuredAt: new Date().toISOString() } : null;
  const file = body?.file ? { name: String(body.file.name ?? '本地视频'), mime: String(body.file.mime ?? 'video/mp4'), size: Number(body.file.size ?? 0), storageKey: String(body.file.storageKey ?? ''), sha256: body.file.sha256 ? String(body.file.sha256) : null } : null;
  const version: VideoVersion = { id: `VV-${uniqueContentId()}`, assetId: asset.id, versionNo: asset.versions.length + 1, name: String(body?.name ?? `替换版本 ${asset.versions.length + 1}`), durationSec: duration, createdAt: new Date().toISOString(), isCurrent: true };
  const versions = asset.versions.map((v) => ({ ...v, isCurrent: false })).concat(version);
  return { versions, version, duration, file, measured };
}

function videoSpec(asset: VideoAsset) {
  return {
    assetId: asset.id,
    name: asset.name,
    declared: { ...asset.declared, durationSec: asset.durationSec },
    measured: asset.measured,
    verifyStatus: asset.verifyStatus,
    specValid: asset.specValid,
    specValidReason: asset.specValidReason
  };
}

type PracticeAttempt = Pick<PracticeScenario, 'dialogTurns' | 'rubric' | 'total' | 'status' | 'layout' | 'interactiveResults'>;

function visiblePractice(db: ReturnType<typeof getDb>, scenario: PracticeScenario, studentId: string | null) {
  if (!studentId) return scenario;
  const attempts = db.meta.practiceAttempts as Record<string, Partial<PracticeAttempt>> | undefined;
  return {
    ...scenario, dialogTurns: [], rubric: [], total: null, status: 'not_started', interactiveResults: {},
    ...attempts?.[`${scenario.id}/${studentId}`]
  };
}

function savePractice(db: ReturnType<typeof getDb>, scenario: PracticeScenario, studentId: string | null, patch: Partial<PracticeAttempt>) {
  if (!studentId) return patchItem('practice', scenario.id, patch);
  const key = `${scenario.id}/${studentId}`;
  const attempts = (db.meta.practiceAttempts as Record<string, Partial<PracticeAttempt>> | undefined) ?? {};
  patchMeta({ practiceAttempts: { ...attempts, [key]: { ...attempts[key], ...patch } } });
  return visiblePractice(db, scenario, studentId);
}

export const contentRoutes: Route[] = [
  // Knowledge base
  { method: 'GET', pattern: '/courses/:cid/kb/sync/status', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx); const docs = db.documents.filter((d) => d.courseId === cid && readableKbDocument(d, session.role));
    const counts = kbCounts(docs);
    const sync = db.meta.kbSync ?? { lastSyncAt: null, mode: 'initial', version: 1, appliedBatches: 0 };
    return ok({ status: sync.lastSyncAt || docs.length ? 'synced' : 'idle', lastSyncAt: sync.lastSyncAt ?? (docs.length ? db.meta.teachingNow : null), mode: sync.mode, version: sync.version, appliedBatches: sync.appliedBatches, ...counts });
  }},
  { method: 'POST', pattern: '/courses/:cid/kb/sync', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const mode = ctx.body?.mode === 'incremental' ? 'incremental' : 'full';
    const docs = db.documents.filter((d) => d.courseId === cid);
    const before = kbCounts(docs);
    const sync = db.meta.kbSync ?? { lastSyncAt: null, mode: 'initial', version: 1, appliedBatches: 0 };
    if (mode === 'incremental' && sync.appliedBatches > 0) {
      return ok({ mode, before, after: before, addedChunks: [], added: 0, updated: 0, idempotent: true, lastSyncAt: sync.lastSyncAt, message: '本次没有新的知识切片，数据保持不变' });
    }
    const addedChunks: { documentId: string; chunkId: string; title: string; pageStart: number; pageEnd: number }[] = [];
    if (mode === 'incremental') {
      for (const batch of db.meta.kbIncrementalQueue ?? []) {
        const doc = docs.find((d) => d.id === batch.documentId);
        if (!doc) continue;
        const existingHashes = new Set(doc.chunks.map((c) => c.contentHash));
        const chunks = batch.chunks.filter((c) => !existingHashes.has(c.contentHash));
        const nextChunks = [...doc.chunks, ...chunks.map((c, i) => ({ ...c, orderNo: doc.chunks.length + i + 1 }))];
        patchItem('documents', doc.id, { chunks: nextChunks }, { actor: ctx.session?.userId ?? 'unknown', action: '增量同步', detail: `${chunks.length} 个切片` });
        chunks.forEach((c) => addedChunks.push({ documentId: doc.id, chunkId: c.id, title: c.title, pageStart: c.pageStart, pageEnd: c.pageEnd }));
      }
      patchMeta({ kbSync: { lastSyncAt: db.meta.teachingNow, mode, version: sync.version + 1, appliedBatches: sync.appliedBatches + 1 }, kbIncrementalQueue: [] });
    } else {
      // 全量同步按内容哈希重建索引，不删除增量切片；重复调用结果一致。
      for (const doc of docs) {
        const seen = new Set<string>();
        const chunks = doc.chunks.filter((c) => { if (seen.has(c.contentHash)) return false; seen.add(c.contentHash); return true; }).map((c, i) => ({ ...c, orderNo: i + 1 }));
        patchItem('documents', doc.id, { chunks }, { actor: ctx.session?.userId ?? 'unknown', action: '全量同步', detail: doc.id });
      }
      patchMeta({ kbSync: { lastSyncAt: db.meta.teachingNow, mode: 'full', version: sync.version + 1, appliedBatches: sync.appliedBatches } });
    }
    const afterDocs = getDb().documents.filter((d) => d.courseId === cid);
    const after = kbCounts(afterDocs);
    return ok({ mode, before, after, addedChunks, added: addedChunks.length, updated: 0, idempotent: false, lastSyncAt: getDb().meta.teachingNow, message: mode === 'incremental' ? `增量同步完成，新增 ${addedChunks.length} 个知识切片` : '全量同步完成，切片已按内容去重' });
  }},
  { method: 'GET', pattern: '/courses/:cid/kb/documents', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const docs = db.documents.filter((d) => d.courseId === cid && readableKbDocument(d, session.role)).map((d) => ({ ...d, chunks: undefined, chunkCount: d.chunks.length, charCount: d.chunks.reduce((s, c) => s + Array.from(c.content).length, 0) }));
    return ok(docs);
  }},
  { method: 'POST', pattern: '/courses/:cid/kb/documents/import', handler: (ctx) => {
    requireTeacher(ctx); const { cid } = courseOf(ctx);
    const files = (ctx.body?.files ?? []) as any[];
    if (!files.length) throw new MockError(422, 'VALIDATION_FAILED', '请选择要导入的文档');
    if (files.length > KB_IMPORT_BATCH_LIMIT) throw new MockError(422, 'VALIDATION_FAILED', `单次最多导入 ${KB_IMPORT_BATCH_LIMIT} 本，请分批上传`);
    const imported = files.map((file) => {
      const content = String(file.content ?? '').trim();
      if (!content) throw new MockError(422, 'VALIDATION_FAILED', `《${String(file.name ?? '文档')}》没有可识别文字，请上传含正文的 TXT 或 DOCX 文件`);
      if (Number(file.size) > 20 * 1024 * 1024) throw new MockError(422, 'VALIDATION_FAILED', '文档不能超过 20MB');
      if (!/\.(txt|docx)$/i.test(String(file.name ?? ''))) throw new MockError(422, 'VALIDATION_FAILED', '请选择 TXT 或 DOCX 文档');
      if (content.length > 150000) throw new MockError(422, 'VALIDATION_FAILED', '正文超过 15 万字，请拆为多份文档');
      return { file, content };
    });
    const documents = imported.map(({ file, content }) => {
      const id = `DOC-${uniqueContentId()}`;
      const parts = content.match(/[\s\S]{1,600}/g) ?? [];
      const doc: KbDocument = { id, courseId: cid, name: String(file.name), type: /\.docx$/i.test(file.name) ? 'DOCX' : 'TXT', pageCount: Math.max(1, Math.ceil(content.length / 1800)), status: 'parsed', importedAt: getDb().meta.teachingNow, chunks: parts.map((text, index) => ({ id: `${id}-C${index + 1}`, documentId: id, title: `${String(file.name).replace(/\.[^.]+$/, '')} · 第 ${index + 1} 段`, content: text, pageStart: Math.floor(index / 3) + 1, pageEnd: Math.floor(index / 3) + 1, contentHash: fingerprint(text), orderNo: index + 1 })) };
      createItem('documents', { ...doc, libraryId: String(file.libraryId ?? 'course'), creator: ctx.session?.name ?? '教师' }, { actor: ctx.session?.userId ?? 'unknown', action: '导入文档', detail: doc.name });
      return doc;
    });
    return ok({ document: documents[0], documents, imported: documents.length });
  }},
  { method: 'POST', pattern: '/courses/:cid/kb/documents/import-literatures', handler: (ctx) => {
    const teacher = requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const ids = ctx.body?.literatureIds;
    if (!Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== 'string' || !id.trim())) {
      throw new MockError(422, 'VALIDATION_FAILED', '请选择要导入的文献');
    }
    if (ids.length > KB_IMPORT_BATCH_LIMIT) {
      throw new MockError(422, 'VALIDATION_FAILED', `单次最多导入 ${KB_IMPORT_BATCH_LIMIT} 本，请分批选择`);
    }
    const libraryId = ctx.body?.libraryId ?? 'course';
    const libraries = (db.meta.kbLibraries ?? []) as { id: string; courseId: string }[];
    if (libraryId !== 'course' && !libraries.some((library) => library.id === libraryId && library.courseId === cid)) {
      throw new MockError(404, 'NOT_FOUND', '目标知识库不存在，请重新选择');
    }
    const sourceIds = new Set<string>(ids);
    const sources = [...sourceIds].map((id) => courseObject(db.literatures, id, cid, '所选文献不存在或不属于本课程'));
    const alreadyImported = new Set(db.documents
      .filter((doc) => doc.courseId === cid && (doc.libraryId ?? 'course') === libraryId)
      .map((doc) => doc.sourceLiteratureId));
    const documents = sources.filter((source) => !alreadyImported.has(source.id)).map((source): KbDocument => {
      const id = `DOC-${uniqueContentId()}`;
      const chunks = source.pages.flatMap((page) => {
        const text = page.paragraphs.join('\n\n');
        return text.trim() ? (text.match(/[\s\S]{1,600}/gu) ?? []).map((content) => ({
          title: page.title, pageStart: page.pageNo, pageEnd: page.pageNo, content, contentHash: fingerprint(content)
        })) : [];
      });
      if (!chunks.length) throw new MockError(422, 'VALIDATION_FAILED', `《${source.title}》没有可导入的正文`);
      return {
        id, courseId: cid, libraryId, sourceLiteratureId: source.id, creator: teacher.name,
        name: source.title, type: '文献', pageCount: source.pageCount, status: 'parsed', importedAt: db.meta.teachingNow,
        chunks: chunks.map((chunk, index) => ({ ...chunk, id: `${id}-C${index + 1}`, documentId: id, orderNo: index + 1 }))
      };
    });
    if (documents.length) {
      createItems('documents', documents, { actor: teacher.userId, action: '文献库批量导入', detail: `导入 ${documents.length} 本` });
    }
    return ok({ documents: documents.map(({ id, name }) => ({ id, name })), imported: documents.length, skipped: sources.length - documents.length });
  }},
  { method: 'GET', pattern: '/courses/:cid/kb/documents/:did', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx); const d = courseObject(db.documents, ctx.params.did, cid, '文档不存在');
    if (!readableKbDocument(d, session.role)) throw new MockError(404, 'NOT_FOUND', '文档不存在');
    return ok({ ...d, charCount: d.chunks.reduce((s, c) => s + Array.from(c.content).length, 0), qa: db.qaPairs.filter((q) => q.citations.some((citation) => citation.documentId === d.id && d.chunks.some((chunk) => chunk.id === citation.chunkId))) });
  }},
  { method: 'PUT', pattern: '/courses/:cid/kb/chunks/:chid', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const owner = db.documents.find((d) => d.courseId === cid && d.chunks.some((c) => c.id === ctx.params.chid));
    if (!owner) throw new MockError(404, 'NOT_FOUND', '切片不存在');
    const chunk = owner.chunks.find((c) => c.id === ctx.params.chid)!;
    const title = String(ctx.body?.title ?? chunk.title).trim();
    const content = String(ctx.body?.content ?? chunk.content).trim();
    if (!title || !content) throw new MockError(422, 'VALIDATION_FAILED', '切片标题与正文不能为空');
    const next = { ...chunk, title, content, contentHash: fingerprint(content) };
    const chunks = owner.chunks.map((c) => c.id === chunk.id ? next : c);
    patchItem('documents', owner.id, { chunks }, { actor: ctx.session?.userId ?? 'unknown', action: '编辑切片', detail: chunk.id });
    return ok(next);
  }},
  { method: 'DELETE', pattern: '/courses/:cid/kb/chunks/:chid', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const owner = db.documents.find((d) => d.courseId === cid && d.chunks.some((c) => c.id === ctx.params.chid));
    if (!owner) throw new MockError(404, 'NOT_FOUND', '切片不存在');
    const chunks = owner.chunks.filter((c) => c.id !== ctx.params.chid);
    patchItem('documents', owner.id, { chunks }, { actor: ctx.session?.userId ?? 'unknown', action: '删除切片', detail: ctx.params.chid });
    return ok({ ok: true, remaining: chunks.length, note: '引用该切片的问答将标记来源已删除' });
  }},
  { method: 'POST', pattern: '/courses/:cid/kb/ask', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx); const question = String(ctx.body?.question ?? '').trim();
    if (!question) throw new MockError(422, 'VALIDATION_FAILED', '请输入问题');
    const settings = (db.meta.kbSettings as Record<string, { topK: number; minScore: number }> | undefined)?.[cid] ?? { topK: 5, minScore: 0 };
    const terms = question.replace(/[？?，。！!\s]/g, '').match(/.{1,2}/g) ?? [];
    const matches = db.documents.filter((d) => d.courseId === cid && readableKbDocument(d, session.role)).flatMap((d) => d.chunks.map((c) => ({ d, c, score: terms.filter((term) => (c.content + c.title + d.name).includes(term)).length / Math.max(1, terms.length) }))).filter((m) => m.score > 0 && m.score >= settings.minScore).sort((a, b) => b.score - a.score).slice(0, settings.topK);
    if (!matches.length) return ok({ id: `QA-${Date.now()}`, question, answer: '未在知识库中找到依据。', citations: [], aiGenerated: true, source: 'cached', reviewStatus: 'pending', mode: 'no_evidence' });
    const citations = matches.map(({ d, c }) => ({ chunkId: c.id, documentId: d.id, documentName: d.name, page: c.pageStart }));
    return ok({ id: `QA-${Date.now()}`, question, answer: `根据《${matches[0].d.name}》第 ${matches[0].c.pageStart} 页，${matches[0].c.content.slice(0, 120)}……本回答基于课程知识库检索生成，需责任教师审核后发布。`, citations, aiGenerated: true, source: 'cached', reviewStatus: 'pending', mode: 'retrieval', latencyMs: 620 });
  }},
  { method: 'GET', pattern: '/courses/:cid/kb/public', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); let items = db.publicItems;
    if (ctx.query.subject) items = items.filter((x) => x.subject === ctx.query.subject);
    if (ctx.query.major) items = items.filter((x) => x.major === ctx.query.major);
    if (ctx.query.sourceType) items = items.filter((x) => x.sourceType === ctx.query.sourceType);
    if (ctx.query.q) items = items.filter((x) => x.title.includes(String(ctx.query.q)));
    if (ctx.query.subscribed === true || ctx.query.subscribed === 'true') items = items.filter((x) => x.subscribed);
    const page = paginate(items, { ...ctx.query, pageSize: ctx.query.pageSize ?? 10 });
    return ok({ ...page, subscriptionCount: db.publicItems.filter((x) => x.subscribed).length, units: items.filter((x) => x.sourceType === '单位库').length, public: items.filter((x) => x.sourceType === '公共库').length });
  }},
  { method: 'POST', pattern: '/courses/:cid/kb/public/:pid/subscribe', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const item = db.publicItems.find((x) => x.id === ctx.params.pid); if (!item) throw new MockError(404, 'NOT_FOUND', '资源不存在');
    return ok(patchItem('publicItems', item.id, { subscribed: true }, { actor: ctx.session?.userId ?? 'unknown', action: '订阅公共库', detail: item.title }));
  }},
  { method: 'DELETE', pattern: '/courses/:cid/kb/public/:pid/subscribe', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx); const item = db.publicItems.find((x) => x.id === ctx.params.pid); if (!item) throw new MockError(404, 'NOT_FOUND', '资源不存在');
    return ok(patchItem('publicItems', item.id, { subscribed: false }, { actor: ctx.session?.userId ?? 'unknown', action: '取消订阅', detail: item.title }));
  }},
  { method: 'GET', pattern: '/courses/:cid/kb/manage', handler: (ctx) => {
    const { db, cid } = courseOf(ctx);
    return ok({ libraries: ((db.meta.kbLibraries as any[]) ?? []).filter((x) => x.courseId === cid), settings: (db.meta.kbSettings as any)?.[cid] ?? { topK: 5, minScore: 0 } });
  }},
  { method: 'PUT', pattern: '/courses/:cid/kb/manage', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const topK = Number(ctx.body?.settings?.topK ?? 5); const minScore = Number(ctx.body?.settings?.minScore ?? 0);
    if (!Number.isInteger(topK) || topK < 1 || topK > 20 || !Number.isFinite(minScore) || minScore < 0 || minScore > 1) throw new MockError(422, 'VALIDATION_FAILED', '召回数量须为 1 至 20，相关度须为 0 至 1');
    patchMeta({ kbSettings: { ...(db.meta.kbSettings as object ?? {}), [cid]: { topK, minScore } } });
    return ok({ saved: true });
  }},
  { method: 'POST', pattern: '/courses/:cid/kb/libraries', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const name = String(ctx.body?.name ?? '').trim();
    if (!name) throw new MockError(422, 'VALIDATION_FAILED', '请输入知识库名称');
    const libraries = (db.meta.kbLibraries as any[]) ?? [];
    const library = { id: uniqueContentId(), courseId: cid, name, creator: ctx.session?.name, createdAt: db.meta.teachingNow };
    patchMeta({ kbLibraries: [...libraries, library] }); return ok(library);
  }},
  { method: 'DELETE', pattern: '/courses/:cid/kb/libraries/:id', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    if (db.documents.some((d: any) => d.courseId === cid && d.libraryId === ctx.params.id)) throw new MockError(422, 'VALIDATION_FAILED', '请先移除知识库内的文档再删除');
    patchMeta({ kbLibraries: ((db.meta.kbLibraries as any[]) ?? []).filter((x) => x.courseId !== cid || x.id !== ctx.params.id) }); return ok({ deleted: true });
  }},
  { method: 'POST', pattern: '/courses/:cid/kb/documents/:did/merge', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const doc = courseObject(db.documents, ctx.params.did, cid, '文档不存在');
    const ids = new Set<string>(ctx.body?.chunkIds ?? []); const chosen = doc.chunks.filter((c) => ids.has(c.id));
    if (chosen.length < 2 || chosen.length !== ids.size) throw new MockError(422, 'VALIDATION_FAILED', '请至少选择两个有效切片');
    const first = chosen[0]; const content = chosen.map((c) => c.content).join('\n');
    const merged = { ...first, content, contentHash: fingerprint(content), pageStart: Math.min(...chosen.map((c) => c.pageStart)), pageEnd: Math.max(...chosen.map((c) => c.pageEnd)) };
    patchItem('documents', doc.id, { chunks: doc.chunks.filter((c) => !ids.has(c.id) || c.id === first.id).map((c) => c.id === first.id ? merged : c) });
    return ok({ merged });
  }},
  { method: 'DELETE', pattern: '/courses/:cid/kb/documents/:did', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const doc = courseObject(db.documents, ctx.params.did, cid, '文档不存在'); deleteItem('documents', doc.id); return ok({ deleted: true });
  }},
  { method: 'GET', pattern: '/courses/:cid/resource-metadata', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); return ok({ metadata: (db.meta.resourceMetadata as any)?.[cid] ?? {}, knowledgePoints: db.kps.filter((k) => k.courseId === cid), classes: [...new Set(db.students.filter((s) => s.courseId === cid).map((s) => s.classId))] });
  }},
  { method: 'PUT', pattern: '/courses/:cid/resource-metadata', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const all = (db.meta.resourceMetadata as any) ?? {};
    const id = String(ctx.body?.resourceId ?? '');
    const knowledgePointIds = ctx.body?.knowledgePointIds ?? [];
    const classIds = ctx.body?.classIds ?? [];
    const allowedClasses = new Set(db.students.filter((s) => s.courseId === cid).map((s) => s.classId));
    const allowedKps = new Set(db.kps.filter((kp) => kp.courseId === cid).map((kp) => kp.id));
    if (!id || !Array.isArray(knowledgePointIds) || !Array.isArray(classIds) || knowledgePointIds.some((kpId) => !allowedKps.has(kpId)) || classIds.some((classId) => !allowedClasses.has(classId))) throw new MockError(422, 'VALIDATION_FAILED', '请选择本课程的资源、知识点和班级');
    patchMeta({ resourceMetadata: { ...all, [cid]: { ...(all[cid] ?? {}), [id]: { knowledgePointIds: [...new Set(knowledgePointIds)], classIds: [...new Set(classIds)] } } } });
    return ok({ saved: true });
  }},
  // Media
  { method: 'GET', pattern: '/courses/:cid/decks', handler: (ctx) => { const { db, cid } = courseOf(ctx); return ok(db.decks.filter((d) => d.courseId === cid && allowsResource(ctx, d.id)).map((d) => ({ ...d, pages: undefined, pageCount: d.pages.length }))); }},
  { method: 'GET', pattern: '/courses/:cid/decks/:did', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const d = courseObject(db.decks, ctx.params.did, cid, '幻灯片不存在');
    requireResource(ctx, d.id);
    return ok({ ...d, pages: ctx.session?.role === 'student' ? d.pages.map((p) => p.pageNo < d.startPage || p.pageNo > d.endPage ? { pageNo: p.pageNo, title: '该页暂未开放', body: [], imageHint: '' } : p) : d.pages, range: [d.startPage, d.endPage], mode: ctx.session?.role === 'student' ? 'learn' : 'edit' });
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
    requireResource(ctx, d.id); requireResource(ctx, `${d.id}-QUIZ`);
    if (s.role === 'student' && !d.pages.some((page) => page.quizId && page.pageNo >= d.startPage && page.pageNo <= d.endPage)) throw new MockError(403, 'FORBIDDEN', '该测验当前不可作答');
    const rec: LearningRecord = { id: `REC-QUIZ-${Date.now().toString(36)}`, courseId: ctx.params.cid, studentId: s.studentId ?? 'teacher-preview', taskPointId: 'DECK-QUIZ', event: 'quiz_submitted', at: new Date().toISOString(), positionSec: null, videoVersionId: null, source: 'deck_quiz' };
    createItem('records', rec, { actor: s.userId, action: '章节测验作答', detail: d.id });
    return ok({ ok: true, correct: ctx.body?.answer === 'A', answer: ctx.body?.answer ?? '', recordId: rec.id, note: '章节测验已关联作答记录' });
  }},
  // 真实 PPTX 课件：客户端解析后提交逐页结构，原文件由浏览器本地保存
  { method: 'GET', pattern: '/courses/:cid/pptx-decks', handler: (ctx) => {
    const { db, cid } = courseOf(ctx);
    return ok(db.pptxDecks.filter((d) => d.courseId === cid && allowsResource(ctx, d.id)).map((d) => ({ ...d, slides: undefined, pageCount: d.slides.length })));
  }},
  { method: 'POST', pattern: '/courses/:cid/pptx-decks', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const name = String(ctx.body?.name ?? '').trim();
    const slides = Array.isArray(ctx.body?.slides) ? ctx.body.slides : [];
    if (!name) throw new MockError(422, 'VALIDATION_FAILED', '课件名称不能为空');
    if (!slides.length) throw new MockError(422, 'VALIDATION_FAILED', '课件没有可显示的页面，请检查文件是否完整');
    if (slides.length > 100) throw new MockError(422, 'VALIDATION_FAILED', '单个课件最多 100 页，请拆分后上传');
    const deck = { id: `PPTX-${uniqueContentId()}`, courseId: cid, name, source: 'pptx' as const, pageCount: slides.length, slides, uploadedAt: db.meta.teachingNow, limitations: ctx.body?.limitations ?? [], sourceKey: String(ctx.body?.sourceKey ?? '') };
    createItem('pptxDecks', deck, { actor: ctx.session?.userId ?? 'unknown', action: '上传课件', detail: `${name}（${slides.length} 页）` });
    return ok({ deck, pageCount: slides.length });
  }},
  { method: 'GET', pattern: '/courses/:cid/pptx-decks/:id', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const deck = courseObject(db.pptxDecks, ctx.params.id, cid, '课件不存在');
    requireResource(ctx, deck.id);
    return ok({ ...deck, mode: ctx.session?.role === 'student' ? 'learn' : 'edit' });
  }},
  { method: 'GET', pattern: '/courses/:cid/media-docs', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); return ok(db.mediaDocs.filter((d) => d.courseId === cid && allowsResource(ctx, d.id) && (ctx.session?.role !== 'student' || d.status === 'published')));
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
    requireResource(ctx, d.id);
    if (ctx.session?.role === 'student' && d.status !== 'published') throw new MockError(403, 'FORBIDDEN', '该内容尚未发布');
    return ok({ ...d, blocks: normalizeMediaBlockIds(d.blocks.filter((block) => allowsResource(ctx, block.id))), mode: ctx.session?.role === 'student' ? 'learn' : 'edit' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/media-docs/:mdid', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const d = db.mediaDocs.find((x) => x.id === ctx.params.mdid && x.courseId === cid); if (!d) throw new MockError(404, 'NOT_FOUND', '富媒体内容不存在');
    const blocks = validateMediaBlocks(ctx.body?.blocks ?? d.blocks);
    const next = patchItem('mediaDocs', d.id, { name: String(ctx.body?.name ?? d.name).trim() || d.name, blocks, status: ctx.body?.status === 'published' || ctx.body?.status === 'draft' ? ctx.body.status : d.status, updatedAt: new Date().toISOString() }, { actor: ctx.session?.userId ?? 'unknown', action: '保存富媒体内容', detail: `${blocks.length} 块` });
    return ok(next);
  }},
  { method: 'GET', pattern: '/courses/:cid/media/video-assets', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); return ok(db.videoAssets.filter((a) => a.courseId === cid && !a.declared.isMicrocourse));
  }},
  { method: 'POST', pattern: '/courses/:cid/media/microcourses/:id/replace', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const asset = courseObject(db.videoAssets.filter((a) => a.declared.isMicrocourse), ctx.params.id, cid, '微课不存在');
    const { versions, version, duration, file, measured } = videoRevision(asset, ctx.body);
    const next = patchItem('videoAssets', asset.id, { versions, currentVersionId: version.id, durationSec: duration, startSec: 0, endSec: duration, file, measured, verifyStatus: measured ? 'partial' : 'not_run', specValid: false, subtitles: null }, { actor: ctx.session?.userId ?? 'unknown', action: '保存微课视频', detail: asset.name });
    return ok({ asset: next });
  }},
  { method: 'GET', pattern: '/courses/:cid/media/microcourses', handler: (ctx) => {
    const { db, cid } = courseOf(ctx);
    const kpId = String(ctx.query.kp ?? '').trim();
    const point = kpId ? courseObject(db.kps, kpId, cid, '知识点不存在') : null;
    if (point && !allowsResource(ctx, `kp:${point.id}`)) throw new MockError(404, 'NOT_FOUND', '知识点不存在');
    const assets = db.videoAssets.filter((asset) => asset.courseId === cid && asset.declared.isMicrocourse &&
      (!point || point.resourceIds.includes(asset.id)) && allowsResource(ctx, asset.id));
    return ok({ items: assets.map((asset) => ({ ...asset, spec: videoSpec(asset) })), knowledgePoint: point && { id: point.id, name: point.name }, target: { range: '5–15 分钟' }, enabled: db.meta.microcourseEnabled });
  }},
  { method: 'GET', pattern: '/courses/:cid/media/:id/spec', handler: (ctx) => {
    const { db, cid } = courseOf(ctx);
    const asset = db.videoAssets.find((a) => a.courseId === cid && (a.id === ctx.params.id || a.taskPointId === ctx.params.id));
    if (!asset) throw new MockError(404, 'NOT_FOUND', '规格不存在');
    requireResource(ctx, asset.taskPointId || asset.id);
    return ok({ ...videoSpec(asset), badge: asset.specValid ? '检测通过' : '待检测' });
  }},
  { method: 'GET', pattern: '/courses/:cid/video/:tpid', handler: (ctx) => {
    const { db, cid } = courseOf(ctx); const asset = assertCourse(db.videoAssets.find((a) => a.taskPointId === ctx.params.tpid), cid, '视频任务点不存在');
    const tp = courseObject(db.taskPoints, ctx.params.tpid, cid, '任务点不存在');
    requireResource(ctx, tp.id);
    const records = db.records.filter((r) => r.taskPointId === ctx.params.tpid && (ctx.session?.role !== 'student' || r.studentId === ctx.session.studentId));
    const scores = db.scores.filter((s) => s.taskPointId === ctx.params.tpid && (ctx.session?.role !== 'student' || s.studentId === ctx.session.studentId));
    return ok({ asset, taskPoint: tp, records, scores, recordCount: records.length, scoreCount: scores.length, spec: videoSpec(asset), mode: ctx.session?.role === 'student' ? 'learn' : 'edit' });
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
    const { versions, version, duration, file, measured } = videoRevision(asset, ctx.body);
    const recordsBefore = db.records.filter((r) => r.taskPointId === asset.taskPointId).length;
    const scoresBefore = db.scores.filter((s) => s.taskPointId === asset.taskPointId).length;
    const scoreValues = db.scores.filter((s) => s.taskPointId === asset.taskPointId).map((s) => s.score);
    const next = patchItem('videoAssets', asset.id, { versions, currentVersionId: version.id, durationSec: duration, startSec: 0, endSec: duration, name: version.name, file, measured, subtitles: ctx.body?.subtitles ?? null, verifyStatus: measured ? 'partial' : 'not_run', specValid: false, specValidReason: measured ? '已读取文件元数据；编码与帧率由内容方核验' : '等待内容方提供授权视频文件' }, { actor: ctx.session?.userId ?? 'unknown', action: '替换视频', detail: version.name });
    patchItem('taskPoints', asset.taskPointId, { durationSec: duration, effectiveDurationSec: duration });
    return ok({ asset: next, invariants: { learningRecordCount: recordsBefore, scoreCount: scoresBefore, scoresUnchanged: true, before: { recordCount: recordsBefore, scoreCount: scoresBefore, scoreValues }, after: { recordCount: db.records.filter((r) => r.taskPointId === asset.taskPointId).length, scoreCount: db.scores.filter((s) => s.taskPointId === asset.taskPointId).length, scoreValues } }, message: '替换不影响历史学习记录与成绩' });
  }},
  { method: 'GET', pattern: '/courses/:cid/video/:tpid/history', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const asset = assertCourse(db.videoAssets.find((a) => a.taskPointId === ctx.params.tpid), cid, '视频任务点不存在');
    requireResource(ctx, asset.taskPointId);
    return ok({ versions: asset.versions, records: db.records.filter((r) => r.courseId === cid && r.taskPointId === asset.taskPointId && (session.role !== 'student' || r.studentId === session.studentId)) });
  }},
  { method: 'GET', pattern: '/courses/:cid/video/:tpid/records', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const asset = assertCourse(db.videoAssets.find((a) => a.taskPointId === ctx.params.tpid), cid, '视频任务点不存在');
    requireResource(ctx, asset.taskPointId);
    const records = db.records.filter((r) => r.courseId === cid && r.taskPointId === asset.taskPointId && (session.role !== 'student' || r.studentId === session.studentId));
    const scores = db.scores.filter((s) => s.courseId === cid && s.taskPointId === asset.taskPointId && (session.role !== 'student' || s.studentId === session.studentId));
    return ok({ items: records, total: records.length, scores });
  }},
  { method: 'GET', pattern: '/courses/:cid/records', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    return ok(paginate(db.records.filter((r) => r.courseId === cid && (session.role !== 'student' || r.studentId === session.studentId)), ctx.query));
  }},
  // Models
  { method: 'POST', pattern: '/courses/:cid/media/recordings', handler: (ctx) => { requireTeacher(ctx); return ok({ id: `REC-AUD-${Date.now().toString(36)}`, url: null, durationSec: num(ctx.body?.durationSec, 12), notice: '录音仅本地对象 URL；未上传服务器' }); }},
  // Attendance
  { method: 'GET', pattern: '/courses/:cid/attendance/policy', handler: (ctx) => {
    const { db, cid } = courseOf(ctx);
    return ok(attendancePolicy(db, cid));
  }},
  { method: 'PUT', pattern: '/courses/:cid/attendance/policy', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const current = attendancePolicy(db, cid);
    const { sceneEnter, videoNodes, playbackEvents, strategy, intervalSec, randomRange, failurePolicy } = { ...current, ...ctx.body };
    if (typeof sceneEnter !== 'boolean' || typeof videoNodes !== 'boolean' ||
      !['interval', 'random'].includes(strategy) || !['continue_with_exception', 'block'].includes(failurePolicy)) {
      throw new MockError(422, 'VALIDATION_FAILED', '请选择有效的考勤策略');
    }
    if (playbackEvents !== undefined && (!Array.isArray(playbackEvents) || playbackEvents.some((event) => !playbackAttendanceEvents.includes(event)))) {
      throw new MockError(422, 'VALIDATION_FAILED', '请选择有效的视频抓拍节点');
    }
    if (!Number.isInteger(intervalSec) || intervalSec < 30 || intervalSec > 86400) throw new MockError(422, 'VALIDATION_FAILED', '定时间隔须为 30–86400 秒之间的整数');
    if (!Array.isArray(randomRange) || randomRange.length !== 2 || !randomRange.every(Number.isInteger) ||
      randomRange[0] < 30 || randomRange[1] > 86400 || randomRange[1] < randomRange[0]) {
      throw new MockError(422, 'VALIDATION_FAILED', '随机间隔须为 30–86400 秒，上限须大于或等于下限');
    }
    const next: AttendancePolicy = { sceneEnter, videoNodes, playbackEvents, strategy, intervalSec, randomRange: [randomRange[0], randomRange[1]], failurePolicy, recognition: 'manual' };
    const existing = (db.meta as typeof db.meta & { attendancePolicies?: Record<string, AttendancePolicy> }).attendancePolicies;
    patchMeta({ attendancePolicies: { ...existing, [cid]: next } });
    return ok(next);
  }},
  { method: 'POST', pattern: '/courses/:cid/attendance/enter', handler: (ctx) => {
    const s = requireTeacher(ctx);
    const course = courseOf(ctx);
    const sid = selectedAttendanceStudent(course, ctx.body?.studentId);
    const rec: AttendanceRecord = { id: 'ATT-' + crypto.randomUUID(), courseId: course.cid, studentId: sid, scene: '进入课程', trigger: '人工登记', policy: 'event', result: 'unverified', source: 'manual', at: new Date().toISOString(), image: '', note: '教师人工登记进入课程' };
    createItem('attendance', rec, { actor: s.userId, action: '进入课程', detail: '人工登记' });
    return ok({ record: rec, message: '已记录进入课程' });
  }},
  { method: 'POST', pattern: '/courses/:cid/attendance/entry-capture', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    if (session.role !== 'student' || !session.studentId) throw new MockError(403, 'FORBIDDEN', '请使用学生账号完成入课抓拍');
    if (!attendancePolicy(db, cid).sceneEnter) throw new MockError(403, 'FORBIDDEN', '当前课程未开启入课抓拍');
    const studentId = courseObject(db.students, session.studentId, cid, '学生不存在').id;
    const image = ctx.body?.image;
    if (!isAttendanceImage(image)) throw new MockError(422, 'VALIDATION_FAILED', '未取得有效的抓拍画面');
    const captureId = ctx.idempotencyKey;
    if (!captureId || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(captureId)) {
      throw new MockError(422, 'VALIDATION_FAILED', '抓拍编号无效，请重新抓拍');
    }
    const id = `ATT-${cid}-${studentId}-${captureId}`;
    const existing = db.attendance.find((record) => record.id === id && record.courseId === cid);
    if (existing) return ok({ record: existing });
    const record: AttendanceRecord = {
      id, courseId: cid, studentId, scene: '进入课程', trigger: '课程事件', policy: 'event',
      result: 'unverified', source: 'camera', at: new Date().toISOString(), image, note: '学生确认并保存入课抓拍，待教师复核'
    };
    createItem('attendance', record, { actor: session.userId, action: '保存入课抓拍', detail: studentId });
    return ok({ record });
  }},
  { method: 'PUT', pattern: '/courses/:cid/attendance/records/:rid/image', handler: (ctx) => {
    const s = requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const rec = courseObject(db.attendance, ctx.params.rid, cid, '考勤记录不存在');
    const image = ctx.body?.image;
    if (!isAttendanceImage(image)) throw new MockError(422, 'VALIDATION_FAILED', '请选择 JPEG、PNG 或 WebP 小图像');
    const source: AttendanceRecord['source'] = ctx.body?.source === 'upload' ? 'upload' : 'camera';
    const next = patchItem('attendance', rec.id, { image, source, result: 'unverified', note: source === 'camera' ? '本人摄像头抓拍' : '本地上传照片' }, { actor: s.userId, action: '保存考勤画面', detail: source });
    return ok({ record: next });
  }},
  { method: 'PUT', pattern: '/courses/:cid/attendance/records/:rid/review', handler: (ctx) => {
    const teacher = requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const record = courseObject(db.attendance, ctx.params.rid, cid, '考勤记录不存在');
    const result: unknown = ctx.body?.result;
    if (result !== 'matched' && result !== 'failed') throw new MockError(422, 'VALIDATION_FAILED', '请选择复核结果');
    if (!record.image || record.comparisonExample) throw new MockError(422, 'VALIDATION_FAILED', '仅可复核真实抓拍');
    if (record.result === result) return ok({ record });
    if (record.result !== 'unverified') throw new MockError(409, 'CONFLICT', '此抓拍已复核，请刷新记录');
    const reviewed = patchItem('attendance', record.id, {
      result, note: record.note.replace(/，待教师复核$/, '')
    }, { actor: teacher.userId, action: '教师复核抓拍', detail: result === 'matched' ? '确认本人' : '标记异常' });
    return ok({ record: reviewed });
  }},
  { method: 'POST', pattern: '/courses/:cid/attendance/capture', handler: (ctx) => {
    requireTeacher(ctx);
    const course = courseOf(ctx);
    const sid = selectedAttendanceStudent(course, ctx.body?.studentId);
    return recordCapture(ctx, course, sid, String(ctx.body?.scene ?? '进入课程'), String(ctx.body?.trigger ?? '课程事件'), String(ctx.body?.policy ?? 'event'));
  }},
  { method: 'POST', pattern: '/courses/:cid/taskpoints/:tpid/video-attendance', handler: (ctx) => {
    const course = courseOf(ctx);
    const { db, cid, session } = course;
    if (session.role !== 'student' || !session.studentId) throw new MockError(403, 'FORBIDDEN', '请使用学生账号学习');
    const task = courseObject(db.taskPoints, ctx.params.tpid, cid, '任务点不存在');
    requireStudentTask(db, session.studentId, task);
    if (task.type !== 'video') throw new MockError(404, 'NOT_FOUND', '视频任务点不存在');
    const configuration = attendancePolicy(db, cid);
    if (!configuration.videoNodes || taskPointGate(db, session.studentId, task)?.locked) {
      throw new MockError(403, 'FORBIDDEN', '当前任务点未开放视频考勤');
    }
    const event = String(ctx.body?.event ?? '');
    if (!Object.prototype.hasOwnProperty.call(videoAttendanceScenes, event)) {
      throw new MockError(422, 'VALIDATION_FAILED', '视频考勤事件无效');
    }
    const videoEvent = event as VideoAttendanceEvent;
    if (!videoCaptureEnabled(configuration, videoEvent)) throw new MockError(422, 'VALIDATION_FAILED', '当前课程未启用此视频抓拍节点');
    const scene = videoAttendanceScenes[videoEvent];
    return recordCapture(ctx, course, session.studentId, scene, '视频学习', configuration.strategy, task.id);
  }},
  { method: 'GET', pattern: '/courses/:cid/attendance/records', handler: (ctx) => {
    const { db, cid, session: s } = courseOf(ctx);
    const records = s.role === 'student' ? db.attendance : [...db.attendance, ...additionalAttendanceExamples];
    let items = records.filter((r) => r.courseId === cid);
    if (s.role === 'student') items = items.filter((r) => r.studentId === s.studentId);
    if (ctx.query.studentId) items = items.filter((r) => r.studentId === ctx.query.studentId);
    if (ctx.query.scene) items = items.filter((r) => r.scene === ctx.query.scene);
    if (ctx.query.date) items = items.filter((r) => formatTeachingDate(r.at) === ctx.query.date);
    if (s.role !== 'student') items = items.map(withAttendanceComparisonExample);
    if (ctx.query.withImage === true || ctx.query.withImage === 'true') items = items.filter((r) => r.image);
    items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    const page = paginate(items, { ...ctx.query, pageSize: ctx.query.pageSize ?? 20 });
    return ok(page, { total: items.length, sourceNote: '记录来源区分摄像头抓拍、本地上传与手动记录' });
  }},
  // Practice
  { method: 'GET', pattern: '/courses/:cid/practice/scenarios', handler: (ctx) => { const { db, cid, session } = courseOf(ctx); return ok(db.practice.filter((p) => p.courseId === cid).map((p) => visiblePractice(db, p, session.studentId)).map((p) => ({ ...p, layoutCount: p.layout.length, dialogCount: p.dialogTurns.length }))); }},
  { method: 'POST', pattern: '/courses/:cid/practice/scenarios', handler: (ctx) => {
    requireTeacher(ctx); const { cid } = courseOf(ctx);
    const scn: PracticeScenario = { id: `SCN-${Date.now().toString(36)}`, courseId: cid, topic: String(ctx.body?.topic ?? '新建实践场景'), template: String(ctx.body?.template ?? '现场处置综合实训'), status: 'not_started', dialogTurns: [], rubric: [], total: null, layout: [], interactive: [] };
    createItem('practice', scn, { actor: ctx.session?.userId ?? 'unknown', action: '新建实践场景', detail: scn.topic });
    return ok(scn);
  }},
  { method: 'GET', pattern: '/courses/:cid/practice/scenarios/:sid', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx); const scenario = courseObject(db.practice, ctx.params.sid, cid, '实践场景不存在'); const p = visiblePractice(db, scenario, session.studentId);
    return ok({ ...p, assets: db.practiceAssets.slice(0, 60), mode: ctx.session?.role === 'student' ? 'learn' : 'edit', notices: ['三维实践场景', '语音不可用时自动转文字'] });
  }},
  { method: 'POST', pattern: '/courses/:cid/practice/scenarios/:sid/dialogs', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx); const scenario = courseObject(db.practice, ctx.params.sid, cid, '实践场景不存在'); const p = visiblePractice(db, scenario, session.studentId);
    const content = String(ctx.body?.content ?? '').trim().slice(0, 4000);
    if (!content) throw new MockError(422, 'VALIDATION_FAILED', '请输入对话内容');
    const contexts = ['现场保护','原始状态','现场访问','痕迹提取','证据固定','复盘总结'];
    const asked = new Set(p.dialogTurns.filter((t) => t.role === 'agent').map((t) => t.contextTag));
    const nextContext = contexts.find((c) => !asked.has(c)) ?? '复盘总结';
    const turn: DialogTurn = { turnNo: p.dialogTurns.length + 1, role: 'student', content, mode: ctx.body?.mode === 'voice' ? 'voice' : 'text', contextTag: String(ctx.body?.contextTag ?? nextContext) };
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
    savePractice(db, scenario, session.studentId, { dialogTurns: turns, status: 'in_progress' });
    return ok({ turns: [turn, agent], total: turns.length, context: nextContext, groups: contexts.map((c) => ({ name: c, covered: [...asked, nextContext].includes(c) })), voiceFallback: turn.mode === 'voice' ? '语音识别不可用时可继续文字对话' : null });
  }},
  { method: 'POST', pattern: '/courses/:cid/practice/scenarios/:sid/finish', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx); const scenario = courseObject(db.practice, ctx.params.sid, cid, '实践场景不存在'); const p = visiblePractice(db, scenario, session.studentId);
    const covered = new Set(p.dialogTurns.filter((t) => t.role === 'agent').map((t) => t.contextTag));
    const base = 58 + Math.min(36, covered.size * 6) + Math.min(6, p.dialogTurns.filter((t) => t.role === 'student').length);
    const rubric = [{ dimension: '程序规范', score: Math.min(25, Math.round(base * 0.25)), comment: '按程序要求完成处置' }, { dimension: '证据意识', score: Math.min(25, Math.round((base - 2) * 0.25)), comment: '需加强保管链' }, { dimension: '处置决策', score: Math.min(25, Math.round((base + 1) * 0.25)), comment: '决策顺序合理' }, { dimension: '沟通表达', score: Math.min(25, Math.round((base + 2) * 0.25)), comment: '表达清楚' }];
    const total = rubric.reduce((s, r) => s + r.score, 0);
    if (covered.size < 6) return ok({ rubric, total, feedback: `已完成 ${covered.size}/6 组情境，请继续推进对话后再结束评分。`, aiGenerated: true, reviewStatus: 'pending', note: '规则评分，情境尚未全部覆盖', complete: false });
    savePractice(db, scenario, session.studentId, { rubric, total, status: 'completed' });
    return ok({ rubric, total, feedback: `最低维度为${rubric.sort((a, b) => a.score - b.score)[0].dimension}，建议结合现场记录补强证据固定环节。`, aiGenerated: true, reviewStatus: 'pending', note: '规则评分，需教师确认' });
  }},
  { method: 'PUT', pattern: '/courses/:cid/practice/scenarios/:sid/layout', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx); const scenario = courseObject(db.practice, ctx.params.sid, cid, '实践场景不存在'); const p = visiblePractice(db, scenario, session.studentId);
    if (!Array.isArray(ctx.body?.layout)) throw new MockError(422, 'VALIDATION_FAILED', '布展数据必须为数组');
    return ok(savePractice(db, scenario, session.studentId, { layout: (ctx.body.layout as BoothItem[]).slice(0, 520) }));
  }},
  { method: 'POST', pattern: '/courses/:cid/practice/scenarios/:sid/interactive-tasks', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, cid, session } = courseOf(ctx); const scenario = courseObject(db.practice, ctx.params.sid, cid, '实践场景不存在'); const p = visiblePractice(db, scenario, session.studentId);
    const type = ctx.body?.type === 'match' ? 'match' : 'quiz';
    const pairs = Array.isArray(ctx.body?.pairs) ? ctx.body.pairs.filter((x: any) => x?.left && x?.right).map((x: any) => ({ left: String(x.left), right: String(x.right) })) : [];
    if (type === 'match' && pairs.length < 2) throw new MockError(422, 'VALIDATION_FAILED', '知识连线至少需要 2 组匹配项');
    const options = type === 'quiz' ? (Array.isArray(ctx.body?.options) && ctx.body.options.length >= 2 ? ctx.body.options.map(String) : ['选项 A','选项 B']) : undefined;
    const task: PracticeInteractive = { id: `IT-${Date.now().toString(36)}`, type, question: String(ctx.body?.question ?? '新建互动任务'), answer: type === 'match' ? pairs.map((x: any) => `${x.left}-${x.right}`).join('|') : String(ctx.body?.answer ?? ''), options, pairs: type === 'match' ? pairs : undefined };
    return ok(patchItem('practice', p.id, { interactive: [...p.interactive, task] }, { actor: ctx.session?.userId ?? 'unknown', action: '新增互动任务', detail: task.question }));
  }},
  { method: 'POST', pattern: '/courses/:cid/practice/scenarios/:sid/interactive-tasks/:iid/submit', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx); const scenario = courseObject(db.practice, ctx.params.sid, cid, '实践场景不存在'); const p = visiblePractice(db, scenario, session.studentId);
    const task = p.interactive.find((x) => x.id === ctx.params.iid); if (!task) throw new MockError(404, 'NOT_FOUND', '互动任务不存在');
    const given = String(ctx.body?.answer ?? '');
    const correct = task.type === 'match'
      ? given.split('|').filter(Boolean).sort().join('|') === task.answer.split('|').filter(Boolean).sort().join('|')
      : given === task.answer;
    const results = { ...(p.interactiveResults ?? {}), [task.id]: { correct, answer: given, at: db.meta.teachingNow } };
    savePractice(db, scenario, session.studentId, { interactiveResults: results });
    return ok({ correct, expected: task.answer, result: results[task.id], note: '规则判定，依据预设答案与匹配关系' });
  }},
  { method: 'GET', pattern: '/courses/:cid/practice/assets', handler: (ctx) => { const { db, cid } = courseOf(ctx); let items = db.practiceAssets.filter((a) => a.courseId === cid); if (ctx.query.category) items = items.filter((a) => a.category === ctx.query.category); return ok(paginate(items, { ...ctx.query, pageSize: ctx.query.pageSize ?? 20 }), { total: items.length }); }},
  { method: 'GET', pattern: '/courses/:cid/attendance/records/:rid/image', handler: (ctx) => {
    const { db, cid, session } = courseOf(ctx);
    const records = session.role === 'student' ? db.attendance : [...db.attendance, ...additionalAttendanceExamples];
    const record = courseObject(records, ctx.params.rid, cid, '抓拍不存在');
    if (session.role === 'student' && record.studentId !== session.studentId) throw new MockError(404, 'NOT_FOUND', '抓拍不存在或无权访问');
    const { image, source, note } = session.role === 'student' ? record : withAttendanceComparisonExample(record);
    return ok({ image, source, note });
  }},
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
  const allowed = ['heading','text','image','video','audio','quiz','ebook'];
  const blocks = input.map((b: any, i: number) => {
    const type = String(b?.type ?? 'text');
    if (!allowed.includes(type)) throw new MockError(422, 'VALIDATION_FAILED', `第 ${i + 1} 块类型不受支持，请选择标题、正文、图片、视频、录音或测验`);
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
