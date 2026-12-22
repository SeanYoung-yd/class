import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '@/api/api';
import { parentPage } from '@/app/navigation';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, Field, cx, FileDropzone, ConfirmDialog } from '@/components/ui';
import { useAsyncAction, useCid } from '../common';
import { ModelScene, readModelFile, type TeachingHotspot, type ModelAnimation } from '@/renderers/three/ModelViewer';
import { loadEditor, newEditorId, readEditor, safeMediaUrl, saveEditor } from '@/renderers/three/editorStorage';
import { getMedia, putMedia } from '@/lib/mediaStore';
import type { Model3D } from '@/types/domain';
import { getBundledModelFile, isTeachingModel, PUBLIC_MODEL_CATEGORIES, TEACHING_EQUIPMENT_CATEGORY } from '@/data/teaching-models';
import { ModelGenerateDialog } from './ModelGenerateDialog';
import type { ModelInspection } from '@/renderers/three/ModelInspection';
import type { RenderedPart } from '@/renderers/three/ModelGeometry';
import type { ModelEmbed, ModelPartLabel } from '@/domain/model3d';
import { ModelEmbedDialog } from './ModelEmbedDialog';
import { HotspotContent } from './HotspotContent';
import '../portal/exhibition.css';

const CATEGORIES = [...new Set([
  TEACHING_EQUIPMENT_CATEGORY, '痕迹物证', '现场重建', '工具痕迹', '生物物证', ...PUBLIC_MODEL_CATEGORIES, 'AI 教学模型'
])];
const BACKGROUNDS = ['深海蓝', '明亮展室', '暖色课堂'];
const PAGE_SIZE = 12;
const MODEL_LIMIT = 40 * 1024 * 1024;

interface ModelSettings {
  background: string;
  fileName?: string;
  storageKey?: string;
  animations: ModelAnimation[];
  interval: number;
}
const INITIAL: ModelSettings = { background: BACKGROUNDS[0], animations: [], interval: 5 };

const hotspotMedia = [
  { url: 'imageUrl', storage: 'imageKey', label: '图片', accept: '.png,.jpg,.jpeg,.webp,.gif' },
  { url: 'videoUrl', storage: 'videoKey', label: '视频', accept: '.mp4,.webm' },
  { url: 'audioUrl', storage: 'audioKey', label: '讲解音频', accept: '.mp3,.wav,.ogg,.m4a' },
] as const;

function partHotspot(part: RenderedPart, label?: ModelPartLabel): TeachingHotspot {
  const { id, name: meshName } = part.descriptor;
  const name = label?.name || (/^(?:mesh|node|object)[\d_. -]*$/i.test(meshName) ? '' : meshName.trim()) || `部件 ${id.slice(5)}`;
  return { ...part.point, id: `hotspot-${id}`, partId: id, name,
    intro: label?.intro || part.intro || `转动模型，观察${name}的形状、位置及其与周围部件的连接。`,
    media: '图文与讲解', narration: true };
}

function useHotspotMedia(url?: string, storageKey?: string) {
  const [objectUrl, setObjectUrl] = useState('');
  useEffect(() => {
    setObjectUrl('');
    if (!storageKey) return;
    let live = true;
    let resolved = '';
    getMedia(storageKey).then((blob) => {
      if (!live || !blob) return;
      resolved = URL.createObjectURL(blob);
      setObjectUrl(resolved);
    });
    return () => {
      live = false;
      if (resolved) URL.revokeObjectURL(resolved);
    };
  }, [storageKey]);
  return storageKey ? objectUrl : safeMediaUrl(url);
}

