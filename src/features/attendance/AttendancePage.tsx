import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/api';
import { request } from '@/api/client';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, InfoNote, Field, Toggle, DataTable, StatCard, FilterBar, Modal, cx, useToast, FileDropzone } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { cameraErrorMessage, captureFrame, openCamera, stopStream } from '@/lib/camera';
import { ATTENDANCE_STRATEGY_LABEL, FAILURE_POLICY_LABEL, attendanceStrategyLabel, failurePolicyLabel, keyOfLabel, sourceLabel } from '@/data/labels';

const SCENES = ['进入课程','视频开始','播放中定时','暂停再播','播放中随机','视频结束'];

export function AttendancePage() {
  const cid = useCid(); const user = useSession((s) => s.user);
  const policyQ = useQuery({ queryKey: ['attendance-policy', cid], queryFn: () => api.attendance.policy(cid) });
  const roster = useQuery({ queryKey: ['attendance-roster', cid], enabled: user?.role !== 'student', queryFn: () => request<{ roster: { id: string; name: string }[] }>('GET', `/courses/${cid}/classroom`) });
  const [studentId, setStudentId] = useState(''); const [scene, setScene] = useState(''); const [date, setDate] = useState('');
  const recordsQ = useQuery({ queryKey: ['attendance-records', cid, studentId, scene, date], queryFn: () => api.attendance.records(cid, { studentId: studentId || undefined, scene: scene || undefined, date: date || undefined, pageSize: 50 }) });
  const { run, busy, error } = useAsyncAction();
  const { push } = useToast();
  const [policy, setPolicy] = useState<any>(null);
  const [image, setImage] = useState<any>(null);
  const [camera, setCamera] = useState<{ record: any; reason?: string } | null>(null);
  const [cameraError, setCameraError] = useState('');
  const [previewReady, setPreviewReady] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mounted = useRef(true);
  const activePreview = useRef<symbol | null>(null);
  const isStudent = user?.role === 'student';
  const attachPreview = useCallback((video: HTMLVideoElement | null) => {
    videoRef.current = video;
    if (video && streamRef.current) {
      video.srcObject = streamRef.current;
      void video.play().catch(() => {});
    }
  }, []);
  useEffect(() => { if (policyQ.data) setPolicy(policyQ.data); }, [policyQ.data]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; stopStream(streamRef.current); }; }, []);
  if (policyQ.isLoading || recordsQ.isLoading) return <Loading />;
  if (policyQ.isError || recordsQ.isError || !policy) return <StateView kind="error" />;

  async function startPreview(record: any) {
    const preview = Symbol();
    activePreview.current = preview;
    setCamera({ record }); setCameraError('');
    setPreviewReady(false);
    try {
      const stream = await openCamera();
      if (!mounted.current || activePreview.current !== preview) { stopStream(stream); return; }
      streamRef.current = stream;
      attachPreview(videoRef.current);
    } catch (err) {
      if (mounted.current && activePreview.current === preview) setCameraError(cameraErrorMessage(err));
    }
  }
  async function enterCourse() {
    const r = await run(() => api.attendance.enter(cid, { studentId: studentId || undefined }), '已记录进入课程');
    if (r && mounted.current) { recordsQ.refetch(); await startPreview(r.record); }
  }
  async function captureNow() {
    if (!previewReady || busy || !videoRef.current || !camera) return;
    try {
      const data = captureFrame(videoRef.current);
      const saved = await run(() => api.attendance.saveImage(cid, camera.record.id, { image: data, source: 'camera' }), '本人画面已保存到考勤记录');
      if (saved) { closeCamera(); recordsQ.refetch(); }
    } catch (err) { setCameraError(cameraErrorMessage(err)); }
  }
  async function uploadPhoto(file: File) {
    if (!camera?.record) return;
    if (file.size > 500 * 1024) { push('error', '照片不能超过 500KB'); return; }
    const reader = new FileReader();
    reader.onload = async () => { await run(() => api.attendance.saveImage(cid, camera.record.id, { image: String(reader.result), source: 'upload' }), '照片已保存到考勤记录'); setUploadOpen(false); closeCamera(); recordsQ.refetch(); };
    reader.readAsDataURL(file);
  }
  function closeCamera() {
    activePreview.current = null;
    stopStream(streamRef.current);
    streamRef.current = null;
    setCamera(null);
    setCameraError('');
    setPreviewReady(false);
  }
  async function capture(sceneName: string) {
    const r = await run(() => api.attendance.capture(cid, { scene: sceneName, trigger: '课程事件', policy: policy.strategy, studentId: isStudent ? undefined : studentId || undefined }), `已记录：${sceneName}`);
    if (r) recordsQ.refetch();
  }
  return <div>
    <PageHeader eyebrow="教学运行 · 课堂与考勤" title="课堂与考勤" sub="进入课程时记录考勤。授权后可以预览，确认后拍摄并保存。" />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    <div className="grid grid-4" style={{ marginBottom: 14 }}>
      <StatCard label="考勤记录" value={recordsQ.data?.total ?? 0} unit="条" accent />
      <StatCard label="定时策略" value={Math.round(policy.intervalSec / 60)} unit="分钟" note="按时段记录" />
      <StatCard label="随机范围" value={`${policy.randomRange?.[0] ?? 300}–${policy.randomRange?.[1] ?? 900}`} unit="秒" />
      <StatCard label="失败策略" value={policy.failurePolicy === 'block' ? '不允许继续' : '记录后继续'} />
    </div>
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 360px', alignItems: 'start' }}>
      <div className="stack">
        <Card title="课程考勤">
          <div className="row"><button className="btn btn-primary" disabled={busy} onClick={enterCourse}>进入课程</button>{SCENES.slice(1).map((s) => <button key={s} className="btn" disabled={busy} onClick={() => capture(s)}>{s}</button>)}</div>
          <div className="notice" style={{ marginTop: 10 }}>摄像头抓拍仅用于本课程考勤，图片保存在本地，不上传外部服务。</div>
        </Card>
        <Card title="考勤记录" meta={`${recordsQ.data?.total ?? 0} 条 · 学生仅看本人`}>
          <FilterBar>
            {!isStudent && <Field label="学生"><select className="select" value={studentId} onChange={(e) => setStudentId(e.target.value)}><option value="">全部学生</option>{roster.data?.roster.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}</select></Field>}
            <Field label="场景"><select className="select" value={scene} onChange={(e) => setScene(e.target.value)}><option value="">全部场景</option>{SCENES.map((s) => <option key={s}>{s}</option>)}</select></Field>
            <Field label="日期"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <button className="btn" onClick={() => { setStudentId(''); setScene(''); setDate(''); }}>重置</button>
          </FilterBar>
          <DataTable rows={recordsQ.data?.items ?? []} rowKey={(r: any) => r.id} columns={[
            { key: 'at', title: '时间', render: (r: any) => fmtDate(r.at) },
            { key: 'studentId', title: '学生' }, { key: 'scene', title: '场景' },
            { key: 'trigger', title: '触发', render: (r: any) => <span className="tag gray">{r.trigger}</span> },
            { key: 'result', title: '比对', render: (r: any) => r.result === 'matched' ? <span className="tag green">比对通过</span> : r.result === 'failed' ? <span className="tag red">未通过</span> : <span className="tag gray">未比对</span> },
            { key: 'source', title: '来源', render: (r: any) => <span className="tag">{sourceLabel(r.source)}</span> },
            { key: 'actions', title: '操作', render: (r: any) => <button className="link-btn" disabled={!r.image} onClick={async () => { const res = await api.attendance.image(cid, r.id); setImage({ ...r, ...res }); }}>{r.image ? '查看画面' : '无画面'}</button> }
          ]} />
        </Card>
      </div>
      <div className="stack">
        {!isStudent && <Card title="策略配置" meta="保存后即时生效">
          <div className="stack">
            <Field label="策略类型"><select className="select" value={attendanceStrategyLabel(policy.strategy)} onChange={(e) => setPolicy({ ...policy, strategy: keyOfLabel(ATTENDANCE_STRATEGY_LABEL, e.target.value, 'interval') })}>{Object.keys(ATTENDANCE_STRATEGY_LABEL).map((key) => <option key={key} value={ATTENDANCE_STRATEGY_LABEL[key]}>{key === 'interval' ? '定时（默认 600 秒）' : '随机（300–900 秒）'}</option>)}</select></Field>
            <Field label="定时间隔（秒）"><input className="input" type="number" value={policy.intervalSec} onChange={(e) => setPolicy({ ...policy, intervalSec: Number(e.target.value) })} /></Field>
            <Field label="随机范围（秒）"><div className="row"><input className="input" type="number" value={policy.randomRange?.[0] ?? 300} onChange={(e) => setPolicy({ ...policy, randomRange: [Number(e.target.value), policy.randomRange?.[1] ?? 900] })} /><span>—</span><input className="input" type="number" value={policy.randomRange?.[1] ?? 900} onChange={(e) => setPolicy({ ...policy, randomRange: [policy.randomRange?.[0] ?? 300, Number(e.target.value)] })} /></div></Field>
            <Field label="失败策略"><select className="select" value={failurePolicyLabel(policy.failurePolicy)} onChange={(e) => setPolicy({ ...policy, failurePolicy: keyOfLabel(FAILURE_POLICY_LABEL, e.target.value, 'continue_with_exception') })}>{Object.keys(FAILURE_POLICY_LABEL).map((key) => <option key={key} value={FAILURE_POLICY_LABEL[key]}>{FAILURE_POLICY_LABEL[key]}</option>)}</select></Field>
            <div className="row"><Toggle checked={!!policy.sceneEnter} onChange={(v) => setPolicy({ ...policy, sceneEnter: v })} label="进入课程记录" /><Toggle checked={!!policy.videoNodes} onChange={(v) => setPolicy({ ...policy, videoNodes: v })} label="视频四个节点" /></div>
            <button className="btn btn-primary" disabled={busy} onClick={() => run(() => api.attendance.savePolicy(cid, policy), '考勤策略已保存')}>保存策略</button>
          </div>
        </Card>}
        <Card title="隐私说明"><InfoNote>摄像头只在进入课程时调用，画面仅用于本课程考勤；拒绝授权时可上传照片或跳过，不影响进入课程。</InfoNote></Card>
      </div>
    </div>
    <Modal open={!!camera} title="进入课程 · 采集画面" onClose={closeCamera} wide footer={<><button className="btn" onClick={closeCamera}>跳过采集</button><button className="btn" onClick={() => setUploadOpen(true)}>上传照片</button><button className="btn btn-primary" disabled={busy || !previewReady || !!cameraError} onClick={captureNow}>拍摄并保存</button></>}>
      <div className="stack">
        <div className="camera-stage"><video onCanPlay={() => setPreviewReady(true)} ref={attachPreview} muted playsInline aria-label="摄像头预览" /><div className="camera-ring" aria-hidden="true" /></div>
        {cameraError && <div className="notice warn" role="alert">{cameraError}</div>}
        <InfoNote>画面仅保存在本地考勤记录中；拍摄前请确认本人在画面内。</InfoNote>
        <FileDropzone accept="image/png,image/jpeg" maxSize={500 * 1024} label="无法使用摄像头？上传一张本人照片" onFile={uploadPhoto} hint="支持 PNG/JPEG，不超过 500KB" />
      </div>
    </Modal>
    <Modal open={!!image} title={`考勤画面 · ${image?.id ?? ''}`} onClose={() => setImage(null)} wide footer={<button className="btn" onClick={() => setImage(null)}>关闭</button>}>
      {image && <div><img src={image.image} alt={`${image.studentId} ${image.scene} 考勤画面`} style={{ width: '100%', borderRadius: 8, border: '1px solid var(--color-border)' }} /><div className="grid grid-3" style={{ marginTop: 10 }}><div><div className="caption">学生</div><b>{image.studentId}</b></div><div><div className="caption">场景</div><b>{image.scene}</b></div><div><div className="caption">时间</div><b>{fmtDate(image.at)}</b></div><div><div className="caption">来源</div><b>{sourceLabel(image.source)}</b></div><div><div className="caption">比对</div><b>{image.result === 'matched' ? '通过' : image.result === 'failed' ? '未通过' : '未比对'}</b></div><div><div className="caption">说明</div><b>{image.note}</b></div></div></div>}
    </Modal>
  </div>;
}
