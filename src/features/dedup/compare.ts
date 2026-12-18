import type { DB, DedupHit } from '@/types/domain';

export interface DedupSource { id: string; courseId: string; library: string; sourceType: string; title: string; text: string }

export function importedDedupSources(db: DB): DedupSource[] {
  return (db.meta as DB['meta'] & { dedupSources?: DedupSource[] }).dedupSources ?? [];
}

export function compareAssignment(db: DB, cid: string, content: string, library: string, excludeId?: string) {
  const sources: DedupSource[] = db.assignments.filter((a) => a.courseId === cid && a.id !== excludeId)
    .map((a) => ({ id: a.id, courseId: cid, library: 'SELF', sourceType: '自建库', title: a.title, text: a.content }));
  db.documents.filter((d) => d.courseId === cid).forEach((d) => d.chunks.forEach((chunk) => sources.push({ id: chunk.id, courseId: cid, library: 'SELF', sourceType: '自建库', title: `${d.name} · ${chunk.title}`, text: chunk.content })));
  db.literatures.filter((l) => l.courseId === cid).forEach((l) => l.pages.forEach((page) => sources.push({ id: `${l.id}-${page.pageNo}`, courseId: cid, library: 'SELF', sourceType: '自建库', title: `${l.title} · 第 ${page.pageNo} 页`, text: page.paragraphs.join('\n') })));
  sources.push(...importedDedupSources(db).filter((source) => source.courseId === cid));
  return compareSources(content, sources.filter((s) => library === 'ALL' || s.library === library));
}

export function compareSources(content: string, sources: DedupSource[]) {
  const indexed = sources.flatMap((source) => split(source.text).map((part) => ({ source, original: part, text: normalize(part), grams: grams(part) })).filter((part) => part.text.length >= 8));
  const hits: DedupHit[] = [];
  let cursor = 0;
  split(content).forEach((sentence, index) => {
    const start = content.indexOf(sentence, cursor);
    cursor = start + sentence.length;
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
    if (best) hits.push({ id: `HIT-${index}`, library: best.source.library, sentence, start, end: cursor, sourceType: best.source.sourceType, sourceTitle: best.source.title, sourceSnippet: best.original, similarity: Math.round(similarity * 100) / 100 });
  });
  const matched = hits.reduce((sum, hit) => sum + normalize(hit.sentence).length * hit.similarity, 0);
  const overallRate = Math.round(matched / Math.max(1, normalize(content).length) * 1000) / 10;
  return { hits, overallRate, segmentRates: hits.map((hit, index) => ({ label: `相似段 ${index + 1}`, rate: Math.round(hit.similarity * 1000) / 10 })) };
}

function split(text: string) { return text.split(/(?<=[。！？!?；;\n])/).map((part) => part.trim()).filter(Boolean); }
function normalize(text: string) { return text.replace(/[\s\p{P}]/gu, '').toLowerCase(); }
function grams(text: string) { const clean = normalize(text); return new Set(Array.from({ length: Math.max(0, clean.length - 3) }, (_, index) => clean.slice(index, index + 4))); }
