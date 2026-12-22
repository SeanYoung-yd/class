import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { PageRequestError } from '@/components/PageRequestError';
import { useSession } from '@/app/session';
import { parentPage } from '@/app/navigation';
import { request } from '@/api/client';
import { PageHeader, Card, Loading, StateView, StatCard, InfoNote, DataTable, FilterBar, Field, MiniBars, Sparkline, StatusTag, cx } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { DIMENSION_EXPRESSION_LABEL, businessValueLabel, dimensionExpressionLabel, keyOfLabel } from '@/data/labels';

export function DashboardPage() {
  const cid = useCid();
  const [scope, setScope] = useState('班级'); const [range, setRange] = useState('本学期'); const [threshold, setThreshold] = useState(60);
  const q = useQuery({ queryKey: ['analytics', cid, scope, range], queryFn: () => api.analytics.overview(cid, { scope, range }) });
  const w = useQuery({ queryKey: ['warnings', cid, scope, range], queryFn: () => api.analytics.warnings(cid, { scope, range }) });
  const dims = useQuery({ queryKey: ['dimensions', cid], queryFn: () => api.analytics.dimensions(cid) });
  const { run, busy, error } = useAsyncAction();
  const [chartTable, setChartTable] = useState(false);
  useEffect(() => { if (q.data) setThreshold(q.data.threshold); }, [q.data]);
  if (q.isLoading || w.isLoading) return <Loading />;
  if (q.isError || w.isError || !q.data) return <StateView kind="error" />;
  const d = q.data;
  return <div className="analytics-dashboard">
    <PageHeader title="学情看板" sub={d.empty ? undefined : `${d.studentCount} 名学生`} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    <FilterBar actions={<Link className="btn" to={`/c/${cid}/analytics/import`}>自定义维度与导入</Link>}>
      <Field label="范围"><select className="select" value={scope} onChange={(e) => setScope(e.target.value)}><option>班级</option><option>课程</option><option>分组</option></select></Field>
      <Field label="时间范围"><select className="select" value={range} onChange={(e) => setRange(e.target.value)}><option>本学期</option><option>近 30 天</option><option>近 7 天</option></select></Field>
    </FilterBar>
    {d.empty ? <StateView title="当前范围暂无学情数据" description="请选择其他时间范围。" actions={<button className="btn" onClick={() => setRange('本学期')}>查看本学期</button>} /> : <>
    <div className="grid grid-4 analytics-kpis">
      <StatCard label={<span title="当前范围内学生综合成绩的算术平均值">平均分</span>} value={d.avgScore} unit="分" accent />
      <StatCard label={<span title="当前范围内学生的平均完成率，每名学生以课程必做任务总数为分母">任务完成率</span>} value={d.completionRate} unit="%" />
      <StatCard label="学生数" value={d.studentCount} unit="人" note={`课程共 ${d.taskPointCount} 个任务点`} />
      <StatCard label="预警名单" value={d.warningCount} unit="人" note={`阈值 < ${d.threshold}（可配）`} />
    </div>
    <div className="workspace-split workspace-split-wide">
      <div className="stack">
        <Card title="成绩分布" meta="单位：人" actions={<button className="btn btn-sm" onClick={() => setChartTable((v) => !v)}>{chartTable ? '图表' : '数据表'}</button>}>
          {chartTable ? <DataTable rows={d.distribution} rowKey={(r: any) => r.band} columns={[{ key: 'band', title: '分数段' }, { key: 'count', title: '人数', align: 'right' }]} /> : <MiniBars data={d.distribution.map((x: any) => ({ label: x.band, value: x.count, max: Math.max(1, d.studentCount) }))} />}
        </Card>
        <Card title="知识点薄弱项前 5 项" meta={`范围 ${scope} · ${range} · 得分率升序`}>
          <div className="chart-fallback">{d.weakPoints.map((p: any) => <div className="meter-row" key={p.kpId}><span className="truncate" title={p.name}>{p.name}</span><div className="bar"><span style={{ width: `${p.rate}%`, background: p.rate < 62 ? '#C62828' : '#B26A00' }} /></div><span className="mono">{p.rate}%</span></div>)}</div>
        </Card>
        <Card title="预警名单" meta={`${w.data?.items?.length ?? 0} 人 · 阈值 < ${w.data?.threshold ?? 60} · ${scope} · ${range}`} actions={<><input className="input" style={{ width: 84 }} type="number" value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} aria-label="预警阈值" /><button className="btn btn-sm" disabled={busy} onClick={async () => { await run(() => api.analytics.setThreshold(cid, threshold), `阈值已更新为 ${threshold}，名单实时重算`); w.refetch(); q.refetch(); }}>应用阈值</button></>}>
          <DataTable rows={w.data?.items ?? []} rowKey={(r: any) => r.id} columns={[
            { key: 'studentId', title: '学号', render: (r: any) => <Link className="mono" to={`/c/${cid}/analytics/students/${r.studentId}`}>{r.studentId}</Link> },
            { key: 'studentName', title: '姓名' }, { key: 'score', title: '综合成绩', align: 'right' },
            { key: 'weakPoint', title: '主要薄弱项' }, { key: 'status', title: '通知状态', render: (r: any) => <StatusTag status={r.status} /> }
          ]} />
          <div className="btn-row" style={{ marginTop: 10 }}><button className="btn" disabled={busy} onClick={() => run(() => request<{ count: number }>('POST', `/courses/${cid}/analytics/progress/notify`), '学习进度督学已处理')}>批量督学低进度学生</button><button className="btn btn-primary" disabled={busy || !(w.data?.items?.length)} onClick={async () => { const ids = (w.data?.items ?? []).map((x: any) => x.id); await run(() => api.analytics.notify(cid, { warningIds: ids, scope, range }), `督导通知已下发（${ids.length} 人，${scope} · ${range}），学生端可查看`); w.refetch(); }}>一键下发督学通知</button></div>
        </Card>
      </div>
      <div className="stack">
        <Card title="预警与通知状态" meta={`${scope} · ${range}`}><div className="rp-stat"><span>待下发</span><b>{w.data?.items?.filter((x: any) => x.status === '待下发').length ?? 0}</b></div><div className="rp-stat"><span>已下发</span><b>{w.data?.items?.filter((x: any) => x.status === '已下发').length ?? 0}</b></div><div className="rp-stat"><span>预警学生</span><b>{w.data?.items?.length ? w.data.items.map((x: any) => x.studentId).join(' / ') : '无'}</b></div><div className="caption">核心指标、名单、待/已下发与通知对象使用同一课程、范围与时间窗口。</div><Link className="btn" style={{ marginTop: 8, width: '100%' }} to={`/c/${cid}/notifications`}>通知中心</Link></Card>
        <Card title="自定义维度"><div className="stack" style={{ gap: 6 }}>{dims.data?.map((x: any) => <div key={x.id} className="between" style={{ borderBottom: '1px solid #EDF1F5', paddingBottom: 4 }}><span className="caption">{x.name}</span><b>{x.value}</b></div>)}</div></Card>
      </div>
    </div></>}
  </div>;
}

