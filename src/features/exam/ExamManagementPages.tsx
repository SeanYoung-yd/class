import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '@/api/api';
import { CLASSROOM_ENTRY, parentPage } from '@/app/navigation';
import { Card, DataTable, Field, Loading, Modal, PageHeader, StateView, StatusTag } from '@/components/ui';
import { formatTeachingTime, TEACHING_NOW } from '@/domain/clock';
import type { Exam, ExamListItem, ExamRosterEntry, ExamSettings, Paper, ProctorEvent } from '@/types/domain';
import { fmtDate, useAsyncAction, useCid } from '../common';
import { useExamMutation } from './useExamMutation';

type MonitorEvent = Omit<ProctorEvent, 'image'> & { hasImage?: boolean };
type MonitorExam = Exam & { teachingNow: string; liveStatus?: string; editLocked?: boolean; roster: ExamRosterEntry[]; events: MonitorEvent[]; paper: Paper | null };
const reviewLabels = { pending: '待复核', confirmed: '已确认', flagged: '已标记异常' };

export function ExamManagementPage() {
  const cid = useCid();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const selectedPaperId = search.get('paperId') ?? '';
  const entry = search.get('entry') === 'classroom' ? CLASSROOM_ENTRY : '';
  const listPath = `/c/${cid}/assessment/exams`;
  const monitorPath = (id: string) => `${listPath}/${id}/monitor${entry ? `?${entry}` : ''}`;
  const exams = useQuery({ queryKey: ['exams', cid], queryFn: () => api.assessment.exams(cid) });
  const papers = useQuery({ queryKey: ['exam-paper-options', cid], queryFn: () => api.assessment.papers(cid, { pageSize: 100, usableOnly: true }) });
  const paperDetail = useQuery({ queryKey: ['paper', cid, selectedPaperId], queryFn: () => api.assessment.paper(cid, selectedPaperId), enabled: !!selectedPaperId });
  const { mutate, busy, error } = useExamMutation();
  if (exams.isLoading || papers.isLoading || paperDetail.isLoading) return <Loading />;
  if (!exams.data || !papers.data) return <StateView kind="error" />;
  const available = papers.data.items.filter((paper) => paper.questionCount);
  if (paperDetail.data?.questionCount && !available.some((paper) => paper.id === selectedPaperId)) available.unshift(paperDetail.data);
  const selectedPaper = available.find((paper) => paper.id === selectedPaperId);
  const now = exams.data.teachingNow ?? TEACHING_NOW;
  const suggestedSourceIp = exams.data.suggestedSourceIp;
  return <div>
    <PageHeader eyebrow="考核评价" title="考试管理" actions={<Link className="btn" to={`/c/${cid}/assessment/papers`}>组卷与试卷</Link>} />
    <div className="workspace-split">
      <Card title="课程考试" meta={`${exams.data.items.length} 场`}>
        <DataTable<ExamListItem> rows={exams.data.items} rowKey={(exam) => exam.id} empty="暂无考试" columns={[
          { key: 'name', title: '考试', render: (exam) => <Link className="link-btn" to={monitorPath(exam.id)}>{exam.name}</Link> },
          { key: 'status', title: '状态', render: (exam) => <StatusTag status={exam.status} /> },
          { key: 'startAt', title: '开考时间', render: (exam) => fmtDate(exam.startAt) },
          { key: 'durationMin', title: '答题时长', render: (exam) => `${exam.durationMin} 分钟` },
          { key: 'grading', title: '操作', render: (exam) => <Link className="link-btn" to={`/c/${cid}/assessment/grading?exam=${encodeURIComponent(exam.id)}${entry ? `&${entry}` : ''}`}>阅卷</Link> }
        ]} />
      </Card>
      <Card title="新建考试" meta="时间使用教学日历与北京时间">
        {selectedPaperId && !selectedPaper ? <StateView kind="error" title="所选试卷暂不可用" actions={<Link className="btn" to={`${listPath}${entry ? `?${entry}` : ''}`}>重新选择试卷</Link>} />
          : available.length ? <ExamForm key={`${cid}/${selectedPaperId}`} papers={available} busy={busy} error={error}
          initial={{ name: '', paperId: selectedPaper?.id ?? available[0].id, startAt: now, endAt: new Date(Date.parse(now) + 120 * 60_000).toISOString(), durationMin: 90, ipAllowlist: suggestedSourceIp ? [suggestedSourceIp] : [], published: false }}
          sourceIpSuggested={!!suggestedSourceIp}
          onSave={async (settings) => {
            const exam = await mutate(JSON.stringify([cid, settings]), (id) => api.assessment.createExam(cid, settings, id), settings.published ? '考试已发布' : '考试草稿已保存');
            if (exam) navigate(monitorPath(exam.id));
          }} /> : <StateView kind="empty" title="请先生成可用试卷" actions={<Link className="btn" to={`/c/${cid}/assessment/papers`}>去组卷</Link>} />}
      </Card>
    </div>
  </div>;
}

