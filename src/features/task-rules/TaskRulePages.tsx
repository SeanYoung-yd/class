import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { PageHeader, Card, Loading, StateView, StatCard, DemoBadge, InfoNote, Progress, Field, Toggle, DataTable, StatusTag, cx } from '@/components/ui';
import { useAsyncAction, useCid } from '../common';

export function TasksPage() {
  const cid = useCid();
  const [studentId, setStudentId] = useState('STU-01');
  const q = useQuery({ queryKey: ['task-groups', cid, studentId], queryFn: () => api.rules.groups(cid, studentId) });
  const { run, busy, error } = useAsyncAction();
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data;
  return <div>
    <PageHeader eyebrow="课程设计 · ● 演示项 03" title="任务与闯关" sub="3 个闯关组 · 每组 4 个门禁点 · 选学不计入分母 · 完成即解锁下一组。" actions={<><DemoBadge type="规则实时生效" /><select className="select" style={{ width: 160 }} value={studentId} onChange={(e) => setStudentId(e.target.value)} aria-label="查看学生进度"><option value="STU-01">预览 STU-01 陈雨</option><option value="STU-02">预览 STU-02 李明</option></select><Link className="btn" to={`/c/${cid}/design/tasks/tiers`}>高阶分层</Link></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    <div className="grid grid-4" style={{ marginBottom: 14 }}>
      <StatCard label="配置门禁点" value={d.summary.configured} unit="个" note="12 为 27 任务点子集" accent />
      <StatCard label="当前生效" value={d.summary.active} unit="个" note={d.summary.elective.length ? `TP-005 为选学；配置 12 / 生效 ${d.summary.active}` : 'TP-005 当前必做；切选学后生效 11'} />
      <StatCard label="分组" value={d.groups.length} unit="组" note="每组 4 个门禁任务点" />
      <StatCard label="初始完成" value={`${d.groups[0]?.completedCount ?? 0}/4`} note="TG-01 → TG-02 门禁条件：完成率 100%" />
    </div>
    {d.summary.elective.length > 0 && <div className="notice warn" style={{ marginBottom: 12 }}>N-11 标注：配置门禁点 12；当前生效 {d.summary.active}（{d.summary.elective.join(', ')} 为选学）；恢复后 12。分母已按“不含选学”计算。</div>}
    <div className="grid grid-3">
      {d.groups.map((g: any) => <Card key={g.id} title={g.name} meta={`${g.id} · ${g.totalCount} 个必做任务点`} actions={<span className={cx('tag', g.status.locked ? 'red' : 'green')}>{g.status.locked ? '锁定' : '已解锁'}</span>}>
        <div className="rp-stat"><span>完成进度</span><b>{g.completedCount}/{g.totalCount}</b></div>
        <Progress value={g.totalCount ? (g.completedCount / g.totalCount) * 100 : 100} tone={g.completedCount === g.totalCount ? 'green' : 'blue'} />
        <div className="caption" style={{ marginTop: 6 }}>{g.status.reason === 'NO_GATE' ? '无前置门禁，已解锁' : g.status.locked ? g.status.notice : '已满足门禁条件'} {g.status.reason === 'EMPTY_SOURCE' && '（该组无可统计任务点，已默认解锁）'}</div>
        <div className="stack" style={{ gap: 6, marginTop: 10 }}>
          {g.taskPoints.map((tp: any) => <div key={tp.id} className="between" style={{ border: '1px solid #EDF1F5', borderRadius: 5, padding: '6px 8px' }}>
            <span><span className="mono caption">{tp.id}</span> {tp.name.slice(0, 16)}</span>
            <span className="row" style={{ gap: 4 }}>{tp.elective && <span className="tag orange">选学</span>}<Link className="link-btn" to={`/c/${cid}/design/competency/taskpoints/${tp.id}`}>详情</Link></span></div>)}
        </div>
        <div className="btn-row" style={{ marginTop: 10 }}><Link className="btn btn-sm" to={`/c/${cid}/design/tasks/groups/${g.id}`}>配置门禁</Link><Link className="btn btn-sm" to={`/c/${cid}/student/tasks`}>学生路径</Link></div>
      </Card>)}
    </div>
    <div style={{ marginTop: 14 }}><Card title="TP-005 选学开关（AC-16 可观察）" meta="初始 2/4 → 切选学 2/3 → 恢复 2/4 → 完成 TP-003/TP-005 后 4/4 解锁 TG-02">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div><b>TP-005 现场访问示范视频</b><div className="caption">当前状态：{d.groups.flatMap((g: any) => g.taskPoints).find((t: any) => t.id === 'TP-005')?.elective ? '选学（不计入分母）' : '必做（计入分母）'}。切换即时影响 TG-01 分母，保存后学生端 ≤2s 生效。</div></div>
        <button className="btn btn-primary" disabled={busy} onClick={async () => { const cur = d.groups.flatMap((g: any) => g.taskPoints).find((t: any) => t.id === 'TP-005')?.elective ?? false; await run(() => api.competency.elective(cid, 'TP-005', !cur), !cur ? 'TP-005 已切选学，分母 4→3' : 'TP-005 已恢复必做，分母回 4'); q.refetch(); }}>{busy ? '处理中…' : '切换 TP-005 选学状态'}</button>
      </div>
      <div className="grid grid-4" style={{ marginTop: 12 }}>
        <div className="stat-card"><div className="stat-label">TG-01 必做</div><div className="stat-value">{d.summary.active === 11 ? 3 : 4}</div><div className="stat-note">不含选学</div></div>
        <div className="stat-card"><div className="stat-label">TP-001/002 已完成</div><div className="stat-value">2</div><div className="stat-note">当前学生 {studentId}</div></div>
        <div className="stat-card"><div className="stat-label">完成率</div><div className="stat-value">{d.summary.active === 11 ? '66.7' : '50.0'}<small>%</small></div><div className="stat-note">2/3 或 2/4</div></div>
        <div className="stat-card"><div className="stat-label">TG-02</div><div className="stat-value">{d.groups[1]?.status.locked ? '锁定' : '解锁'}</div><div className="stat-note">达到 4/4 后自动解锁</div></div>
      </div>
    </Card></div>
    <div style={{ marginTop: 12 }}><InfoNote>完成动作必须由学生账号在任务点页执行；教师预览学生态不产生记录。完成 TP-003/TP-005 后 TG-01 为 4/4，TG-02 自动解锁（AC-15）。</InfoNote></div>
  </div>;
}

export function GroupRulePage() {
  const cid = useCid(); const { gid = 'TG-01' } = useParams();
  const q = useQuery({ queryKey: ['task-groups', cid, 'STU-01'], queryFn: () => api.rules.groups(cid, 'STU-01') });
  const { run, busy, error } = useAsyncAction();
  const group = q.data?.groups.find((g: any) => g.id === gid); const gate = q.data?.gates.find((g: any) => g.fromGroupId === gid);
  const [rate, setRate] = useState(1); const [avg, setAvg] = useState(0); const [enabled, setEnabled] = useState(true);
  useEffect(() => { if (gate) { setRate(gate.requiredCompletionRate); setAvg(gate.requiredAvgScore); setEnabled(gate.enabled); } }, [gate]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data || !group) return <StateView kind="error" />;
  if (!gate) return <div><PageHeader eyebrow="任务与闯关 · 分组规则" title={group.name} id={gid} sub="该组为最后一组，无后置门禁规则可配置。" actions={<Link className="btn" to={`/c/${cid}/design/tasks`}>返回任务与闯关</Link>} /><StateView kind="empty" title="无后置门禁" description="第 3 组为最后一组；门禁规则由第 2 组 → 第 3 组使用。" actions={<Link className="btn" to={`/c/${cid}/design/tasks/groups/TG-02`}>配置 TG-02 门禁</Link>} /></div>;
  return <div>
    <PageHeader eyebrow="任务与闯关 · 分组规则" title={group.name} id={gid} sub="门禁条件：完成率 0–1、平均分 0–100；边界含等号；空分母默认解锁。" actions={<Link className="btn" to={`/c/${cid}/design/tasks`}>返回任务与闯关</Link>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px' }}>
      <Card title="门禁条件">
        <div className="grid grid-2">
          <Field label="要求完成率（0–1）" hint=">= 即解锁"><input className="input" type="number" step="0.05" min={0} max={1} value={rate} onChange={(e) => setRate(Number(e.target.value))} /></Field>
          <Field label="要求平均分（0–100）" hint="未评分按 0 计并页面标注"><input className="input" type="number" min={0} max={100} value={avg} onChange={(e) => setAvg(Number(e.target.value))} /></Field>
        </div>
        <div style={{ marginTop: 10 }}><Toggle checked={enabled} onChange={setEnabled} label="启用该门禁规则" /></div>
        <div className="notice" style={{ marginTop: 10 }}>演示默认：TG-01/TG-02 的 requiredAvgScore=0，只按完成率；空分母返回 EMPTY_SOURCE 并默认解锁。</div>
        <div className="form-actions" style={{ marginTop: 14 }}>
          <span className="caption">保存后规则即时生效；页面显示当前学生进度。</span>
          <div className="btn-row"><Link className="btn" to={`/c/${cid}/design/tasks`}>取消</Link><button className="btn btn-primary" disabled={busy} onClick={() => run(() => api.rules.updateGate(cid, gid, { requiredCompletionRate: rate, requiredAvgScore: avg, enabled }), '门禁规则已保存')}>{busy ? '保存中…' : '保存门禁'}</button></div>
        </div>
      </Card>
      <Card title="当前进度（STU-01）">
        <div className="rp-stat"><span>完成</span><b>{group.completedCount}/{group.totalCount}</b></div>
        <Progress value={group.totalCount ? (group.completedCount / group.totalCount) * 100 : 100} />
        <div className="caption" style={{ marginTop: 6 }}>{group.status.notice ?? '已满足条件'}</div>
        <div className="divider" />
        <div className="rp-stat"><span>门禁点总数</span><b>12</b></div>
        <div className="rp-stat"><span>当前生效</span><b>{q.data.summary.active}</b></div>
        <div className="caption">TP-005 选学后生效 11；恢复后 12。</div>
      </Card>
    </div>
  </div>;
}

export function TiersPage() {
  const cid = useCid();
  const q = useQuery({ queryKey: ['tiers', cid], queryFn: () => api.rules.tiers(cid) });
  const s1 = useQuery({ queryKey: ['student-profile', cid, 'STU-01'], queryFn: () => api.analytics.student(cid, 'STU-01') });
  const s2 = useQuery({ queryKey: ['student-profile', cid, 'STU-02'], queryFn: () => api.analytics.student(cid, 'STU-02') });
  const s31 = useQuery({ queryKey: ['student-profile', cid, 'STU-31'], queryFn: () => api.analytics.student(cid, 'STU-31') });
  const { run, busy, error } = useAsyncAction();
  const [tiers, setTiers] = useState<any[]>([]);
  useEffect(() => { if (q.data) setTiers(q.data.tiers.map((t) => ({ ...t, taskPointIds: [...t.taskPointIds] }))); }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const allTps = q.data.tiers.flatMap((t) => t.taskPoints);
  const validation = (() => {
    const s = [...tiers].sort((a, b) => a.minScore - b.minScore);
    for (let i = 0; i < s.length; i += 1) { if (s[i].minScore >= s[i].maxScore) return '区间起点必须小于终点'; if (i > 0 && s[i].minScore < s[i - 1].maxScore) return '区间重叠'; if (i > 0 && s[i].minScore > s[i - 1].maxScore) return '区间存在空档'; }
    if (s[s.length - 1]?.maxScore < 100) return '区间未覆盖到 100';
    return null;
  })();
  return <div>
    <PageHeader eyebrow="任务与闯关 · 高阶分层" title="高阶分层" sub="按综合成绩区间进入不同任务集合；60 分归高分区间；保存后学生端即时生效。" actions={<><DemoBadge type="规则实时" /><Link className="btn" to={`/c/${cid}/design/tasks`}>返回任务与闯关</Link></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    {validation && <div className="notice danger" style={{ marginBottom: 12 }}>校验：{validation}</div>}
    <div className="grid grid-2">
      {tiers.map((t, i) => <Card key={t.id} title={t.name} meta={`${t.id} · ${t.minScore}–${t.maxScore} 分`}>
        <div className="grid grid-2">
          <Field label="最低分（含）"><input className="input" type="number" min={0} max={100} value={t.minScore} onChange={(e) => setTiers((ts) => ts.map((x, j) => j === i ? { ...x, minScore: Number(e.target.value) } : x))} /></Field>
          <Field label="最高分（不含，最后档含 100）"><input className="input" type="number" min={0} max={100} value={t.maxScore} onChange={(e) => setTiers((ts) => ts.map((x, j) => j === i ? { ...x, maxScore: Number(e.target.value) } : x))} /></Field>
        </div>
        <div className="field" style={{ marginTop: 8 }}><span className="field-label">任务集合（{t.taskPointIds.length}）</span>
          <div style={{ maxHeight: 210, overflowY: 'auto', border: '1px solid var(--color-border)', borderRadius: 6, padding: 8 }}>
            {allTps.map((tp) => <label key={tp.id} className="check" style={{ display: 'flex', padding: '3px 0' }}><input type="checkbox" checked={t.taskPointIds.includes(tp.id)} onChange={(e) => setTiers((ts) => ts.map((x, j) => j === i ? { ...x, taskPointIds: e.target.checked ? [...x.taskPointIds, tp.id] : x.taskPointIds.filter((id: string) => id !== tp.id) } : x))} /> <span className="mono">{tp.id}</span> {tp.name}</label>)}
          </div>
        </div>
        <div className="caption" style={{ marginTop: 6 }}>{t.minScore <= 60 && t.maxScore > 60 ? '60 分归高分区间（[60,100]）' : t.maxScore === 60 ? '低分区间 [0,60)' : ''}</div>
      </Card>)}
    </div>
    <div className="form-actions" style={{ marginTop: 14, border: '1px solid var(--color-border)', borderRadius: 8 }}>
      <div><b>保存分层</b><div className="caption">校验区间不重叠、不留空档、覆盖到 100；集合引用必须存在。</div></div>
      <div className="btn-row"><Link className="btn" to={`/c/${cid}/design/tasks`}>取消</Link><button className="btn btn-primary" disabled={busy || !!validation} onClick={() => run(() => api.rules.saveTiers(cid, tiers), '分层规则已保存，学生端即时生效')}>{busy ? '保存中…' : '保存分层'}</button></div>
    </div>
    <div style={{ marginTop: 14 }}><Card title="学生分层结果" meta="实时读取学生综合成绩与分层；完成任务点后自动变化"><DataTable rows={[s1.data, s2.data, s31.data].filter(Boolean).map((d: any) => ({
      id: d.student.id, name: d.student.name, score: d.student.overallScore, tier: d.tier.tierId ?? 'GAP', set: d.tier.taskSet.join(' / ') || '基础集合'
    }))} columns={[{ key: 'id', title: '学生 ID' }, { key: 'name', title: '姓名' }, { key: 'score', title: '综合成绩', align: 'right' }, { key: 'tier', title: '分层', render: (r: any) => <span className={cx('tag', r.tier === 'TIER-HIGH' ? 'blue' : 'orange')}>{r.tier}</span> }, { key: 'set', title: '任务集合' }]} /></Card></div>
  </div>;
}
