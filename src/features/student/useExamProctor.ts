import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/api/api';
import { toMessage } from '@/api/errors';
import { cameraErrorMessage, captureFrame, openCamera, stopStream } from '@/lib/camera';

const CAPTURE_INTERVAL_MS = 5 * 60 * 1000;

export function useExamProctor(cid: string, eid: string, active: boolean, refreshCount: () => void) {
  const video = useRef<HTMLVideoElement | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const cameraOpening = useRef(false);
  const capturePending = useRef(false);
  const lastCaptureAt = useRef(0);
  const [cameraOn, setCameraOn] = useState(false);
  const [opening, setOpening] = useState(false);
  const [captureStatus, setCaptureStatus] = useState('');
  const [switchStatus, setSwitchStatus] = useState('');

  const closeCamera = useCallback(() => {
    if (video.current) video.current.srcObject = null;
    stopStream(stream.current);
    stream.current = null;
  }, []);

  useEffect(() => {
    if (!active) setCameraOn(false);
    return () => {
      generation.current += 1;
      cameraOpening.current = false;
      closeCamera();
    };
  }, [active, closeCamera]);

  const attachPreview = useCallback((element: HTMLVideoElement | null) => {
    video.current = element;
    if (element) element.srcObject = stream.current;
  }, []);

  async function enableCamera() {
    const attempt = generation.current;
    cameraOpening.current = true;
    setOpening(true);
    setCaptureStatus('');
    try {
      const opened = await openCamera();
      if (generation.current !== attempt) { stopStream(opened); return; }
      stream.current = opened;
      lastCaptureAt.current = 0;
      setCameraOn(true);
    } catch (failure) {
      if (generation.current === attempt) setCaptureStatus(cameraErrorMessage(failure, false));
    } finally {
      if (generation.current === attempt) {
        cameraOpening.current = false;
        setOpening(false);
      }
    }
  }

  function disableCamera() {
    closeCamera();
    setCameraOn(false);
    setCaptureStatus('摄像头已关闭');
  }

  const capture = useCallback(async (detail: string) => {
    if (!active || !video.current || !stream.current || video.current.readyState < 2 || capturePending.current) return;
    if (Date.now() - lastCaptureAt.current < 1000) return;
    capturePending.current = true;
    const version = generation.current;
    try {
      const image = captureFrame(video.current);
      await api.assessment.addEvent(cid, eid, { type: '抓拍', image, detail });
      lastCaptureAt.current = Date.now();
      if (generation.current === version) setCaptureStatus('照片已上传，等待教师人工复核');
    } catch (failure) {
      if (generation.current === version) setCaptureStatus(toMessage(failure));
    } finally { capturePending.current = false; }
  }, [active, cid, eid]);

  function captureOpening() {
    if (!lastCaptureAt.current) void capture('开启考试摄像头抓拍');
  }

  useEffect(() => {
    if (!active || !cameraOn) return;
    const timer = window.setInterval(() => {
      if (!document.hidden && document.hasFocus()) void capture('作答过程定时抓拍');
    }, CAPTURE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [active, cameraOn, capture]);

  useEffect(() => {
    if (!active) return;
    let away = false;
    let checkBlur: number | undefined;
    async function leave(detail: string) {
      if (away || cameraOpening.current) return;
      away = true;
      try {
        await api.assessment.addEvent(cid, eid, { type: '切屏', detail });
        setSwitchStatus('已记录一次切屏，请保持考试页面在前台。');
      } catch (failure) {
        setSwitchStatus(`切屏记录保存失败，${toMessage(failure)}`);
      } finally { refreshCount(); }
    }
    function returnToExam() {
      if (!away || document.hidden || !document.hasFocus()) return;
      away = false;
      void capture('切屏返回考试抓拍');
    }
    function visibility() {
      if (document.hidden) void leave('作答页面切到后台');
      else returnToExam();
    }
    function blur() {
      window.clearTimeout(checkBlur);
      checkBlur = window.setTimeout(() => {
        if (document.hidden || !document.hasFocus()) void leave('作答窗口失去焦点');
      }, 250);
    }
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('blur', blur);
    window.addEventListener('focus', returnToExam);
    return () => {
      window.clearTimeout(checkBlur);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('blur', blur);
      window.removeEventListener('focus', returnToExam);
    };
  }, [active, capture, cid, eid, refreshCount]);

  return { cameraOn, opening, captureStatus, switchStatus, enableCamera, disableCamera, attachPreview, captureOpening };
}