export function ModelsPage() {
  const cid = useCid();
  const role = useSession((s) => s.user?.role);
  const isTeacher = role === 'teacher' || role === 'maintenance';
  const [params, setParams] = useSearchParams();
  const scope = params.get('scope') === 'course' ? 'course' : 'public';
  const category = params.get('category') ?? '';
  const qtext = params.get('q') ?? '';
  const requestedPage = Number(params.get('page'));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const [generate, setGenerate] = useState<'text' | 'image' | null>(null);
  const q = useQuery({
    queryKey: ['models', cid, scope, category, qtext, page],
    queryFn: () =>
      api.models.list(cid, { scope, category: category || undefined, q: qtext || undefined, page, pageSize: PAGE_SIZE }),
  });
  const total = q.data?.total ?? 0;
  const detailParams = new URLSearchParams(params);
  if (scope === 'public') detailParams.set('public', '1');
  function filter(key: 'category' | 'q', value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    next.delete('page');
    setParams(next, { replace: true });
  }
  function selectPage(nextPage: number) {
    const next = new URLSearchParams(params);
    if (nextPage > 1) next.set('page', String(nextPage)); else next.delete('page');
    setParams(next);
  }
  return (
    <div>
      <PageHeader title="3D 模型库" actions={isTeacher && <>
        <button className="btn btn-primary" onClick={() => setGenerate('text')}>文生 3D</button>
        <button className="btn" onClick={() => setGenerate('image')}>图生 3D</button>
      </>} />
      <div className="btn-row" style={{ marginBottom: 12 }} aria-label="模型范围">
        {([['public', '公共模型'], ['course', '课程模型']] as const).map(([value, label]) =>
          <button key={value} className={cx('btn', scope === value && 'btn-primary')} aria-pressed={scope === value}
            onClick={() => setParams(value === 'course' ? { scope: value } : {})}>{label}</button>
        )}
      </div>
      <div className="filter-bar">
        <Field label="分类">
          <select
            className="select"
            value={category}
            onChange={(e) => filter('category', e.target.value)}
          >
            <option value="">全部分类</option>
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="检索">
          <input
            className="input"
            value={qtext}
            onChange={(e) => filter('q', e.target.value)}
            placeholder="模型名称"
          />
        </Field>
        <button
          className="btn"
          onClick={() => setParams(scope === 'course' ? { scope } : {})}
        >
          清除筛选
        </button>
      </div>
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <StateView kind="error" />
      ) : (
        <>
          <p className="muted">共 {total} 个模型</p>
          {!total ? (
            <StateView kind="empty" />
          ) : (
            <div className="grid grid-4">
              {q.data?.items?.map((m) => (
                <Link
                  key={m.id}
                  to={`/c/${cid}/content/models/${m.id}${detailParams.size ? `?${detailParams}` : ''}`}
                  className="card card-pad"
                  style={{ boxShadow: 'none' }}
                >
                  <b>{m.name}</b>
                  <div className="caption">
                    {m.category} · {m.hotspots.length ? `${m.hotspots.length} 个热点` : `${m.partCount || ''}${m.partCount ? ' 个部件' : '三维模型'}`}
                  </div>
                  <p className="caption" style={{ marginTop: 8 }}>{m.description}</p>
                  {isTeachingModel(m.id) && <span className="tag blue" style={{ marginTop: 8 }}>教学模拟</span>}
                </Link>
              ))}
            </div>
          )}
          {total > PAGE_SIZE && (
            <div className="pagination" style={{ marginTop: 10 }}>
              <span>第 {page} 页</span>
              <span className="spacer" />
              <button className="btn btn-sm" disabled={page <= 1} onClick={() => selectPage(page - 1)}>
                上一页
              </button>
              <button
                className="btn btn-sm"
                disabled={page >= Math.ceil(total / PAGE_SIZE)}
                onClick={() => selectPage(page + 1)}
              >
                下一页
              </button>
            </div>
          )}
        </>
      )}
      {generate && <ModelGenerateDialog key={generate} cid={cid} mode={generate} onClose={() => setGenerate(null)} />}
    </div>
  );
}

export function ModelDetailPage() {
  const cid = useCid();
  const { pathname, search } = useLocation();
  const { mid = 'MODEL-001' } = useParams();
  const [params] = useSearchParams();
  const publicModel = params.get('public') === '1';
  const q = useQuery({ queryKey: ['model', cid, mid, publicModel], queryFn: () => api.models.get(cid, mid, publicModel) });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  return <ModelDetail key={`${cid}/${mid}/${publicModel}`} cid={cid} model={q.data} publicModel={publicModel} backPath={parentPage(pathname, false, search) ?? undefined} />;
}

