import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/api';
import { request } from '@/api/client';
import { toMessage } from '@/api/errors';
import { PageHeader, Card, Loading, StateView, InfoNote, Field, Toggle, DataTable, StatCard, FilterBar, Modal, Meta } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { sourceLabel } from '@/data/labels';
import { playbackAttendanceEvents, videoAttendanceScenes, type AttendancePolicy, type AttendanceReviewResult } from '@/domain/attendance';
import type { AttendanceRecord } from '@/types/domain';

const SCENES = ['进入课程','视频开始','播放中','播放中定时','暂停再播','播放中随机','视频结束'];
const COMPARISON_STYLES = { matched: 'green', failed: 'red', unverified: 'gray' };
const REVIEW_LABELS = { matched: '已确认', failed: '已标记异常', unverified: '待教师复核' };
const CAPTURE_STRATEGIES = [{ value: 'interval', label: '定时抓拍' }, { value: 'random', label: '随机抓拍' }] as const;
const CAPTURE_FAILURES = [{ value: 'continue_with_exception', label: '记录后继续播放' }, { value: 'block', label: '暂停学习，重新开启摄像头' }] as const;

function ComparisonTag({ record }: { record: AttendanceRecord }) {
  const label = record.comparisonExample
    ? record.result === 'matched' ? '通过' : `比对异常（置信度 ${record.comparisonExample.confidence.toFixed(2)}）`
    : !record.image ? (record.taskPointId ? '未采集画面' : '人工登记') : REVIEW_LABELS[record.result];
  return <span className={`tag ${COMPARISON_STYLES[record.result]}`}>{label}</span>;
}

function attendanceSourceLabel(record: AttendanceRecord) {
  if (record.source === 'camera') return '摄像头采集';
  if (record.source === 'manual' && record.trigger === '人工登记') return '人工登记';
  return sourceLabel(record.source);
}

