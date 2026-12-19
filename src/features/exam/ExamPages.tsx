import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '@/api/api';
import { PageRequestError } from '@/components/PageRequestError';
import { request } from '@/api/client';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, DemoBadge, InfoNote, StatCard, DataTable, Pagination, FilterBar, Field, Modal, StatCard as Kpi, StatusTag, Progress, cx, useToast, PillTabs } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { paperKpi } from './paperKpi';
import type { AiGradeResult, AnswerSheet, Question, RubricPoint } from '@/types/domain';
import { QUESTION_TYPE_LABEL, businessValueLabel, questionTypeKey, questionTypeLabel, sourceLabel } from '@/data/labels';

export function QuestionsPage() {
  const cid = useCid();
  const { run, busy } = useAsyncAction();
  const { push } = useToast();
  const [kp, setKp] = useState(''); const [type, setType] = useState(''); const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['questions', cid, kp, type, page], queryFn: () => api.assessment.questions(cid, { kpId: kp || undefined, type: type || undefined, page, pageSize: 20 }) });
  const statQ = useQuery({ queryKey: ['question-stats', cid], queryFn: () => api.assessment.stats(cid) });
  if (q.isLoading || statQ.isLoading) return <Loading />;
  if (q.isError || statQ.isError) return <StateView kind="error" />;
  const stats = statQ.data;
  const emptyBank = (stats?.total ?? 0) === 0;
  const kpOptions = Object.keys(stats?.byKp ?? {});
  const pointNames = stats?.pointNames ?? {};
  const sub = emptyBank
    ? '0 题 · 0 个知识点（本课程题库为空；不读取其他课程题目）'
    : `${stats?.total ?? 0} 题 · ${stats?.kpCount ?? 0} 个知识点；单选 ${stats?.byType?.single ?? 0} / 多选 ${stats?.byType?.multiple ?? 0} / 判断 ${stats?.byType?.judge ?? 0}；题干指纹唯一。`;
  return <div>
    <PageHeader eyebrow="考核评价 · 题库" title="题库" sub={sub} actions={<button className="btn btn-primary" disabled={busy || emptyBank} onClick={async () => {
      const result = await run(() => request<{updated:number}>('POST', `/courses/${cid}/questions/link-knowledge`));
      if (result) { push('success', `已更新 ${result.updated} 道题的知识点`); q.refetch(); statQ.refetch(); }
    }}>一键关联知识点</button>} />
    <div className="grid grid-4" style={{ marginBottom: 12 }}>
      <StatCard label="总题量" value={stats?.total ?? 0} unit="题" accent />
      <StatCard label="覆盖知识点" value={stats?.kpCount ?? 0} unit="个" note="题库已覆盖的知识点" />
      <StatCard label="单选 / 多选" value={`${stats?.byType?.single ?? 0} / ${stats?.byType?.multiple ?? 0}`} note={`判断 ${stats?.byType?.judge ?? 0}`} />
      <StatCard label="题型" value={emptyBank ? 0 : 4} unit="类" note="单选 / 多选 / 判断 / 简答" />
    </div>
    <FilterBar actions={<button className="btn" onClick={() => { setKp(''); setType(''); setPage(1); }}>重置筛选</button>}>
      <Field label="知识点"><select className="select" value={kp} onChange={(e) => { setKp(e.target.value); setPage(1); }}><option value="">全部 {stats?.kpCount ?? 0} 个</option>{kpOptions.map((k) => <option key={k} value={k}>{pointNames[k] ?? k}</option>)}</select></Field>
      <Field label="题型"><select className="select" value={type ? questionTypeLabel(type) : ''} onChange={(e) => { setType(questionTypeKey(e.target.value)); setPage(1); }}><option value="">全部题型</option>{Object.keys(QUESTION_TYPE_LABEL).map((key) => <option key={key} value={QUESTION_TYPE_LABEL[key]}>{QUESTION_TYPE_LABEL[key]}</option>)}</select></Field>
    </FilterBar>
    <Card title="题目列表" meta="筛选/排序/统计同源">
      <DataTable rows={q.data?.items ?? []} rowKey={(r: any) => r.id} columns={[
        { key: 'id', title: '题目编号', render: (r: any) => <span className="mono">题 {String(r.id).replace(/^Q-/, '')}</span> },
        { key: 'stem', title: '题干', render: (r: any) => <span title={r.stem}>{r.stem.length > 60 ? `${r.stem.slice(0, 60)}…` : r.stem}</span> },
        { key: 'type', title: '题型', render: (r: any) => <span className="tag blue">{r.type === 'single' ? '单选' : r.type === 'multiple' ? '多选' : r.type === 'judge' ? '判断' : '简答'}</span> },
        { key: 'kpId', title: '知识点', render: (r: any) => pointNames[r.kpId] ?? r.kpId }, { key: 'difficulty', title: '难度' }, { key: 'answer', title: '答案' }
      ]} />
      <Pagination page={q.data?.page ?? 1} pageSize={20} total={q.data?.total ?? 0} onPage={setPage} />
    </Card>
    <div style={{ marginTop: 12 }}><InfoNote>{emptyBank ? '本课程题库为空：统计与列表均为 0，不聚合其他课程题目；请先在当前课程建设题库。' : `题库覆盖 ${kpOptions.join('、')} 共 ${stats?.kpCount ?? 0} 个知识点；可按知识点与题型筛选。`}</InfoNote></div>
  </div>;
}

