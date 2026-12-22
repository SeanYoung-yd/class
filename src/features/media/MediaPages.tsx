import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '@/api/api';
import { request } from '@/api/client';
import { VIDEO_LIMIT } from '../video/uploadVideo';
import { useVideoUpload } from '../video/useVideoUpload';
import { useSession } from '@/app/session';
import { parentPage } from '@/app/navigation';
import { PageHeader, Card, Loading, StateView, InfoNote, Field, Modal, cx, useToast, FileDropzone } from '@/components/ui';
import { useAsyncAction, useCid, go } from '../common';
import { MediaPlayer, fmt } from '@/renderers/MediaPlayer';
import { parsePptx } from './pptx/parsePptx';
import { SlideView } from './pptx/SlideView';
import { Recorder } from './Recorder';
import { ResourceMetadata } from './ResourceMetadata';
import { useMediaUrl } from './useMediaUrl';
import { putMedia } from '@/lib/mediaStore';
import type { MediaBlock, MediaBlockType, PptxDeck, PptxSlide, SlideDeck } from '@/types/domain';
import './courseContent.css';

function CourseDeckPreview({ href, pageCount }: { href: string; pageCount: number }) {
  return <div className="thumb-grid media-deck-pages" role="group" aria-label="课件页卡预览">
    {Array.from({ length: Math.min(8, pageCount) }, (_, i) => (
      <Link key={i} className="thumb" to={`${href}?page=${i + 1}`} aria-label={`查看第 ${i + 1} 页`}>
        <span className="thumb-img">{i + 1}</span>
      </Link>
    ))}
  </div>;
}

