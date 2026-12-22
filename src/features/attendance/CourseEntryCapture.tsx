import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/api';
import { toMessage } from '@/api/errors';
import { InfoNote, Modal, useToast } from '@/components/ui';
import { cameraErrorMessage, captureFrame, openCamera, stopStream } from '@/lib/camera';

export function CourseEntryCapture({ cid, autoOpen }: { cid: string; autoOpen: boolean }) {
  const policy = useQuery({ queryKey: ['attendance-policy', cid], queryFn: () => api.attendance.policy(cid) });
  const { push } = useToast();
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const video = useRef<HTMLVideoElement | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const preview = useRef<symbol | null>(null);
  const submission = useRef<{ id: string; image: string } | null>(null);
  const savingRef = useRef(false);

  const attachVideo = useCallback((element: HTMLVideoElement | null) => {
    video.current = element;
    if (element && stream.current) element.srcObject = stream.current;
  }, []);

  const releasePreview = useCallback(() => {
    preview.current = null;
    submission.current = null;
    stopStream(stream.current);
    stream.current = null;
  }, []);

  useEffect(() => releasePreview, [releasePreview]);

  const startPreview = useCallback(async () => {
    releasePreview();
    const request = Symbol();
    preview.current = request;
    setOpen(true);
    setReady(false);
    setError('');
    try {
      const camera = await openCamera();
      if (preview.current !== request) { stopStream(camera); return; }
      stream.current = camera;
      attachVideo(video.current);
    } catch (failure) {
      if (preview.current === request) setError(cameraErrorMessage(failure));
    }
  }, [attachVideo, releasePreview]);

  const enabled = !!policy.data?.sceneEnter;
  useEffect(() => {
    if (!autoOpen || !enabled) return;
    const timer = window.setTimeout(() => void startPreview(), 0);
    return () => window.clearTimeout(timer);
  }, [autoOpen, enabled, startPreview]);

  function closePreview() {
    releasePreview();
    setOpen(false);
  }

  async function confirmCapture() {
    if (savingRef.current || !ready || !video.current) return;
    savingRef.current = true;
    const request = preview.current;
    setSaving(true);
    setError('');
    try {
      const capture = submission.current ?? { id: crypto.randomUUID(), image: captureFrame(video.current) };
      submission.current = capture;
      await api.attendance.captureEntry(cid, capture.image, capture.id);
      if (preview.current === request) {
        closePreview();
        setSaved(true);
        push('success', '抓拍已保存，待教师复核');
      }
    } catch (failure) {
      if (preview.current === request) setError(toMessage(failure));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  if (!enabled) return null;
  return <>
    {saved
      ? <span role="status">抓拍已保存，待教师复核</span>
      : <button type="button" className="btn course-home-secondary" onClick={startPreview}>入课抓拍</button>}
    <Modal open={open} title="进入课程 · 人脸抓拍" onClose={() => { if (!saving) closePreview(); }} wide footer={<>
      <button className="btn" disabled={saving} onClick={closePreview}>跳过抓拍</button>
      <button className="btn btn-primary" disabled={!ready || saving} onClick={confirmCapture}>{saving ? '保存中…' : '确认抓拍'}</button>
    </>}>
      <div className="stack">
        <div className="camera-stage"><video ref={attachVideo} autoPlay muted playsInline onCanPlay={() => setReady(true)} aria-label="摄像头预览" /><div className="camera-ring" aria-hidden="true" /></div>
        {error && <div className="notice warn" role="alert">{error}{!ready && <button className="btn btn-sm" onClick={startPreview}>重试开启摄像头</button>}</div>}
        <InfoNote>确认后保存当前画面，供教师复核考勤。跳过抓拍后仍可学习。</InfoNote>
      </div>
    </Modal>
  </>;
}