export function PapersPage() {
  const cid = useCid();
  const list = useQuery({ queryKey: ['papers', cid], queryFn: () => api.assessment.papers(cid) });
  const { run, busy, error: generationError } = useAsyncAction();
  const [percent, setPercent] = useState(20);
  const [result, setResult] = useState<any>(null); const [genError, setGenError] = useState<any>(null);
  useEffect(() => { setResult(null); setGenError(null); }, [cid]);
  if (list.isLoading) return <Loading />;
  if (list.isError) return <StateView kind="error" />;
  async function generate(ratePercent = percent) {
    setGenError(null); setResult(null);
    if (!Number.isInteger(ratePercent) || ratePercent < 1 || ratePercent > 80) { setGenError({ message: '重复率请输入 1%–80% 的整数' }); return; }
    try {
      const r = await run(() => api.assessment.generate(cid, { repeatRatePercent: ratePercent, setCount: 3, seed: 20261209 }));
      if (r) { setResult(r); list.refetch(); }
    } catch (e: any) { setGenError({ message: e.message, code: e.code }); }
  }
  const plan = result?.plan;
  return <div>
    <PageHeader eyebrow="考核评价 · 组卷与阅卷" title="组卷与试卷" sub="设定套间重复率，生成三套试卷并查看两两题目差异。" actions={<Link className="btn" to={`/c/${cid}/assessment/exams/EXAM-001/monitor`}>考试监控</Link>} />
    <div className="workspace-split">
      <div className="stack">
        <Card title="组卷参数" meta="重复率为 1%–80% 的整数；题量由系统自动推导">
          <div className="grid grid-3">
            <Field label="重复率（%）"><input className="input" type="number" min={1} max={80} step={1} value={percent} onChange={(e) => setPercent(Number(e.target.value))} /></Field>
            <div className="field"><span className="field-label">快捷设定</span><div className="row" style={{ gap: 4 }}>{[1,2,3,20,80].map((p) => <button key={p} className={cx('btn btn-sm', percent === p && 'btn-primary')} onClick={() => setPercent(p)}>{p}%</button>)}</div></div>
            <div className="field"><span className="field-label">操作</span><button className="btn btn-primary" disabled={busy} onClick={() => generate()}>{busy ? '生成中…' : '生成 3 套试卷'}</button></div>
          </div>
        </Card>
        {(genError || generationError) && <Card title="组卷未完成"><div className="notice danger"><b>请检查输入</b><div style={{ marginTop: 4 }}>{genError?.message ?? generationError}</div></div><div className="btn-row" style={{ marginTop: 8 }}><button className="btn" onClick={() => generate(Math.max(1, Math.min(80, percent - 1)))}>降低 1% 重试</button><Link className="btn" to={`/c/${cid}/assessment/questions`}>去题库扩充</Link></div></Card>}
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
      <div className="stack"><Card title="考试发布"><p>组卷后打开试卷详情，将试卷用于当前课程的考试。</p><Link className="btn" to={`/c/${cid}/assessment/questions`}>查看题库</Link></Card></div>
    </div>
  </div>;
}

