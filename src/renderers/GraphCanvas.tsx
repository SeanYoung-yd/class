import { useId, useMemo, useRef, useState } from 'react';
import type { GraphEdge, GraphForm, GraphNode } from '@/types/domain';
import './GraphCanvas.css';

export const RELATION_STYLES: Record<string, { color: string; dash?: string; directed?: boolean }> = {
  prerequisite: { color: '#1D61A0', directed: true },
  successor: { color: '#1B775E', dash: '8 3', directed: true },
  related: { color: '#98701C', dash: '5 4' },
  custom: { color: '#8050A3', dash: '2 3' },
};

function nodeRadius(level: number) {
  return level === 0 ? 24 : level === 1 ? 18 : level === 2 ? 12 : 6;
}

const FORMS: { key: GraphForm; name: string; note: string }[] = [
  { key: 'direct', name: '知识导图', note: '按章节向右展开，选择小节查看知识点' },
  { key: 'network', name: '网状图', note: '力导向布局，突出跨章节关联' },
  { key: 'tree', name: '树状图', note: '自上而下，按层级展开' },
  { key: 'timeline', name: '时间轴', note: '按章节顺序横向排列' },
  { key: 'ring', name: '环形图', note: '同心环按层级分布' },
  { key: 'matrix', name: '矩阵图', note: '行=章节，列=层级' },
  { key: 'fishbone', name: '鱼骨图', note: '主干 + 分支关联' },
  { key: 'ladder', name: '思维阶梯', note: '阶梯递进布局' }
];
export { FORMS };

type Point = { x: number; y: number };
const GUIDE_WIDTH = 1000;
const GUIDE_COLUMNS = [137, 377, 607, 852];
const GUIDE_BOXES = [204, 174, 184, 246];

function guideLayout(nodes: GraphNode[], openSection: string | null) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const children = new Map<string, GraphNode[]>();
  const roots: GraphNode[] = [];
  for (const node of nodes) {
    const parent = node.parentId ? byId.get(node.parentId) : undefined;
    if (!parent || parent.level >= node.level) {
      roots.push(node);
      continue;
    }
    const siblings = children.get(parent.id) ?? [];
    siblings.push(node);
    children.set(parent.id, siblings);
  }

  const pos = new Map<string, Point>();
  let row = 0;
  function place(node: GraphNode): number {
    const branch = (children.get(node.id) ?? []).filter((child) => child.level < 3);
    const rows = branch.map(place);
    const position = rows.length ? (rows[0] + rows[rows.length - 1]) / 2 : row++;
    pos.set(node.id, { x: GUIDE_COLUMNS[Math.min(node.level, 3)], y: position });
    return position;
  }
  roots.forEach(place);
  const overviewHeight = Math.max(460, row * 34 + 46);
  const step = Math.min(50, (overviewHeight - 70) / Math.max(1, row - 1));
  const top = (overviewHeight - (row - 1) * step) / 2;
  pos.forEach((point) => { point.y = top + point.y * step; });
  const section = openSection ? pos.get(openSection) : undefined;
  const leaves = openSection ? (children.get(openSection) ?? []).filter((node) => node.level >= 3) : [];
  const leafSpacing = 33;
  const span = Math.max(0, leaves.length - 1) * leafSpacing;
  const height = Math.max(overviewHeight, span + 64);
  if (section && leaves.length) {
    const start = Math.min(Math.max(32, section.y - span / 2), height - span - 32);
    leaves.forEach((leaf, index) => pos.set(leaf.id, { x: GUIDE_COLUMNS[3], y: start + index * leafSpacing }));
  }
  return { pos, byId, children, height };
}

