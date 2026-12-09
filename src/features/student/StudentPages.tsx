import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, DemoBadge, InfoNote, StatCard, DataTable, Progress, StatusTag, Field, Sparkline, PillTabs, cx, NonDemoTag } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';

export function StudentTasksPage() {
  const cid = useCid(); const user = useSession((s) => s.user);
  const sid = user?.studentId ?? 'STU-01';
  const q = useQuery({ queryKey: ['learning-path', cid, sid], queryFn: () => api.rules.learningPath(cid, sid), enabled: !!user });
  const { run, busy } = useAsyncAction();
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data; const mandatory = d.taskPoints.filter((t: any) => !t.elective); const completed = mandatory.filter((t: any) => t.progress?.status === 'completed').length;
  return <div>
    <PageHeader eyebrow="学生端 · 学习" title="我的任务" sub={`${d.student.name} · 分层 ${d.tier.name} · 必做完成 ${completed}/${mandatory.length} · 选学不计入分母`} actions={<><DemoBadge type="学生演示账号" /><Link className="btn" to={`/c/${cid}/student/grades`}>我的成绩</Link><Link className="btn" to={`/c/${cid}/student/practice`}>实践入口</Link></>} />
    <div className="grid grid-4" style={{ marginBottom: 14 }}><StatCard label="综合成绩" value={d.student.overallScore} unit="分" accent /><StatCard label="完成率" value={Math.round((completed / Math.max(1, mandatory.length)) * 1000) / 10} unit="%" /><StatCard label="分层" value={d.tier.tierId === 'TIER-HIGH' ? '高分' : d.tier.tierId === 'TIER-LOW' ? '低分' : '未匹配'} note={d.tier.name} /><StatCard label="预警" value={d.student.overallScore < 60 ? '有' : '无'} note={d.student.weakPoint} /></div>
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px', alignItems: 'start' }}>
      <div className="stack">
        {d.gates.map((g: any, i: number) => {
          const groupTps = d.taskPoints.filter((t: any) => t.groupId === g.groupId);
          const ownTotal = groupTps.filter((t: any) => !t.elective).length;
          const ownDone = groupTps.filter((t: any) => !t.elective && t.progress?.status === 'completed').length;
          return <Card key={g.groupId} title={`第 ${i + 1} 组 · ${['现场勘查', '侦查措施', '讯问证据'][i] ?? ''}`} meta={`${g.groupId} · 本组完成 ${ownDone}/${ownTotal} · ${g.locked ? '锁定' : '已解锁'}`} actions={<span className={cx('tag', g.locked ? 'red' : 'green')}>{g.locked ? '锁定' : '可学习'}</span>}>
            <Progress value={ownTotal ? (ownDone / ownTotal) * 100 : 100} tone={ownDone === ownTotal ? 'green' : 'blue'} />
            {g.locked && <div className="notice warn">锁定条件：<b>{g.notice}</b>；完成前置任务点后自动解锁（403 TASKPOINT_LOCKED）。</div>}
            <div className="stack" style={{ gap: 6, marginTop: 8 }}>{groupTps.map((tp: any) => <div key={tp.id} className="between" style={{ border: '1px solid #EDF1F5', borderRadius: 6, padding: '7px 9px', opacity: tp.locked ? .7 : 1 }}>
              <div><div className="mono caption">{tp.id} · {tp.type} · {tp.elective ? '选学' : '必做'}</div><b style={{ fontSize: 12.5 }}>{tp.name}</b></div>
              <div className="row">{tp.progress?.status === 'completed' ? <span className="tag green">已完成</span> : tp.locked ? <span className="tag red">锁定</span> : <span className="tag">未开始</span>}<Link className="link-btn" to={`/c/${cid}/design/competency/taskpoints/${tp.id}`}>学习</Link></div>
            </div>)}</div>
          </Card>;
        })}
        <Card title="其他任务点" meta="未进入门禁组的任务点；按顺序引导，可回看"><DataTable rows={d.taskPoints.filter((t: any) => !t.groupId)} rowKey={(r: any) => r.id} columns={[{ key: 'id', title: 'ID', render: (r: any) => <span className="mono">{r.id}</span> }, { key: 'name', title: '名称' }, { key: 'type', title: '类型' }, { key: 'status', title: '状态', render: (r: any) => r.progress?.status === 'completed' ? <span className="tag green">已完成</span> : <span className="tag">未开始</span> }, { key: 'actions', title: '操作', render: (r: any) => <Link className="link-btn" to={`/c/${cid}/design/competency/taskpoints/${r.id}`}>学习</Link> }]} /></Card>
      </div>
      <div className="stack">
        <Card title="学习路径规则"><div className="rp-stat"><span>分层</span><b>{d.tier.name}</b></div><div className="rp-stat"><span>任务集合</span><b>{d.tier.taskSet.join(', ') || '基础集合'}</b></div><div className="rp-stat"><span>选学</span><b>不计入分母</b></div><div className="caption" style={{ marginTop: 6 }}>组间门禁强制；组内顺序为引导，保留回看；正在学习不强制跳转。</div></Card>
        <Card title="当前预警">{d.student.overallScore < 60 ? <div className="notice warn">你的综合成绩低于预警阈值，主要薄弱项：{d.student.weakPoint}。请完成补学任务并查看通知。</div> : <div className="caption">无本人预警。保持学习进度。</div>}<Link className="btn" style={{ marginTop: 8, width: '100%' }} to={`/c/${cid}/notifications`}>查看通知</Link></Card>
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
    <PageHeader eyebrow="学生端 · 个人成绩与进度" title="我的成绩与进度" sub={`${d.student.name} · 综合成绩 ${d.student.overallScore} · 完成率 ${d.completionRate}% · 仅显示本人数据`} actions={<><DemoBadge type="学生本人数据" /><Link className="btn" to={`/c/${cid}/student/tasks`}>返回任务</Link></>} />
    <div className="grid grid-4" style={{ marginBottom: 14 }}><StatCard label="综合成绩" value={d.student.overallScore} unit="分" accent /><StatCard label="完成率" value={d.completionRate} unit="%" /><StatCard label="分层" value={d.tier.tierId === 'TIER-HIGH' ? '高分' : d.tier.tierId === 'TIER-LOW' ? '低分' : '基础'} note={d.tier.taskSet.join(', ')} /><StatCard label="预警" value={d.warnings.length ? '有' : '无'} note={d.warnings[0]?.weakPoint ?? '无'} /></div>
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px', alignItems: 'start' }}>
      <div className="stack">
        <Card title="成绩趋势"><Sparkline values={d.trend.map((t: any) => t.value)} /><div className="grid grid-5" style={{ marginTop: 8 }}>{d.trend.map((t: any) => <div key={t.label}><div className="caption">{t.label}</div><b>{t.value}</b></div>)}</div></Card>
        <Card title="成绩明细" meta={`${d.scores.length} 条`}><DataTable rows={d.scores} rowKey={(r: any) => r.id} columns={[{ key: 'taskPointId', title: '任务点', render: (r: any) => <span className="mono">{r.taskPointId}</span> }, { key: 'score', title: '得分', align: 'right' }, { key: 'maxScore', title: '满分', align: 'right' }, { key: 'gradedAt', title: '评分时间', render: (r: any) => fmtDate(r.gradedAt) }]} /><div className="caption" style={{ marginTop: 6 }}>成绩由完成记录生成；看板与档案同源。</div></Card>
        <Card title="完成记录" meta="任务点/状态/更新时间"><DataTable rows={d.progress.slice(0, 20)} rowKey={(r: any) => r.id} columns={[{ key: 'taskPointId', title: '任务点', render: (r: any) => <span className="mono">{r.taskPointId}</span> }, { key: 'name', title: '名称', render: (r: any) => r.taskPoint?.name ?? '—' }, { key: 'status', title: '状态', render: (r: any) => <StatusTag status={r.status === 'completed' ? '已完成' : '进行中'} /> }, { key: 'updatedAt', title: '更新时间', render: (r: any) => fmtDate(r.updatedAt) }]} /></Card>
      </div>
      <div className="stack">
        <Card title="我的分层"><div className="rp-stat"><span>分层</span><b>{d.tier.name}</b></div><div className="rp-stat"><span>任务集合</span><b>{d.tier.taskSet.join(', ') || '基础集合'}</b></div><div className="caption" style={{ marginTop: 6 }}>60 分归高分区间；保存后即时生效。</div></Card>
        <Card title="本人预警与通知">{d.warnings.length ? d.warnings.map((w: any) => <div key={w.id} className="notice warn">{w.weakPoint} · {w.score} 分 · {w.status}{w.notifiedAt && <div className="caption">下发 {fmtDate(w.notifiedAt)}</div>}</div>) : <div className="caption">无本人预警。</div>}<Link className="btn" style={{ marginTop: 8, width: '100%' }} to={`/c/${cid}/notifications`}>通知中心</Link></Card>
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
  const [answers, setAnswers] = useState<Record<string, string>>({}); const [remaining, setRemaining] = useState(90 * 60); const [msg, setMsg] = useState(''); const realNow = useMemo(() => new Date().toISOString(), []); const [clock, setClock] = useState(realNow);
  useEffect(() => { if (!started || submitted) return; const t = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000); return () => clearInterval(t); }, [started, submitted]);
  useEffect(() => { if (started && !submitted) { const on = () => { if (document.hidden) api.assessment.addEvent(cid, eid, { type: '切屏', detail: '页面隐藏（演示记录）' }).catch(() => {}); }; document.addEventListener('visibilitychange', on); return () => document.removeEventListener('visibilitychange', on); } }, [started, submitted, cid, eid]);
  if (exam.isLoading || paper.isLoading) return <Loading />;
  if (exam.isError || paper.isError || !exam.data || !paper.data) return <StateView kind="error" />;
  const e = exam.data; const p = paper.data;
  async function start() {
    setMsg('');
    try { await api.assessment.start(cid, eid, { ip, accessCode: code, now: clock || realNow }); setStarted(true); setMsg(`IP、考试码与考试时间窗校验通过（演示时钟 ${clockLabel(clock || realNow)}），开始计时。`); }
    catch (err: any) { setMsg(`开考被拦截：${err.message}`); }
  }
  async function submit() { await run(() => api.assessment.addEvent(cid, eid, { type: '提交', detail: `已作答 ${Object.keys(answers).length}/${p.items.length} 题` }), '答卷已提交（只读）'); setSubmitted(true); }
  return <div>
    <PageHeader eyebrow="学生端 · 考试作答" title={e.name} id={eid} sub={`${e.durationMin} 分钟 · ${p.items.length} 题 · IP 白名单 + 考试码；提交后只读，重复提交幂等`} actions={<><DemoBadge type="演示考试" />{started && !submitted && <span className={cx('tag', remaining < 300 ? 'red' : 'blue')}>剩余 {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</span>}</>} />
    {!started ? <Card title="开考校验">
      <div className="grid grid-4"><Field label="来源 IP"><select className="select" value={ip} onChange={(ev) => setIp(ev.target.value)}><option value="10.24.8.36">10.24.8.36（允许）</option><option value="203.0.113.9">203.0.113.9（非允许）</option></select></Field><Field label="考试码"><input className="input" value={code} onChange={(ev) => setCode(ev.target.value)} /></Field><Field label="演示时钟" hint="默认真实时间；切 08:30 演示有效，10:25/11:33 演示结束/过期"><select className="select" value={clock} onChange={(ev) => setClock(ev.target.value)}><option value={realNow}>当前真实时间 {clockLabel(realNow)}（默认）</option><option value={e.demoNow}>演示时钟 {clockLabel(e.demoNow)}（进行中）</option><option value={new Date(new Date(e.demoNow).getTime() + 115 * 60000).toISOString()}>10:25（考试已结束）</option><option value={new Date(new Date(e.demoNow).getTime() + 183 * 60000).toISOString()}>11:33（考试码已过期）</option></select></Field><div className="field"><span className="field-label">操作</span><button className="btn btn-primary" onClick={start}>校验并开始</button></div></div>
      {msg && <div className={cx('notice', msg.includes('拦截') ? 'danger' : 'success')} style={{ marginTop: 10 }}>{msg}</div>}
      <div className="caption" style={{ marginTop: 8 }}>非指定 IP 被拦截；默认按真实时间校验，过期/未开始/已结束均给出明确提示。需要演示有效开考时选择“演示时钟 08:30”。允许范围 {e.ipAllowlist.join(', ')}。考试窗口 {clockLabel(e.startAt)}–{clockLabel(e.endAt)}，考试码至 {clockLabel(e.codeExpiresAt)}。</div>
    </Card> : <>
      {msg && <div className="notice success" style={{ marginBottom: 12 }}>{msg}</div>}
      {submitted && <div className="notice success" style={{ marginBottom: 12 }}>答卷已提交，页面只读。重复提交不会产生重复记录。</div>}
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 300px', alignItems: 'start' }}>
        <Card title="试题" meta={`${p.items.length} 题 · 演示考试`}>
          <div className="stack">{p.items.map((it: any) => <div key={it.questionId} className="card card-pad" style={{ boxShadow: 'none' }}>
            <div className="between"><b style={{ fontSize: 13 }}>{it.orderNo}. {it.stem}</b><span className="tag">{it.type === 'single' ? '单选' : it.type === 'multiple' ? '多选' : '判断'}</span></div>
            <div className="row" style={{ marginTop: 6 }}>{it.options.map((o: string, i: number) => <label key={i} className="check"><input type={it.type === 'multiple' ? 'checkbox' : 'radio'} name={it.questionId} disabled={submitted} checked={(answers[it.questionId] ?? '').includes(String.fromCharCode(65 + i))} onChange={() => setAnswers((a) => ({ ...a, [it.questionId]: String.fromCharCode(65 + i) }))} />{o}</label>)}</div>
          </div>)}</div>
          <div className="form-actions" style={{ marginTop: 12 }}><span className="caption">已作答 {Object.keys(answers).length}/{p.items.length}</span><button className="btn btn-primary" disabled={busy || submitted} onClick={() => { if (confirm('确认提交？提交后只读。')) submit(); }}>{submitted ? '已提交' : '提交答卷'}</button></div>
        </Card>
        <div className="stack"><Card title="考试信息"><div className="rp-stat"><span>开始</span><b>{fmtDate(e.startAt)}</b></div><div className="rp-stat"><span>结束</span><b>{fmtDate(e.endAt)}</b></div><div className="rp-stat"><span>切屏记录</span><b>{e.events?.filter((ev: any) => ev.type === '切屏').length ?? 0}</b></div><div className="rp-stat"><span>状态</span><b>{submitted ? '已提交' : '进行中'}</b></div></Card><Card title="警示"><InfoNote tone="warn">切屏/页面隐藏会记录监控事件；抓拍与识别为演示数据。考试码有效期与 IP 由教师配置。</InfoNote></Card></div>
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
    <PageHeader eyebrow="学生端 · 实践入口" title="实践空间入口" sub="进入本人实践场景；对话/评分记录仅本人可见；语音失败可转文字。" actions={<DemoBadge type="演示场景" />} />
    <div className="grid grid-2">{q.data?.map((s: any) => <Card key={s.id} title={s.topic} meta={`${s.template} · ${s.status === 'completed' ? '已完成' : '进行中'}`}>
      <div className="grid grid-3" style={{ gap: 8 }}><div><div className="caption">对话</div><b>{s.dialogCount}</b></div><div><div className="caption">布展</div><b>{s.layoutCount}</b></div><div><div className="caption">评分</div><b>{s.total ?? '—'}</b></div></div>
      <Link className="btn btn-primary" style={{ marginTop: 10 }} to={`/c/${cid}/teaching/practice/${s.id}`}>进入实践场景</Link>
    </Card>)}</div>
    <div style={{ marginTop: 12 }}><InfoNote>不显示他人对话/评分；实践场景为演示生成/预置模板，评分不构成真实考核结论。</InfoNote></div>
  </div>;
}

function clockLabel(iso?: string) {
  if (!iso) return '—';
  try { return new Date(iso).toLocaleTimeString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false, hour: '2-digit', minute: '2-digit' }); } catch { return iso; }
}
