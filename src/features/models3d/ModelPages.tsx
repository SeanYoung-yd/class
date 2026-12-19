import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '@/api/api';
import { useSession } from '@/app/session';
import { PageHeader, Card, Loading, StateView, Field, Modal, cx, FileDropzone, ConfirmDialog } from '@/components/ui';
import { useAsyncAction, useCid } from '../common';
import { ModelScene, readModelFile, type TeachingHotspot, type ModelAnimation } from '@/renderers/three/ModelViewer';
import { loadEditor, newEditorId, readEditor, safeMediaUrl, saveEditor } from '@/renderers/three/editorStorage';
import { getMedia, putMedia } from '@/lib/mediaStore';
import type { Model3D } from '@/types/domain';
import { getBundledModelFile, isTeachingModel, TEACHING_EQUIPMENT_CATEGORY } from '@/data/teaching-models';
import '../portal/exhibition.css';

const CATEGORIES = [TEACHING_EQUIPMENT_CATEGORY, '痕迹物证', '现场重建', '工具痕迹', '生物物证'];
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
  const [category, setCategory] = useState('');
  const [qtext, setQtext] = useState('');
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['models', cid, category, qtext, page],
    queryFn: () =>
      api.models.list(cid, { category: category || undefined, q: qtext || undefined, page, pageSize: PAGE_SIZE }),
  });
  const total = q.data?.total ?? 0;
  return (
    <div>
      <PageHeader title="3D 模型库" sub="按分类查找教学模型，进入模型查看结构、动画和知识热点。" />
      <div className="filter-bar">
        <Field label="分类">
          <select
            className="select"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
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
            onChange={(e) => {
              setQtext(e.target.value);
              setPage(1);
            }}
            placeholder="模型名称"
          />
        </Field>
        <button
          className="btn"
          onClick={() => {
            setCategory('');
            setQtext('');
            setPage(1);
          }}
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
              {q.data?.items?.map((m: Model3D) => (
                <Link
                  key={m.id}
                  to={`/c/${cid}/content/models/${m.id}`}
                  className="card card-pad"
                  style={{ boxShadow: 'none' }}
                >
                  <b>{m.name}</b>
                  <div className="caption">
                    {m.category} · {m.hotspots.length} 个热点
                  </div>
                  {isTeachingModel(m.id) && <span className="tag blue" style={{ marginTop: 8 }}>教学模拟</span>}
                </Link>
              ))}
            </div>
          )}
          {total > PAGE_SIZE && (
            <div className="pagination" style={{ marginTop: 10 }}>
              <span>第 {page} 页</span>
              <span className="spacer" />
              <button className="btn btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                上一页
              </button>
              <button
                className="btn btn-sm"
                disabled={page >= Math.ceil(total / PAGE_SIZE)}
                onClick={() => setPage((p) => p + 1)}
              >
                下一页
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function ModelDetailPage() {
  const cid = useCid();
  const { mid = 'MODEL-001' } = useParams();
  const q = useQuery({ queryKey: ['model', cid, mid], queryFn: () => api.models.get(cid, mid) });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  return <ModelDetail key={`${cid}/${mid}`} cid={cid} model={q.data} />;
}

function ModelDetail({ cid, model }: { cid: string; model: Model3D }) {
  const isTeacher = useSession((s) => s.user?.role === 'teacher');
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { run, busy } = useAsyncAction();
  const bundledFile = getBundledModelFile(model.id);
  const [editorReady, setEditorReady] = useState(false);
  const key = `model.${cid}.${model.id}`;
  const [settings, setSettings] = useState(() => readEditor(key, INITIAL));
  const [hotspots, setHotspots] = useState<TeachingHotspot[]>(model.hotspots);
  const [selectedId, setSelectedId] = useState<string>();
  const [preview, setPreview] = useState(false);
  const [focusRevision, setFocusRevision] = useState(0);
  const [editing, setEditing] = useState(isTeacher && params.get('edit') === '1');
  const [placing, setPlacing] = useState(false);
  const [dragged, setDragged] = useState<string>();
  const [deleting, setDeleting] = useState<TeachingHotspot>();
  const [sourceBlob, setSourceBlob] = useState<Blob | null>(null);
  const [fileError, setFileError] = useState('');
  const [embedOpen, setEmbedOpen] = useState(false);
  const [taskPoint, setTaskPoint] = useState('TP-025');
  const [generate, setGenerate] = useState<'text' | 'image' | null>(null);
  const [prompt, setPrompt] = useState('');
  const [imageFile, setImageFile] = useState<File>();
  const [slideshow, setSlideshow] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [animation, setAnimation] = useState<{ name: string; repeat: boolean; playing: boolean; revision: number }>();
  useEffect(() => {
    let active = true;
    void loadEditor(cid, key, INITIAL).then((saved) => { if (active) setSettings(saved); }).catch(() => undefined)
      .finally(() => { if (active) setEditorReady(true); });
    return () => { active = false; };
  }, [cid, key]);
  const selected = hotspots.find((h) => h.id === selectedId);
  const audio = useRef<HTMLAudioElement>(null);
  const hotspotImage = useHotspotMedia(selected?.imageUrl, selected?.imageKey);
  const hotspotVideo = useHotspotMedia(selected?.videoUrl, selected?.videoKey);
  const hotspotAudio = useHotspotMedia(selected?.audioUrl, selected?.audioKey);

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
      Math.max(1, selected?.dwellSec ?? settings.interval) * 1000,
    );
    return () => clearTimeout(timer);
  }, [slideshow, hotspots, selectedId, selected?.dwellSec, settings.interval]);

  function select(h: TeachingHotspot, show = true) {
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
    const storageKey = `${key}.${newEditorId()}`;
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
    if (isTeacher) {
      void run(async () => {
        await saveEditor(cid, key, next);
        setSettings(next);
      }, '背景已保存');
    } else setSettings(next);
  }

  return (
    <div>
      <PageHeader
        title={model.name}
        sub={`${model.category} · ${hotspots.length} 个热点${isTeachingModel(model.id) ? ' · 教学模拟' : ''}`}
        actions={
          <>
            <Link className="btn" to={`/c/${cid}/content/models`}>
              返回模型库
            </Link>
            {isTeacher && (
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
        {isTeachingModel(model.id) && <p className="muted" style={{ marginTop: 8 }}>{model.description}</p>}
      </PageHeader>
      <div className={editing ? 'three-editor-layout' : 'stack'}>
        <div className="stack" style={{ minWidth: 0 }}>
          <div className="btn-row">
            <Field label="背景">
              <select className="select" value={settings.background} onChange={(e) => setBackground(e.target.value)}>
                {BACKGROUNDS.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </Field>
            {settings.fileName ? <span className="caption">{settings.fileName}</span> : bundledFile && <span className="caption">内置 GLB</span>}
          </div>
          {bundledFile && !sourceBlob && !fileError && <Loading />}
          {bundledFile && !sourceBlob && fileError && <StateView kind="error" title="模型无法打开" description={fileError} />}
          {(!bundledFile || sourceBlob) && <ModelScene
            model={{ ...model, hotspots }}
            selectedId={selectedId}
            focusRevision={focusRevision}
            onSelect={select}
            background={settings.background}
            sourceBlob={sourceBlob}
            placing={placing}
            onPlace={addHotspot}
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
        {editing && isTeacher && (
          <div className="stack" style={{ minWidth: 0 }}>
            <Card title="热点编辑">
              <div className="btn-row">
                <button
                  className="btn"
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
                      onChange={(e) => updateHotspot(selected.id, { name: e.target.value })}
                    />
                  </Field>
                  <Field label="简介">
                    <textarea
                      className="textarea"
                      value={selected.intro}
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
                            const storageKey = `${key}.hotspot.${selected.id}.${newEditorId()}`;
                            if (!(await putMedia(storageKey, file)).persisted)
                              throw new Error('浏览器无法保存热点文件。');
                            updateHotspot(selected.id, { [url]: '', [storage]: storageKey });
                          }, '素材已上传')
                        }
                      />
                    </div>
                  ))}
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
            {['MODEL-001', 'MODEL-002'].includes(model.id) && (
              <Card title="模板建模">
                <div className="btn-row">
                  <button className="btn" onClick={() => setGenerate('text')}>
                    依据文字建模
                  </button>
                  <button className="btn" onClick={() => setGenerate('image')}>
                    依据参考图建模
                  </button>
                </div>
              </Card>
            )}
          </div>
        )}
      </div>
      <Modal
        open={preview && !!selected}
        title={selected?.name}
        onClose={() => {
          setPreview(false);
          setSlideshow(false);
        }}
      >
        <div className="stack">
          <p>{selected?.intro || '暂无简介'}</p>
          {hotspotImage && (
            <img
              alt={selected?.name ?? '热点图片'}
              src={hotspotImage}
              style={{ width: '100%', maxHeight: 240, objectFit: 'contain' }}
            />
          )}
          {hotspotVideo && <video controls preload="metadata" src={hotspotVideo} style={{ width: '100%' }} />}
          {safeMediaUrl(selected?.linkUrl) && (
            <a className="link-btn" href={safeMediaUrl(selected?.linkUrl)} target="_blank" rel="noreferrer">
              查看扩展资料
            </a>
          )}
          {preview && hotspotAudio && (
            <div className="stack">
              <audio key={selected?.id} ref={audio} controls autoPlay src={hotspotAudio} />
              <button
                className="btn btn-sm"
                onClick={() => {
                  if (audio.current) {
                    audio.current.currentTime = 0;
                    void audio.current.play().catch(() => undefined);
                  }
                }}
              >
                重播讲解
              </button>
            </div>
          )}
        </div>
      </Modal>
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
      <Modal
        open={embedOpen}
        title="嵌入章节"
        onClose={() => setEmbedOpen(false)}
        footer={
          <button
            className="btn btn-primary"
            disabled={busy}
            onClick={async () => {
              if (await run(() => api.models.embed(cid, model.id, taskPoint), '已嵌入章节')) setEmbedOpen(false);
            }}
          >
            确认嵌入
          </button>
        }
      >
        <Field label="目标任务点">
          <select className="select" value={taskPoint} onChange={(e) => setTaskPoint(e.target.value)}>
            <option value={'TP-' + '025'}>讯问模拟作业</option>
            <option value={'TP-' + '026'}>证据审查测验</option>
            <option value={'TP-' + '001'}>现场保护教学视频</option>
          </select>
        </Field>
      </Modal>
      <Modal
        open={generate !== null}
        title={generate === 'text' ? '依据文字建模' : '依据参考图建模'}
        onClose={() => setGenerate(null)}
        footer={
          <button
            className="btn btn-primary"
            disabled={busy || (generate === 'text' ? !prompt.trim() : !imageFile)}
            onClick={async () => {
              const input = generate === 'text' ? prompt.trim() : imageFile;
              if (!input || !generate) return;
              const result = await run(async () => {
                if (typeof input !== 'string' && input.size > 10 * 1024 * 1024) throw new Error('参考图片超过 10 MB。');
                const { buildTeachingModel } = await import('@/renderers/three/ModelBuilder');
                const blob = await buildTeachingModel(input, model.category, model.id);
                const storageKey = `constructed-model.${cid}.${newEditorId()}`;
                if (!(await putMedia(storageKey, blob)).persisted) throw new Error('浏览器无法保存生成的模型。');
                const created = await api.models.generate(cid, model.id, {
                  mode: generate,
                  prompt: typeof input === 'string' ? input : input.name,
                });
                await saveEditor(cid, `model.${cid}.${created.model.id}`, {
                  ...INITIAL,
                  storageKey,
                  fileName: '本地教学模型.glb',
                });
                return created;
              }, '已建立可编辑模型');
              if (result) nav(`/c/${cid}/content/models/${result.model.id}?edit=1`);
            }}
          >
            建立模型
          </button>
        }
      >
        <p className="muted">
          {generate === 'text'
            ? '根据描述中的物体、颜色和宽高词组调整教学模板。'
            : '依据像素的颜色和亮度生成可修改的三维浮雕。'}
        </p>
        {generate === 'text' ? (
          <Field label="模型描述" hint="如蓝色加宽门锁、红色加高工具">
            <textarea className="textarea" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
          </Field>
        ) : (
          <FileDropzone
            accept="image/png,image/jpeg"
            maxSize={10 * 1024 * 1024}
            label="选择参考图片"
            onFile={setImageFile}
            hint={imageFile?.name || '支持 PNG、JPEG，单张不超过 10 MB'}
          />
        )}
      </Modal>
    </div>
  );
}
