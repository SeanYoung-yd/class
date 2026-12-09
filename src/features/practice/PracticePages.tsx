import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, DemoBadge, AiBadge, ReviewBadge, InfoNote, Field, Modal, Tabs, Progress, StatCard, DataTable, cx, useToast } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';

export function PracticeListPage() {
  const cid = useCid(); const user = useSession((s) => s.user); const isStudent = user?.role === 'student';
  const q = useQuery({ queryKey: ['practice-list', cid], queryFn: () => api.practice.list(cid) });
  const { run, busy } = useAsyncAction();
  const [open, setOpen] = useState(false); const [topic, setTopic] = useState('入室盗窃案现场处置'); const [template, setTemplate] = useState('现场处置综合实训');
  if (q.isLoading) return <Loading />;
  if (q.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="教学运行 · ● 演示项 10" title="AI 实践空间" sub="三维/等效场景漫游、角色对话、四维评分、可视化布展、互动任务；演示场景/演示评分。" actions={<><DemoBadge type="演示场景/演示评分" />{!isStudent && <button className="btn btn-primary" onClick={() => setOpen(true)}>新建实践场景</button>}</>} />
    <div className="grid grid-3">{q.data?.map((s: any) => <Card key={s.id} title={s.topic} meta={`${s.id} · ${s.template}`} actions={<span className={cx('tag', s.status === 'completed' ? 'green' : 'blue')}>{s.status === 'completed' ? '已完成' : '进行中'}</span>}>
      <div className="grid grid-2" style={{ gap: 8 }}><div><div className="caption">对话轮次</div><b>{s.dialogCount}</b></div><div><div className="caption">布展项</div><b>{s.layoutCount}/60</b></div><div><div className="caption">评分</div><b>{s.total != null ? `${s.total}/100` : '未评分'}</b></div><div><div className="caption">素材库</div><b>520</b></div></div>
      <div className="btn-row" style={{ marginTop: 12 }}><Link className="btn btn-primary" to={`/c/${cid}/teaching/practice/${s.id}`}>进入场景</Link><Link className="btn" to={`/c/${cid}/student/practice`}>学生入口</Link></div>
    </Card>)}</div>
    <div style={{ marginTop: 14 }}><InfoNote>场景生成失败回退预置场景；语音失败自动转文字；评分失败不产生半截成绩。布展/互动任务保存后可还原。</InfoNote></div>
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
  const [answer, setAnswer] = useState(''); const [taskOpen, setTaskOpen] = useState(false); const [taskQ, setTaskQ] = useState('现场保护的第一步是什么？'); const [taskA, setTaskA] = useState('划定警戒范围');
  const [score, setScore] = useState<any>(null);
  const [dragLayout, setDragLayout] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layoutCanvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (q.data) { setLayout(q.data.layout); setSelected(q.data.layout[0] ?? null); if (q.data.total != null) setScore({ rubric: q.data.rubric, total: q.data.total }); } }, [q.data]);
  useEffect(() => {
    const c = canvasRef.current; if (!c) return; const ctx = c.getContext('2d'); if (!ctx) return; const W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H); const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#DDEBF8'); g.addColorStop(1, '#C7DCEE'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // room perspective
    ctx.fillStyle = '#EAF2FA'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W, 0); ctx.lineTo(W * .78, H * .64); ctx.lineTo(W * .22, H * .64); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#AFC9E2'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W * .22, H * .64); ctx.moveTo(W, 0); ctx.lineTo(W * .78, H * .64); ctx.stroke();
    ctx.fillStyle = '#9DB8D1'; ctx.fillRect(W * .22, H * .64, W * .56, H * .36);
    // agent
    ctx.fillStyle = '#1B4F8A'; ctx.beginPath(); ctx.arc(W * .5, H * .4, 26, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = '11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('智能体', W * .5, H * .4 + 4);
    // evidence markers
    ctx.fillStyle = '#C9A227'; [[.35,.55],[.62,.58],[.45,.62],[.7,.5]].forEach(([x,y]) => { ctx.beginPath(); ctx.arc(W*x, H*y, 7, 0, Math.PI*2); ctx.fill(); });
    ctx.fillStyle = '#3E5872'; ctx.font = '11px sans-serif'; ctx.textAlign = 'left'; ctx.fillText('Canvas 2.5D 实践场景 · 拖拽/按钮漫游（等效呈现）', 14, H - 12);
  }, []);
  useEffect(() => {
    const c = layoutCanvasRef.current; if (!c || tab !== 'layout') return; const ctx = c.getContext('2d'); if (!ctx) return;
    const g = ctx.createLinearGradient(0, 0, 0, c.height); g.addColorStop(0, '#F7FAFD'); g.addColorStop(1, '#E9F1F8'); ctx.fillStyle = g; ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = '#D5E1EE'; for (let i = 0; i < 20; i += 1) { ctx.beginPath(); ctx.moveTo(i * 40, 0); ctx.lineTo(i * 40, c.height); ctx.stroke(); } for (let i = 0; i < 12; i += 1) { ctx.beginPath(); ctx.moveTo(0, i * 40); ctx.lineTo(c.width, i * 40); ctx.stroke(); }
    layout.forEach((it) => { const active = selected?.id === it.id; ctx.beginPath(); ctx.arc(it.x, it.y, active ? 13 : 9, 0, Math.PI * 2); ctx.fillStyle = active ? 'rgba(201,162,39,.9)' : 'rgba(27,79,138,.55)'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.fillStyle = '#3E5872'; ctx.font = '9px sans-serif'; ctx.fillText(it.name.slice(0, 8), it.x + 11, it.y + 3); });
    ctx.fillStyle = '#5B6675'; ctx.font = '10px sans-serif'; ctx.fillText(`布展 ${layout.length} 项 · 点击画布移动选中项 · 保存后重进可还原`, 12, c.height - 10);
  }, [layout, selected, tab]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data; const isStudent = user?.role === 'student';
  async function send(text: string, m = 'text') { if (!text.trim()) return; await run(() => api.practice.dialog(cid, sid, text, m), '对话已推进'); setTurn(''); q.refetch(); }
  async function finish() { const r = await run(() => api.practice.finish(cid, sid), '评分完成'); if (r) { setScore(r); setTab('score'); q.refetch(); } }
  function move(dx: number, dy: number) { if (!selected) return; setLayout((ls) => ls.map((x) => x.id === selected.id ? { ...x, x: x.x + dx, y: x.y + dy } : x)); setSelected((s: any) => ({ ...s, x: s.x + dx, y: s.y + dy })); }
  function moveTo(cx: number, cy: number) { if (!selected) return; const rect = layoutCanvasRef.current?.getBoundingClientRect(); if (!rect) return; const x = ((cx - rect.left) / rect.width) * 760; const y = ((cy - rect.top) / rect.height) * 420; setLayout((ls) => ls.map((it) => it.id === selected.id ? { ...it, x, y } : it)); setSelected((s: any) => ({ ...s, x, y })); }
  return <div>
    <PageHeader eyebrow="教学运行 · AI 实践空间" title={d.topic} id={sid} sub={`${d.template} · 演示场景/演示评分 · 语音失败自动转文字`} actions={<><DemoBadge type="演示场景" /><AiBadge source="cached" /><ReviewBadge status="pending" /><Link className="btn" to={`/c/${cid}/teaching/practice`}>返回列表</Link></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    <Tabs value={tab} onChange={setTab} items={[{ key: 'roam', label: '场景漫游' }, { key: 'dialog', label: '角色对话', count: d.dialogTurns.length }, { key: 'score', label: '四维评分' }, { key: 'layout', label: '可视化布展', count: layout.length }, { key: 'interactive', label: '互动任务', count: d.interactive.length }]} />
    {tab === 'roam' && <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px' }}>
      <Card title="2.5D 场景漫游" meta="拖拽/按钮漫游；接近智能体触发对话；不要求 WebGL">
        <div className="canvas-wrap"><div className="canvas-note">等效呈现（2.5D）</div><canvas ref={canvasRef} width={760} height={420} style={{ width: '100%', height: 'auto', aspectRatio: '16/9' }} role="img" aria-label="AI 实践场景 2.5D" /></div>
        <div className="btn-row" style={{ marginTop: 10 }}><button className="btn" onClick={() => setTab('dialog')}>接近智能体并对话</button><button className="btn" onClick={() => setTab('dialog')}>向前</button><button className="btn" onClick={() => setTab('dialog')}>向左</button><button className="btn" onClick={() => setTab('dialog')}>向右</button></div>
      </Card>
      <div className="stack"><Card title="场景信息"><div className="rp-stat"><span>状态</span><b>{d.status}</b></div><div className="rp-stat"><span>对话轮次</span><b>{d.dialogTurns.length}</b></div><div className="rp-stat"><span>布展项</span><b>{layout.length}/60</b></div><div className="rp-stat"><span>评分</span><b>{score?.total ?? '未评分'}/100</b></div></Card><Card title="降级与标注"><InfoNote tone="warn">生成失败回退预置场景；语音不可用自动转文字；Canvas 失败保留对话与评分。</InfoNote></Card></div>
    </div>}
    {tab === 'dialog' && <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px' }}>
      <Card title="角色对话" meta="6 组情境节点；自由输入按关键词匹配情境标签；记录模式/标签">
        <div className="stack" style={{ gap: 8, maxHeight: 360, overflowY: 'auto' }}>{d.dialogTurns.length === 0 && <StateView kind="empty" title="尚未开始" description="发送第一条消息推进情境。" />}{d.dialogTurns.map((t: any) => <div key={t.turnNo} style={{ display: 'flex', justifyContent: t.role === 'student' ? 'flex-end' : 'flex-start' }}><div style={{ maxWidth: '78%', background: t.role === 'student' ? 'var(--color-primary-soft)' : '#F5F7FA', border: '1px solid var(--color-border)', borderRadius: 8, padding: '8px 10px' }}><div className="caption">{t.role === 'agent' ? '智能体' : '我'} · {t.contextTag} · {t.mode === 'voice' ? '语音转文字' : '文字'}</div><div style={{ fontSize: 12.5 }}>{t.content}</div></div></div>)}</div>
        <div className="row" style={{ marginTop: 10 }}><input className="input" style={{ flex: 1 }} value={turn} onChange={(e) => setTurn(e.target.value)} placeholder="输入处置动作或回答…" onKeyDown={(e) => { if (e.key === 'Enter') send(turn); }} /><button className="btn btn-primary" disabled={busy || !turn.trim()} onClick={() => send(turn)}>发送</button><button className="btn" disabled={busy} onClick={() => send('（语音输入）先划定警戒范围并记录原始状态。', 'voice')}>语音输入（模拟）</button></div>
        <div className="row" style={{ marginTop: 8 }}>{['先划定警戒范围','立即询问嫌疑人','先清理现场'].map((t) => <button key={t} className="btn btn-sm" onClick={() => send(t)}>{t}</button>)}</div>
      </Card>
      <div className="stack"><Card title="结束评分"><button className="btn btn-primary" style={{ width: '100%' }} disabled={busy} onClick={finish}>{busy ? '评分中…' : '结束并生成四维评分'}</button><div className="caption" style={{ marginTop: 8 }}>四维各 25：程序规范/证据意识/处置决策/沟通表达；失败可重试且不产生半截成绩。</div></Card><Card title="语音状态"><div className="caption">Web Speech API 不可用或失败时，自动转文字并提示；不记录无关音频。</div><DemoBadge type="语音转文字兜底" /></Card></div>
    </div>}
    {tab === 'score' && <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px' }}>
      <Card title="四维评分" meta="演示评分 · AI 生成 · 待人工审核">{score ? <div><div className="grid grid-2" style={{ gap: 8, marginBottom: 12 }}><StatCard label="总分" value={score.total} unit="/100" accent /><StatCard label="最低维度" value={[...(score.rubric ?? [])].sort((a: any, b: any) => a.score - b.score)[0]?.dimension ?? '—'} /></div>{score.rubric?.map((r: any) => <div className="rubric-row" key={r.dimension}><b>{r.dimension}</b><div><Progress value={(r.score / 25) * 100} /><div className="caption">{r.comment}</div></div><span className="mono">{r.score}/25</span></div>)}<div className="notice" style={{ marginTop: 10 }}>{score.feedback ?? '评分反馈：结合现场记录补强证据固定环节。'}</div></div> : <StateView kind="empty" title="尚未评分" description="完成对话后点击“结束并生成四维评分”。" actions={<button className="btn btn-primary" onClick={finish}>生成评分</button>} />}</Card>
      <div className="stack"><Card title="评分口径"><div className="rp-stat"><span>程序规范</span><b>25</b></div><div className="rp-stat"><span>证据意识</span><b>25</b></div><div className="rp-stat"><span>处置决策</span><b>25</b></div><div className="rp-stat"><span>沟通表达</span><b>25</b></div><div className="caption" style={{ marginTop: 6 }}>按情境覆盖/关键动作/违规扣分；AI 反馈需审核。</div></Card><Card title="标注"><DemoBadge type="演示评分" /><div className="caption" style={{ marginTop: 6 }}>不代表真实模型评分或真实考核结果。</div></Card></div>
    </div>}
    {tab === 'layout' && <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px' }}>
      <Card title="可视化布展" meta={`素材库 520 · 场景 ${layout.length} 项 · 保存/重进还原；点击画布移动选中项`}>
        <div className="canvas-wrap"><div className="canvas-note">布展画布 · 演示</div><canvas ref={layoutCanvasRef} width={760} height={420} style={{ width: '100%', height: 'auto', aspectRatio: '16/9', background: '#EEF4FA' }} role="img" aria-label="布展画布" onMouseDown={(e) => { if (!selected) return; setDragLayout(true); moveTo(e.clientX, e.clientY); }} onMouseMove={(e) => { if (dragLayout) moveTo(e.clientX, e.clientY); }} onMouseUp={() => setDragLayout(false)} onMouseLeave={() => setDragLayout(false)} /></div>
        <div className="row" style={{ marginTop: 10 }}><button className="btn" onClick={() => move(-10, 0)}>左移</button><button className="btn" onClick={() => move(10, 0)}>右移</button><button className="btn" onClick={() => move(0, -10)}>上移</button><button className="btn" onClick={() => move(0, 10)}>下移</button><button className="btn btn-primary" disabled={busy} onClick={() => run(() => api.practice.saveLayout(cid, sid, layout), '布展已保存，重进可还原')}>保存布展</button></div>
        <div className="grid grid-4" style={{ marginTop: 10, gap: 6 }}>{layout.slice(0, 12).map((it) => <button key={it.id} className={cx('hotspot-item', selected?.id === it.id && 'active')} onClick={() => setSelected(it)}>{it.name.slice(0, 10)}<div className="caption">{it.x.toFixed(0)},{it.y.toFixed(0)}</div></button>)}</div>
      </Card>
      <div className="stack"><Card title="素材库（520）" meta="加入布展"><div className="stack" style={{ gap: 6, maxHeight: 300, overflowY: 'auto' }}>{d.assets?.slice(0, 20).map((a: any) => <div key={a.id} className="between"><span className="caption">{a.name}</span><button className="link-btn" onClick={() => { const item = { id: `BOOTH-${Date.now()}`, assetId: a.id, category: a.category, name: a.name, x: 380, y: 210, scale: 1, rotation: 0 }; setLayout((ls) => [...ls, item]); setSelected(item); }}>加入</button></div>)}</div></Card><Card title="当前选中">{selected ? <div><b>{selected.name}</b><div className="caption">{selected.category} · x={selected.x.toFixed(0)} y={selected.y.toFixed(0)}</div></div> : '未选择'}</Card></div>
    </div>}
    {tab === 'interactive' && <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px' }}>
      <Card title="互动任务" meta="答题闯关 / 知识连线可创建、作答、结果可见">
        <div className="stack">{d.interactive.map((it: any) => <div key={it.id} className="card card-pad" style={{ boxShadow: 'none' }}><div className="between"><b>{it.type === 'match' ? '知识连线' : '答题闯关'}</b><span className="tag blue">{it.id}</span></div><div style={{ marginTop: 6 }}>{it.question}</div>{it.options && <div className="row" style={{ marginTop: 6 }}>{it.options.map((o: string) => <button key={o} className={cx('btn btn-sm', answer === o && 'btn-primary')} onClick={() => setAnswer(o)}>{o}</button>)}</div>}<div className="row" style={{ marginTop: 6 }}><button className="btn btn-sm" disabled={!answer} onClick={() => alert(answer === it.answer ? '回答正确（演示判定）' : `回答错误；参考答案：${it.answer}`)}>提交本题</button><span className="caption">参考答案：{it.answer}</span></div></div>)}</div>
        <button className="btn" style={{ marginTop: 10 }} onClick={() => setTaskOpen(true)}>新增互动任务</button>
      </Card>
      <div className="stack"><Card title="任务说明"><div className="caption">互动任务保存到场景；学生端可作答并查看结果。演示判定，不涉及真实评分模型。</div></Card><Card title="状态"><div className="rp-stat"><span>任务数</span><b>{d.interactive.length}</b></div><div className="rp-stat"><span>已选答案</span><b>{answer || '未选'}</b></div></Card></div>
    </div>}
    <Modal open={taskOpen} title="新增互动任务" onClose={() => setTaskOpen(false)} footer={<><button className="btn" onClick={() => setTaskOpen(false)}>取消</button><button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await run(() => api.practice.addInteractive(cid, sid, { type: 'quiz', question: taskQ, answer: taskA, options: ['划定警戒范围','直接进入','清理现场'] }), '互动任务已创建'); if (r) { setTaskOpen(false); q.refetch(); } }}>创建</button></>}>
      <div className="stack"><Field label="题目"><input className="input" value={taskQ} onChange={(e) => setTaskQ(e.target.value)} /></Field><Field label="参考答案"><input className="input" value={taskA} onChange={(e) => setTaskA(e.target.value)} /></Field></div>
    </Modal>
  </div>;
}