export function PaperDetailPage() {
  const cid = useCid(); const { pid = '' } = useParams();
  const q = useQuery({ queryKey: ['paper', cid, pid], queryFn: () => api.assessment.paper(cid, pid) });
  const { run, busy, error } = useAsyncAction();
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <PageRequestError query={q} back={<Link className="btn" to={'/c/' + cid + '/assessment/papers'}>返回组卷</Link>} />;
  const d = q.data;
  const kpi = paperKpi(d);
  return <div>
    <PageHeader eyebrow="组卷与阅卷 · 试卷详情" title={d.name} id={pid} sub={`${d.questionCount} 题 · 请求重复率 ${(d.repeatRateRequested * 100).toFixed(0)}% · 实际 ${(d.repeatRateActual * 100).toFixed(0)}%`} actions={<Link className="btn" to={`/c/${cid}/assessment/papers`}>返回组卷</Link>} />
    {error && <div className="notice danger" role="alert">{error}</div>}
    <div className="btn-row" style={{ marginBottom: 12 }}><button className="btn btn-primary" disabled={busy} onClick={() => run(() => api.assessment.settings(cid, 'EXAM-001', { paperId: pid, published: true }), '试卷已发布到课程考试')}>发布到课程考试</button></div>
    <div className="grid grid-4" style={{ marginBottom: 6 }}><StatCard label="共同题" value={kpi.same} /><StatCard label="每套独有" value={kpi.diff} /><StatCard label="两套差异合计" value={kpi.symmetricDiff} /><StatCard label="题量" value={d.questionCount} /></div>
    <Card title="题目清单" meta="点击题号查看题干、答案与知识点">
      <DataTable rows={d.items ?? []} rowKey={(r: any) => r.questionId} columns={[
        { key: 'orderNo', title: '序号', kind: 'number' }, { key: 'questionId', title: '题号', render: (r: any) => <span className="mono">题 {String(r.questionId).replace(/^Q-/, '')}</span> },
        { key: 'stem', title: '题干', render: (r: any) => r.question?.stem?.slice(0, 70) ?? '—' },
        { key: 'type', title: '题型', render: (r: any) => r.question?.type === 'single' ? '单选' : r.question?.type === 'multiple' ? '多选' : r.question?.type === 'judge' ? '判断' : '简答' }, { key: 'kpId', title: '知识点', render: (r: any) => r.question?.kpName ?? '—' }, { key: 'answer', title: '答案', render: (r: any) => r.question?.answer },
        { key: 'replace', title: '换题', render: (r: any) => <button className="btn btn-sm" disabled={busy} onClick={async () => { const changed = await run(() => request('POST', `/courses/${cid}/papers/${pid}/replace-question`, { questionId: r.questionId }), '已替换为同类试题'); if (changed) q.refetch(); }}>换题</button> }
      ]} />
    </Card>
    <div style={{ marginTop: 12 }}><Card title="差异矩阵" meta="共同题与每套独有题"><DataTable rows={d.pairwise ?? []} rowKey={(r: any) => r.pair.join('-')} columns={[{ key: 'pair', title: '试卷对', render: (r: any) => r.pair.map((x: string) => x.replace(/-20261209$/, '')).join(' ↔ ') }, { key: 'same', title: '共同题', kind: 'number' }, { key: 'diff', title: '每套独有', kind: 'number' }, { key: 'symmetricDiff', title: '两套差异合计', kind: 'number' }]} /><div className="caption" style={{ marginTop: 8 }}>{d.diffDefinition}</div></Card></div>
  </div>;
}

