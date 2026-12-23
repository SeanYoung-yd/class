import type { Route } from '../router';
import type { ChainMessage, ChainResource, Deliverable, Job, Literature, Notification, StarChain } from '@/types/domain';
import { getDb, patchItem, createItem, deleteItem } from '../db';
import { ok, courseOf, requireTeacher, requireSession, num, paginate, MockError, courseObject, operationRequestId, type Ctx } from './util';
import { readDeliveryPageRange, validDeliveryEmail, type LiteratureDeliveryRequest, type StoredLiteratureDelivery } from '@/domain/documentDelivery';

import { chapterMarkdown, chapterQuizzes, extractDigest, foundTerms, literaturePassages, relevantPassages, safeUrl } from '@/features/research/literatureTools';
import { extractLiteratureConcepts, literatureConceptMarkdown } from '@/features/research/literatureConcepts';

const joinModes = [{ key: 'file', name: '本地文件' }, { key: 'url', name: '网页全文' }, { key: 'academic', name: '学术检索' }, { key: 'tool', name: 'Zotero 导入' }];
const deliverableTypes = ['报告', '幻灯片', '教案'];

function readingCourse(ctx: Ctx) {
  const context = courseOf(ctx);
  const { db, cid, session } = context;
  if (session.role === 'student') {
    courseObject(db.students, session.studentId ?? '', cid, '课程不存在或无权访问');
  } else {
    requireTeacher(ctx);
  }
  return context;
}

function readLiterature(ctx: Ctx) {
  const { db, cid, session } = readingCourse(ctx);
  const literature = courseObject(db.literatures, ctx.params.lid, cid, '文献不存在');
  if (session.role === 'student' && !literature.publishedToStudents) throw new MockError(404, 'NOT_FOUND', '文献不存在');
  return { db, literature, session };
}

const deliveryDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' });

function deliveryRecords(notifications: Notification[], cid: string) {
  return notifications.flatMap((notice) => notice.courseId === cid && notice.literatureDelivery ? [notice.literatureDelivery] : []);
}

function publicDelivery({ ownerId: _ownerId, operationId: _operationId, ...delivery }: StoredLiteratureDelivery): LiteratureDeliveryRequest {
  return delivery;
}

function sampleDeliveries(cid: string, literatures: Literature[], requesterName: string): LiteratureDeliveryRequest[] {
  if (cid !== 'COURSE-CSI-001') return [];
  const literature = literatures.find((item) => item.id === 'LIT-001' && item.courseId === cid);
  if (!literature) return [];
  const samples = [
    { status: 'pending', firstPage: 1, lastPage: literature.pageCount, requestedAt: '2026-12-23T09:30:00+08:00', searchStartedAt: null, processedAt: null },
    { status: 'sent', firstPage: 1, lastPage: Math.min(6, literature.pageCount), requestedAt: '2026-12-22T15:20:00+08:00', searchStartedAt: '2026-12-22T16:00:00+08:00', processedAt: '2026-12-22T17:10:00+08:00' },
    { status: 'sent', firstPage: Math.min(7, literature.pageCount), lastPage: Math.min(12, literature.pageCount), requestedAt: '2026-12-21T09:15:00+08:00', processedAt: '2026-12-21T14:20:00+08:00' }
  ] as const;
  return samples.map((sample, index) => ({
    ...sample, id: `LIT-REQ-EX-${String(index + 1).padStart(3, '0')}`,
    literatureId: literature.id, literatureName: literature.title, requesterName,
    email: '', purpose: '文献阅读', sample: true
  }));
}

