import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/api';
import { cameraErrorMessage, captureFrame, openCamera, stopStream } from '@/lib/camera';

import { videoCaptureEnabled, type VideoAttendanceEvent } from '@/domain/attendance';

type PlaybackEvent = Exclude<VideoAttendanceEvent, 'interval' | 'random'> | 'pause';

export function useVideoAttendance(cid: string, tpid: string, enabled: boolean) {
  const policy = useQuery({ queryKey: ['attendance-policy', cid], queryFn: () => api.attendance.policy(cid), enabled, refetchOnMount: 'always' });
  const video = useRef<HTMLVideoElement | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const taskVersion = useRef(0);
  const pending = useRef<number | null>(null);
  const active = useRef(false);
  const seenPlaying = useRef(false);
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

  const attachPreview = useCallback((element: HTMLVideoElement | null) => {
    if (video.current && video.current !== element) video.current.srcObject = null;
    video.current = element;
    if (element) element.srcObject = stream.current;
  }, []);

  function releaseCamera() {
    if (video.current) video.current.srcObject = null;
    stopStream(stream.current);
    stream.current = null;
  }

  useEffect(() => {
    setReady(false);
    setPreviewOpen(false);
    setBusy(false);
    setError('');
    return () => {
      taskVersion.current += 1;
      active.current = false;
      seenPlaying.current = false;
      clearTimer();
      releaseCamera();
    };
  }, [cid, tpid, captureEnabled]);

  async function activate() {
    const version = taskVersion.current;
    setBusy(true);
    setError('');
    try {
      releaseCamera();
      const opened = await openCamera();
      if (version !== taskVersion.current) {
        stopStream(opened);
        return;
      }
      stream.current = opened;
      setPreviewOpen(true);
    } catch (failure) {
      if (version !== taskVersion.current) return;
      setReady(false);
      setPreviewOpen(false);
      const message = cameraErrorMessage(failure, false);
      setError(`${message}。${strict ? '请检查摄像头后重试。' : '可以继续播放，系统将记录未采集画面。'}`);
    } finally {
      if (version === taskVersion.current) setBusy(false);
    }
  }

  async function capture(event: VideoAttendanceEvent) {
    const version = taskVersion.current;
    let image = '';
    try {
      if (video.current && stream.current && video.current.readyState >= 2) image = captureFrame(video.current);
    } catch {
      // An invalid camera frame is recorded as a capture failure.
    }
    try {
      const result = await api.attendance.captureVideo(cid, tpid, event, image);
      if (version === taskVersion.current && result.blocked) {
        setReady(false);
        setPreviewOpen(false);
        active.current = false;
        clearTimer();
        releaseCamera();
        setError('未取得摄像头画面，开启摄像头后可继续学习。');
      }
    } catch (failure) {
      if (version === taskVersion.current) setError(failure instanceof Error ? failure.message : '考勤记录未保存，请重试');
    }
  }

  function schedule() {
    clearTimer();
    if (!active.current || !configuration) return;
    const random = configuration.strategy === 'random';
    const [min, max] = configuration.randomRange ?? [300, 900];
    const seconds = random ? min + Math.random() * Math.max(0, max - min) : configuration.intervalSec;
    const version = taskVersion.current;
    pending.current = window.setTimeout(async () => {
      pending.current = null;
      if (!active.current) return;
      await capture(random ? 'random' : 'interval');
      if (version === taskVersion.current && pending.current === null) schedule();
    }, seconds * 1000);
  }

  function onPlaybackEvent(event: PlaybackEvent) {
    if (!captureEnabled || !configuration) return;
    if (event === 'pause' || event === 'end') {
      active.current = false;
      seenPlaying.current = false;
      clearTimer();
    }
    if (event === 'playing') {
      if (seenPlaying.current) return;
      seenPlaying.current = true;
      active.current = true;
      schedule();
    }
    if (event !== 'pause' && videoCaptureEnabled(configuration, event)) void capture(event);
  }

  const controls = captureEnabled ? <div className="notice" style={{ marginBottom: 8 }}>
    <div className="row">
      <span>{ready ? '摄像头已开启，抓拍由教师复核' : strict ? '开启摄像头后可开始学习' : '开启摄像头以完成视频学习抓拍'}</span>
      {!previewOpen && <button className="btn btn-sm" disabled={busy} onClick={activate}>开启摄像头</button>}
      {previewOpen && <video ref={attachPreview} autoPlay playsInline muted onCanPlay={() => setReady(true)} aria-label="考勤摄像头" style={{ width: 120, borderRadius: 6 }} />}
    </div>
    {error && <p role="status">{error}</p>}
  </div> : null;

  return { controls, blocked: !!strict && !ready, onPlaybackEvent };
}
