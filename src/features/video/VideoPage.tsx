import { useEffect, useState, type PointerEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { PageHeader, Card, Loading, StateView, InfoNote, Field, Modal, DataTable, InlineError, useToast, FileDropzone } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { MediaPlayer, fmt } from '@/renderers/MediaPlayer';
import { uploadVideoFile, VIDEO_LIMIT } from './uploadVideo';
import { learningEventLabel } from '@/data/labels';
import '../media/courseContent.css';

const formatEndSeconds = (seconds: number) => seconds.toFixed(1);

export function VideoPage() {
  const cid = useCid(); const { tpid = 'TP-001' } = useParams();
  const q = useQuery({ queryKey: ['video', cid, tpid], queryFn: () => api.video.get(cid, tpid) });
  const { run, busy, error } = useAsyncAction();
  const { push } = useToast();
  const [start, setStart] = useState(0); const [endSec, setEndSec] = useState(0); const [time, setTime] = useState(0);
  const [endInput, setEndInput] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ start: number; end: number }>();
  const [sliderPointer, setSliderPointer] = useState<number | null>(null);
  const [replaceOpen, setReplaceOpen] = useState(false); const [newName, setNewName] = useState(''); const [progress, setProgress] = useState<number | undefined>(undefined); const [uploadError, setUploadError] = useState('');
  const [invariants, setInvariants] = useState<any>(null);
  const asset = q.data?.asset;
  const duration = asset?.durationSec ?? 0;
  useEffect(() => {
    if (asset) {
      const { startSec, endSec } = asset;
      setStart(startSec);
      setEndSec(endSec);
      setEndInput(null);
      setPreview({ start: startSec, end: endSec });
    }
  }, [asset]);
  useEffect(() => {
    if (sliderPointer === null) return;
    function release(event: globalThis.PointerEvent) {
      if (event.pointerId === sliderPointer) setSliderPointer(null);
    }
    function cancel() { setSliderPointer(null); }
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      window.removeEventListener('blur', cancel);
    };
  }, [sliderPointer]);
  const formatSeconds = (seconds: number) => Number(seconds.toFixed(2));
  const displayDuration = formatEndSeconds(duration);
  const typedEnd = endInput === '' ? NaN : Number(endInput ?? endSec);
  const end = endInput !== null && typedEnd === Number(displayDuration) ? duration : typedEnd;
  const localError =
    !Number.isFinite(end) ? '请输入终点秒数' :
    end <= start ? '终点必须大于起点' :
    end - start < 5 ? '片段最短 5 秒' :
    end > duration ? `终点不能超过 ${displayDuration} 秒` :
    start < 0 ? '起点不能小于 0' : '';
  const sliderEnd = localError ? endSec : end;

  useEffect(() => {
    if (sliderPointer !== null || localError) return;
    const timer = window.setTimeout(() => {
      setPreview((current) => current?.start === start && current.end === end ? current : { start, end });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [start, end, localError, sliderPointer]);

  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data || !asset) return <StateView kind="error" />;
  const d = q.data;

  function beginSliderDrag(event: PointerEvent<HTMLInputElement>) {
    if (event.isPrimary && event.button === 0) setSliderPointer(event.pointerId);
  }

  function setEnd(value: number) {
    setEndSec(value);
    setEndInput(null);
  }

  async function upload(file: File) {
    setUploadError('');
    try {
      const uploaded = await uploadVideoFile(asset.id, file, setProgress);
      const r = await api.video.replace(cid, tpid, { ...uploaded, name: newName || file.name });
      setInvariants(r.invariants); setReplaceOpen(false); q.refetch();
      push('success', '视频已上传，历史学习记录与成绩保持不变');
    } catch (error) { setUploadError(error instanceof Error ? error.message : '无法读取视频，请检查文件后重试'); }
    finally { setProgress(undefined); }
  }
  return <div>
    <PageHeader eyebrow="内容资源 · 视频任务点" title="视频任务点" sub={`${asset.name} · 片段 ${fmt(asset.startSec)}–${fmt(asset.endSec)} · 有效时长 ${formatSeconds(asset.endSec - asset.startSec)} 秒`} actions={<><span className={asset.file ? 'tag blue' : 'tag gray'}>{asset.file ? '已上传' : '素材待上传'}</span><Link className="btn" to={`/c/${cid}/content/media`}>返回富媒体</Link></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    {invariants && <div className="notice success" style={{ marginBottom: 12 }}>上传成功：历史学习记录 {invariants.learningRecordCount} 条、成绩 {invariants.scoreCount} 条均未改变。</div>}
    <div className="grid course-content-split">
      <div className="stack">
        <MediaPlayer asset={asset} title={asset.name} startSec={preview?.start} endSec={preview?.end} onTime={setTime} />
        <Card title="片段设置" meta="0 ≤ 起点 < 终点 ≤ 视频时长；最短 5 秒；保存后任务点有效时长按片段">
          <div className="grid grid-2">
            <Field label="起点（秒）"><input className="input" type="number" min={0} max={duration} value={start} onChange={(e) => setStart(Number(e.target.value))} /></Field>
            <Field label="终点（秒）" error={localError}>
              <input
                className="input"
                type="number"
                min={0}
                max={displayDuration}
                step="any"
                value={endInput ?? formatEndSeconds(endSec)}
                onChange={(e) => setEndInput(e.target.value)}
                onBlur={() => { if (!localError) setEnd(end); }}
              />
            </Field>
          </div>
          <div className="grid grid-2" style={{ marginTop: 12 }}>
            <Field label={`拖动起点 · ${fmt(start)}`}><input className="range" type="range" min={0} max={Math.max(0, duration - 5)} step={1} value={start} onPointerDown={beginSliderDrag} onChange={(e) => setStart(Number(e.target.value))} /></Field>
            <Field label={`拖动终点 · ${fmt(sliderEnd)}`}><input className="range" type="range" min={Math.min(duration, 5)} max={duration} step="any" value={sliderEnd} onPointerDown={beginSliderDrag} onChange={(e) => setEnd(Number(e.target.value))} /></Field>
          </div>
          <div className="caption">播放位置 {fmt(time)}</div>
          <div className="row" style={{ marginTop: 10, justifyContent: 'space-between' }}>
            <div><div className="caption">有效时长（终点 − 起点）</div><b style={{ fontSize: 20 }}>{Number.isFinite(end) ? `${formatSeconds(Math.max(0, end - start))} 秒` : '—'}</b></div>
            <div className="btn-row"><button className="btn" onClick={() => { setStart(0); setEnd(Math.min(duration, 600)); }}>恢复默认片段</button><button className="btn btn-primary" disabled={busy || !!localError} onClick={() => run(() => api.video.clip(cid, tpid, start, end), '已保存').then(() => q.refetch())}>保存片段</button></div>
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
          <div className="rp-stat"><span>编码/帧率</span><b>{asset.specValid ? `${asset.declared.videoCodec} / ${asset.declared.audioCodec} · ${asset.declared.fps} 帧/秒` : '待核验'}</b></div>
          <div className="rp-stat"><span>字幕</span><b>{asset.subtitles ? `${asset.subtitles.maxCharsPerLine} 字/行` : '未提供'}</b></div>
          <InfoNote>任务点视频要求 8–12 分钟，字幕每行最多 14 字。</InfoNote>
        </Card>
      </div>
    </div>
    <Modal open={replaceOpen} title="上传视频" onClose={() => setReplaceOpen(false)} footer={<><button className="btn" onClick={() => setReplaceOpen(false)}>取消</button><span className="caption">选择文件后自动上传</span></>}>
      <div className="stack">
        <Field label="版本名称（可选）"><input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="默认使用文件名" /></Field>
        <FileDropzone accept="video/mp4,video/webm" maxSize={VIDEO_LIMIT} label="拖拽视频到此处，或点击选择" hint="支持 MP4/WebM，单个不超过 500MB" onFile={upload} progress={progress} error={uploadError} />
        <InfoNote>上传会新增视频版本并切换为当前版本；历史学习记录与成绩不会重算。</InfoNote>
      </div>
    </Modal>
  </div>;
}