export function ExamMonitorPage() {
  const cid = useCid();
  const { eid = '' } = useParams();
  const { pathname, search } = useLocation();
  const listPath = parentPage(pathname, false, search) ?? `/c/${cid}/assessment/exams`;
  const entry = new URLSearchParams(search).get('entry') === 'classroom' ? `&${CLASSROOM_ENTRY}` : '';
  const exam = useQuery<MonitorExam>({ queryKey: ['exam', cid, eid], queryFn: () => api.assessment.exam(cid, eid), refetchInterval: 4000, refetchOnWindowFocus: 'always' });
  const papers = useQuery({ queryKey: ['exam-paper-options', cid], queryFn: () => api.assessment.papers(cid, { pageSize: 100, usableOnly: true }) });
  const { run, busy, error } = useAsyncAction();
  const [student, selectStudent] = useState('');
  const [type, selectType] = useState('');
  const [activePhoto, setActivePhoto] = useState('');
  const [simulationIp, setSimulationIp] = useState('127.0.0.1');
  const photo = useQuery({ queryKey: ['exam-event-image', cid, eid, activePhoto], queryFn: () => api.assessment.examEventImage(cid, eid, activePhoto), enabled: !!activePhoto, staleTime: Infinity });
  if (!exam.data && exam.isLoading) return <Loading />;
  if (!exam.data) return <StateView kind="error" actions={<Link className="btn" to={listPath}>返回考试管理</Link>} />;
  const data = exam.data;
  const events = data.events ?? [];
  const roster = data.roster ?? [];
  const filtered = events.filter((event) => (!student || event.studentId === student) && (!type || event.type === type));
  const selected = events.find((event) => event.id === activePhoto);
  const available = papers.data?.items.filter((paper) => paper.questionCount) ?? [];
  if (data.paper && !available.some((paper) => paper.id === data.paper?.id)) available.unshift(data.paper);
  const published = data.status !== '未发布';
  const timingLocked = data.editLocked ?? roster.some((entry) => entry.status !== '未开始');
  const settings: ExamSettings = { name: data.name, paperId: data.paperId, startAt: data.startAt, endAt: data.endAt, durationMin: data.durationMin, ipAllowlist: data.ipAllowlist, published };
  return <div>
    <PageHeader eyebrow="考核评价 · 考试监控" title={data.name} sub={`${fmtDate(data.startAt)} 至 ${fmtDate(data.endAt)} · ${data.liveStatus ?? data.status}`} actions={<>
      <Link className="btn" to={listPath}>考试管理</Link>
      <Link className="btn" to={`/c/${cid}/student/exams/${eid}?from=monitor${entry}`}>预览作答页</Link>
      <Link className="btn" to={`/c/${cid}/assessment/grading?exam=${encodeURIComponent(eid)}&from=monitor-list${entry}`}>阅卷</Link>
      {data.paper && <Link className="btn btn-primary" to={`/c/${cid}/assessment/exams?paperId=${encodeURIComponent(data.paperId)}${entry}`}>新建另一场考试</Link>}
    </>} />
    {exam.isError && <p className="notice warn" role="status">监控刷新失败，当前显示上次读取的记录。</p>}
    <div className="workspace-split">
      <div className="stack">
        <Card title="考生与答卷" meta={`${roster.length} 名考生`}>
          <DataTable rows={roster.map((entry) => ({ ...entry, id: entry.studentId }))} columns={[
            { key: 'studentId', title: '考生编号' }, { key: 'name', title: '姓名' }, { key: 'status', title: '状态' },
            { key: 'ip', title: '来源 IP' }, { key: 'switches', title: '切屏', kind: 'number' },
            { key: 'answer', title: '答卷', render: (student) => student.sheetId ? <Link className="link-btn" to={`/c/${cid}/assessment/grading/${student.sheetId}?exam=${encodeURIComponent(eid)}&from=monitor${entry}`}>阅卷</Link> : '待提交' }
          ]} />
        </Card>
        <Card title="监控记录" meta={`${filtered.length} 条`} actions={<button className="btn btn-sm" disabled={exam.isFetching} onClick={() => exam.refetch()}>刷新</button>}>
          <div className="row">
            <Field label="考生"><select className="select" value={student} onChange={(event) => selectStudent(event.target.value)}><option value="">全部考生</option>{roster.map((entry) => <option key={entry.studentId} value={entry.studentId}>{entry.name}</option>)}</select></Field>
            <Field label="事件类型"><select className="select" value={type} onChange={(event) => selectType(event.target.value)}><option value="">全部事件</option>{[...new Set(events.map((event) => event.type))].map((value) => <option key={value}>{value}</option>)}</select></Field>
          </div>
          <DataTable<MonitorEvent> rows={filtered} rowKey={(event) => event.id} empty="暂无监控记录" columns={[
            { key: 'at', title: '时间', render: (event) => fmtDate(event.at) },
            { key: 'studentId', title: '考生', render: (event) => roster.find((entry) => entry.studentId === event.studentId)?.name ?? event.studentId },
            { key: 'type', title: '事件' }, { key: 'detail', title: '详情' },
            { key: 'review', title: '抓拍复核', render: (event) => event.hasImage ? <button className="link-btn" onClick={() => setActivePhoto(event.id)}>{reviewLabels[event.reviewStatus ?? 'pending']}</button> : '—' }
          ]} />
        </Card>
      </div>
      <div className="stack">
        <Card title="考试设置" meta={timingLocked ? '试卷、考试时间、来源 IP 和发布状态已锁定' : '时间使用教学日历与北京时间'}>
          <ExamForm key={`${eid}/${JSON.stringify(settings)}`} papers={available} busy={busy} error={error} initial={settings} editing timingLocked={timingLocked}
            onSave={(next) => run(() => api.assessment.settings(cid, eid, next), next.published && !published ? '考试已发布' : published && !next.published ? '考试已撤回发布' : '考试设置已保存')} />
        </Card>
        <Card title="考试码">
          <Field label="当前考试码" hint={`有效至 ${fmtDate(data.codeExpiresAt)}`}><input className="input mono" value={data.accessCode} readOnly /></Field>
          <div className="btn-row" style={{ marginBlock: 10 }}><button className="btn" disabled={busy} onClick={() => run(() => api.assessment.settings(cid, eid, { regenerateCode: true }), '考试码已更新')}>重新生成</button></div>
          <Field label="校验来源 IP"><input className="input" value={simulationIp} onChange={(event) => setSimulationIp(event.target.value)} /></Field>
          <button className="btn" disabled={busy || !simulationIp.trim()} onClick={() => run(() => api.assessment.start(cid, eid, { ip: simulationIp.trim(), accessCode: data.accessCode, simulate: true }), '开考条件校验通过')}>校验开考条件</button>
        </Card>
      </div>
    </div>
    <Modal open={!!selected} title="考场抓拍复核" onClose={() => setActivePhoto('')} wide footer={<>
      <button className="btn" onClick={() => setActivePhoto('')}>关闭</button>
      {selected && photo.data && <>
        <button className="btn btn-danger" disabled={busy} onClick={() => run(() => api.assessment.reviewExamEvent(cid, eid, selected.id, 'flagged'), '该抓拍已标记异常')}>标记异常</button>
        <button className="btn btn-primary" disabled={busy} onClick={() => run(() => api.assessment.reviewExamEvent(cid, eid, selected.id, 'confirmed'), '该抓拍已人工确认')}>确认本人</button>
      </>}
    </>}>
      {photo.isLoading && <Loading />}
      {photo.isError && <StateView kind="error" title="抓拍照片暂不可用" />}
      {selected && photo.data && <div className="stack">
        <img src={photo.data.image} alt={`${selected.studentId} 的考场抓拍`} style={{ width: '100%', maxHeight: 450, objectFit: 'contain' }} />
        <p>{roster.find((entry) => entry.studentId === selected.studentId)?.name ?? selected.studentId} · {fmtDate(selected.at)} · {reviewLabels[selected.reviewStatus ?? 'pending']}</p>
      </div>}
    </Modal>
  </div>;
}

