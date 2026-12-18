import { useEffect, useRef, useState } from 'react';

export function Recorder({ onRecord }: { onRecord: (file: File) => void | Promise<void> }) {
  const recorder = useRef<MediaRecorder>();
  const stream = useRef<MediaStream>();
  const active = useRef(false);
  const [recording, setRecording] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      stream.current?.getTracks().forEach((track) => track.stop());
      if (recorder.current?.state === 'recording') recorder.current.stop();
    };
  }, []);
  async function begin() {
    setError(''); setStarting(true);
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('当前浏览器无法开启麦克风，可以上传音频文件。');
      const input = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) { input.getTracks().forEach((track) => track.stop()); return; }
      stream.current = input;
      const device = new MediaRecorder(input);
      recorder.current = device;
      const chunks: Blob[] = [];
      device.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      device.onstop = async () => {
        input.getTracks().forEach((track) => track.stop());
        if (!active.current) return;
        setRecording(false);
        if (!chunks.length) { setError('未采集到录音，请检查麦克风。'); return; }
        const type = device.mimeType || chunks[0].type;
        const name = `课程录音-${new Date().toISOString().slice(0, 10)}.${type.includes('mp4') ? 'm4a' : 'webm'}`;
        try { await onRecord(new File(chunks, name, { type })); }
        catch (e) { setError(e instanceof Error ? e.message : '录音保存失败，请重试。'); }
      };
      device.start();
      setRecording(true);
    } catch (e) {
      stream.current?.getTracks().forEach((track) => track.stop());
      setError(e instanceof Error && e.name === 'Error' ? e.message : '无法使用麦克风，请授予权限或上传音频。');
    } finally { if (active.current) setStarting(false); }
  }
  return <div className="stack" style={{ gap: 4 }}><div>{recording ? <button className="btn btn-primary" onClick={() => recorder.current?.stop()}>结束录音</button> : <button className="btn" disabled={starting} onClick={() => void begin()}>{starting ? '正在开启麦克风' : '开始录音'}</button>}</div>{error && <div className="notice warn" role="alert">{error}</div>}</div>;
}
