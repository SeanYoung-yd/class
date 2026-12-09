import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, DemoBadge, SpecBadge, InfoNote, Field, Progress, Modal, DataTable, StatusTag, cx } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate } from '../common';
import { MediaPlayer, fmt } from '@/renderers/MediaPlayer';

export function MediaPage() {
  const cid = useCid();
  const decks = useQuery({ queryKey: ['decks', cid], queryFn: () => api.media.decks(cid) });
  const micro = useQuery({ queryKey: ['microcourses', cid], queryFn: () => api.media.microcourses(cid) });
  if (decks.isLoading || micro.isLoading) return <Loading />;
  if (decks.isError || micro.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="内容资源 · ● 演示项 06" title="富媒体课程制作" sub="图文/视频/录音混排、8 页演示文稿逐页、页码范围、章节测验、3 分钟视频与 8 分钟微课占位。" actions={<><DemoBadge type="预渲染只读" /><button className="btn btn-primary" onClick={() => alert('新建富媒体：演示版提供编辑器框架；保存写入本地 Mock。')}>新建内容</button></>} />
    <div className="grid grid-3">
      {decks.data?.map((d: any) => <Card key={d.id} title={d.name} meta={`${d.id} · ${d.pageCount} 页 · 页码范围 ${d.startPage}–${d.endPage}`} actions={<span className="tag blue">HTML 预渲染</span>}>
        <div className="thumb-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>{Array.from({ length: 8 }, (_, i) => <div key={i} className="thumb"><div className="thumb-img">{i + 1}</div></div>)}</div>
        <div className="btn-row" style={{ marginTop: 10 }}><Link className="btn btn-primary" to={`/c/${cid}/content/media/decks/${d.id}`}>逐页查看</Link><span className="caption">图文 + 测验块</span></div>
      </Card>)}
      <Card title="3 分钟视频" meta="VID-003 · TP-004 · 演示占位媒体" actions={<span className="tag orange">未校验</span>}>
        <div style={{ background: '#0F233A', borderRadius: 6, padding: 18, color: '#D6E4F2', textAlign: 'center' }}><b>现场处置演示视频</b><div className="caption" style={{ color: '#9DB6D2' }}>03:00 · H.264/AAC 声明值</div></div>
        <div className="btn-row" style={{ marginTop: 10 }}><Link className="btn" to={`/c/${cid}/content/media/video/TP-004`}>打开播放器</Link><SpecBadge specValid={false} /></div>
      </Card>
      {micro.data?.items?.map((m: any) => <Card key={m.id} title="微课：现场保护要点" meta={`VID-004 · 目标 ${fmt(m.durationSec)} · 5–15 分钟`} actions={<SpecBadge specValid={m.specValid} durationSec={m.durationSec} microcourse reason={m.specValidReason} />}>
        <div className="grid grid-2" style={{ gap: 8 }}><div><div className="caption">目标时长</div><b>08:00</b></div><div><div className="caption">状态</div><b>未校验</b></div><div><div className="caption">字幕</div><b>≤14 字/行（声明）</b></div><div><div className="caption">条件项</div><b>AC-66/67</b></div></div>
        <div className="btn-row" style={{ marginTop: 10 }}><Link className="btn btn-primary" to={`/c/${cid}/content/media/microcourse`}>打开微课</Link></div>
      </Card>)}
      <Card title="章节测验块" meta="已插入 8 页演示文稿第 8 页" actions={<span className="tag green">已关联</span>}>
        <div className="caption">测验作答写入 QuizResponse/LearningRecord；教师可查看作答记录。</div>
        <Link className="btn" style={{ marginTop: 8 }} to={`/c/${cid}/content/media/decks/DECK-001`}>查看测验</Link>
      </Card>
      <Card title="录音与媒体" meta="getUserMedia 可用则录；拒绝时改用上传音频；仅本地对象 URL">
        <button className="btn" onClick={() => alert('演示录音：未请求麦克风权限；真实录音需浏览器授权且只存本地对象 URL。')}>开始录音（演示）</button>
        <div className="caption" style={{ marginTop: 6 }}>不真实上传；未执行音频规格校验。</div>
      </Card>
    </div>
  </div>;
}

export function DeckPage() {
  const cid = useCid(); const { did = 'DECK-001' } = useParams(); const user = useSession((s) => s.user);
  const q = useQuery({ queryKey: ['deck', cid, did], queryFn: () => api.media.deck(cid, did) });
  const { run, busy } = useAsyncAction();
  const [pageNo, setPageNo] = useState(1); const [full, setFull] = useState(false); const [start, setStart] = useState(1); const [end, setEnd] = useState(8); const [answer, setAnswer] = useState(''); const [quizResult, setQuizResult] = useState<any>(null);
  useEffect(() => { if (q.data) { setStart(q.data.startPage); setEnd(q.data.endPage); } }, [q.data]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data; const page = d.pages.find((p: any) => p.pageNo === pageNo); const outside = pageNo < d.startPage || pageNo > d.endPage;
  const isStudent = user?.role === 'student';
  return <div>
    <PageHeader eyebrow="内容资源 · 幻灯片/章节内容" title={d.name} id={did} sub={`${d.pageCount} 页 HTML/CSS 预渲染演示页；免插件逐页展示；不做在线 PPT 编辑。`} actions={<><span className="tag">预渲染只读</span><button className="btn" onClick={() => setFull(true)}>全屏</button><Link className="btn" to={`/c/${cid}/content/media`}>返回富媒体</Link></>} />
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 320px', alignItems: 'start' }}>
      <div className="stack">
        <Card title={`第 ${pageNo} 页`} meta={outside ? '页码范围外：置灰不可读（保留结构）' : '页码范围外内容置灰'} actions={<div className="row"><button className="btn btn-sm" disabled={pageNo <= 1} onClick={() => setPageNo((p) => p - 1)}>上一页</button><span className="caption">{pageNo}/{d.pageCount}</span><button className="btn btn-sm" disabled={pageNo >= d.pageCount} onClick={() => setPageNo((p) => p + 1)}>下一页</button></div>}>
          <div className={cx('slide-stage', outside && 'grayed')}>
            <div style={{ fontSize: 10, color: 'var(--color-secondary)', letterSpacing: '.08em' }}>EDUCOURSE · 刑事侦查学</div>
            <h2>{page?.title}</h2>
            {(page?.body ?? []).map((b: string, i: number) => <p key={i}>· {b}</p>)}
            <div className="slide-foot"><span>第 {pageNo} 页 · 预渲染演示页</span><span>{page?.imageHint ?? ''}</span></div>
          </div>
          {outside && <div className="notice warn" style={{ marginTop: 10 }}>第 {pageNo} 页在设置的电子书页码范围 {d.startPage}–{d.endPage} 之外，学生端置灰不可读；教师可调整范围。</div>}
          {page?.quizId && <div className="card card-pad" style={{ marginTop: 10 }}><b>章节测验块</b><div className="caption">已插入第 8 页；关联 quizId {page.quizId}</div><div className="row" style={{ marginTop: 8 }}>{['A 现场保护是第一步','B 先清理现场','C 等待媒体到场'].map((opt) => <label key={opt} className="check"><input type="radio" name="deck-quiz" checked={answer === opt.slice(0, 1)} onChange={() => setAnswer(opt.slice(0, 1))} />{opt}</label>)}</div><button className="btn btn-sm" style={{ marginTop: 8 }} disabled={!answer} onClick={async () => { const r = await run(() => api.media.quizResponse(cid, did, answer), '测验已提交，记录已生成'); if (r) setQuizResult(r); }}>提交测验</button>{quizResult && <div className="notice success" style={{ marginTop: 8 }}>提交成功；正确答案 A；已写入学习记录 {quizResult.recordId}。</div>}</div>}
        </Card>
        <Card title="缩略图"><div className="thumb-grid">{d.pages.map((p: any) => <button key={p.pageNo} className={cx('thumb', pageNo === p.pageNo && 'active')} onClick={() => setPageNo(p.pageNo)}><div className="thumb-img">{p.pageNo}<br />{p.title}</div><div className="caption" style={{ marginTop: 3 }}>{p.pageNo < d.startPage || p.pageNo > d.endPage ? '范围外' : p.title}</div></button>)}</div></Card>
      </div>
      <div className="stack">
        <Card title="页码范围" meta="电子书范围 [start,end]；范围外置灰">
          <div className="grid grid-2"><Field label="起始页"><input className="input" type="number" min={1} max={d.pageCount} value={start} onChange={(e) => setStart(Number(e.target.value))} disabled={isStudent} /></Field><Field label="结束页"><input className="input" type="number" min={1} max={d.pageCount} value={end} onChange={(e) => setEnd(Number(e.target.value))} disabled={isStudent} /></Field></div>
          {!isStudent && <button className="btn btn-primary" style={{ marginTop: 10, width: '100%' }} disabled={busy} onClick={() => run(() => api.media.setRange(cid, did, start, end), '页码范围已保存')}>保存页码范围</button>}
          <div className="caption" style={{ marginTop: 8 }}>当前范围外 {d.pages.filter((p: any) => p.pageNo < d.startPage || p.pageNo > d.endPage).length} 页置灰。</div>
        </Card>
        <Card title="内容完整度"><div className="rp-stat"><span>幻灯片</span><b>{d.pageCount} 页</b></div><div className="rp-stat"><span>测验块</span><b>1 个</b></div><div className="rp-stat"><span>图文混排</span><b>已支持</b></div><div className="rp-stat"><span>在线编辑</span><b>不提供</b></div><div className="caption" style={{ marginTop: 6 }}>演示页为 HTML/CSS 预渲染，不是真实 PPTX。</div></Card>
      </div>
    </div>
    <Modal open={full} title={`全屏 · 第 ${pageNo} 页`} onClose={() => setFull(false)} wide footer={<button className="btn" onClick={() => setFull(false)}>退出全屏</button>}>
      <div className={cx('slide-stage', outside && 'grayed')} style={{ minHeight: '46vh' }}><div style={{ fontSize: 11, color: 'var(--color-secondary)' }}>EDUCOURSE · 刑事侦查学</div><h2>{page?.title}</h2>{(page?.body ?? []).map((b: string, i: number) => <p key={i}>· {b}</p>)}<div className="slide-foot"><span>第 {pageNo} 页 · 全屏演示</span><span>预渲染只读</span></div></div>
    </Modal>
  </div>;
}

export function MicrocoursePage() {
  const cid = useCid();
  const q = useQuery({ queryKey: ['microcourses', cid], queryFn: () => api.media.microcourses(cid) });
  const [time, setTime] = useState(0);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const item = q.data.items[0]; const spec = item?.spec;
  return <div>
    <PageHeader eyebrow="内容资源 · 微课" title="微课：现场保护要点" id="VID-004" sub="目标 8:00（480 秒），5–15 分钟合规区间；与 3 分钟视频不同资产；未校验显示“未校验”。" actions={<><SpecBadge specValid={!!item?.specValid} durationSec={item?.durationSec} microcourse reason={item?.specValidReason} /><Link className="btn" to={`/c/${cid}/content/media`}>返回富媒体</Link></>} />
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px', alignItems: 'start' }}>
      <div className="stack">
        <MediaPlayer durationSec={item?.durationSec ?? 480} title="微课：现场保护要点（8 分钟）" microcourse onTime={setTime} />
        <Card title="规格与字幕" meta="N-08：徽标与 specValid 同源，禁止用时长单独推导合规">
          <div className="grid grid-3" style={{ gap: 10 }}>
            <div><div className="caption">声明时长</div><b>{fmt(item?.durationSec ?? 480)}</b></div>
            <div><div className="caption">微课区间</div><b>5–15 分钟</b></div>
            <div><div className="caption">specValid</div><b>{String(item?.specValid)}</b></div>
            <div><div className="caption">声明分辨率</div><b>1920×1080</b></div>
            <div><div className="caption">声明帧率</div><b>25 fps</b></div>
            <div><div className="caption">字幕</div><b>≤14 字/行（声明）</b></div>
          </div>
          <div className="notice warn" style={{ marginTop: 10 }}>未执行 ffprobe/字幕扫描，measured=null；不得据此声称 1080p/25fps/H.264/AAC 已达标。</div>
        </Card>
        <Card title="微课与视频的区别"><div className="grid grid-2"><div className="card card-pad" style={{ boxShadow: 'none' }}><b>8 分钟微课</b><div className="caption">独立条目；SpecBadge 未校验；5–15 分钟目标。</div></div><div className="card card-pad" style={{ boxShadow: 'none' }}><b>3 分钟视频</b><div className="caption">现场处置演示片；不冒充微课。</div><Link className="link-btn" to={`/c/${cid}/content/media/video/TP-004`}>打开 3 分钟视频</Link></div></div></Card>
      </div>
      <div className="stack">
        <Card title="播放状态"><div className="rp-stat"><span>当前时间</span><b>{fmt(time)}</b></div><div className="rp-stat"><span>目标时长</span><b>08:00</b></div><Progress value={(time / (item?.durationSec ?? 480)) * 100} label="微课播放进度" /><div className="caption" style={{ marginTop: 6 }}>演示播放器 8× 速度；可切字幕/静音。</div></Card>
        <Card title="条件项"><InfoNote tone="warn">VITE_MICROCOURSE_ENABLED=false 时整体隐藏并说明条件项（Q-FE-05）。当前为 true。</InfoNote></Card>
      </div>
    </div>
  </div>;
}