export function ExamMonitorPage() {
  const cid = useCid(); const { eid = 'EXAM-001' } = useParams();
  const q = useQuery({ queryKey: ['exam', cid, eid], queryFn: () => api.assessment.exam(cid, eid) });
  const { run, busy } = useAsyncAction();
  const [ips, setIps] = useState(''); const [simIp, setSimIp] = useState('127.0.0.1'); const [code, setCode] = useState(''); const [startMsg, setStartMsg] = useState<any>(null);
  useEffect(() => { if (q.data) { setIps(q.data.ipAllowlist.join(', ')); setCode(q.data.accessCode); } }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data;
  return <div>
    <PageHeader eyebrow="考核评价 · 考试监控" title={d.name} id={eid} sub={`${fmtDate(d.startAt)} — ${fmtDate(d.endAt)} · ${d.durationMin} 分钟 · IP 白名单 + 考试码 + 切屏与抓拍事件`} actions={<button className="btn" disabled={busy} onClick={async () => { const r = await run(() => api.assessment.addEvent(cid, eid, { type: '切屏', detail: '教师手动记录切屏事件', simulate: true }), '已记录切屏事件'); if (r) q.refetch(); }}>记录切屏事件</button>} />
    {startMsg && <div className={cx('notice', startMsg.ok ? 'success' : 'danger')} style={{ marginBottom: 12 }}>{startMsg.ok ? 'IP 与考试码校验通过，允许开考。' : `开考被拦截：${startMsg.message}`}</div>}
    <div className="workspace-split">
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
          <Field label="考试码"><div className="row"><input className="input" readOnly value={code} /><button className="btn btn-sm" onClick={() => run(() => api.assessment.settings(cid, eid, { ipAllowlist: ips.split(',').map((s) => s.trim()).filter(Boolean), regenerateCode: true }), '考试码已重新生成').then(() => q.refetch())}>重生成</button></div></Field>
          <button className="btn btn-primary" style={{ width: '100%', marginTop: 10 }} disabled={busy} onClick={async () => { const r = await run(() => api.assessment.settings(cid, eid, { ipAllowlist: ips.split(',').map((s) => s.trim()).filter(Boolean), regenerateCode: false }), '考试设置已保存'); if (r) q.refetch(); }}>保存设置</button>
          <div className="divider" />
          <Field label="校验来源 IP"><input className="input" value={simIp} onChange={(e) => setSimIp(e.target.value)} /></Field>
          <button className="btn" style={{ width: '100%', marginTop: 8 }} onClick={async () => { const r = await run(() => api.assessment.start(cid, eid, { ip: simIp, accessCode: code, simulate: true }), '已校验开考条件'); setStartMsg(r ? { ok: true } : { ok: false, message: 'IP/考试码校验失败' }); }}>校验开考条件</button>
          <div className="caption" style={{ marginTop: 6 }}>本机部署使用回环地址。校验工具可检查任意 IPv4 地址与规则的匹配情况。</div>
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
  const questionIds = [...new Set(rows.flatMap((sheet) => (sheet.answers as AnswerSheet['answers']).map((answer) => answer.questionId)))];
  const activeQid = questionIds.includes(qid) ? qid : questionIds[0] ?? '';
  const questionRows = rows.filter((sheet) => sheet.answers.some((answer: any) => answer.questionId === activeQid));
  const questionMeta = questionRows[0]?.questions?.find((answer: any) => answer.questionId === activeQid)?.question;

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
      <DataTable rows={questionRows} rowKey={(r: any) => r.id} columns={[
        { key: 'studentName', title: '学生' }, { key: 'answer', title: '学生答案', render: (r: any) => <span className="mono">{r.answers.find((a: any) => a.questionId === activeQid)?.answer ?? '—'}</span> },
        { key: 'score', title: '本题得分（0–10）', align: 'right', render: (r: any) => <QuestionScoreEditor cid={cid} sheetId={r.id} qid={activeQid} initial={r.answers.find((a: any) => a.questionId === activeQid)?.score ?? null} onSaved={() => q.refetch()} /> },
        { key: 'ann', title: '本题批注', render: (r: any) => <span className="caption">{r.annotations.filter((a: any) => a.questionId === activeQid).map((a: any) => a.note).join('；') || '无'}</span> },
        { key: 'status', title: '状态', render: (r: any) => <StatusTag status={r.status} /> },
        { key: 'actions', title: '操作', render: (r: any) => <Link className="link-btn" to={`/c/${cid}/assessment/grading/${r.id}?q=${activeQid}`}>按题批注</Link> }
      ]} />
      <div className="caption" style={{ marginTop: 8 }}>按题保存后整卷分数自动复算；切换视图不产生第二套分数。</div>
    </Card>}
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
  useEffect(() => { if (q.data) { setScore(q.data.score ?? ''); setComment(q.data.comment ?? ''); if (!selectedQid && q.data.questions?.[0]) setSelectedQid(q.data.questions[0].questionId); } }, [q.data]);
  useEffect(() => { const v = sp.get('q'); if (v) setSelectedQid(v); }, [sp]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <PageRequestError query={q} back={<Link className="btn" to={'/c/' + cid + '/assessment/grading'}>返回阅卷列表</Link>} />;
  const d = q.data; const questions: any[] = d.questions ?? [];
  return <div>
    <PageHeader eyebrow="考核评价 · 单份阅卷" title={`${d.studentName} 的答卷`} id={sheetId} sub={`${d.status} · ${d.annotations.length} 条批注 · 题级得分 · 归一化坐标`} actions={<Link className="btn" to={`/c/${cid}/assessment/grading`}>返回阅卷列表</Link>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    <div className="workspace-split workspace-split-wide">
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
        <Card title="答卷图与批注" meta="点击图片添加批注">
          <div className="annotation-stage" onClick={(e) => { const rect = e.currentTarget.getBoundingClientRect(); const x = (e.clientX - rect.left) / rect.width; const y = (e.clientY - rect.top) / rect.height; setClick({ x, y }); setAnn((a) => ({ ...a, x, y })); }}>
            {d.image ? <img src={d.image} alt={`${d.studentName} 答卷图像`} style={{ width: '100%', display: 'block' }} /> : <div className="stack" style={{ padding: 20 }}>{questions.map((item, index) => <p key={item.questionId}>第 {index + 1} 题 · {item.answer || '未作答'}</p>)}</div>}
            {d.annotations.map((a: any) => <div key={a.id} className="annotation-box" style={{ left: `${a.x * 100}%`, top: `${a.y * 100}%`, width: `${a.w * 100}%`, height: `${a.h * 100}%`, borderColor: a.color }} title={a.note}><span style={{ background: a.color }}>{a.note}</span></div>)}
          </div>
          <form className="row" style={{ alignItems: 'flex-end', marginTop: 8 }} onSubmit={async (event) => {
            event.preventDefault();
            if (busy || !ann.note.trim() || !selectedQid) return;
            const result = await run(() => api.grading.annotate(cid, sheetId, { ...ann, questionId: selectedQid }), '批注已保存');
            if (result) { setAnn((a) => ({ ...a, note: '' })); q.refetch(); }
          }}>
            <div style={{ flex: '1 1 12rem', minWidth: 0 }}>
              <Field label="批注备注">
                <input className="input" name="note" required placeholder="如：补充证据来源" value={ann.note} onChange={(e) => setAnn((a) => ({ ...a, note: e.target.value }))} />
              </Field>
            </div>
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <div style={{ width: '4rem' }}>
                <Field label="批注颜色">
                  <input className="input" name="color" type="color" value={ann.color} onChange={(e) => setAnn((a) => ({ ...a, color: e.target.value }))} />
                </Field>
              </div>
              <button className="btn" type="submit" disabled={busy || !ann.note.trim() || !selectedQid}>添加批注</button>
            </div>
          </form>
          {!selectedQid && <div className="caption" style={{ marginTop: 4 }}>请先在左侧选择题目，再添加批注。</div>}
          {click && <div className="caption" style={{ marginTop: 4 }}>最近点击坐标：x={click.x.toFixed(3)}, y={click.y.toFixed(3)}</div>}
        </Card>
        <Card title="批注记录" meta="按题绑定；可删除"><DataTable rows={d.annotations} rowKey={(a: any) => a.id} columns={[{ key: 'q', title: '题目', render: (a: any) => <span className="mono">{a.questionId ? `第 ${questions.findIndex((q: any) => q.questionId === a.questionId) + 1} 题` : '整卷'}</span> }, { key: 'note', title: '备注' }, { key: 'x', title: 'x', align: 'right', render: (a: any) => a.x.toFixed(2) }, { key: 'y', title: 'y', align: 'right', render: (a: any) => a.y.toFixed(2) }, { key: 'actions', title: '操作', render: (a: any) => <button className="link-btn danger" onClick={() => { if (window.confirm('删除这条批注？答卷和其他批注不受影响。')) run(() => api.grading.deleteAnnotation(cid, sheetId, a.id), '批注已删除').then(() => q.refetch()); }}>删除</button> }]} /></Card>
      </div>
      <div className="stack">
        <Card title="整卷结果" meta="由各题得分合计（每题 10 分）">
          <div className="rp-stat"><span>整卷分数（自动）</span><b>{d.score ?? '待评'}</b></div>
          <div className="rp-stat"><span>题级已评</span><b>{questions.filter((x: any) => x.score != null).length}/{questions.length}</b></div>
          <Field label="评语">
            <textarea className="textarea" name="comment" placeholder="如：答题要点齐全，建议补充法律依据" value={comment} onChange={(e) => setComment(e.target.value)} />
          </Field>
          <button className="btn" style={{ width: '100%', marginTop: 8 }} disabled={busy} onClick={() => run(() => api.grading.grade(cid, sheetId, { score: Number(d.score ?? 0), comment }), '评语已保存')}>保存评语</button>
          <div className="caption" style={{ marginTop: 8 }}>整卷分数只由题级得分合计，不提供第二套手填总分；保存后状态为已阅。</div>
        </Card>
        <RubricPanel key={sheetId} cid={cid} sheet={d} onSaved={() => q.refetch()} />
      </div>
    </div>
  </div>;
}

type RubricSheet = AnswerSheet & { rubricQuestions: Question[] };

function rubricText(points?: RubricPoint[]) {
  return points?.map((rule) => rule.point + ' | ' + rule.max + ' | ' + rule.keywords.join('、')).join('\n') ?? '';
}

function RubricPanel({ cid, sheet, onSaved }: { cid: string; sheet: RubricSheet; onSaved: () => void }) {
  const preferred = sheet.rubricQuestions.find((question) => question.id === sheet.aiGrade?.questionId)
    ?? sheet.rubricQuestions.find((question) => sheet.answers.some((item) => item.questionId === question.id))
    ?? sheet.rubricQuestions[0];
  const [selected, setSelected] = useState(preferred?.id ?? '');
  const [answer, setAnswer] = useState(() => sheet.aiGrade?.questionId === preferred?.id && sheet.aiGrade?.answerText !== undefined
    ? sheet.aiGrade.answerText : sheet.answers.find((item) => item.questionId === preferred?.id)?.answer ?? '');
  const [rules, setRules] = useState(() => rubricText(sheet.aiGrade?.questionId === preferred?.id ? sheet.aiGrade?.rubricPoints ?? preferred?.rubricPoints : preferred?.rubricPoints));
  const [grade, setGrade] = useState<AiGradeResult | null>(() => sheet.aiGrade?.questionId === preferred?.id ? sheet.aiGrade ?? null : null);
  const { run, busy, error, setError } = useAsyncAction();
  const active = sheet.rubricQuestions.find((question) => question.id === selected) ?? preferred;

  if (!active) return <Card title="主观题规则评分"><p>题库中暂无主观题。</p></Card>;

  function choose(id: string) {
    setSelected(id);
    const saved = sheet.aiGrade?.questionId === id ? sheet.aiGrade : undefined;
    setAnswer(saved?.answerText ?? sheet.answers.find((item) => item.questionId === id)?.answer ?? '');
    setRules(rubricText(saved?.rubricPoints ?? sheet.rubricQuestions.find((question) => question.id === id)?.rubricPoints));
    setGrade(saved ?? null);
    setError(null);
  }

  async function generate() {
    if (!active) return;
    const rubricPoints = rules.trim().split('\n').map((line) => {
      const [point, max, keywords = ''] = line.split('|');
      return { point, max: Number(max), keywords: keywords.split(/[、，,]+/) };
    });
    const response: { result: AiGradeResult } | null = await run(() => api.grading.aiGrade(cid, sheet.id, { questionId: active.id, answerText: answer, rubricPoints }), '评分建议已生成');
    if (response) setGrade(response.result);
  }

  const canApply = sheet.answers.some((item) => item.questionId === active.id);
  const feedback = grade?.feedback;
  const corrections = feedback?.corrections ?? [];
  const highlights = feedback?.highlights ?? [];
  const improvements = feedback?.improvements ?? [];
  const dimensionTotal = grade?.dimensionTotal;
  const dimensionMax = grade?.dimensions.reduce((sum, dimension) => sum + dimension.max, 0);
  const pointsMax = grade?.points.reduce((sum, point) => sum + point.max, 0);

  return <Card title="主观题规则评分" meta="按得分点匹配关键词，计入答卷前由教师确认">
    <div className="stack">
      <Field label="主观题"><select className="select" name="rubricQuestion" disabled={busy} value={active.id} onChange={(event) => choose(event.target.value)}>{sheet.rubricQuestions.map((question) => <option key={question.id} value={question.id}>{question.stem}</option>)}</select></Field>
      <Field label="得分点" hint="每行填写名称 | 满分 | 关键词。设置 4–6 项，满分合计 100。"><textarea className="textarea" name="rubricPoints" placeholder="例如：程序规范 | 25 | 程序、审批、依法" rows={5} disabled={busy} value={rules} onChange={(event) => { setRules(event.target.value); setGrade(null); setError(null); }} /></Field>
      <Field label="学生作答文本"><textarea className="textarea" name="answerText" placeholder="请输入需要评分的作答文本" rows={4} disabled={busy} value={answer} onChange={(event) => { setAnswer(event.target.value); setGrade(null); setError(null); }} /></Field>
      {error && <div className="notice danger" role="alert">{error}</div>}
      <button className="btn btn-primary" disabled={busy || !answer.trim() || !rules.trim()} onClick={generate}>{busy ? '处理中…' : grade ? '重新生成评分建议' : '生成评分建议'}</button>
      {grade && <div className="stack">
        <div className="notice" aria-live="polite">
          {dimensionTotal !== undefined && <p><b>多维推荐总分 {dimensionTotal} / {dimensionMax}</b></p>}
          <p><b>得分点建议分 {grade.total} / {pointsMax}</b> · 采用后折算为本题 {Math.round(grade.total) / 10} / 10 分</p>
          {grade.referenceScore != null && <p>参考答案按相同得分点规则得 {grade.referenceScore} 分</p>}
        </div>
        <b>六项能力分析</b>
        {grade.dimensions.map((dimension, index) => <details key={dimension.name} open={index === 0}>
          <summary>{dimension.name} · {dimension.score}/{dimension.max}</summary>
          {grade.subdimensions?.filter((item) => item.dimension === dimension.name).map((item) => <div key={item.name} className="between"><span>{item.name}</span><b>{item.score}/{item.max}</b></div>)}
        </details>)}
        <details>
          <summary>查看得分点匹配明细</summary>
          {grade.points.map((point, index) => <div key={index} className="between"><span>{point.point} · {point.reason}</span><b>{point.score}/{point.max}</b></div>)}
        </details>
        <b>精彩句子点评</b>
        {highlights.length ? <ol>{highlights.map((item) => <li key={item.sentence}><b>{item.sentence}</b><p>{item.comment}</p></li>)}</ol> : <span className="caption">作答文本较短，暂无完整语句可点评。</span>}
        <b>提升建议</b>
        {improvements.length ? <ul>{improvements.map((advice) => <li key={advice}>{advice}</li>)}</ul> : <span className="caption">{dimensionTotal === undefined ? '重新生成后可查看提升建议。' : '各项规则指标均已满足，可结合题干复核内容。'}</span>}
        <b>错别字建议</b>
        {corrections.length ? <ul>{corrections.map((item) => <li key={item.original}>{item.original} → {item.suggestion}</li>)}</ul> : <span className="caption">词表未匹配到常见错别字。</span>}
        {canApply ? <button className="btn" disabled={busy} onClick={async () => {
          const changed = await run(() => api.grading.gradeQuestion(cid, sheet.id, active.id, grade.total / 10), '本题成绩已保存');
          if (changed) onSaved();
        }}>采用得分点建议并保存本题成绩</button> : <span className="caption">此题不在该答卷内，建议分用于核对评分规则。</span>}
      </div>}
    </div>
  </Card>;
}

export function PeerPage() {
  const cid = useCid(); const user = useSession((s) => s.user); const isStudent = user?.role === 'student';
  const weightsQ = useQuery({ queryKey: ['peer-weights', cid], queryFn: () => api.peer.weights(cid) });
  const listQ = useQuery({ queryKey: ['peer-assignments', cid, user?.account], queryFn: () => request<{ items: any[]; reviewsToDo?: PeerReviewItem[] }>('GET', `/courses/${cid}/peer/assignments`) });
  const { run, busy } = useAsyncAction();
  const [w, setW] = useState({ teacherWeight: 40, studentWeight: 30, participationWeight: 30 });
  useEffect(() => { if (weightsQ.data) setW(weightsQ.data); }, [weightsQ.data]);
  if (weightsQ.isLoading || listQ.isLoading) return <Loading />;
  if (weightsQ.isError || listQ.isError) return <StateView kind="error" />;
  const sum = w.teacherWeight + w.studentWeight + w.participationWeight;
  return <div>
    <PageHeader eyebrow="考核评价 · 互评" title="生生互评与权重" sub={`最终成绩 = 教师评分×${w.teacherWeight}% + 学生互评均分×${w.studentWeight}% + 参与率×${w.participationWeight}%；三项权重合计须为 100%，否则不可保存。`} />
    {isStudent && <div className="grid grid-2" style={{ marginBottom: 16 }}>{listQ.data?.reviewsToDo?.map((item) => <PeerReviewCard key={item.id} cid={cid} item={item} />)}</div>}
    <div className="workspace-split">
      <Card title="互评任务与结果" meta="参与率=已提交/应评；结果可追溯">
        <DataTable rows={listQ.data?.items ?? []} rowKey={(r: any) => r.id} columns={[
          { key: 'studentName', title: '学生' }, { key: 'teacherScore', title: '教师评分', align: 'right' },
          { key: 'score', title: '学生互评均分', align: 'right' },
          { key: 'submitted', title: '参与率', align: 'right', render: (r: any) => `${Math.round(r.reviewerCount ? (r.submittedCount / r.reviewerCount) * 100 : 0)}%` },
          { key: 'total', title: '最终分', align: 'right', render: (r: any) => { const p = r.reviewerCount ? (r.submittedCount / r.reviewerCount) * 100 : 0; return Math.round((r.teacherScore * w.teacherWeight + r.score * w.studentWeight + p * w.participationWeight) / 100 * 10) / 10; } }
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


interface PeerReviewItem { id: string; title: string; content: string; score: number | null; comment: string }
function PeerReviewCard({ cid, item }: { cid: string; item: PeerReviewItem }) {
  const { run, busy } = useAsyncAction();
  const [score, setScore] = useState(item.score?.toString() ?? '');
  const [comment, setComment] = useState(item.comment);
  return <Card title={item.title} meta={item.score === null ? '待互评' : '已提交互评'}>
    <div className="stack"><p style={{ whiteSpace: 'pre-wrap' }}>{item.content}</p>
      <Field label="互评分数"><input className="input" type="number" min={0} max={100} value={score} disabled={item.score !== null} onChange={(event) => setScore(event.target.value)} /></Field>
      <Field label="互评意见"><textarea className="textarea" value={comment} disabled={item.score !== null} onChange={(event) => setComment(event.target.value)} /></Field>
      {item.score === null && <button className="btn btn-primary" disabled={busy || !score || Number(score) < 0 || Number(score) > 100 || !comment.trim()} onClick={() => run(() => request('POST', `/courses/${cid}/peer/reviews`, { assignmentId: item.id, score: Number(score), comment }), '互评已提交')}>提交互评</button>}
    </div>
  </Card>;
}
