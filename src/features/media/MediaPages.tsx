import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, DemoBadge, SpecBadge, InfoNote, Field, Progress, Modal, DataTable, StatusTag, cx } from '@/components/ui';
import { useAsyncAction, useCid, fmtDate, go } from '../common';
import { MediaPlayer, fmt } from '@/renderers/MediaPlayer';
import type { MediaBlock, MediaBlockType, MediaDoc } from '@/types/domain';

export function MediaPage() {
  const cid = useCid();
  const decks = useQuery({ queryKey: ['decks', cid], queryFn: () => api.media.decks(cid) });
  const micro = useQuery({ queryKey: ['microcourses', cid], queryFn: () => api.media.microcourses(cid) });
  const docs = useQuery({ queryKey: ['media-docs', cid], queryFn: () => api.media.docs(cid) });
  if (decks.isLoading || micro.isLoading || docs.isLoading) return <Loading />;
  if (decks.isError || micro.isError || docs.isError) return <StateView kind="error" />;
  return <div>
    <PageHeader eyebrow="内容资源 · ● 演示项 06" title="富媒体课程制作" sub="图文/视频/录音混排、块编辑器、8 页演示文稿逐页、页码范围、章节测验、3 分钟视频与 8 分钟微课占位。" actions={<><DemoBadge type="块编辑器 · 本地 Mock" /><button className="btn btn-primary" onClick={() => go(`/c/${cid}/content/media/docs/new`)}>新建内容</button></>} />
    <div className="grid grid-3">
      {decks.data?.map((d: any) => <Card key={d.id} title={d.name} meta={`${d.id} · ${d.pageCount} 页 · 页码范围 ${d.startPage}–${d.endPage}`} actions={<span className="tag blue">HTML 预渲染</span>}>
        <div className="thumb-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>{Array.from({ length: 8 }, (_, i) => <div key={i} className="thumb"><div className="thumb-img">{i + 1}</div></div>)}</div>
        <div className="btn-row" style={{ marginTop: 10 }}><Link className="btn btn-primary" to={`/c/${cid}/content/media/decks/${d.id}`}>逐页查看</Link><span className="caption">图文 + 测验块</span></div>
      </Card>)}
      <Card title="可编辑富媒体内容" meta={`${docs.data?.length ?? 0} 篇 · 图文/视频/录音/测验块 · 保存后重进可还原`} actions={<Link className="btn btn-sm btn-primary" to={`/c/${cid}/content/media/docs/new`}>新建内容</Link>}>
        <div className="stack" style={{ gap: 6 }}>{docs.data?.map((d: any) => <div key={d.id} className="between" style={{ borderBottom: '1px solid #EDF1F5', paddingBottom: 5 }}><div><b style={{ fontSize: 12.5 }}>{d.name}</b><div className="caption mono">{d.id} · {d.blocks?.length ?? 0} 块 · {d.status === 'draft' ? '草稿' : '已发布'}</div></div><Link className="link-btn" to={`/c/${cid}/content/media/docs/${d.id}`}>{d.status === 'draft' ? '继续编辑' : '查看/编辑'}</Link></div>)}</div>
        <div className="caption" style={{ marginTop: 8 }}>编辑器支持插入标题/正文/图片/视频/录音/测验块，编辑与预览共用同一渲染器；底部操作区保存。</div>
      </Card>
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

const BLOCK_LABEL: Record<MediaBlockType, string> = { heading: '标题', text: '正文', image: '图片', video: '视频', audio: '录音', quiz: '测验' };
function safeMediaUrl(url?: string) {
  if (!url) return undefined;
  if (/^data:image\//.test(url) || /^blob:/.test(url) || /^https?:\/\//.test(url) || /^demo:\/\//.test(url)) return url;
  return undefined;
}
export function MediaBlockView({ blocks }: { blocks: MediaBlock[] }) {
  return <div className="stack" style={{ gap: 12 }}>
    {blocks.map((b) => <div key={b.id}>
      {b.type === 'heading' && <h2 style={{ margin: '4px 0' }}>{b.text || '（标题）'}</h2>}
      {b.type === 'text' && <p style={{ fontSize: 13.5, lineHeight: 1.9, margin: 0 }}>{b.text || '（正文）'}</p>}
      {b.type === 'image' && (safeMediaUrl(b.url) && b.url!.startsWith('data:image/') ? <figure style={{ margin: 0 }}><img src={b.url} alt={b.caption || '内容图片'} style={{ maxWidth: '100%', borderRadius: 8, border: '1px solid var(--color-border)' }} />{b.caption && <figcaption className="caption">{b.caption}</figcaption>}</figure> : <div className="drop-zone">图片块 · {b.caption || '未选择图片'}<div className="caption">选择本地图片后以 Data URL 保存在本地 Mock，不上传服务器。</div></div>)}
      {b.type === 'video' && (safeMediaUrl(b.url) && !b.url!.startsWith('demo://') ? <div><video controls src={b.url} style={{ width: '100%', maxHeight: 340, borderRadius: 8, background: '#0F233A' }} /><div className="caption">{b.caption}</div></div> : <div style={{ background: '#0F233A', color: '#D6E4F2', borderRadius: 8, padding: 18 }}><b>视频块</b><div className="caption" style={{ color: '#9DB6D2' }}>{b.caption || '演示占位视频'}</div></div>)}
      {b.type === 'audio' && (safeMediaUrl(b.url) && !b.url!.startsWith('demo://') ? <div><audio controls src={b.url} style={{ width: '100%' }} /><div className="caption">{b.caption}</div></div> : <div className="notice">录音块 · {b.caption || '演示占位音频（未上传服务器）'}</div>)}
      {b.type === 'quiz' && <div className="card card-pad" style={{ boxShadow: 'none' }}><b>章节测验块</b><div style={{ marginTop: 6 }}>{b.text}</div><div className="row" style={{ marginTop: 6 }}>{(b.options ?? []).map((o, i) => <span key={i} className="tag">{String.fromCharCode(65 + i)}. {o}</span>)}</div><div className="caption" style={{ marginTop: 4 }}>参考答案：{b.answer}</div></div>}
    </div>)}
  </div>;
}

let blockSeq = 0;
function newBlockId() {
  blockSeq += 1;
  const uuid = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now().toString(36)}-${blockSeq}`;
  return `BLK-${uuid}`;
}

export function MediaEditorPage() {
  const cid = useCid(); const { did = 'new' } = useParams(); const nav = useNavigate(); const isNew = did === 'new';
  const q = useQuery({ queryKey: ['media-doc', cid, did], queryFn: () => api.media.doc(cid, did), enabled: !isNew });
  const { run, busy, error } = useAsyncAction();
  const [name, setName] = useState(''); const [blocks, setBlocks] = useState<MediaBlock[]>([]); const [previewOnly, setPreviewOnly] = useState(false);
  useEffect(() => {
    if (q.data) { setName(q.data.name); setBlocks(q.data.blocks ?? []); }
    else if (isNew) { setName('新建富媒体内容'); setBlocks([{ id: 'BLK-N1', type: 'heading', text: '请输入标题' }, { id: 'BLK-N2', type: 'text', text: '请输入正文内容，可插入图片、视频、录音与测验块。' }]); }
  }, [q.data, isNew]);
  if (!isNew && q.isLoading) return <Loading />;
  if (!isNew && (q.isError || !q.data)) return <StateView kind="error" />;
  function addBlock(type: MediaBlockType) {
    const id = newBlockId();
    const base: MediaBlock = type === 'heading' ? { id, type, text: '新标题' } : type === 'text' ? { id, type, text: '新正文' } : type === 'image' ? { id, type, url: '', caption: '图片说明' } : type === 'video' ? { id, type, url: '', caption: '视频说明' } : type === 'audio' ? { id, type, url: '', caption: '录音说明' } : { id, type, text: '新测验题', options: ['选项 A', '选项 B'], answer: '选项 A' };
    setBlocks((b) => [...b, base]);
  }
  function patchBlock(id: string, patch: Partial<MediaBlock>) { setBlocks((b) => b.map((x) => x.id === id ? { ...x, ...patch } : x)); }
  function moveBlock(id: string, dir: number) { setBlocks((b) => { const i = b.findIndex((x) => x.id === id); const j = i + dir; if (i < 0 || j < 0 || j >= b.length) return b; const next = [...b]; [next[i], next[j]] = [next[j], next[i]]; return next; }); }
  async function readFile(id: string, file: File | undefined, kind: 'image' | 'video' | 'audio') {
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) { patchBlock(id, { caption: '文件超过 4MB，演示环境不写入' }); return; }
    if (kind === 'image') {
      const reader = new FileReader(); reader.onload = () => patchBlock(id, { url: String(reader.result), caption: file.name }); reader.readAsDataURL(file);
    } else {
      patchBlock(id, { url: URL.createObjectURL(file), caption: `${file.name}（本地对象 URL，刷新后需重新选择）` });
    }
  }
  const valid = name.trim().length > 0 && blocks.length > 0 && blocks.every((b) => b.type === 'image' || b.type === 'video' || b.type === 'audio' ? true : b.type === 'quiz' ? (b.options?.length ?? 0) >= 2 && !!b.answer : !!b.text?.trim());
  async function save() {
    if (!valid) return;
    if (isNew) {
      const doc = await run(() => api.media.createDoc(cid, { name, blocks }), '富媒体内容已创建');
      if (doc) nav(`/c/${cid}/content/media/docs/${doc.id}`);
    } else {
      const doc = await run(() => api.media.saveDoc(cid, did, { name, blocks }), '富媒体内容已保存');
      if (doc) { q.refetch(); }
    }
  }
  return <div>
    <PageHeader eyebrow="内容资源 · 富媒体编辑器" title={isNew ? '新建富媒体内容' : name} id={isNew ? undefined : did} sub="块编辑器：标题/正文/图片/视频/录音/测验；编辑与预览共用同一渲染器；底部操作区保存。" actions={<><button className="btn" onClick={() => setPreviewOnly((v) => !v)}>{previewOnly ? '返回编辑' : '预览模式'}</button><Link className="btn" to={`/c/${cid}/content/media`}>返回富媒体</Link></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    <div className="grid" style={{ gridTemplateColumns: previewOnly ? '1fr' : 'minmax(0,1fr) 420px', alignItems: 'start' }}>
      <div className="stack">
        {!previewOnly && <Card title="内容信息">
          <Field label="内容名称"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <div className="row" style={{ marginTop: 10, flexWrap: 'wrap' }}>{(['heading', 'text', 'image', 'video', 'audio', 'quiz'] as MediaBlockType[]).map((t) => <button key={t} className="btn btn-sm" onClick={() => addBlock(t)}>+ {BLOCK_LABEL[t]}块</button>)}</div>
        </Card>}
        {previewOnly && <Card title="预览（与编辑同一渲染器）"><MediaBlockView blocks={blocks} /></Card>}
        {!previewOnly && <Card title={`内容块（${blocks.length}）`} meta="上移/下移调整顺序；图片用 Data URL，音视频用本地对象 URL">
          <div className="stack">{blocks.map((b, i) => <div key={b.id} style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: 12 }}>
            <div className="between"><b>{i + 1}. {BLOCK_LABEL[b.type]}</b><div className="btn-row"><button className="btn btn-sm" disabled={i === 0} onClick={() => moveBlock(b.id, -1)}>上移</button><button className="btn btn-sm" disabled={i === blocks.length - 1} onClick={() => moveBlock(b.id, 1)}>下移</button><button className="btn btn-sm btn-danger" onClick={() => setBlocks((x) => x.filter((y) => y.id !== b.id))}>删除</button></div></div>
            {(b.type === 'heading' || b.type === 'text') && <Field label={BLOCK_LABEL[b.type]}><textarea className="textarea" style={{ minHeight: b.type === 'heading' ? 48 : 90 }} value={b.text ?? ''} onChange={(e) => patchBlock(b.id, { text: e.target.value })} /></Field>}
            {(b.type === 'image' || b.type === 'video' || b.type === 'audio') && <div className="stack" style={{ marginTop: 8 }}>
              <Field label="本地文件（演示：图片 Data URL；音视频对象 URL，不上传）"><input className="input" type="file" accept={b.type === 'image' ? 'image/*' : b.type === 'video' ? 'video/*' : 'audio/*'} onChange={(e) => readFile(b.id, e.target.files?.[0], b.type as 'image' | 'video' | 'audio')} /></Field>
              <Field label="或填写 URL"><input className="input" value={b.url ?? ''} onChange={(e) => patchBlock(b.id, { url: e.target.value })} placeholder={b.type === 'image' ? 'data:image/... 或 https://...' : 'https://... 或 demo://...'} /></Field>
              <Field label="说明"><input className="input" value={b.caption ?? ''} onChange={(e) => patchBlock(b.id, { caption: e.target.value })} /></Field>
            </div>}
            {b.type === 'quiz' && <div className="stack" style={{ marginTop: 8 }}>
              <Field label="题干"><input className="input" value={b.text ?? ''} onChange={(e) => patchBlock(b.id, { text: e.target.value })} /></Field>
              <Field label="选项（逗号分隔）"><input className="input" value={(b.options ?? []).join(',')} onChange={(e) => { const options = e.target.value.split(',').map((s) => s.trim()).filter(Boolean); patchBlock(b.id, { options, answer: options.includes(b.answer ?? '') ? b.answer : options[0] ?? '' }); }} /></Field>
              <Field label="参考答案"><select className="select" value={b.answer ?? ''} onChange={(e) => patchBlock(b.id, { answer: e.target.value })}>{(b.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}</select></Field>
            </div>}
          </div>)}</div>
          {!blocks.length && <StateView kind="empty" title="还没有内容块" description="使用上方按钮插入标题/正文/图片/视频/录音/测验块。" />}
        </Card>}
        <div className="form-actions" style={{ border: '1px solid var(--color-border)', borderRadius: 8 }}>
          <div><b>保存内容</b><div className="caption">保存写入本地 Mock；重进可还原块顺序与内容。图片为 Data URL，音视频为本地对象 URL。</div></div>
          <div className="btn-row"><Link className="btn" to={`/c/${cid}/content/media`}>取消</Link><button className="btn btn-primary" disabled={busy || !valid} onClick={save}>{busy ? '保存中…' : isNew ? '创建内容' : '保存内容'}</button></div>
        </div>
      </div>
      {!previewOnly && <div className="stack"><Card title="实时预览" meta="同一渲染器，所见即所得"><MediaBlockView blocks={blocks} /></Card></div>}
    </div>
  </div>;
}
