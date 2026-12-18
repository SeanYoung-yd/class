import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, InfoNote, StatCard, DataTable, Progress, StatusTag, Field, Sparkline, cx } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { formatTeachingTime } from '@/domain/clock';
import { businessValueLabel, enrollModeLabel, questionTypeLabel } from '@/data/labels';

export function StudentTasksPage() {
  const cid = useCid(); const user = useSession((s) => s.user);
  const sid = user?.studentId ?? 'STU-01';
  const [enrollMsg, setEnrollMsg] = useState('');
  const enrollment = useQuery({ queryKey: ['enrollments', cid, sid], queryFn: () => api.enrollment.list(cid) });
  const [campaignId, setCampaignId] = useState('');
  const [note, setNote] = useState('');
  const q = useQuery({ queryKey: ['learning-path', cid, sid], queryFn: () => api.rules.learningPath(cid, sid), enabled: !!user });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data;
  const visible = d.taskPoints;
  const completed = visible.filter((t: any) => !t.elective && t.progress?.status === 'completed').length;
  const mandatory = visible.filter((task: any) => !task.elective).length;
  const selectedCampaign = enrollment.data?.campaigns.find((item: any) => item.id === campaignId) ?? enrollment.data?.campaigns[0];
  const tierTasks = visible.filter((t: any) => t.inTier);
  const baseTasks = visible.filter((t: any) => !t.inTier);
  return <div>
    <PageHeader eyebrow="我的学习 · 任务" title="我的任务" sub={`${d.student.name} · ${d.tierLabel} · 本档可见 ${visible.length} 个任务点`} actions={<><Link className="btn" to={`/c/${cid}/student/grades`}>我的成绩</Link><Link className="btn" to={`/c/${cid}/student/practice`}>实践入口</Link></>} />
    <div className="grid grid-4" style={{ marginBottom: 14 }}>
      <StatCard label="综合成绩" value={d.student.overallScore} unit="分" accent />
      <StatCard label="必做任务完成" value={`${completed}/${mandatory}`} />
      <StatCard label="学习进度" value={mandatory ? Math.round(completed / mandatory * 100) : 0} unit="%" />
      <StatCard label="分层" value={d.tierLabel} note={`本档 ${tierTasks.length} 个任务点`} />
    </div>
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px', alignItems: 'start' }}>
      <div className="stack">
        <Card title={`本档分层任务 · ${d.tierLabel}`}>
          <div className="stack" style={{ gap: 6 }}>{tierTasks.map((tp: any) => <div key={tp.id} className="between" style={{ border: '1px solid #EDF1F5', borderRadius: 6, padding: '8px 10px' }}>
            <div><div className="mono caption">{tp.id} · {tp.typeLabel} · {tp.elective ? '选学' : '必做'}</div><b>{tp.name}</b></div>
            <div className="row">{tp.progress?.status === 'completed' ? <StatusTag status="completed" /> : tp.locked ? <StatusTag status="locked" /> : <StatusTag status={tp.progress?.status ?? 'not_started'} />}{!tp.locked && <Link className="link-btn" to={`/c/${cid}/design/competency/taskpoints/${tp.id}`}>学习</Link>}</div>
          </div>)}</div>
        </Card>
        {d.gates.map((g: any, i: number) => {
          const groupTps = baseTasks.filter((t: any) => t.groupId === g.groupId);
          const ownTotal = groupTps.filter((t: any) => !t.elective).length;
          const ownDone = groupTps.filter((t: any) => !t.elective && t.progress?.status === 'completed').length;
          return <Card key={g.groupId} title={`闯关分组 ${i + 1}`} meta={`本组完成 ${ownDone}/${ownTotal} · ${g.locked ? '已锁定' : '可学习'}`} actions={g.locked ? <StatusTag status="locked" /> : <span className="tag green">可学习</span>}>
            <Progress value={ownTotal ? (ownDone / ownTotal) * 100 : 100} tone={ownDone === ownTotal ? 'green' : 'blue'} />
            {g.locked && <div className="notice warn">完成前置任务点后自动解锁：<b>{g.notice}</b></div>}
            <div className="stack" style={{ gap: 6, marginTop: 8 }}>{groupTps.map((tp: any) => <div key={tp.id} className="between" style={{ border: '1px solid #EDF1F5', borderRadius: 6, padding: '7px 9px', opacity: tp.locked ? .72 : 1 }}>
              <div><div className="mono caption">{tp.id} · {tp.typeLabel} · {tp.elective ? '选学' : '必做'}</div><b>{tp.name}</b></div>
              <div className="row">{tp.progress?.status === 'completed' ? <StatusTag status="completed" /> : tp.locked ? <StatusTag status="locked" /> : <StatusTag status={tp.progress?.status ?? 'not_started'} />}{!tp.locked && <Link className="link-btn" to={`/c/${cid}/design/competency/taskpoints/${tp.id}`}>学习</Link>}</div>
            </div>)}</div>
          </Card>;
        })}
        <Card title="其他任务点" meta="未进入闯关分组的任务点"><DataTable rows={baseTasks.filter((t: any) => !t.groupId)} rowKey={(r: any) => r.id} columns={[{ key: 'id', title: '编号', render: (r: any) => <span className="mono">{r.id}</span> }, { key: 'name', title: '名称' }, { key: 'typeLabel', title: '类型' }, { key: 'status', title: '状态', render: (r: any) => <StatusTag status={r.progress?.status === 'completed' ? 'completed' : 'not_started'} /> }, { key: 'actions', title: '操作', render: (r: any) => <Link className="link-btn" to={`/c/${cid}/design/competency/taskpoints/${r.id}`}>学习</Link> }]} /></Card>
      </div>
      <div className="stack">
        <Card title="学习路径规则"><div className="rp-stat"><span>分层</span><b>{d.tierLabel}</b></div><div className="rp-stat"><span>本档任务</span><b>{d.tierTaskPointCount} 个</b></div><div className="rp-stat"><span>非分层任务</span><b>{d.baseTaskPointCount} 个</b></div><div className="caption" style={{ marginTop: 6 }}>闯关分组之间按完成条件解锁；组内顺序为学习引导，可回看。</div></Card>
        <Card title="任务报名">
          {selectedCampaign ? <div className="stack">
            <Field label="报名任务"><select className="select" value={selectedCampaign.id} onChange={(event) => { setCampaignId(event.target.value); setEnrollMsg(''); }}>
              {enrollment.data.campaigns.map((campaign: any) => <option key={campaign.id} value={campaign.id}>{campaign.taskName ?? campaign.taskId} · {enrollModeLabel(campaign.mode)}</option>)}
            </select></Field>
            {selectedCampaign.mode === 'info' && <Field label="报名说明"><textarea className="textarea" value={note} onChange={(event) => setNote(event.target.value)} /></Field>}
            {enrollment.data.enrollments.some((item: any) => item.campaignId === selectedCampaign.id)
              ? <StatusTag status={enrollment.data.enrollments.find((item: any) => item.campaignId === selectedCampaign.id)?.status ?? 'pending'} />
              : <button className="btn btn-primary" onClick={async () => {
                try { const result = await api.enrollment.join(cid, { campaignId: selectedCampaign.id, note }); setEnrollMsg(result.message); await enrollment.refetch(); }
                catch (err: any) { setEnrollMsg(err.message); }
              }}>提交报名</button>}
            {enrollMsg && <p role="status">{enrollMsg}</p>}
          </div> : <p className="caption">当前没有开放报名的任务。</p>}
        </Card>
        <Card title="当前预警">{d.student.overallScore < 60 ? <div className="notice warn">你的综合成绩低于预警阈值，主要薄弱项：{d.student.weakPoint}。请完成补学任务并查看通知。</div> : <div className="caption">暂无本人预警，请保持学习进度。</div>}<Link className="btn" style={{ marginTop: 8, width: '100%' }} to={`/c/${cid}/notifications`}>查看通知</Link></Card>
      </div>
    </div>
  </div>;
}