export function MediaPage() {
  const cid = useCid();
  const queryClient = useQueryClient();
  const decks = useQuery<Omit<SlideDeck, 'pages'>[]>({ queryKey: ['decks', cid], queryFn: () => api.media.decks(cid) });
  const pptx = useQuery<Omit<PptxDeck, 'slides'>[]>({ queryKey: ['pptx-decks', cid], queryFn: () => api.media.pptxDecks(cid) });
  const micro = useQuery({ queryKey: ['microcourses', cid], queryFn: () => api.media.microcourses(cid) });
  const videos = useQuery({ queryKey: ['video-assets', cid], queryFn: () => request<{ id: string; taskPointId: string; name: string; file: unknown }[]>('GET', `/courses/${cid}/media/video-assets`) });
  const docs = useQuery({ queryKey: ['media-docs', cid], queryFn: () => api.media.docs(cid) });
  const { push } = useToast();
  const [uploadOpen, setUploadOpen] = useState(false); const [uploading, setUploading] = useState(false); const [uploadError, setUploadError] = useState('');
  const nav = useNavigate();
  if (decks.isLoading || micro.isLoading || docs.isLoading || pptx.isLoading || videos.isLoading) return <Loading />;
  if (decks.isError || micro.isError || docs.isError || pptx.isError || videos.isError) return <StateView kind="error" />;
  const slideDecks = decks.data ?? [];
  const pptxDecks = pptx.data ?? [];
  const deckCount = slideDecks.length + pptxDecks.length;
  async function upload(file: File) {
    setUploading(true); setUploadError('');
    try {
      const parsed = await parsePptx(file);
      const sourceKey = newBlockId();
      const stored = await putMedia(sourceKey, file);
      if (!stored.persisted) throw new Error('本地存储空间不足，无法保存原课件');
      const r: any = await api.media.uploadPptx(cid, { name: file.name.replace(/\.pptx$/i, ''), slides: parsed.slides, limitations: parsed.limitations, sourceKey });
      void queryClient.invalidateQueries({ queryKey: ['pptx-decks', cid] });
      void queryClient.invalidateQueries({ queryKey: ['course-overview', cid] });
      push('success', `课件已上传，共 ${parsed.slides.length} 页`);
      setUploadOpen(false); nav(`/c/${cid}/content/media/decks/${r.deck.id}`);
    } catch (e: any) { setUploadError(e?.message ?? '课件解析失败，请检查文件'); }
    finally { setUploading(false); }
  }
  return <div>
    <PageHeader eyebrow="内容资源" title="富媒体课程制作" actions={<>
      <button className="btn btn-primary" onClick={() => go(`/c/${cid}/content/media/docs/new`)}>新建内容</button>
      <Link className="btn" to={`/c/${cid}/content/media/docs/new?recording=1`}>录制课程音频</Link>
    </>} />
    <div className="grid course-content-split">
      <div className="stack">
        <Card title="可编辑富媒体内容" meta={`${docs.data?.length ?? 0} 篇`}>
          {docs.data?.length ? <ul className="media-resource-list">{docs.data.map((doc) => <li key={doc.id}>
            <div><b>{doc.name}</b><div className="caption">{doc.blocks?.length ?? 0} 个内容块 · {doc.id}</div></div>
            <span className={doc.status === 'draft' ? 'tag gray' : 'tag green'}>{doc.status === 'draft' ? '未发布' : '已发布'}</span>
            <Link className="btn btn-sm" to={`/c/${cid}/content/media/docs/${doc.id}`}>{doc.status === 'draft' ? '继续编辑' : '查看/编辑'}</Link>
          </li>)}</ul> : <StateView kind="empty" title="暂无内容" description="可以新建图文内容或录制课程音频。" />}
        </Card>
        <Card title="课程课件" meta={`共 ${deckCount} 份`} actions={<button className="btn" onClick={() => setUploadOpen(true)}>上传 PPTX 课件</button>}>
          {deckCount ? <ul className="media-resource-list media-deck-list">
            {slideDecks.map((deck) => <li key={deck.id}>
              <div className="media-deck-summary">
                <div><b>{deck.name}</b><div className="caption">{deck.pageCount} 页 · 学生可读第 {deck.startPage}–{deck.endPage} 页</div></div>
                <span className="tag blue">图文课件</span>
                <Link className="btn btn-sm" to={`/c/${cid}/content/media/decks/${deck.id}`}>逐页查看</Link>
              </div>
              <CourseDeckPreview href={`/c/${cid}/content/media/decks/${deck.id}`} pageCount={deck.pageCount} />
            </li>)}
            {pptxDecks.map((deck) => <li key={deck.id}>
              <div className="media-deck-summary">
                <div><b>{deck.name}</b><div className="caption">{deck.pageCount} 页 · {fmtDate(deck.uploadedAt)}</div></div>
                <span className="tag blue">PPTX</span>
                <Link className="btn btn-sm" to={`/c/${cid}/content/media/decks/${deck.id}`}>逐页查看</Link>
              </div>
              <CourseDeckPreview href={`/c/${cid}/content/media/decks/${deck.id}`} pageCount={deck.pageCount} />
            </li>)}
          </ul> : <StateView kind="empty" title="暂无课程课件" description="上传 PPTX 后可逐页阅读。" />}
        </Card>
        <ResourceMetadata cid={cid} rows={[
          ...(videos.data ?? []).map((video) => ({ id: video.taskPointId, label: video.name, kind: '视频' })),
          ...(micro.data?.items ?? []).map((video: { id: string; name: string }) => ({ id: video.id, label: video.name, kind: '微课' })),
          { id: 'DECK-001-QUIZ', label: '章节测验', kind: '章节测验' },
          ...slideDecks.map((d) => ({ id: d.id, label: d.name, kind: '电子书' })),
          ...pptxDecks.map((d) => ({ id: d.id, label: d.name, kind: '文档' })),
          ...(docs.data ?? []).flatMap((doc) => [{ id: doc.id, label: doc.name, kind: '文档' }, ...(doc.blocks ?? []).filter((b: MediaBlock) => b.type === 'audio' || b.type === 'video' || b.type === 'quiz').map((b: MediaBlock) => ({ id: b.id, label: b.caption || b.text || BLOCK_LABEL[b.type], kind: BLOCK_LABEL[b.type] }))])
        ]} />
      </div>
      <div className="stack">
        <Card title="视频任务点">
          <ul className="media-resource-list">{videos.data?.map((video) => <li key={video.id}>
            <div><b>{video.name}</b><div className="caption">{video.file ? '已上传' : '素材待上传'}</div></div>
            <Link className="btn btn-sm" to={`/c/${cid}/content/media/video/${video.taskPointId}`}>打开</Link>
          </li>)}</ul>
        </Card>
        {micro.data?.items?.map((m: any) => <Card key={m.id} title="微课：现场保护要点" meta={`${fmt(m.durationSec)} · ${m.subtitles ? '含字幕' : '无字幕'} · ${m.versions?.length ?? 1} 个版本`} actions={<span className={m.file ? 'tag blue' : 'tag gray'}>{m.file ? '已上传' : '素材待上传'}</span>}>
          <Link className="btn" to={`/c/${cid}/content/media/microcourse`}>打开微课</Link>
        </Card>)}
        <Card title="章节测验块" meta="已插入第 8 页" actions={<span className="tag green">已关联</span>}>
          <div className="stack"><p className="caption">测验作答写入学习记录，教师可查看结果。</p><div><Link className="btn" to={`/c/${cid}/content/media/decks/DECK-001`}>查看测验</Link></div></div>
        </Card>
      </div>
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
  const cid = useCid();
  const { did = 'DECK-001' } = useParams();
  const [params] = useSearchParams();
  const page = Number(params.get('page'));
  const requestedPage = Number.isSafeInteger(page) && page > 0 ? page : 1;
  return <DeckReader key={`${cid}/${did}/${requestedPage}`} requestedPage={requestedPage} />;
}

