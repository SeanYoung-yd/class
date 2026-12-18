import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, MaterialBadge, InfoNote, Field, Progress, Modal, DataTable, cx, useToast, FileDropzone } from '@/components/ui';
import { useAsyncAction, useCid, go } from '../common';
import { MediaPlayer, fmt } from '@/renderers/MediaPlayer';
import { parsePptx } from './pptx/parsePptx';
import type { MediaBlock, MediaBlockType, MediaDoc, PptxSlide } from '@/types/domain';

export function MediaPage() {
  const cid = useCid();
  const decks = useQuery({ queryKey: ['decks', cid], queryFn: () => api.media.decks(cid) });
  const pptx = useQuery({ queryKey: ['pptx-decks', cid], queryFn: () => api.media.pptxDecks(cid) });
  const micro = useQuery({ queryKey: ['microcourses', cid], queryFn: () => api.media.microcourses(cid) });
  const docs = useQuery({ queryKey: ['media-docs', cid], queryFn: () => api.media.docs(cid) });
  const { run, busy } = useAsyncAction();
  const { push } = useToast();
  const [uploadOpen, setUploadOpen] = useState(false); const [uploading, setUploading] = useState(false); const [uploadError, setUploadError] = useState('');
  const nav = useNavigate();
  if (decks.isLoading || micro.isLoading || docs.isLoading || pptx.isLoading) return <Loading />;
  if (decks.isError || micro.isError || docs.isError || pptx.isError) return <StateView kind="error" />;
  async function upload(file: File) {
    setUploading(true); setUploadError('');
    try {
      const parsed = await parsePptx(file);
      const r: any = await api.media.uploadPptx(cid, { name: file.name.replace(/\.pptx$/i, ''), slides: parsed.slides, limitations: parsed.limitations });
      push('success', `课件已上传，共 ${parsed.slides.length} 页`);
      setUploadOpen(false); nav(`/c/${cid}/content/media/decks/${r.deck.id}`);
    } catch (e: any) { setUploadError(e?.message ?? '课件解析失败，请检查文件'); }
    finally { setUploading(false); }
  }
  return <div>
    <PageHeader eyebrow="内容资源 · 富媒体课程制作" title="富媒体课程制作" sub="图文/视频/录音混排、真实 PPTX 课件逐页阅读、微课与章节测验。" actions={<><button className="btn" onClick={() => setUploadOpen(true)}>上传 PPTX 课件</button><button className="btn btn-primary" onClick={() => go(`/c/${cid}/content/media/docs/new`)}>新建内容</button></>} />
    <div className="grid grid-3">
      <Card title="PPTX 课件" meta={`${pptx.data?.length ?? 0} 份 · 逐页渲染 · 缩略图 · 全屏`}>
        {pptx.data?.length ? <div className="stack" style={{ gap: 6 }}>{pptx.data.map((d: any) => <div key={d.id} className="between" style={{ borderBottom: '1px solid #EDF1F5', paddingBottom: 5 }}><div><b>{d.name}</b><div className="caption">{d.pageCount} 页 · {fmtDate(d.uploadedAt)}</div></div><Link className="link-btn" to={`/c/${cid}/content/media/decks/${d.id}`}>打开</Link></div>)}</div> : <StateView kind="empty" title="尚未上传课件" description="上传真实 .pptx 后可按页阅读。" actions={<button className="btn btn-primary" onClick={() => setUploadOpen(true)}>上传课件</button>} />}
      </Card>
      {decks.data?.map((d: any) => <Card key={d.id} title={d.name} meta={`${d.id} · ${d.pageCount} 页 · 页码范围 ${d.startPage}–${d.endPage}`} actions={<span className="tag blue">图文课件</span>}>
        <div className="thumb-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>{Array.from({ length: Math.min(8, d.pageCount) }, (_, i) => <div key={i} className="thumb"><div className="thumb-img">{i + 1}</div></div>)}</div>
        <div className="btn-row" style={{ marginTop: 10 }}><Link className="btn btn-primary" to={`/c/${cid}/content/media/decks/${d.id}`}>逐页查看</Link><span className="caption">图文 + 测验块</span></div>
      </Card>)}
      <Card title="可编辑富媒体内容" meta={`${docs.data?.length ?? 0} 篇 · 图文/视频/录音/测验块`} actions={<Link className="btn btn-sm btn-primary" to={`/c/${cid}/content/media/docs/new`}>新建内容</Link>}>
        <div className="stack" style={{ gap: 6 }}>{docs.data?.map((d: any) => <div key={d.id} className="between" style={{ borderBottom: '1px solid #EDF1F5', paddingBottom: 5 }}><div><b>{d.name}</b><div className="caption mono">{d.id} · {d.blocks?.length ?? 0} 块 · {d.status === 'draft' ? '未发布' : '已发布'}</div></div><Link className="link-btn" to={`/c/${cid}/content/media/docs/${d.id}`}>{d.status === 'draft' ? '继续编辑' : '查看/编辑'}</Link></div>)}{!docs.data?.length && <StateView kind="empty" title="暂无内容" description="新建一篇图文内容。" />}</div>
      </Card>
      <Card title="视频任务点" meta="真实视频上传后播放" actions={<MaterialBadge status="empty" />}>
        <div style={{ background: '#0F233A', borderRadius: 6, padding: 18, color: '#D6E4F2', textAlign: 'center' }}><b>现场保护教学视频</b><div className="caption" style={{ color: '#9DB6D2' }}>素材由内容方提供后上传</div></div>
        <div className="btn-row" style={{ marginTop: 10 }}><Link className="btn" to={`/c/${cid}/content/media/video/TP-001`}>打开视频任务点</Link></div>
      </Card>
      {micro.data?.items?.map((m: any) => <Card key={m.id} title="微课：现场保护要点" meta={`${m.id} · 目标 ${fmt(m.durationSec)} · 5–15 分钟`} actions={<MaterialBadge status={m.file ? 'passed' : 'empty'} />}>
        <div className="grid grid-2" style={{ gap: 8 }}><div><div className="caption">目标时长</div><b>08:00</b></div><div><div className="caption">状态</div><b>{m.file ? '已上传' : '素材待上传'}</b></div><div><div className="caption">字幕</div><b>{m.subtitles ? '已提供' : '未提供'}</b></div><div><div className="caption">版本</div><b>{m.versions?.length ?? 1}</b></div></div>
        <div className="btn-row" style={{ marginTop: 10 }}><Link className="btn btn-primary" to={`/c/${cid}/content/media/microcourse`}>打开微课</Link></div>
      </Card>)}
      <Card title="章节测验块" meta="已插入第 8 页" actions={<span className="tag green">已关联</span>}><div className="caption">测验作答写入学习记录，教师可查看作答结果。</div><Link className="btn" style={{ marginTop: 8 }} to={`/c/${cid}/content/media/decks/DECK-001`}>查看测验</Link></Card>
      <Card title="录音与媒体" meta="浏览器授权后录音；拒绝时可上传音频"><button className="btn" onClick={() => push('info', '录音需要使用浏览器麦克风授权；当前版本以本地上传音频为主。')}>开始录音</button><div className="caption" style={{ marginTop: 6 }}>录音仅保存在本地，不上传服务器。</div></Card>
    </div>
    <Modal open={uploadOpen} title="上传 PPTX 课件" onClose={() => setUploadOpen(false)} footer={<><button className="btn" onClick={() => setUploadOpen(false)}>取消</button><span className="caption">选择文件后自动解析</span></>}>
      <div className="stack">
        <FileDropzone accept=".pptx" maxSize={150 * 1024 * 1024} label="拖拽 .pptx 文件到此处，或点击选择" hint="支持 .pptx，最多 100 页，不超过 150MB" onFile={upload} progress={uploading ? 60 : undefined} error={uploadError} />
        <InfoNote>课件按页解析文本、图片、表格与图表；动画、SmartArt、嵌入视频等按近似内容显示，像素级一致需以实际课件与字体验收。</InfoNote>
      </div>
    </Modal>
  </div>;
}