const deliveryRoot = '/courses/:cid/research/document-requests';
const deliveryRoutes: Route[] = [
  { method: 'POST', pattern: '/courses/:cid/research/literatures/:lid/document-requests', handler: (ctx) => {
    const { db, literature, session } = readLiterature(ctx);
    const input = ctx.body;
    const email = typeof input?.email === 'string' ? input.email.trim() : '';
    const section = typeof input?.range === 'string' && input.range.length <= 40 ? readDeliveryPageRange(input.range, literature.pageCount) : null;
    const purpose = typeof input?.purpose === 'string' ? input.purpose.trim() : '';
    if (!validDeliveryEmail(email)) throw new MockError(422, 'VALIDATION_FAILED', '请输入有效的接收邮箱');
    if (!section) throw new MockError(422, 'VALIDATION_FAILED', `请输入 1 至 ${literature.pageCount} 页之间的有效范围`);
    if (purpose.length > 300) throw new MockError(422, 'VALIDATION_FAILED', '用途说明不能超过 300 字');
    const operationId = operationRequestId(ctx);
    const cid = literature.courseId;
    const records = deliveryRecords(db.notifications, cid);
    const previous = operationId && records.find((record) => record.ownerId === session.userId && record.operationId === operationId);
    if (previous) {
      if (previous.literatureId !== literature.id || previous.email !== email || previous.firstPage !== section.firstPage ||
          previous.lastPage !== section.lastPage || previous.purpose !== purpose) {
        throw new MockError(409, 'OPERATION_CONFLICT', '申请内容已变更，请重新提交');
      }
      return ok(publicDelivery(previous));
    }
    const now = new Date();
    const prefix = `LIT-REQ-${deliveryDay.format(now).replace(/-/g, '')}-`;
    const latest = db.notifications.reduce((max, notice) => notice.id.startsWith(prefix) ? Math.max(max, Number(notice.id.slice(prefix.length)) || 0) : max, 0);
    const request: StoredLiteratureDelivery = {
      ...section, id: prefix + String(latest + 1).padStart(3, '0'), ownerId: session.userId, operationId,
      literatureId: literature.id, literatureName: literature.title, requesterName: session.name, email, purpose,
      status: 'pending', requestedAt: now.toISOString(), searchStartedAt: null, processedAt: null
    };
    createItem('notifications', {
      id: request.id, courseId: cid, userId: 'T-01', title: '文献传递申请',
      body: `${session.name} 申请传递《${literature.title}》第 ${section.firstPage} 至 ${section.lastPage} 页。申请编号 ${request.id}。`,
      at: request.requestedAt, read: false, warningId: null, literatureDelivery: request
    });
    return ok(publicDelivery(request));
  }},
  { method: 'GET', pattern: deliveryRoot, handler: (ctx) => {
    const { db, cid, session } = readingCourse(ctx);
    const own = deliveryRecords(db.notifications, cid).filter((record) => record.ownerId === session.userId).reverse().map(publicDelivery);
    return ok([...own, ...sampleDeliveries(cid, db.literatures, session.name)]);
  }},
  { method: 'GET', pattern: deliveryRoot + '/inbox', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    return ok(deliveryRecords(db.notifications, cid).reverse().map(publicDelivery));
  }},
  { method: 'PUT', pattern: deliveryRoot + '/:requestId', handler: (ctx) => {
    requireTeacher(ctx);
    const { db, cid } = courseOf(ctx);
    const request = deliveryRecords(db.notifications, cid).find(({ id }) => id === ctx.params.requestId);
    if (!request) throw new MockError(404, 'NOT_FOUND', '文献传递申请不存在');
    const status = ctx.body?.status;
    if (status !== 'searching' && status !== 'sent' && status !== 'rejected') throw new MockError(422, 'VALIDATION_FAILED', '请选择实际处理状态');
    if (request.status === status) return ok(publicDelivery(request));
    if (request.status === 'sent' || request.status === 'rejected') throw new MockError(409, 'ALREADY_PROCESSED', '该申请已经处理');
    if (status === 'sent' && request.status === 'pending' && request.searchStartedAt === null) {
      throw new MockError(409, 'SEARCH_NOT_STARTED', '请先开始馆际检索');
    }
    const now = new Date().toISOString();
    const next: StoredLiteratureDelivery = status === 'searching'
      ? { ...request, status, searchStartedAt: now }
      : { ...request, status, processedAt: now };
    patchItem('notifications', request.id, { literatureDelivery: next, read: true });
    return ok(publicDelivery(next));
  }}
];

