export const videoAttendanceScenes = {
  start: '视频开始',
  playing: '播放中',
  resume: '暂停再播',
  end: '视频结束',
  interval: '播放中定时',
  random: '播放中随机'
} as const;

export type VideoAttendanceEvent = keyof typeof videoAttendanceScenes;