function ExamForm({ initial, papers, busy, error, onSave, timingLocked, editing, sourceIpSuggested }: {
  initial: ExamSettings; papers: Paper[]; busy: boolean; error: string | null;
  onSave: (settings: ExamSettings) => Promise<unknown>; timingLocked?: boolean; editing?: boolean; sourceIpSuggested?: boolean;
}) {
  const [initialSchedule] = useState(() => ({ startAt: initial.startAt, endAt: initial.endAt,
    start: formatTeachingTime(initial.startAt).replace(' ', 'T'), end: formatTeachingTime(initial.endAt).replace(' ', 'T') }));
  const { start: initialStart, end: initialEnd } = initialSchedule;
  const [name, setName] = useState(initial.name);
  const [paperId, setPaperId] = useState(initial.paperId);
  const [start, setStart] = useState(initialStart);
  const [end, setEnd] = useState(initialEnd);
  const [duration, setDuration] = useState(String(initial.durationMin));
  const [ips, setIps] = useState(initial.ipAllowlist.join('\n'));
  const saving = useRef(false);
  const startAt = timingLocked || start === initialStart ? initialSchedule.startAt : `${start}:00+08:00`;
  const endAt = timingLocked || end === initialEnd ? initialSchedule.endAt : `${end}:00+08:00`;
  const effectivePaperId = timingLocked ? initial.paperId : paperId;
  const durationMin = timingLocked ? initial.durationMin : Number(duration);
  const invalid = !name.trim() || !effectivePaperId || !Number.isInteger(durationMin) || durationMin < 1 || durationMin > 480 || !(Date.parse(startAt) < Date.parse(endAt));

  async function save(published: boolean) {
    if (saving.current || busy || invalid) return;
    saving.current = true;
    try {
      const ipAllowlist = timingLocked ? initial.ipAllowlist : ips.split(/[,，\s]+/).filter(Boolean);
      await onSave({ name: name.trim(), paperId: effectivePaperId, startAt, endAt, durationMin, ipAllowlist, published });
    } finally {
      saving.current = false;
    }
  }

  return <div className="stack">
    <Field label="考试名称"><input className="input" value={name} maxLength={100} disabled={busy} onChange={(event) => setName(event.target.value)} /></Field>
    <Field label="选用试卷" hint={editing ? undefined : '可改选其他可用试卷。'}><select className="select" value={effectivePaperId} disabled={busy || timingLocked} onChange={(event) => setPaperId(event.target.value)}>{papers.map((paper) => <option key={paper.id} value={paper.id}>{paper.name} · {paper.questionCount} 题 · {paper.id}</option>)}</select></Field>
    <Field label="开始时间"><input className="input" type="datetime-local" value={timingLocked ? initialStart : start} disabled={busy || timingLocked} onChange={(event) => setStart(event.target.value)} /></Field>
    <Field label="结束时间"><input className="input" type="datetime-local" value={timingLocked ? initialEnd : end} disabled={busy || timingLocked} onChange={(event) => setEnd(event.target.value)} /></Field>
    <Field label="答题时长（分钟）"><input className="input" type="number" min={1} max={480} value={timingLocked ? initial.durationMin : duration} disabled={busy || timingLocked} onChange={(event) => setDuration(event.target.value)} /></Field>
    <Field label="允许的来源 IP" hint={sourceIpSuggested ? '已填入当前来源 IP。请按考场网络修改，可填写 IPv4 或 CIDR，每项一行。留空允许所有来源。' : '填写 IPv4 或 CIDR，每项一行。留空允许所有来源。'}><textarea className="textarea" rows={2} value={timingLocked ? initial.ipAllowlist.join('\n') : ips} disabled={busy || timingLocked} onChange={(event) => setIps(event.target.value)} /></Field>
    {error && <div role="alert" className="notice danger">{error}</div>}
    <div className="btn-row">
      {!initial.published && <button className="btn" disabled={busy || invalid} onClick={() => save(false)}>保存草稿</button>}
      <button className="btn btn-primary" disabled={busy || invalid} onClick={() => save(true)}>{initial.published ? '保存设置' : '发布考试'}</button>
      {editing && initial.published && !timingLocked && <button className="btn" disabled={busy} onClick={() => save(false)}>撤回发布</button>}
    </div>
  </div>;
}
