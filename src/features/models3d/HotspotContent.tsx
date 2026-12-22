import { useEffect, useState } from 'react';
import { Card } from '@/components/ui';
import type { TeachingHotspot } from '@/domain/model3d';
import { safeMediaUrl } from '@/renderers/three/editorStorage';

export function HotspotContent({ hotspot, image, video, audio, onClose }: {
  hotspot: TeachingHotspot;
  image: string;
  video: string;
  audio: string;
  onClose: () => void;
}) {
  const [speaking, setSpeaking] = useState(false);
  const url = safeMediaUrl(hotspot.linkUrl);
  const narration = !audio && hotspot.narration && hotspot.intro && 'speechSynthesis' in window;

  useEffect(() => () => {
    if (narration) window.speechSynthesis.cancel();
  }, [narration]);

  function toggleNarration() {
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const speech = new SpeechSynthesisUtterance(hotspot.intro);
    speech.lang = 'zh-CN';
    speech.onend = () => setSpeaking(false);
    speech.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(speech);
    setSpeaking(true);
  }

  return <Card title={hotspot.name} actions={<button className="btn btn-sm" onClick={onClose}>关闭热点</button>}>
    <div className="stack" aria-live="polite">
      {hotspot.intro && <p className="prewrap">{hotspot.intro}</p>}
      {image && <img alt={hotspot.name} src={image} style={{ width: '100%', maxHeight: 240, objectFit: 'contain' }} />}
      {video && <video aria-label={`${hotspot.name}视频`} controls playsInline preload="metadata" src={video} style={{ width: '100%' }} />}
      {audio && <audio aria-label={`${hotspot.name}讲解`} controls preload="metadata" src={audio} />}
      {narration && <div><button className="btn btn-sm" onClick={toggleNarration}>{speaking ? '停止朗读' : '朗读讲解'}</button></div>}
      {url && <a className="link-btn" href={url} target="_blank" rel="noreferrer">查看扩展资料</a>}
    </div>
  </Card>;
}