export function DeckPage() {
  const cid = useCid(); const { did = 'DECK-001' } = useParams(); const user = useSession((s) => s.user);
  const isPptx = did.startsWith('PPTX-');
  const q = useQuery({ queryKey: ['deck', cid, did], queryFn: () => isPptx ? api.media.pptxDeck(cid, did) : api.media.deck(cid, did) });
  const { run, busy } = useAsyncAction();
  const [pageNo, setPageNo] = useState(1); const [full, setFull] = useState(false); const [start, setStart] = useState(1); const [end, setEnd] = useState(8); const [answer, setAnswer] = useState(''); const [quizResult, setQuizResult] = useState<any>(null);
  useEffect(() => {
    if (!q.data) return;
    if (isPptx) { setStart(1); setEnd(q.data.pageCount); }
    else { setStart(q.data.startPage); setEnd(q.data.endPage); }
  }, [q.data, isPptx]);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data;
  const isStudent = user?.role === 'student';
  if (isPptx) {
    const slide = d.slides.find((s: PptxSlide) => s.pageNo === pageNo);
    return <div>
      <PageHeader eyebrow="内容资源 · PPTX 课件" title={d.name} id={did} sub={`${d.pageCount} 页 · 真实 PPTX 逐页渲染 · 缩略图导航`} actions={<><button className="btn" onClick={() => setFull(true)}>全屏</button><Link className="btn" to={`/c/${cid}/content/media`}>返回富媒体</Link></>} />
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 300px', alignItems: 'start' }}>
        <div className="stack">
          <Card title={`第 ${pageNo} 页`} meta={`${pageNo}/${d.pageCount}`} actions={<div className="row"><button className="btn btn-sm" disabled={pageNo <= 1} onClick={() => setPageNo((p) => p - 1)}>上一页</button><button className="btn btn-sm" disabled={pageNo >= d.pageCount} onClick={() => setPageNo((p) => p + 1)}>下一页</button></div>}>
            <div className="pptx-stage">
              <h2>{slide?.title}</h2>
              {slide?.blocks.map((b: any, i: number) => b.type === 'text' ? <p key={i}>{b.text}</p> : b.type === 'image' ? <img key={i} src={b.src} alt={b.alt ?? `第 ${pageNo} 页图片`} /> : b.type === 'table' ? <div key={i} className="table-wrap"><table className="data"><tbody>{(b.rows ?? []).map((row: string[], ri: number) => <tr key={ri}>{row.map((cell, ci) => <td key={ci}>{cell}</td>)}</tr>)}</tbody></table></div> : null)}
              <div className="slide-foot"><span>第 {pageNo} 页</span><span>{d.name}</span></div>
            </div>
          </Card>
          <Card title="缩略图">{d.slides.map((s: PptxSlide) => <button key={s.pageNo} className={cx('thumb', pageNo === s.pageNo && 'active')} onClick={() => setPageNo(s.pageNo)} style={{ display: 'inline-block', width: 120, marginRight: 6 }}><div className="thumb-img">{s.pageNo}<br />{s.title.slice(0, 8)}</div></button>)}</Card>
        </div>
        <div className="stack">
          <Card title="渲染说明"><div className="caption">动画、SmartArt、嵌入视频、艺术字与公式按近似内容显示；字体替换可能造成排版差异。</div><div className="caption" style={{ marginTop: 6 }}>像素级一致以实际课件与字体验收为准。</div></Card>
          <Card title="课件信息"><div className="rp-stat"><span>页数</span><b>{d.pageCount}</b></div><div className="rp-stat"><span>上传时间</span><b>{fmtDate(d.uploadedAt)}</b></div></Card>
        </div>
      </div>
      <Modal open={full} title={`全屏 · 第 ${pageNo} 页`} onClose={() => setFull(false)} wide footer={<button className="btn" onClick={() => setFull(false)}>退出全屏</button>}>
        <div className="pptx-stage" style={{ minHeight: '52vh' }}><h2>{slide?.title}</h2>{slide?.blocks.map((b: any, i: number) => b.type === 'text' ? <p key={i}>{b.text}</p> : b.type === 'image' ? <img key={i} src={b.src} alt={b.alt ?? '课件图片'} /> : b.type === 'table' ? <div key={i} className="table-wrap"><table className="data"><tbody>{(b.rows ?? []).map((row: string[], ri: number) => <tr key={ri}>{row.map((cell, ci) => <td key={ci}>{cell}</td>)}</tr>)}</tbody></table></div> : null)}</div>
      </Modal>
    </div>;
  }
  const page = d.pages.find((p: any) => p.pageNo === pageNo); const outside = pageNo < d.startPage || pageNo > d.endPage;
  return <div>
    <PageHeader eyebrow="内容资源 · 图文课件" title={d.name} id={did} sub={`${d.pageCount} 页图文课件；免插件逐页展示；不做在线编辑。`} actions={<><span className="tag">只读课件</span><button className="btn" onClick={() => setFull(true)}>全屏</button><Link className="btn" to={`/c/${cid}/content/media`}>返回富媒体</Link></>} />
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 320px', alignItems: 'start' }}>
      <div className="stack">
        <Card title={`第 ${pageNo} 页`} meta={outside ? '页码范围外：置灰不可读' : '当前可读'} actions={<div className="row"><button className="btn btn-sm" disabled={pageNo <= 1} onClick={() => setPageNo((p) => p - 1)}>上一页</button><span className="caption">{pageNo}/{d.pageCount}</span><button className="btn btn-sm" disabled={pageNo >= d.pageCount} onClick={() => setPageNo((p) => p + 1)}>下一页</button></div>}>
          <div className={cx('slide-stage', outside && 'grayed')}>
            <div style={{ fontSize: 12, color: 'var(--color-secondary)', letterSpacing: '.08em' }}>EDUCOURSE · 刑事侦查学</div>
            <h2>{page?.title}</h2>
            {(page?.body ?? []).map((b: string, i: number) => <p key={i}>· {b}</p>)}
            <div className="slide-foot"><span>第 {pageNo} 页</span><span>{page?.imageHint ?? ''}</span></div>
          </div>
          {outside && <div className="notice warn" style={{ marginTop: 10 }}>第 {pageNo} 页在页码范围 {d.startPage}–{d.endPage} 之外，学生端置灰不可读；教师可调整范围。</div>}
          {page?.quizId && <div className="card card-pad" style={{ marginTop: 10 }}><b>章节测验</b><div className="row" style={{ marginTop: 8 }}>{['A 现场保护是第一步','B 先清理现场','C 等待媒体到场'].map((opt) => <label key={opt} className="check"><input type="radio" name="deck-quiz" checked={answer === opt.slice(0, 1)} onChange={() => setAnswer(opt.slice(0, 1))} />{opt}</label>)}</div><button className="btn btn-sm" style={{ marginTop: 8 }} disabled={!answer} onClick={async () => { const r = await run(() => api.media.quizResponse(cid, did, answer), '测验已提交，记录已生成'); if (r) setQuizResult(r); }}>提交测验</button>{quizResult && <div className="notice success" style={{ marginTop: 8 }}>提交成功；正确答案 A；学习记录 {quizResult.recordId}。</div>}</div>}
        </Card>
        <Card title="缩略图"><div className="thumb-grid">{d.pages.map((p: any) => <button key={p.pageNo} className={cx('thumb', pageNo === p.pageNo && 'active')} onClick={() => setPageNo(p.pageNo)}><div className="thumb-img">{p.pageNo}<br />{p.title}</div><div className="caption" style={{ marginTop: 3 }}>{p.pageNo < d.startPage || p.pageNo > d.endPage ? '范围外' : p.title}</div></button>)}</div></Card>
      </div>
      <div className="stack">
        <Card title="页码范围" meta="范围外置灰">
          <div className="grid grid-2"><Field label="起始页"><input className="input" type="number" min={1} max={d.pageCount} value={start} onChange={(e) => setStart(Number(e.target.value))} disabled={isStudent} /></Field><Field label="结束页"><input className="input" type="number" min={1} max={d.pageCount} value={end} onChange={(e) => setEnd(Number(e.target.value))} disabled={isStudent} /></Field></div>
          {!isStudent && <button className="btn btn-primary" style={{ marginTop: 10, width: '100%' }} disabled={busy} onClick={() => run(() => api.media.setRange(cid, did, start, end), '页码范围已保存')}>保存页码范围</button>}
          <div className="caption" style={{ marginTop: 8 }}>当前范围外 {d.pages.filter((p: any) => p.pageNo < d.startPage || p.pageNo > d.endPage).length} 页置灰。</div>
        </Card>
        <Card title="内容完整度"><div className="rp-stat"><span>页数</span><b>{d.pageCount} 页</b></div><div className="rp-stat"><span>测验块</span><b>1 个</b></div><div className="rp-stat"><span>图文混排</span><b>支持</b></div><div className="caption" style={{ marginTop: 6 }}>如为旧版图文课件，可重新上传真实 PPTX 获得逐页渲染。</div></Card>
      </div>
    </div>
    <Modal open={full} title={`全屏 · 第 ${pageNo} 页`} onClose={() => setFull(false)} wide footer={<button className="btn" onClick={() => setFull(false)}>退出全屏</button>}>
      <div className={cx('slide-stage', outside && 'grayed')} style={{ minHeight: '46vh' }}><div style={{ fontSize: 12, color: 'var(--color-secondary)' }}>EDUCOURSE · 刑事侦查学</div><h2>{page?.title}</h2>{(page?.body ?? []).map((b: string, i: number) => <p key={i}>· {b}</p>)}</div>
    </Modal>
  </div>;
}

