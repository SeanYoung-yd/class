import { useEffect, useState } from 'react';
import type { VideoAsset } from '@/types/domain';
import { getMedia } from '@/lib/mediaStore';
import { MaterialBadge } from '@/components/ui';

export interface MeasuredMeta { durationSec: number; width: number; height: number; bitrateKbps: number }

export function MediaPlayer({ asset, title, startSec, endSec, onTime, onMeta }: {
  asset: VideoAsset; title?: string; startSec?: number; endSec?: number;
  onTime?: (t: number) => void; onMeta?: (m: MeasuredMeta) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [measured, setMeasured] = useState<MeasuredMeta | null>(asset.measured ? { durationSec: asset.measured.durationSec, width: asset.measured.width, height: asset.measured.height, bitrateKbps: asset.measured.bitrateKbps } : null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const start = startSec ?? asset.startSec;
  const end = endSec ?? asset.endSec;

  useEffect(() => {
    let alive = true; let objectUrl: string | null = null;
    setLoading(true); setError('');
    (async () => {
      const blob = await getMedia(asset.id);
      if (!alive) return;
      if (!blob) { setUrl(null); setLoading(false); return; }
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl); setLoading(false);
    })();
    return () => { alive = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [asset.id, asset.currentVersionId]);

  if (loading) return <div className="state-view" aria-busy="true"><div className="skeleton sk-line" style={{ width: '42%', margin: '0 auto' }} /><div className="caption" style={{ marginTop: 8 }}>正在读取素材</div></div>;
  if (!url) {
    return <div className="material-empty">
      <div className="material-icon" aria-hidden="true">▶</div>
      <b>素材待上传</b>
      <p className="caption">任务点视频由内容方提供后上传；当前不显示时长、分辨率或码率。</p>
      <div className="row" style={{ justifyContent: 'center' }}><MaterialBadge status="empty" /><span className="caption">{title ?? asset.name}</span></div>
      <p className="caption" style={{ marginTop: 8 }}>上传后播放器会读取文件的实测时长、分辨率与平均码率。</p>
    </div>;
  }
  return <div className="media-player">
    <video
      key={url}
      controls
      preload="metadata"
      src={`${url}#t=${start},${end}`}
      aria-label={title ?? asset.name}
      onLoadedMetadata={(e) => {
        const v = e.currentTarget;
        const duration = Number.isFinite(v.duration) ? v.duration : asset.durationSec;
        const bitrateKbps = asset.file?.size ? Math.round((asset.file.size * 8) / Math.max(1, duration) / 1000) : 0;
        const m = { durationSec: duration, width: v.videoWidth, height: v.videoHeight, bitrateKbps };
        setMeasured(m); onMeta?.(m);
      }}
      onTimeUpdate={(e) => onTime?.(e.currentTarget.currentTime)}
      onError={() => setError('视频无法播放，文件可能损坏或编码不受支持')}
    />
    {error && <div className="notice danger" role="alert">{error}</div>}
    <div className="media-meta">
      <MaterialBadge status={measured ? 'passed' : 'pending'} />
      <span>实测时长 <b>{measured ? fmt(measured.durationSec) : '—'}</b></span>
      <span>分辨率 <b>{measured ? `${measured.width}×${measured.height}` : '—'}</b></span>
      <span>平均码率 <b>{measured?.bitrateKbps ? `${measured.bitrateKbps} kbps` : '—'}</b></span>
    </div>
    <div className="caption">编码与帧率由内容方核验；播放器读取浏览器可提供的文件元数据。片段 {fmt(start)}–{fmt(end)}。</div>
  </div>;
}

export function fmt(sec: number) { const s = Math.max(0, Math.round(sec)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
