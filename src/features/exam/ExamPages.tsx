import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { api } from '@/api/api';
import { PageRequestError } from '@/components/PageRequestError';
import { request } from '@/api/client';
import { parentPage } from '@/app/navigation';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, DemoBadge, InfoNote, StatCard, DataTable, Pagination, FilterBar, Field, Modal, StatCard as Kpi, StatusTag, Progress, cx, useToast, PillTabs } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { paperKpi } from './paperKpi';
import { useExamMutation } from './useExamMutation';
import { ANSWER_SHEET_IMAGE_ACCEPT, ANSWER_SHEET_IMAGE_HINT, ANSWER_SHEET_IMAGE_LIMIT } from '@/domain/grading';
import { isPaperRatePercent, MAX_PAPER_RATE_PERCENT, PAPER_RATE_INPUT_MESSAGE } from '@/domain/papers';
import type { AiGradeResult, AnswerSheet, PaperItem, Question, RubricPoint } from '@/types/domain';
import { QUESTION_TYPE_LABEL, businessValueLabel, questionTypeKey, questionTypeLabel } from '@/data/labels';

function questionNumber(id: string) {
  return `题 ${id.replace(/^Q-/, '')}`;
}

function QuestionPreview({ question, knowledgePoint, onClose }: { question?: Question; knowledgePoint?: string; onClose: () => void }) {
  if (!question) return null;
  const options = question.options ?? [];
  return <Modal open title={`${questionNumber(question.id)} · 题目详情`} onClose={onClose} wide>
    <div className="stack">
      <div className="row">
        <span className="tag blue">{questionTypeLabel(question.type)}</span>
        {knowledgePoint && <span className="caption">知识点 {knowledgePoint}</span>}
      </div>
      <div><b>题干</b><p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{question.stem}</p></div>
      {question.type !== 'short_answer' && options.length > 0 && <div>
        <b>选项</b>
        <ul role="list" className="stack" style={{ gap: 6, margin: '6px 0 0', padding: 0, listStyle: 'none' }}>
          {options.map((option, index) => <li key={index} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {question.type !== 'judge' && <b>{String.fromCharCode(65 + index)}. </b>}{option}
          </li>)}
        </ul>
      </div>}
      <div><b>答案</b><p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{question.answer}</p></div>
    </div>
  </Modal>;
}

export function QuestionsPage() {
  const cid = useCid();
  const { run, busy } = useAsyncAction();
  const { push } = useToast();
  const [kp, setKp] = useState(''); const [type, setType] = useState(''); const [page, setPage] = useState(1);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['questions', cid, kp, type, page], queryFn: () => api.assessment.questions(cid, { kpId: kp || undefined, type: type || undefined, page, pageSize: 20 }) });
  const statQ = useQuery({ queryKey: ['question-stats', cid], queryFn: () => api.assessment.stats(cid) });
  useEffect(() => { setPreviewId(null); }, [cid, kp, type, page]);
  if (q.isLoading || statQ.isLoading) return <Loading />;
  if (q.isError || statQ.isError) return <StateView kind="error" />;
  const stats = statQ.data;
  const emptyBank = (stats?.total ?? 0) === 0;
  const kpOptions = Object.keys(stats?.byKp ?? {});
  const pointNames = stats?.pointNames ?? {};
  const questions = q.data?.items ?? [];
  const preview = questions.find((question) => question.id === previewId);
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
    <Card title="题目列表" meta="点击题号或题干查看选项与答案">
      <DataTable rows={questions} rowKey={(r) => r.id} columns={[
        { key: 'id', title: '题目编号', render: (r) => <button type="button" className="link-btn mono" aria-haspopup="dialog" onClick={() => setPreviewId(r.id)}>{questionNumber(r.id)}</button> },
        { key: 'stem', title: '题干', render: (r) => <button type="button" className="link-btn" style={{ textAlign: 'left' }} title={r.stem} aria-haspopup="dialog" onClick={() => setPreviewId(r.id)}>{r.stem.length > 60 ? `${r.stem.slice(0, 60)}…` : r.stem}</button> },
        { key: 'type', title: '题型', render: (r) => <span className="tag blue">{questionTypeLabel(r.type)}</span> },
        { key: 'kpId', title: '知识点', render: (r) => pointNames[r.kpId] ?? r.kpId }, { key: 'difficulty', title: '难度' }, { key: 'answer', title: '答案' }
      ]} />
      <Pagination page={q.data?.page ?? 1} pageSize={20} total={q.data?.total ?? 0} onPage={setPage} />
    </Card>
    <QuestionPreview question={preview} knowledgePoint={preview && (pointNames[preview.kpId] ?? preview.kpId)} onClose={() => setPreviewId(null)} />
    <div style={{ marginTop: 12 }}><InfoNote>{emptyBank ? '本课程题库为空：统计与列表均为 0，不聚合其他课程题目；请先在当前课程建设题库。' : `题库覆盖 ${kpOptions.join('、')} 共 ${stats?.kpCount ?? 0} 个知识点；可按知识点与题型筛选。`}</InfoNote></div>
  </div>;
}