export function AttendancePage() {
  const cid = useCid();
  const queryClient = useQueryClient();
  const policyQ = useQuery({ queryKey: ['attendance-policy', cid], queryFn: () => api.attendance.policy(cid) });
  const roster = useQuery({ queryKey: ['attendance-roster', cid], queryFn: () => request<{ roster: { id: string; name: string }[] }>('GET', `/courses/${cid}/classroom`) });
  const [studentId, setStudentId] = useState(''); const [scene, setScene] = useState(''); const [date, setDate] = useState('');
  const [onlyPhotos, setOnlyPhotos] = useState(true);
  const recordsKey = ['attendance-records', cid, studentId, scene, date, onlyPhotos];
  const recordsQ = useQuery({ queryKey: recordsKey, queryFn: () => api.attendance.records(cid, { studentId: studentId || undefined, scene: scene || undefined, date: date || undefined, withImage: onlyPhotos, pageSize: 50 }), refetchOnWindowFocus: 'always' });
  const { run, busy, error } = useAsyncAction();
  const [policy, setPolicy] = useState<AttendancePolicy | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedRecord = recordsQ.data?.items.find((record) => record.id === selectedId);
  const canReview = selectedRecord?.image && !selectedRecord.comparisonExample && selectedRecord.result === 'unverified';
  const review = useMutation({
    mutationFn: ({ id, result }: { id: string; result: AttendanceReviewResult }) => api.attendance.review(cid, id, result),
    onSuccess: ({ record }) => {
      queryClient.setQueryData(recordsKey, (list: typeof recordsQ.data) => list && {
        ...list, items: list.items.map((item) => item.id === record.id ? record : item)
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['attendance-records', cid] })
  });
  useEffect(() => { if (policyQ.data) setPolicy(policyQ.data); }, [policyQ.data]);
  if (policyQ.isLoading || recordsQ.isLoading || (policyQ.data && !policy)) return <Loading />;
  if (policyQ.isError || (recordsQ.isError && !recordsQ.data) || !policy) return <StateView kind="error" />;
  const { strategy } = policy;

  async function registerAttendance(sceneName: string) {
    if (!studentId) return;
    const r = await run(() => api.attendance.capture(cid, { studentId, scene: sceneName, trigger: '人工登记', policy: strategy }), `已登记：${sceneName}`);
    if (r) recordsQ.refetch();
  }

  function closeCapture() {
    if (review.isPending) return;
    setSelectedId(null);
    review.reset();
  }

  return <div>
    <PageHeader eyebrow="教学运行" title="课堂与考勤" sub="配置课程抓拍节点，查看考勤记录并复核照片。" />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    <div className="stack" style={{ marginBottom: 'var(--space-2)' }}>
      <Card title="课程考勤" actions={<Link className="btn btn-primary" to={`/c/${cid}/overview`}>进入课程首页</Link>}>
        <div className="stack">
          <p className="muted">学生进入课程时可授权摄像头，预览并确认人脸抓拍。教师也可为指定学生人工登记考勤。</p>
          <p className="caption">现场抓拍保存后显示为「待教师复核」。</p>
        </div>
      </Card>
      <div className="grid grid-4">
        <StatCard label={onlyPhotos ? '带照片的考勤' : '考勤记录'} value={recordsQ.data?.total ?? 0} unit="条" accent />
        <StatCard label="定时策略" value={Math.round(policy.intervalSec / 60)} unit="分钟" note="按时段记录" />
        <StatCard label="随机范围" value={`${policy.randomRange?.[0] ?? 300}–${policy.randomRange?.[1] ?? 900}`} unit="秒" />
        <StatCard label="失败策略" value={policy.failurePolicy === 'block' ? '不允许继续' : '记录后继续'} />
      </div>
    </div>
    <div className="workspace-split">
      <div className="stack">
        <Card title="考勤记录" meta={`${recordsQ.data?.total ?? 0} 条记录 · 北京时间`} actions={<button className="btn btn-sm" disabled={recordsQ.isFetching} onClick={() => recordsQ.refetch()}>刷新记录</button>}>
          <FilterBar>
            <Field label="学生"><select className="select" value={studentId} onChange={(e) => setStudentId(e.target.value)}><option value="">全部学生</option>{roster.data?.roster.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}</select></Field>
            <Field label="场景"><select className="select" value={scene} onChange={(e) => setScene(e.target.value)}><option value="">全部场景</option>{SCENES.map((s) => <option key={s}>{s}</option>)}</select></Field>
            <Field label="日期"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Toggle checked={onlyPhotos} onChange={setOnlyPhotos} label="仅显示带照片记录" />
            <button className="btn" onClick={() => { setStudentId(''); setScene(''); setDate(''); }}>重置</button>
          </FilterBar>
          <div className="stack" style={{ marginBottom: 12 }}>
            <p className="caption">选择学生后可人工登记考勤。关闭照片筛选可查看未采集画面和人工登记的记录。</p>
            <div className="row" role="group" aria-label="人工登记考勤">
              {SCENES.map((sceneName) => <button key={sceneName} className="btn" disabled={busy || !studentId} onClick={() => registerAttendance(sceneName)}>{sceneName}</button>)}
            </div>
          </div>
          <DataTable<AttendanceRecord> rows={recordsQ.data?.items ?? []} empty={<StateView title="暂无符合条件的考勤记录" description="调整筛选条件，或等待学生完成抓拍。" />} columns={[
            { key: 'at', title: '时间', render: (r) => fmtDate(r.at) },
            { key: 'studentId', title: '学生' }, { key: 'scene', title: '场景' },
            { key: 'trigger', title: '触发', render: (r) => <span className="tag gray">{r.trigger}</span> },
            { key: 'result', title: '复核状态', render: (r) => <ComparisonTag record={r} /> },
            { key: 'source', title: '来源', render: (r) => <span className="tag">{attendanceSourceLabel(r)}</span> },
            { key: 'actions', title: '操作', render: (r) => (
              <button type="button" className="link-btn" style={{ display: 'inline-flex' }} aria-label={`${r.image ? '查看抓拍' : '查看考勤'} ${r.id}`} onClick={() => setSelectedId(r.id)}>
                {r.image ? <img src={r.image} alt="" width={44} height={34} style={{ objectFit: 'cover', borderRadius: 4, border: '1px solid var(--color-border)' }} /> : '查看'}
              </button>
            ) }
          ]} />
        </Card>
      </div>
      <div className="stack">
        <Card title="策略配置" meta="应用于本课程">
          <div className="stack">
            <Toggle checked={policy.sceneEnter} onChange={(sceneEnter) => setPolicy({ ...policy, sceneEnter })} label="进入课程抓拍" />
            <Toggle checked={policy.videoNodes} onChange={(videoNodes) => setPolicy({ ...policy, videoNodes })} label="视频学习抓拍" />
            {policy.videoNodes && <>
              <div className="row" role="group" aria-label="视频抓拍节点">{playbackAttendanceEvents.map((event) => {
                const selected = policy.playbackEvents ?? playbackAttendanceEvents;
                return <Toggle key={event} checked={selected.includes(event)} label={videoAttendanceScenes[event]}
                  onChange={(checked) => setPolicy({ ...policy, playbackEvents: checked ? [...selected, event] : selected.filter((item) => item !== event) })} />;
              })}</div>
              <Field label="播放期间抓拍"><select className="select" value={CAPTURE_STRATEGIES.find((item) => item.value === policy.strategy)?.label} onChange={(e) => setPolicy({ ...policy, strategy: CAPTURE_STRATEGIES.find((item) => item.label === e.target.value)?.value ?? policy.strategy })}>{CAPTURE_STRATEGIES.map((item) => <option key={item.value}>{item.label}</option>)}</select></Field>
              {policy.strategy === 'interval' ? <Field label="定时间隔（秒）"><input className="input" type="number" min={30} value={policy.intervalSec} onChange={(e) => setPolicy({ ...policy, intervalSec: e.target.valueAsNumber })} /></Field> :
                <div className="row"><Field label="随机下限（秒）"><input className="input" type="number" min={30} value={policy.randomRange[0]} onChange={(e) => setPolicy({ ...policy, randomRange: [e.target.valueAsNumber, policy.randomRange[1]] })} /></Field><Field label="随机上限（秒）"><input className="input" type="number" min={30} value={policy.randomRange[1]} onChange={(e) => setPolicy({ ...policy, randomRange: [policy.randomRange[0], e.target.valueAsNumber] })} /></Field></div>}
              <Field label="视频无法采集时"><select className="select" value={CAPTURE_FAILURES.find((item) => item.value === policy.failurePolicy)?.label} onChange={(e) => setPolicy({ ...policy, failurePolicy: CAPTURE_FAILURES.find((item) => item.label === e.target.value)?.value ?? policy.failurePolicy })}>{CAPTURE_FAILURES.map((item) => <option key={item.value}>{item.label}</option>)}</select></Field>
            </>}
            <button className="btn btn-primary" disabled={busy} onClick={() => run(() => api.attendance.savePolicy(cid, policy), '考勤策略已保存')}>保存策略</button>
          </div>
        </Card>
        <Card title="隐私说明"><InfoNote>学生须授权摄像头才会采集画面，抓拍仅用于本课程考勤。</InfoNote></Card>
      </div>
    </div>
    <Modal open={!!selectedRecord} title={`考勤抓拍 · ${selectedRecord?.id ?? ''}`} onClose={closeCapture} wide footer={<>
      <button className="btn" onClick={closeCapture} disabled={review.isPending}>关闭</button>
      {selectedRecord && canReview && <>
        <button className="btn btn-danger" disabled={review.isPending} onClick={() => review.mutate({ id: selectedRecord.id, result: 'failed' })}>标记异常</button>
        <button className="btn btn-primary" disabled={review.isPending} onClick={() => review.mutate({ id: selectedRecord.id, result: 'matched' })}>确认本人</button>
      </>}
    </>}>
      {selectedRecord && <div className="stack">
        {review.isError && <div className="notice danger" role="alert">{toMessage(review.error)}</div>}
        {selectedRecord.comparisonExample && <InfoNote>合成样例。照片为合成人像，比对结论与置信度为预设值。</InfoNote>}
        {selectedRecord.image && <img src={selectedRecord.image} alt={`${selectedRecord.studentId} ${selectedRecord.scene} 考勤抓拍`} style={{ width: '100%', maxHeight: 400, objectFit: 'contain', borderRadius: 8, border: '1px solid var(--color-border)' }} />}
        <Meta items={[
          ['学生', selectedRecord.studentId],
          ['场景', selectedRecord.scene],
          ...(selectedRecord.taskPointId ? [['任务点', <Link className="link-btn" to={`/c/${cid}/design/competency/taskpoints/${selectedRecord.taskPointId}`}>{selectedRecord.taskPointId}</Link>]] as [string, React.ReactNode][] : []),
          ['时间', fmtDate(selectedRecord.at)],
          ['来源', attendanceSourceLabel(selectedRecord)],
          ['比对结论', <ComparisonTag record={selectedRecord} />],
          ['说明', selectedRecord.note]
        ]} />
      </div>}
    </Modal>
  </div>;
}
