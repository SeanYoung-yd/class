import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, DemoBadge, InfoNote, Field, Toggle, DataTable, StatCard, FilterBar, Modal, useToast, cx } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';

const SCENES = ['进入课程','视频开始','播放中定时','暂停再播','播放中随机','视频结束'];

export function AttendancePage() {
  const cid = useCid(); const user = useSession((s) => s.user);
  const policyQ = useQuery({ queryKey: ['attendance-policy', cid], queryFn: () => api.attendance.policy(cid) });
  const [studentId, setStudentId] = useState(''); const [scene, setScene] = useState(''); const [date, setDate] = useState('');
  const recordsQ = useQuery({ queryKey: ['attendance-records', cid, studentId, scene, date], queryFn: () => api.attendance.records(cid, { studentId: studentId || undefined, scene: scene || undefined, date: date || undefined, pageSize: 50 }) });
  const { run, busy, error } = useAsyncAction();
  const [policy, setPolicy] = useState<any>(null); const [clock, setClock] = useState(0); const [image, setImage] = useState<any>(null); const [failNext, setFailNext] = useState(false);
  useEffect(() => { if (policyQ.data) setPolicy(policyQ.data); }, [policyQ.data]);
  if (policyQ.isLoading || recordsQ.isLoading) return <Loading />;
  if (policyQ.isError || recordsQ.isError || !policy) return <StateView kind="error" />;
  const isStudent = user?.role === 'student';
  async function capture(sceneName: string, trigger = 'event') {
    const r = await run(() => api.attendance.capture(cid, { scene: sceneName, trigger, policy: trigger === 'simulated_clock' ? `interval:${policy.intervalSec}` : policy.strategy, studentId: isStudent ? undefined : 'STU-02', simulateFail: failNext }), `已抓拍：${sceneName}（演示数据）`);
    if (r) { setFailNext(false); recordsQ.refetch(); }
  }
  return <div>
    <PageHeader eyebrow="教学运行 · ● 演示项 09" title="课堂与考勤" sub="进入课程/视频开始/播放中定时/暂停再播/结束触发抓拍；定时/随机策略；失败策略；按学生/时间/场景检索。" actions={<><DemoBadge type="演示抓拍/模拟识别" /><span className="tag blue">12 条基线</span></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    <div className="grid grid-4" style={{ marginBottom: 14 }}>
      <StatCard label="历史抓拍" value={recordsQ.data?.total ?? 12} unit="条" note="预置数据" accent />
      <StatCard label="定时策略" value={Math.round(policy.intervalSec / 60)} unit="分钟" note="演示时钟触发" />
      <StatCard label="随机范围" value={`${policy.randomRange?.[0] ?? 300}–${policy.randomRange?.[1] ?? 900}`} unit="秒" note="种子随机" />
      <StatCard label="失败策略" value={policy.failurePolicy === 'block' ? '不允许继续' : '记录异常后继续'} note="即时生效" />
    </div>
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 360px', alignItems: 'start' }}>
      <div className="stack">
        <Card title="触发抓拍" meta="每个触发点产生时间/场景/图像；演示抓拍标注 source=preset">
          <div className="row">{SCENES.map((s) => <button key={s} className="btn" disabled={busy} onClick={() => capture(s)}>{s}</button>)}</div>
          <div className="divider" />
          <div className="grid grid-3" style={{ gap: 10 }}>
            <div><div className="caption">演示时钟</div><b style={{ fontSize: 20 }}>+{clock} 分钟</b><div className="caption">不代表真实等待</div></div>
            <div className="btn-row" style={{ alignItems: 'center' }}><button className="btn btn-primary" disabled={busy} onClick={() => { setClock((c) => c + 10); capture('播放中定时', 'simulated_clock'); }}>推进 10 分钟并抓拍</button></div>
            <label className="check"><input type="checkbox" checked={failNext} onChange={(e) => setFailNext(e.target.checked)} />下次模拟识别失败</label>
          </div>
          <div className="notice warn" style={{ marginTop: 10 }}>`trigger=simulated_clock` 会记录在策略字段中；不伪造真实 10 分钟等待。摄像头拒绝时使用预置抓拍并标注“演示数据”。</div>
        </Card>
        <Card title="抓拍记录" meta={`${recordsQ.data?.total ?? 0} 条 · 学生仅本人`}>
          <FilterBar>
            {!isStudent && <Field label="学生"><select className="select" value={studentId} onChange={(e) => setStudentId(e.target.value)}><option value="">全部</option><option value="STU-01">陈雨 STU-01</option><option value="STU-02">李明 STU-02</option></select></Field>}
            <Field label="场景"><select className="select" value={scene} onChange={(e) => setScene(e.target.value)}><option value="">全部场景</option>{SCENES.map((s) => <option key={s}>{s}</option>)}</select></Field>
            <Field label="日期"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <button className="btn" onClick={() => { setStudentId(''); setScene(''); setDate(''); }}>重置</button>
          </FilterBar>
          <DataTable rows={recordsQ.data?.items ?? []} rowKey={(r: any) => r.id} columns={[
            { key: 'at', title: '时间', render: (r: any) => fmtDate(r.at) },
            { key: 'studentId', title: '学生' }, { key: 'scene', title: '场景' },
            { key: 'trigger', title: '触发', render: (r: any) => <span className={cx('tag', r.trigger === 'simulated_clock' ? 'orange' : 'gray')}>{r.trigger === 'simulated_clock' ? '演示时钟' : '事件'}</span> },
            { key: 'policy', title: '策略' },
            { key: 'result', title: '结果', render: (r: any) => <span className={cx('tag', r.result === 'matched' ? 'green' : 'red')}>{r.result === 'matched' ? '匹配成功' : '识别失败'}</span> },
            { key: 'source', title: '来源', render: () => <span className="tag">预置</span> },
            { key: 'actions', title: '操作', render: (r: any) => <button className="link-btn" onClick={async () => { const res = await api.attendance.image(cid, r.id); setImage({ ...r, ...res }); }}>查看抓拍</button> }
          ]} />
        </Card>
      </div>
      <div className="stack">
        {!isStudent && <Card title="策略配置" meta="保存即时生效；真实 10 分钟不可在 25 分钟主线等待">
          <div className="stack">
            <Field label="策略类型"><select className="select" value={policy.strategy} onChange={(e) => setPolicy({ ...policy, strategy: e.target.value })}><option value="interval">定时（默认 600 秒）</option><option value="random">随机（300–900 秒）</option></select></Field>
            <Field label="定时间隔（秒）"><input className="input" type="number" value={policy.intervalSec} onChange={(e) => setPolicy({ ...policy, intervalSec: Number(e.target.value) })} /></Field>
            <Field label="随机范围（秒）"><div className="row"><input className="input" type="number" value={policy.randomRange?.[0] ?? 300} onChange={(e) => setPolicy({ ...policy, randomRange: [Number(e.target.value), policy.randomRange?.[1] ?? 900] })} /><span>—</span><input className="input" type="number" value={policy.randomRange?.[1] ?? 900} onChange={(e) => setPolicy({ ...policy, randomRange: [policy.randomRange?.[0] ?? 300, Number(e.target.value)] })} /></div></Field>
            <Field label="失败策略"><select className="select" value={policy.failurePolicy} onChange={(e) => setPolicy({ ...policy, failurePolicy: e.target.value })}><option value="continue_with_exception">记录异常后继续</option><option value="block">不允许继续（阻断）</option></select></Field>
            <div className="row"><Toggle checked={!!policy.sceneEnter} onChange={(v) => setPolicy({ ...policy, sceneEnter: v })} label="进入课程抓拍" /><Toggle checked={!!policy.videoNodes} onChange={(v) => setPolicy({ ...policy, videoNodes: v })} label="视频四节点" /></div>
            <div className="caption">采集：preset · 识别：simulated（模拟）</div>
            <button className="btn btn-primary" disabled={busy} onClick={() => run(() => api.attendance.savePolicy(cid, policy), '考勤策略已保存，即时生效')}>保存策略</button>
          </div>
        </Card>}
        <Card title="数据用途与隐私"><InfoNote tone="warn">抓拍为预置/合成图，仅本地存储；不采集真实人脸、不上传。学生仅可查看本人记录；退出登录清理临时帧。</InfoNote></Card>
      </div>
    </div>
    <Modal open={!!image} title={`抓拍详情 · ${image?.id ?? ''}`} onClose={() => setImage(null)} wide footer={<button className="btn" onClick={() => setImage(null)}>关闭</button>}>
      {image && <div><img src={image.image} alt={`${image.studentId} ${image.scene} 演示抓拍`} style={{ width: '100%', borderRadius: 8, border: '1px solid var(--color-border)' }} /><div className="grid grid-3" style={{ marginTop: 10 }}><div><div className="caption">学生</div><b>{image.studentId}</b></div><div><div className="caption">场景</div><b>{image.scene}</b></div><div><div className="caption">时间</div><b>{fmtDate(image.at)}</b></div><div><div className="caption">触发</div><b>{image.trigger}</b></div><div><div className="caption">结果</div><b>{image.result}</b></div><div><div className="caption">来源</div><b>{image.source}</b></div></div><div className="notice warn" style={{ marginTop: 10 }}>演示数据：预置/合成抓拍，非真实摄像头采集；图像鉴权仅本人/教师。</div></div>}
    </Modal>
  </div>;
}
