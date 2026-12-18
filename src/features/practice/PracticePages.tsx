import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, AiBadge, ReviewBadge, InfoNote, Field, Modal, Tabs, Progress, StatCard, DataTable, cx } from '@/components/ui';
import { useAsyncAction, useCid } from '../common';
import { PracticeScene } from '@/renderers/three/Scenes';
import { PRACTICE_TASK_TYPE_LABEL, keyOfLabel, practiceTaskTypeLabel } from '@/data/labels';

export function PracticeListPage() {
  const cid = useCid(); const user = useSession((s) => s.user); const isStudent = user?.role === 'student';
  const q = useQuery({ queryKey: ['practice-list', cid], queryFn: () => api.practice.list(cid) });
  const { run, busy } = useAsyncAction();
  const [open, setOpen] = useState(false); const [topic, setTopic] = useState('入室盗窃案现场处置'); const [template, setTemplate] = useState('现场处置综合实训');
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="教学运行 · AI 实践空间" title="AI 实践空间" sub="三维场景漫游、角色对话、四维评分、可视化布展与互动任务。" actions={<>{!isStudent && <button className="btn btn-primary" onClick={() => setOpen(true)}>新建实践场景</button>}</>} />
    <div className="grid grid-3">{q.data?.map((s: any) => <Card key={s.id} title={s.topic} meta={`${s.id} · ${s.template}`} actions={<span className={cx('tag', s.status === 'completed' ? 'green' : 'blue')}>{s.status === 'completed' ? '已完成' : '进行中'}</span>}>
      <div className="grid grid-2" style={{ gap: 8 }}><div><div className="caption">对话轮次</div><b>{s.dialogCount}</b></div><div><div className="caption">布展项</div><b>{s.layoutCount}/60</b></div><div><div className="caption">评分</div><b>{s.total != null ? `${s.total}/100` : '未评分'}</b></div><div><div className="caption">素材库</div><b>520</b></div></div>
      <div className="btn-row" style={{ marginTop: 12 }}><Link className="btn btn-primary" to={`/c/${cid}/teaching/practice/${s.id}`}>进入场景</Link><Link className="btn" to={`/c/${cid}/student/practice`}>学生入口</Link></div>
    </Card>)}</div>
    <div style={{ marginTop: 14 }}><InfoNote>三维场景加载失败时仍可使用对话、评分与布展；规则评分结果需教师确认，不替代真实考核结论。</InfoNote></div>
    <Modal open={open} title="新建实践场景" onClose={() => setOpen(false)} footer={<><button className="btn" onClick={() => setOpen(false)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.practice.create(cid, { topic, template }), '实践场景已创建'); if (r) setOpen(false); }}>创建</button></>}>
      <div className="stack"><Field label="主题"><input className="input" value={topic} onChange={(e) => setTopic(e.target.value)} /></Field><Field label="模板"><select className="select" value={template} onChange={(e) => setTemplate(e.target.value)}><option>现场处置综合实训</option><option>询问/讯问实训</option><option>证据审查实训</option></select></Field></div>
    </Modal>
  </div>;
}

