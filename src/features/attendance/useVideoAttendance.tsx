import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/api';
import { cameraErrorMessage, captureFrame, openCamera, stopStream } from '@/lib/camera';

import type { VideoAttendanceEvent } from '@/domain/attendance';

type PlaybackEvent = Exclude<VideoAttendanceEvent, 'interval' | 'random'> | 'pause';

export function useVideoAttendance(cid: string, tpid: string, enabled: boolean) {
  const policy = useQuery({ queryKey: ['attendance-policy', cid], queryFn: () => api.attendance.policy(cid), enabled });
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const pending = useRef<number | null>(null);
  const active = useRef(false);
  const [ready, setReady] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const configuration = policy.data;
  const captureEnabled = enabled && !!configuration?.videoNodes;
  const strict = captureEnabled && configuration.failurePolicy === 'block';

  function clearTimer() {
    if (pending.current !== null) window.clearTimeout(pending.current);
    pending.current = null;
  }

  useEffect(() => {
    setReady(false);
    setPreviewOpen(false);
    setError('');
    return () => {
      active.current = false;
      clearTimer();
      stopStream(stream.current);
      stream.current = null;
    };
  }, [cid, tpid]);

  useEffect(() => {
    if (video.current && stream.current) video.current.srcObject = stream.current;
  }, [previewOpen]);

  async function activate() {
    setBusy(true);
    setError('');
    try {
      stopStream(stream.current);
      stream.current = await openCamera();
      setPreviewOpen(true);
    } catch (failure) {
      setReady(false);
      setPreviewOpen(false);
      setError(cameraErrorMessage(failure));
    } finally { setBusy(false); }
  }

  async function capture(event: VideoAttendanceEvent) {
    let image = '';
    try {
      if (video.current && stream.current && video.current.readyState >= 2) image = captureFrame(video.current);
      const result = await api.attendance.captureVideo(cid, tpid, event, image);
      if (result.blocked) {
        setReady(false);
        setPreviewOpen(false);
        active.current = false;
        clearTimer();
        stopStream(stream.current);
        stream.current = null;
        setError('未取得摄像头画面，开启摄像头后可继续学习。');
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '考勤记录未保存，请重试');
    }
  }

  function schedule() {
    clearTimer();
    if (!active.current) return;
    const random = configuration.strategy === 'random';
    const [min, max] = configuration.randomRange ?? [300, 900];
    const seconds = random ? min + Math.random() * Math.max(0, max - min) : configuration.intervalSec;
    pending.current = window.setTimeout(async () => {
      if (!active.current) return;
      await capture(random ? 'random' : 'interval');
      schedule();
    }, seconds * 1000);
  }

  function onPlaybackEvent(event: PlaybackEvent) {
    if (!captureEnabled) return;
    if (event === 'pause' || event === 'end') {
      active.current = false;
      clearTimer();
    }
    if (event === 'start' || event === 'playing' || event === 'resume') {
      active.current = true;
      schedule();
    }
    if (event !== 'pause') void capture(event);
  }

  const controls = captureEnabled ? <div className="notice" style={{ marginBottom: 8 }}>
    <div className="row">
      <span>{strict ? '开启摄像头后可开始学习' : '开启摄像头以完成视频学习抓拍'}</span>
      {!previewOpen && <button className="btn btn-sm" disabled={busy} onClick={activate}>开启摄像头</button>}
      {previewOpen && <video ref={video} autoPlay playsInline muted onCanPlay={() => setReady(true)} aria-label="考勤摄像头" style={{ width: 120, borderRadius: 6 }} />}
    </div>
    {error && <p role="status">{error}</p>}
  </div> : null;

  return { controls, blocked: !!strict && !ready, onPlaybackEvent };
}