export function EmbeddedModels({ cid, embeds, onOpen }: {
  cid: string;
  embeds: (ModelEmbed & { name: string })[];
  onOpen?: () => void;
}) {
  const [active, setActive] = useState(() => embeds.find(({ autoplay }) => autoplay)?.modelId ?? '');
  const entry = embeds.find(({ modelId }) => modelId === active);
  const q = useQuery({ queryKey: ['model', cid, active, false], queryFn: () => api.models.get(cid, active), enabled: !!entry });
  return <Card title="交互式 3D 教学模型">
    <div className="stack">
      <div className="btn-row" aria-label="选择教学模型">
        {embeds.map(({ modelId, name }) =>
          <button key={modelId} className={cx('btn', active === modelId && 'btn-primary')}
            aria-pressed={active === modelId} onClick={() => { setActive(modelId); onOpen?.(); }}>{name}</button>
        )}
      </div>
      {entry && (q.isLoading ? <Loading /> : q.data ?
        <ModelDetail key={entry.modelId} cid={cid} model={q.data} embedded autoplay={entry.autoplay} onInteract={onOpen} /> :
        <StateView kind="error" title="模型无法打开" actions={<button className="btn" onClick={() => q.refetch()}>重试</button>} />)}
    </div>
  </Card>;
}

