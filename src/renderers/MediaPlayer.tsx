import { useEffect, useRef, useState } from 'react';
import type { VideoAsset } from '@/types/domain';
import { getLocalMedia, getMediaPlaybackPath } from '@/lib/mediaStore';

export interface MeasuredMeta { durationSec: number; width: number; height: number; bitrateKbps: number }
export type PlaybackEvent = 'start' | 'playing' | 'resume' | 'end' | 'pause';

export function MediaPlayer({ asset, title, startSec, endSec, onTime, onMeta, onPlaybackEvent }: {
  asset: VideoAsset; title?: string; startSec?: number; endSec?: number;
  onTime?: (t: number) => void; onMeta?: (m: MeasuredMeta) => void;
  onPlaybackEvent?: (event: PlaybackEvent) => void;
}) {
  const [media, setMedia] = useState<{ video: string; captions?: string; streamed: boolean }>();
  const [measured, setMeasured] = useState<MeasuredMeta | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [localFallback, setLocalFallback] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const phase = useRef<'ready' | 'playing' | 'paused' | 'ended'>('ready');
  const start = startSec ?? asset.startSec;
  const end = endSec ?? asset.endSec;
  const storageKey = asset.file?.storageKey || asset.id;
  const useLocal = localFallback === storageKey;

  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    const objectUrls: string[] = [];
    function urlFor(file: Blob) {
      const objectUrl = URL.createObjectURL(file);
      objectUrls.push(objectUrl);
      return objectUrl;
    }
    function publicUrl(path: string) { return `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`; }
    function publicPath(key?: string) {
      const path = key?.slice('public-media:'.length);
      return key?.startsWith('public-media:') && path && /^course-media\/[a-z.-]+$/i.test(path) ? path : undefined;
    }
    async function read() {
      setLoading(true); setMedia(undefined); setError(''); setMeasured(asset.measured);
      const bundled = publicPath(storageKey) ?? (!asset.file?.storageKey ? asset.bundledUrl : undefined);
      const subtitleKey = asset.subtitles?.storageKey;
      const bundledCaptions = publicPath(subtitleKey);
      const timeout = window.setTimeout(() => controller.abort(), 10000);
      let playbackPath: string | undefined;
      let failed = useLocal;
      try {
        if (!useLocal && (!bundled || (subtitleKey && !bundledCaptions))) {
          try { playbackPath = await getMediaPlaybackPath(controller.signal); }
          catch { failed = true; }
        }
        if (!alive) return;
        const playbackUrl = (key: string) => `${playbackPath}?key=${encodeURIComponent(key)}`;
        const blob = !bundled && !playbackPath ? await getLocalMedia(storageKey) : null;
        if (!alive) return;
        const video = bundled ? publicUrl(bundled) : playbackPath ? playbackUrl(storageKey) : blob ? urlFor(blob) : '';
        if (!video) {
          if (failed && asset.file?.storageKey) setError('无法读取视频素材，请重试或联系教师检查视频文件');
          return;
        }
        const captions = bundledCaptions ? publicUrl(bundledCaptions) : playbackPath && subtitleKey ? playbackUrl(subtitleKey) : undefined;
        const source = { video, captions, streamed: !bundled && !!playbackPath };
        setMedia(source);
        setLoading(false);
        if (!captions && subtitleKey) {
          const localCaptions = await getLocalMedia(subtitleKey);
          if (alive && localCaptions) setMedia({ ...source, captions: urlFor(localCaptions) });
        }
      } catch {
        if (alive) setError('无法读取视频素材，请重试');
      } finally {
        window.clearTimeout(timeout);
        if (alive) setLoading(false);
      }
    }
    void read();
    return () => { alive = false; controller.abort(); objectUrls.forEach((url) => URL.revokeObjectURL(url)); };
  }, [storageKey, asset.file?.storageKey, asset.bundledUrl, asset.currentVersionId, asset.subtitles?.storageKey, useLocal, attempt]);
  useEffect(() => {
    phase.current = 'ready';
    const video = videoRef.current;
    if (!video || video.readyState < HTMLMediaElement.HAVE_METADATA) return;
    video.pause();
    if (start < video.duration && video.currentTime !== start) video.currentTime = start;
  }, [media?.video, start, end]);

  function retry() {
    setLocalFallback(undefined);
    setAttempt((current) => current + 1);
  }
  const feedback = error && <div className="notice danger" role="alert">{error} <button className="link-btn" type="button" onClick={retry}>重新加载</button></div>;
  if (loading) return <div className="state-view" aria-busy="true"><div className="skeleton sk-line" style={{ width: '42%', margin: '0 auto' }} /><div className="caption" style={{ marginTop: 8 }}>正在读取素材</div></div>;
  if (!media && feedback) return feedback;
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
      preload="auto"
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
      onError={(event) => {
        if (event.target !== event.currentTarget) return;
        if (media.streamed) setLocalFallback(storageKey);
        else setError('视频无法播放，文件可能损坏或编码不受支持');
      }}
    >{media.captions && <track src={media.captions} kind="subtitles" label="中文字幕" srcLang="zh" default />}</video>
    {feedback}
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
