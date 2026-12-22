export function isCameraSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

export function cameraSupportReason(): string | null {
  if (typeof window !== 'undefined' && !window.isSecureContext) return '当前地址无法开启摄像头。请通过 HTTPS 地址或在本机打开课程后重试，也可上传照片或跳过采集。';
  if (!isCameraSupported()) return '当前浏览器不支持摄像头调用';
  return null;
}

export async function openCamera(): Promise<MediaStream> {
  if (!isCameraSupported()) throw new Error('当前浏览器不支持摄像头调用');
  return navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }, audio: false });
}

export function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((t) => t.stop());
}

export function captureFrame(video: HTMLVideoElement): string {
  if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) throw new Error('摄像头画面尚未就绪，请稍后重试');
  const canvas = document.createElement('canvas');
  const w = video.videoWidth || 640; const h = video.videoHeight || 480;
  canvas.width = Math.min(640, w); canvas.height = Math.round(canvas.width * (h / w));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法读取摄像头画面');
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.78);
}

export function cameraErrorMessage(err: unknown, alternatives = true): string {
  const name = (err as any)?.name ?? '';
  const fallback = alternatives ? '，可上传照片或跳过采集' : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return `摄像头未授权${fallback}`;
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return `未检测到摄像头${fallback}`;
  if (name === 'NotReadableError' || name === 'TrackStartError') return `摄像头被其他程序占用${alternatives ? '，可关闭后重试或上传照片' : ''}`;
  if (name === 'OverconstrainedError') return `当前摄像头不支持所需分辨率${alternatives ? '，可上传照片' : ''}`;
  if (!alternatives && typeof window !== 'undefined' && !window.isSecureContext) return '请通过 HTTPS 地址或在本机打开课程以开启摄像头';
  return cameraSupportReason() ?? `摄像头调用失败${fallback}`;
}