export function MicrocoursePage() {
  const cid = useCid(); const [params] = useSearchParams(); const kpId = params.get('kp');
  const q = useQuery({ queryKey: ['microcourses', cid], queryFn: () => api.media.microcourses(cid) });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const item = q.data.items[0];
  if (!item) return <div><PageHeader eyebrow="内容资源 · 微课" title="微课" sub="微课素材由内容方提供后上传。" /><StateView kind="empty" title="暂无微课" description="上传微课视频后可在这里播放。" /></div>;
  return <div>
    <PageHeader eyebrow="内容资源 · 微课" title="微课：现场保护要点" id={item.id} sub={`目标时长 08:00（480 秒），5–15 分钟区间；播放器读取实测时长、分辨率与平均码率。${kpId ? ` 关联知识点 ${kpId}。` : ''}`} actions={<Link className="btn" to={`/c/${cid}/content/media`}>返回富媒体</Link>} />
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px', alignItems: 'start' }}>
      <div className="stack">
        <MediaPlayer asset={item} title="微课：现场保护要点" />
        <Card title="规格与字幕" meta="以文件实测与内容方核验为准">
          <div className="grid grid-3" style={{ gap: 10 }}>
            <div><div className="caption">目标时长</div><b>{fmt(item.durationSec)}</b></div>
            <div><div className="caption">微课区间</div><b>5–15 分钟</b></div>
            <div><div className="caption">素材状态</div><b>{item.file ? '已上传' : '素材待上传'}</b></div>
            <div><div className="caption">实测分辨率</div><b>{item.measured ? `${item.measured.width}×${item.measured.height}` : '—'}</b></div>
            <div><div className="caption">平均码率</div><b>{item.measured ? `${item.measured.bitrateKbps} kbps` : '—'}</b></div>
            <div><div className="caption">字幕</div><b>{item.subtitles ? `${item.subtitles.maxCharsPerLine} 字/行` : '未提供'}</b></div>
          </div>
          <div className="notice warn" style={{ marginTop: 10 }}>编码与帧率由内容方核验；未收到素材时不显示时长与画质已达标。</div>
        </Card>
      </div>
      <div className="stack">
        <Card title="微课与视频的区别"><div className="stack"><div className="card card-pad" style={{ boxShadow: 'none' }}><b>8 分钟微课</b><div className="caption">独立条目，按微课区间核对。</div></div><div className="card card-pad" style={{ boxShadow: 'none' }}><b>任务点视频</b><div className="caption">按任务点要求配置片段。</div><Link className="link-btn" to={`/c/${cid}/content/media/video/TP-001`}>打开视频任务点</Link></div></div></Card>
        <Card title="素材提示"><InfoNote>微课素材由内容方提供；上传入口见视频任务点页面。</InfoNote></Card>
      </div>
    </div>
  </div>;
}

