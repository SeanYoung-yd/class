import { putMedia, sha256 } from '@/lib/mediaStore';
import type { MeasuredMeta } from '@/renderers/MediaPlayer';

export const VIDEO_LIMIT = 500 * 1024 * 1024;
export type VideoUploadStatus = { text: string; percent?: number };

export async function uploadVideoFile(assetId: string, file: File, onProgress: (status: VideoUploadStatus) => void, signal: AbortSignal) {
  signal.throwIfAborted();
  if (!/^video\/(mp4|webm)$/.test(file.type) && !/\.(mp4|webm)$/i.test(file.name)) throw new Error('请选择 MP4 或 WebM 视频');
  if (!file.size || file.size > VIDEO_LIMIT) throw new Error('请上传不超过 500MB 的非空视频');
  onProgress({ text: '正在读取视频信息…' });
  const measured = await new Promise<MeasuredMeta>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    const release = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      video.onloadedmetadata = null;
      video.onerror = null;
      URL.revokeObjectURL(url);
      video.removeAttribute('src');
    };
    const abort = () => { release(); reject(signal.reason); };
    const timer = setTimeout(() => { release(); reject(new Error('读取视频信息超时，请重试')); }, 15000);
    signal.addEventListener('abort', abort, { once: true });
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      const durationSec = video.duration;
      if (!Number.isFinite(durationSec) || durationSec <= 0 || !video.videoWidth || !video.videoHeight) { release(); reject(new Error('视频缺少有效的画面或时长')); return; }
      const measured = { durationSec, width: video.videoWidth, height: video.videoHeight, bitrateKbps: Math.round(file.size * 8 / durationSec / 1000) };
      release(); resolve(measured);
    };
    video.onerror = () => { release(); reject(new Error('无法读取视频，请检查文件或更换编码')); };
    video.src = url;
  });
  signal.throwIfAborted();
  onProgress({ text: '正在校验视频文件…' });
  const digest = await sha256(file);
  signal.throwIfAborted();
  const mime = /^video\/(mp4|webm)$/.test(file.type) ? file.type : /\.webm$/i.test(file.name) ? 'video/webm' : 'video/mp4';
  onProgress({ text: '正在传输或写入视频…' });
  const stored = await putMedia(`${assetId}-${crypto.randomUUID?.() ?? Date.now()}`, file.slice(0, file.size, mime), (percent) => {
    onProgress({ text: percent === 100 ? '文件已传输，正在等待服务器确认…' : `正在上传 ${percent}%`, percent });
  }, signal);
  signal.throwIfAborted();
  if (!stored.persisted) throw new Error('本地存储不可用，请检查浏览器存储空间后重试');
  return { durationSec: measured.durationSec, measured, file: { name: file.name, size: file.size, mime, storageKey: stored.storageKey, sha256: digest } };
}
