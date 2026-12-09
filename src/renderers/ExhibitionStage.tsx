import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExhibitionBoard } from '@/types/domain';
import { DemoBadge } from '@/components/ui';

export function ExhibitionStage({ boards, height = 520, compact = false, onBoard }: { boards: ExhibitionBoard[]; height?: number; compact?: boolean; onBoard?: (b: ExhibitionBoard | null) => void }) {
  const path = boards.filter((b) => b.pathOrder != null).sort((a, b) => (a.pathOrder ?? 0) - (b.pathOrder ?? 0));
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [index, setIndex] = useState(0);
  const [audioState, setAudioState] = useState<'idle' | 'playing' | 'unavailable'>('idle');
  const current = path[index] ?? null;

  const draw = useCallback((p: number) => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    const W = canvas.width, H = canvas.height;
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#1A3350'); g.addColorStop(0.55, '#0F233A'); g.addColorStop(1, '#081624'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // floor grid
    ctx.strokeStyle = 'rgba(120,170,220,.18)'; ctx.lineWidth = 1;
    for (let i = 0; i < 12; i += 1) { const y = H * 0.58 + i * 18; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    for (let i = 0; i < 18; i += 1) { const x = (i / 17) * W; ctx.beginPath(); ctx.moveTo(W / 2 + (x - W / 2) * 0.15, H * 0.52); ctx.lineTo(x, H); ctx.stroke(); }
    // path
    const pts = path.map((_, i) => ({ x: 120 + (i / Math.max(1, path.length - 1)) * (W - 240), y: H * 0.66 + Math.sin(i * 1.6) * 22 }));
    ctx.strokeStyle = 'rgba(201,162,39,.65)'; ctx.lineWidth = 3; ctx.setLineDash([8, 6]); ctx.beginPath(); pts.forEach((pt, i) => { if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y); }); ctx.stroke(); ctx.setLineDash([]);
    // boards
    path.forEach((b, i) => {
      const pt = pts[i]; const active = i === index; const bw = compact ? 80 : 120, bh = compact ? 58 : 84;
      ctx.fillStyle = active ? 'rgba(201,162,39,.28)' : 'rgba(255,255,255,.10)'; ctx.strokeStyle = active ? '#C9A227' : 'rgba(180,210,240,.5)'; ctx.lineWidth = active ? 2.5 : 1;
      roundRect(ctx, pt.x - bw / 2, pt.y - bh - 18, bw, bh, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = active ? '#FFF3CE' : '#D6E4F2'; ctx.font = `${compact ? 8 : 10}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText(b.title.slice(0, compact ? 8 : 12), pt.x, pt.y - bh + 10);
      ctx.fillStyle = active ? '#C9A227' : '#6F8FB2'; ctx.font = '9px sans-serif'; ctx.fillText(`路径 ${b.pathOrder}`, pt.x, pt.y - 22);
    });
    // visitor dot
    if (pts.length) {
      const seg = Math.min(pts.length - 1, Math.floor(p * (pts.length - 1))); const local = p * (pts.length - 1) - seg; const a = pts[seg], b = pts[Math.min(pts.length - 1, seg + 1)];
      const x = a.x + (b.x - a.x) * local, y = a.y + (b.y - a.y) * local;
      ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.fillStyle = 'rgba(201,162,39,.24)'; ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fillStyle = '#C9A227'; ctx.fill();
      ctx.strokeStyle = '#FFF6D8'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = '10px sans-serif'; ctx.textAlign = 'left'; ctx.fillText('EduCourse 智课平台 · 虚拟展厅（Canvas 2.5D 等效呈现）', 16, H - 14);
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.textAlign = 'right'; ctx.fillText('演示占位 · 非真实 3D', W - 16, H - 14);
  }, [path, index, compact]);

  useEffect(() => { draw(progress); }, [draw, progress]);
  useEffect(() => {
    const canvas = canvasRef.current; if (!canvas) return;
    const resize = () => { const ratio = Math.min(2, window.devicePixelRatio || 1); const rect = canvas.getBoundingClientRect(); canvas.width = Math.max(600, rect.width * ratio); canvas.height = height * ratio; canvas.style.height = `${height}px`; draw(progress); };
    resize(); window.addEventListener('resize', resize); return () => window.removeEventListener('resize', resize);
  }, [height, draw, progress]);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setProgress((p) => { const n = p + 0.006; if (n >= 1) { setPlaying(false); return 1; } return n; }), 100);
    return () => clearInterval(t);
  }, [playing]);
  useEffect(() => {
    if (!path.length) return;
    const i = Math.min(path.length - 1, Math.round(progress * (path.length - 1)));
    setIndex(i);
    onBoard?.(path[i] ?? null);
  }, [progress, path.length]);
  function speak() {
    if (!current) return;
    try {
      const synth = window.speechSynthesis;
      if (!synth) { setAudioState('unavailable'); return; }
      synth.cancel(); const u = new SpeechSynthesisUtterance(current.narration); u.lang = 'zh-CN'; u.rate = 0.95;
      u.onend = () => setAudioState('idle'); u.onerror = () => setAudioState('unavailable'); synth.speak(u); setAudioState('playing');
    } catch { setAudioState('unavailable'); }
  }
  function goto(i: number) { setProgress(i / Math.max(1, path.length - 1)); setPlaying(false); }
  return <div className="exhibition-stage" style={{ minHeight: height }}>
    <canvas ref={canvasRef} style={{ width: '100%', height }} aria-label="虚拟展厅 2.5D 场景" role="img" />
    <div className="exhibition-ui">
      <div className="exhibition-top">
        <div className="row"><span className="tag gold">等效呈现（2.5D）</span><DemoBadge type="演示旁白/文字稿" /></div>
        <div className="row" style={{ gap: 4 }}>
          <button className="btn btn-sm" onClick={() => setPlaying((v) => !v)} aria-label={playing ? '暂停导览' : '继续导览'}>{playing ? '暂停' : '继续'}</button>
          <button className="btn btn-sm" onClick={() => { setProgress(0); setPlaying(true); }}>重播</button>
          <button className="btn btn-sm" onClick={() => goto(Math.max(0, index - 1))} disabled={index <= 0}>上一展板</button>
          <button className="btn btn-sm" onClick={() => goto(Math.min(path.length - 1, index + 1))} disabled={index >= path.length - 1}>下一展板</button>
        </div>
      </div>
      <div className="exhibition-bottom">
        <div className="tour-panel">
          <div className="between"><h3>{current?.title ?? '展厅导览'}</h3><span className="caption">路径 {current?.pathOrder ?? '—'}/4</span></div>
          <p>{current?.narration ?? '启动导览后，移动至路径展板会触发旁白与文字。'}</p>
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn btn-sm" onClick={speak} disabled={audioState === 'playing'}>{audioState === 'playing' ? '旁白播放中…' : '播放旁白'}</button>
            <button className="btn btn-sm" onClick={() => { try { window.speechSynthesis?.cancel(); } catch { /* noop */ } setAudioState('idle'); }}>停止</button>
            <span className="caption">{audioState === 'unavailable' ? '语音不可用，文字稿始终可见' : '演示合成语音'}</span>
          </div>
          <div className="tour-progress"><span style={{ width: `${Math.round(progress * 100)}%` }} /></div>
          <div className="caption" style={{ marginTop: 4 }}>导览进度 {Math.round(progress * 100)}% · {playing ? '自动导览中' : '已暂停'} · 4 块路径展板</div>
        </div>
        <div className="board-strip" style={{ maxWidth: '55%' }}>{path.map((b, i) => <button key={b.id} className={`board-chip ${i === index ? 'active' : ''}`} onClick={() => goto(i)}>{b.pathOrder}. {b.title.slice(0, 8)}</button>)}</div>
      </div>
    </div>
  </div>;
}
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