const BLOCK_LABEL: Record<MediaBlockType, string> = { heading: '标题', text: '正文', image: '图片', video: '视频', audio: '录音', quiz: '测验' };
function safeMediaUrl(url?: string) {
  if (!url) return undefined;
  return /^(data:image\/|blob:|https?:\/\/)/.test(url) ? url : undefined;
}
export function MediaBlockView({ blocks }: { blocks: MediaBlock[] }) {
  return <div className="stack" style={{ gap: 12 }}>
    {blocks.map((b) => <div key={b.id}>
      {b.type === 'heading' && <h2 style={{ margin: '4px 0' }}>{b.text || '（标题）'}</h2>}
      {b.type === 'text' && <p style={{ fontSize: 14, lineHeight: 1.9, margin: 0 }}>{b.text || '（正文）'}</p>}
      {b.type === 'image' && (safeMediaUrl(b.url) && b.url!.startsWith('data:image/') ? <figure style={{ margin: 0 }}><img src={b.url} alt={b.caption || '内容图片'} style={{ maxWidth: '100%', borderRadius: 8, border: '1px solid var(--color-border)' }} />{b.caption && <figcaption className="caption">{b.caption}</figcaption>}</figure> : <div className="drop-zone">图片块 · {b.caption || '素材待上传'}<div className="caption">选择本地图片后保存在当前浏览器。</div></div>)}
      {b.type === 'video' && (safeMediaUrl(b.url) && b.url!.startsWith('blob:') ? <div><video controls src={b.url} style={{ width: '100%', maxHeight: 340, borderRadius: 8, background: '#0F233A' }} /><div className="caption">{b.caption}</div></div> : <div className="notice">视频块 · {b.caption || '素材待上传'}</div>)}
      {b.type === 'audio' && (safeMediaUrl(b.url) ? <div><audio controls src={b.url} style={{ width: '100%' }} /><div className="caption">{b.caption}</div></div> : <div className="notice">录音块 · {b.caption || '素材待上传'}</div>)}
      {b.type === 'quiz' && <div className="card card-pad" style={{ boxShadow: 'none' }}><b>章节测验</b><div style={{ marginTop: 6 }}>{b.text}</div><div className="row" style={{ marginTop: 6 }}>{(b.options ?? []).map((o, i) => <span key={i} className="tag">{String.fromCharCode(65 + i)}. {o}</span>)}</div><div className="caption" style={{ marginTop: 4 }}>参考答案：{b.answer}</div></div>}
    </div>)}
  </div>;
}