function importReading(cid: string, body: Ctx['body']): Literature {
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const authors = typeof body?.authors === 'string' ? body.authors.trim() : '';
  const content = typeof body?.content === 'string' ? body.content.trim().replace(/\r\n?/g, '\n') : '';
  const language = body?.language;
  if (!title || title.length > 200 || authors.length > 200 || content.length < 30 || content.length > 50_000 || (language !== 'zh' && language !== 'en')) {
    throw new MockError(422, 'VALIDATION_FAILED', '请填写文献标题、语言和 30–50000 字正文，标题和署名各不超过 200 字');
  }
  const source = typeof body?.sourceUrl === 'string' ? body.sourceUrl.trim() : '';
  const sourceUrl = source.length <= 2000 ? safeUrl(source) : undefined;
  if (source && !sourceUrl) throw new MockError(422, 'VALIDATION_FAILED', '请填写有效的 HTTP 或 HTTPS 来源网址');

  const passages = content.split(/\n+/).flatMap((line: string) => line.trim().match(/[\s\S]{1,300}/gu) ?? []);
  const pages: Literature['pages'] = [];
  for (const paragraph of passages) {
    const page = pages.at(-1);
    if (page && page.paragraphs.length < 6 && page.paragraphs.join('').length + paragraph.length <= 670) {
      page.paragraphs.push(paragraph);
    } else {
      const pageNo = pages.length + 1;
      pages.push({ pageNo, title: `文献正文 ${pageNo}`, paragraphs: [paragraph] });
    }
  }
  const id = `LIT-${crypto.randomUUID()}`;
  return {
    id, courseId: cid, title, authors, language, sourceUrl, category: '教师导入', status: 'parsed',
    pageCount: pages.length, pages, documentKind: 'paper', pdfFileName: `${title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')}.pdf`,
    defaultQuestions: [], wordCloud: [], summaries: [], mindmap: '', generatedQuizzes: [], translation: [], aiGenerated: false, reviewStatus: 'approved', publishedToStudents: false
  };
}

