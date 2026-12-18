import type { Route } from '../router';
import type { ChainMessage, ChainResource, Deliverable, Job } from '@/types/domain';
import { getDb, patchItem, createItem, deleteItem } from '../db';
import { ok, courseOf, requireTeacher, requireSession, num, paginate, MockError, courseObject } from './util';

export const researchRoutes: Route[] = [
  { method: 'GET', pattern: '/courses/:cid/research/literatures', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    return ok(db.literatures.filter((l) => l.courseId === cid).map((l) => ({ id: l.id, title: l.title, authors: l.authors, language: l.language, pageCount: l.pageCount, category: l.category, status: l.status, aiGenerated: l.aiGenerated, reviewStatus: l.reviewStatus })));
  }},
  { method: 'GET', pattern: '/courses/:cid/research/literatures/:lid', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const l = courseObject(db.literatures, ctx.params.lid, cid, '文献不存在');
    const page = Math.max(1, num(ctx.query.page, 1)); const p = l.pages[page - 1];
    return ok({ ...l, currentPage: page, page: p ?? null, aiNotice: 'AI 生成内容，导出正式成果前需责任教师复核' });
  }},
  { method: 'POST', pattern: '/courses/:cid/research/literatures/:lid/ask', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const l = courseObject(db.literatures, ctx.params.lid, cid, '文献不存在');
    const q = String(ctx.body?.question ?? '').trim(); if (!q) throw new MockError(422, 'VALIDATION_FAILED', '请输入问题');
    const preset = l.defaultQuestions.find((x) => x === q) ?? l.defaultQuestions.find((x) => q.includes(x.slice(0, 6)) || x.includes(q.slice(0, 6)));
    const page = preset ? l.pages[Math.min(l.pages.length - 1, 2)] : l.pages[Math.min(l.pages.length - 1, 4)];
    const isCompare = /对比|比较|差异|异同/.test(q);
    const answer = preset ? `依据《${l.title}》第 ${page.pageNo} 页：${page.paragraphs[0]}` : `未在文献中找到直接依据，以下为基于第 ${page.pageNo} 页相关段落的谨慎归纳：${page.paragraphs[1] ?? page.paragraphs[0]}`;
    return ok({ question: q, answer, citations: [{ page: page.pageNo, quote: page.paragraphs[0].slice(0, 80) }], table: isCompare ? [{ 维度: '现场保护', 要点: '划定范围、记录原始状态' }, { 维度: '证据审查', 要点: '合法性、真实性、关联性' }] : null, aiGenerated: true, source: 'cached', reviewStatus: 'pending', noEvidence: !preset, latencyMs: 540 });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/literatures/:lid/pdf-info', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const l = courseObject(db.literatures, ctx.params.lid, cid, '文献不存在');
    const day = new Date(db.meta.teachingNow).toISOString().slice(0, 10).replace(/-/g, '');
    return ok({ id: l.id, title: l.title, pages: l.pages, pageCount: l.pageCount, pdfFileName: l.documentKind === 'handout' ? `刑事侦查学_课程讲义_${day}.pdf` : l.pdfFileName, documentKind: l.documentKind });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/literatures/:lid/wordcloud', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const l = courseObject(db.literatures, ctx.params.lid, cid, '文献不存在');
    let terms = l.wordCloud; if (ctx.query.type) terms = terms.filter((t) => t.type === ctx.query.type);
    return ok({ terms, types: [{ key: 'person', name: '人物' }, { key: 'org', name: '机构' }, { key: 'place', name: '地名' }], source: '自动抽取' });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/literatures/:lid/summary', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const l = courseObject(db.literatures, ctx.params.lid, cid, '文献不存在');
    return ok({ summaries: l.summaries, mindmap: l.mindmap, markdown: l.mindmap, aiGenerated: true, source: 'cached' });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/literatures/:lid/concepts', handler: (ctx) => { requireTeacher(ctx); const { db, cid } = courseOf(ctx); const l = courseObject(db.literatures, ctx.params.lid, cid, '文献不存在'); return ok({ mindmap: l.mindmap, nodes: l.wordCloud.map((w) => ({ id: w.term, label: w.term, type: w.type, pages: w.pages })) }); }},
  { method: 'GET', pattern: '/courses/:cid/research/literatures/:lid/quizzes', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const l = courseObject(db.literatures, ctx.params.lid, cid, '文献不存在');
    let items = l.generatedQuizzes; if (ctx.query.chapter) items = items.filter((q) => q.chapter === ctx.query.chapter); if (ctx.query.type) items = items.filter((q) => q.type === ctx.query.type);
    return ok({ items, chapters: [...new Set(l.generatedQuizzes.map((q) => q.chapter))], types: ['单选','多选','判断'] });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/literatures/:lid/pages/:pageNo', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const l = courseObject(db.literatures, ctx.params.lid, cid, '文献不存在');
    const page = l.pages[num(ctx.params.pageNo, 1) - 1]; if (!page) throw new MockError(404, 'NOT_FOUND', '页码超出范围');
    return ok({ page, pageCount: l.pageCount, note: '课程讲义分页内容，可下载 PDF' });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/literatures/:lid/search', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const l = courseObject(db.literatures, ctx.params.lid, cid, '文献不存在');
    const q = String(ctx.query.q ?? ''); if (!q) return ok({ results: [], q, total: 0 });
    const results = l.pages.flatMap((p) => p.paragraphs.map((para) => ({ page: p.pageNo, title: p.title, text: para }))).filter((x) => x.text.includes(q)).slice(0, 20);
    return ok({ results, q, total: results.length, source: '本地检索' });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/literatures/:lid/translation', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const l = courseObject(db.literatures, ctx.params.lid, cid, '文献不存在');
    return ok({ segments: l.translation, language: l.language, note: '逐段对照；翻译服务不可用时保留原文' });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/chains', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx);
    return ok(db.chains.filter((c) => c.courseId === cid).map((c) => ({ ...c, resourceCount: c.resources.length, messageCount: c.messages.length })));
  }},
  { method: 'POST', pattern: '/courses/:cid/research/chains', handler: (ctx) => {
    requireTeacher(ctx); const { cid } = courseOf(ctx);
    const chain = { id: `CHAIN-${Date.now().toString(36)}`, courseId: cid, name: String(ctx.body?.name ?? '新建知识星链'), type: (ctx.body?.type === 'personal' ? 'personal' : 'team') as 'personal' | 'team', owner: ctx.session?.userId ?? 'T-01', published: false, subscribers: 0, description: String(ctx.body?.description ?? ''), resources: [], messages: [] };
    createItem('chains', chain, { actor: ctx.session?.userId ?? 'unknown', action: '新建星链', detail: chain.name });
    return ok(chain);
  }},
  { method: 'GET', pattern: '/courses/:cid/research/chains/:chainId', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const c = courseObject(db.chains, ctx.params.chainId, cid, '星链不存在');
    return ok({ ...c, joinModes: [{ key: 'file', name: '本地文件' }, { key: 'url', name: '网址解析' }, { key: 'academic', name: '学术检索（本地）' }, { key: 'tool', name: '文献工具 BibTeX/RIS' }] });
  }},
  { method: 'POST', pattern: '/courses/:cid/research/chains/:chainId/publish', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const c = courseObject(db.chains, ctx.params.chainId, cid, '星链不存在');
    return ok(patchItem('chains', c.id, { published: !c.published }, { actor: ctx.session?.userId ?? 'unknown', action: '发布/取消发布星链', detail: c.name }));
  }},
  { method: 'POST', pattern: '/courses/:cid/research/chains/:chainId/subscribe', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const c = courseObject(db.chains, ctx.params.chainId, cid, '星链不存在');
    return ok(patchItem('chains', c.id, { subscribers: c.subscribers + 1 }, { actor: ctx.session?.userId ?? 'unknown', action: '订阅星链', detail: c.name }));
  }},
  { method: 'POST', pattern: '/courses/:cid/research/chains/:chainId/messages', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const c = courseObject(db.chains, ctx.params.chainId, cid, '星链不存在');
    const msg: ChainMessage = { id: `CM-${Date.now().toString(36)}`, author: ctx.session?.userId ?? 'T-01', content: String(ctx.body?.content ?? ''), at: new Date().toISOString() };
    if (!msg.content.trim()) throw new MockError(422, 'VALIDATION_FAILED', '消息不能为空');
    return ok(patchItem('chains', c.id, { messages: [...c.messages, msg] }, { actor: ctx.session?.userId ?? 'unknown', action: '星链对话', detail: msg.content.slice(0, 40) }));
  }},
  { method: 'POST', pattern: '/courses/:cid/research/chains/:chainId/resources', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const c = courseObject(db.chains, ctx.params.chainId, cid, '星链不存在');
    const r: ChainResource = { id: `CR-${Date.now().toString(36)}`, resourceType: String(ctx.body?.resourceType ?? '本地文件'), title: String(ctx.body?.title ?? '新加入资源'), meta: String(ctx.body?.meta ?? '元数据') };
    return ok(patchItem('chains', c.id, { resources: [...c.resources, r] }, { actor: ctx.session?.userId ?? 'unknown', action: '加入星链资源', detail: r.title }));
  }},
  { method: 'POST', pattern: '/courses/:cid/research/digests', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const ids = Array.isArray(ctx.body?.literatureIds) ? ctx.body.literatureIds : [];
    const items = db.literatures.filter((l) => l.courseId === cid && (ids.length === 0 || ids.includes(l.id)));
    return ok({ items: items.map((l) => ({ id: l.id, title: l.title, summary: l.summaries.map((s) => s.text).join(' '), pages: l.pageCount })), mode: ctx.body?.mode ?? 'multi', note: '结构摘要与多篇速览' });
  }},
  { method: 'POST', pattern: '/courses/:cid/research/graphs', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const ids = Array.isArray(ctx.body?.literatureIds) ? ctx.body.literatureIds : ['LIT-001','LIT-002'];
    const nodes = db.literatures.filter((l) => l.courseId === cid && ids.includes(l.id)).map((l) => ({ id: l.id, label: l.title, type: 'literature' }));
    const concepts = [...new Set(db.literatures.filter((l) => l.courseId === cid && ids.includes(l.id)).flatMap((l) => l.wordCloud.slice(0, 3).map((w) => w.term)))];
    concepts.forEach((c, i) => nodes.push({ id: `CONCEPT-${i + 1}`, label: c, type: 'concept' } as any));
    const edges = concepts.map((_, i) => ({ source: ids[i % ids.length], target: `CONCEPT-${i + 1}`, relation: '共现' }));
    return ok({ nodes, edges, traceable: true, note: '多篇文献知识图谱（自动抽取），节点可追溯' });
  }},
  { method: 'POST', pattern: '/courses/:cid/research/posters', handler: (ctx) => {
    requireTeacher(ctx); const { db } = courseOf(ctx);
    return ok({ id: `POSTER-${Date.now().toString(36)}`, title: String(ctx.body?.title ?? '刑事侦查学研究成果海报'), authors: '云南警官学院侦查学院', abstract: '围绕现场勘查与证据审查的教学研究成果。', template: String(ctx.body?.template ?? '警务蓝'), aiGenerated: true, reviewStatus: 'approved', exportFormats: ['PNG','PDF'], note: '导出：前端 Canvas 生成 PNG；PDF 通过打印' });
  }},
  { method: 'GET', pattern: '/courses/:cid/research/deliverables', handler: (ctx) => { requireTeacher(ctx); const { db, cid } = courseOf(ctx); return ok(db.deliverables.filter((d) => d.courseId === cid)); }},
  { method: 'POST', pattern: '/courses/:cid/research/deliverables', handler: (ctx) => {
    requireTeacher(ctx); const { cid } = courseOf(ctx);
    const d: Deliverable = { id: `DEL-${Date.now().toString(36)}`, courseId: cid, name: String(ctx.body?.name ?? '新建成果'), type: String(ctx.body?.type ?? '报告'), status: '草稿', updatedAt: new Date().toISOString() };
    createItem('deliverables', d, { actor: ctx.session?.userId ?? 'unknown', action: '新建成果', detail: d.name }); return ok(d);
  }},
  { method: 'PUT', pattern: '/courses/:cid/research/deliverables/:did', handler: (ctx) => {
    requireTeacher(ctx); const { db, cid } = courseOf(ctx); const d = courseObject(db.deliverables, ctx.params.did, cid, '成果不存在');
    return ok(patchItem('deliverables', d.id, { name: ctx.body?.name ?? d.name, type: ctx.body?.type ?? d.type, status: ctx.body?.status ?? d.status, updatedAt: new Date().toISOString() }, { actor: ctx.session?.userId ?? 'unknown', action: '编辑成果', detail: d.name }));
  }},
  { method: 'DELETE', pattern: '/courses/:cid/research/deliverables/:did', handler: (ctx) => { requireTeacher(ctx); const { db, cid } = courseOf(ctx); const d = courseObject(db.deliverables, ctx.params.did, cid, '成果不存在'); deleteItem('deliverables', d.id, { actor: ctx.session?.userId ?? 'unknown', action: '删除成果', detail: d.id }); return ok({ ok: true }); }},
  { method: 'GET', pattern: '/courses/:cid/research/deliverables/:did/download', handler: (ctx) => { requireTeacher(ctx); const { db, cid } = courseOf(ctx); const d = courseObject(db.deliverables, ctx.params.did, cid, '成果不存在'); return ok({ deliverableId: d.id, name: d.name, url: null, note: '下载内容由浏览器生成' }); }},
  { method: 'GET', pattern: '/courses/:cid/research/jobs', handler: (ctx) => { requireTeacher(ctx); const { db, cid } = courseOf(ctx); return ok(paginate(db.researchJobs.filter((j) => j.courseId === cid), ctx.query)); }},
  { method: 'POST', pattern: '/courses/:cid/research/jobs', handler: (ctx) => {
    requireTeacher(ctx); const { cid } = courseOf(ctx); const j: Job = { id: `JOB-${Date.now().toString(36)}`, courseId: cid, name: String(ctx.body?.name ?? '新建并行任务'), status: 'queued', progress: 0, createdAt: new Date().toISOString(), message: '等待执行' };
    createItem('researchJobs', j, { actor: ctx.session?.userId ?? 'unknown', action: '新建并行任务', detail: j.name }); return ok(j);
  }},
  { method: 'POST', pattern: '/courses/:cid/research/jobs/:jid/retry', handler: (ctx) => { requireTeacher(ctx); const { db, cid } = courseOf(ctx); const j = courseObject(db.researchJobs, ctx.params.jid, cid, '任务不存在'); return ok(patchItem('researchJobs', j.id, { status: 'running', progress: 10, message: '重试中' }, { actor: ctx.session?.userId ?? 'unknown', action: '重试任务', detail: j.name })); }},
  { method: 'POST', pattern: '/courses/:cid/research/jobs/:jid/cancel', handler: (ctx) => { requireTeacher(ctx); const { db, cid } = courseOf(ctx); const j = courseObject(db.researchJobs, ctx.params.jid, cid, '任务不存在'); return ok(patchItem('researchJobs', j.id, { status: 'failed', message: '已取消' }, { actor: ctx.session?.userId ?? 'unknown', action: '取消任务', detail: j.name })); }},
];
