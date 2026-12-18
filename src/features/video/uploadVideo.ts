import { putMedia, sha256 } from '@/lib/mediaStore';
import type { MeasuredMeta } from '@/renderers/MediaPlayer';

export const VIDEO_LIMIT = 500 * 1024 * 1024;
export async function uploadVideoFile(assetId: string, file: File, onProgress: (progress: number) => void) {
  if (!/^video\/(mp4|webm)$/.test(file.type) && !/\.(mp4|webm)$/i.test(file.name)) throw new Error('请选择 MP4 或 WebM 视频');
  if (!file.size || file.size > VIDEO_LIMIT) throw new Error('请上传不超过 500MB 的非空视频');
  onProgress(20);
  const measured = await new Promise<MeasuredMeta>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    const release = () => { URL.revokeObjectURL(url); video.removeAttribute('src'); };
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
  onProgress(55);
  const digest = await sha256(file);
  const stored = await putMedia(`${assetId}-${crypto.randomUUID?.() ?? Date.now()}`, file);
  if (!stored.persisted) throw new Error('浏览器存储空间不足，无法保存视频');
  onProgress(85);
  return { durationSec: measured.durationSec, measured, file: { name: file.name, size: file.size, mime: file.type || 'video/mp4', storageKey: stored.storageKey, sha256: digest } };
}
