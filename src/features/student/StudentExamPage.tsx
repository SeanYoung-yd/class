import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { toMessage } from '@/api/errors';
import { parentPage } from '@/app/navigation';
import { useSession } from '@/app/session';
import { Card, Field, Loading, Modal, PageHeader, StateView, cx } from '@/components/ui';
import { questionTypeLabel } from '@/data/labels';
import { formatTeachingTime } from '@/domain/clock';
import { useAsyncAction, useCid } from '../common';
import { useExamDraft } from './useExamDraft';
import { useExamProctor } from './useExamProctor';
import './StudentExamPage.css';

type ExamQuestion = { orderNo: number; questionId: string; type: string; stem: string; options: string[] };
type Submission = { answers?: Record<string, string>; score: number | null; status: string; comment?: string };
type ExamPaper = {
  items: ExamQuestion[];
  draftAnswers?: Record<string, string>;
  submission?: Submission | null;
  remainingSeconds?: number | null;
  switchCount?: number;
};

const examPaperKey = (cid: string, eid: string, userId: string) => ['student-exam-paper', cid, eid, userId];

export function StudentExamPage() {
  const cid = useCid();
  const { eid = '' } = useParams();
  const { pathname, search } = useLocation();
  const user = useSession((state) => state.user);
  const preview = user?.role !== 'student';
  const backPath = parentPage(pathname, !preview, search) ?? `/c/${cid}/student/exams`;
  const backLabel = backPath.split('?')[0].endsWith('/monitor') ? '返回考试监控' : '返回考试列表';
  const exam = useQuery({
    queryKey: ['student-exam', cid, eid, user?.userId], queryFn: () => api.assessment.exam(cid, eid),
    refetchOnMount: 'always', refetchOnWindowFocus: true,
    refetchInterval: (query) => {
      const detail = query.state.data;
      return !preview && (detail?.status === '未开始' || (detail?.started && !detail.submitted)) ? 5000 : false;
    }
  });
  const activated = preview || !!exam.data?.started;
  const paper = useQuery({
    queryKey: examPaperKey(cid, eid, user?.userId ?? ''), queryFn: (): Promise<ExamPaper> => api.assessment.examPaper(cid, eid),
    enabled: activated, refetchOnMount: 'always'
  });
  const refreshCount = useCallback(() => { void exam.refetch(); }, [exam.refetch]);
  useEffect(() => {
    if (exam.data?.submitted && paper.data && !paper.data.submission) void paper.refetch();
  }, [exam.data?.submitted, paper.data?.submission, paper.refetch]);
  if (exam.isLoading || (activated && paper.isLoading)) return <Loading />;
  if (!exam.data || (activated && !paper.data)) {
    return <StateView kind="error" title="暂时无法访问本场考试" description={toMessage(exam.error ?? paper.error)} actions={<Link className="btn" to={backPath}>{backLabel}</Link>} />;
  }
  if (!activated || !paper.data) {
    return <ExamEntry key={`${cid}/${eid}`} name={exam.data.name} status={exam.data.status} duration={exam.data.durationMin}
      startAt={exam.data.startAt} endAt={exam.data.endAt} listPath={backPath} onStart={async (accessCode) => {
        await api.assessment.start(cid, eid, { accessCode });
        await exam.refetch();
      }} />;
  }
  const detailTime = exam.data.remainingSeconds;
  const paperTime = paper.data.remainingSeconds;
  const useExamClock = typeof detailTime === 'number' && (exam.dataUpdatedAt >= paper.dataUpdatedAt || typeof paperTime !== 'number');
  return <ExamAttempt key={`${cid}/${eid}/${user?.userId}`} cid={cid} eid={eid} userId={user?.userId ?? ''} name={exam.data.name} backPath={backPath} backLabel={backLabel} preview={preview}
    paper={paper.data} submitted={!!exam.data.submitted} switchCount={exam.data.switchCount ?? paper.data.switchCount ?? 0}
    remainingSeconds={(useExamClock ? detailTime : paperTime) ?? null} syncedAt={useExamClock ? exam.dataUpdatedAt : paper.dataUpdatedAt}
    refreshCount={refreshCount} refreshPaper={paper.refetch} />;
}

