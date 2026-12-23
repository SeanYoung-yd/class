import type { DedupHit } from '@/types/domain';
import { buildDedupParagraphs } from './highlight';

export function DedupText({ content, hits }: { content: string; hits: DedupHit[] }) {
  return <article className="dedup-text">{buildDedupParagraphs(content, hits).map((paragraph, index) => <p key={index}>
    {paragraph.tokens.map((token, position) => token.hit
      ? <mark key={position} title={token.hit.label} data-density={token.hit.rate >= .9 ? 'highest' : token.hit.rate >= .75 ? 'high' : 'low'}>{token.text}</mark>
      : <span key={position}>{token.text}</span>)}
  </p>)}</article>;
}

export function DedupSources({ hits }: { hits: DedupHit[] }) {
  return hits.length ? <div className="stack dedup-sources">{hits.map((hit) => <details key={hit.id}>
    <summary>{hit.sourceType} · {hit.sourceTitle} · {(hit.similarity * 100).toFixed(0)}%</summary>
    <p>{hit.sentence}</p><blockquote>{hit.sourceSnippet}</blockquote>
  </details>)}</div> : <p className="muted">此范围内没有相似来源。</p>;
}
