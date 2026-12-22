import { useEffect, useRef, useState } from 'react';
import type { VideoAsset } from '@/types/domain';
import { getMedia } from '@/lib/mediaStore';

export interface MeasuredMeta { durationSec: number; width: number; height: number; bitrateKbps: number }
export type PlaybackEvent = 'start' | 'playing' | 'resume' | 'end' | 'pause';

export function MediaPlayer({ asset, title, startSec, endSec, onTime, onMeta, onPlaybackEvent }: {
  asset: VideoAsset; title?: string; startSec?: number; endSec?: number;
  onTime?: (t: number) => void; onMeta?: (m: MeasuredMeta) => void;
  onPlaybackEvent?: (event: PlaybackEvent) => void;
}) {
  const [media, setMedia] = useState<{ video: string; captions?: string }>();
  const [measured, setMeasured] = useState<MeasuredMeta | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const videoRef = useRef<HTMLVideoElement>(null);
  const phase = useRef<'ready' | 'playing' | 'paused' | 'ended'>('ready');
  const start = startSec ?? asset.startSec;
  const end = endSec ?? asset.endSec;

  useEffect(() => {
    let alive = true;
    const objectUrls: string[] = [];
    function urlFor(file: Blob) {
      const objectUrl = URL.createObjectURL(file);
      objectUrls.push(objectUrl);
      return objectUrl;
    }
    function publicUrl(path: string) { return `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`; }
    async function read() {
      setLoading(true); setError(''); setMeasured(asset.measured);
      const assetKey = asset.file?.storageKey;
      const bundled = asset.bundledUrl && (!assetKey || assetKey.startsWith('public-media:'));
      const subtitleKey = asset.subtitles?.storageKey;
      const blob = bundled ? null : await getMedia(assetKey || asset.id);
      const subtitleBlob = subtitleKey && !subtitleKey.startsWith('public-media:') ? await getMedia(subtitleKey) : null;
      if (!alive) return;
      const video = bundled ? publicUrl(asset.bundledUrl!) : blob ? urlFor(blob) : '';
      const captions = subtitleKey?.startsWith('public-media:') ? publicUrl(subtitleKey.slice('public-media:'.length)) : subtitleBlob ? urlFor(subtitleBlob) : undefined;
      setMedia(video ? { video, captions } : undefined);
      setLoading(false);
    }
    void read();
    return () => { alive = false; objectUrls.forEach((url) => URL.revokeObjectURL(url)); };
  }, [asset.id, asset.file?.storageKey, asset.bundledUrl, asset.currentVersionId, asset.subtitles?.storageKey]);
  useEffect(() => {
    phase.current = 'ready';
    const video = videoRef.current;
    if (!video || video.readyState < HTMLMediaElement.HAVE_METADATA) return;
    video.pause();
    if (start < video.duration && video.currentTime !== start) video.currentTime = start;
  }, [media?.video, start, end]);

  if (loading) return <div className="state-view" aria-busy="true"><div className="skeleton sk-line" style={{ width: '42%', margin: '0 auto' }} /><div className="caption" style={{ marginTop: 8 }}>正在读取素材</div></div>;
  if (!media) return <div className="material-empty"><b>素材待上传</b><p className="caption">{title ?? asset.name}</p></div>;

  function finish(video: HTMLVideoElement) {
    if (phase.current === 'ended') return;
    phase.current = 'ended';
    video.pause();
    if (video.currentTime > end) video.currentTime = end;
    onPlaybackEvent?.('end');
  }
  return <div className="media-player">
    <video
      ref={videoRef}
      key={media.video}
      controls
      preload="metadata"
      playsInline
      src={media.video}
      aria-label={title ?? asset.name}
      onLoadedMetadata={(e) => {
        const v = e.currentTarget;
        const duration = Number.isFinite(v.duration) ? v.duration : asset.durationSec;
        const bitrateKbps = asset.file?.size ? Math.round((asset.file.size * 8) / Math.max(1, duration) / 1000) : asset.measured?.bitrateKbps ?? 0;
        const metadata = { durationSec: duration, width: v.videoWidth, height: v.videoHeight, bitrateKbps };
        if (start > 0 && start < duration) v.currentTime = start;
        setMeasured(metadata); onMeta?.(metadata);
      }}
      onSeeking={(e) => { const video = e.currentTarget; if (video.currentTime < start) video.currentTime = start; if (video.currentTime > end) video.currentTime = end; }}
      onPlay={(e) => {
        const video = e.currentTarget;
        if (video.currentTime >= end) video.currentTime = start;
        const previous = phase.current;
        phase.current = 'playing';
        if (previous === 'paused') onPlaybackEvent?.('resume');
        else if (previous !== 'playing') onPlaybackEvent?.('start');
      }}
      onPlaying={() => onPlaybackEvent?.('playing')}
      onPause={() => { if (phase.current === 'playing') { phase.current = 'paused'; onPlaybackEvent?.('pause'); } }}
      onEnded={(e) => finish(e.currentTarget)}
      onTimeUpdate={(e) => { const video = e.currentTarget; if (video.currentTime >= end && phase.current === 'playing') finish(video); onTime?.(video.currentTime); }}
      onError={() => setError('视频无法播放，文件可能损坏或编码不受支持')}
    >{media.captions && <track src={media.captions} kind="subtitles" label="中文字幕" srcLang="zh" default />}</video>
    {error && <div className="notice danger" role="alert">{error}</div>}
    <div className="media-meta">
      <span>时长 <b>{measured ? fmt(measured.durationSec) : '—'}</b></span>
      <span>分辨率 <b>{measured ? `${measured.width}×${measured.height}` : '—'}</b></span>
      <span>平均码率 <b>{measured?.bitrateKbps ? `${measured.bitrateKbps} kbps` : '—'}</b></span>
      {asset.specValid && <><span>{asset.declared.fps} 帧/秒</span><span>{asset.declared.videoCodec} / {asset.declared.audioCodec}</span></>}
    </div>
    <div className="caption">播放片段 {fmt(start)}–{fmt(end)}{asset.subtitles ? ` · 字幕每行最多 ${asset.subtitles.maxCharsPerLine} 字` : ''}</div>
  </div>;
}

export function fmt(sec: number) { const s = Math.max(0, Math.round(sec)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