export function PracticeScenePage() {
  const cid = useCid(); const { sid = 'SCN-001' } = useParams(); const user = useSession((s) => s.user);
  const q = useQuery({ queryKey: ['practice', cid, sid], queryFn: () => api.practice.get(cid, sid) });
  const { run, busy, error } = useAsyncAction();
  const [tab, setTab] = useState('roam');
  const [turn, setTurn] = useState(''); const [mode, setMode] = useState('text');
  const [layout, setLayout] = useState<any[]>([]); const [selected, setSelected] = useState<any>(null);
  const [answersByTask, setAnswersByTask] = useState<Record<string, string>>({});
  const [matchSel, setMatchSel] = useState<Record<string, Record<string, string>>>({});
  const [taskResults, setTaskResults] = useState<Record<string, any>>({});
  const [taskOpen, setTaskOpen] = useState(false); const [taskType, setTaskType] = useState<'quiz' | 'match'>('quiz');
  const [taskQ, setTaskQ] = useState('现场保护的第一步是什么？'); const [taskA, setTaskA] = useState('划定警戒范围');
  const [taskOptions, setTaskOptions] = useState('划定警戒范围,直接进入现场,先清理现场'); const [taskPairs, setTaskPairs] = useState('指纹刷=痕迹提取\n物证袋=证据封装');
  const [score, setScore] = useState<any>(null); const [finishNotice, setFinishNotice] = useState('');
  const [near, setNear] = useState(false); const [position, setPosition] = useState({ x: 0, z: 5, heading: 0 });
  const [dragLayout, setDragLayout] = useState(false);
  const layoutCanvasRef = useRef<HTMLCanvasElement>(null);
  const GROUP_NAMES = ['现场保护', '原始状态', '现场访问', '痕迹提取', '证据固定', '复盘总结'];
  useEffect(() => { if (q.data) { setLayout(q.data.layout); setSelected(q.data.layout[0] ?? null); if (q.data.total != null) setScore({ rubric: q.data.rubric, total: q.data.total }); setTaskResults(q.data.interactiveResults ?? {}); } }, [q.data]);
  useEffect(() => {
    const c = layoutCanvasRef.current; if (!c || tab !== 'layout') return; const ctx = c.getContext('2d'); if (!ctx) return;
    const g = ctx.createLinearGradient(0, 0, 0, c.height); g.addColorStop(0, '#F7FAFD'); g.addColorStop(1, '#E9F1F8'); ctx.fillStyle = g; ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = '#D5E1EE'; for (let i = 0; i < 20; i += 1) { ctx.beginPath(); ctx.moveTo(i * 40, 0); ctx.lineTo(i * 40, c.height); ctx.stroke(); } for (let i = 0; i < 12; i += 1) { ctx.beginPath(); ctx.moveTo(0, i * 40); ctx.lineTo(c.width, i * 40); ctx.stroke(); }
    layout.forEach((it) => { const active = selected?.id === it.id; ctx.beginPath(); ctx.arc(it.x, it.y, active ? 13 : 9, 0, Math.PI * 2); ctx.fillStyle = active ? 'rgba(201,162,39,.9)' : 'rgba(31,78,140,.55)'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.fillStyle = '#3E5872'; ctx.font = '10px sans-serif'; ctx.fillText(it.name.slice(0, 8), it.x + 11, it.y + 3); });
    ctx.fillStyle = '#6B7280'; ctx.font = '11px sans-serif'; ctx.fillText(`布展 ${layout.length} 项 · 点击画布移动选中项 · 保存后重进可还原`, 12, c.height - 10);
  }, [layout, selected, tab]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data;
  const coveredGroups = new Set<string>(d.dialogTurns.filter((t: any) => t.role === 'agent').map((t: any) => t.contextTag));
  const groupCount = GROUP_NAMES.filter((g) => coveredGroups.has(g)).length;
  async function send(text: string, m = 'text') { if (!text.trim()) return; await run(() => api.practice.dialog(cid, sid, text, m), '对话已推进'); setTurn(''); q.refetch(); }
  async function finish() { const r = await run(() => api.practice.finish(cid, sid), '评分完成'); if (r) { if ((r as any).complete === false) { setFinishNotice((r as any).feedback ?? '尚未完成全部 6 组情境'); return; } setScore(r); setFinishNotice(''); setTab('score'); q.refetch(); } }
  function move(dx: number, dy: number) { if (!selected) return; setLayout((ls) => ls.map((x) => x.id === selected.id ? { ...x, x: x.x + dx, y: x.y + dy } : x)); setSelected((s: any) => ({ ...s, x: s.x + dx, y: s.y + dy })); }
  function moveTo(cx: number, cy: number) { if (!selected) return; const rect = layoutCanvasRef.current?.getBoundingClientRect(); if (!rect) return; const x = ((cx - rect.left) / rect.width) * 760; const y = ((cy - rect.top) / rect.height) * 420; setLayout((ls) => ls.map((it) => it.id === selected.id ? { ...it, x, y } : it)); setSelected((s: any) => ({ ...s, x, y })); }
  function matchValue(taskId: string, left: string) { return matchSel[taskId]?.[left] ?? ''; }
  function setMatch(taskId: string, left: string, right: string) { setMatchSel((m) => ({ ...m, [taskId]: { ...(m[taskId] ?? {}), [left]: right } })); }
  async function submitTask(it: any) {
    let given = '';
    if (it.type === 'match') {
      const missing = (it.pairs ?? []).some((p: any) => !matchValue(it.id, p.left));
      if (missing) { setTaskResults((r) => ({ ...r, [it.id]: { correct: false, message: '请为每个左侧项选择右侧用途' } })); return; }
      given = (it.pairs ?? []).map((p: any) => `${p.left}-${matchValue(it.id, p.left)}`).join('|');
    } else {
      given = answersByTask[it.id] ?? '';
      if (!given) { setTaskResults((r) => ({ ...r, [it.id]: { correct: false, message: '请先选择答案' } })); return; }
    }
    const res = await run(() => api.practice.submitInteractive(cid, sid, it.id, given), '互动任务已提交');
    if (res) setTaskResults((r) => ({ ...r, [it.id]: { ...(res as any), message: (res as any).correct ? '回答正确' : `回答错误；参考答案：${(res as any).expected}` } }));
  }
  const matchOptions = (it: any): string[] => [...new Set<string>((it.pairs ?? []).map((p: any) => String(p.right)))];
  return <div>
    <PageHeader eyebrow="教学运行 · AI 实践空间" title={d.topic} id={sid} sub={`${d.template} · 三维场景 · 6 组情境 · 语音不可用时自动转文字`} actions={<><AiBadge source="cached" /><ReviewBadge status="pending" /><Link className="btn" to={`/c/${cid}/teaching/practice`}>返回列表</Link></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    <Tabs value={tab} onChange={setTab} items={[{ key: 'roam', label: '场景漫游' }, { key: 'dialog', label: '角色对话', count: groupCount }, { key: 'score', label: '四维评分' }, { key: 'layout', label: '可视化布展', count: layout.length }, { key: 'interactive', label: '互动任务', count: d.interactive.length }]} />
    {tab === 'roam' && <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px' }}>
      <Card title="第一人称三维漫游" meta="WASD/方向键移动，拖拽转向；接近智能体后可对话">
        <PracticeScene height={440} onNearChange={setNear} onPosition={setPosition} />
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn btn-primary" disabled={!near} onClick={() => setTab('dialog')}>{near ? '与智能体对话' : '请先接近智能体'}</button>
          <span className={near ? 'tag green' : 'tag gray'}>{near ? '已进入对话范围' : `距离智能体 ${Math.max(0, Math.round(Math.hypot(position.x - 3.5, position.z + 3.5)))} 单位`}</span>
        </div>
      </Card>
      <div className="stack"><Card title="场景信息"><div className="rp-stat"><span>状态</span><b>{d.status === 'completed' ? '已完成' : '进行中'}</b></div><div className="rp-stat"><span>位置</span><b className="mono">{Math.round(position.x)}, {Math.round(position.z)}</b></div><div className="rp-stat"><span>朝向</span><b>{Math.round((position.heading * 180 / Math.PI + 360) % 360)}°</b></div><div className="rp-stat"><span>情境组</span><b>{groupCount}/6</b></div><div className="rp-stat"><span>布展项</span><b>{layout.length}/60</b></div></Card><Card title="降级提示"><InfoNote tone="warn">WebGL 不可用时场景区显示说明，对话、评分与布展仍可使用；语音识别不可用时自动转文字。</InfoNote></Card></div>
    </div>}
    {tab === 'dialog' && <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px' }}>
      <Card title="角色对话" meta={`6 组情境 · 已覆盖 ${groupCount}/6 · 自由输入按关键词匹配下一组`}>
        <div className="row" style={{ gap: 6, marginBottom: 10 }}>{GROUP_NAMES.map((g) => <span key={g} className={cx('tag', coveredGroups.has(g) ? 'green' : 'gray')}>{coveredGroups.has(g) ? '✓ ' : ''}{g}</span>)}</div>
        <div className="stack" style={{ gap: 8, maxHeight: 360, overflowY: 'auto' }}>{d.dialogTurns.length === 0 && <StateView kind="empty" title="尚未开始" description="发送第一条消息推进情境。" />}{d.dialogTurns.map((t: any) => <div key={t.turnNo} style={{ display: 'flex', justifyContent: t.role === 'student' ? 'flex-end' : 'flex-start' }}><div style={{ maxWidth: '78%', background: t.role === 'student' ? 'var(--color-primary-soft)' : '#F5F7FA', border: '1px solid var(--color-border)', borderRadius: 8, padding: '8px 10px' }}><div className="caption">{t.role === 'agent' ? '智能体' : '我'} · {t.contextTag} · {t.mode === 'voice' ? '语音转文字' : '文字'}</div><div>{t.content}</div></div></div>)}</div>
        <div className="row" style={{ marginTop: 10 }}><input className="input" style={{ flex: 1 }} value={turn} onChange={(e) => setTurn(e.target.value)} placeholder="输入处置动作或回答…" onKeyDown={(e) => { if (e.key === 'Enter') send(turn); }} /><button className="btn btn-primary" disabled={busy || !turn.trim()} onClick={() => send(turn)}>发送</button><button className="btn" disabled={busy} onClick={() => send('先划定警戒范围并记录原始状态。', 'voice')}>语音输入</button></div>
        <div className="row" style={{ marginTop: 8 }}>{['先划定警戒范围','立即询问嫌疑人','先清理现场'].map((t) => <button key={t} className="btn btn-sm" onClick={() => send(t)}>{t}</button>)}</div>
      </Card>
      <div className="stack"><Card title="结束评分"><button className="btn btn-primary" style={{ width: '100%' }} disabled={busy} onClick={finish}>{busy ? '评分中…' : '结束并生成四维评分'}</button><div className="caption" style={{ marginTop: 8 }}>需覆盖全部 6 组情境；四维各 25：程序规范/证据意识/处置决策/沟通表达。</div>{finishNotice && <div className="notice warn" style={{ marginTop: 8 }}>{finishNotice}</div>}</Card><Card title="语音状态"><div className="caption">浏览器不支持语音时，自动转文字并提示；不记录无关音频。</div></Card></div>
    </div>}
    {tab === 'score' && <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px' }}>
      <Card title="四维评分" meta="规则评分 · AI 生成内容 · 待教师确认">{score ? <div><div className="grid grid-2" style={{ gap: 8, marginBottom: 12 }}><StatCard label="总分" value={score.total} unit="/100" accent /><StatCard label="最低维度" value={[...(score.rubric ?? [])].sort((a: any, b: any) => a.score - b.score)[0]?.dimension ?? '—'} /></div>{score.rubric?.map((r: any) => <div className="rubric-row" key={r.dimension}><b>{r.dimension}</b><div><Progress value={(r.score / 25) * 100} /><div className="caption">{r.comment}</div></div><span className="mono">{r.score}/25</span></div>)}<div className="notice" style={{ marginTop: 10 }}>{score.feedback ?? '评分反馈：结合现场记录补强证据固定环节。'}</div></div> : <StateView kind="empty" title="尚未评分" description="覆盖 6 组情境后点击“结束并生成四维评分”。" actions={<button className="btn btn-primary" onClick={finish}>生成评分</button>} />}</Card>
      <div className="stack"><Card title="评分口径"><div className="rp-stat"><span>程序规范</span><b>25</b></div><div className="rp-stat"><span>证据意识</span><b>25</b></div><div className="rp-stat"><span>处置决策</span><b>25</b></div><div className="rp-stat"><span>沟通表达</span><b>25</b></div><div className="caption" style={{ marginTop: 6 }}>按情境覆盖与关键动作评分；AI 反馈需教师审核。</div></Card><Card title="标注"><AiBadge source="cached" /><div className="caption" style={{ marginTop: 6 }}>规则评分，不替代真实考核结论。</div></Card></div>
    </div>}
    {tab === 'layout' && <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px' }}>
      <Card title="可视化布展" meta={`素材库 520 · 场景 ${layout.length} 项 · 保存后重进可还原`}>
        <div className="canvas-wrap"><div className="canvas-note">布展画布</div><canvas ref={layoutCanvasRef} width={760} height={420} style={{ width: '100%', height: 'auto', aspectRatio: '16/9', background: '#EEF4FA' }} role="img" aria-label="布展画布" onMouseDown={(e) => { if (!selected) return; setDragLayout(true); moveTo(e.clientX, e.clientY); }} onMouseMove={(e) => { if (dragLayout) moveTo(e.clientX, e.clientY); }} onMouseUp={() => setDragLayout(false)} onMouseLeave={() => setDragLayout(false)} /></div>
        <div className="row" style={{ marginTop: 10 }}><button className="btn" onClick={() => move(-10, 0)}>左移</button><button className="btn" onClick={() => move(10, 0)}>右移</button><button className="btn" onClick={() => move(0, -10)}>上移</button><button className="btn" onClick={() => move(0, 10)}>下移</button><button className="btn btn-primary" disabled={busy} onClick={() => run(() => api.practice.saveLayout(cid, sid, layout), '布展已保存')}>保存布展</button></div>
        <div className="grid grid-4" style={{ marginTop: 10, gap: 6 }}>{layout.slice(0, 12).map((it) => <button key={it.id} className={cx('hotspot-item', selected?.id === it.id && 'active')} onClick={() => setSelected(it)}>{it.name.slice(0, 10)}<div className="caption">{it.x.toFixed(0)},{it.y.toFixed(0)}</div></button>)}</div>
      </Card>
      <div className="stack"><Card title="素材库（520）" meta="加入布展"><div className="stack" style={{ gap: 6, maxHeight: 300, overflowY: 'auto' }}>{d.assets?.slice(0, 20).map((a: any) => <div key={a.id} className="between"><span className="caption">{a.name}</span><button className="link-btn" onClick={() => { const item = { id: `BOOTH-${Date.now()}`, assetId: a.id, category: a.category, name: a.name, x: 380, y: 210, scale: 1, rotation: 0 }; setLayout((ls) => [...ls, item]); setSelected(item); }}>加入</button></div>)}</div></Card><Card title="当前选中">{selected ? <div><b>{selected.name}</b><div className="caption">{selected.category} · x={selected.x.toFixed(0)} y={selected.y.toFixed(0)}</div></div> : '未选择'}</Card></div>
    </div>}
    {tab === 'interactive' && <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px' }}>
      <Card title="互动任务" meta="答题闯关 / 知识连线均可创建、作答、查看结果">
        <div className="stack">{d.interactive.map((it: any) => <div key={it.id} className="card card-pad" style={{ boxShadow: 'none' }}>
          <div className="between"><b>{it.type === 'match' ? '知识连线' : '答题闯关'}</b><span className="tag blue">{it.id}</span></div>
          <div style={{ marginTop: 6 }}>{it.question}</div>
          {it.type === 'match' ? <div className="stack" style={{ gap: 6, marginTop: 8 }}>{(it.pairs ?? []).map((p: any) => <div key={p.left} className="row" style={{ justifyContent: 'space-between' }}><span>{p.left}</span><select className="select" style={{ width: 180 }} aria-label={`${p.left} 的用途`} value={matchValue(it.id, p.left)} onChange={(e) => setMatch(it.id, p.left, e.target.value)}><option value="">请选择用途</option>{matchOptions(it).map((r: string) => <option key={r} value={r}>{r}</option>)}</select></div>)}</div>
            : it.options && <div className="row" style={{ marginTop: 6 }}>{it.options.map((o: string) => <button key={o} className={cx('btn btn-sm', answersByTask[it.id] === o && 'btn-primary')} onClick={() => setAnswersByTask((a) => ({ ...a, [it.id]: o }))}>{o}</button>)}</div>}
          <div className="row" style={{ marginTop: 8 }}><button className="btn btn-sm" onClick={() => submitTask(it)}>提交本题</button><span className="caption">参考答案：{it.answer}</span></div>
          {(taskResults[it.id] ?? d.interactiveResults?.[it.id]) && <div className={cx('notice', (taskResults[it.id] ?? d.interactiveResults?.[it.id]).correct ? 'success' : 'danger')} style={{ marginTop: 6 }}>{(taskResults[it.id] ?? d.interactiveResults?.[it.id]).message ?? ((taskResults[it.id] ?? d.interactiveResults?.[it.id]).correct ? '回答正确' : `回答错误；参考答案：${it.answer}`)}</div>}
        </div>)}</div>
        <button className="btn" style={{ marginTop: 10 }} onClick={() => setTaskOpen(true)}>新增互动任务</button>
      </Card>
      <div className="stack"><Card title="任务说明"><div className="caption">互动任务保存到场景；学生端可作答并查看结果。规则判定，不涉及真实评分模型。</div></Card><Card title="状态"><div className="rp-stat"><span>任务数</span><b>{d.interactive.length}</b></div><div className="rp-stat"><span>已提交</span><b>{Object.keys(taskResults).length}</b></div></Card></div>
    </div>}
    <Modal open={taskOpen} title="新增互动任务" onClose={() => setTaskOpen(false)} footer={<><button className="btn" onClick={() => setTaskOpen(false)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => {
      const body = taskType === 'match'
        ? { type: 'match', question: taskQ, pairs: taskPairs.split('\n').map((line) => line.split('=').map((s) => s.trim())).filter((p) => p[0] && p[1]).map(([left, right]) => ({ left, right })) }
        : { type: 'quiz', question: taskQ, answer: taskA, options: taskOptions.split(',').map((s) => s.trim()).filter(Boolean) };
      const r = await run(() => api.practice.addInteractive(cid, sid, body), '互动任务已创建'); if (r) { setTaskOpen(false); q.refetch(); }
    }}>创建</button></>}>
      <div className="stack"><Field label="类型"><select className="select" value={practiceTaskTypeLabel(taskType)} onChange={(e) => setTaskType(keyOfLabel(PRACTICE_TASK_TYPE_LABEL, e.target.value, 'quiz') as 'quiz' | 'match')}>{Object.keys(PRACTICE_TASK_TYPE_LABEL).map((key) => <option key={key} value={PRACTICE_TASK_TYPE_LABEL[key]}>{PRACTICE_TASK_TYPE_LABEL[key]}</option>)}</select></Field><Field label="题目"><input className="input" value={taskQ} onChange={(e) => setTaskQ(e.target.value)} /></Field>{taskType === 'quiz' ? <><Field label="选项（逗号分隔）"><input className="input" value={taskOptions} onChange={(e) => setTaskOptions(e.target.value)} /></Field><Field label="参考答案"><input className="input" value={taskA} onChange={(e) => setTaskA(e.target.value)} /></Field></> : <Field label="匹配项（每行：左=右）"><textarea className="textarea" value={taskPairs} onChange={(e) => setTaskPairs(e.target.value)} /></Field>}</div>
    </Modal>
  </div>;
}