export function StudentGradesPage() {
  const cid = useCid(); const user = useSession((s) => s.user); const sid = user?.studentId ?? 'STU-01';
  const q = useQuery({ queryKey: ['student-profile', cid, sid], queryFn: () => api.analytics.student(cid, sid), enabled: !!user });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" title="无权访问" />;
  const d = q.data;
  return <div>
    <PageHeader eyebrow="我的学习 · 成绩" title="我的成绩" sub={`${d.student.name} · 综合成绩 ${d.student.overallScore} · 完成率 ${d.completionRate}% · 仅显示本人数据`} actions={<Link className="btn" to={`/c/${cid}/student/tasks`}>返回任务</Link>} />
    <div className="grid grid-4" style={{ marginBottom: 14 }}><StatCard label="综合成绩" value={d.student.overallScore} unit="分" accent /><StatCard label="完成率" value={d.completionRate} unit="%" /><StatCard label="分层" value={d.tier.label} note={`本档 ${d.tier.taskSet.length} 个任务点`} /><StatCard label="预警" value={d.warnings.length ? '有' : '无'} note={d.warnings[0]?.weakPoint ?? '无'} /></div>
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px', alignItems: 'start' }}>
      <div className="stack">
        <Card title="成绩记录趋势" meta={`共 ${d.scores.length} 条成绩记录`}>{d.trend.length ? <><Sparkline values={d.trend.map((t: any) => t.value)} /><div className="grid grid-5" style={{ marginTop: 8 }}>{d.trend.map((t: any) => <div key={t.label}><div className="caption">{t.label}</div><b>{t.value}</b></div>)}</div></> : <StateView kind="empty" title="暂无成绩记录" description="完成一次评分后这里会显示趋势。" />}<div className="caption" style={{ marginTop: 8 }}>趋势点与下方明细条数一致，均由同一份成绩记录生成。</div></Card>
        <Card title="成绩明细" meta={`${d.scores.length} 条`}>{d.scores.length ? <DataTable rows={d.scores} rowKey={(r: any) => r.id} columns={[{ key: 'taskPointId', title: '任务点', render: (r: any) => <span className="mono">{r.taskPointId}</span> }, { key: 'score', title: '得分', kind: 'number' }, { key: 'maxScore', title: '满分', kind: 'number' }, { key: 'gradedAt', title: '评分时间', render: (r: any) => fmtDate(r.gradedAt) }]} /> : <StateView kind="empty" title="暂无明细" description="完成课程任务后生成成绩记录。" />}</Card>
        <Card title="完成记录" meta="任务点 / 状态 / 更新时间">{d.progress.length ? <DataTable rows={d.progress.slice(0, 20)} rowKey={(r: any) => r.id} columns={[{ key: 'taskPointId', title: '任务点', render: (r: any) => <span className="mono">{r.taskPointId}</span> }, { key: 'name', title: '名称', render: (r: any) => r.taskPoint?.name ?? '—' }, { key: 'status', title: '状态', render: (r: any) => <StatusTag status={r.status === 'completed' ? 'completed' : 'in_progress'} /> }, { key: 'updatedAt', title: '更新时间', render: (r: any) => fmtDate(r.updatedAt) }]} /> : <StateView kind="empty" title="暂无完成记录" description="从“我的任务”开始学习。" actions={<Link className="btn" to={`/c/${cid}/student/tasks`}>去学习</Link>} />}</Card>
      </div>
      <div className="stack">
        <Card title="我的分层"><div className="rp-stat"><span>分层</span><b>{d.tier.label}</b></div><div className="rp-stat"><span>任务集合</span><b>{d.tier.taskSet.join(' / ') || '—'}</b></div><div className="caption" style={{ marginTop: 6 }}>两档分层互不重叠；保存后本页同步刷新。</div></Card>
        <Card title="本人预警与通知">{d.warnings.length ? d.warnings.map((w: any) => <div key={w.id} className="notice warn">{w.weakPoint} · {w.score} 分 · {businessValueLabel(w.status)}{w.notifiedAt && <div className="caption">下发 {fmtDate(w.notifiedAt)}</div>}</div>) : <div className="caption">无本人预警。</div>}<Link className="btn" style={{ marginTop: 8, width: '100%' }} to={`/c/${cid}/notifications`}>通知中心</Link></Card>
      </div>
    </div>
  </div>;
}

