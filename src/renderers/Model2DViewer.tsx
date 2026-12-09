import { useEffect, useRef, useState } from 'react';
import { DemoBadge } from '@/components/ui';

export interface Hotspot { id: string; name: string; x: number; y: number; z: number; intro: string; media: string }
export function Model2DViewer({ hotspots, title, onSelect, selectedId, height = 440 }: { hotspots: Hotspot[]; title: string; onSelect?: (h: Hotspot) => void; selectedId?: string | null; height?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [rotation, setRotation] = useState(0.4);
  const [zoom, setZoom] = useState(1);
  const [drag, setDrag] = useState<{ x: number; rot: number } | null>(null);
  const [auto, setAuto] = useState(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  useEffect(() => {
    const c = ref.current; if (!c) return; const ctx = c.getContext('2d'); if (!ctx) return;
    const W = c.width, H = c.height; ctx.clearRect(0, 0, W, H);
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#F4F8FC'); g.addColorStop(1, '#E5EEF7'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#D5E1EE'; for (let i = 0; i < 14; i += 1) { ctx.beginPath(); ctx.moveTo(0, i * 34); ctx.lineTo(W, i * 34); ctx.stroke(); }
    const cx = W / 2, cy = H / 2 + 20, base = 120 * zoom;
    // iso box
    const w = base * 1.5, h = base, d = base * 0.55;
    ctx.save(); ctx.translate(cx, cy);
    ctx.fillStyle = 'rgba(27,79,138,.18)'; ctx.strokeStyle = 'rgba(27,79,138,.55)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(w / 2, -h / 2); ctx.lineTo(w / 2 + d, -h / 2 + d * 0.7); ctx.lineTo(-w / 2 + d, -h / 2 + d * 0.7); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(-w / 2, h / 2); ctx.lineTo(w / 2, h / 2); ctx.lineTo(w / 2, -h / 2); ctx.closePath(); ctx.fillStyle = 'rgba(27,79,138,.28)'; ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(42,103,168,.22)'; ctx.fillRect(-w / 2 + 14, -h / 2 + 14, w - 28, h - 28);
    ctx.restore();
    // hotspots projected
    hotspots.forEach((hs) => {
      const rx = hs.x * Math.cos(rotation) - hs.z * Math.sin(rotation);
      const rz = hs.x * Math.sin(rotation) + hs.z * Math.cos(rotation);
      const px = cx + rx * base * 1.45 + rz * base * 0.32;
      const py = cy + hs.y * base * 0.85 - rz * base * 0.22;
      const active = selectedId === hs.id;
      ctx.beginPath(); ctx.arc(px, py, active ? 12 : 8, 0, Math.PI * 2); ctx.fillStyle = active ? 'rgba(201,162,39,.9)' : 'rgba(201,162,39,.62)'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#7A5C00'; ctx.font = '10px sans-serif'; ctx.fillText(hs.name.slice(0, 10), px + 12, py + 3);
    });
    ctx.fillStyle = '#5B6675'; ctx.font = '10px sans-serif'; ctx.fillText('Canvas 2.5D 等效呈现 · 非真实 3D 模型 / 非真实识别', 14, H - 12);
    ctx.fillStyle = '#9AA4B2'; ctx.textAlign = 'right'; ctx.fillText(`旋转 ${(rotation * 57.3).toFixed(0)}° · 缩放 ${zoom.toFixed(2)}×`, W - 14, H - 12); ctx.textAlign = 'left';
  }, [hotspots, rotation, zoom, selectedId]);
  useEffect(() => { if (!auto) return; const t = setInterval(() => setRotation((r) => r + 0.015), 120); return () => clearInterval(t); }, [auto]);
  return <div className="canvas-wrap">
    <div className="canvas-toolbar">
      <button className="btn btn-sm" onClick={() => setRotation((r) => r - 0.35)} aria-label="向左旋转">左旋</button>
      <button className="btn btn-sm" onClick={() => setRotation((r) => r + 0.35)} aria-label="向右旋转">右旋</button>
      <button className="btn btn-sm" onClick={() => setZoom((z) => Math.min(2, z + 0.15))} aria-label="放大">放大 +</button>
      <button className="btn btn-sm" onClick={() => setZoom((z) => Math.max(0.5, z - 0.15))} aria-label="缩小">缩小 −</button>
      <button className="btn btn-sm" onClick={() => { setRotation(0.4); setZoom(1); }}>复位</button>
      <button className="btn btn-sm" onClick={() => setAuto((v) => !v)} aria-pressed={auto}>{auto ? '停止轮播' : '自动轮播'}</button>
    </div>
    <div className="canvas-note">等效呈现（2.5D）</div>
    <canvas ref={ref} width={860} height={Math.round(height * 1.4)} style={{ width: '100%', height, touchAction: 'none', cursor: drag ? 'grabbing' : 'grab' }}
      role="img" aria-label={`${title} 2.5D 模型，${hotspots.length} 个热点`}
      onMouseDown={(e) => setDrag({ x: e.clientX, rot: rotation })} onMouseMove={(e) => { if (drag) setRotation(drag.rot + (e.clientX - drag.x) * 0.01); }} onMouseUp={() => setDrag(null)} onMouseLeave={() => setDrag(null)}
      onTouchStart={(e) => { const t = e.touches[0]; setDrag({ x: t.clientX, rot: rotation }); }} onTouchMove={(e) => { if (drag && e.touches[0]) setRotation(drag.rot + (e.touches[0].clientX - drag.x) * 0.01); }} onTouchEnd={() => setDrag(null)} />
    <div style={{ padding: 10, background: '#fff', borderTop: '1px solid var(--color-border)' }}><DemoBadge type="演示模型 / 等效呈现" /> <span className="caption">热点列表位于页面右侧，键盘可选择；旋转/缩放按钮替代手势。</span></div>
  </div>;
}
