import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, InfoNote, StatCard, DataTable, Progress, StatusTag, Field, Sparkline, cx } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { formatTeachingTime } from '@/domain/clock';
import { businessValueLabel } from '@/data/labels';

export function StudentTasksPage() {
  const cid = useCid(); const user = useSession((s) => s.user);
  const sid = user?.studentId ?? 'STU-01';
  const [enrollMsg, setEnrollMsg] = useState('');
  const q = useQuery({ queryKey: ['learning-path', cid, sid], queryFn: () => api.rules.learningPath(cid, sid), enabled: !!user });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data;
  const visible = d.taskPoints;
  const completed = visible.filter((t: any) => !t.elective && t.progress?.status === 'completed').length;
  const courseDone = Math.round((d.student.completionRate / 100) * 27);
  const tierTasks = visible.filter((t: any) => t.inTier);
  const baseTasks = visible.filter((t: any) => !t.inTier);
  return <div>
    <PageHeader eyebrow="我的学习 · 任务" title="我的任务" sub={`${d.student.name} · ${d.tierLabel} · 本档可见 ${visible.length} 个任务点`} actions={<><Link className="btn" to={`/c/${cid}/student/grades`}>我的成绩</Link><Link className="btn" to={`/c/${cid}/student/practice`}>实践入口</Link></>} />
    <div className="grid grid-4" style={{ marginBottom: 14 }}>
      <StatCard label="综合成绩" value={d.student.overallScore} unit="分" accent />
      <StatCard label="课程必做完成" value={`${courseDone}/27`} note="课程口径" />
      <StatCard label="本档可见完成" value={`${completed}/${visible.length}`} note="本档口径（21 个非分层 + 3 个本档任务）" />
      <StatCard label="分层" value={d.tierLabel} note={`本档 ${tierTasks.length} 个任务点`} />
    </div>
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px', alignItems: 'start' }}>
      <div className="stack">
        <Card title={`本档分层任务 · ${d.tierLabel}`} meta="只显示本人所属分层，另一档不下发">
          <div className="stack" style={{ gap: 6 }}>{tierTasks.map((tp: any) => <div key={tp.id} className="between" style={{ border: '1px solid #EDF1F5', borderRadius: 6, padding: '8px 10px' }}>
            <div><div className="mono caption">{tp.id} · {tp.typeLabel} · {tp.elective ? '选学' : '必做'}</div><b>{tp.name}</b></div>
            <div className="row">{tp.progress?.status === 'completed' ? <StatusTag status="completed" /> : tp.locked ? <StatusTag status="failed" label="未通过" /> : <StatusTag status="not_started" />}<Link className="link-btn" to={`/c/${cid}/design/competency/taskpoints/${tp.id}`}>学习</Link></div>
          </div>)}</div>
        </Card>
        {d.gates.map((g: any, i: number) => {
          const groupTps = baseTasks.filter((t: any) => t.groupId === g.groupId);
          const ownTotal = groupTps.filter((t: any) => !t.elective).length;
          const ownDone = groupTps.filter((t: any) => !t.elective && t.progress?.status === 'completed').length;
          return <Card key={g.groupId} title={`门禁组 ${i + 1}`} meta={`本组完成 ${ownDone}/${ownTotal} · ${g.locked ? '未通过' : '可学习'}`} actions={g.locked ? <span className="tag red">未通过</span> : <span className="tag green">可学习</span>}>
            <Progress value={ownTotal ? (ownDone / ownTotal) * 100 : 100} tone={ownDone === ownTotal ? 'green' : 'blue'} />
            {g.locked && <div className="notice warn">完成前置任务点后自动解锁：<b>{g.notice}</b></div>}
            <div className="stack" style={{ gap: 6, marginTop: 8 }}>{groupTps.map((tp: any) => <div key={tp.id} className="between" style={{ border: '1px solid #EDF1F5', borderRadius: 6, padding: '7px 9px', opacity: tp.locked ? .72 : 1 }}>
              <div><div className="mono caption">{tp.id} · {tp.typeLabel} · {tp.elective ? '选学' : '必做'}</div><b>{tp.name}</b></div>
              <div className="row">{tp.progress?.status === 'completed' ? <StatusTag status="completed" /> : tp.locked ? <StatusTag status="failed" label="未通过" /> : <StatusTag status="not_started" />}<Link className="link-btn" to={`/c/${cid}/design/competency/taskpoints/${tp.id}`}>学习</Link></div>
            </div>)}</div>
          </Card>;
        })}
        <Card title="其他任务点" meta="未进入门禁组的任务点"><DataTable rows={baseTasks.filter((t: any) => !t.groupId)} rowKey={(r: any) => r.id} columns={[{ key: 'id', title: '编号', render: (r: any) => <span className="mono">{r.id}</span> }, { key: 'name', title: '名称' }, { key: 'typeLabel', title: '类型' }, { key: 'status', title: '状态', render: (r: any) => <StatusTag status={r.progress?.status === 'completed' ? 'completed' : 'not_started'} /> }, { key: 'actions', title: '操作', render: (r: any) => <Link className="link-btn" to={`/c/${cid}/design/competency/taskpoints/${r.id}`}>学习</Link> }]} /></Card>
      </div>
      <div className="stack">
        <Card title="学习路径规则"><div className="rp-stat"><span>分层</span><b>{d.tierLabel}</b></div><div className="rp-stat"><span>本档任务</span><b>{d.tierTaskPointCount} 个</b></div><div className="rp-stat"><span>非分层任务</span><b>{d.baseTaskPointCount} 个</b></div><div className="caption" style={{ marginTop: 6 }}>门禁组之间按完成条件解锁；组内顺序为学习引导，可回看。</div></Card>
        <Card title="任务报名" meta="报名开放/审核/定向由教师设置">
          {enrollMsg ? <div className="notice success">{enrollMsg}</div> : <div className="caption">当前开放“现场保护与访问作业”报名，审核通过后可在任务中查看。</div>}
          <button className="btn btn-primary" style={{ marginTop: 8, width: '100%' }} onClick={async () => { try { const r = await api.enrollment.join(cid, { campaignId: 'ENR-001', note: '本人报名' }); setEnrollMsg(r.message); } catch (e: any) { setEnrollMsg(e?.message ?? '报名失败'); } }}>提交报名</button>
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
  const cid = useCid(); const { eid = 'EXAM-001' } = useParams();
  const exam = useQuery({ queryKey: ['student-exam', cid, eid], queryFn: () => api.assessment.exam(cid, eid) });
  const paper = useQuery({ queryKey: ['student-exam-paper', cid, eid], queryFn: () => api.assessment.examPaper(cid, eid) });
  const { run, busy } = useAsyncAction();
  const [ip, setIp] = useState('10.24.8.36'); const [code, setCode] = useState('384915'); const [started, setStarted] = useState(false); const [submitted, setSubmitted] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({}); const [remaining, setRemaining] = useState(90 * 60); const [msg, setMsg] = useState('');
  useEffect(() => { if (!started || submitted) return; const t = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000); return () => clearInterval(t); }, [started, submitted]);
  useEffect(() => { if (started && !submitted) { const on = () => { if (document.hidden) api.assessment.addEvent(cid, eid, { type: '切屏', detail: '页面隐藏（记录）' }).catch(() => {}); }; document.addEventListener('visibilitychange', on); return () => document.removeEventListener('visibilitychange', on); } }, [started, submitted, cid, eid]);
  if (exam.isLoading || paper.isLoading) return <Loading />;
  if (exam.isError || paper.isError || !exam.data || !paper.data) return <StateView kind="error" />;
  const e = exam.data; const p = paper.data;
  async function start() {
    setMsg('');
    try { await api.assessment.start(cid, eid, { ip, accessCode: code }); setStarted(true); setMsg(`校验通过，已按教学日历 ${formatTeachingTime(e.teachingNow)} 开始计时。`); }
    catch (err: any) { setMsg(`开考被拦截：${err.message}`); }
  }
  async function submit() { await run(() => api.assessment.addEvent(cid, eid, { type: '提交', detail: `已作答 ${Object.keys(answers).length}/${p.items.length} 题` }), '答卷已提交（只读）'); setSubmitted(true); }
  return <div>
    <PageHeader eyebrow="我的学习 · 考试作答" title={e.name} id={eid} sub={`${e.durationMin} 分钟 · ${p.items.length} 题 · IP 白名单 + 考试码；提交后只读`} actions={<>{started && !submitted && <span className={cx('tag', remaining < 300 ? 'red' : 'blue')}>剩余 {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</span>}</>} />
    {!started ? <Card title="开考校验">
      <div className="grid grid-3"><Field label="来源 IP"><select className="select" value={ip} onChange={(ev) => setIp(ev.target.value)}><option value="10.24.8.36">10.24.8.36（允许）</option><option value="203.0.113.9">203.0.113.9（非允许）</option></select></Field><Field label="考试码"><input className="input" value={code} onChange={(ev) => setCode(ev.target.value)} /></Field><div className="field"><span className="field-label">操作</span><button className="btn btn-primary" onClick={start}>校验并开始</button></div></div>
      {msg && <div className={cx('notice', msg.includes('拦截') ? 'danger' : 'success')} style={{ marginTop: 10 }} role="status">{msg}</div>}
      <div className="caption" style={{ marginTop: 8 }}>教学日历时间 {formatTeachingTime(e.teachingNow)}；考试窗口 {formatTeachingTime(e.startAt)}–{formatTeachingTime(e.endAt)}。允许 IP：{e.ipAllowlist.join('、')}。</div>
    </Card> : <>
      {msg && <div className="notice success" style={{ marginBottom: 12 }}>{msg}</div>}
      {submitted && <div className="notice success" style={{ marginBottom: 12 }}>答卷已提交，页面只读。重复提交不会产生重复记录。</div>}
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 300px', alignItems: 'start' }}>
        <Card title="试题" meta={`${p.items.length} 题 · 考试`}>
          <div className="stack">{p.items.map((it: any) => <div key={it.questionId} className="card card-pad" style={{ boxShadow: 'none' }}>
            <div className="between"><b>{it.orderNo}. {it.stem}</b><span className="tag">{it.type === 'single' ? '单选' : it.type === 'multiple' ? '多选' : it.type === 'judge' ? '判断' : '简答'}</span></div>
            {it.type === 'short_answer' ? <textarea className="textarea" style={{ marginTop: 6 }} disabled={submitted} value={answers[it.questionId] ?? ''} onChange={(e2) => setAnswers((a) => ({ ...a, [it.questionId]: e2.target.value }))} placeholder="请输入作答内容" /> : <div className="row" style={{ marginTop: 6 }}>{it.options.map((o: string, i: number) => <label key={i} className="check"><input type={it.type === 'multiple' ? 'checkbox' : 'radio'} name={it.questionId} disabled={submitted} checked={(answers[it.questionId] ?? '').includes(String.fromCharCode(65 + i))} onChange={() => setAnswers((a) => ({ ...a, [it.questionId]: String.fromCharCode(65 + i) }))} />{o}</label>)}</div>}
          </div>)}</div>
          <div className="form-actions" style={{ marginTop: 12 }}><span className="caption">已作答 {Object.keys(answers).length}/{p.items.length}</span><button className="btn btn-primary" disabled={busy || submitted} onClick={() => { if (window.confirm('确认提交？提交后只读。')) submit(); }}>{submitted ? '已提交' : '提交答卷'}</button></div>
        </Card>
        <div className="stack"><Card title="考试信息"><div className="rp-stat"><span>开始</span><b>{formatTeachingTime(e.startAt)}</b></div><div className="rp-stat"><span>结束</span><b>{formatTeachingTime(e.endAt)}</b></div><div className="rp-stat"><span>切屏记录</span><b>{e.events?.filter((ev: any) => ev.type === '切屏').length ?? 0}</b></div><div className="rp-stat"><span>状态</span><b>{submitted ? '已提交' : '进行中'}</b></div></Card><Card title="考试提示"><InfoNote tone="warn">切屏与页面隐藏会记录监控事件；考试码有效期与 IP 由教师配置。</InfoNote></Card></div>
      </div>
    </>}
  </div>;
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