export function StudentProfilePage() {
  const cid = useCid(); const { sid = 'STU-01' } = useParams();
  const student = useSession((s) => s.user?.role === 'student');
  const back = <Link className="btn" to={parentPage(`/c/${cid}/analytics/students/${sid}`, student)!}>{student ? '返回我的成绩' : '返回看板'}</Link>;
  const q = useQuery({ queryKey: ['student-profile', cid, sid], queryFn: () => api.analytics.student(cid, sid) });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <PageRequestError query={q} back={back} />;
  const d = q.data;
  return <div>
    <PageHeader eyebrow="学习分析 · 学生档案" title={`${d.student.name} 的学习档案`} id={sid} sub={`${d.student.studentNo} · 综合成绩 ${d.student.overallScore} · 完成率 ${d.completionRate}% · 分层 ${d.tier.label}`} actions={back} />
    <div className="grid grid-4" style={{ marginBottom: 14 }}><StatCard label="综合成绩" value={d.student.overallScore} unit="分" accent /><StatCard label="任务完成率" value={d.completionRate} unit="%" /><StatCard label="分层" value={d.tier.label} note={`本档 ${d.tier.taskSet.length} 个任务点`} /><StatCard label="预警" value={d.warnings.length} unit="条" note={d.warnings[0]?.weakPoint ?? '无'} /></div>
    <div className="workspace-split">
      <div className="stack">
        <Card title="成绩记录趋势" meta={`共 ${d.scores.length} 条成绩记录`}>{d.trend.length ? <><Sparkline values={d.trend.map((t: any) => t.value)} /><div className="grid grid-5" style={{ marginTop: 8 }}>{d.trend.map((t: any) => <div key={t.label}><div className="caption">{t.label}</div><b>{t.value}</b></div>)}</div></> : <StateView kind="empty" title="暂无成绩记录" />}<div className="caption" style={{ marginTop: 6 }}>趋势点与成绩明细条数一致。</div></Card>
        <Card title="任务完成与作答记录" meta={`${d.progress.length} 条记录`}><DataTable rows={d.progress.slice(0, 15)} rowKey={(r: any) => r.id} columns={[{ key: 'taskPointId', title: '任务点', render: (r: any) => <span className="mono">{r.taskPointId}</span> }, { key: 'name', title: '名称', render: (r: any) => r.taskPoint?.name ?? '—' }, { key: 'status', title: '状态', render: (r: any) => <StatusTag status={r.status === 'completed' ? '已完成' : '进行中'} /> }, { key: 'score', title: '得分', align: 'right', render: (r: any) => r.score ?? '—' }]} /><div className="caption" style={{ marginTop: 6 }}>与看板同源；复算一致。</div></Card>
      </div>
      <div className="stack">
        <Card title="档案信息" actions={<SingleReminder cid={cid} sid={sid} />}><div className="rp-stat"><span>学号</span><b>{d.student.studentNo}</b></div><div className="rp-stat"><span>班级</span><b>{d.student.classId}</b></div><div className="rp-stat"><span>分层集合</span><b>{d.tier.taskSet.join(' / ') || '—'}</b></div><div className="rp-stat"><span>预警</span><b>{d.warnings.length ? d.warnings[0].status : '无'}</b></div></Card>
        <Card title="预警与通知">{d.warnings.length ? d.warnings.map((x: any) => <div key={x.id} className="notice warn">{x.weakPoint} · {x.score} 分 · {businessValueLabel(x.status)}<div className="caption">{x.notifiedAt ? `下发 ${fmtDate(x.notifiedAt)}` : '尚未下发'}</div></div>) : <div className="caption">无本人预警。</div>}</Card>
        <Card title="权限"><InfoNote>教师可查看本课程全部学生；学生仅本人；越权统一提示对象不存在或无权访问。</InfoNote></Card>
      </div>
    </div>
  </div>;
}

