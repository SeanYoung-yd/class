import { useEffect, useRef, useState } from 'react';
import { DemoBadge } from '@/components/ui';

export function MediaPlayer({ durationSec, title, startSec = 0, endSec, onTime, subtitles = true, microcourse }: { durationSec: number; title: string; startSec?: number; endSec?: number; onTime?: (t: number) => void; subtitles?: boolean; microcourse?: boolean }) {
  const [time, setTime] = useState(startSec);
  const [playing, setPlaying] = useState(false);
  const [subtitleOn, setSubtitleOn] = useState(true);
  const [muted, setMuted] = useState(true);
  const ref = useRef<HTMLCanvasElement>(null);
  const limit = endSec ?? durationSec;
  useEffect(() => { setTime(startSec); }, [startSec]);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setTime((v) => { const n = v + 2; if (n >= limit) { setPlaying(false); return limit; } return n; }), 250);
    return () => clearInterval(t);
  }, [playing, limit]);
  useEffect(() => { onTime?.(time); draw(time); }, [time]);
  function draw(t: number) {
    const c = ref.current; if (!c) return; const ctx = c.getContext('2d'); if (!ctx) return;
    const W = c.width, H = c.height; const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#16324F'); g.addColorStop(1, '#0A1C2E'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(150,190,230,.14)'; for (let i = 0; i < 10; i += 1) { ctx.beginPath(); ctx.moveTo(0, 40 + i * 38); ctx.lineTo(W, 40 + i * 38); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.arc(W * 0.7, H * 0.36, 64, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.beginPath(); ctx.arc(W * 0.7, H * 0.36, 42, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#D6E4F2'; ctx.font = '600 15px sans-serif'; ctx.fillText(title, 18, 26);
    ctx.fillStyle = '#8FB0CF'; ctx.font = '10px sans-serif'; ctx.fillText('演示占位媒体 · Canvas 模拟播放器 · 非真实视频文件', 18, 42);
    ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = '11px sans-serif'; ctx.fillText(`画面帧 ${Math.floor(t / 2)} · ${fmt(t)} / ${fmt(durationSec)}`, 18, H - 40);
    // progress
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(18, H - 24, W - 36, 6);
    ctx.fillStyle = '#C9A227'; ctx.fillRect(18, H - 24, (Math.min(time, limit) / durationSec) * (W - 36), 6);
    if (startSec > 0) { ctx.fillStyle = 'rgba(201,162,39,.35)'; ctx.fillRect(18 + (startSec / durationSec) * (W - 36), H - 28, ((limit - startSec) / durationSec) * (W - 36), 14); }
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = '10px sans-serif'; ctx.textAlign = 'right'; ctx.fillText(`片段 ${fmt(startSec)}–${fmt(limit)}`, W - 18, H - 40); ctx.textAlign = 'left';
  }
  return <div className="canvas-wrap">
    <div className="canvas-note">演示占位媒体</div>
    <canvas ref={ref} width={960} height={420} style={{ width: '100%', height: 'auto', aspectRatio: '16/7' }} role="img" aria-label={`${title} 模拟播放器`} />
    <div style={{ padding: 12, background: '#fff', borderTop: '1px solid var(--color-border)' }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row">
          <button className="btn btn-sm btn-primary" onClick={() => setPlaying((v) => !v)} aria-label={playing ? '暂停' : '播放'}>{playing ? '暂停' : '播放'}</button>
          <button className="btn btn-sm" onClick={() => { setTime(startSec); setPlaying(false); }}>回到片段起点</button>
          <button className="btn btn-sm" onClick={() => setSubtitleOn((v) => !v)} aria-pressed={subtitleOn}>字幕 {subtitleOn ? '开' : '关'}</button>
          <button className="btn btn-sm" onClick={() => setMuted((v) => !v)} aria-pressed={muted}>{muted ? '静音' : '取消静音'}</button>
        </div>
        <div className="row"><DemoBadge type={microcourse ? '微课占位' : '演示占位媒体'} /><span className="caption">播放速度：演示 8×</span></div>
      </div>
      <label className="sr-only" htmlFor={`seek-${title}`}>播放进度</label>
      <input id={`seek-${title}`} className="range" type="range" min={startSec} max={durationSec} step={1} value={Math.min(time, durationSec)} onChange={(e) => { setTime(Number(e.target.value)); setPlaying(false); }} style={{ marginTop: 8 }} />
      <div className="between"><span className="caption">{fmt(time)} / {fmt(durationSec)}</span><span className="caption">片段 {fmt(startSec)} – {fmt(limit)}（{limit - startSec} 秒）</span></div>
      {subtitleOn && <div className="notice" style={{ marginTop: 8, textAlign: 'center' }} role="status">“现场保护是勘查工作的第一步，请先划定警戒范围并记录原始状态。”<span className="caption">（字幕 ≤14 字/行 · 未执行字幕扫描，未校验）</span></div>}
    </div>
  </div>;
}
export function fmt(sec: number) { const s = Math.max(0, Math.round(sec)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