export function PapersPage() {
  const cid = useCid();
  const [search, setSearch] = useSearchParams();
  const batchId = search.get('batch') ?? '';
  const paperPage = Math.max(1, Number.parseInt(search.get('paperPage') ?? '', 10) || 1);
  const batchPage = Math.max(1, Number.parseInt(search.get('batchPage') ?? '', 10) || 1);
  const list = useQuery({ queryKey: ['papers', cid, paperPage], queryFn: () => api.assessment.papers(cid, { page: paperPage }) });
  const batches = useQuery({ queryKey: ['paper-batches', cid, batchId, batchPage], queryFn: () => api.assessment.paperBatches(cid, { batchId, page: batchPage }) });
  const { mutate, busy, error: generationError } = useExamMutation();
  const [percent, setPercent] = useState<number | ''>(20);
  const [genError, setGenError] = useState<string | null>(null);
  useEffect(() => { setGenError(null); }, [cid]);
  if (list.isLoading || (!batches.data && batches.isLoading && !batchId)) return <Loading />;
  if (list.isError) return <StateView kind="error" />;
  async function generate(ratePercent = percent) {
    setGenError(null);
    if (!isPaperRatePercent(ratePercent)) { setGenError(PAPER_RATE_INPUT_MESSAGE); return; }
    const saved = await mutate(JSON.stringify([cid, ratePercent]), (id) => api.assessment.generate(cid, { repeatRatePercent: ratePercent, setCount: 3, newBatch: true }, id), '三套试卷已保存');
    if (saved) setSearch((current) => {
      const next = new URLSearchParams(current);
      next.set('batch', saved.batchId);
      next.delete('batchPage');
      return next;
    });
  }
  const result = batches.data?.selected ?? batches.data?.items[0];
  const first = result?.papers[0];
  const paperDetailPath = (paperId: string) => {
    const next = new URLSearchParams(search);
    if (result) next.set('batch', result.id);
    return `/c/${cid}/assessment/papers/${paperId}${next.size ? '?' + next : ''}`;
  };
  function setPage(name: 'paperPage' | 'batchPage', page: number) {
    setSearch((current) => {
      const next = new URLSearchParams(current);
      if (page === 1) next.delete(name); else next.set(name, String(page));
      return next;
    });
  }
  return <div>
    <PageHeader eyebrow="考核评价" title="组卷与试卷" sub="生成的三套试卷会自动保存为一个批次。" actions={<Link className="btn" to={`/c/${cid}/assessment/exams`}>考试管理</Link>} />
    <div className="workspace-split">
      <div className="stack">
        <Card title="组卷参数" meta={`重复率可设为 0%–${MAX_PAPER_RATE_PERCENT}% 的整数，题量由系统自动推导`}>
          <div className="grid grid-3">
            <Field label="重复率（%）"><input className="input" type="number" min={0} max={MAX_PAPER_RATE_PERCENT} step={1} value={percent} disabled={busy} onChange={(e) => setPercent(e.target.value === '' ? '' : e.target.valueAsNumber)} /></Field>
            <div className="field"><span className="field-label">快捷设定</span><div className="row" style={{ gap: 4 }}>{[0,1,2,3,20,MAX_PAPER_RATE_PERCENT].map((p) => <button key={p} className={cx('btn btn-sm', percent === p && 'btn-primary')} disabled={busy} onClick={() => setPercent(p)}>{p}%</button>)}</div></div>
            <div className="field"><span className="field-label">操作</span><button className="btn btn-primary" disabled={busy} onClick={() => generate()}>{busy ? '生成中…' : '生成 3 套试卷'}</button></div>
          </div>
        </Card>
        {(genError || generationError) && <Card title="组卷未完成"><div className="notice danger">{genError ?? generationError}</div><div className="btn-row" style={{ marginTop: 8 }}>{isPaperRatePercent(percent) && percent > 0 && <button className="btn" disabled={busy} onClick={() => { setPercent(percent - 1); void generate(percent - 1); }}>降低 1% 重试</button>}<Link className="btn" to={`/c/${cid}/assessment/questions`}>去题库扩充</Link></div></Card>}
        {batches.isError && <Card title="已保存的组卷"><StateView kind="error" actions={<button className="btn" onClick={() => batches.refetch()}>重试</button>} /></Card>}
        {result && first && <Card title="生成结果" bodyClass="stack" meta={`${result.papers.length} 套 · 自动题量 ${first.questionCount} 题/套 · 实际重复率 ${Math.round(first.repeatRateActual * 100)}%`}>
          <Field label="已保存的组卷">
            <select className="select" value={result.id} onChange={(event) => {
              const next = new URLSearchParams(search);
              next.set('batch', event.target.value);
              setSearch(next);
            }}>
              {[result, ...(batches.data?.items.filter((item) => item.id !== result.id) ?? [])].map((item) => <option key={item.id} value={item.id}>{fmtDate(item.createdAt)} · {Math.round(item.papers[0].repeatRateActual * 100)}% · {item.id}</option>)}
            </select>
          </Field>
          {batches.data && batches.data.total > batches.data.pageSize && <Pagination page={batchPage} pageSize={batches.data.pageSize} total={batches.data.total} onPage={(page) => setPage('batchPage', page)} />}
          <div className="grid grid-4">
            <StatCard label="自动题量" value={first.questionCount} unit="题/套" />
            <StatCard label="共同题" value={first.sharedCount} unit="题" />
            <StatCard label="两套差异合计" value={result.pairwise[0]?.symmetricDiff ?? 0} unit="题" />
            <StatCard label="唯一题" value={result.uniqueQuestionCount} unit="题" />
          </div>
          <div className="grid grid-3">{result.papers?.map((p: any) => <div key={p.id} className="card card-pad" style={{ boxShadow: 'none' }}><div className="between"><b>{p.name}</b><span className="tag blue">第 {p.setNo} 套</span></div><div className="caption mono">{p.id}</div><div className="grid grid-3" style={{ marginTop: 8, gap: 6 }}><div><div className="caption">题量</div><b>{p.questionCount}</b></div><div><div className="caption">共同题</div><b>{p.sharedCount}</b></div><div><div className="caption">独有题</div><b>{p.questionCount - p.sharedCount}</b></div></div><Link className="btn btn-sm" style={{ marginTop: 8 }} to={paperDetailPath(p.id)}>查看试卷</Link></div>)}</div>
          <DataTable rows={result.pairwise ?? []} rowKey={(r: any) => r.pair.join('-')} columns={[
            { key: 'pair', title: '试卷对', render: (r: any) => r.pair.map((x: string) => x.replace(/-20261209$/, '')).join(' ↔ ') },
            { key: 'same', title: '共同题', kind: 'number' },
            { key: 'diff', title: '每套独有', kind: 'number' },
            { key: 'symmetricDiff', title: '两套差异合计', kind: 'number' },
            { key: 'rate', title: '实际重复率', kind: 'number', render: (r: any) => `${Math.round((r.same / first.questionCount) * 100)}%` }
          ]} />
        </Card>}
        <Card title="已有试卷" meta={`${list.data?.total ?? 0} 套`}>
          <DataTable rows={list.data?.items ?? []} rowKey={(r: any) => r.id} columns={[
            { key: 'id', title: '编号', render: (r: any) => <Link className="mono" to={paperDetailPath(r.id)}>{r.id}</Link> },
            { key: 'name', title: '名称' }, { key: 'questionCount', title: '题量', kind: 'number' },
            { key: 'repeatRateActual', title: '重复率', kind: 'number', render: (r: any) => `${(r.repeatRateActual * 100).toFixed(0)}%` },
            { key: 'createdAt', title: '生成时间', render: (r: any) => fmtDate(r.createdAt) }
          ]} />
          {list.data && list.data.total > list.data.pageSize && <Pagination page={paperPage} pageSize={list.data.pageSize} total={list.data.total} onPage={(page) => setPage('paperPage', page)} />}
        </Card>
      </div>
      <div className="stack"><Card title="考试发布"><p>选择已保存的试卷，可为本课程新增一场考试。</p><Link className="btn" to={`/c/${cid}/assessment/exams`}>新建考试或查看场次</Link></Card></div>
    </div>
  </div>;
}