function DeckReader({ requestedPage }: { requestedPage: number }) {
  const cid = useCid(); const { did = 'DECK-001' } = useParams(); const user = useSession((s) => s.user);
  const isPptx = did.startsWith('PPTX-');
  const q = useQuery({ queryKey: ['deck', cid, did], queryFn: () => isPptx ? api.media.pptxDeck(cid, did) : api.media.deck(cid, did) });
  const { run, busy } = useAsyncAction();
  const [currentPage, setPageNo] = useState(requestedPage); const [full, setFull] = useState(false); const [start, setStart] = useState(1); const [end, setEnd] = useState(8); const [answer, setAnswer] = useState(''); const [quizResult, setQuizResult] = useState<any>(null);
  useEffect(() => {
    if (!q.data) return;
    if (isPptx) { setStart(1); setEnd(q.data.pageCount); }
    else { setStart(q.data.startPage); setEnd(q.data.endPage); }
  }, [q.data, isPptx]);
  const pptxSource = useMediaUrl(q.data?.sourceKey ? `local-media:${q.data.sourceKey}` : undefined);
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const d = q.data;
  const pageNo = Math.min(currentPage, d.pageCount);
  const isStudent = user?.role === 'student';
  if (isPptx) {
    const slide = d.slides.find((s: PptxSlide) => s.pageNo === pageNo);
    return <div>
      <PageHeader eyebrow="内容资源 · PPTX 课件" title={d.name} id={did} sub={`${d.pageCount} 页 · PPTX 逐页阅读 · 缩略图导航`} actions={<><button className="btn" onClick={() => setFull(true)}>全屏</button>{pptxSource && <a className="btn" href={pptxSource} download={`${d.name}.pptx`}>下载原课件</a>}<Link className="btn" to={isStudent ? `/c/${cid}/student/tasks` : `/c/${cid}/content/media`}>{isStudent ? '返回学习任务' : '返回富媒体'}</Link></>} />
      <div className="grid course-content-split">
        <div className="stack">
          <Card title={`第 ${pageNo} 页`} meta={`${pageNo}/${d.pageCount}`} actions={<div className="row"><button className="btn btn-sm" disabled={pageNo <= 1} onClick={() => setPageNo(pageNo - 1)}>上一页</button><button className="btn btn-sm" disabled={pageNo >= d.pageCount} onClick={() => setPageNo(pageNo + 1)}>下一页</button></div>}>
            <SlideView slide={slide} />
          </Card>
          <Card title="缩略图">{d.slides.map((s: PptxSlide) => <button key={s.pageNo} className={cx('thumb', pageNo === s.pageNo && 'active')} onClick={() => setPageNo(s.pageNo)} style={{ display: 'inline-block', width: 120, marginRight: 6 }}><div className="thumb-img">{s.pageNo}<br />{s.title.slice(0, 8)}</div></button>)}</Card>
        </div>
        <div className="stack">
          <details className="card card-pad"><summary>课件兼容性</summary><p>文本、图片与表格按原位置阅读。复杂动画、母版主题与艺术字请下载原课件查看。</p></details>
          <Card title="课件信息"><div className="rp-stat"><span>页数</span><b>{d.pageCount}</b></div><div className="rp-stat"><span>上传时间</span><b>{fmtDate(d.uploadedAt)}</b></div></Card>
        </div>
      </div>
      <Modal open={full} title={`全屏 · 第 ${pageNo} 页`} onClose={() => setFull(false)} wide footer={<button className="btn" onClick={() => setFull(false)}>退出全屏</button>}>
        <SlideView slide={slide} />
      </Modal>
    </div>;
  }
  const page = d.pages.find((p: any) => p.pageNo === pageNo); const outside = pageNo < d.startPage || pageNo > d.endPage;
  return <div>
    <PageHeader eyebrow="内容资源 · 图文课件" title={d.name} id={did} sub={`${d.pageCount} 页 · 图文课件`} actions={<><span className="tag">只读课件</span><button className="btn" onClick={() => setFull(true)}>全屏</button><Link className="btn" to={isStudent ? `/c/${cid}/student/tasks` : `/c/${cid}/content/media`}>{isStudent ? '返回学习任务' : '返回富媒体'}</Link></>} />
    <div className="grid course-content-split">
      <div className="stack">
        <Card title={`第 ${pageNo} 页`} meta={outside ? '页码范围外：置灰不可读' : '当前可读'} actions={<div className="row"><button className="btn btn-sm" disabled={pageNo <= 1} onClick={() => setPageNo(pageNo - 1)}>上一页</button><span className="caption">{pageNo}/{d.pageCount}</span><button className="btn btn-sm" disabled={pageNo >= d.pageCount} onClick={() => setPageNo(pageNo + 1)}>下一页</button></div>}>
          <div className={cx('slide-stage', outside && 'grayed')}>
            <div style={{ fontSize: 12, color: 'var(--color-secondary)', letterSpacing: '.08em' }}>EDUCOURSE · 刑事侦查学</div>
            <h2>{page?.title}</h2>
            {(page?.body ?? []).map((b: string, i: number) => <p key={i}>· {b}</p>)}
            <div className="slide-foot"><span>第 {pageNo} 页</span><span>{page?.imageHint ?? ''}</span></div>
          </div>
          {outside && <div className="notice warn" style={{ marginTop: 10 }}>第 {pageNo} 页在页码范围 {d.startPage}–{d.endPage} 之外，学生端置灰不可读；教师可调整范围。</div>}
          {page?.quizId && <div className="card card-pad" style={{ marginTop: 10 }}><b>章节测验</b><div className="row" style={{ marginTop: 8 }}>{['A 现场保护是第一步','B 先清理现场','C 等待媒体到场'].map((opt) => <label key={opt} className="check"><input type="radio" name="deck-quiz" checked={answer === opt.slice(0, 1)} onChange={() => setAnswer(opt.slice(0, 1))} />{opt}</label>)}</div><button className="btn btn-sm" style={{ marginTop: 8 }} disabled={!answer} onClick={async () => { const r = await run(() => api.media.quizResponse(cid, did, answer), '测验已提交，记录已生成'); if (r) setQuizResult(r); }}>提交测验</button>{quizResult && <div className="notice success" style={{ marginTop: 8 }}>{quizResult.correct ? '回答正确' : '正确答案为 A'}。作答已记录。</div>}</div>}
        </Card>
        <Card title="缩略图"><div className="thumb-grid">{d.pages.map((p: any) => <button key={p.pageNo} className={cx('thumb', pageNo === p.pageNo && 'active')} onClick={() => setPageNo(p.pageNo)}><div className="thumb-img">{p.pageNo}<br />{p.title}</div><div className="caption" style={{ marginTop: 3 }}>{p.pageNo < d.startPage || p.pageNo > d.endPage ? '范围外' : p.title}</div></button>)}</div></Card>
      </div>
      <div className="stack">
        <Card title="页码范围" meta="范围外置灰">
          <div className="grid grid-2"><Field label="起始页"><input className="input" type="number" min={1} max={d.pageCount} value={start} onChange={(e) => setStart(Number(e.target.value))} disabled={isStudent} /></Field><Field label="结束页"><input className="input" type="number" min={1} max={d.pageCount} value={end} onChange={(e) => setEnd(Number(e.target.value))} disabled={isStudent} /></Field></div>
          {!isStudent && <button className="btn btn-primary" style={{ marginTop: 10, width: '100%' }} disabled={busy} onClick={() => run(() => api.media.setRange(cid, did, start, end), '页码范围已保存').then(() => q.refetch())}>保存页码范围</button>}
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
  const { pathname, search } = useLocation();
  const user = useSession((state) => state.user);
  const { push } = useToast();
  const [uploadOpen, setUploadOpen] = useState(false);
  const { start: startUpload, requestClose, progress: uploadProgress, error: uploadError, saving, clearError } = useVideoUpload();
  const q = useQuery({ queryKey: ['microcourses', cid, kpId], queryFn: () => api.media.microcourses(cid, kpId ?? undefined) });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  const item = q.data.items[0];
  const teacher = user?.role === 'teacher' || user?.role === 'maintenance';
  const relatedName = q.data.knowledgePoint?.name;
  const back = <Link className="btn" to={parentPage(pathname, user?.role === 'student', search)!}>{kpId ? '返回知识图谱' : user?.role === 'student' ? '返回学习任务' : '返回富媒体'}</Link>;
  if (!item) return <div><PageHeader eyebrow="内容资源 · 微课" title={relatedName ?? '微课'} actions={back} /><StateView kind="empty" title="暂无微课" description={relatedName ? '该知识点尚未关联微课。' : '课程尚未上传微课。'} /></div>;
  function upload(file: File) {
    void startUpload(item.id, file, async (uploaded) => {
      await request('POST', `/courses/${cid}/media/microcourses/${item.id}/replace`, uploaded);
      setUploadOpen(false); q.refetch(); push('success', '微课视频已保存');
    });
  }
  const closeUpload = () => requestClose(() => setUploadOpen(false));
  return <div>
    <PageHeader eyebrow="内容资源 · 微课" title={item.name} sub={relatedName ? `关联知识点 · ${relatedName}` : '微课建议时长 5–15 分钟'} actions={<>{back}{teacher && <button className="btn btn-primary" onClick={() => { clearError(); setUploadOpen(true); }}>上传微课</button>}</>} />
    <MediaPlayer asset={item} title={item.name} />
    <Modal open={uploadOpen} title="上传微课" onClose={closeUpload} closeDisabled={saving} footer={<button className="btn" disabled={saving} onClick={closeUpload}>取消</button>}>
      <FileDropzone accept=".mp4,.webm" maxSize={VIDEO_LIMIT} onFile={upload} label="拖入微课视频或点击选择" hint="支持 MP4 或 WebM，单个文件不超过 500MB" progress={uploadProgress?.percent} progressText={uploadProgress?.text} error={uploadError} disabled={!!uploadProgress} />
    </Modal>
  </div>;
}

