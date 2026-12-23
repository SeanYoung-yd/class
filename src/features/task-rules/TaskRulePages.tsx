import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { competencyNodePath } from '@/app/navigation';
import { PageHeader, Card, Loading, StateView, StatCard, InfoNote, Progress, Field, Toggle, DataTable, StatusTag, cx } from '@/components/ui';
import { useAsyncAction, useCid } from '../common';
import { useTaskPointDialogs } from '@/features/competency/TaskPointActions';

export function TasksPage() {
  const cid = useCid();
  const managed = useTaskPointDialogs(cid, true);
  const [studentId, setStudentId] = useState('STU-01');
  const q = useQuery({ queryKey: ['task-groups', cid, studentId], queryFn: () => api.rules.groups(cid, studentId) });
  const { run, busy, error } = useAsyncAction();
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data;
  const firstGroup = d.groups[0];
  const electiveTasks = d.groups.flatMap((group: any) => group.taskPoints
    .filter((task: any) => task.elective)
    .map((task: any) => ({ ...task, groupId: group.id })));
  return <div>
    <PageHeader eyebrow="课程设计 · 任务与闯关" title="任务与闯关" sub="3 个门禁组 · 每组 4 个门禁任务点 · 选学不计入分母 · 完成后解锁下一组。" actions={<><select className="select" style={{ width: 160 }} value={studentId} onChange={(e) => setStudentId(e.target.value)} aria-label="查看学生进度"><option value="STU-01">预览 STU-01 陈雨</option><option value="STU-02">预览 STU-02 李明</option></select><Link className="btn" to={`/c/${cid}/design/tasks/tiers`}>高阶分层</Link></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    <div className="grid grid-4" style={{ marginBottom: 14 }}>
      <StatCard label="配置门禁点" value={d.summary.configured} unit="个" note="12 为 27 任务点子集" accent />
      <StatCard label="当前生效" value={d.summary.active} unit="个" note={d.summary.elective.length ? `TP-005 为选学；配置 12 / 生效 ${d.summary.active}` : 'TP-005 当前必做；切选学后生效 11'} />
      <StatCard label="门禁组" value={d.groups.length} unit="个" note="每组 4 个门禁任务点" />
      <StatCard label="初始完成" value={`${d.groups[0]?.completedCount ?? 0}/4`} note="TG-01 → TG-02 门禁条件：完成率 100%" />
    </div>
    {d.summary.elective.length > 0 && <div className="notice warn" style={{ marginBottom: 12 }}>配置门禁任务点 12 个；当前生效 {d.summary.active} 个（{d.summary.elective.join('、')} 为选学）；恢复后为 12 个。分母按“不含选学”计算。</div>}
    <div className="grid grid-3">
      {d.groups.map((g: any) => <Card key={g.id} title={g.name} meta={`${g.id} · ${g.totalCount} 个必做任务点`} actions={<span className={cx('tag', g.status.locked ? 'red' : 'green')}>{g.status.locked ? '锁定' : '已解锁'}</span>}>
        <div className="rp-stat"><span>完成进度</span><b>{g.completedCount}/{g.totalCount}</b></div>
        <Progress value={g.totalCount ? (g.completedCount / g.totalCount) * 100 : 100} tone={g.completedCount === g.totalCount ? 'green' : 'blue'} />
        <div className="caption" style={{ marginTop: 6 }}>{g.status.reason === 'NO_GATE' ? '无前置门禁，已解锁' : g.status.locked ? g.status.notice : '已满足门禁条件'} {g.status.reason === 'EMPTY_SOURCE' && '（该组无可统计任务点，已默认解锁）'}</div>
        <div className="stack" style={{ gap: 6, marginTop: 10 }}>
          {g.taskPoints.map((tp: any) => <div key={tp.id} className="between" style={{ border: '1px solid #EDF1F5', borderRadius: 5, padding: '6px 8px' }}>
            <span><span className="mono caption">{tp.id}</span> {tp.name.slice(0, 16)}</span>
            <span className="task-result-actions">{tp.elective && <span className="tag orange">选学</span>}<Link className="link-btn" to={competencyNodePath(cid, 'taskpoints', tp.id, '?from=gate-tasks')}>详情</Link>{managed.actions(tp)}</span></div>)}
        </div>
        <div className="btn-row" style={{ marginTop: 10 }}><Link className="btn btn-sm" to={`/c/${cid}/design/tasks/groups/${g.id}`}>配置门禁</Link><Link className="btn btn-sm" to={`/c/${cid}/student/tasks`}>学生路径</Link></div>
      </Card>)}
    </div>
    <div style={{ marginTop: 14 }}><Card title="选学开关" meta="每个选学任务点单独切换，完成率分母即时变化">
      <div className="grid grid-3">
        {electiveTasks.length ? electiveTasks.map((task: any) => <div className="card card-pad" style={{ boxShadow: 'none' }} key={task.id}>
          <div className="between" style={{ gap: 12, alignItems: 'flex-start' }}><div><b>{task.id} {task.name}</b><div className="caption" style={{ marginTop: 6 }}>所属门禁组：{task.groupId}</div><div className="caption">当前状态：选学（不计入分母）</div></div><button className="btn btn-primary btn-sm" disabled={busy} onClick={async () => { await run(() => api.competency.elective(cid, task.id, false), '已恢复必做，分母同步调整'); q.refetch(); }}>{busy ? '处理中…' : `恢复为必做`}</button></div>
        </div>) : <p className="caption">当前没有选学任务点。</p>}
      </div>
      <div className="grid grid-3" style={{ marginTop: 12 }}>
        {d.groups.map((group: any) => {
          const total = group.totalCount ?? group.status.total ?? 0;
          const completed = group.completedCount ?? group.status.completed ?? 0;
          const rate = total ? completed / total * 100 : 100;
          return <div className="stat-card" key={group.id}>
            <div className="stat-label">{group.id} 必做</div>
            <div className="stat-value">{completed}/{total}</div>
            <div className="stat-note">完成率 {rate.toFixed(1)}% · {group.status.locked ? '锁定' : '已解锁'}</div>
          </div>;
        })}
      </div>
    </Card></div>
    <div style={{ marginTop: 12 }}><InfoNote>完成动作必须由学生账号在任务点页执行；教师预览不产生记录。前置任务点全部完成后，下一门禁组自动解锁。</InfoNote></div>
    {managed.dialogs}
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
  if (!gate) return <div><PageHeader eyebrow="任务与闯关 · 门禁组规则" title={group.name} id={gid} sub="该组为最后一组，无后置门禁规则可配置。" actions={<Link className="btn" to={`/c/${cid}/design/tasks`}>返回任务与闯关</Link>} /><StateView kind="empty" title="无后置门禁" description="第 3 组为最后一组；门禁规则由第 2 组 → 第 3 组使用。" actions={<Link className="btn" to={`/c/${cid}/design/tasks/groups/TG-02`}>配置 TG-02 门禁</Link>} /></div>;
  return <div>
    <PageHeader eyebrow="任务与闯关 · 门禁组规则" title={group.name} id={gid} sub="门禁条件：完成率 0–1、平均分 0–100；边界含等号；空分母默认解锁。" actions={<Link className="btn" to={`/c/${cid}/design/tasks`}>返回任务与闯关</Link>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    <div className="workspace-split">
      <Card title="门禁条件">
        <div className="grid grid-2">
          <Field label="要求完成率（0–1）" hint=">= 即解锁"><input className="input" type="number" step="0.05" min={0} max={1} value={rate} onChange={(e) => setRate(Number(e.target.value))} /></Field>
          <Field label="要求平均分（0–100）" hint="未评分按 0 计并页面标注"><input className="input" type="number" min={0} max={100} value={avg} onChange={(e) => setAvg(Number(e.target.value))} /></Field>
        </div>
        <div style={{ marginTop: 10 }}><Toggle checked={enabled} onChange={setEnabled} label="启用该门禁规则" /></div>
        <div className="notice" style={{ marginTop: 10 }}>默认：TG-01、TG-02 只按完成率判断；前置组没有可统计任务点时默认解锁。</div>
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
        <div className="caption">切换选学后生效数量同步变化。</div>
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
  const { run, busy } = useAsyncAction();
  const [tiers, setTiers] = useState<any[]>([]);
  const [saving, setSaving] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  useEffect(() => { if (q.data) setTiers(q.data.tiers.map((t: any) => ({ ...t, taskPointIds: [...t.taskPointIds] }))); }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const allTps: any[] = (q.data as any).allTaskPoints ?? [];
  const allIds = tiers.flatMap((t) => t.taskPointIds);
  const intersection = allIds.length - new Set(allIds).size;
  const total = new Set(allIds).size;
  const rangeValidation = (() => {
    const list = [...tiers].sort((a, b) => a.minScore - b.minScore);
    if (list.length !== 2) return '必须保留两档分层';
    if (list[0].minScore !== 0 || list[1].maxScore !== 100 || list[0].maxScore !== list[1].minScore) return '分数区间必须覆盖 0–100，且不重叠、不留空档';
    return null;
  })();
  const bindingValidation = intersection > 0 ? '两档集合存在重叠任务点' : total !== 6 ? `两档集合合计必须为 6 个任务点，当前 ${total} 个` : null;
  const validation = rangeValidation ?? bindingValidation;

  function toggle(tierIndex: number, tpId: string) {
    setTiers((ts) => ts.map((t, i) => {
      if (i !== tierIndex) return t;
      const has = t.taskPointIds.includes(tpId);
      return { ...t, taskPointIds: has ? t.taskPointIds.filter((x: string) => x !== tpId) : [...t.taskPointIds, tpId] };
    }));
    setNotice(null);
  }
  async function saveTier(tier: any) {
    setNotice(null); setSaving(tier.id);
    try {
      const r = await api.rules.saveTier(cid, tier.id, { taskPointIds: tier.taskPointIds, revision: tier.revision });
      await q.refetch();
      setNotice({ tone: 'success', text: `${tier.id === 'TIER-LOW' ? '基础强化' : '高阶拓展'}已保存，另一档与学生页面同步刷新` });
      void r;
    } catch (e: any) { setNotice({ tone: 'danger', text: e?.message ?? '保存失败，请重试' }); }
    finally { setSaving(null); }
  }
  return <div>
    <PageHeader eyebrow="任务与闯关 · 高阶分层" title="高阶分层" sub="基础强化与高阶拓展各自绑定独立任务点集合；两档无交集、合计 6 个任务点。" actions={<Link className="btn" to={`/c/${cid}/design/tasks`}>返回任务与闯关</Link>} />
    {notice && <div className={cx('notice', notice.tone)} style={{ marginBottom: 12 }} role={notice.tone === 'danger' ? 'alert' : 'status'}>{notice.text}</div>}
    <div className={cx('notice', validation ? 'danger' : 'success')} style={{ marginBottom: 12 }} role="status">
      校验：两档合计 {total}/6 · 交集 {intersection} · {validation ?? '校验通过，可保存本档'}
    </div>
    <div className="grid grid-2">
      {tiers.map((t: any, i: number) => <Card key={t.id} title={t.id === 'TIER-LOW' ? '基础强化' : '高阶拓展'} meta={`${t.minScore}–${t.maxScore} 分 · 已选 ${t.taskPointIds.length} 项 · 修订号 ${t.revision}`} actions={<button className="btn btn-primary btn-sm" disabled={!!validation || busy || saving === t.id} onClick={() => saveTier(t)}>{saving === t.id ? '保存中…' : '保存本档'}</button>}>
        <div className="grid grid-2">
          <Field label="最低分（含）"><input className="input" type="number" min={0} max={100} value={t.minScore} onChange={(e) => setTiers((ts) => ts.map((x, j) => j === i ? { ...x, minScore: Number(e.target.value) } : x))} /></Field>
          <Field label="最高分（最后一档含 100）"><input className="input" type="number" min={0} max={100} value={t.maxScore} onChange={(e) => setTiers((ts) => ts.map((x, j) => j === i ? { ...x, maxScore: Number(e.target.value) } : x))} /></Field>
        </div>
        <div className="field" style={{ marginTop: 8 }}><span className="field-label">任务点集合（{t.taskPointIds.length}）</span>
          <div style={{ maxHeight: 280, overflowY: 'auto', border: '1px solid var(--color-border)', borderRadius: 6, padding: 8 }}>
            {allTps.map((tp) => {
              const checked = t.taskPointIds.includes(tp.id);
              const other = tiers.some((x, j) => j !== i && x.taskPointIds.includes(tp.id));
              return <label key={tp.id} className="check" style={{ display: 'flex', padding: '4px 0', opacity: other ? .45 : 1 }}>
                <input type="checkbox" checked={checked} onChange={() => toggle(i, tp.id)} /> <span className="mono">{tp.id}</span> {tp.name} <span className="tag gray">{tp.typeLabel}</span>{other && <span className="caption">已在另一档</span>}
              </label>;
            })}
          </div>
        </div>
      </Card>)}
    </div>
    <div style={{ marginTop: 14 }}><Card title="学生分层结果" meta="保存后学生端、档案页与看板同步刷新">
      <DataTable rows={[s1.data, s2.data, s31.data].filter(Boolean).map((d: any) => ({
        id: d.student.id, name: d.student.name, score: d.student.overallScore, tier: d.tier.label ?? d.tier.name, set: d.tier.taskSet.join(' / ') || '—'
      }))} columns={[
        { key: 'id', title: '学生编号' }, { key: 'name', title: '姓名' }, { key: 'score', title: '综合成绩', kind: 'number' },
        { key: 'tier', title: '分层', render: (r: any) => <span className={cx('tag', r.tier === '高阶拓展' ? 'blue' : 'orange')}>{r.tier}</span> },
        { key: 'set', title: '任务集合' }
      ]} />
    </Card></div>
  </div>;
}
