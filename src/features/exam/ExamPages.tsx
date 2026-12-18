import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, DemoBadge, InfoNote, StatCard, DataTable, Pagination, FilterBar, Field, Modal, StatCard as Kpi, StatusTag, Progress, cx, useToast, PillTabs } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { paperKpi } from './paperKpi';
import { QUESTION_TYPE_LABEL, businessValueLabel, questionTypeKey, questionTypeLabel, sourceLabel } from '@/data/labels';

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
    <PageHeader eyebrow="考核评价 · 题库" title="题库" sub={sub}  />
    <div className="grid grid-4" style={{ marginBottom: 12 }}>
      <StatCard label="总题量" value={stats?.total ?? 0} unit="题" accent />
      <StatCard label="覆盖知识点" value={stats?.kpCount ?? 0} unit="个" note="题库已覆盖的知识点" />
      <StatCard label="单选 / 多选" value={`${stats?.byType?.single ?? 0} / ${stats?.byType?.multiple ?? 0}`} note={`判断 ${stats?.byType?.judge ?? 0}`} />
      <StatCard label="题型" value={emptyBank ? 0 : 4} unit="类" note="单选 / 多选 / 判断 / 简答" />
    </div>
    <FilterBar actions={<button className="btn" onClick={() => { setKp(''); setType(''); setPage(1); }}>重置筛选</button>}>
      <Field label="知识点"><select className="select" value={kp} onChange={(e) => { setKp(e.target.value); setPage(1); }}><option value="">全部 {stats?.kpCount ?? 0} 个</option>{kpOptions.map((k) => <option key={k}>{k}</option>)}</select></Field>
      <Field label="题型"><select className="select" value={type ? questionTypeLabel(type) : ''} onChange={(e) => { setType(questionTypeKey(e.target.value)); setPage(1); }}><option value="">全部题型</option>{Object.keys(QUESTION_TYPE_LABEL).map((key) => <option key={key} value={QUESTION_TYPE_LABEL[key]}>{QUESTION_TYPE_LABEL[key]}</option>)}</select></Field>
    </FilterBar>
    <Card title="题目列表" meta="筛选/排序/统计同源">
      <DataTable rows={q.data?.items ?? []} rowKey={(r: any) => r.id} columns={[
        { key: 'id', title: '题目编号', render: (r: any) => <span className="mono">题 {String(r.id).replace(/^Q-/, '')}</span> },
        { key: 'stem', title: '题干', render: (r: any) => <span title={r.stem}>{r.stem.length > 60 ? `${r.stem.slice(0, 60)}…` : r.stem}</span> },
        { key: 'type', title: '题型', render: (r: any) => <span className="tag blue">{r.type === 'single' ? '单选' : r.type === 'multiple' ? '多选' : r.type === 'judge' ? '判断' : '简答'}</span> },
        { key: 'kpId', title: '知识点' }, { key: 'difficulty', title: '难度' }, { key: 'answer', title: '答案' }
      ]} />
      <Pagination page={q.data?.page ?? 1} pageSize={20} total={q.data?.total ?? 0} onPage={setPage} />
    </Card>
    <div style={{ marginTop: 12 }}><InfoNote>{emptyBank ? '本课程题库为空：统计与列表均为 0，不聚合其他课程题目；请先在当前课程建设题库。' : `题库覆盖 ${kpOptions.join('、')} 共 ${stats?.kpCount ?? 0} 个知识点；可按知识点与题型筛选。`}</InfoNote></div>
  </div>;
}