function layout(nodes: GraphNode[], form: GraphForm) {
  const W = 1120, H = 680, cx0 = W / 2, cy0 = H / 2;
  const pos = new Map<string, { x: number; y: number }>();
  const byLevel: Record<number, GraphNode[]> = {};
  nodes.forEach((n) => { (byLevel[n.level] ??= []).push(n); });
  const levels = Object.keys(byLevel).map(Number).sort((a, b) => a - b);
  if (form === 'tree') {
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

export function GraphCanvas({ nodes, edges, form, selectedId, pressedIds, onSelect, height = 560, zoom = 1, onZoom }: { nodes: GraphNode[]; edges: GraphEdge[]; form: GraphForm; selectedId?: string | null; pressedIds?: readonly string[]; onSelect?: (id: string) => void; height?: number; zoom?: number; onZoom?: (z: number) => void }) {
  const markerId = useId();
  const [openSection, setOpenSection] = useState<string | null>(null);
  const [localZoom, setLocalZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [drag, setDrag] = useState<Point | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const selectedLeaf = form === 'direct' ? nodes.find((node) => node.id === selectedId && node.level >= 3) : undefined;
  const expanded = selectedLeaf?.parentId ?? openSection;
  const guide = useMemo(() => form === 'direct' ? guideLayout(nodes, expanded) : null, [form, nodes, expanded]);
  const pos = useMemo(() => guide?.pos ?? layout(nodes, form), [guide, nodes, form]);
  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const edgeOffsets = useMemo(() => {
    const pairs = new Map<string, GraphEdge[]>();
    for (const edge of edges) {
      const key = JSON.stringify([edge.sourceId, edge.targetId].sort());
      const group = pairs.get(key) ?? [];
      group.push(edge);
      pairs.set(key, group);
    }
    return new Map([...pairs.values()].flatMap((group) => group.map((edge, index) => [
      edge.id, (index - (group.length - 1) / 2) * 18 * (edge.sourceId < edge.targetId ? 1 : -1)
    ])));
  }, [edges]);
  const scale = onZoom ? zoom : localZoom;
  const changeZoom = onZoom ?? setLocalZoom;

  function pointInCanvas(event: React.MouseEvent<SVGSVGElement>) {
    const matrix = svgRef.current?.getScreenCTM();
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix?.inverse());
  }

  function selectNode(node: GraphNode) {
    if (guide?.children.get(node.id)?.some((child) => child.level >= 3)) {
      setOpenSection(expanded === node.id ? null : node.id);
    }
    onSelect?.(node.id);
  }

  return <div className="graph-canvas">
    <div className="canvas-toolbar no-print">
      <button type="button" className="btn btn-sm" onClick={() => changeZoom(Math.min(2, scale + 0.15))} aria-label="放大">放大 +</button>
      <button type="button" className="btn btn-sm" onClick={() => changeZoom(Math.max(0.5, scale - 0.15))} aria-label="缩小">缩小 −</button>
      <button type="button" className="btn btn-sm" onClick={() => { changeZoom(1); setPan({ x: 0, y: 0 }); viewport.current?.scrollTo(0, 0); }}>复位</button>
      <span className="canvas-scale caption">{Math.round(scale * 100)}%</span>
      {guide && <span className="canvas-guidance caption">选择小节查看知识点，窄屏可横向滑动</span>}
    </div>
    <div className="graph-canvas-viewport" ref={viewport} style={{ maxHeight: height }}>
    <svg ref={svgRef} className={guide ? 'graph-canvas-guide' : undefined} viewBox={guide ? `0 0 ${GUIDE_WIDTH} ${guide.height}` : '0 0 1120 680'} style={{ height: guide ? Math.max(height, Math.round(guide.height * .84)) : height, cursor: drag ? 'grabbing' : 'grab' }} role="group" aria-label={`知识图谱，${nodes.length} 个节点，${edges.length} 条关系`}
      onMouseDown={(event) => {
        if (event.button !== 0 || (event.target as Element).closest('[role="button"]')) return;
        const point = pointInCanvas(event);
        setDrag({ x: point.x - pan.x, y: point.y - pan.y });
      }} onMouseMove={(event) => {
        if (!drag) return;
        const point = pointInCanvas(event);
        setPan({ x: point.x - drag.x, y: point.y - drag.y });
      }} onMouseUp={() => setDrag(null)} onMouseLeave={() => setDrag(null)}>
      <defs>
        {Object.entries(RELATION_STYLES).filter(([, style]) => style.directed).map(([type, style]) => (
          <marker key={type} id={`${markerId}-${type}`} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto" markerUnits="userSpaceOnUse">
            <path d="M1,1 L7,4 L1,7 Z" fill={style.color} />
          </marker>
        ))}
      </defs>
      <g transform={`translate(${pan.x},${pan.y}) scale(${scale})`}>
        {edges.map((edge) => {
          const a = pos.get(edge.sourceId), b = pos.get(edge.targetId);
          const source = nodeById.get(edge.sourceId), target = nodeById.get(edge.targetId);
          if (!a || !b || !source || !target) return null;
          const relation = RELATION_STYLES[edge.relationType];
          const stroke = relation?.color ?? (guide && edge.sourceId === expanded ? '#5D85B1' : '#AABDD3');
          const x = b.x - a.x, y = b.y - a.y;
          const distance = Math.hypot(x, y);
          if (!distance) return null;
          const ux = x / distance, uy = y / distance;
          const offset = edgeOffsets.get(edge.id) ?? 0;
          let from = { x: a.x, y: a.y };
          let to = { x: b.x, y: b.y };
          if (guide) {
            const fromWidth = GUIDE_BOXES[Math.min(source.level, 3)];
            const toWidth = GUIDE_BOXES[Math.min(target.level, 3)];
            const side = (width: number) => Math.min(width / 2 / Math.abs(ux), 14 / Math.abs(uy));
            const start = side(fromWidth), end = side(toWidth) + (relation?.directed ? 2 : 0);
            from = { x: a.x + ux * start, y: a.y + uy * start };
            to = { x: b.x - ux * end, y: b.y - uy * end };
          } else if (relation?.directed) {
            const inset = Math.min(nodeRadius(target.level) + 3, distance / 2);
            to = { x: b.x - ux * inset, y: b.y - uy * inset };
          }
          const cx = (from.x + to.x) / 2 - uy * offset;
          const cy = (from.y + to.y) / 2 + ux * offset;
          const path = guide && !offset && edge.relationType === 'contains'
            ? `M${from.x},${from.y} C${cx},${from.y} ${cx},${to.y} ${to.x},${to.y}`
            : `M${from.x},${from.y} Q${cx},${cy} ${to.x},${to.y}`;
          return <path key={edge.id} d={path} fill="none" stroke={stroke} strokeWidth={relation ? 1.8 : 1.4} strokeDasharray={relation?.dash}
            markerEnd={relation?.directed ? `url(#${markerId}-${edge.relationType})` : undefined}>
            <title>{source.name} · {edge.label} · {target.name}</title>
          </path>;
        })}
        {nodes.map((n) => {
          const p = pos.get(n.id); if (!p) return null;
          const selected = selectedId === n.id || !!pressedIds?.includes(n.id); const r = nodeRadius(n.level);
          const fill = (n.style?.fill as string) ?? (n.level === 0 ? '#1B4F8A' : n.level === 1 ? '#2A67A8' : n.level === 2 ? '#6F97C4' : '#B9D2EA');
          const showLabel = n.level <= 2 || selected;
          const leafCount = guide?.children.get(n.id)?.filter((child) => child.level >= 3).length ?? 0;
          const width = GUIDE_BOXES[Math.min(n.level, 3)];
          const parentName = n.parentId ? guide?.byId.get(n.parentId)?.name : undefined;
          const prefix = parentName ? `${parentName}·` : '';
          const name = n.level >= 3 && prefix && n.name.startsWith(prefix) ? n.name.slice(prefix.length) : n.name;
          const limit = n.level >= 3 ? 16 : 9;
          const label = name.length > limit ? `${name.slice(0, limit)}…` : name;
          return <g key={n.id} className={`graph-node${selected ? ' is-selected' : ''}`} transform={`translate(${p.x},${p.y})`} onClick={() => selectNode(n)} role="button" tabIndex={0} aria-label={n.name} aria-pressed={pressedIds ? pressedIds.includes(n.id) : undefined} aria-expanded={leafCount ? expanded === n.id : undefined} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectNode(n); } }}>
            <title>{n.name}{leafCount ? ` · ${leafCount} 个知识点` : ''}</title>
            {guide ? <>
              <rect className={`guide-node guide-node-${Math.min(n.level, 3)}`} x={-width / 2} y={-14} width={width} height={28} rx={7} />
              <circle cx={-width / 2 + 11} r={3.5} fill={n.level === 0 && !n.style?.fill ? '#C9DBF2' : fill} />
              <text className={n.level === 0 ? 'guide-root-label' : 'guide-label'} x={-width / 2 + 20} y={4} fontWeight={n.level < 2 ? 650 : 500}>{label}</text>
              {!!leafCount && <>
                <rect className="guide-count-badge" x={width / 2 - 44} y={-9} width={36} height={18} rx={9} />
                <text className="guide-count" textAnchor="middle" x={width / 2 - 32} y={4}>{leafCount}</text>
                <path className="guide-chevron" d={expanded === n.id ? 'M-3,1 L0,-2 L3,1' : 'M-1,-3 L2,0 L-1,3'} transform={`translate(${width / 2 - 16},0)`} />
              </>}
            </> : <>
              <circle className="graph-node-outline" r={r + 4} fill={selected ? '#FFF6D8' : 'transparent'} stroke={selected ? '#98701C' : 'transparent'} strokeWidth="2" />
              <circle r={r} fill={fill} stroke="#fff" strokeWidth="1.4" />
              {showLabel && <text x={n.level === 0 ? 32 : 12} y={4} fontSize={n.level === 0 ? 15 : n.level === 1 ? 12.5 : 11} fill="#1F2937" fontWeight={n.level <= 1 ? 650 : 400} style={{ paintOrder: 'stroke', stroke: '#F8FAFD', strokeWidth: 4, strokeLinejoin: 'round' }}>{n.name.length > 26 ? `${n.name.slice(0, 26)}…` : n.name}</text>}
            </>}
          </g>;
        })}
      </g>
    </svg>
    </div>
  </div>;
}

export function GraphListTable({ nodes, onSelect }: { nodes: GraphNode[]; onSelect?: (id: string) => void }) {
  return <div className="table-wrap" style={{ maxHeight: 300, overflowY: 'auto' }}><table className="data"><caption>图谱节点列表（无障碍替代视图）</caption><thead><tr><th scope="col">ID</th><th scope="col">名称</th><th scope="col">层级</th><th scope="col">来源知识点</th><th scope="col">操作</th></tr></thead><tbody>{nodes.map((n) => <tr key={n.id}><td className="mono">{n.id}</td><td>{n.name}</td><td>{n.level}</td><td className="mono">{n.sourceKpId ?? '—'}</td><td>{onSelect && <button className="link-btn" onClick={() => onSelect(n.id)}>定位</button>}</td></tr>)}</tbody></table></div>;
}