export const researchRoutes: Route[] = [
  ...deliveryRoutes,
  { method: 'GET', pattern: '/courses/:cid/research/literatures', handler: (ctx) => {
    const { db, cid, session } = readingCourse(ctx);
    return ok(db.literatures.filter((l) => l.courseId === cid && (session.role !== 'student' || l.publishedToStudents)).map((l) => ({ id: l.id, title: l.title, authors: l.authors, language: l.language, pageCount: l.pageCount, category: l.category, status: l.status, aiGenerated: l.aiGenerated, reviewStatus: l.reviewStatus, publishedToStudents: !!l.publishedToStudents, sourceUrl: l.sourceUrl })));
  }},
  { method: 'POST', pattern: '/courses/:cid/research/literatures', handler: (ctx) => {
    const teacher = requireTeacher(ctx);
    const { cid } = courseOf(ctx);
    const literature = importReading(cid, ctx.body);
    createItem('literatures', literature, { actor: teacher.userId, action: '导入文献阅读资料', detail: literature.title });
    return ok({ id: literature.id });
  }},
  { method: 'PUT', pattern: '/courses/:cid/research/literatures/:lid/publication', handler: (ctx) => {
    const teacher = requireTeacher(ctx);
    const { literature } = readLiterature(ctx);
    const published = ctx.body?.published;
    if (typeof published !== 'boolean') throw new MockError(422, 'VALIDATION_FAILED', '请选择是否向学生发布');
    if (!!literature.publishedToStudents !== published) {
      patchItem('literatures', literature.id, { publishedToStudents: published }, { actor: teacher.userId, action: published ? '发布课程文献' : '撤回课程文献', detail: literature.title });
    }
    return ok({ publishedToStudents: published });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/literatures/:lid', handler: (ctx) => {
    const { literature: l } = readLiterature(ctx);
    const page = Math.max(1, num(ctx.query.page, 1)); const p = l.pages[page - 1];
    return ok({ ...l, currentPage: page, page: p ?? null, aiNotice: 'AI 生成内容，导出正式成果前需责任教师复核' });
  }},
  { method: 'POST', pattern: '/courses/:cid/research/literatures/:lid/ask', handler: (ctx) => {
    const { literature: l } = readLiterature(ctx);
    const q = String(ctx.body?.question ?? '').trim(); if (!q) throw new MockError(422, 'VALIDATION_FAILED', '请输入问题');
    const matches = relevantPassages(q, literaturePassages(l));
    return ok({ question: q, answer: matches.length ? matches.map((match) => match.text).join('\n') : '当前文献没有检索到与问题匹配的段落，请调整关键词。', citations: matches.map((match) => ({ page: match.page, paragraph: match.paragraph, quote: match.text.slice(0, 180) })), table: null, aiGenerated: false, source: 'cached', reviewStatus: 'pending', noEvidence: matches.length === 0 });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/literatures/:lid/pdf-info', handler: (ctx) => {
    const { db, literature: l } = readLiterature(ctx);
    const day = new Date(db.meta.teachingNow).toISOString().slice(0, 10).replace(/-/g, '');
    return ok({ id: l.id, title: l.title, pages: l.pages, pageCount: l.pageCount, pdfFileName: l.documentKind === 'handout' ? `刑事侦查学_课程讲义_${day}.pdf` : l.pdfFileName, documentKind: l.documentKind });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/literatures/:lid/wordcloud', handler: (ctx) => {
    const { literature: l } = readLiterature(ctx);
    const terms = foundTerms(l).filter((term) => !ctx.query.type || term.type === ctx.query.type);
    return ok({ terms, types: [{ key: 'person', name: '人物' }, { key: 'org', name: '机构' }, { key: 'place', name: '地名' }], source: '自动抽取' });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/literatures/:lid/summary', handler: (ctx) => {
    const { literature: l } = readLiterature(ctx);
    const chapters = extractDigest(l);
    const markdown = chapterMarkdown(l.title, chapters);
    return ok({ summaries: chapters.map((chapter) => ({ ...chapter, pages: [chapter.page] })), mindmap: markdown, markdown, aiGenerated: false, source: '自动抽取' });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/literatures/:lid/concepts', handler: (ctx) => {
    const { literature } = readLiterature(ctx);
    const map = extractLiteratureConcepts(literature);
    const markdown = literatureConceptMarkdown(map);
    const nodes = foundTerms(literature).map(({ term, type, pages }) => ({ id: term, label: term, type, pages }));
    return ok({ map, markdown, mindmap: markdown, nodes, source: '原文提取' });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/literatures/:lid/quizzes', handler: (ctx) => {
    const { literature: l } = readLiterature(ctx);
    const generated = chapterQuizzes(l);
    const items = generated.filter((item) => (!ctx.query.chapter || item.chapter === ctx.query.chapter) && (!ctx.query.type || item.type === ctx.query.type));
    return ok({ items, chapters: [...new Set(generated.map((item) => item.chapter))], types: ['简答题'] });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/literatures/:lid/pages/:pageNo', handler: (ctx) => {
    const { literature: l } = readLiterature(ctx);
    const page = l.pages[num(ctx.params.pageNo, 1) - 1]; if (!page) throw new MockError(404, 'NOT_FOUND', '页码超出范围');
    return ok({ page, pageCount: l.pageCount, note: '课程讲义分页内容，可下载 PDF' });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/literatures/:lid/search', handler: (ctx) => {
    const { literature: l } = readLiterature(ctx);
    const q = String(ctx.query.q ?? ''); if (!q) return ok({ results: [], q, total: 0 });
    const results = l.pages.flatMap((p) => p.paragraphs.map((para) => ({ page: p.pageNo, title: p.title, text: para }))).filter((x) => x.text.includes(q)).slice(0, 20);
    return ok({ results, q, total: results.length, source: '本地检索' });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/literatures/:lid/translation', handler: (ctx) => {
    const { literature: l } = readLiterature(ctx);
    return ok({ segments: l.translation, language: l.language, note: l.translation.length ? '内置译文，逐段对照原文' : '本篇没有可用的对照译文' });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/chains', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid, session } = courseOf(ctx);
    return ok(db.chains.filter((chain) => chain.courseId === cid && canReadChain(chain, session.userId)).map((chain) => describeChain(chain, session.userId)));
  }},
  { method: 'POST', pattern: '/courses/:cid/research/chains', handler: (ctx) => {
    requireTeacher(ctx); const { cid, session } = courseOf(ctx);
    const name = String(ctx.body?.name ?? '').trim().slice(0, 120);
    if (!name) throw new MockError(422, 'VALIDATION_FAILED', '请输入星链名称');
    const chain: StarChain = { id: crypto.randomUUID(), courseId: cid, name, type: ctx.body?.type === 'personal' ? 'personal' : 'team', owner: session.userId, published: false, subscribers: 0, subscriberIds: [], description: String(ctx.body?.description ?? '').trim().slice(0, 800), resources: [], messages: [] };
    return ok(createItem('chains', chain, { actor: session.userId, action: '新建星链', detail: chain.name }));
  }},
  { method: 'GET', pattern: '/courses/:cid/research/chains/:chainId', handler: (ctx) => {
    const { chain, session } = readChain(ctx);
    return ok({ ...describeChain(chain, session.userId), joinModes });
  }},
  { method: 'POST', pattern: '/courses/:cid/research/chains/:chainId/publish', handler: (ctx) => {
    const { chain, session } = readChain(ctx, true);
    if (chain.type !== 'team') throw new MockError(422, 'VALIDATION_FAILED', '个人链不能发布');
    return ok(patchItem('chains', chain.id, { published: !chain.published }, { actor: session.userId, action: chain.published ? '取消发布星链' : '发布星链', detail: chain.name }));
  }},
  { method: 'POST', pattern: '/courses/:cid/research/chains/:chainId/subscribe', handler: (ctx) => {
    const { chain, session } = readChain(ctx);
    if (!chain.published || chain.type !== 'team' || chain.owner === session.userId) throw new MockError(422, 'VALIDATION_FAILED', '仅可订阅其他教师已发布的团队链');
    const ids = chain.subscriberIds ?? [];
    if (ids.includes(session.userId)) return ok(describeChain(chain, session.userId));
    const updated = patchItem('chains', chain.id, { subscriberIds: [...ids, session.userId], subscribers: chain.subscribers + 1 }, { actor: session.userId, action: '订阅星链', detail: chain.name });
    return ok(describeChain(updated, session.userId));
  }},
  { method: 'POST', pattern: '/courses/:cid/research/chains/:chainId/messages', handler: (ctx) => {
    const { chain, session, db } = readChain(ctx);
    if (chain.owner !== session.userId && !chain.subscriberIds?.includes(session.userId)) throw new MockError(403, 'FORBIDDEN', '订阅团队链后可以发布消息');
    const content = String(ctx.body?.content ?? '').trim();
    if (!content || content.length > 2000) throw new MockError(422, 'VALIDATION_FAILED', '请输入 1–2000 字消息');
    const message: ChainMessage = { id: crypto.randomUUID(), author: session.name, content, at: db.meta.teachingNow };
    return ok(patchItem('chains', chain.id, { messages: [...chain.messages, message] }, { actor: session.userId, action: '星链对话', detail: chain.name }));
  }},
  { method: 'POST', pattern: '/courses/:cid/research/chains/:chainId/resources', handler: (ctx) => {
    const { chain, session } = readChain(ctx, true);
    const mode = joinModes.find((item) => item.key === ctx.body?.mode);
    if (!mode) throw new MockError(422, 'VALIDATION_FAILED', '请选择资源来源');
    const values: unknown[] = Array.isArray(ctx.body?.items) ? ctx.body.items : [ctx.body];
    if (!values.length || values.length > 50) throw new MockError(422, 'VALIDATION_FAILED', '每次可加入 1–50 项资源');
    const resources = values.map((value) => {
      const row = value as { title?: string; content?: string; meta?: string; url?: string; storageKey?: string };
      const title = String(row.title ?? '').trim().slice(0, 300);
      const content = String(row.content ?? '').trim().slice(0, 20000);
      const url = safeUrl(row.url);
      if (!title || (!content && !url && mode.key !== 'tool')) throw new MockError(422, 'VALIDATION_FAILED', '资源需包含有效标题及正文或链接');
      return { id: crypto.randomUUID(), resourceType: mode.name, title, meta: String(row.meta ?? '').trim().slice(0, 600), content, url, storageKey: mode.key === 'file' ? row.storageKey : undefined };
    });
    const newResources = resources.filter((resource) => !chain.resources.some((item) => item.title === resource.title && item.url === resource.url));
    return ok(patchItem('chains', chain.id, { resources: [...chain.resources, ...newResources] }, { actor: session.userId, action: '加入星链资源', detail: chain.name }));
  }},
  { method: 'POST', pattern: '/courses/:cid/research/chains/:chainId/ask', handler: (ctx) => {
    const { chain } = readChain(ctx);
    const question = String(ctx.body?.question ?? '').trim().slice(0, 1500);
    if (!question) throw new MockError(422, 'VALIDATION_FAILED', '请输入问题或指令');
    const mode = String(ctx.body?.mode ?? 'chain');
    const sources = mode === 'chain' ? chain.resources.flatMap((resource) => resource.content ? [{ title: resource.title, text: resource.content.slice(0, 1200) }] : []) : selectedLiterature(ctx).flatMap(literaturePassages);
    const matches = relevantPassages(question, sources);
    return ok({ question, matches });
  }},
  { method: 'POST', pattern: '/courses/:cid/research/digests', handler: (ctx) => {
    const items = selectedLiterature(ctx);
    return ok({ items: items.map((item) => ({ id: item.id, title: item.title, chapters: extractDigest(item), pages: item.pageCount })) });
  }},
  { method: 'POST', pattern: '/courses/:cid/research/graphs', handler: (ctx) => {
    const items = selectedLiterature(ctx);
    const nodes = items.map((item) => ({ id: item.id, label: item.title, type: '文献' }));
    const concepts = new Map<string, string>();
    const edges: { source: string; target: string; pages: number[] }[] = [];
    for (const item of items) {
      for (const term of item.wordCloud.slice(0, 6)) {
        const pages = item.pages.filter((page) => page.title.includes(term.term) || page.paragraphs.some((text) => text.includes(term.term))).map((page) => page.pageNo);
        if (!pages.length) continue;
        if (!concepts.has(term.term)) {
          const id = `TERM-${concepts.size + 1}`;
          concepts.set(term.term, id);
          nodes.push({ id, label: term.term, type: '概念' });
        }
        edges.push({ source: item.id, target: concepts.get(term.term)!, pages });
      }
      if (!edges.some((edge) => edge.source === item.id)) item.pages.slice(0, 4).forEach((page) => {
        const id = `${item.id}-${page.pageNo}`;
        nodes.push({ id, label: page.title, type: '章节' });
        edges.push({ source: item.id, target: id, pages: [page.pageNo] });
      });
    }
    return ok({ nodes, edges });
  }},
  { method: 'POST', pattern: '/courses/:cid/research/posters', handler: (ctx) => {
    requireTeacher(ctx); courseOf(ctx);
    const title = String(ctx.body?.title ?? '').trim();
    const authors = String(ctx.body?.authors ?? '').trim();
    const abstract = String(ctx.body?.abstract ?? '').trim();
    if (!title || !abstract) throw new MockError(422, 'VALIDATION_FAILED', '请输入海报标题和摘要');
    return ok({ id: crypto.randomUUID(), title, authors, abstract, template: String(ctx.body?.template ?? '蓝色') });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/deliverables', handler: (ctx) => { requireTeacher(ctx); const { db, cid } = courseOf(ctx); return ok(db.deliverables.filter((d) => d.courseId === cid)); }},
  { method: 'POST', pattern: '/courses/:cid/research/deliverables', handler: (ctx) => {
    requireTeacher(ctx); const { cid, session } = courseOf(ctx);
    const record = readDeliverable(ctx);
    return ok(createItem('deliverables', { id: crypto.randomUUID(), courseId: cid, ...record, updatedAt: new Date().toISOString() }, { actor: session.userId, action: '新建成果', detail: record.name }));
  }},
  { method: 'PUT', pattern: '/courses/:cid/research/deliverables/:did', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid, session } = courseOf(ctx);
    const deliverable = courseObject(db.deliverables, ctx.params.did, cid, '成果不存在');
    return ok(patchItem('deliverables', deliverable.id, { ...readDeliverable(ctx, deliverable), updatedAt: new Date().toISOString() }, { actor: session.userId, action: '编辑成果', detail: deliverable.name }));
  }},
  { method: 'DELETE', pattern: '/courses/:cid/research/deliverables/:did', handler: (ctx) => { requireTeacher(ctx); const { db, cid, session } = courseOf(ctx); const d = courseObject(db.deliverables, ctx.params.did, cid, '成果不存在'); deleteItem('deliverables', d.id, { actor: session.userId, action: '删除成果', detail: d.name }); return ok({ ok: true }); }},
  { method: 'GET', pattern: '/courses/:cid/research/deliverables/:did/download', handler: (ctx) => { requireTeacher(ctx); const { db, cid } = courseOf(ctx); const deliverable = courseObject(db.deliverables, ctx.params.did, cid, '成果不存在'); return ok(deliverable); }},
  { method: 'GET', pattern: '/courses/:cid/research/jobs', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const jobs = db.researchJobs.filter((job) => job.courseId === cid) as ResearchJob[];
    jobs.filter((job) => job.literatureIds && (job.status === 'queued' || job.status === 'running')).forEach(scheduleJob);
    return ok(paginate(jobs, ctx.query));
  }},
  { method: 'POST', pattern: '/courses/:cid/research/jobs', handler: (ctx) => {
    const items = selectedLiterature(ctx);
    const { cid, session } = courseOf(ctx);
    const type = String(ctx.body?.type ?? '报告');
    if (!deliverableTypes.includes(type)) throw new MockError(422, 'VALIDATION_FAILED', '请选择成果类型');
    const name = String(ctx.body?.name ?? '').trim().slice(0, 150) || `${items[0].title} · ${type}`;
    const job: ResearchJob = { id: crypto.randomUUID(), courseId: cid, name, status: 'queued', progress: 0, createdAt: new Date().toISOString(), message: '等待整理文献', type, literatureIds: items.map((item) => item.id) };
    createItem('researchJobs', job, { actor: session.userId, action: '新建成果任务', detail: name });
    scheduleJob(job);
    return ok(job);
  }},
  { method: 'POST', pattern: '/courses/:cid/research/jobs/:jid/retry', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const job: ResearchJob = courseObject(db.researchJobs, ctx.params.jid, cid, '任务不存在');
    if (!job.literatureIds || job.status !== 'failed') throw new MockError(422, 'VALIDATION_FAILED', '只能重试已取消或失败的成果任务');
    const next = patchItem('researchJobs', job.id, { status: 'queued', progress: 0, message: '等待重新整理' }) as ResearchJob;
    scheduleJob(next);
    return ok(next);
  }},
  { method: 'POST', pattern: '/courses/:cid/research/jobs/:jid/cancel', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    const job = courseObject(db.researchJobs, ctx.params.jid, cid, '任务不存在');
    if (job.status !== 'running' && job.status !== 'queued') throw new MockError(422, 'VALIDATION_FAILED', '该任务已结束');
    const handle = activeJobs.get(job.id);
    if (handle) clearTimeout(handle);
    activeJobs.delete(job.id);
    return ok(patchItem('researchJobs', job.id, { status: 'failed', message: '已取消' }));
  }},
];