export function PapersPage() {
  const cid = useCid();
  const list = useQuery({ queryKey: ['papers', cid], queryFn: () => api.assessment.papers(cid) });
  const { busy } = useAsyncAction();
  const [percent, setPercent] = useState(20);
  const [result, setResult] = useState<any>(null); const [genError, setGenError] = useState<any>(null);
  useEffect(() => { setResult(null); setGenError(null); }, [cid]);
  if (list.isLoading) return <Loading />;
  if (list.isError) return <StateView kind="error" />;
  async function generate(ratePercent = percent) {
    setGenError(null); setResult(null);
    if (!Number.isInteger(ratePercent) || ratePercent < 1 || ratePercent > 80) { setGenError({ message: '重复率请输入 1%–80% 的整数' }); return; }
    try {
      const r = await api.assessment.generate(cid, { repeatRatePercent: ratePercent, setCount: 3, seed: 20261209 });
      setResult(r); list.refetch();
    } catch (e: any) { setGenError({ message: e.message, code: e.code }); }
  }
  const plan = result?.plan;
  return <div>
    <PageHeader eyebrow="考核评价 · 组卷与阅卷" title="组卷与试卷" sub="输入重复率后自动推导可行题量，生成 3 套并展示两两差异；同参数与种子可复现。" actions={<Link className="btn" to={`/c/${cid}/assessment/exams/EXAM-001/monitor`}>考试监控</Link>} />
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px', alignItems: 'start' }}>
      <div className="stack">
        <Card title="组卷参数" meta="重复率为 1%–80% 的整数；题量由系统自动推导">
          <div className="grid grid-3">
            <Field label="重复率（%）"><input className="input" type="number" min={1} max={80} step={1} value={percent} onChange={(e) => setPercent(Number(e.target.value))} /></Field>
            <div className="field"><span className="field-label">快捷设定</span><div className="row" style={{ gap: 4 }}>{[1,2,3,20,80].map((p) => <button key={p} className={cx('btn btn-sm', percent === p && 'btn-primary')} onClick={() => setPercent(p)}>{p}%</button>)}</div></div>
            <div className="field"><span className="field-label">操作</span><button className="btn btn-primary" disabled={busy} onClick={() => generate()}>{busy ? '生成中…' : '生成 3 套试卷'}</button></div>
          </div>
          <div className="caption" style={{ marginTop: 8 }}>种子 20261209；三套共享共同题，其余题目各套独立。</div>
        </Card>
        {genError && <Card title="组卷未完成"><div className="notice danger"><b>请检查输入</b><div style={{ marginTop: 4 }}>{genError.message}</div></div><div className="btn-row" style={{ marginTop: 8 }}><button className="btn" onClick={() => generate(Math.max(1, Math.min(80, percent - 1)))}>降低 1% 重试</button><Link className="btn" to={`/c/${cid}/assessment/questions`}>去题库扩充</Link></div></Card>}
        {result && <Card title="生成结果" meta={`${result.papers?.length ?? 0} 套 · 自动题量 ${plan?.n ?? 0} 题/套 · 实际重复率 ${Math.round((result.repeatRateActual ?? 0) * 100)}%`}>
          <div className="grid grid-4" style={{ marginBottom: 12 }}>
            <StatCard label="自动题量" value={plan?.n ?? 0} unit="题/套" />
            <StatCard label="共同题" value={plan?.k ?? 0} unit="题" />
            <StatCard label="两套差异合计" value={plan?.symmetricDiff ?? 0} unit="题" />
            <StatCard label="唯一题" value={plan?.uniqueQuestionCount ?? 0} unit={`/ ${plan?.bankAvailable ?? 0}`} note="已用 / 题库可用" />
          </div>
          <div className="grid grid-3">{result.papers?.map((p: any) => <div key={p.id} className="card card-pad" style={{ boxShadow: 'none' }}><div className="between"><b>{p.name}</b><span className="tag blue">第 {p.setNo} 套</span></div><div className="caption mono">{p.id}</div><div className="grid grid-3" style={{ marginTop: 8, gap: 6 }}><div><div className="caption">题量</div><b>{p.questionCount}</b></div><div><div className="caption">共同题</div><b>{p.sharedCount}</b></div><div><div className="caption">独有题</div><b>{p.questionCount - p.sharedCount}</b></div></div><Link className="btn btn-sm" style={{ marginTop: 8 }} to={`/c/${cid}/assessment/papers/${p.id}`}>查看试卷</Link></div>)}</div>
          <div className="divider" />
          <DataTable rows={result.pairwise ?? []} rowKey={(r: any) => r.pair.join('-')} columns={[
            { key: 'pair', title: '试卷对', render: (r: any) => r.pair.map((x: string) => x.replace(/-20261209$/, '')).join(' ↔ ') },
            { key: 'same', title: '共同题', kind: 'number' },
            { key: 'diff', title: '每套独有', kind: 'number' },
            { key: 'symmetricDiff', title: '两套差异合计', kind: 'number' },
            { key: 'rate', title: '实际重复率', kind: 'number', render: (r: any) => `${Math.round((r.same / Math.max(1, plan?.n ?? 1)) * 100)}%` }
          ]} />
          <div className="caption" style={{ marginTop: 8 }}>{result.formula}</div>
        </Card>}
        <Card title="已有试卷" meta={`${list.data?.total ?? 0} 套`}>
          <DataTable rows={list.data?.items ?? []} rowKey={(r: any) => r.id} columns={[
            { key: 'id', title: '编号', render: (r: any) => <Link className="mono" to={`/c/${cid}/assessment/papers/${r.id}`}>{r.id}</Link> },
            { key: 'name', title: '名称' }, { key: 'questionCount', title: '题量', kind: 'number' },
            { key: 'repeatRateActual', title: '重复率', kind: 'number', render: (r: any) => `${(r.repeatRateActual * 100).toFixed(0)}%` },
            { key: 'createdAt', title: '生成时间', render: (r: any) => fmtDate(r.createdAt) }
          ]} />
        </Card>
      </div>
      <div className="stack">
        <Card title="本次组卷口径" meta="业务解释">
          <div className="rp-stat"><span>共同题</span><b>题量 × 重复率</b></div>
          <div className="rp-stat"><span>每套独有</span><b>题量 − 共同题</b></div>
          <div className="rp-stat"><span>两套差异合计</span><b>2 × 每套独有</b></div>
          <div className="caption" style={{ marginTop: 6 }}>重复率越高，共同题越多、差异题越少；同一道共同题只计一次。</div>
        </Card>
        <Card title="题库容量"><div className="rp-stat"><span>题库</span><b>{plan?.bankAvailable ?? '—'} 题</b></div><div className="rp-stat"><span>1% 所需唯一题</span><b>298 题</b></div><div className="caption" style={{ marginTop: 6 }}>题库不足时给出中文原因，不生成半套试卷，也不显示无法达成的结论。</div><Link className="btn" style={{ marginTop: 8, width: '100%' }} to={`/c/${cid}/assessment/questions`}>查看题库</Link></Card>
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
    <PageHeader eyebrow="组卷与阅卷 · 试卷详情" title={d.name} id={pid} sub={`${d.questionCount} 题 · 请求重复率 ${(d.repeatRateRequested * 100).toFixed(0)}% · 实际 ${(d.repeatRateActual * 100).toFixed(0)}%`} actions={<Link className="btn" to={`/c/${cid}/assessment/papers`}>返回组卷</Link>} />
    <div className="grid grid-4" style={{ marginBottom: 6 }}><StatCard label="共同题" value={kpi.same} /><StatCard label="每套独有" value={kpi.diff} /><StatCard label="两套差异合计" value={kpi.symmetricDiff} /><StatCard label="题量" value={d.questionCount} /></div>
    <Card title="题目清单" meta="点击题号查看题干、答案与知识点">
      <DataTable rows={d.items ?? []} rowKey={(r: any) => r.questionId} columns={[
        { key: 'orderNo', title: '序号', kind: 'number' }, { key: 'questionId', title: '题号', render: (r: any) => <span className="mono">题 {String(r.questionId).replace(/^Q-/, '')}</span> },
        { key: 'stem', title: '题干', render: (r: any) => r.question?.stem?.slice(0, 70) ?? '—' },
        { key: 'type', title: '题型', render: (r: any) => r.question?.type === 'single' ? '单选' : r.question?.type === 'multiple' ? '多选' : r.question?.type === 'judge' ? '判断' : '简答' }, { key: 'kpId', title: '知识点' }, { key: 'answer', title: '答案', render: (r: any) => r.question?.answer }
      ]} />
    </Card>
    <div style={{ marginTop: 12 }}><Card title="差异矩阵" meta="共同题与每套独有题"><DataTable rows={d.pairwise ?? []} rowKey={(r: any) => r.pair.join('-')} columns={[{ key: 'pair', title: '试卷对', render: (r: any) => r.pair.map((x: string) => x.replace(/-20261209$/, '')).join(' ↔ ') }, { key: 'same', title: '共同题', kind: 'number' }, { key: 'diff', title: '每套独有', kind: 'number' }, { key: 'symmetricDiff', title: '两套差异合计', kind: 'number' }]} /><div className="caption" style={{ marginTop: 8 }}>{d.diffDefinition}</div></Card></div>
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
    <PageHeader eyebrow="考核评价 · 考试监控" title={d.name} id={eid} sub={`${fmtDate(d.startAt)} — ${fmtDate(d.endAt)} · ${d.durationMin} 分钟 · IP 白名单 + 考试码 + 切屏与抓拍事件`} actions={<button className="btn" disabled={busy} onClick={async () => { const r = await run(() => api.assessment.addEvent(cid, eid, { type: '切屏', detail: '教师手动记录切屏事件', simulate: true }), '已记录切屏事件'); if (r) q.refetch(); }}>记录切屏事件</button>} />
    {startMsg && <div className={cx('notice', startMsg.ok ? 'success' : 'danger')} style={{ marginBottom: 12 }}>{startMsg.ok ? 'IP 与考试码校验通过，允许开考。' : `开考被拦截：${startMsg.message}`}</div>}
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 360px', alignItems: 'start' }}>
      <div className="stack">
        <Card title="事件时间线" meta={`${d.events?.length ?? 0} 条 · 抓拍/切屏/人脸/开考`}>
          <div className="timeline">{d.events?.map((ev: any) => <div className="timeline-item" key={ev.id}><div className="t-head"><span>{businessValueLabel(ev.type, '考试事件')}</span><span className="caption">{fmtDate(ev.at)}</span></div><div className="t-body">{ev.studentId} · {ev.detail} · 来源 {sourceLabel(ev.source)}</div></div>)}</div>
        </Card>
        <Card title="答卷与考生" meta={`${d.roster?.length ?? 0} 名考生；名单与学生学习记录同源`}>
          <DataTable rows={d.roster ?? []} rowKey={(r: any) => r.studentId} columns={[{ key: 'studentId', title: '学号' }, { key: 'name', title: '姓名' }, { key: 'status', title: '状态', render: (r: any) => <span className={cx('tag', r.status === '已提交' ? 'green' : 'blue')}>{businessValueLabel(r.status)}</span> }, { key: 'ip', title: '来源 IP' }, { key: 'switches', title: '切屏', kind: 'number' }]} />
        </Card>
      </div>
      <div className="stack">
        <Card title="考试设置" meta="IP 逐项校验；考试码 6 位随机">
          <Field label="允许 IP（逗号分隔，CIDR/单 IP）"><textarea className="textarea" value={ips} onChange={(e) => setIps(e.target.value)} /></Field>
          <Field label="考试码"><div className="row"><input className="input" value={code} onChange={(e) => setCode(e.target.value)} /><button className="btn btn-sm" onClick={() => run(() => api.assessment.settings(cid, eid, { ipAllowlist: ips.split(',').map((s) => s.trim()).filter(Boolean), regenerateCode: true }), '考试码已重新生成').then(() => q.refetch())}>重生成</button></div></Field>
          <button className="btn btn-primary" style={{ width: '100%', marginTop: 10 }} disabled={busy} onClick={async () => { const r = await run(() => api.assessment.settings(cid, eid, { ipAllowlist: ips.split(',').map((s) => s.trim()).filter(Boolean), regenerateCode: false }), '考试设置已保存'); if (r) q.refetch(); }}>保存设置</button>
          <div className="divider" />
          <Field label="校验来源 IP"><select className="select" value={simIp} onChange={(e) => setSimIp(e.target.value)}><option value="10.24.8.36">10.24.8.36（允许）</option><option value="203.0.113.9">203.0.113.9（非允许）</option></select></Field>
          <button className="btn" style={{ width: '100%', marginTop: 8 }} onClick={async () => { const r = await run(() => api.assessment.start(cid, eid, { ip: simIp, accessCode: code, simulate: true }), '已校验开考条件'); setStartMsg(r ? { ok: true } : { ok: false, message: 'IP/考试码校验失败' }); }}>校验开考条件</button>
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
    <PageHeader eyebrow="考核评价 · 阅卷" title="阅卷列表" sub="按人/按题两种视图共享同一题级得分；图片批注使用归一化坐标。" actions={<PillTabs value={view} onChange={setView} items={[{ key: 'person', label: '按人' }, { key: 'question', label: '按题' }]} />} />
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
      <div className="row" style={{ gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>{questionIds.map((id: string, i: number) => <button key={id} className={cx('btn btn-sm', activeQid === id && 'btn-primary')} onClick={() => setQid(id)}>第 {i + 1} 题</button>)}</div>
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
    <input className="input" style={{ width: 64 }} type="number" min={0} max={10} step={0.1} value={value} aria-label={`第 ${qid.replace(/^Q-/, '')} 题得分`} onChange={(e) => setValue(e.target.value === '' ? '' : Number(e.target.value))} />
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
  const [aiText, setAiText] = useState('现场处置应当依法划定警戒范围，及时固定痕迹物证并制作笔录，保证保管链完整，同时保障当事人合法权利。'); const [aiResult, setAiResult] = useState<any>(null);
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
          <div className="row" style={{ gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>{questions.map((it: any, i: number) => <button key={it.questionId} className={cx('btn btn-sm', selectedQid === it.questionId && 'btn-primary')} onClick={() => setSelectedQid(it.questionId)}>第 {i + 1} 题</button>)}</div>
          <DataTable rows={questions} rowKey={(r: any) => r.questionId} columns={[
            { key: 'order', title: '题号', render: (r: any, i: number) => <span className="mono">第 {i + 1} 题</span> },
            { key: 'stem', title: '题干', render: (r: any) => <span style={{ fontSize: 12 }}>{r.question?.stem ?? '—'}<div className="caption">标准答案 {r.question?.answer ?? '—'}</div></span> },
            { key: 'answer', title: '学生答案', render: (r: any) => <span className="mono">{r.answer}</span> },
            { key: 'score', title: '得分（0–10）', align: 'right', render: (r: any) => <QuestionScoreEditor cid={cid} sheetId={sheetId} qid={r.questionId} initial={r.score ?? null} onSaved={() => q.refetch()} /> },
            { key: 'act', title: '批注', render: (r: any) => <button className="link-btn" onClick={() => setSelectedQid(r.questionId)}>{d.annotations.filter((a: any) => a.questionId === r.questionId).length ? '查看/新增' : '选中批注'}</button> }
          ]} />
          <div className="caption" style={{ marginTop: 8 }}>当前批注：<b>{selectedQid ? `第 ${questions.findIndex((q: any) => q.questionId === selectedQid) + 1} 题` : '未选择'}</b>；批注坐标绑定到该题并在按题视图回显。</div>
        </Card>
        <Card title="答卷图与批注" meta="点击图片添加批注；坐标归一化">
          <div className="annotation-stage" onClick={(e) => { const rect = e.currentTarget.getBoundingClientRect(); const x = (e.clientX - rect.left) / rect.width; const y = (e.clientY - rect.top) / rect.height; setClick({ x, y }); setAnn((a) => ({ ...a, x, y })); }}>
            <img src={d.image} alt={`${d.studentName} 答卷图像`} style={{ width: '100%', display: 'block' }} />
            {d.annotations.map((a: any) => <div key={a.id} className="annotation-box" style={{ left: `${a.x * 100}%`, top: `${a.y * 100}%`, width: `${a.w * 100}%`, height: `${a.h * 100}%`, borderColor: a.color }} title={a.note}><span style={{ background: a.color }}>{a.note}</span></div>)}
          </div>
          <div className="row" style={{ marginTop: 8 }}><input className="input" style={{ flex: 1 }} placeholder="批注备注" value={ann.note} onChange={(e) => setAnn((a) => ({ ...a, note: e.target.value }))} /><input className="input" style={{ width: 56 }} type="color" value={ann.color} onChange={(e) => setAnn((a) => ({ ...a, color: e.target.value }))} /><button className="btn" disabled={busy || !ann.note || !selectedQid} onClick={async () => { const r = await run(() => api.grading.annotate(cid, sheetId, { ...ann, questionId: selectedQid }), '批注已保存'); if (r) { setAnn((a) => ({ ...a, note: '' })); q.refetch(); } }}>添加批注</button></div>
          {!selectedQid && <div className="caption" style={{ marginTop: 4 }}>请先在左侧选择题目，再添加批注。</div>}
          {click && <div className="caption" style={{ marginTop: 4 }}>最近点击坐标：x={click.x.toFixed(3)}, y={click.y.toFixed(3)}</div>}
        </Card>
        <Card title="批注记录" meta="按题绑定；可删除"><DataTable rows={d.annotations} rowKey={(a: any) => a.id} columns={[{ key: 'q', title: '题目', render: (a: any) => <span className="mono">{a.questionId ? `第 ${questions.findIndex((q: any) => q.questionId === a.questionId) + 1} 题` : '整卷'}</span> }, { key: 'note', title: '备注' }, { key: 'x', title: 'x', align: 'right', render: (a: any) => a.x.toFixed(2) }, { key: 'y', title: 'y', align: 'right', render: (a: any) => a.y.toFixed(2) }, { key: 'actions', title: '操作', render: (a: any) => <button className="link-btn danger" onClick={() => run(() => api.grading.deleteAnnotation(cid, sheetId, a.id), '批注已删除').then(() => q.refetch())}>删除</button> }]} /></Card>
      </div>
      <div className="stack">
        <Card title="整卷结果" meta="由各题得分合计（每题 10 分）">
          <div className="rp-stat"><span>整卷分数（自动）</span><b>{d.score ?? '待评'}</b></div>
          <div className="rp-stat"><span>题级已评</span><b>{questions.filter((x: any) => x.score != null).length}/{questions.length}</b></div>
          <Field label="评语"><textarea className="textarea" value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
          <button className="btn" style={{ width: '100%', marginTop: 8 }} disabled={busy} onClick={() => run(() => api.grading.grade(cid, sheetId, { score: Number(d.score ?? 0), comment }), '评语已保存')}>保存评语</button>
          <div className="caption" style={{ marginTop: 8 }}>整卷分数只由题级得分合计，不提供第二套手填总分；保存后状态为已阅。</div>
        </Card>
        <Card title="智能批阅" meta="按 5 个评分点输出维度明细，规则评分需教师确认">
          <Field label="学生作答文本"><textarea className="textarea" value={aiText} onChange={(e) => setAiText(e.target.value)} /></Field>
          <button className="btn btn-primary" style={{ width: '100%', marginTop: 8 }} disabled={busy || !aiText.trim()} onClick={async () => { const r = await run(() => api.grading.aiGrade(cid, sheetId, { questionId: 'Q-0355', answerText: aiText }), '已生成规则评分'); if (r) setAiResult(r.result); }}>{busy ? '批阅中…' : '生成规则评分'}</button>
          {aiResult && <div style={{ marginTop: 10 }}><div className="between"><b>总分 {aiResult.total}</b><span className="caption">参考分 {aiResult.referenceScore} · 分差 {aiResult.diff} · 评分依据：规则评分</span></div>{aiResult.points.map((p: any) => <div key={p.point} className="between" style={{ borderBottom: '1px solid #EDF1F5', padding: '4px 0', fontSize: 12 }}><span>{p.point}（{p.reason}）</span><b>{p.score}/{p.max}</b></div>)}<button className="btn" style={{ width: '100%', marginTop: 8 }} disabled={busy} onClick={async () => { const r = await run(() => api.grading.grade(cid, sheetId, { score: aiResult.total, comment: '采用规则评分，教师已确认' }), '规则评分已写入整卷'); if (r) q.refetch(); }}>采用并写入整卷</button></div>}
        </Card>
        <Card title="图片与异常"><div className="caption">答卷图像由内容方提供；图片加载失败可重试。</div></Card>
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
    <PageHeader eyebrow="考核评价 · 互评" title="生生互评与权重" sub={`最终成绩 = 教师评分×${w.teacherWeight}% + 学生互评均分×${w.studentWeight}% + 参与率×${w.participationWeight}%；三项权重合计须为 100%，否则不可保存。`} />
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 360px', alignItems: 'start' }}>
      <Card title="互评任务与结果" meta="参与率=已提交/应评；结果可追溯">
        <DataTable rows={listQ.data?.items ?? []} rowKey={(r: any) => r.id} columns={[
          { key: 'studentId', title: '学生' }, { key: 'teacherScore', title: '教师评分', align: 'right' },
          { key: 'score', title: '学生互评均分', align: 'right' },
          { key: 'submitted', title: '参与率', align: 'right', render: (r: any) => `${Math.round((r.submittedCount / r.reviewerCount) * 100)}%` },
          { key: 'total', title: '最终分', align: 'right', render: (r: any) => { const p = (r.submittedCount / r.reviewerCount) * 100; return Math.round((r.teacherScore * w.teacherWeight + r.score * w.studentWeight + p * w.participationWeight) / 100 * 10) / 10; } },
          { key: 'actions', title: '操作', render: (r: any) => <button className="link-btn" disabled={busy} onClick={() => run(() => api.peer.review(cid, r.id), '互评提交成功，参与率已更新').then(() => listQ.refetch())}>提交一次互评</button> }
        ]} />
        <div className="caption" style={{ marginTop: 8 }}>未被分配互评按参与率 0 计并标注；结果可追溯到每条互评。</div>
      </Card>
      <div className="stack">
        {!isStudent && <Card title="权重配置" meta={`当前合计 ${sum}%`}>
          <div className="stack">
            <Field label="教师评分权重（%）"><input className="input" type="number" min={0} max={100} value={w.teacherWeight} onChange={(e) => setW({ ...w, teacherWeight: Number(e.target.value) })} /></Field>
            <Field label="学生互评权重（%）"><input className="input" type="number" min={0} max={100} value={w.studentWeight} onChange={(e) => setW({ ...w, studentWeight: Number(e.target.value) })} /></Field>
            <Field label="参与率权重（%）"><input className="input" type="number" min={0} max={100} value={w.participationWeight} onChange={(e) => setW({ ...w, participationWeight: Number(e.target.value) })} /></Field>
          </div>
          {sum !== 100 && <InlineError>三项权重合计必须为 100%，当前 {sum}%，请调整后再保存</InlineError>}
          <button className="btn btn-primary" style={{ width: '100%', marginTop: 10 }} disabled={busy || sum !== 100} onClick={() => run(() => api.peer.saveWeights(cid, w), '互评权重已保存')}>保存权重</button>
          <div className="caption" style={{ marginTop: 8 }}>非 100% 保存按钮禁用；总分复算与表格一致。</div>
        </Card>}
        <Card title="计分公式"><div style={{ fontSize: 12.5 }}>最终分 = 教师评分×{w.teacherWeight}% + 学生互评均分×{w.studentWeight}% + 参与率×{w.participationWeight}%</div><div className="caption" style={{ marginTop: 6 }}>教师评分为教师给出的分数，学生互评均分为收到的有效互评平均分，参与率为已提交人数除以应评人数再乘以 100。</div></Card>
      </div>
    </div>
  </div>;
}
function InlineError({ children }: { children: import('react').ReactNode }) { return <div className="field-error" role="alert" style={{ marginTop: 8 }}>{children}</div>; }
