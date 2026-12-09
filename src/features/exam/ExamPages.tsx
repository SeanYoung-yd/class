import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, DemoBadge, InfoNote, StatCard, DataTable, Pagination, FilterBar, Field, Modal, StatCard as Kpi, StatusTag, Progress, cx, useToast, PillTabs } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { paperKpi } from './paperKpi';

export function QuestionsPage() {
  const cid = useCid();
  const [kp, setKp] = useState(''); const [type, setType] = useState(''); const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['questions', cid, kp, type, page], queryFn: () => api.assessment.questions(cid, { kpId: kp || undefined, type: type || undefined, page, pageSize: 20 }) });
  const statQ = useQuery({ queryKey: ['question-stats', cid], queryFn: () => api.assessment.stats(cid) });
  if (q.isLoading || statQ.isLoading) return <Loading />;
  if (q.isError || statQ.isError) return <StateView kind="error" />;
  const stats = statQ.data;
  const emptyBank = (stats?.total ?? 0) === 0;
  const kpOptions = Object.keys(stats?.byKp ?? {});
  const sub = emptyBank
    ? '0 题 · 0 个知识点（本课程题库为空；不读取其他课程题目）'
    : `${stats?.total ?? 0} 题 · ${stats?.kpCount ?? 0} 个知识点；单选 ${stats?.byType?.single ?? 0} / 多选 ${stats?.byType?.multiple ?? 0} / 判断 ${stats?.byType?.judge ?? 0}；题干指纹唯一。`;
  return <div>
    <PageHeader eyebrow="考核评价 · ● 演示项 11" title="题库" sub={sub} actions={<DemoBadge type="演示题库" />} />
    <div className="grid grid-4" style={{ marginBottom: 12 }}>
      <StatCard label="总题量" value={stats?.total ?? 0} unit="题" accent />
      <StatCard label="覆盖知识点" value={stats?.kpCount ?? 0} unit="个" note="不是图谱知识点总数 64" />
      <StatCard label="单选 / 多选" value={`${stats?.byType?.single ?? 0} / ${stats?.byType?.multiple ?? 0}`} note={`判断 ${stats?.byType?.judge ?? 0}`} />
      <StatCard label="题型" value={emptyBank ? 0 : 3} unit="类" note="single / multiple / judge" />
    </div>
    <FilterBar actions={<button className="btn" onClick={() => { setKp(''); setType(''); setPage(1); }}>重置筛选</button>}>
      <Field label="知识点"><select className="select" value={kp} onChange={(e) => { setKp(e.target.value); setPage(1); }}><option value="">全部 {stats?.kpCount ?? 0} 个</option>{kpOptions.map((k) => <option key={k}>{k}</option>)}</select></Field>
      <Field label="题型"><select className="select" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}><option value="">全部题型</option><option value="single">单选</option><option value="multiple">多选</option><option value="judge">判断</option></select></Field>
    </FilterBar>
    <Card title="题目列表" meta="筛选/排序/统计同源">
      <DataTable rows={q.data?.items ?? []} rowKey={(r: any) => r.id} columns={[
        { key: 'id', title: 'ID', render: (r: any) => <span className="mono">{r.id}</span> },
        { key: 'stem', title: '题干', render: (r: any) => <span title={r.stem}>{r.stem.length > 60 ? `${r.stem.slice(0, 60)}…` : r.stem}</span> },
        { key: 'type', title: '题型', render: (r: any) => <span className="tag blue">{r.type === 'single' ? '单选' : r.type === 'multiple' ? '多选' : '判断'}</span> },
        { key: 'kpId', title: '知识点' }, { key: 'difficulty', title: '难度' }, { key: 'answer', title: '答案' }
      ]} />
      <Pagination page={q.data?.page ?? 1} pageSize={20} total={q.data?.total ?? 0} onPage={setPage} />
    </Card>
    <div style={{ marginTop: 12 }}><InfoNote>{emptyBank ? '本课程题库为空：统计与列表均为 0，不聚合其他课程题目；请先在当前课程建设题库。' : `题库覆盖 ${kpOptions.join('、')} 共 ${stats?.kpCount ?? 0} 个知识点；知识图谱共 64 个知识点，两者不要混淆。`}</InfoNote></div>
  </div>;
}