function canReadChain(chain: StarChain, userId: string) { return chain.owner === userId || (chain.type === 'team' && chain.published); }

function describeChain(chain: StarChain, userId: string) {
  const { subscriberIds, ...item } = chain;
  return { ...item, canEdit: item.owner === userId, subscribed: subscriberIds?.includes(userId) ?? false, resourceCount: item.resources.length, messageCount: item.messages.length };
}

function readChain(ctx: Ctx, editable = false) {
  requireTeacher(ctx); const { db, cid, session } = courseOf(ctx);
  const chain = courseObject(db.chains, ctx.params.chainId, cid, '星链不存在');
  if (!canReadChain(chain, session.userId)) throw new MockError(404, 'NOT_FOUND', '星链不存在或无权访问');
  if (editable && chain.owner !== session.userId) throw new MockError(403, 'FORBIDDEN', '只有所有者可以编辑星链');
  return { db, cid, session, chain };
}

function selectedLiterature(ctx: Ctx): Literature[] {
  requireTeacher(ctx); const { db, cid } = courseOf(ctx);
  const ids = Array.isArray(ctx.body?.literatureIds) ? ctx.body.literatureIds : [];
  const items = db.literatures.filter((item) => item.courseId === cid && ids.includes(item.id));
  if (!items.length) throw new MockError(422, 'VALIDATION_FAILED', '请至少选择一篇文献');
  return items;
}

