import type { AttendanceRecord, FailurePolicy } from '@/types/domain';

export type AttendanceReviewResult = Exclude<AttendanceRecord['result'], 'unverified'>;

export const videoAttendanceScenes = {
  start: '视频开始',
  playing: '播放中',
  resume: '暂停再播',
  end: '视频结束',
  interval: '播放中定时',
  random: '播放中随机'
} as const;

export type VideoAttendanceEvent = keyof typeof videoAttendanceScenes;
export const playbackAttendanceEvents = ['start', 'playing', 'resume', 'end'] as const;
export type PlaybackAttendanceEvent = typeof playbackAttendanceEvents[number];

export interface AttendancePolicy {
  sceneEnter: boolean;
  videoNodes: boolean;
  playbackEvents?: PlaybackAttendanceEvent[];
  strategy: 'interval' | 'random';
  intervalSec: number;
  randomRange: [number, number];
  failurePolicy: FailurePolicy;
  recognition: 'manual';
}

export function videoCaptureEnabled(policy: AttendancePolicy, event: VideoAttendanceEvent) {
  return policy.videoNodes && (event === 'interval' || event === 'random'
    ? event === policy.strategy
    : (policy.playbackEvents ?? playbackAttendanceEvents).includes(event));
}