export function PaperDetailPage() {
  const cid = useCid(); const { pid = '' } = useParams();
  const { pathname, search } = useLocation();
  const listPath = parentPage(pathname, false, search) ?? `/c/${cid}/assessment/papers`;
  const [previewId, setPreviewId] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['paper', cid, pid], queryFn: () => api.assessment.paper(cid, pid), refetchOnWindowFocus: 'always' });
  const { run, busy, error } = useAsyncAction();
  useEffect(() => { setPreviewId(null); }, [cid, pid]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <PageRequestError query={q} back={<Link className="btn" to={listPath}>返回组卷</Link>} />;
  const d = q.data;
  const items: (PaperItem & { question: (Question & { kpName?: string }) | null })[] = d.items ?? [];
  const preview = items.find((item) => item.questionId === previewId)?.question ?? undefined;
  const kpi = paperKpi(d);
  return <div>
    <PageHeader eyebrow="组卷与阅卷 · 试卷详情" title={d.name} id={pid} sub={`${d.questionCount} 题 · 请求重复率 ${(d.repeatRateRequested * 100).toFixed(0)}% · 实际 ${(d.repeatRateActual * 100).toFixed(0)}%`} actions={<Link className="btn" to={listPath}>返回组卷</Link>} />
    {error && <div className="notice danger" role="alert">{error}</div>}
    {d.paperLocked && <div className="notice">此试卷已用于考试，题目已锁定。可以用它新建独立的考试场次。</div>}
    <div className="btn-row" style={{ marginBottom: 12 }}>{d.questionCount > 0 && <Link className="btn btn-primary" to={`/c/${cid}/assessment/exams?paperId=${encodeURIComponent(pid)}`}>用此试卷新建考试</Link>}</div>
    <div className="grid grid-4" style={{ marginBottom: 6 }}><StatCard label="共同题" value={kpi.same} /><StatCard label="每套独有" value={kpi.diff} /><StatCard label="两套差异合计" value={kpi.symmetricDiff} /><StatCard label="题量" value={d.questionCount} /></div>
    <Card title="题目清单" meta="点击题号或题干查看选项与答案">
      <DataTable rows={items.map((item) => ({ ...item, id: item.questionId }))} columns={[
        { key: 'orderNo', title: '序号', kind: 'number' }, { key: 'questionId', title: '题号', render: (r) => r.question
          ? <button type="button" className="link-btn mono" aria-haspopup="dialog" onClick={() => setPreviewId(r.questionId)}>{questionNumber(r.questionId)}</button>
          : <span className="mono">{questionNumber(r.questionId)}</span> },
        { key: 'stem', title: '题干', render: (r) => r.question
          ? <button type="button" className="link-btn" style={{ textAlign: 'left' }} title={r.question.stem} aria-haspopup="dialog" onClick={() => setPreviewId(r.questionId)}>{r.question.stem.length > 70 ? `${r.question.stem.slice(0, 70)}…` : r.question.stem}</button>
          : '—' },
        { key: 'type', title: '题型', render: (r) => r.question ? questionTypeLabel(r.question.type) : '—' }, { key: 'kpId', title: '知识点', render: (r) => r.question?.kpName ?? '—' }, { key: 'answer', title: '答案', render: (r) => r.question?.answer },
        { key: 'replace', title: '换题', render: (r) => <button className="btn btn-sm" disabled={busy || d.paperLocked} onClick={async () => { await run(() => request('POST', `/courses/${cid}/papers/${pid}/replace-question`, { questionId: r.questionId }), '已替换为同类试题'); void q.refetch(); }}>换题</button> }
      ]} />
    </Card>
    <QuestionPreview question={preview} knowledgePoint={preview?.kpName ?? preview?.kpId} onClose={() => setPreviewId(null)} />
    <div style={{ marginTop: 12 }}><Card title="差异矩阵" meta="共同题与每套独有题"><DataTable rows={d.pairwise ?? []} rowKey={(r: any) => r.pair.join('-')} columns={[{ key: 'pair', title: '试卷对', render: (r: any) => r.pair.map((x: string) => x.replace(/-20261209$/, '')).join(' ↔ ') }, { key: 'same', title: '共同题', kind: 'number' }, { key: 'diff', title: '每套独有', kind: 'number' }, { key: 'symmetricDiff', title: '两套差异合计', kind: 'number' }]} /><div className="caption" style={{ marginTop: 8 }}>{d.diffDefinition}</div></Card></div>
  </div>;
}