type RichBlockType = MediaBlockType | 'ebook';
type RichBlock = Omit<MediaBlock, 'type'> & { type: RichBlockType };
const BLOCK_LABEL: Record<RichBlockType, string> = { heading: '标题', text: '正文', image: '图片', video: '视频', audio: '录音', quiz: '章节测验', ebook: '电子书' };
function FileBlock({ block }: { block: RichBlock }) {
  const source = useMediaUrl(block.url);
  const url = /^(data:image\/|blob:|https?:\/\/)/.test(source ?? '') ? source : undefined;
  if (!url) return <div className="notice">{block.caption || '素材待上传'}</div>;
  if (block.type === 'image') return <figure style={{ margin: 0 }}><img src={url} alt={block.caption || '内容图片'} style={{ maxWidth: '100%', borderRadius: 8 }} />{block.caption && <figcaption className="caption">{block.caption}</figcaption>}</figure>;
  if (block.type === 'video') return <video controls src={url} style={{ width: '100%', maxHeight: 340 }} />;
  if (block.type === 'audio') return <audio controls src={url} style={{ width: '100%' }} />;
  return <a className="btn" href={url} target="_blank" rel="noreferrer">阅读电子书</a>;
}
export function MediaBlockView({ blocks, cid }: { blocks: RichBlock[]; cid?: string }) {
  return <div className="stack" style={{ gap: 12 }}>
    {blocks.map((b) => <div key={b.id}>
      {b.type === 'heading' && <h2>{b.text}</h2>}
      {b.type === 'text' && <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.8 }}>{b.text}</p>}
      {b.type === 'ebook' && b.url?.startsWith('course-deck:') && cid ? <Link className="btn" to={`/c/${cid}/content/media/decks/${b.url.slice('course-deck:'.length)}`}>{b.caption || '打开电子书'}</Link> : ['image', 'video', 'audio', 'ebook'].includes(b.type) && <FileBlock block={b} />}
      {b.type === 'quiz' && <InlineQuiz block={b} />}
    </div>)}
  </div>;
}
function InlineQuiz({ block }: { block: RichBlock }) {
  const [picked, setPicked] = useState('');
  const [checked, setChecked] = useState(false);
  return <div className="card card-pad" style={{ boxShadow: 'none' }}><b>章节测验</b><p>{block.text}</p><div className="stack" style={{ gap: 4 }}>{block.options?.map((option) => <label key={option} className="check"><input type="radio" name={block.id} checked={picked === option} onChange={() => { setPicked(option); setChecked(false); }} />{option}</label>)}</div><button className="btn btn-sm" style={{ marginTop: 8 }} disabled={!picked} onClick={() => setChecked(true)}>检查答案</button>{checked && <p role="status">{picked === block.answer ? '回答正确' : `参考答案：${block.answer}`}</p>}</div>;
}

