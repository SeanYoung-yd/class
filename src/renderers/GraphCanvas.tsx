import { useMemo, useState } from 'react';
import type { GraphEdge, GraphForm, GraphNode } from '@/types/domain';
import { cx } from '@/components/ui';

const FORMS: { key: GraphForm; name: string; note: string }[] = [
  { key: 'direct', name: '知识导图', note: '中心向右发散，层级缩进' },
  { key: 'network', name: '网状图', note: '力导向布局，突出跨章节关联' },
  { key: 'tree', name: '树状图', note: '自上而下，按层级展开' },
  { key: 'timeline', name: '时间轴', note: '按章节顺序横向排列' },
  { key: 'ring', name: '环形图', note: '同心环按层级分布' },
  { key: 'matrix', name: '矩阵图', note: '行=章节，列=层级' },
  { key: 'fishbone', name: '鱼骨图', note: '主干 + 分支关联' },
  { key: 'ladder', name: '思维阶梯', note: '阶梯递进布局' }
];
export { FORMS };

function layout(nodes: GraphNode[], edges: GraphEdge[], form: GraphForm) {
  const W = 1120, H = 680, cx0 = W / 2, cy0 = H / 2;
  const pos = new Map<string, { x: number; y: number }>();
  const byLevel: Record<number, GraphNode[]> = {};
  nodes.forEach((n) => { (byLevel[n.level] ??= []).push(n); });
  const levels = Object.keys(byLevel).map(Number).sort((a, b) => a - b);
  if (form === 'direct') {
    nodes.forEach((n) => {
      const sibs = byLevel[n.level]; const idx = sibs.indexOf(n);
      const x = 110 + n.level * 260; const y = 80 + (idx + 1) * (H - 120) / (sibs.length + 1) + (n.level % 2 ? 8 : 0);
      pos.set(n.id, { x, y });
    });
  } else if (form === 'tree') {
    nodes.forEach((n) => {
      const sibs = byLevel[n.level]; const idx = sibs.indexOf(n);
      const x = 60 + (idx + 1) * (W - 100) / (sibs.length + 1);
      const y = 70 + n.level * 175;
      pos.set(n.id, { x, y });
    });
  } else if (form === 'network') {
    const root = nodes.find((n) => n.level === 0);
    if (root) pos.set(root.id, { x: cx0, y: cy0 });
    levels.filter((l) => l > 0).forEach((l, li) => {
      const arr = byLevel[l]; const r = 130 + li * 105;
      arr.forEach((n, i) => {
        const angle = (i / arr.length) * Math.PI * 2 + li * 0.5;
        pos.set(n.id, { x: cx0 + Math.cos(angle) * r, y: cy0 + Math.sin(angle) * r * 0.78 });
      });
    });
  } else if (form === 'timeline') {
    nodes.forEach((n) => {
      const sibs = byLevel[n.level]; const idx = sibs.indexOf(n);
      pos.set(n.id, { x: 70 + (idx + 1) * (W - 120) / (sibs.length + 1), y: 140 + n.level * 145 });
    });
  } else if (form === 'ring') {
    levels.forEach((l, li) => {
      const arr = byLevel[l]; const r = 40 + li * 95;
      arr.forEach((n, i) => {
        const angle = (i / Math.max(1, arr.length)) * Math.PI * 2 - Math.PI / 2;
        pos.set(n.id, { x: cx0 + Math.cos(angle) * r, y: cy0 + Math.sin(angle) * r });
      });
    });
  } else if (form === 'matrix') {
    const cols = levels.length; const rows = Math.max(...levels.map((l) => byLevel[l].length));
    nodes.forEach((n) => {
      const col = levels.indexOf(n.level); const idx = byLevel[n.level].indexOf(n);
      pos.set(n.id, { x: 70 + col * ((W - 140) / Math.max(1, cols - 1)), y: 60 + idx * ((H - 120) / Math.max(1, rows - 1)) });
    });
  } else if (form === 'fishbone') {
    nodes.forEach((n) => {
      const sibs = byLevel[n.level]; const idx = sibs.indexOf(n);
      if (n.level === 0) pos.set(n.id, { x: 90, y: 340 });
      else if (n.level === 1) pos.set(n.id, { x: 250 + idx * 180, y: 150 + (idx % 2) * 380 });
      else if (n.level === 2) pos.set(n.id, { x: 260 + idx * 70, y: 250 + (idx % 2) * 190 });
      else pos.set(n.id, { x: 320 + idx * 14, y: 330 + (idx % 5) * 18 });
    });
  } else {
    nodes.forEach((n) => {
      const sibs = byLevel[n.level]; const idx = sibs.indexOf(n);
      pos.set(n.id, { x: 80 + n.level * 230 + (idx % 3) * 40, y: 110 + idx * 62 - n.level * 20 });
    });
  }
  return pos;
}