function ExamEntry({ name, status, duration, startAt, endAt, listPath, onStart }: {
  name: string; status: string; duration: number; startAt: string; endAt: string; listPath: string; onStart: (code: string) => Promise<void>;
}) {
  const { run, busy, error } = useAsyncAction();
  const [code, setCode] = useState('');
  const entryNotice = ({
    未开始: '考试尚未开始。', 未发布: '考试尚未发布。', 已结束: '考试已结束。'
  } as Record<string, string>)[status];
  return <>
    <PageHeader title={name} sub={`${formatTeachingTime(startAt)} 至 ${formatTeachingTime(endAt)} · 作答 ${duration} 分钟`} actions={<Link className="btn" to={listPath}>返回考试列表</Link>} />
    <Card title="开考校验">
      {entryNotice ? <p className="notice" role="status">{entryNotice}</p> : <form className="stack" onSubmit={(event) => {
        event.preventDefault();
        void run(async () => { await onStart(code.trim()); return true; }, '已开始考试');
      }}>
        <Field label="考试码" hint="请输入监考教师发放的 6 位考试码"><input className="input" inputMode="numeric" maxLength={6} required value={code} onChange={(event) => setCode(event.target.value)} /></Field>
        <p className="caption">开考后开始计时。切换标签页或离开作答窗口会记录为切屏。</p>
        {error && <p className="notice danger" role="alert">{error}</p>}
        <div><button className="btn btn-primary" type="submit" disabled={busy || !/^\d{6}$/.test(code.trim())}>开始考试</button></div>
      </form>}
    </Card>
  </>;
}

function ExamAttempt({ cid, eid, userId, name, backPath, backLabel, preview, paper, submitted, switchCount, remainingSeconds, syncedAt, refreshCount, refreshPaper }: {
  cid: string; eid: string; userId: string; name: string; backPath: string; backLabel: string; preview: boolean; paper: ExamPaper; submitted: boolean; switchCount: number;
  remainingSeconds: number | null; syncedAt: number; refreshCount: () => void; refreshPaper: () => Promise<{ data?: ExamPaper }>;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { run, busy, error } = useAsyncAction();
  const [now, setNow] = useState(() => Date.now());
  const [localSubmission, setLocalSubmission] = useState<Submission | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState('');
  const [expiryError, setExpiryError] = useState('');
  const area = useRef<HTMLDivElement | null>(null);
  const confirmedExpiry = useRef(false);
  const submission = paper.submission ?? localSubmission;
  const readonly = preview || submitted || !!submission;
  const seconds = remainingSeconds === null ? null : Math.max(0, Math.ceil((syncedAt + remainingSeconds * 1000 - now) / 1000));
  const timedOut = !readonly && seconds === 0;
  const writable = !readonly && !timedOut;
  const draft = useExamDraft(cid, eid, userId, paper.draftAnswers ?? {}, writable, seconds !== null && seconds <= 2);
  const proctor = useExamProctor(cid, eid, writable, refreshCount);
  const values = submission?.answers ?? (readonly && !preview ? {} : draft.answers);
  const answered = paper.items.filter((item) => !!values[item.questionId]?.trim()).length;

  useEffect(() => {
    if (readonly) return;
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(clock);
  }, [readonly]);

  useEffect(() => {
    if (submission) draft.clear();
  }, [draft.clear, submission]);

  const confirmExpiry = useCallback(async () => {
    setExpiryError('');
    try {
      const result = await refreshPaper();
      if (!result.data?.submission && (result.data?.remainingSeconds ?? 0) <= 0) setExpiryError('暂未取得交卷结果，请重试。');
    } catch (failure) { setExpiryError(toMessage(failure)); }
  }, [refreshPaper]);

  useEffect(() => {
    if (!timedOut) confirmedExpiry.current = false;
    else if (!confirmedExpiry.current) {
      confirmedExpiry.current = true;
      void confirmExpiry();
    }
  }, [timedOut, confirmExpiry]);

  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement === area.current);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  async function toggleFullscreen() {
    setFullscreenError('');
    try {
      if (document.fullscreenElement === area.current) await document.exitFullscreen();
      else if (area.current?.requestFullscreen) await area.current.requestFullscreen();
      else setFullscreenError('当前浏览器不支持独立全屏。');
    } catch { setFullscreenError('浏览器未能进入全屏，可以继续在当前窗口作答。'); }
  }

  async function submit() {
    const changes = draft.changes();
    const saved = await run(() => api.assessment.submitExam(cid, eid, changes), '答卷已提交');
    setConfirming(false);
    if (saved) {
      setLocalSubmission(saved);
      draft.clear();
      await refreshPaper();
    }
  }

  const draftLabel = { ready: '答卷将自动保存', pending: '有待保存的改动', saving: '正在保存草稿', saved: '草稿已保存', failed: '草稿尚未同步' }[draft.state];
  return <div className="exam-workspace" ref={area}>
    <PageHeader title={name} sub={preview ? '教师预览' : '考试作答'} actions={<>
      <Link className="btn" to={backPath} onClick={(event) => {
        if (!writable) return;
        event.preventDefault();
        void draft.flush().then((saved) => {
          if (!saved) return;
          queryClient.removeQueries({ queryKey: examPaperKey(cid, eid, userId), exact: true });
          navigate(backPath);
        });
      }}>{backLabel}</Link>
      {!readonly && <button type="button" className="btn" onClick={() => void toggleFullscreen()}>{fullscreen ? '退出全屏' : '进入全屏作答'}</button>}
      {!readonly && seconds !== null && <span className={cx('tag', seconds < 300 ? 'red' : 'blue')}>剩余 {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>}
    </>} />
    <div className="stack">
      {error && <p className="notice danger" role="alert">{error}</p>}
      {fullscreenError && <p className="notice warn" role="status">{fullscreenError}</p>}
      {submitted && !submission && <p className="notice" role="status">答卷已提交。<button className="link-btn" onClick={() => void refreshPaper()}>刷新答卷结果</button></p>}
      {submission && <p className="notice success" role="status">{submission.score === null ? '已提交，等待批阅' : `已提交，得分 ${submission.score} 分`}</p>}
      {submission?.comment && <Card title="教师评语"><p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{submission.comment}</p></Card>}
      {timedOut && <p className="notice warn" role="status">{expiryError || '作答时间已到，正在确认交卷。'} {expiryError && <button className="link-btn" onClick={() => void confirmExpiry()}>刷新交卷结果</button>}</p>}
      {writable && <Card title="考试监控" actions={proctor.cameraOn
        ? <button type="button" className="btn btn-sm" onClick={proctor.disableCamera}>关闭摄像头</button>
        : <button type="button" className="btn btn-sm" disabled={proctor.opening} onClick={() => void proctor.enableCamera()}>{proctor.opening ? '正在开启…' : '开启考试摄像头'}</button>}>
        <div className="exam-monitor-summary">
          <div><b>切屏 {switchCount} 次</b><p className="caption" role="status">{proctor.switchStatus || '切换标签页或离开作答窗口会记录为切屏。'}</p>
            <p className="caption" role="status">{proctor.captureStatus || '开启摄像头后，照片供本场考试的教师人工复核。'}</p></div>
          {proctor.cameraOn && <video className="exam-camera" ref={proctor.attachPreview} autoPlay playsInline muted onCanPlay={proctor.captureOpening} aria-label="考试摄像头预览" />}
        </div>
      </Card>}
      <Card title="试题" meta={`${paper.items.length} 题`}>
        {paper.items.length > 0 && <div className="exam-question-nav" role="group" aria-label="跳转到指定题目">
          {paper.items.map((item) => <button key={item.questionId} type="button" className={cx('btn btn-sm', values[item.questionId]?.trim() && 'btn-primary')}
            aria-label={`第 ${item.orderNo} 题${values[item.questionId]?.trim() ? '，已作答' : ''}`} onClick={() => document.getElementById(`exam-question-${item.orderNo}`)?.focus()}>{item.orderNo}</button>)}
        </div>}
        <div className="stack">{paper.items.map((item) => <Question item={item} value={values[item.questionId] ?? ''} disabled={!writable || busy}
          onChange={(value) => draft.change(item.questionId, value)} key={item.questionId} />)}</div>
        {writable && <div className="form-actions exam-form-actions">
          <div><b>已作答 {answered}/{paper.items.length}</b><div className="caption" role="status">{draft.error ? `${draftLabel}，${draft.error}` : draftLabel}</div></div>
          <div className="btn-row"><button type="button" className="btn" disabled={busy || draft.state === 'saving'} onClick={() => void draft.flush()}>保存草稿</button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => setConfirming(true)}>提交答卷</button></div>
        </div>}
      </Card>
    </div>
    <Modal open={confirming && writable} title="确认交卷" onClose={() => { if (!busy) setConfirming(false); }} footer={<>
      <button type="button" className="btn" disabled={busy} onClick={() => setConfirming(false)}>继续作答</button>
      <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void submit()}>{busy ? '正在提交…' : '确认提交'}</button>
    </>}>已作答 {answered}/{paper.items.length} 题。确认提交后答卷将锁定。</Modal>
  </div>;
}

