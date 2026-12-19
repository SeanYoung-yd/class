import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { request, httpMode } from '@/api/client';
import { Card, Field } from '@/components/ui';
import { useAsyncAction } from '../common';
import { stopStream } from '@/lib/camera';

interface LiveRoom {
  id: string;
  title: string;
  host: boolean;
  viewers: { id: string; offer: RTCSessionDescriptionInit | null; answer: RTCSessionDescriptionInit | null }[];
}

function gatherCandidates(peer: RTCPeerConnection): Promise<void> {
  if (peer.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      peer.removeEventListener('icegatheringstatechange', onChange);
      resolve();
    };
    const onChange = () => { if (peer.iceGatheringState === 'complete') finish(); };
    const timer = window.setTimeout(finish, 4000);
    peer.addEventListener('icegatheringstatechange', onChange);
  });
}

export function LiveClassroom({ cid, teacher }: { cid: string; teacher: boolean }) {
  const base = `/courses/${cid}/live`;
  const networked = httpMode === 'http';
  const supportsMedia = window.isSecureContext && typeof RTCPeerConnection !== 'undefined';
  const room = useQuery({ queryKey: ['live-room', cid], queryFn: () => request<LiveRoom | null>('GET', base), enabled: networked, refetchInterval: 1200, refetchIntervalInBackground: true });
  const stream = useRef<MediaStream | null>(null);
  const publisher = useRef(new Map<string, RTCPeerConnection>());
  const receiver = useRef<RTCPeerConnection | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const requestedAnswer = useRef('');
  const [publishId, setPublishId] = useState('');
  const [viewerId, setViewerId] = useState('');
  const [title, setTitle] = useState('');
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [connected, setConnected] = useState(false);
  const [connectionError, setConnectionError] = useState('');
  const { run, busy } = useAsyncAction();

  useEffect(() => {
    const peers = publisher.current;
    return () => {
      peers.forEach((peer) => peer.close());
      receiver.current?.close();
      stopStream(stream.current);
    };
  }, []);

  useEffect(() => {
    if (!publishId) return;
    const touch = window.setInterval(() => {
      void request('PUT', `${base}/${publishId}`).catch(() => setConnectionError('直播会话已断开'));
    }, 3500);
    return () => window.clearInterval(touch);
  }, [base, publishId]);

  useEffect(() => {
    if (!publishId || room.data?.id !== publishId || !stream.current) return;
    const output = stream.current;
    const peers = publisher.current;
    const viewers = room.data.viewers;
    for (const [id, peer] of peers) {
      if (!viewers.some((viewer) => viewer.id === id)) { peer.close(); peers.delete(id); }
    }
    for (const viewer of viewers) {
      if (!viewer.offer || viewer.answer || peers.has(viewer.id)) continue;
      const peer = new RTCPeerConnection({ iceServers: [] });
      peers.set(viewer.id, peer);
      output.getTracks().forEach((track) => peer.addTrack(track, output));
      void (async () => {
        await peer.setRemoteDescription(viewer.offer!);
        await peer.setLocalDescription(await peer.createAnswer());
        await gatherCandidates(peer);
        await request('PUT', `${base}/${publishId}/viewers/${viewer.id}`, peer.localDescription);
      })().catch(() => { peer.close(); peers.delete(viewer.id); });
    }
  }, [base, publishId, room.data]);

  useEffect(() => {
    const viewer = room.data?.viewers.find((entry) => entry.id === viewerId);
    if (!viewer?.answer || !receiver.current || requestedAnswer.current === viewerId) return;
    requestedAnswer.current = viewerId;
    void receiver.current.setRemoteDescription(viewer.answer).catch(() => setConnectionError('连接未建立，请重新加入直播。'));
  }, [room.data, viewerId]);

  useEffect(() => {
    if (video.current) video.current.srcObject = publishId ? stream.current : remoteStream;
  }, [publishId, remoteStream]);

  useEffect(() => {
    if (!viewerId || room.isPending || room.data) return;
    receiver.current?.close();
    setViewerId('');
    setRemoteStream(null);
    setConnected(false);
  }, [room.data, room.isPending, viewerId]);

  async function publish(event: React.FormEvent) {
    event.preventDefault();
    setConnectionError('');
    await run(async () => {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('浏览器无法访问摄像头，请使用本机地址或受信任的 HTTPS 地址');
      const media = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      try {
        const created = await request<{ id: string }>('POST', base, { title });
        stream.current = media;
        setPublishId(created.id);
      } catch (failure) {
        stopStream(media);
        throw failure;
      }
    }, '直播已开始');
  }

  async function join(roomId: string) {
    setConnectionError('');
    setConnected(false);
    receiver.current?.close();
    const peer = new RTCPeerConnection({ iceServers: [] });
    receiver.current = peer;
    peer.addTransceiver('video', { direction: 'recvonly' });
    peer.addTransceiver('audio', { direction: 'recvonly' });
    peer.ontrack = (event) => {
      if (event.streams[0]) setRemoteStream(event.streams[0]);
    };
    peer.onconnectionstatechange = () => {
      setConnected(peer.connectionState === 'connected');
      if (peer.connectionState === 'failed') setConnectionError('直播连接失败，请确认设备处于同一局域网后重新加入。');
    };
    const viewer = await run(async () => {
      await peer.setLocalDescription(await peer.createOffer());
      await gatherCandidates(peer);
      return request<{ id: string }>('POST', `${base}/${roomId}/viewers`, peer.localDescription);
    });
    if (viewer) setViewerId(viewer.id);
    else peer.close();
  }

  async function stop() {
    await run(() => request('DELETE', `${base}/${publishId}`), '直播已结束');
    publisher.current.forEach((peer) => peer.close());
    publisher.current.clear();
    stopStream(stream.current);
    stream.current = null;
    setPublishId('');
  }

  return <Card title="课程直播" meta={room.data?.title}>
    {!networked ? <p>通过本机课程服务打开课堂，师生即可参加直播。</p>
      : !supportsMedia ? <p>请使用本机地址或受信任的 HTTPS 地址参加直播。</p>
      : <div className="stack">
        {(publishId || viewerId) && <video ref={video} className="live-video" autoPlay playsInline muted={!!publishId} controls aria-label="课堂直播画面" />}
        {connectionError && <p className="notice warn" role="status">{connectionError}</p>}
        {publishId ? <button className="btn btn-danger" disabled={busy} onClick={stop}>结束直播</button>
          : room.data ? <button className="btn btn-primary" disabled={busy || room.data.host || connected} onClick={() => join(room.data!.id)}>{connected ? '观看中' : viewerId ? '重新连接' : '观看直播'}</button>
          : teacher ? <form className="stack" onSubmit={publish}>
            <Field label="直播标题" hint="可选。留空时显示为「课程直播」。"><input className="input" maxLength={100} placeholder="例如：第 2 周答疑 · 现场勘验" value={title} onChange={(event) => setTitle(event.target.value)} /></Field>
            <button type="submit" className="btn btn-primary" disabled={busy}>开始直播</button>
          </form> : <p className="caption">当前没有直播</p>}
      </div>}
  </Card>;
}