let blockSeq = 0;
function newBlockId() { blockSeq += 1; const uuid = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now().toString(36)}-${blockSeq}`; return `BLK-${uuid}`; }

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
  function addBlock(type: MediaBlockType) { const id = newBlockId(); const base: MediaBlock = type === 'heading' ? { id, type, text: '新标题' } : type === 'text' ? { id, type, text: '新正文' } : type === 'image' ? { id, type, url: '', caption: '图片说明' } : type === 'video' ? { id, type, url: '', caption: '视频说明' } : type === 'audio' ? { id, type, url: '', caption: '录音说明' } : { id, type, text: '新测验题', options: ['选项 A', '选项 B'], answer: '选项 A' }; setBlocks((b) => [...b, base]); }
  function patchBlock(id: string, patch: Partial<MediaBlock>) { setBlocks((b) => b.map((x) => x.id === id ? { ...x, ...patch } : x)); }
  function moveBlock(id: string, dir: number) { setBlocks((b) => { const i = b.findIndex((x) => x.id === id); const j = i + dir; if (i < 0 || j < 0 || j >= b.length) return b; const next = [...b]; [next[i], next[j]] = [next[j], next[i]]; return next; }); }
  async function readFile(id: string, file: File | undefined, kind: 'image' | 'video' | 'audio') {
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) { patchBlock(id, { caption: '文件超过 4MB，请压缩后重试' }); return; }
    if (kind === 'image') { const reader = new FileReader(); reader.onload = () => patchBlock(id, { url: String(reader.result), caption: file.name }); reader.readAsDataURL(file); }
    else patchBlock(id, { url: URL.createObjectURL(file), caption: `${file.name}（本会话可用）` });
  }
  const valid = name.trim().length > 0 && blocks.length > 0 && blocks.every((b) => b.type === 'image' || b.type === 'video' || b.type === 'audio' ? true : b.type === 'quiz' ? (b.options?.length ?? 0) >= 2 && !!b.answer : !!b.text?.trim());
  async function save() {
    if (!valid) return;
    if (isNew) { const doc = await run(() => api.media.createDoc(cid, { name, blocks }), '内容已创建'); if (doc) nav(`/c/${cid}/content/media/docs/${doc.id}`); }
    else { const doc = await run(() => api.media.saveDoc(cid, did, { name, blocks }), '已保存'); if (doc) q.refetch(); }
  }
  return <div>
    <PageHeader eyebrow="内容资源 · 富媒体编辑器" title={isNew ? '新建富媒体内容' : name} id={isNew ? undefined : did} sub="块编辑器：标题/正文/图片/视频/录音/测验；编辑与预览共用同一渲染器。" actions={<><button className="btn" onClick={() => setPreviewOnly((v) => !v)}>{previewOnly ? '返回编辑' : '预览模式'}</button><Link className="btn" to={`/c/${cid}/content/media`}>返回富媒体</Link></>} />
    {error && <div className="notice danger" style={{ marginBottom: 12 }}>{error}</div>}
    <div className="grid" style={{ gridTemplateColumns: previewOnly ? '1fr' : 'minmax(0,1fr) 420px', alignItems: 'start' }}>
      <div className="stack">
        {!previewOnly && <Card title="内容信息"><Field label="内容名称"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field><div className="row" style={{ marginTop: 10, flexWrap: 'wrap' }}>{(['heading', 'text', 'image', 'video', 'audio', 'quiz'] as MediaBlockType[]).map((t) => <button key={t} className="btn btn-sm" onClick={() => addBlock(t)}>+ {BLOCK_LABEL[t]}块</button>)}</div></Card>}
        {previewOnly && <Card title="预览"><MediaBlockView blocks={blocks} /></Card>}
        {!previewOnly && <Card title={`内容块（${blocks.length}）`} meta="上移/下移调整顺序；图片用 Data URL，音视频用本地对象 URL">
          <div className="stack">{blocks.map((b, i) => <div key={b.id} style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: 12 }}>
            <div className="between"><b>{i + 1}. {BLOCK_LABEL[b.type]}</b><div className="btn-row"><button className="btn btn-sm" disabled={i === 0} onClick={() => moveBlock(b.id, -1)}>上移</button><button className="btn btn-sm" disabled={i === blocks.length - 1} onClick={() => moveBlock(b.id, 1)}>下移</button><button className="btn btn-sm btn-danger" onClick={() => setBlocks((x) => x.filter((y) => y.id !== b.id))}>删除</button></div></div>
            {(b.type === 'heading' || b.type === 'text') && <Field label={BLOCK_LABEL[b.type]}><textarea className="textarea" style={{ minHeight: b.type === 'heading' ? 48 : 90 }} value={b.text ?? ''} onChange={(e) => patchBlock(b.id, { text: e.target.value })} /></Field>}
            {(b.type === 'image' || b.type === 'video' || b.type === 'audio') && <div className="stack" style={{ marginTop: 8 }}><Field label="本地文件"><input className="input" type="file" accept={b.type === 'image' ? 'image/*' : b.type === 'video' ? 'video/*' : 'audio/*'} onChange={(e) => readFile(b.id, e.target.files?.[0], b.type as 'image' | 'video' | 'audio')} /></Field><Field label="或填写 URL"><input className="input" value={b.url ?? ''} onChange={(e) => patchBlock(b.id, { url: e.target.value })} placeholder={b.type === 'image' ? 'data:image/... 或 https://...' : 'https://...'} /></Field><Field label="说明"><input className="input" value={b.caption ?? ''} onChange={(e) => patchBlock(b.id, { caption: e.target.value })} /></Field></div>}
            {b.type === 'quiz' && <div className="stack" style={{ marginTop: 8 }}><Field label="题干"><input className="input" value={b.text ?? ''} onChange={(e) => patchBlock(b.id, { text: e.target.value })} /></Field><Field label="选项（逗号分隔）"><input className="input" value={(b.options ?? []).join(',')} onChange={(e) => { const options = e.target.value.split(',').map((s) => s.trim()).filter(Boolean); patchBlock(b.id, { options, answer: options.includes(b.answer ?? '') ? b.answer : options[0] ?? '' }); }} /></Field><Field label="参考答案"><select className="select" value={b.answer ?? ''} onChange={(e) => patchBlock(b.id, { answer: e.target.value })}>{(b.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}</select></Field></div>}
          </div>)}</div>
          {!blocks.length && <StateView kind="empty" title="还没有内容块" description="使用上方按钮插入标题/正文/图片/视频/录音/测验块。" />}
        </Card>}
        <div className="form-actions"><div><b>保存内容</b><div className="caption">保存后重进可还原块顺序与内容。</div></div><div className="btn-row"><Link className="btn" to={`/c/${cid}/content/media`}>取消</Link><button className="btn btn-primary" disabled={busy || !valid} onClick={save}>{busy ? '保存中…' : isNew ? '创建内容' : '保存内容'}</button></div></div>
      </div>
      {!previewOnly && <div className="stack"><Card title="实时预览"><MediaBlockView blocks={blocks} /></Card></div>}
    </div>
  </div>;
}

function fmtDate(iso?: string) { if (!iso) return '—'; try { return new Date(iso).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }); } catch { return iso; } }
