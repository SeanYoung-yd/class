import type { DedupHit } from '@/types/domain';

export interface DedupHighlightToken {
  text: string;
  hit?: { id: string; rate: number; label: string };
}

export interface DedupParagraph {
  text: string;
  start: number;
  tokens: DedupHighlightToken[];
}

export function dedupRateLabel(similarity: number): string {
  return `相似 ${(similarity * 100).toFixed(0)}%`;
}

/** 优先使用数据层偏移；偏移失效时按命中句在正文中的真实位置重新定位。 */
export function resolveDedupHits(content: string, hits: DedupHit[]): DedupHit[] {
  return hits
    .flatMap((h) => {
      if (content.slice(h.start, h.end) === h.sentence) return [h];
      const at = content.indexOf(h.sentence);
      return at >= 0 ? [{ ...h, start: at, end: at + h.sentence.length }] : [];
    })
    .sort((a, b) => a.start - b.start || a.end - b.end);
}

/**
 * 按正文句号分段，并把每个命中切成独立高亮片段。
 * 同一段可以包含多个命中（D-01：现场勘验 76% 与保管链 66% 必须同时显示）。
 */
export function buildDedupParagraphs(content: string, hits: DedupHit[]): DedupParagraph[] {
  const paragraphs: { text: string; start: number }[] = [];
  let cursor = 0;
  for (const text of content.split(/(?<=。)/).filter(Boolean)) {
    paragraphs.push({ text, start: cursor });
    cursor += text.length;
  }
  const ranges = resolveDedupHits(content, hits);
  return paragraphs.map((p) => {
    const segEnd = p.start + p.text.length;
    const local = ranges.filter((h) => h.start >= p.start && h.start < segEnd);
    const tokens: DedupHighlightToken[] = [];
    let offset = 0;
    for (const h of local) {
      const relStart = Math.max(0, h.start - p.start);
      const relEnd = Math.min(p.text.length, h.end - p.start);
      if (relStart < offset || relEnd <= relStart) continue;
      if (relStart > offset) tokens.push({ text: p.text.slice(offset, relStart) });
      tokens.push({
        text: p.text.slice(relStart, relEnd),
        hit: { id: h.id, rate: h.similarity, label: dedupRateLabel(h.similarity) }
      });
      offset = relEnd;
    }
    if (offset < p.text.length) tokens.push({ text: p.text.slice(offset) });
    return { ...p, tokens };
  });
}
