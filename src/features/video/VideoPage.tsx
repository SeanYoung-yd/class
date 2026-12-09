import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { PageHeader, Card, Loading, StateView, DemoBadge, SpecBadge, InfoNote, Field, Modal, DataTable, StatCard, InlineError, cx } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { MediaPlayer, fmt } from '@/renderers/MediaPlayer';

export function VideoPage() {
  const cid = useCid(); const { tpid = 'TP-001' } = useParams();
  const q = useQuery({ queryKey: ['video', cid, tpid], queryFn: () => api.video.get(cid, tpid) });
  const { run, busy, error } = useAsyncAction();
  const [start, setStart] = useState(0); const [end, setEnd] = useState(0); const [time, setTime] = useState(0);
  const [replaceOpen, setReplaceOpen] = useState(false); const [newDuration, setNewDuration] = useState(600); const [newName, setNewName] = useState('替换演示视频');
  const [invariants, setInvariants] = useState<any>(null);
  useEffect(() => { if (q.data?.asset) { setStart(q.data.asset.startSec); setEnd(q.data.asset.endSec); } }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data; const asset = d.asset; const duration = asset.durationSec;
  const localError = end <= start ? '终点必须大于起点' : end - start < 5 ? '片段最短 5 秒' : end > duration ? `终点不能超过 ${duration} 秒` : start < 0 ? '起点不能小于 0' : '';
  return <div>
    <PageHeader eyebrow="内容资源 · ● 演示项 07" title="视频任务点虚拟剪辑" id={tpid} sub={`${asset.name} · 源视频 ${fmt(duration)} · 当前片段 ${fmt(asset.startSec)}–${fmt(asset.endSec)} · 有效时长 ${asset.endSec - asset.startSec} 秒`} actions={<><DemoBadge type="演示占位媒体" /><SpecBadge specValid={asset.specValid} reason={asset.specValidReason} /><Link className="btn" to={`/c/${cid}/content/media`}>返回富媒体</Link></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    {invariants && <div className="notice success" style={{ marginBottom: 12 }}>替换成功：历史学习记录 {invariants.learningRecordCount} 条、成绩 {invariants.scoreCount} 条，数量与数值均未改变。新版本：{asset.versions[asset.versions.length - 1]?.name}。</div>}
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 360px', alignItems: 'start' }}>
      <div className="stack">
        <MediaPlayer durationSec={duration} title={asset.name} startSec={start} endSec={end} onTime={setTime} />
        <Card title="片段设置" meta="0 ≤ start < end ≤ duration；最短 5 秒；拖动/手输联动；保存后任务点有效时长按片段">
          <div className="grid grid-2">
            <Field label="起点（秒）" error={localError && start >= end ? localError : undefined}><input className="input" type="number" min={0} max={duration} value={start} onChange={(e) => setStart(Number(e.target.value))} /></Field>
            <Field label="终点（秒）" error={localError}><input className="input" type="number" min={0} max={duration} value={end} onChange={(e) => setEnd(Number(e.target.value))} /></Field>
          </div>
          <div className="row" style={{ marginTop: 10, justifyContent: 'space-between' }}>
            <div><div className="caption">有效时长（end − start）</div><b style={{ fontSize: 20 }}>{Math.max(0, end - start)} 秒</b></div>
            <div className="btn-row"><button className="btn" onClick={() => { setStart(30); setEnd(570); }}>恢复基线 30–570</button><button className="btn btn-primary" disabled={busy || !!localError} onClick={() => run(() => api.video.clip(cid, tpid, start, end), '片段已保存，有效时长已更新')}>保存片段</button></div>
          </div>
          {localError && <InlineError>{localError}（CLIP_RANGE_INVALID）</InlineError>}
          <div className="caption" style={{ marginTop: 8 }}>片段只是元数据，不转码、不裁剪源文件。</div>
        </Card>
        <Card title="学习记录与成绩（替换不变性）" meta={`记录 ${d.records?.length ?? 0} 条 · 成绩 ${d.scores?.length ?? 0} 条；替换只新增版本，不重算历史`}>
          <div className="grid grid-2" style={{ alignItems: 'start' }}>
            <div><div className="caption" style={{ marginBottom: 6 }}>学习记录</div><DataTable rows={d.records ?? []} rowKey={(r: any) => r.id} columns={[{ key: 'id', title: '记录 ID', render: (r: any) => <span className="mono">{r.id}</span> }, { key: 'studentId', title: '学生' }, { key: 'event', title: '事件' }, { key: 'positionSec', title: '位置', align: 'right', render: (r: any) => r.positionSec != null ? `${r.positionSec}s` : '—' }]} /></div>
            <div><div className="caption" style={{ marginBottom: 6 }}>成绩</div><DataTable rows={d.scores ?? []} rowKey={(r: any) => r.id} columns={[{ key: 'studentId', title: '学生' }, { key: 'score', title: '分数', align: 'right' }, { key: 'gradedAt', title: '时间', render: (r: any) => fmtDate(r.gradedAt) }]} /></div>
          </div>
          <div className="notice warn" style={{ marginTop: 10 }}>历史记录按原视频版本 {asset.versions[0]?.id ?? 'VV-001'} 保留；不提供“重算历史成绩”按钮。</div>
        </Card>
      </div>
      <div className="stack">
        <Card title="版本与替换" meta="事务：新增 VideoVersion → 切 currentVersionId；失败回滚">
          <div className="rp-stat"><span>当前版本</span><b>{asset.versions.find((v: any) => v.isCurrent)?.versionNo ?? 1}</b></div>
          <div className="rp-stat"><span>版本数</span><b>{asset.versions.length}</b></div>
          <div className="rp-stat"><span>记录 / 成绩</span><b>{d.recordCount} / {d.scoreCount}</b></div>
          <button className="btn btn-primary" style={{ width: '100%', marginTop: 10 }} onClick={() => { setNewDuration(duration); setReplaceOpen(true); }}>替换视频</button>
          <div className="stack" style={{ gap: 4, marginTop: 10 }}>{asset.versions.map((v: any) => <div key={v.id} className="between" style={{ borderBottom: '1px solid #EDF1F5', padding: '4px 0' }}><span className="caption">v{v.versionNo} · {v.name}</span><span className="caption">{v.isCurrent ? '当前' : fmt(v.durationSec)}</span></div>)}</div>
        </Card>
        <Card title="规格徽标" meta="与 specValid 同源">
          <div className="rp-stat"><span>声明</span><b>1920×1080 / 25fps</b></div>
          <div className="rp-stat"><span>编码</span><b>H.264 / AAC</b></div>
          <div className="rp-stat"><span>字幕</span><b>≤14 字/行</b></div>
          <div className="rp-stat"><span>实测</span><b>{asset.measured ? '有' : 'null'}</b></div>
          <div className="rp-stat"><span>校验状态</span><b>{asset.verifyStatus}</b></div>
          <div style={{ marginTop: 8 }}><SpecBadge specValid={asset.specValid} reason={asset.specValidReason} /></div>
          <div className="caption" style={{ marginTop: 6 }}>未执行 ffprobe/字幕扫描；不得显示“已达标”。</div>
        </Card>
        <Card title="不变性提示"><InfoNote>替换视频不影响历史学习记录与成绩；若新视频更短导致片段越界，需重设片段后才可播放，历史仍不重算。</InfoNote></Card>
      </div>
    </div>
    <Modal open={replaceOpen} title="替换视频" onClose={() => setReplaceOpen(false)} footer={<><button className="btn" onClick={() => setReplaceOpen(false)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.video.replace(cid, tpid, { name: newName, durationSec: newDuration }), '视频已替换，历史记录与成绩不变'); if (r) { setInvariants(r.invariants); setReplaceOpen(false); q.refetch(); } }}>{busy ? '替换中…' : '确认替换'}</button></>}>
      <div className="stack"><InfoNote tone="warn">替换将新增版本并切换当前版本；历史学习记录/成绩不更新、不删除。演示用内置占位资产，不上传真实文件。</InfoNote><Field label="新视频名称"><input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} /></Field><Field label="新视频时长（秒）"><input className="input" type="number" min={1} value={newDuration} onChange={(e) => setNewDuration(Number(e.target.value))} /></Field></div>
    </Modal>
  </div>;
}
