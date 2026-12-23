import type { DB, DedupHit } from '@/types/domain';
import type { DedupComparison, DedupDocument } from './model';

export interface DedupSource { id: string; courseId: string; library: string; sourceType: string; title: string; text: string }

export function importedDedupSources(db: DB): DedupSource[] {
  return (db.meta as DB['meta'] & { dedupSources?: DedupSource[] }).dedupSources ?? [];
}

export function compareAssignment(db: DB, cid: string, content: string, library: string, excludeId?: string) {
  const sources = courseDedupSources(db, cid).filter((source) => source.id !== excludeId);
  return compareSources(content, sources.filter((source) => library === 'ALL' || source.library === library));
}

function courseDedupSources(db: DB, cid: string) {
  const sources: DedupSource[] = db.assignments.filter((a) => a.courseId === cid)
    .map((a) => ({ id: a.id, courseId: cid, library: 'SELF', sourceType: '自建库', title: a.title, text: a.content }));
  db.documents.filter((d) => d.courseId === cid).forEach((d) => d.chunks.forEach((chunk) => sources.push({ id: chunk.id, courseId: cid, library: 'SELF', sourceType: '自建库', title: `${d.name} · ${chunk.title}`, text: chunk.content })));
  db.literatures.filter((l) => l.courseId === cid).forEach((l) => l.pages.forEach((page) => sources.push({ id: `${l.id}-${page.pageNo}`, courseId: cid, library: 'SELF', sourceType: '自建库', title: `${l.title} · 第 ${page.pageNo} 页`, text: page.paragraphs.join('\n') })));
  sources.push(...importedDedupSources(db).filter((source) => source.courseId === cid));
  return sources;
}

export function courseDedupDocuments(db: DB, cid: string): DedupDocument[] {
  const assignments = db.assignments.filter((item) => item.courseId === cid).map<DedupDocument>((item) => ({
    key: `assignment:${item.id}`, id: item.id, title: item.title, label: `作业 · ${item.studentName}`, content: item.content
  }));
  const imported = importedDedupSources(db).filter((item) => item.courseId === cid).map<DedupDocument>((item) => ({
    key: `source:${item.id}`, id: item.id, title: item.title, label: item.sourceType, content: item.text
  }));
  const kbDocuments = db.documents.filter((item) => item.courseId === cid).map<DedupDocument>((item) => ({
    key: `source:kb:${item.id}`, id: item.id, title: item.name, label: '课程知识库',
    content: [...item.chunks].sort((a, b) => a.orderNo - b.orderNo).map((chunk) => chunk.content).join('\n')
  }));
  const literatures = db.literatures.filter((item) => item.courseId === cid).map<DedupDocument>((item) => ({
    key: `source:literature:${item.id}`, id: item.id, title: item.title, label: '课程文献',
    content: [...item.pages].sort((a, b) => a.pageNo - b.pageNo).flatMap((page) => page.paragraphs).join('\n')
  }));
  return [...assignments, ...imported, ...kbDocuments, ...literatures].filter((document) => document.content.trim());
}

export function compareDocuments(left: DedupDocument, right: DedupDocument, courseId: string): DedupComparison {
  const { hits, overallRate } = compareSources(left.content, [
    { id: right.id, courseId, library: 'SELF', sourceType: right.label, title: right.title, text: right.content }
  ]);
  const highlights = new Map<number, DedupHit>();
  for (const hit of hits) {
    const { sourceRange: { start, end }, ...match } = hit;
    const previous = highlights.get(start);
    if (previous && previous.similarity >= hit.similarity) continue;
    highlights.set(start, {
      ...match, start, end, sentence: hit.sourceSnippet, sourceTitle: left.title, sourceType: left.label, sourceSnippet: hit.sentence
    });
  }
  return { left, right, hits, overallRate, rightHits: [...highlights.values()] };
}

export function compareSources(content: string, sources: DedupSource[]) {
  const indexed = sources.flatMap((source) => segments(source.text).map((part) => ({
    source, original: part.text, start: part.start, end: part.end, text: normalize(part.text), grams: grams(part.text)
  })).filter((part) => part.text.length >= 8));
  const hits: (DedupHit & { sourceRange: { start: number; end: number } })[] = [];
  segments(content).forEach(({ text: sentence, start, end }, index) => {
    const normalized = normalize(sentence);
    if (normalized.length < 8) return;
    const sentenceGrams = grams(sentence);
    let best: typeof indexed[number] | undefined;
    let similarity = 0;
    for (const source of indexed) {
      let same = 0;
      sentenceGrams.forEach((gram) => { if (source.grams.has(gram)) same += 1; });
      const union = sentenceGrams.size + source.grams.size - same;
      const overlap = union ? same / union : 0;
      const included = source.text.includes(normalized) || normalized.includes(source.text);
      const score = included && source.text.length >= 8 ? Math.min(normalized.length, source.text.length) / normalized.length : overlap;
      if (score >= 0.62 && score > similarity) { best = source; similarity = score; }
    }
    if (best) {
      hits.push({
        id: `HIT-${index}`, library: best.source.library, sentence, start, end, sourceType: best.source.sourceType,
        sourceTitle: best.source.title, sourceSnippet: best.original, similarity: Math.round(similarity * 100) / 100,
        sourceRange: { start: best.start, end: best.end }
      });
    }
  });
  const matched = hits.reduce((sum, hit) => sum + normalize(hit.sentence).length * hit.similarity, 0);
  const overallRate = Math.round(matched / Math.max(1, normalize(content).length) * 1000) / 10;
  return { hits, overallRate, segmentRates: hits.map((hit, index) => ({ label: `相似段 ${index + 1}`, rate: Math.round(hit.similarity * 1000) / 10 })) };
}

function segments(text: string) {
  let cursor = 0;
  return text.split(/(?<=[。！？!?；;\n])/).flatMap((part) => {
    const trimmed = part.trim();
    const start = cursor + part.length - part.trimStart().length;
    cursor += part.length;
    return trimmed ? [{ text: trimmed, start, end: start + trimmed.length }] : [];
  });
}
function normalize(text: string) { return text.replace(/[\s\p{P}]/gu, '').toLowerCase(); }
function grams(text: string) { const clean = normalize(text); return new Set(Array.from({ length: Math.max(0, clean.length - 3) }, (_, index) => clean.slice(index, index + 4))); }