export function GraphCanvas({ nodes, edges, form, selectedId, onSelect, height = 560, zoom = 1, onZoom }: { nodes: GraphNode[]; edges: GraphEdge[]; form: GraphForm; selectedId?: string | null; onSelect?: (id: string) => void; height?: number; zoom?: number; onZoom?: (z: number) => void }) {
  const pos = useMemo(() => layout(nodes, edges, form), [nodes, edges, form]);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  return <div className="canvas-wrap">
    <div className="canvas-toolbar no-print">
      <button className="btn btn-sm" onClick={() => onZoom?.(Math.min(2, zoom + 0.15))} aria-label="放大">放大 +</button>
      <button className="btn btn-sm" onClick={() => onZoom?.(Math.max(0.5, zoom - 0.15))} aria-label="缩小">缩小 −</button>
      <button className="btn btn-sm" onClick={() => { onZoom?.(1); setPan({ x: 0, y: 0 }); }}>复位</button>
      <span className="caption" style={{ alignSelf: 'center', padding: '0 4px' }}>{Math.round(zoom * 100)}%</span>
    </div>
    <div className="canvas-note">SVG 图谱 · {FORMS.find((f) => f.key === form)?.name}</div>
    <svg viewBox="0 0 1120 680" style={{ width: '100%', height, background: '#F8FAFD', cursor: drag ? 'grabbing' : 'grab' }} role="img" aria-label={`知识图谱，${nodes.length} 个节点，${edges.length} 条关系`}
      onMouseDown={(e) => setDrag({ x: e.clientX - pan.x, y: e.clientY - pan.y })} onMouseMove={(e) => { if (drag) setPan({ x: e.clientX - drag.x, y: e.clientY - drag.y }); }} onMouseUp={() => setDrag(null)} onMouseLeave={() => setDrag(null)}>
      <g transform={`translate(${pan.x},${pan.y}) scale(${zoom})`}>
        {edges.map((e) => { const a = pos.get(e.sourceId), b = pos.get(e.targetId); if (!a || !b) return null; const cross = e.relationType === 'related'; return <line key={e.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={cross ? '#C9A227' : '#C4D3E4'} strokeWidth={cross ? 1.4 : 1} strokeDasharray={cross ? '5 4' : undefined} />; })}
        {nodes.map((n) => {
          const p = pos.get(n.id); if (!p) return null;
          const selected = selectedId === n.id; const r = n.level === 0 ? 24 : n.level === 1 ? 18 : n.level === 2 ? 12 : 6;
          const fill = (n.style?.fill as string) ?? (n.level === 0 ? '#1B4F8A' : n.level === 1 ? '#2A67A8' : n.level === 2 ? '#6F97C4' : '#B9D2EA');
          const showLabel = n.level <= 2 || selected;
          return <g key={n.id} transform={`translate(${p.x},${p.y})`} onClick={(e) => { e.stopPropagation(); onSelect?.(n.id); }} style={{ cursor: 'pointer' }} role="button" tabIndex={0} aria-label={n.name} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect?.(n.id); } }}>
            <circle r={r + (selected ? 4 : 0)} fill={selected ? '#FFF6D8' : 'transparent'} stroke={selected ? '#C9A227' : 'transparent'} strokeWidth="3" />
            <circle r={r} fill={fill} stroke="#fff" strokeWidth="1.4" />
            {showLabel && <text x={n.level === 0 ? 32 : 12} y={4} fontSize={n.level === 0 ? 15 : n.level === 1 ? 12.5 : 11} fill="#1F2937" fontWeight={n.level <= 1 ? 650 : 400} style={{ paintOrder: 'stroke', stroke: '#F8FAFD', strokeWidth: 4, strokeLinejoin: 'round' }}>{n.name.length > 26 ? `${n.name.slice(0, 26)}…` : n.name}</text>}
          </g>;
        })}
      </g>
    </svg>
  </div>;
}

export function GraphListTable({ nodes, onSelect }: { nodes: GraphNode[]; onSelect?: (id: string) => void }) {
  return <div className="table-wrap" style={{ maxHeight: 300, overflowY: 'auto' }}><table className="data"><caption>图谱节点列表（无障碍替代视图）</caption><thead><tr><th scope="col">ID</th><th scope="col">名称</th><th scope="col">层级</th><th scope="col">来源知识点</th><th scope="col">操作</th></tr></thead><tbody>{nodes.map((n) => <tr key={n.id}><td className="mono">{n.id}</td><td>{n.name}</td><td>{n.level}</td><td className="mono">{n.sourceKpId ?? '—'}</td><td>{onSelect && <button className="link-btn" onClick={() => onSelect(n.id)}>定位</button>}</td></tr>)}</tbody></table></div>;
}