export function ImportPage() {
  const cid = useCid();
  const dims = useQuery({ queryKey: ['dimensions', cid], queryFn: () => api.analytics.dimensions(cid) });
  const { run, busy, error } = useAsyncAction();
  const [name, setName] = useState(''); const [expr, setExpr] = useState('attendance_rate');
  const [csv, setCsv] = useState('');
  const [nameError, setNameError] = useState('');
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<any>(null); const [rowErr, setRowErr] = useState<any>(null);
  function downloadTemplate() {
    const content = '学号,姓名,成绩\n20261001,陈雨,88.5\n20261002,李明,55.2\n';
    const a = document.createElement('a'); a.href = `data:text/csv;charset=utf-8,${encodeURIComponent(content)}`; a.download = '成绩导入模板.csv'; a.click();
  }
  async function submitImport() {
    setRowErr(null); setResult(null);
    if (!csv.trim()) { setRowErr({ message: '请粘贴至少一行成绩记录' }); return; }
    const lines = csv.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (lines[0]?.replace(/\s/g, '') === '学号,姓名,成绩') lines.shift();
    if (!lines.length) { setRowErr({ message: '表头下至少填写一行成绩记录' }); return; }
    const rows = lines.map((line) => { const [studentNo, name2, score] = line.split(','); return { studentNo, name: name2, score }; });
    setImporting(true);
    try { const r = await api.analytics.importRows(cid, { fileName: '成绩导入.csv', rows }); setResult(r); }
    catch (e: any) { setRowErr({ message: e.message, details: e.details }); }
    finally { setImporting(false); }
  }
  return <div>
    <PageHeader title="自定义维度与成绩导入" actions={<button className="btn" onClick={downloadTemplate}>下载模板</button>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    <div className="workspace-split workspace-split-wide">
      <div className="stack">
        <Card title="新增自定义维度">
          <form noValidate onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) { setNameError('请输入维度名称'); return; }
            void run(() => api.analytics.addDimension(cid, { name: name.trim(), expression: expr }), '自定义维度已新增').then(() => dims.refetch());
          }}><div className="grid grid-2"><Field label="维度名称" error={nameError}><input className="input" name="dimensionName" value={name} required placeholder="输入维度名称，如 课堂参与度" onChange={(e) => { setName(e.target.value); setNameError(''); }} /></Field><Field label="表达式"><select className="select" name="expression" value={dimensionExpressionLabel(expr)} onChange={(e) => setExpr(keyOfLabel(DIMENSION_EXPRESSION_LABEL, e.target.value, 'attendance_rate'))}>{Object.keys(DIMENSION_EXPRESSION_LABEL).map((key) => <option key={key} value={DIMENSION_EXPRESSION_LABEL[key]}>{DIMENSION_EXPRESSION_LABEL[key]}</option>)}</select></Field></div>
          <button className="btn btn-primary" type="submit" style={{ marginTop: 10 }} disabled={busy}>新增维度</button></form>
          <div className="divider" />
          <div className="grid grid-3">{dims.data?.map((d: any) => <div key={d.id} className="card card-pad" style={{ boxShadow: 'none' }}><b>{d.name}</b><div style={{ fontSize: 20, fontWeight: 700 }}>{d.value}</div></div>)}</div>
        </Card>
        <Card title="导入外部成绩" meta="每行按学号、姓名、成绩的顺序，以英文逗号分隔">
          <form noValidate onSubmit={(event) => { event.preventDefault(); void submitImport(); }}>
          <Field label="CSV 内容" error={rowErr?.message}><textarea className="textarea" name="csv" required style={{ minHeight: 140 }} value={csv} placeholder="粘贴成绩记录，如 20261001,陈雨,88.5" onChange={(e) => { setCsv(e.target.value); setRowErr(null); }} /></Field>
          {rowErr?.details?.rowErrors && <table className="data" style={{ marginTop: 8 }}><thead><tr><th scope="col">行号</th><th scope="col">原因</th></tr></thead><tbody>{rowErr.details.rowErrors.map((e: any, i: number) => <tr key={i}><td>{e.row}</td><td>{e.reason}</td></tr>)}</tbody></table>}
          <div className="row" style={{ marginTop: 8 }}><button className="btn btn-primary" type="submit" disabled={importing}>{importing ? '导入中…' : '校验并导入'}</button><button className="btn" type="button" onClick={() => { setCsv('20261001,陈雨,90.0\n20261002,李明,60.0'); setRowErr(null); }}>填入两条示例</button></div>
          </form>
          {result && <div className="notice success" style={{ marginTop: 10 }}>导入成功：{result.importedCount} 行；看板指标已更新。{result.duplicateWarning && <div>{result.duplicateWarning}</div>}<div className="caption">批次 {result.batch?.id}</div></div>}
        </Card>
      </div>
      <div className="stack">
        <Card title="导入规则"><div className="caption">模板列校验；行号/原因；全量事务；重复导入提示覆盖/跳过；错误行可下载（提供错误表格）。</div><div className="caption" style={{ marginTop: 6 }}>把成绩填写为 0–100 的数字。</div></Card>
        <Card title="与看板联动"><div className="caption">成功导入会更新对应学生综合成绩，看板/档案同一数据源；不维护第二套展示数据。</div><Link className="btn" style={{ marginTop: 8, width: '100%' }} to={`/c/${cid}/analytics/dashboard`}>返回学情看板</Link></Card>
        <Card title="边界"><InfoNote>导入在本地事务中完成，未连接真实教务系统。</InfoNote></Card>
      </div>
    </div>
  </div>;
}

function SingleReminder({ cid, sid }: { cid: string; sid: string }) {
  const { run, busy } = useAsyncAction();
  const student = useSession((state) => state.user?.role === 'student');
  if (student) return null;
  return <button className="btn btn-sm" disabled={busy} onClick={() =>
    run(() => request('POST', `/courses/${cid}/analytics/progress/notify`, { studentIds: [sid] }), '已发送督学通知')
  }>发督学通知</button>;
}