function readDeliverable(ctx: Ctx, previous?: Deliverable) {
  const name = String(ctx.body?.name ?? previous?.name ?? '').trim().slice(0, 150);
  const type = String(ctx.body?.type ?? previous?.type ?? '报告');
  const content = String(ctx.body?.content ?? previous?.content ?? '').trim().slice(0, 30000);
  if (!name || !deliverableTypes.includes(type)) throw new MockError(422, 'VALIDATION_FAILED', '请输入成果名称并选择类型');
  return { name, type, content, status: ctx.body?.status === '已完成' ? '已完成' : '草稿' };
}

type ResearchJob = Job & { type?: string; literatureIds?: string[]; resultId?: string };
const activeJobs = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleJob(job: ResearchJob) {
  if (activeJobs.has(job.id)) return;
  const handle = setTimeout(() => {
    activeJobs.delete(job.id);
    const db = getDb();
    const current = db.researchJobs.find((item) => item.id === job.id);
    if (!current || (current.status !== 'queued' && current.status !== 'running')) return;
    patchItem('researchJobs', job.id, { status: 'running', progress: 30, message: '正在整理章节引用' });
    try {
      const items = db.literatures.filter((item) => item.courseId === job.courseId && job.literatureIds?.includes(item.id));
      if (!items.length) throw new Error('未找到所选文献');
      const body = items.map((item) => {
        const chapters = extractDigest(item).slice(0, job.type === '幻灯片' ? 5 : 8);
        return `## ${item.title}\n` + chapters.map((chapter) => `### ${chapter.chapter} · 第 ${chapter.page} 页\n${chapter.text}`).join('\n\n');
      }).join('\n\n');
      const resultId = `DEL-${job.id}`;
      const content = job.type === '教案' ? `## 学习目标\n根据章节材料梳理关键概念，比较程序与证据要求。\n\n## 阅读与讨论\n${body}\n\n## 学习任务\n任选一节，引用原文并说明其关键要求。` : body;
      if (!db.deliverables.some((item) => item.id === resultId)) createItem('deliverables', { id: resultId, courseId: job.courseId, name: job.name, type: job.type ?? '报告', content, status: '草稿', updatedAt: new Date().toISOString() });
      patchItem('researchJobs', job.id, { status: 'succeeded', progress: 100, message: '成果已生成', resultId });
    } catch { patchItem('researchJobs', job.id, { status: 'failed', message: '文献整理失败，可重试' }); }
  }, 450);
  activeJobs.set(job.id, handle);
}
