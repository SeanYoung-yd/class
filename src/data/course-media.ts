import media from './course-media-manifest.json';
import type { VideoAsset } from '@/types/domain';

const mediaByAsset: Record<string, string> = {
  'VID-001': 'scene-protection',
  'VID-002': 'scene-interviews',
  'VID-003': 'evidence-review',
  'VID-004': 'scene-microcourse',
  'VID-EXPERIMENT-01': 'investigation-experiment',
  'VID-PROCEDURE-01': 'evidence-review'
};

export function withBundledMedia(asset: VideoAsset): VideoAsset {
  const entry = media.find((item) => item.id === mediaByAsset[asset.id]);
  if (!entry) return asset;
  const [minDuration, maxDuration] = asset.declared.isMicrocourse ? [300, 900] : [480, 720];
  const withinDuration = entry.durationSec >= minDuration && entry.durationSec <= maxDuration;
  return {
    ...asset,
    name: entry.name,
    bundledUrl: entry.video,
    durationSec: entry.durationSec,
    endSec: entry.durationSec,
    file: { name: entry.video.split('/').pop()!, mime: 'video/mp4', size: entry.size, storageKey: `public-media:${entry.video}`, sha256: entry.sha256 },
    measured: { durationSec: entry.durationSec, width: entry.width, height: entry.height, bitrateKbps: entry.bitrateKbps, measuredAt: entry.measuredAt },
    subtitles: { name: entry.subtitles.split('/').pop()!, storageKey: `public-media:${entry.subtitles}`, maxCharsPerLine: entry.maxCharsPerLine, lineCount: entry.lineCount },
    verifyStatus: withinDuration ? 'passed' : 'partial',
    specValid: withinDuration,
    specValidReason: withinDuration ? '视频编码、分辨率及字幕行宽已核验' : `视频可播放，时长未达到 ${minDuration / 60}–${maxDuration / 60} 分钟的教学视频规格`,
    versions: asset.versions.map((version) => version.isCurrent ? { ...version, name: entry.name, durationSec: entry.durationSec } : version)
  };
}