export function PapersPage() {
  const cid = useCid();
  const list = useQuery({ queryKey: ['papers', cid], queryFn: () => api.assessment.papers(cid) });
  const { run, busy, error } = useAsyncAction();
  const [n, setN] = useState(20); const [sets, setSets] = useState(3); const [percent, setPercent] = useState(20);
  const [result, setResult] = useState<any>(null); const [genError, setGenError] = useState<any>(null);
  // 切换课程时清空上一课程的结果/错误，避免把其他课程的组卷结果带到当前课程页。
  useEffect(() => { setResult(null); setGenError(null); }, [cid]);
  if (list.isLoading) return <Loading />;
  if (list.isError) return <StateView kind="error" />;
  async function generate(ratePercent = percent, count = n, setCount = sets) {
    setGenError(null); setResult(null);
    try {
      const r = await api.assessment.generate(cid, { questionCount: count, setCount, repeatRate: ratePercent / 100, seed: 20261209 });
      setResult(r); list.refetch();
    } catch (e: any) {
      setGenError({ message: e.message, code: e.code, details: e.details });
    }
  }
  return <div>
    <PageHeader eyebrow="考核评价 · 组卷与阅卷" title="组卷与试卷" sub="精确重复率：k = n × r 必须为整数；0 或 1%–80%；两类 422 错误；差异题 diff = n − k，symmetricDiff = 2 × diff。" actions={<><DemoBadge type="Q-10 待确认 · 暂定跨套" /><Link className="btn" to={`/c/${cid}/assessment/exams/EXAM-001/monitor`}>考试监控</Link></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 360px', alignItems: 'start' }}>
      <div className="stack">
        <Card title="组卷参数" meta="不可达时保留输入；不静默取整">
          <div className="grid grid-4">
            <Field label="单套题量 n"><input className="input" type="number" min={1} max={200} value={n} onChange={(e) => setN(Number(e.target.value))} /></Field>
            <Field label="套数"><input className="input" type="number" min={1} max={10} value={sets} onChange={(e) => setSets(Number(e.target.value))} /></Field>
            <Field label="重复率（整数 %）"><input className="input" type="number" min={0} max={80} value={percent} onChange={(e) => setPercent(Number(e.target.value))} /></Field>
            <div className="field"><span className="field-label">快捷用例</span><div className="row" style={{ gap: 4 }}>{[0,1,2,3,20,80].map((p) => <button key={p} className="btn btn-sm" onClick={() => { setPercent(p); if (p === 1 || p === 2 || p === 3) setN(20); generate(p, 20, 3); }}>{p}%</button>)}</div></div>
          </div>
          <div className="row" style={{ marginTop: 10 }}><button className="btn btn-primary" disabled={busy} onClick={() => generate()}>{busy ? '生成中…' : '生成 3 套试卷'}</button><button className="btn" onClick={() => generate(1, 100, 3)}>n=100, 1%（题库不足）</button><span className="caption">种子 20261209；结果可复现</span></div>
          <div className="notice" style={{ marginTop: 10 }}>Q-10 暂定口径：跨套两两重合率为主指标（repeatRateBasis=cross_set），套内重复率并列展示为 0；同一字段不混写两种含义。</div>
        </Card>
        {genError && <Card title="组卷失败（422）"><div className="notice danger"><b>{genError.code}</b><div style={{ marginTop: 4 }}>{genError.message}</div>{genError.details && <div className="mono caption" style={{ marginTop: 6, whiteSpace: 'pre-wrap' }}>{JSON.stringify(genError.details, null, 2)}</div>}</div><div className="btn-row" style={{ marginTop: 8 }}><button className="btn" onClick={() => generate(0, 20, 3)}>改用 0% 重新生成</button><button className="btn" onClick={() => generate(20, 20, 3)}>改用 20% 重新生成</button></div></Card>}
        {result && <Card title="生成结果" meta={`${result.papers?.length ?? 0} 套 · repeatRateActual=${(result.repeatRateActual * 100).toFixed(0)}% · shared=${result.sharedCount}`}>
          {result.notice && <div className={result.emptyBank ? 'notice warn' : 'notice'} style={{ marginBottom: 10 }}>{result.notice}</div>}
          <div className="grid grid-3">{result.papers?.map((p: any) => <div key={p.id} className="card card-pad" style={{ boxShadow: 'none' }}><div className="between"><b>{p.name}</b><span className="tag blue">第 {p.setNo} 套</span></div><div className="caption mono">{p.id}</div><div className="grid grid-2" style={{ marginTop: 8, gap: 6 }}><div><div className="caption">题量</div><b>{p.questionCount}</b></div><div><div className="caption">重复率</div><b>{(p.repeatRateActual * 100).toFixed(0)}%</b></div></div><Link className="btn btn-sm" style={{ marginTop: 8 }} to={`/c/${cid}/assessment/papers/${p.id}`}>查看差异</Link></div>)}</div>
          <div className="divider" />
          <div className="grid grid-4"><div><div className="caption">same（共同）</div><b>{result.sharedCount}</b></div><div><div className="caption">diff（每套独有）</div><b>{result.papers?.[0]?.questionCount - result.sharedCount}</b></div><div><div className="caption">symmetricDiff</div><b>{2 * (result.papers?.[0]?.questionCount - result.sharedCount)}</b></div><div><div className="caption">公式</div><b className="caption">{result.formula}</b></div></div>
          <div className="caption" style={{ marginTop: 8 }}>{result.diffDefinition}</div>
          {result.pairwise?.length > 0 && <DataTable rows={result.pairwise} rowKey={(r: any) => r.pair.join('-')} columns={[{ key: 'pair', title: '试卷对', render: (r: any) => r.pair.join(' ↔ ') }, { key: 'same', title: 'same', align: 'right' }, { key: 'diff', title: 'diff', align: 'right' }, { key: 'uniqueToBase', title: 'uniqueToBase', align: 'right' }, { key: 'uniqueToTarget', title: 'uniqueToTarget', align: 'right' }, { key: 'symmetricDiff', title: 'symmetricDiff', align: 'right' }]} />}
        </Card>}
        <Card title="已有试卷" meta={`${list.data?.total ?? 0} 套`}>
          <DataTable rows={list.data?.items ?? []} rowKey={(r: any) => r.id} columns={[
            { key: 'id', title: 'ID', render: (r: any) => <Link className="mono" to={`/c/${cid}/assessment/papers/${r.id}`}>{r.id}</Link> },
            { key: 'name', title: '名称' }, { key: 'questionCount', title: '题量', align: 'right' },
            { key: 'repeatRateActual', title: '重复率', align: 'right', render: (r: any) => `${(r.repeatRateActual * 100).toFixed(0)}%` },
            { key: 'createdAt', title: '生成时间', render: (r: any) => fmtDate(r.createdAt) }
          ]} />
        </Card>
      </div>
      <div className="stack">
        <Card title="九行断言（AC-32）" meta="设计断言，不是执行结果">
          <DataTable rows={[
            { id: '0', n: 20, r: '0%', expect: '成功', k: 0 }, { id: '1', n: 20, r: '1%', expect: 'UNREACHABLE', k: '—' }, { id: '2', n: 20, r: '2%', expect: 'UNREACHABLE', k: '—' }, { id: '3', n: 20, r: '3%', expect: 'UNREACHABLE', k: '—' }, { id: '4', n: 20, r: '20%', expect: '成功', k: 4 }, { id: '5', n: 20, r: '80%', expect: '成功', k: 16 }, { id: '6', n: 50, r: '2%', expect: '成功', k: 1 }, { id: '7', n: 100, r: '1%', expect: 'BANK_INSUFFICIENT', k: 1 }, { id: '8', n: 100, r: '20%', expect: 'BANK_INSUFFICIENT', k: 20 }
          ]} columns={[{ key: 'n', title: 'n', align: 'right' }, { key: 'r', title: 'r', align: 'right' }, { key: 'k', title: 'k', align: 'right' }, { key: 'expect', title: '期望', render: (r: any) => <span className={cx('tag', r.expect === '成功' ? 'green' : 'orange')}>{r.expect}</span> }]} />
          <div className="caption" style={{ marginTop: 8 }}>n=20、r=1% → 步长 5%，改 n=50 时 2% 可达；n=100、r=20% → 需 260 题，最大可行 75。1% 若必须成功需扩题库 ≥298。</div>
        </Card>
        <Card title="差异口径"><div className="rp-stat"><span>same</span><b>k</b></div><div className="rp-stat"><span>diff</span><b>n − k（单套独有）</b></div><div className="rp-stat"><span>symmetricDiff</span><b>2 × diff</b></div><div className="caption" style={{ marginTop: 6 }}>20% 示例：same=4 / diff=16 / symmetricDiff=32；不得把 diff 写成 32。</div></Card>
      </div>
    </div>
  </div>;
}

export function PaperDetailPage() {
  const cid = useCid(); const { pid = '' } = useParams();
  const q = useQuery({ queryKey: ['paper', cid, pid], queryFn: () => api.assessment.paper(cid, pid) });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data;
  const kpi = paperKpi(d);
  return <div>
    <PageHeader eyebrow="组卷与阅卷 · 试卷详情" title={d.name} id={pid} sub={`${d.questionCount} 题 · 请求重复率 ${(d.repeatRateRequested * 100).toFixed(0)}% · 实际 ${(d.repeatRateActual * 100).toFixed(0)}% · basis=${d.repeatRateBasis}`} actions={<><DemoBadge type="Q-10 跨套为主" /><Link className="btn" to={`/c/${cid}/assessment/papers`}>返回组卷</Link></>} />
    <div className="grid grid-4" style={{ marginBottom: 6 }}><StatCard label="共同题" value={kpi.same} /><StatCard label="每套独有" value={kpi.diff} /><StatCard label="symmetricDiff" value={kpi.symmetricDiff} /><StatCard label="题量" value={d.questionCount} /></div>
    <div className="caption" style={{ marginBottom: 12 }}>KPI 按本卷 sharedCount（跨套共同题）计算，与生成结果同源；下方差异矩阵为与各其他试卷逐对比较，pairwise[0] 不代表本次组卷口径。</div>
    <Card title="题目清单" meta="点击题号查看题干/答案/知识点">
      <DataTable rows={d.items ?? []} rowKey={(r: any) => r.questionId} columns={[
        { key: 'orderNo', title: '序号', align: 'right' }, { key: 'questionId', title: '题号', render: (r: any) => <span className="mono">{r.questionId}</span> },
        { key: 'stem', title: '题干', render: (r: any) => r.question?.stem?.slice(0, 60) ?? '—' },
        { key: 'type', title: '题型', render: (r: any) => r.question?.type }, { key: 'kpId', title: '知识点' }, { key: 'answer', title: '答案', render: (r: any) => r.question?.answer }
      ]} />
    </Card>
    <div style={{ marginTop: 12 }}><Card title="差异矩阵" meta="same + diff = n；symmetricDiff = 2 × diff"><DataTable rows={d.pairwise ?? []} rowKey={(r: any) => r.pair.join('-')} columns={[{ key: 'pair', title: '试卷对', render: (r: any) => r.pair.join(' ↔ ') }, { key: 'same', title: 'same', align: 'right' }, { key: 'diff', title: 'diff', align: 'right' }, { key: 'uniqueToBase', title: 'uniqueToBase', align: 'right' }, { key: 'uniqueToTarget', title: 'uniqueToTarget', align: 'right' }, { key: 'symmetricDiff', title: 'symmetricDiff', align: 'right' }]} /><div className="caption" style={{ marginTop: 8 }}>{d.diffDefinition} · {d.formula}</div></Card></div>
  </div>;
}

export function ExamMonitorPage() {
  const cid = useCid(); const { eid = 'EXAM-001' } = useParams();
  const q = useQuery({ queryKey: ['exam', cid, eid], queryFn: () => api.assessment.exam(cid, eid) });
  const { run, busy } = useAsyncAction();
  const [ips, setIps] = useState(''); const [simIp, setSimIp] = useState('10.24.8.36'); const [code, setCode] = useState(''); const [startMsg, setStartMsg] = useState<any>(null);
  useEffect(() => { if (q.data) { setIps(q.data.ipAllowlist.join(', ')); setCode(q.data.accessCode); } }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data;
  return <div>
    <PageHeader eyebrow="考核评价 · 考试监控" title={d.name} id={eid} sub={`${fmtDate(d.startAt)} — ${fmtDate(d.endAt)} · ${d.durationMin} 分钟 · IP 白名单 + 考试码 + 抓拍/切屏/人脸事件`} actions={<><DemoBadge type="演示抓拍/模拟识别" /><button className="btn" disabled={busy} onClick={async () => { const r = await run(() => api.assessment.addEvent(cid, eid, { type: '切屏', detail: '手动触发：演示切屏事件', simulate: true }), '已记录切屏事件'); if (r) q.refetch(); }}>模拟切屏事件</button></>} />
    {startMsg && <div className={cx('notice', startMsg.ok ? 'success' : 'danger')} style={{ marginBottom: 12 }}>{startMsg.ok ? 'IP 与考试码校验通过，允许开考。' : `开考被拦截：${startMsg.message}`}</div>}
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 360px', alignItems: 'start' }}>
      <div className="stack">
        <Card title="事件时间线" meta={`${d.events?.length ?? 0} 条 · 抓拍/切屏/人脸/开考`}>
          <div className="timeline">{d.events?.map((ev: any) => <div className="timeline-item" key={ev.id}><div className="t-head"><span>{ev.type}</span><span className="caption">{fmtDate(ev.at)}</span></div><div className="t-body">{ev.studentId} · {ev.detail} · 来源 {ev.source}</div></div>)}</div>
        </Card>
        <Card title="答卷与考生" meta="3 名演示考生；可进入阅卷">
          <DataTable rows={[{ id: 'STU-01', name: '陈雨', status: '进行中', ip: '10.24.8.36', switches: 1 }, { id: 'STU-02', name: '李明', status: '进行中', ip: '10.24.8.37', switches: 2 }, { id: 'STU-03', name: '王芳', status: '已提交', ip: '10.24.8.38', switches: 0 }]} rowKey={(r: any) => r.id} columns={[{ key: 'id', title: '学生 ID' }, { key: 'name', title: '姓名' }, { key: 'status', title: '状态', render: (r: any) => <span className={cx('tag', r.status === '已提交' ? 'green' : 'blue')}>{r.status}</span> }, { key: 'ip', title: '来源 IP' }, { key: 'switches', title: '切屏', align: 'right' }]} />
        </Card>
      </div>
      <div className="stack">
        <Card title="考试设置" meta="IP 逐项校验；考试码 6 位随机">
          <Field label="允许 IP（逗号分隔，CIDR/单 IP）"><textarea className="textarea" value={ips} onChange={(e) => setIps(e.target.value)} /></Field>
          <Field label="考试码"><div className="row"><input className="input" value={code} onChange={(e) => setCode(e.target.value)} /><button className="btn btn-sm" onClick={() => run(() => api.assessment.settings(cid, eid, { ipAllowlist: ips.split(',').map((s) => s.trim()).filter(Boolean), regenerateCode: true }), '考试码已重新生成').then(() => q.refetch())}>重生成</button></div></Field>
          <button className="btn btn-primary" style={{ width: '100%', marginTop: 10 }} disabled={busy} onClick={async () => { const r = await run(() => api.assessment.settings(cid, eid, { ipAllowlist: ips.split(',').map((s) => s.trim()).filter(Boolean), regenerateCode: false }), '考试设置已保存'); if (r) q.refetch(); }}>保存设置</button>
          <div className="divider" />
          <Field label="模拟来源 IP"><select className="select" value={simIp} onChange={(e) => setSimIp(e.target.value)}><option value="10.24.8.36">10.24.8.36（允许）</option><option value="203.0.113.9">203.0.113.9（非允许）</option></select></Field>
          <button className="btn" style={{ width: '100%', marginTop: 8 }} onClick={async () => { const r = await run(() => api.assessment.start(cid, eid, { ip: simIp, accessCode: code, simulate: true }), '已校验开考条件'); setStartMsg(r ? { ok: true } : { ok: false, message: 'IP/考试码校验失败' }); }}>模拟学生开考</button>
          <div className="caption" style={{ marginTop: 6 }}>非允许 IP 返回 403；提示当前 IP 与允许范围。</div>
        </Card>
        <Card title="学生警示"><div className="caption">学生端显示切屏次数与抓拍提示；提交后只读；防重复提交幂等。</div><Link className="btn" style={{ marginTop: 8, width: '100%' }} to={`/c/${cid}/student/exams/${eid}`}>打开学生作答页</Link></Card>
      </div>
    </div>
  </div>;
}

export function GradingListPage() {
  const cid = useCid();
  const q = useQuery({ queryKey: ['sheets', cid], queryFn: () => api.grading.sheets(cid) });
  const [view, setView] = useState('person'); const [qid, setQid] = useState('');
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  const rows: any[] = q.data?.items ?? [];
  const questionIds: string[] = rows[0]?.answers?.map((a: any) => a.questionId) ?? [];
  const activeQid = qid || questionIds[0] || '';
  const questionMeta = rows[0]?.answers?.find((a: any) => a.questionId === activeQid)?.question;
  return <div>
    <PageHeader eyebrow="考核评价 · 阅卷" title="阅卷列表" sub="3 份手写答卷；按人/按题两种视图共享同一题级 Grade；图片批注归一化坐标。" actions={<><DemoBadge type="演示答卷" /><PillTabs value={view} onChange={setView} items={[{ key: 'person', label: '按人' }, { key: 'question', label: '按题' }]} /></>} />
    {view === 'person' ? <Card title="按人阅卷" meta="待阅/已阅；点击进入单份阅卷">
      <DataTable rows={rows} rowKey={(r: any) => r.id} columns={[
        { key: 'id', title: '答卷 ID', render: (r: any) => <Link className="mono" to={`/c/${cid}/assessment/grading/${r.id}`}>{r.id}</Link> },
        { key: 'studentName', title: '学生' }, { key: 'studentId', title: '学号/ID' },
        { key: 'status', title: '状态', render: (r: any) => <StatusTag status={r.status} /> },
        { key: 'score', title: '分数', align: 'right', render: (r: any) => r.score ?? '—' },
        { key: 'annotations', title: '批注', align: 'right', render: (r: any) => r.annotations.length },
        { key: 'actions', title: '操作', render: (r: any) => <Link className="link-btn" to={`/c/${cid}/assessment/grading/${r.id}`}>阅卷</Link> }
      ]} />
    </Card> : <Card title="按题阅卷" meta="真实题号/题干/学生答案/题级得分；与按人视图共享同一数据">
      <div className="row" style={{ gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>{questionIds.map((id: string, i: number) => <button key={id} className={cx('btn btn-sm', activeQid === id && 'btn-primary')} onClick={() => setQid(id)}>第 {i + 1} 题 · {id}</button>)}</div>
      {questionMeta && <div className="notice" style={{ marginBottom: 10 }}><b>题干：</b>{questionMeta.stem}<span className="caption" style={{ marginLeft: 8 }}>标准答案 {questionMeta.answer} · 单题满分 10</span></div>}
      <DataTable rows={rows} rowKey={(r: any) => r.id} columns={[
        { key: 'studentName', title: '学生' }, { key: 'answer', title: '学生答案', render: (r: any) => <span className="mono">{r.answers.find((a: any) => a.questionId === activeQid)?.answer ?? '—'}</span> },
        { key: 'score', title: '本题得分（0–10）', align: 'right', render: (r: any) => <QuestionScoreEditor cid={cid} sheetId={r.id} qid={activeQid} initial={r.answers.find((a: any) => a.questionId === activeQid)?.score ?? null} onSaved={() => q.refetch()} /> },
        { key: 'ann', title: '本题批注', render: (r: any) => <span className="caption">{r.annotations.filter((a: any) => a.questionId === activeQid).map((a: any) => a.note).join('；') || '无'}</span> },
        { key: 'status', title: '状态', render: (r: any) => <StatusTag status={r.status} /> },
        { key: 'actions', title: '操作', render: (r: any) => <Link className="link-btn" to={`/c/${cid}/assessment/grading/${r.id}?q=${activeQid}`}>按题批注</Link> }
      ]} />
      <div className="caption" style={{ marginTop: 8 }}>按题保存后整卷分数自动复算；切换视图不产生第二套分数。</div>
    </Card>}
    <div style={{ marginTop: 12 }}><InfoNote>批注坐标 x,y,w,h ∈ [0,1]，缩放不漂移；保存冲突显示差异，不静默覆盖。</InfoNote></div>
  </div>;
}

function QuestionScoreEditor({ cid, sheetId, qid, initial, onSaved }: { cid: string; sheetId: string; qid: string; initial: number | null; onSaved: () => void }) {
  const [value, setValue] = useState<number | ''>(initial ?? '');
  const { run, busy } = useAsyncAction();
  useEffect(() => { setValue(initial ?? ''); }, [initial, qid]);
  return <div className="row" style={{ justifyContent: 'flex-end', gap: 4 }}>
    <input className="input" style={{ width: 64 }} type="number" min={0} max={10} step={0.1} value={value} aria-label={`${sheetId} ${qid} 得分`} onChange={(e) => setValue(e.target.value === '' ? '' : Number(e.target.value))} />
    <button className="btn btn-sm" disabled={busy || value === ''} onClick={async () => { const r = await run(() => api.grading.gradeQuestion(cid, sheetId, qid, Number(value)), '本题得分已保存'); if (r) onSaved(); }}>保存</button>
  </div>;
}

export function GradingSheetPage() {
  const cid = useCid(); const { sheetId = '' } = useParams(); const [sp] = useSearchParams();
  const q = useQuery({ queryKey: ['sheet', cid, sheetId], queryFn: () => api.grading.sheet(cid, sheetId) });
  const { run, busy, error } = useAsyncAction();
  const [score, setScore] = useState<number | ''>(''); const [comment, setComment] = useState('');
  const [ann, setAnn] = useState({ x: .2, y: .2, w: .2, h: .08, color: '#C62828', note: '' }); const [click, setClick] = useState<{ x: number; y: number } | null>(null);
  const [selectedQid, setSelectedQid] = useState(sp.get('q') ?? '');
  useEffect(() => { if (q.data) { setScore(q.data.score ?? ''); setComment(q.data.comment ?? ''); if (!selectedQid && q.data.questions?.[0]) setSelectedQid(q.data.questions[0].questionId); } }, [q.data]);
  useEffect(() => { const v = sp.get('q'); if (v) setSelectedQid(v); }, [sp]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data; const questions: any[] = d.questions ?? [];
  return <div>
    <PageHeader eyebrow="考核评价 · 单份阅卷" title={`${d.studentName} 的答卷`} id={sheetId} sub={`${d.status} · ${d.annotations.length} 条批注 · 题级得分 · 归一化坐标`} actions={<Link className="btn" to={`/c/${cid}/assessment/grading`}>返回阅卷列表</Link>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 400px', alignItems: 'start' }}>
      <div className="stack">
        <Card title="按题评分与批注" meta="真实题号/题干/学生答案；每题 0–10 分，整卷自动复算">
          <div className="row" style={{ gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>{questions.map((it: any, i: number) => <button key={it.questionId} className={cx('btn btn-sm', selectedQid === it.questionId && 'btn-primary')} onClick={() => setSelectedQid(it.questionId)}>第 {i + 1} 题 · {it.questionId}</button>)}</div>
          <DataTable rows={questions} rowKey={(r: any) => r.questionId} columns={[
            { key: 'order', title: '题号', render: (r: any, i: number) => <span className="mono">第 {i + 1} 题<br />{r.questionId}</span> },
            { key: 'stem', title: '题干', render: (r: any) => <span style={{ fontSize: 12 }}>{r.question?.stem ?? '—'}<div className="caption">标准答案 {r.question?.answer ?? '—'}</div></span> },
            { key: 'answer', title: '学生答案', render: (r: any) => <span className="mono">{r.answer}</span> },
            { key: 'score', title: '得分（0–10）', align: 'right', render: (r: any) => <QuestionScoreEditor cid={cid} sheetId={sheetId} qid={r.questionId} initial={r.score ?? null} onSaved={() => q.refetch()} /> },
            { key: 'act', title: '批注', render: (r: any) => <button className="link-btn" onClick={() => setSelectedQid(r.questionId)}>{d.annotations.filter((a: any) => a.questionId === r.questionId).length ? '查看/新增' : '选中批注'}</button> }
          ]} />
          <div className="caption" style={{ marginTop: 8 }}>当前批注题号：<b>{selectedQid || '未选择'}</b>；批注坐标绑定到该题并在按题视图回显。</div>
        </Card>
        <Card title="答卷图与批注" meta="点击图片添加批注；坐标归一化">
          <div className="annotation-stage" onClick={(e) => { const rect = e.currentTarget.getBoundingClientRect(); const x = (e.clientX - rect.left) / rect.width; const y = (e.clientY - rect.top) / rect.height; setClick({ x, y }); setAnn((a) => ({ ...a, x, y })); }}>
            <img src={d.image} alt={`${d.studentName} 手写答卷（演示合成图）`} style={{ width: '100%', display: 'block' }} />
            {d.annotations.map((a: any) => <div key={a.id} className="annotation-box" style={{ left: `${a.x * 100}%`, top: `${a.y * 100}%`, width: `${a.w * 100}%`, height: `${a.h * 100}%`, borderColor: a.color }} title={`${a.note}${a.questionId ? `（${a.questionId}）` : ''}`}><span style={{ background: a.color }}>{a.note}</span></div>)}
          </div>
          <div className="row" style={{ marginTop: 8 }}><input className="input" style={{ flex: 1 }} placeholder="批注备注" value={ann.note} onChange={(e) => setAnn((a) => ({ ...a, note: e.target.value }))} /><input className="input" style={{ width: 56 }} type="color" value={ann.color} onChange={(e) => setAnn((a) => ({ ...a, color: e.target.value }))} /><button className="btn" disabled={busy || !ann.note || !selectedQid} onClick={async () => { const r = await run(() => api.grading.annotate(cid, sheetId, { ...ann, questionId: selectedQid }), '批注已保存'); if (r) { setAnn((a) => ({ ...a, note: '' })); q.refetch(); } }}>添加批注</button></div>
          {!selectedQid && <div className="caption" style={{ marginTop: 4 }}>请先在左侧选择题目，再添加批注。</div>}
          {click && <div className="caption" style={{ marginTop: 4 }}>最近点击坐标：x={click.x.toFixed(3)}, y={click.y.toFixed(3)}</div>}
        </Card>
        <Card title="批注记录" meta="按题绑定；可删除"><DataTable rows={d.annotations} rowKey={(a: any) => a.id} columns={[{ key: 'q', title: '题目', render: (a: any) => <span className="mono">{a.questionId ?? '整卷'}</span> }, { key: 'note', title: '备注' }, { key: 'x', title: 'x', align: 'right', render: (a: any) => a.x.toFixed(2) }, { key: 'y', title: 'y', align: 'right', render: (a: any) => a.y.toFixed(2) }, { key: 'actions', title: '操作', render: (a: any) => <button className="link-btn danger" onClick={() => run(() => api.grading.deleteAnnotation(cid, sheetId, a.id), '批注已删除').then(() => q.refetch())}>删除</button> }]} /></Card>
      </div>
      <div className="stack">
        <Card title="整卷结果" meta="由各题得分合计（每题 10 分）">
          <div className="rp-stat"><span>整卷分数（自动）</span><b>{d.score ?? '待评'}</b></div>
          <div className="rp-stat"><span>题级已评</span><b>{questions.filter((x: any) => x.score != null).length}/{questions.length}</b></div>
          <Field label="评语"><textarea className="textarea" value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
          <button className="btn" style={{ width: '100%', marginTop: 8 }} disabled={busy} onClick={() => run(() => api.grading.grade(cid, sheetId, { score: Number(d.score ?? 0), comment }), '评语已保存')}>保存评语</button>
          <div className="caption" style={{ marginTop: 8 }}>整卷分数只由题级得分合计，不提供第二套手填总分；保存后状态为已阅。</div>
        </Card>
        <Card title="图片与异常"><div className="caption">答卷为 SVG 合成演示图；图片失败可重试；409 显示差异。</div><DemoBadge type="演示答卷" /></Card>
      </div>
    </div>
  </div>;
}

export function PeerPage() {
  const cid = useCid(); const user = useSession((s) => s.user); const isStudent = user?.role === 'student';
  const weightsQ = useQuery({ queryKey: ['peer-weights', cid], queryFn: () => api.peer.weights(cid) });
  const listQ = useQuery({ queryKey: ['peer-assignments', cid], queryFn: () => api.peer.assignments(cid) });
  const { run, busy } = useAsyncAction();
  const [w, setW] = useState({ teacherWeight: 40, studentWeight: 30, participationWeight: 30 });
  useEffect(() => { if (weightsQ.data) setW(weightsQ.data); }, [weightsQ.data]);
  if (weightsQ.isLoading || listQ.isLoading) return <Loading />;
  if (weightsQ.isError || listQ.isError) return <StateView kind="error" />;
  const sum = w.teacherWeight + w.studentWeight + w.participationWeight;
  return <div>
    <PageHeader eyebrow="考核评价 · 互评" title="生生互评与权重" sub="最终成绩 = T×wT + S×wS + P×wP；三项权重合计 100%；非 100% 保存禁用；参与率可见。" actions={<DemoBadge type="演示互评" />} />
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 360px', alignItems: 'start' }}>
      <Card title="互评任务与结果" meta="参与率=已提交/应评；结果可追溯">
        <DataTable rows={listQ.data?.items ?? []} rowKey={(r: any) => r.id} columns={[
          { key: 'studentId', title: '学生' }, { key: 'teacherScore', title: 'T 教师', align: 'right' },
          { key: 'score', title: 'S 互评均分', align: 'right' },
          { key: 'submitted', title: 'P 参与率', align: 'right', render: (r: any) => `${Math.round((r.submittedCount / r.reviewerCount) * 100)}%` },
          { key: 'total', title: '最终分', align: 'right', render: (r: any) => { const p = (r.submittedCount / r.reviewerCount) * 100; return Math.round((r.teacherScore * w.teacherWeight + r.score * w.studentWeight + p * w.participationWeight) / 100 * 10) / 10; } },
          { key: 'actions', title: '操作', render: (r: any) => <button className="link-btn" disabled={busy} onClick={() => run(() => api.peer.review(cid, r.id), '互评提交成功，参与率已更新').then(() => listQ.refetch())}>提交一次互评</button> }
        ]} />
        <div className="caption" style={{ marginTop: 8 }}>未被分配互评按参与率 0 计并标注；结果可追溯到每条互评。</div>
      </Card>
      <div className="stack">
        {!isStudent && <Card title="权重配置" meta={`当前合计 ${sum}%`}>
          <div className="stack">
            <Field label="教师评分权重 wT（%）"><input className="input" type="number" min={0} max={100} value={w.teacherWeight} onChange={(e) => setW({ ...w, teacherWeight: Number(e.target.value) })} /></Field>
            <Field label="学生互评权重 wS（%）"><input className="input" type="number" min={0} max={100} value={w.studentWeight} onChange={(e) => setW({ ...w, studentWeight: Number(e.target.value) })} /></Field>
            <Field label="参与率权重 wP（%）"><input className="input" type="number" min={0} max={100} value={w.participationWeight} onChange={(e) => setW({ ...w, participationWeight: Number(e.target.value) })} /></Field>
          </div>
          {sum !== 100 && <InlineError>三项权重合计必须为 100%，当前 {sum}%（WEIGHT_SUM_INVALID）</InlineError>}
          <button className="btn btn-primary" style={{ width: '100%', marginTop: 10 }} disabled={busy || sum !== 100} onClick={() => run(() => api.peer.saveWeights(cid, w), '互评权重已保存')}>保存权重</button>
          <div className="caption" style={{ marginTop: 8 }}>非 100% 保存按钮禁用；总分复算与表格一致。</div>
        </Card>}
        <Card title="公式"><div className="mono" style={{ fontSize: 11.5 }}>final = T×{w.teacherWeight}% + S×{w.studentWeight}% + P×{w.participationWeight}%</div><div className="caption" style={{ marginTop: 6 }}>T=教师评分，S=收到的有效互评均分，P=已提交/应评×100。</div></Card>
      </div>
    </div>
  </div>;
}
function InlineError({ children }: { children: import('react').ReactNode }) { return <div className="field-error" role="alert" style={{ marginTop: 8 }}>{children}</div>; }