export function GradingListPage() {
  const cid = useCid();
  const [params, setParams] = useSearchParams();
  const exam = params.get('exam') ?? '';
  const view = params.get('view') === 'question' ? 'question' : 'person';
  const questionId = params.get('q') ?? '';
  const page = Number(params.get('page')) || 1;
  const q = useQuery({ queryKey: ['sheets', cid, exam, view, questionId, page], queryFn: () => api.grading.sheets(cid, { exam, view, questionId, page }) });
  function filter(name: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value); else next.delete(name);
    if (name === 'exam') { next.delete('q'); next.delete('from'); }
    if (name !== 'page') next.delete('page');
    setParams(next);
  }
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <PageRequestError query={q} back={<Link className="btn" to={`/c/${cid}/assessment/grading`}>查看全部考试答卷</Link>} />;
  const { items: rows, selectedQuestion, exams, questions, total, pageSize } = q.data;
  const scopedFilter = <Field label="考试"><select className="select" value={exam} onChange={(event) => filter('exam', event.target.value)}>
    <option value="">{view === 'question' ? '请选择考试' : '全部考试'}</option>{exams.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
  </select></Field>;
  const detailLink = (sheetId: string, qid?: string) => {
    const next = new URLSearchParams(params);
    if (qid) next.set('q', qid);
    return `/c/${cid}/assessment/grading/${sheetId}${next.size ? '?' + next : ''}`;
  };
  const pagination = total > pageSize ? <Pagination page={q.data.page} pageSize={pageSize} total={total} onPage={(next) => filter('page', String(next))} /> : null;

  return <div>
    <PageHeader eyebrow="考核评价 · 阅卷" title="阅卷列表" actions={<PillTabs value={view} onChange={(value) => filter('view', value === 'person' ? '' : value)} items={[{ key: 'person', label: '按人' }, { key: 'question', label: '按题' }]} />} />
    {view === 'person' ? <Card title="按人阅卷" meta={`${total} 份答卷`}>
      <FilterBar>{scopedFilter}</FilterBar>
      <DataTable rows={rows} rowKey={(r) => r.id} columns={[
        { key: 'id', title: '答卷 ID', render: (r) => <Link className="mono" to={detailLink(r.id)}>{r.id}</Link> },
        { key: 'examName', title: '考试' },
        { key: 'studentName', title: '学生', render: (row) => <>{row.studentName}{row.sample && <span className="tag gray">样例答卷</span>}</> }, { key: 'studentId', title: '学号/ID' },
        { key: 'status', title: '状态', render: (r) => <StatusTag status={r.status} /> },
        { key: 'score', title: '分数', align: 'right', render: (r) => r.score ?? '—' },
        { key: 'annotations', title: '批注', align: 'right', render: (r) => r.annotations.length },
        { key: 'actions', title: '操作', render: (r) => <Link className="link-btn" to={detailLink(r.id)}>阅卷</Link> }
      ]} />
      {pagination}
    </Card> : <Card title="按题阅卷" meta={`${total} 份答卷`}>
      <FilterBar>{scopedFilter}<Field label="题目"><select className="select" value={selectedQuestion?.id ?? ''} onChange={(event) => filter('q', event.target.value)} disabled={!questions.length}>
        {!questions.length && <option value="">暂无题目</option>}
        {questions.map((question) => <option key={question.id} value={question.id}>{questionNumber(question.id)} · {question.stem.slice(0, 48)}</option>)}
      </select></Field></FilterBar>
      {selectedQuestion ? <>
        <div className="notice" style={{ marginBottom: 10 }}>{selectedQuestion.stem}<div className="caption">标准答案 {selectedQuestion.answer} · 单题满分 10</div></div>
        <DataTable rows={rows} rowKey={(r) => r.id} columns={[
          { key: 'examName', title: '考试' }, { key: 'studentName', title: '学生', render: (row) => <>{row.studentName}{row.sample && <span className="tag gray">样例答卷</span>}</> },
          { key: 'answer', title: '学生答案', render: (r) => <span>{r.answers.find((answer) => answer.questionId === selectedQuestion.id)?.answer || '未作答'}</span> },
          { key: 'score', title: '本题得分（0–10）', align: 'right', render: (r) => <QuestionScoreEditor cid={cid} sheetId={r.id} qid={selectedQuestion.id} initial={r.answers.find((answer) => answer.questionId === selectedQuestion.id)?.score ?? null} onSaved={() => q.refetch()} /> },
          { key: 'ann', title: '本题批注', render: (r) => <span className="caption">{r.annotations.filter((annotation) => annotation.questionId === selectedQuestion.id).map((annotation) => annotation.note).join('；') || '无'}</span> },
          { key: 'status', title: '状态', render: (r) => <StatusTag status={r.status} /> },
          { key: 'actions', title: '操作', render: (r) => <Link className="link-btn" to={detailLink(r.id, selectedQuestion.id)}>按题批注</Link> }
        ]} />
        {pagination}
      </> : <StateView kind="empty" title={exam ? '本场考试暂无可阅答卷' : '请选择考试后按题阅卷'} />}
    </Card>}
  </div>;
}