function Question({ item, value, disabled, onChange }: { item: ExamQuestion; value: string; disabled: boolean; onChange: (value: string) => void }) {
  const chosen = value.split(',').filter(Boolean);
  return <section id={`exam-question-${item.orderNo}`} className="exam-item" tabIndex={-1} aria-labelledby={`exam-stem-${item.orderNo}`}>
    <div className="between"><b id={`exam-stem-${item.orderNo}`}>{item.orderNo}. {item.stem}</b><span className="tag">{questionTypeLabel(item.type)}</span></div>
    {item.type === 'short_answer'
      ? <textarea className="textarea" aria-label={`第 ${item.orderNo} 题作答`} maxLength={8000} disabled={disabled} value={value} onChange={(event) => onChange(event.target.value)} />
      : <div className="stack" style={{ gap: 6 }}>{item.options.map((option, index) => {
        const letter = item.type === 'judge' ? option : String.fromCharCode(65 + index);
        const checked = chosen.includes(letter);
        return <label key={letter} className="check"><input type={item.type === 'multiple' ? 'checkbox' : 'radio'} name={item.questionId} disabled={disabled} checked={checked}
          onChange={() => onChange(item.type === 'multiple' ? (checked ? chosen.filter((current) => current !== letter) : [...chosen, letter]).sort().join(',') : letter)} />{option}</label>;
      })}</div>}
  </section>;
}