export function StudentExamPage() {
  const cid = useCid();
  const { eid = 'EXAM-001' } = useParams();
  const user = useSession((state) => state.user);
  const preview = user?.role !== 'student';
  const exam = useQuery({ queryKey: ['student-exam', cid, eid, user?.userId], queryFn: () => api.assessment.exam(cid, eid) });
  const activated = preview || !!exam.data?.started;
  const paper = useQuery({
    queryKey: ['student-exam-paper', cid, eid, user?.userId],
    queryFn: () => api.assessment.examPaper(cid, eid),
    enabled: activated
  });
  const { run, busy, error } = useAsyncAction();
  const [code, setCode] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [remaining, setRemaining] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const readonly = preview || submitted || !!paper.data?.submission || !!exam.data?.submitted;
  const duration = exam.data?.durationMin ?? 0;

  useEffect(() => {
    if (!activated || readonly || !duration) return;
    const key = `educourse.exam.start.${cid}.${eid}.${user?.userId}`;
    const saved = Number(sessionStorage.getItem(key)) || Date.now();
    sessionStorage.setItem(key, String(saved));
    const tick = () => setRemaining(Math.max(0, duration * 60 - Math.floor((Date.now() - saved) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    const onVisibility = () => {
      if (document.hidden) void api.assessment.addEvent(cid, eid, { type: '切屏', detail: '作答页面切到后台' }).catch(() => undefined);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisibility); };
  }, [activated, readonly, duration, cid, eid, user?.userId]);

  if (exam.isLoading || (activated && paper.isLoading)) return <Loading />;
  if (exam.isError || !exam.data || (activated && paper.isError)) return <StateView kind="error" title="暂时无法访问本场考试" actions={<Link className="btn" to={`/c/${cid}/student/exams`}>返回考试列表</Link>} />;
  const detail = exam.data;
  const items = paper.data?.items ?? [];
  const values = paper.data?.submission?.answers ?? answers;

  async function submit() {
    const saved = await run(() => api.assessment.submitExam(cid, eid, answers), '答卷已提交');
    if (saved) {
      setSubmitted(true);
      await paper.refetch();
    }
  }

  return <>
    <PageHeader title={detail.name} sub={`${detail.durationMin} 分钟 · 教学日历 ${formatTeachingTime(detail.teachingNow)}`} actions={<>
      <Link className="btn" to={`/c/${cid}/student/exams`}>返回考试列表</Link>
      {activated && !readonly && remaining !== null && <span className={cx('tag', remaining < 300 ? 'red' : 'blue')}>剩余 {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</span>}
    </>} />
    {error && <p className="notice danger" role="alert">{error}</p>}
    {!activated ? <Card title="开考校验">
      <form className="stack" onSubmit={async (event) => {
        event.preventDefault();
        const started = await run(() => api.assessment.start(cid, eid, { accessCode: code }), '已开始考试');
        if (started) {
          sessionStorage.removeItem(`educourse.exam.start.${cid}.${eid}.${user?.userId}`);
          await exam.refetch();
        }
      }}>
        <Field label="考试码" hint="请输入任课教师发放的考试码"><input className="input" inputMode="numeric" required value={code} onChange={(event) => setCode(event.target.value)} /></Field>
        <button className="btn btn-primary" type="submit" disabled={busy || !code.trim()}>开始考试</button>
      </form>
    </Card> : <Card title="试题" meta={`${items.length} 题`}>
      {readonly && <p className="notice success">{preview ? '教师预览' : paper.data?.submission?.score == null ? '已提交，等待批阅' : `已提交，得分 ${paper.data.submission.score}`}</p>}
      <div className="stack">{items.map((item: any) => {
        const chosen = String(values[item.questionId] ?? '').split(',').filter(Boolean);
        return <section key={item.questionId} className="exam-item">
          <div className="between"><b>{item.orderNo}. {item.stem}</b><span className="tag">{questionTypeLabel(item.type)}</span></div>
          {item.type === 'short_answer' ?
            <textarea className="textarea" aria-label={`第 ${item.orderNo} 题作答`} disabled={readonly || remaining === 0} value={values[item.questionId] ?? ''} onChange={(event) =>
              setAnswers((previous) => ({ ...previous, [item.questionId]: event.target.value }))} /> :
            <div className="stack" style={{ gap: 6 }}>{item.options.map((option: string, index: number) => {
              const letter = item.type === 'judge' ? option : String.fromCharCode(65 + index);
              return <label key={index} className="check"><input
                type={item.type === 'multiple' ? 'checkbox' : 'radio'} name={item.questionId}
                disabled={readonly || remaining === 0} checked={chosen.includes(letter)}
                onChange={() => setAnswers((previous) => ({
                  ...previous, [item.questionId]: item.type === 'multiple'
                    ? (chosen.includes(letter) ? chosen.filter((value) => value !== letter) : [...chosen, letter]).sort().join(',')
                    : letter
                }))}
              />{option}</label>;
            })}</div>}
        </section>;
      })}</div>
      {!readonly && <div className="form-actions"><span>已作答 {Object.values(answers).filter((value) => value.trim()).length}/{items.length}</span>
        <button className="btn btn-primary" disabled={busy} onClick={() => { if (window.confirm('确认提交答卷？提交后无法修改。')) void submit(); }}>提交答卷</button>
      </div>}
    </Card>}
  </>;
}

export function StudentPracticePage() {
  const cid = useCid();
  const q = useQuery({ queryKey: ['practice-list', cid], queryFn: () => api.practice.list(cid) });
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="我的学习 · 实践" title="实践空间入口" sub="进入本人实践场景；对话与评分记录仅本人可见。" />
    <div className="grid grid-2">{q.data?.map((s: any) => <Card key={s.id} title={s.topic} meta={`${s.template} · ${s.status === 'completed' ? '已完成' : '进行中'}`}>
      <div className="grid grid-3" style={{ gap: 8 }}><div><div className="caption">对话</div><b>{s.dialogCount}</b></div><div><div className="caption">布展</div><b>{s.layoutCount}</b></div><div><div className="caption">评分</div><b>{s.total ?? '—'}</b></div></div>
      <Link className="btn btn-primary" style={{ marginTop: 10 }} to={`/c/${cid}/teaching/practice/${s.id}`}>进入实践场景</Link>
    </Card>)}</div>
    <div style={{ marginTop: 12 }}><InfoNote>不显示他人对话与评分；规则评分结果需教师确认。</InfoNote></div>
  </div>;
}