function QuestionScoreEditor({ cid, sheetId, qid, initial, onSaved }: { cid: string; sheetId: string; qid: string; initial: number | null; onSaved: () => void }) {
  const [value, setValue] = useState<number | ''>(initial ?? '');
  const { run, busy } = useAsyncAction();
  useEffect(() => { setValue(initial ?? ''); }, [initial, qid]);
  return <div className="row" style={{ justifyContent: 'flex-end', gap: 4 }}>
    <input className="input" style={{ width: 64 }} type="number" min={0} max={10} step={0.1} value={value} aria-label={`第 ${qid.replace(/^Q-/, '')} 题得分`} onChange={(e) => setValue(e.target.value === '' ? '' : Number(e.target.value))} />
    <button className="btn btn-sm" disabled={busy || value === '' || !Number.isFinite(value) || value < 0 || value > 10} onClick={async () => { const r = await run(() => api.grading.gradeQuestion(cid, sheetId, qid, Number(value)), '本题得分已保存'); if (r) onSaved(); }}>保存</button>
  </div>;
}

export function GradingSheetPage() {
  const cid = useCid(); const { sheetId = '' } = useParams(); const [sp] = useSearchParams();
  const { pathname, search } = useLocation();
  const q = useQuery({ queryKey: ['sheet', cid, sheetId], queryFn: () => api.grading.sheet(cid, sheetId) });
  const { run, busy, error } = useAsyncAction();
  const [comment, setComment] = useState('');
  const [ann, setAnn] = useState({ x: .2, y: .2, w: .2, h: .08, color: '#C62828', note: '' }); const [click, setClick] = useState<{ x: number; y: number } | null>(null);
  const [preferredQid, setSelectedQid] = useState(sp.get('q') ?? '');
  useEffect(() => { setComment(q.data?.comment ?? ''); }, [sheetId, q.data?.comment]);
  useEffect(() => { setSelectedQid(sp.get('q') ?? ''); setClick(null); setAnn((current) => ({ ...current, note: '' })); }, [sheetId, sp]);
  const backPath = parentPage(pathname, false, search) ?? `/c/${cid}/assessment/grading`;
  const back = <Link className="btn" to={backPath}>{backPath.split('?')[0].endsWith('/monitor') ? '返回考试监控' : '返回阅卷列表'}</Link>;
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <PageRequestError query={q} back={back} />;
  const d = q.data; const questions: any[] = d.questions ?? [];
  const selectedQid = questions.find((question) => question.questionId === preferredQid)?.questionId ?? questions[0]?.questionId;
  async function uploadImage(file: File) {
    const saved = await run(async () => {
      if (file.size > ANSWER_SHEET_IMAGE_LIMIT || !ANSWER_SHEET_IMAGE_ACCEPT.split(',').includes(file.type)) throw new Error(ANSWER_SHEET_IMAGE_HINT);
      const image = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('无法读取答卷图片'));
        reader.onerror = () => reject(new Error('无法读取答卷图片'));
        reader.readAsDataURL(file);
      });
      const preview = new Image();
      preview.src = image;
      await preview.decode().catch(() => { throw new Error('无法打开答卷图片，请检查文件后重试'); });
      return api.grading.saveImage(cid, sheetId, image);
    }, '答卷图片已保存');
    if (saved) { setClick(null); await q.refetch(); }
  }
  return <div>
    <PageHeader eyebrow="考核评价 · 单份阅卷" title={`${d.studentName} 的答卷`} id={sheetId} sub={`${d.status} · ${d.annotations.length} 条批注`} actions={back} />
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
        <Card title="答卷图片与批注" meta={d.image ? '点击图片标出批注位置' : undefined}>
          <Field label="上传答卷图片" hint={ANSWER_SHEET_IMAGE_HINT}><input className="input" type="file" accept={ANSWER_SHEET_IMAGE_ACCEPT} disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void uploadImage(file); }} /></Field>
          {d.image && <div className="annotation-stage" style={{ marginTop: 8 }} onClick={(e) => { const rect = e.currentTarget.getBoundingClientRect(); const x = Math.min(1 - ann.w, Math.max(0, (e.clientX - rect.left) / rect.width)); const y = Math.min(1 - ann.h, Math.max(0, (e.clientY - rect.top) / rect.height)); setClick({ x, y }); setAnn((a) => ({ ...a, x, y })); }}>
            <img src={d.image} alt={`${d.studentName} 答卷图像`} style={{ width: '100%', display: 'block' }} />
            {d.annotations.map((a: any) => <div key={a.id} className="annotation-box" style={{ left: `${a.x * 100}%`, top: `${a.y * 100}%`, width: `${a.w * 100}%`, height: `${a.h * 100}%`, borderColor: a.color }} title={a.note}><span style={{ background: a.color }}>{a.note}</span></div>)}
            {click && <div className="annotation-box" aria-hidden="true" style={{ left: `${click.x * 100}%`, top: `${click.y * 100}%`, width: `${ann.w * 100}%`, height: `${ann.h * 100}%`, borderStyle: 'dashed', borderColor: ann.color, pointerEvents: 'none' }} />}
          </div>}
          <form className="row" style={{ alignItems: 'flex-end', marginTop: 8 }} onSubmit={async (event) => {
            event.preventDefault();
            if (busy || !ann.note.trim() || !selectedQid || (d.image && !click)) return;
            const result = await run(() => api.grading.annotate(cid, sheetId, { ...ann, questionId: selectedQid }), '批注已保存');
            if (result) { setAnn((a) => ({ ...a, note: '' })); setClick(null); q.refetch(); }
          }}>
            <div style={{ flex: '1 1 12rem', minWidth: 0 }}>
              <Field label="批注备注">
                <input className="input" name="note" required maxLength={500} placeholder="如：补充证据来源" value={ann.note} onChange={(e) => setAnn((a) => ({ ...a, note: e.target.value }))} />
              </Field>
            </div>
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <div style={{ width: '4rem' }}>
                <Field label="批注颜色">
                  <input className="input" name="color" type="color" value={ann.color} onChange={(e) => setAnn((a) => ({ ...a, color: e.target.value }))} />
                </Field>
              </div>
              <button className="btn" type="submit" disabled={busy || !ann.note.trim() || !selectedQid || (d.image && !click)}>添加批注</button>
            </div>
          </form>
          {!selectedQid && <div className="caption" style={{ marginTop: 4 }}>请先在左侧选择题目，再添加批注。</div>}
        </Card>
        <Card title="批注记录" meta="按题绑定；可删除"><DataTable rows={d.annotations} rowKey={(a: any) => a.id} columns={[{ key: 'q', title: '题目', render: (a: any) => <span className="mono">{a.questionId ? `第 ${questions.findIndex((q: any) => q.questionId === a.questionId) + 1} 题` : '整卷'}</span> }, { key: 'note', title: '备注' }, { key: 'x', title: 'x', align: 'right', render: (a: any) => a.x.toFixed(2) }, { key: 'y', title: 'y', align: 'right', render: (a: any) => a.y.toFixed(2) }, { key: 'actions', title: '操作', render: (a: any) => <button className="link-btn danger" onClick={() => { if (window.confirm('删除这条批注？答卷和其他批注不受影响。')) run(() => api.grading.deleteAnnotation(cid, sheetId, a.id), '批注已删除').then(() => q.refetch()); }}>删除</button> }]} /></Card>
      </div>
      <div className="stack">
        <Card title="整卷结果" meta="各题评完后，按得分比例换算为百分制">
          <div className="rp-stat"><span>整卷分数（自动）</span><b>{d.score ?? '待评'}</b></div>
          <div className="rp-stat"><span>题级已评</span><b>{questions.filter((x: any) => x.score != null).length}/{questions.length}</b></div>
          <Field label="评语">
            <textarea className="textarea" name="comment" maxLength={2000} placeholder="如：答题要点齐全，建议补充法律依据" value={comment} onChange={(e) => setComment(e.target.value)} />
          </Field>
          <button className="btn" style={{ width: '100%', marginTop: 8 }} disabled={busy} onClick={() => run(() => api.grading.grade(cid, sheetId, { comment }), '评语已保存')}>保存评语</button>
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