let blockSeq = 0;
function newBlockId() { blockSeq += 1; const uuid = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now().toString(36)}-${blockSeq}`; return `BLK-${uuid}`; }

type MediaDraft = { name: string; blocks: RichBlock[] };
const historyDrafts = new Map<string, MediaDraft>();

export function MediaEditorPage() {
  const cid = useCid();
  const { did = 'new' } = useParams();
  const location = useLocation();
  const [params] = useSearchParams();
  const user = useSession((state) => state.user);
  const isNew = did === 'new';
  const q = useQuery({ queryKey: ['media-doc', cid, did], queryFn: () => api.media.doc(cid, did), enabled: !isNew });
  if (!isNew && q.isLoading) return <Loading />;
  if (!isNew && (q.isError || !q.data)) return <StateView kind="error" description={q.error instanceof Error ? q.error.message : undefined} />;
  if (user?.role === 'student') return <div><PageHeader title={q.data?.name ?? '课程内容'} actions={<Link className="btn" to={`/c/${cid}/student/tasks`}>返回学习任务</Link>} /><Card><MediaBlockView blocks={q.data?.blocks ?? []} cid={cid} /></Card></div>;
  const recording = isNew && params.has('recording');
  const initial: MediaDraft = q.data ? { name: q.data.name, blocks: q.data.blocks ?? [] } : {
    name: '新建富媒体内容',
    blocks: [recording ? { id: 'BLK-N1', type: 'audio' } : { id: 'BLK-N1', type: 'heading', text: '课程内容' }],
  };
  const draftKey = `${user?.userId}:${location.key}:${location.pathname}${location.search}`;
  return <MediaEditor key={draftKey} cid={cid} did={did} draftKey={draftKey} initial={initial} status={q.data?.status} />;
}

function MediaEditor({ cid, did, draftKey, initial, status }: {
  cid: string; did: string; draftKey: string; initial: MediaDraft; status?: 'draft' | 'published';
}) {
  const nav = useNavigate();
  const isNew = did === 'new';
  const [restored] = useState(() => historyDrafts.get(draftKey));
  const [baseline, setBaseline] = useState(initial);
  const [name, setName] = useState(restored?.name ?? initial.name);
  const [blocks, setBlocks] = useState(restored?.blocks ?? initial.blocks);
  const [previewOnly, setPreviewOnly] = useState(false);
  const [fileError, setFileError] = useState('');
  const [writing, setWriting] = useState(false);
  const [recordedBlockId, setRecordedBlockId] = useState<string>();
  const saveButton = useRef<HTMLButtonElement>(null);
  const deckOptions = useQuery({ queryKey: ['decks', cid], queryFn: () => api.media.decks(cid) });
  const { run, busy, error } = useAsyncAction();
  const dirty = name !== baseline.name || (blocks !== baseline.blocks && JSON.stringify(blocks) !== JSON.stringify(baseline.blocks));

  useEffect(() => {
    if (dirty) historyDrafts.set(draftKey, { name, blocks });
    else historyDrafts.delete(draftKey);
  }, [blocks, dirty, draftKey, name]);

  useEffect(() => {
    if (!dirty && !writing) return;
    function warnBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    function warnBeforeLink(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
      const url = new URL(link.href);
      if (url.origin !== window.location.origin || url.pathname !== window.location.pathname || !url.hash.startsWith('#/') || url.hash === window.location.hash) return;
      if (!window.confirm('当前内容尚未保存。离开后将丢弃本次修改，确定离开吗？')) {
        event.preventDefault();
        return;
      }
      historyDrafts.delete(draftKey);
    }
    window.addEventListener('beforeunload', warnBeforeUnload);
    document.addEventListener('click', warnBeforeLink, true);
    return () => {
      window.removeEventListener('beforeunload', warnBeforeUnload);
      document.removeEventListener('click', warnBeforeLink, true);
    };
  }, [dirty, draftKey, writing]);

  function addBlock(type: RichBlockType) { const id = newBlockId(); const base: RichBlock = type === 'heading' ? { id, type, text: '新标题' } : type === 'text' ? { id, type, text: '新正文' } : type === 'image' ? { id, type, url: '', caption: '图片说明' } : type === 'video' ? { id, type, url: '', caption: '视频说明' } : type === 'audio' || type === 'ebook' ? { id, type, url: '' } : { id, type, text: '新测验题', options: ['选项 A', '选项 B'], answer: '选项 A' }; setBlocks((b) => [...b, base]); }
  function patchBlock(id: string, patch: Partial<RichBlock>) { setBlocks((b) => b.map((x) => x.id === id ? { ...x, ...patch } : x)); }
  function moveBlock(id: string, dir: number) { setBlocks((b) => { const i = b.findIndex((x) => x.id === id); const j = i + dir; if (i < 0 || j < 0 || j >= b.length) return b; const next = [...b]; [next[i], next[j]] = [next[j], next[i]]; return next; }); }
  async function readFile(id: string, file?: File, fromRecorder = false) {
    if (!file) return;
    setFileError('');
    if (file.size > 100 * 1024 * 1024) { setFileError('文件超过 100MB，请压缩后重试'); return; }
    setWriting(true);
    try {
      const stored = await putMedia(newBlockId(), file);
      if (!stored.persisted) { setFileError('本地存储空间不足，请清理浏览器数据后重试'); return; }
      patchBlock(id, { url: `local-media:${stored.storageKey}`, caption: file.name });
      if (fromRecorder) setRecordedBlockId(id);
    } finally { setWriting(false); }
  }
  const incompleteBlock = blocks.find((block) => {
    if (block.type === 'image' || block.type === 'video' || block.type === 'audio' || block.type === 'ebook') return !block.url;
    if (block.type === 'quiz') return (block.options?.length ?? 0) < 2 || !block.answer;
    return !block.text?.trim();
  });
  let incomplete = '';
  if (!name.trim()) incomplete = '请填写内容名称。';
  else if (!blocks.length) incomplete = '请至少添加一个内容块。';
  else if (incompleteBlock?.type === 'audio') incomplete = '请先录制、上传或填写音频地址。';
  else if (incompleteBlock) incomplete = `请补全「${BLOCK_LABEL[incompleteBlock.type]}」块。`;
  const saveLabel = isNew ? '创建内容' : '保存内容';
  let saveStatus = isNew ? '创建后可继续编辑。' : '当前内容已保存。';
  if (writing) saveStatus = '正在添加媒体…';
  else if (incomplete) saveStatus = incomplete;
  else if (dirty) saveStatus = restored ? '已恢复本次会话中尚未保存的修改。' : '当前修改尚未保存。';
  async function save(status?: 'draft' | 'published') {
    if (incomplete || writing || busy) return;
    const content = { name, blocks };
    const doc = isNew
      ? await run(() => api.media.createDoc(cid, content), '内容已创建')
      : await run(() => api.media.saveDoc(cid, did, { ...content, status }), '已保存');
    if (!doc) return;
    historyDrafts.delete(draftKey);
    if (isNew) {
      nav(`/c/${cid}/content/media/docs/${doc.id}`);
      return;
    }
    const saved = { name: doc.name, blocks: doc.blocks };
    setName((current) => current === content.name ? saved.name : current);
    setBlocks((current) => current === content.blocks ? saved.blocks : current);
    setBaseline(saved);
    setRecordedBlockId(undefined);
  }
  return <div>
    <PageHeader eyebrow="内容资源 · 富媒体编辑器" title={isNew ? '新建富媒体内容' : name} id={isNew ? undefined : did} sub="插入课程内容，调整顺序并预览学习页面。" actions={<><button className="btn" onClick={() => setPreviewOnly((v) => !v)}>{previewOnly ? '返回编辑' : '预览模式'}</button><Link className="btn" to={`/c/${cid}/content/media`}>返回富媒体</Link></>} />
    {(error || fileError) && <div className="notice danger" style={{ marginBottom: 12 }}>{error || fileError}</div>}
    <div className="card media-editor-actions">
      <p id="media-save-status" role="status">{saveStatus}</p>
      <div className="btn-row">
        <button ref={saveButton} className="btn btn-primary" disabled={busy || writing || !!incomplete} aria-describedby="media-save-status" onClick={() => void save()}>{busy ? '保存中…' : saveLabel}</button>
        {!isNew && <button className="btn" disabled={busy || writing || !!incomplete} onClick={() => void save(status === 'published' ? 'draft' : 'published')}>{status === 'published' ? '取消发布' : '发布给学生'}</button>}
      </div>
    </div>
    <div className={cx('grid', !previewOnly && 'course-content-split')}>
      <div className="stack">
        {!previewOnly && <Card title="内容信息"><Field label="内容名称"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field></Card>}
        {previewOnly && <Card title="预览"><MediaBlockView blocks={blocks} cid={cid} /></Card>}
        {!previewOnly && <Card title={`内容块（${blocks.length}）`}>
          <div className="btn-row media-block-toolbar" role="group" aria-label="添加内容块">{(['heading', 'text', 'image', 'video', 'audio', 'ebook', 'quiz'] as RichBlockType[]).map((t) => <button key={t} type="button" className="btn btn-sm" onClick={() => addBlock(t)}>+ {BLOCK_LABEL[t]}块</button>)}</div>
          <div className="stack">{blocks.map((b, i) => <div key={b.id} className="media-editor-block">
            <div className="media-editor-block-header"><b>{i + 1}. {BLOCK_LABEL[b.type]}</b><div className="btn-row"><button className="btn btn-sm" disabled={i === 0} onClick={() => moveBlock(b.id, -1)}>上移</button><button className="btn btn-sm" disabled={i === blocks.length - 1} onClick={() => moveBlock(b.id, 1)}>下移</button><button className="btn btn-sm btn-danger" onClick={() => { if (confirm('删除该内容块？保存后该块将从课程内容移除。')) setBlocks((x) => x.filter((y) => y.id !== b.id)); }}>删除</button></div></div>
            {(b.type === 'heading' || b.type === 'text') && <Field label={BLOCK_LABEL[b.type]}><textarea className="textarea" style={{ minHeight: b.type === 'heading' ? 48 : 90 }} value={b.text ?? ''} onChange={(e) => patchBlock(b.id, { text: e.target.value })} /></Field>}
            {(b.type === 'image' || b.type === 'video' || b.type === 'audio') && <div className="stack" style={{ marginTop: 8 }}>
              {b.type === 'audio' && <Recorder onRecord={(file) => readFile(b.id, file, true)} />}
              {b.id === recordedBlockId && <div className="notice success" role="status">
                录音已添加。请点击「{saveLabel}」保存。
                {!incomplete && <button className="link-btn" type="button" onClick={() => saveButton.current?.focus()}>前往保存</button>}
              </div>}
              <Field label="本地文件"><input className="input" type="file" accept={b.type === 'image' ? 'image/*' : b.type === 'video' ? 'video/*' : 'audio/*'} onChange={(e) => readFile(b.id, e.target.files?.[0])} /></Field>
              <Field label="外部媒体地址"><input className="input" value={b.url?.startsWith('local-media:') ? '' : b.url ?? ''} onChange={(e) => patchBlock(b.id, { url: e.target.value })} placeholder={b.type === 'image' ? 'data:image/... 或 https://...' : 'https://...'} /></Field>
              <Field label="说明"><input className="input" value={b.caption ?? ''} onChange={(e) => patchBlock(b.id, { caption: e.target.value })} /></Field>
            </div>}
            {b.type === 'ebook' && <Field label="选择课程电子书"><select className="select" value={b.url ?? ''} onChange={(e) => { const selected = deckOptions.data?.find((d) => `course-deck:${d.id}` === e.target.value); patchBlock(b.id, { url: e.target.value, caption: selected?.name }); }}><option value="">请选择</option>{deckOptions.data?.map((d) => <option key={d.id} value={`course-deck:${d.id}`}>{d.name}</option>)}</select></Field>}
            {b.type === 'quiz' && <div className="stack" style={{ marginTop: 8 }}><Field label="题干"><input className="input" value={b.text ?? ''} onChange={(e) => patchBlock(b.id, { text: e.target.value })} /></Field><Field label="选项（逗号分隔）"><input className="input" value={(b.options ?? []).join(',')} onChange={(e) => { const options = e.target.value.split(',').map((s) => s.trim()).filter(Boolean); patchBlock(b.id, { options, answer: options.includes(b.answer ?? '') ? b.answer : options[0] ?? '' }); }} /></Field><Field label="参考答案"><select className="select" value={b.answer ?? ''} onChange={(e) => patchBlock(b.id, { answer: e.target.value })}>{(b.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}</select></Field></div>}
          </div>)}</div>
          {!blocks.length && <StateView kind="empty" title="还没有内容块" description="使用上方按钮插入标题/正文/图片/视频/录音/测验块。" />}
        </Card>}
      </div>
      {!previewOnly && <div className="stack"><Card title="实时预览"><MediaBlockView blocks={blocks} cid={cid} /></Card></div>}
    </div>
  </div>;
}

function fmtDate(iso?: string) { if (!iso) return '—'; try { return new Date(iso).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }); } catch { return iso; } }
