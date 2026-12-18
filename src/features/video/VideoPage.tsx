import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { PageHeader, Card, Loading, StateView, MaterialBadge, InfoNote, Field, Modal, DataTable, InlineError, useToast, FileDropzone } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { MediaPlayer, fmt, type MeasuredMeta } from '@/renderers/MediaPlayer';
import { putMedia, sha256 } from '@/lib/mediaStore';
import { learningEventLabel } from '@/data/labels';

export function VideoPage() {
  const cid = useCid(); const { tpid = 'TP-001' } = useParams();
  const q = useQuery({ queryKey: ['video', cid, tpid], queryFn: () => api.video.get(cid, tpid) });
  const { run, busy, error } = useAsyncAction();
  const { push } = useToast();
  const [start, setStart] = useState(0); const [end, setEnd] = useState(0); const [time, setTime] = useState(0);
  const [replaceOpen, setReplaceOpen] = useState(false); const [newName, setNewName] = useState(''); const [progress, setProgress] = useState<number | undefined>(undefined); const [uploadError, setUploadError] = useState('');
  const [invariants, setInvariants] = useState<any>(null);
  const probeRef = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (q.data?.asset) { setStart(q.data.asset.startSec); setEnd(q.data.asset.endSec); } }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data; const asset = d.asset; const duration = asset.durationSec;
  const localError = end <= start ? '终点必须大于起点' : end - start < 5 ? '片段最短 5 秒' : end > duration ? `终点不能超过 ${duration} 秒` : start < 0 ? '起点不能小于 0' : '';

  async function probe(file: File): Promise<MeasuredMeta> {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const v = document.createElement('video');
      v.preload = 'metadata'; v.src = url;
      v.onloadedmetadata = () => { const m = { durationSec: v.duration, width: v.videoWidth, height: v.videoHeight, bitrateKbps: Math.round((file.size * 8) / Math.max(1, v.duration) / 1000) }; URL.revokeObjectURL(url); resolve(m); };
      v.onerror = () => { URL.revokeObjectURL(url); reject(new Error('无法读取视频元数据，请确认文件完整且编码受浏览器支持')); };
    });
  }
  async function upload(file: File) {
    setUploadError('');
    if (!/video\/(mp4|webm)/.test(file.type) && !/\.(mp4|webm)$/i.test(file.name)) { setUploadError('仅支持 MP4 或 WebM 视频'); return; }
    if (file.size > 500 * 1024 * 1024) { setUploadError('视频不能超过 500MB'); return; }
    setProgress(20);
    try {
      const meta = await probe(file);
      setProgress(50);
      const digest = await sha256(file);
      const stored = await putMedia(asset.id, file);
      setProgress(80);
      const r = await run(() => api.video.replace(cid, tpid, { name: newName || file.name, durationSec: meta.durationSec, file: { name: file.name, mime: file.type || 'video/mp4', size: file.size, storageKey: stored.storageKey, sha256: digest }, measured: meta }), '视频已上传，播放器将读取实测元数据');
      setProgress(100);
      if (r) { setInvariants(r.invariants); setReplaceOpen(false); q.refetch(); push('success', '视频已上传，历史学习记录与成绩保持不变'); }
    } catch (err: any) { setUploadError(err?.message ?? '上传失败，请重试'); setProgress(undefined); }
  }
  return <div>
    <PageHeader eyebrow="内容资源 · 视频任务点" title="视频任务点" id={tpid} sub={`${asset.name} · 片段 ${fmt(asset.startSec)}–${fmt(asset.endSec)} · 有效时长 ${asset.endSec - asset.startSec} 秒`} actions={<><MaterialBadge status={asset.file ? 'passed' : 'empty'} /><Link className="btn" to={`/c/${cid}/content/media`}>返回富媒体</Link></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    {invariants && <div className="notice success" style={{ marginBottom: 12 }}>上传成功：历史学习记录 {invariants.learningRecordCount} 条、成绩 {invariants.scoreCount} 条均未改变。</div>}
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 360px', alignItems: 'start' }}>
      <div className="stack">
        <MediaPlayer asset={asset} title={asset.name} startSec={start} endSec={end} onTime={setTime} onMeta={() => {}} />
        <Card title="片段设置" meta="0 ≤ 起点 < 终点 ≤ 视频时长；最短 5 秒；保存后任务点有效时长按片段">
          <div className="grid grid-2">
            <Field label="起点（秒）"><input className="input" type="number" min={0} max={duration} value={start} onChange={(e) => setStart(Number(e.target.value))} /></Field>
            <Field label="终点（秒）" error={localError}><input className="input" type="number" min={0} max={duration} value={end} onChange={(e) => setEnd(Number(e.target.value))} /></Field>
          </div>
          <div className="row" style={{ marginTop: 10, justifyContent: 'space-between' }}>
            <div><div className="caption">有效时长（终点 − 起点）</div><b style={{ fontSize: 20 }}>{Math.max(0, end - start)} 秒</b></div>
            <div className="btn-row"><button className="btn" onClick={() => { setStart(0); setEnd(Math.min(duration, 600)); }}>恢复默认片段</button><button className="btn btn-primary" disabled={busy || !!localError} onClick={() => run(() => api.video.clip(cid, tpid, start, end), '片段已保存，有效时长已更新')}>保存片段</button></div>
          </div>
          {localError && <InlineError>{localError}</InlineError>}
          <div className="caption" style={{ marginTop: 8 }}>片段只记录起止时间，不转码、不裁剪源文件。</div>
        </Card>
        <Card title="学习记录与成绩" meta={`记录 ${d.records?.length ?? 0} 条 · 成绩 ${d.scores?.length ?? 0} 条；上传只新增版本，不重算历史`}>
          <div className="grid grid-2" style={{ alignItems: 'start' }}>
            <div><div className="caption" style={{ marginBottom: 6 }}>学习记录</div><DataTable rows={d.records ?? []} rowKey={(r: any) => r.id} columns={[{ key: 'id', title: '编号', render: (r: any) => <span className="mono">{r.id}</span> }, { key: 'studentId', title: '学生' }, { key: 'event', title: '事件', render: (r: any) => learningEventLabel(r.event) }, { key: 'positionSec', title: '位置', kind: 'number', render: (r: any) => r.positionSec != null ? `${r.positionSec}s` : '—' }]} /></div>
            <div><div className="caption" style={{ marginBottom: 6 }}>成绩</div><DataTable rows={d.scores ?? []} rowKey={(r: any) => r.id} columns={[{ key: 'studentId', title: '学生' }, { key: 'score', title: '分数', kind: 'number' }, { key: 'gradedAt', title: '时间', render: (r: any) => fmtDate(r.gradedAt) }]} /></div>
          </div>
        </Card>
      </div>
      <div className="stack">
        <Card title="素材与版本" meta="支持 MP4/WebM，单个不超过 500MB">
          <div className="rp-stat"><span>当前版本</span><b>{asset.versions.find((v: any) => v.isCurrent)?.versionNo ?? 1}</b></div>
          <div className="rp-stat"><span>实测时长</span><b>{asset.measured ? fmt(asset.measured.durationSec) : '—'}</b></div>
          <div className="rp-stat"><span>分辨率</span><b>{asset.measured ? `${asset.measured.width}×${asset.measured.height}` : '—'}</b></div>
          <div className="rp-stat"><span>平均码率</span><b>{asset.measured ? `${asset.measured.bitrateKbps} kbps` : '—'}</b></div>
          <button className="btn btn-primary" style={{ width: '100%', marginTop: 10 }} onClick={() => { setNewName(''); setUploadError(''); setProgress(undefined); setReplaceOpen(true); }}>上传或替换视频</button>
          <div className="stack" style={{ gap: 4, marginTop: 10 }}>{asset.versions.map((v: any) => <div key={v.id} className="between" style={{ borderBottom: '1px solid #EDF1F5', padding: '4px 0' }}><span className="caption">v{v.versionNo} · {v.name}</span><span className="caption">{v.isCurrent ? '当前' : fmt(v.durationSec)}</span></div>)}</div>
        </Card>
        <Card title="规格核对" meta="以文件实测为准">
          <div className="rp-stat"><span>文件</span><b>{asset.file?.name ?? '未上传'}</b></div>
          <div className="rp-stat"><span>编码/帧率</span><b>由内容方核验</b></div>
          <div className="rp-stat"><span>字幕</span><b>{asset.subtitles ? `${asset.subtitles.maxCharsPerLine} 字/行` : '未提供'}</b></div>
          <InfoNote>任务点视频建议 8–12 分钟、1080p/25 帧每秒/H.264/AAC；当前展示浏览器实测的时长、分辨率与平均码率。</InfoNote>
        </Card>
      </div>
    </div>
    <Modal open={replaceOpen} title="上传视频" onClose={() => setReplaceOpen(false)} footer={<><button className="btn" onClick={() => setReplaceOpen(false)}>取消</button><span className="caption">选择文件后自动上传</span></>}>
      <div className="stack">
        <Field label="版本名称（可选）"><input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="默认使用文件名" /></Field>
        <FileDropzone accept="video/mp4,video/webm" maxSize={500 * 1024 * 1024} label="拖拽视频到此处，或点击选择" hint="支持 MP4/WebM，单个不超过 500MB" onFile={upload} progress={progress} error={uploadError} />
        <InfoNote>上传会新增视频版本并切换为当前版本；历史学习记录与成绩不会重算。</InfoNote>
      </div>
    </Modal>
  </div>;
}
