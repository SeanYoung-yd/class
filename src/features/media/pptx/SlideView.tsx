import { useMediaUrl } from '../useMediaUrl';
import type { PositionedBlock, PositionedSlide } from './parsePptx';

function SlideBlock({ block }: { block: PositionedBlock }) {
  const source = useMediaUrl(block.src);
  const largest = Math.max(1, ...(block.rows ?? []).slice(1).flatMap((row) => row.slice(1).map(Number)).filter(Number.isFinite));
  const box = block.box;
  return <div style={{ position: box ? 'absolute' : 'relative', left: box && `${box.x}%`, top: box && `${box.y}%`, width: box && `${box.width}%`, height: box && `${box.height}%`, overflow: 'auto', color: block.color, background: block.fill, fontSize: `${block.fontSize ?? 2.4}cqw`, fontWeight: block.bold ? 700 : 400, textAlign: block.centered ? 'center' : 'start', whiteSpace: 'pre-wrap' }}>
    {block.type === 'text' && block.text}
    {block.type === 'image' && source && <img src={source} alt={block.alt ?? '课件图片'} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />}
    {block.type === 'table' && block.chart && <div style={{ display: 'flex', height: '100%', gap: '3%', alignItems: 'end', padding: '4%' }}>{block.rows?.slice(1).map((row, i) => <div key={i} style={{ flex: 1, height: '100%', display: 'flex', alignItems: 'end', gap: 2, position: 'relative', paddingBottom: '1.2em' }}>{row.slice(1).map((value, j) => <div key={j} title={`${block.rows?.[0]?.[j + 1]} ${value}`} style={{ background: ['#1668DC', '#389E0D', '#D46B08', '#7048B1'][j % 4], flex: 1, height: `${Math.max(0, Number(value) / largest * 100)}%` }} />)}<span style={{ position: 'absolute', bottom: 0, fontSize: '.68em' }}>{row[0]}</span></div>)}</div>}
    {block.type === 'table' && !block.chart && <table className="data" style={{ width: '100%', fontSize: '.68em' }}><tbody>{block.rows?.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody></table>}
  </div>;
}

export function SlideView({ slide }: { slide?: PositionedSlide }) {
  if (!slide) return null;
  return <div style={{ aspectRatio: slide.aspect ?? 16 / 9, background: slide.background ?? '#fff', position: 'relative', containerType: 'inline-size', border: '1px solid #D9D9D9', overflow: 'hidden' }} aria-label={slide.title}>
    {slide.blocks.map((block, i) => <SlideBlock key={i} block={block} />)}
  </div>;
}