function ModelDetail({ cid, model, publicModel = false, embedded = false, autoplay = false, onInteract, backPath }: {
  cid: string;
  model: Model3D;
  publicModel?: boolean;
  embedded?: boolean;
  autoplay?: boolean;
  onInteract?: () => void;
  backPath?: string;
}) {
  const role = useSession((s) => s.user?.role);
  const isTeacher = role === 'teacher' || role === 'maintenance';
  const canEdit = isTeacher && !publicModel && !embedded;
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { run, busy } = useAsyncAction();
  const sourceId = model.templateId?.startsWith('MODEL-') ? model.templateId : model.id;
  const bundledFile = getBundledModelFile(sourceId);
  const inspectionRef = useRef<ModelInspection>();
  const [scanReady, setScanReady] = useState(false);
  const [lightbox, setLightbox] = useState({ part: '', url: '' });
  const [scannedParts, setScannedParts] = useState(0);
  const [editorReady, setEditorReady] = useState(false);
  const key = `model.${cid}.${model.id}`;
  const mediaPrefix = `model/${cid}/${model.id}`;
  const [settings, setSettings] = useState(() => publicModel ? INITIAL : { ...INITIAL, ...readEditor(key, INITIAL) });
  const [hotspots, setHotspots] = useState<TeachingHotspot[]>(model.hotspots);
  const [selectedId, setSelectedId] = useState<string>();
  const [preview, setPreview] = useState(false);
  const [focusRevision, setFocusRevision] = useState(0);
  const [editing, setEditing] = useState(canEdit && params.get('edit') === '1');
  const [placing, setPlacing] = useState(false);
  const [dragged, setDragged] = useState<string>();
  const [deleting, setDeleting] = useState<TeachingHotspot>();
  const [sourceBlob, setSourceBlob] = useState<Blob | null>(null);
  const [fileError, setFileError] = useState('');
  const [embedOpen, setEmbedOpen] = useState(false);
  const [slideshow, setSlideshow] = useState(autoplay);
  const [repeat, setRepeat] = useState(false);
  const [animation, setAnimation] = useState<{ name: string; repeat: boolean; playing: boolean; revision: number }>();
  useEffect(() => {
    if (publicModel) { setEditorReady(true); return; }
    let active = true;
    void loadEditor(cid, key, INITIAL).then((saved) => { if (active) setSettings({ ...INITIAL, ...saved }); }).catch(() => undefined)
      .finally(() => { if (active) setEditorReady(true); });
    return () => { active = false; };
  }, [cid, key, publicModel]);
  const selected = hotspots.find((h) => h.id === selectedId);
  const hotspotImage = useHotspotMedia(selected?.imageUrl, selected?.imageKey);
  const hotspotVideo = useHotspotMedia(selected?.videoUrl, selected?.videoKey);
  const hotspotAudio = useHotspotMedia(selected?.audioUrl, selected?.audioKey);
  useEffect(() => {
    const inspection = inspectionRef.current;
    if (!preview || !publicModel || !selected?.partId || !inspection) return;
    let active = true;
    let url = '';
    void inspection.thumbnail(selected.partId).then((blob) => {
      if (!blob || !active) return;
      url = URL.createObjectURL(blob);
      setLightbox({ part: selected.partId!, url });
    });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [preview, publicModel, selected?.partId]);

  useEffect(() => {
    if (!editorReady) return;
    const storageKey = settings.storageKey;
    const controller = new AbortController();
    const source = storageKey ? getMedia(storageKey) : bundledFile
      ? fetch(bundledFile, { signal: controller.signal }).then((response) => response.ok ? response.blob() : null)
      : null;
    if (!source) return;
    void source.catch(() => null).then((blob) => {
      if (controller.signal.aborted) return;
      setSourceBlob(blob);
      setFileError(blob ? '' : storageKey ? '上传的模型文件无法读取，请重新上传。' : '内置模型文件暂时无法读取，请刷新页面。');
    });
    return () => controller.abort();
  }, [bundledFile, editorReady, settings.storageKey]);

  useEffect(() => {
    if (!slideshow || !hotspots.length) return;
    const index = hotspots.findIndex((h) => h.id === selectedId);
    const timer = window.setTimeout(
      () => {
        setSelectedId(hotspots[(index + 1) % hotspots.length].id);
        setPreview(true);
      },
      selected ? Math.max(1, selected.dwellSec ?? settings.interval) * 1000 : 0,
    );
    return () => clearTimeout(timer);
  }, [slideshow, hotspots, selectedId, selected?.dwellSec, settings.interval]);

  function select(h: TeachingHotspot, show = true) {
    onInteract?.();
    setSlideshow(false);
    setSelectedId(h.id);
    setPreview(show);
    setFocusRevision((value) => value + 1);
  }
  function updateHotspot(id: string, patch: Partial<TeachingHotspot>) {
    setHotspots((items) => items.map((h) => (h.id === id ? { ...h, ...patch } : h)));
  }
  function moveHotspot(id: string, target: string) {
    setHotspots((items) => {
      const from = items.findIndex((h) => h.id === id);
      const to = items.findIndex((h) => h.id === target);
      if (from < 0 || to < 0 || from === to) return items;
      const result = items.slice();
      result.splice(to, 0, ...result.splice(from, 1));
      return result;
    });
  }
  function addHotspot(point: { x: number; y: number; z: number }) {
    const hotspot = { ...point, id: newEditorId(), name: `知识热点 ${hotspots.length + 1}`, intro: '', media: '图文' };
    if (placing && selected) updateHotspot(selected.id, point);
    else {
      setHotspots((items) => [...items, hotspot]);
      select(hotspot, false);
    }
    setPlacing(false);
  }
  function receiveInspection(inspection?: ModelInspection) {
    inspectionRef.current = inspection;
    setScanReady(!!inspection?.parts.length);
    if (publicModel && !model.hotspots.length && inspection) {
      setHotspots(inspection.parts.filter((part) => !!part.intro).map((part) => partHotspot(part)));
    }
  }
  async function detectHotspots() {
    const inspection = inspectionRef.current;
    if (!inspection?.parts.length) return;
    const detected = await run(async () => {
      const source = inspection.parts;
      const labels = new Map<string, ModelPartLabel>();
      const unlabelled = source.filter(({ intro }) => !intro);
      let aiLabels = false;
      if (unlabelled.length) {
        const response = await api.models.detect(cid, model.id, {
          parts: unlabelled.map(({ descriptor }) => descriptor),
          image: inspection.overview()
        });
        for (const part of response.parts) labels.set(part.id, part);
        aiLabels = response.source === 'ai';
        if (aiLabels && !labels.size && unlabelled.length === source.length) {
          throw new Error('未能识别可讲解的部件。可使用含独立网格的模型，或在模型表面手动布设热点。');
        }
      }
      const existing = new Set(hotspots.map((spot) => spot.partId));
      const candidates = source.filter(({ descriptor, intro }) =>
        !existing.has(descriptor.id) && (!aiLabels || !!intro || labels.has(descriptor.id))
      ).slice(0, 120 - hotspots.length);
      const additions: TeachingHotspot[] = [];
      for (const part of candidates) {
        const spot = partHotspot(part, labels.get(part.descriptor.id));
        const thumbnail = await inspection.thumbnail(part.descriptor.id);
        if (thumbnail) {
          const imageKey = `${mediaPrefix}/hotspot/${spot.id}/part.jpg`;
          if (!(await putMedia(imageKey, thumbnail)).persisted) throw new Error('热点部件图保存失败，请重试。');
          spot.imageKey = imageKey;
        }
        additions.push(spot);
      }
      return additions;
    });
    if (detected) {
      setScannedParts(detected.length);
      setHotspots((current) => [...current, ...detected.filter((spot) => !current.some((existing) => spot.id === existing.id))]);
      if (detected[0]) select(detected[0], false);
    }
  }
  async function createPartVideo(spot: TeachingHotspot) {
    const inspection = inspectionRef.current;
    if (!inspection || !spot.partId) return;
    const partId = spot.partId;
    const videoKey = await run(async () => {
      const blob = await inspection.video(partId);
      const key = `${mediaPrefix}/hotspot/${spot.id}/${newEditorId()}.webm`;
      if (!(await putMedia(key, blob)).persisted) throw new Error('部件视频保存失败，请重试。');
      return key;
    }, '部件视频已生成');
    if (videoKey) updateHotspot(spot.id, { videoKey, videoUrl: '' });
  }
  async function uploadModel(file: File) {
    setFileError('');
    if (file.size > MODEL_LIMIT) {
      setFileError('模型文件超过 40 MB，请缩小文件后重新上传。');
      return;
    }
    if (!/\.(?:glb|gltf)$/i.test(file.name)) {
      setFileError('模型文件格式须为 GLB 或 GLTF。');
      return;
    }
    const storageKey = `${mediaPrefix}/source/${newEditorId()}`;
    const result = await run(async () => {
      await readModelFile(file);
      const stored = await putMedia(storageKey, file);
      if (!stored.persisted) throw new Error('浏览器无法保存模型文件。');
      const next = { ...settings, storageKey, fileName: file.name, animations: [] };
      await saveEditor(cid, key, next);
      return next;
    }, '模型文件已保存');
    if (result) {
      setSettings(result);
      setSourceBlob(file);
      setAnimation(undefined);
    }
  }
  async function saveModel() {
    if (hotspots.some((h) => !h.name.trim())) return;
    await run(async () => {
      await api.models.saveHotspots(cid, model.id, hotspots);
      await saveEditor(cid, key, settings);
    }, '已保存');
  }
  function setBackground(background: string) {
    const next = { ...settings, background };
    if (canEdit) {
      void run(async () => {
        await saveEditor(cid, key, next);
        setSettings(next);
      }, '背景已保存');
    } else setSettings(next);
  }

  async function downloadModel() {
    await run(async () => {
      const blob = sourceBlob ?? (model.spec ? await (await import('@/renderers/three/ModelBuilder')).exportModelSpec(model.spec) : null);
      if (!blob) throw new Error('模型文件尚未加载。');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = settings.fileName || `${model.name}.glb`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    });
  }

  return (
    <div>
      {!embedded && <PageHeader
        title={model.name}
        sub={`${model.category} · ${hotspots.length} 个热点${isTeachingModel(model.id) ? ' · 教学模拟' : ''}`}
        actions={
          <>
            <Link className="btn" to={backPath ?? `/c/${cid}/content/models`}>
              返回模型库
            </Link>
            {(model.spec || sourceBlob) && <button className="btn" disabled={busy} onClick={downloadModel}>
              下载模型文件
            </button>}
            {publicModel && isTeacher && <button className="btn btn-primary" disabled={busy} onClick={async () => {
              const reused = await run(() => api.models.reuse(cid, model.id), '已添加至课程模型');
              if (reused) nav(`/c/${cid}/content/models/${reused.id}?edit=1`);
            }}>复用到本课程</button>}
            {canEdit && (
              <>
                <button className="btn" onClick={() => setEmbedOpen(true)}>
                  嵌入章节
                </button>
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    setEditing(!editing);
                    setPlacing(false);
                  }}
                >
                  {editing ? '收起编辑' : '编辑热点和动画'}
                </button>
              </>
            )}
          </>
        }
      >
        <p className="muted" style={{ marginTop: 8 }}>{model.description}</p>
      </PageHeader>}
      <div className={editing ? 'three-editor-layout' : 'stack'}>
        <div className="stack" style={{ minWidth: 0 }}>
          {!embedded && <div className="btn-row">
            <Field label="背景">
              <select className="select" value={settings.background} onChange={(e) => setBackground(e.target.value)}>
                {BACKGROUNDS.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </Field>
            {settings.fileName ? <span className="caption">{settings.fileName}</span> : bundledFile && <span className="caption">内置 GLB</span>}
          </div>}
          {(!editorReady || ((bundledFile || settings.storageKey) && !sourceBlob && !fileError)) && <Loading />}
          {!!(bundledFile || settings.storageKey) && !sourceBlob && fileError && <StateView kind="error" title="模型无法打开" description={fileError} />}
          {editorReady && ((!bundledFile && !settings.storageKey) || sourceBlob) && <ModelScene
            model={{ ...model, hotspots }}
            selectedId={selectedId}
            focusRevision={focusRevision}
            onSelect={select}
            background={settings.background}
            sourceBlob={sourceBlob}
            height={embedded ? 360 : undefined}
            placing={placing}
            onPlace={addHotspot}
            onInspection={publicModel || canEdit ? receiveInspection : undefined}
            animation={animation}
            onAnimations={(clips) => {
              if (sourceBlob)
                setSettings((current) => ({
                  ...current,
                  animations: clips.map((clip) => current.animations.find((item) => item.name === clip.name) ?? clip),
                }));
            }}
          />}
          <Card title="热点导航">
            <div className="btn-row" aria-label="热点导航">
              {hotspots.map((h, index) => (
                <button
                  key={h.id}
                  className={cx('btn', selectedId === h.id && 'btn-primary')}
                  onClick={() => select(h)}
                >
                  {index + 1}. {h.name}
                </button>
              ))}
              {!!hotspots.length && (
                <button
                  className="btn"
                  onClick={() => {
                    if (!slideshow) select(hotspots[0]);
                    setSlideshow(!slideshow);
                  }}
                >
                  {slideshow ? '停止轮播' : '自动播放热点'}
                </button>
              )}
              {!hotspots.length && <p className="muted">当前模型尚无热点。</p>}
            </div>
          </Card>
          {preview && selected && <HotspotContent
            key={selected.id}
            hotspot={selected}
            image={hotspotImage || (selected.partId === lightbox.part ? lightbox.url : '')}
            video={hotspotVideo}
            audio={hotspotAudio}
            onClose={() => { setPreview(false); setSlideshow(false); }}
          />}
          {settings.animations.some((a) => a.enabled) && (
            <Card title="模型动画">
              <div className="btn-row">
                {settings.animations
                  .filter((a) => a.enabled)
                  .map((a) => (
                    <button
                      key={a.name}
                      className={cx('btn', animation?.name === a.name && animation.playing && 'btn-primary')}
                      onClick={() => setAnimation({ name: a.name, repeat, playing: true, revision: Date.now() })}
                    >
                      {a.title}
                    </button>
                  ))}
                <label className="check">
                  <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />
                  循环播放
                </label>
                {animation?.playing && (
                  <button className="btn" onClick={() => setAnimation({ ...animation, playing: false })}>
                    暂停动画
                  </button>
                )}
              </div>
            </Card>
          )}
        </div>
        {editing && canEdit && (
          <div className="stack" style={{ minWidth: 0 }}>
            <Card title="热点编辑">
              <div className="btn-row">
                <button className="btn" disabled={!scanReady || busy || hotspots.length >= 120} onClick={detectHotspots}>
                  批量识别部件
                </button>
                <button
                  className="btn"
                  disabled={busy || hotspots.length >= 120}
                  onClick={() => {
                    setSelectedId(undefined);
                    setPreview(false);
                    setPlacing(true);
                  }}
                >
                  在模型上新增热点
                </button>
                {placing && (
                  <button className="btn" onClick={() => setPlacing(false)}>
                    取消定位
                  </button>
                )}
              </div>
              {scannedParts > 0 && <p role="status" className="caption">已生成 {scannedParts} 个热点草稿。可修改图文、添加音视频，再保存。</p>}
              <div className="hotspot-list" style={{ marginBlock: 10 }}>
                {hotspots.map((h, index) => (
                  <div
                    key={h.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move';
                      setDragged(h.id);
                    }}
                    onDragEnd={() => setDragged(undefined)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragged) moveHotspot(dragged, h.id);
                      setDragged(undefined);
                    }}
                  >
                    <div className="btn-row">
                      <button
                        className={cx('hotspot-item', selectedId === h.id && 'active')}
                        onClick={() => select(h, false)}
                      >
                        {index + 1}. {h.name}
                      </button>
                      <button
                        className="btn btn-sm"
                        aria-label={`上移 ${h.name}`}
                        disabled={index === 0}
                        onClick={() => moveHotspot(h.id, hotspots[index - 1].id)}
                      >
                        上移
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {selected && (
                <div className="stack">
                  <Field label="名称">
                    <input
                      className="input"
                      value={selected.name}
                      maxLength={120}
                      onChange={(e) => updateHotspot(selected.id, { name: e.target.value })}
                    />
                  </Field>
                  <Field label="简介">
                    <textarea
                      className="textarea"
                      value={selected.intro}
                      maxLength={3000}
                      onChange={(e) => updateHotspot(selected.id, { intro: e.target.value })}
                    />
                  </Field>
                  {hotspotMedia.map(({ url, storage, label, accept }) => (
                    <div className="stack" key={storage}>
                      <Field label={`${label}地址`}>
                        <input
                          className="input"
                          value={selected[url] ?? ''}
                          onChange={(event) =>
                            updateHotspot(selected.id, { [url]: event.target.value, [storage]: undefined })
                          }
                        />
                      </Field>
                      <FileDropzone
                        accept={accept}
                        maxSize={MODEL_LIMIT}
                        label={`上传${label}`}
                        progress={selected[storage] ? 100 : undefined}
                        onFile={(file) =>
                          void run(async () => {
                            if (file.size > MODEL_LIMIT) throw new Error('热点文件超过 40 MB。');
                            if (!accept.split(',').some((extension) => file.name.toLowerCase().endsWith(extension))) {
                              throw new Error('热点文件格式不受支持，请按上传区的格式要求选择文件。');
                            }
                            const storageKey = `${mediaPrefix}/hotspot/${selected.id}/${newEditorId()}`;
                            if (!(await putMedia(storageKey, file)).persisted)
                              throw new Error('浏览器无法保存热点文件。');
                            updateHotspot(selected.id, { [url]: '', [storage]: storageKey });
                          }, '素材已上传')
                        }
                      />
                    </div>
                  ))}
                  <label className="check">
                    <input type="checkbox" checked={selected.narration ?? false}
                      onChange={(event) => updateHotspot(selected.id, { narration: event.target.checked })} />
                    朗读热点简介
                  </label>
                  <Field label="扩展链接">
                    <input
                      className="input"
                      type="url"
                      value={selected.linkUrl ?? ''}
                      onChange={(event) => updateHotspot(selected.id, { linkUrl: event.target.value })}
                    />
                  </Field>
                  <Field label="此热点停留秒数">
                    <input
                      className="input"
                      type="number"
                      min="1"
                      max="120"
                      value={selected.dwellSec ?? settings.interval}
                      onChange={(e) =>
                        updateHotspot(selected.id, { dwellSec: Math.min(120, Math.max(1, Number(e.target.value))) })
                      }
                    />
                  </Field>
                  <div className="btn-row">
                    {selected.partId && <button className="btn" disabled={busy || !scanReady}
                      onClick={() => createPartVideo(selected)}>生成部件视频</button>}
                    <button className="btn" onClick={() => setPlacing(true)}>
                      重新定位
                    </button>
                    <button className="btn" onClick={() => select(selected)}>
                      预览热点
                    </button>
                    <button className="btn danger" onClick={() => setDeleting(selected)}>
                      删除热点
                    </button>
                  </div>
                </div>
              )}
              <Field label="默认停留秒数">
                <input
                  className="input"
                  type="number"
                  min="1"
                  max="120"
                  value={settings.interval}
                  onChange={(e) =>
                    setSettings({ ...settings, interval: Math.min(120, Math.max(1, Number(e.target.value))) })
                  }
                />
              </Field>
              <div className="form-actions">
                <button
                  className="btn btn-primary"
                  disabled={busy || hotspots.some((h) => !h.name.trim())}
                  onClick={saveModel}
                >
                  保存热点和动画
                </button>
              </div>
            </Card>
            <Card title="模型文件和动画">
              <FileDropzone
                accept=".glb,.gltf"
                maxSize={MODEL_LIMIT}
                label="导入本地三维模型"
                hint="支持 GLB、内嵌资源的 GLTF，文件不超过 40 MB"
                onFile={uploadModel}
                progress={busy ? 50 : settings.storageKey && sourceBlob ? 100 : undefined}
                error={fileError}
              />
              {sourceBlob && !settings.animations.length && <p className="muted">文件中未发现动画。</p>}
              {sourceBlob && !!settings.animations.length && <p className="caption">已扫描到 {settings.animations.length} 条动画。修改名称或启用状态后，请点击「保存热点和动画」。</p>}
              <div className="stack">
                {settings.animations.map((a) => (
                  <div key={a.name}>
                    <Field label={`原始动画 ${a.name}`}>
                      <input
                        className="input"
                        name="animation-title"
                        placeholder="输入动画名称"
                        value={a.title}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            animations: settings.animations.map((item) =>
                              item.name === a.name ? { ...item, title: e.target.value } : item,
                            ),
                          })
                        }
                      />
                    </Field>
                    <div className="btn-row">
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={a.enabled}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              animations: settings.animations.map((item) =>
                                item.name === a.name ? { ...item, enabled: e.target.checked } : item,
                              ),
                            })
                          }
                        />
                        启用
                      </label>
                      <button
                        className="btn btn-sm"
                        onClick={() =>
                          setAnimation({ name: a.name, repeat: false, playing: true, revision: Date.now() })
                        }
                      >
                        预览
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}
      </div>
      <ConfirmDialog
        busy={busy}
        open={!!deleting}
        title="删除热点"
        danger
        confirmText="删除"
        impact={`移除“${deleting?.name ?? ''}”及其关联内容，保存后生效。`}
        onCancel={() => setDeleting(undefined)}
        onConfirm={() => {
          setHotspots((items) => items.filter((h) => h.id !== deleting?.id));
          setSelectedId(undefined);
          setDeleting(undefined);
        }}
      />
      {embedOpen && <ModelEmbedDialog cid={cid} model={model} onClose={() => setEmbedOpen(false)} />}
    </div>
  );
}
