import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router-dom';
import { api } from '@/api/api';
import { parentPage } from '@/app/navigation';
import { useSession } from '@/app/session';
import { Card, ConfirmDialog, Field, FileDropzone, Loading, Modal, PageHeader, StateView, cx } from '@/components/ui';
import { PRODUCT } from '@/data/labels';
import { getMedia, putMedia } from '@/lib/mediaStore';
import type { ExhibitionBoard, PracticeAsset } from '@/types/domain';
import { loadEditor, newEditorId, readEditor, safeMediaUrl, saveEditor } from '@/renderers/three/editorStorage';
import {
  BOARD_STYLES,
  DEFAULT_BOARD_STYLE,
  ELEMENT_LABEL,
  EXHIBITION_TEMPLATES,
  ExhibitionScene,
  INITIAL_LAYOUT,
  type ElementKind,
  type ExhibitElement,
  type ExhibitZone,
  type ExhibitionLayout,
} from '@/renderers/three/ExhibitionViewer';
import { useAsyncAction, useCid } from '../common';
import './exhibition.css';

const assetLimit = 40 * 1024 * 1024;
const defaultZone: ExhibitZone = { text: '', voice: '', delivery: '自然', trigger: '进入', seconds: 3 };
const elements = Object.entries(ELEMENT_LABEL) as [ElementKind, string][];
const defaultStyleFor = (kind: ElementKind) => (kind === 'film' ? BOARD_STYLES[6].id : DEFAULT_BOARD_STYLE);
export const exhibitionKey = (cid: string) => `exhibition.${cid}`;

type ElementDraft = Omit<ExhibitElement, 'id'> & { id?: string };

function assetArtwork(asset: PracticeAsset) {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 420;
  const ctx = canvas.getContext('2d')!;
  const hues: Record<string, string> = {
    勘查装备: '#23567d',
    取证工具: '#3a6856',
    现场标识: '#80552d',
    文书: '#61517d',
  };
  ctx.fillStyle = hues[asset.category] ?? '#284d6b';
  ctx.fillRect(0, 0, 720, 420);
  ctx.fillStyle = '#f0f7ff';
  ctx.fillRect(46, 45, 628, 330);
  ctx.fillStyle = '#15304a';
  ctx.font = '25px sans-serif';
  ctx.fillText(asset.category, 78, 100);
  ctx.font = 'bold 46px sans-serif';
  ctx.fillText(asset.name, 78, 190, 560);
  ctx.fillStyle = '#456581';
  ctx.font = '26px sans-serif';
  ctx.fillText('刑事侦查学课程资源', 78, 320);
  return canvas.toDataURL('image/png');
}

function PublicMaterials({ cid, onUse }: { cid: string; onUse: (item: PracticeAsset) => void }) {
  const q = useQuery({
    queryKey: ['exhibition-materials', cid],
    queryFn: async () => {
      const first = await api.practice.assets(cid, { page: 1, pageSize: 100 });
      const rest = await Promise.all(
        Array.from({ length: Math.max(0, Math.ceil(first.total / 100) - 1) }, (_, i) =>
          api.practice.assets(cid, { page: i + 2, pageSize: 100 }),
        ),
      );
      return [first, ...rest].flatMap((response) => response.items) as PracticeAsset[];
    },
  });
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(0);
  const [preview, setPreview] = useState<PracticeAsset>();
  const categories = Array.from(new Set(q.data?.map((item) => item.category) ?? []));
  const matches =
    q.data?.filter(
      (item) => (!category || item.category === category) && `${item.name}${item.category}`.includes(query.trim()),
    ) ?? [];
  return (
    <div className="stack">
      <div className="filter-bar">
        <Field label="检索素材">
          <input
            className="input"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
          />
        </Field>
        <Field label="素材分类">
          <select
            className="select"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(0);
            }}
          >
            <option value="">全部</option>
            {categories.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </Field>
      </div>
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <StateView kind="error" />
      ) : (
        <>
          <p className="muted">
            公共素材 {q.data.length} 项，当前筛选 {matches.length} 项
          </p>
          <div className="grid grid-3">
            {matches.slice(page * 12, page * 12 + 12).map((item) => (
              <button className="btn" key={item.id} onClick={() => setPreview(item)}>
                {item.name}
              </button>
            ))}
          </div>
          {matches.length > 12 && (
            <div className="btn-row">
              <button className="btn btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>
                上一页
              </button>
              <button
                className="btn btn-sm"
                disabled={(page + 1) * 12 >= matches.length}
                onClick={() => setPage(page + 1)}
              >
                下一页
              </button>
            </div>
          )}
        </>
      )}
      {preview && (
        <div className="stack">
          <img alt={preview.name} src={assetArtwork(preview)} style={{ width: '100%', maxWidth: 360 }} />
          <div className="btn-row">
            <button className="btn btn-primary" onClick={() => onUse(preview)}>
              将此素材放入展厅
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const DEFAULT_NARRATION: Record<string, string> = {
  现场勘查: 'scene', 侦查措施: 'measures', 讯问规范: 'interview', 证据审查: 'evidence',
};

function useNarration(zone: string | null, settings: ExhibitionLayout, boards: ExhibitionBoard[], enabled: boolean) {
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const synth = window.speechSynthesis;
    if (!enabled || !zone) return;
    const config = settings.zones[zone];
    const original = boards.find((board) => board.zone === zone)?.narration;
    const text = config?.text || original;
    if (!text) return;
    const player = audio.current;
    const timer = window.setTimeout(
      () => {
        const rate = config?.delivery === '慢速' ? 0.8 : config?.delivery === '轻快' ? 1.16 : 1;
        const voices = synth?.getVoices().filter((voice) => voice.localService) ?? [];
        const voice =
          voices.find((voice) => voice.voiceURI === config?.voice) ??
          voices.find((voice) => voice.lang.toLowerCase().startsWith('zh'));
        if (!voice || (!config?.voice && text === original && DEFAULT_NARRATION[zone])) {
          if (text === original && DEFAULT_NARRATION[zone] && player) {
            player.src = `${import.meta.env.BASE_URL}course-media/exhibition-${DEFAULT_NARRATION[zone]}.wav`;
            player.playbackRate = rate;
            void player.play().catch(() => undefined);
          }
          return;
        }
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.voice = voice;
        utterance.lang = voice.lang;
        utterance.rate = rate;
        synth?.speak(utterance);
      },
      config?.trigger === '停留' ? config.seconds * 1000 : 0,
    );
    return () => {
      clearTimeout(timer);
      synth?.cancel();
      player?.pause();
    };
  }, [zone, settings.zones, boards, enabled]);
  return audio;
}

const ACCEPT: Partial<Record<ElementKind, string>> = {
  picture: '.png,.jpg,.jpeg,.webp,.gif',
  film: '.mp4,.webm',
  object3d: '.glb',
};

function ExhibitContent({ item }: { item: ExhibitElement }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!item.mediaKey) {
      setUrl(safeMediaUrl(item.content));
      return;
    }
    let live = true;
    let objectUrl = '';
    getMedia(item.mediaKey).then((blob) => {
      if (blob && live) {
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      }
    });
    return () => {
      live = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [item.content, item.mediaKey]);
  if (item.kind === 'picture' && url)
    return <img alt={item.title} src={url} style={{ width: '100%', maxHeight: 360, objectFit: 'contain' }} />;
  if (item.kind === 'film' && url) return <video src={url} controls style={{ width: '100%' }} />;
  if (item.kind === 'website' && url)
    return (
      <a className="btn" href={url} rel="noreferrer" target="_blank">
        访问网页
      </a>
    );
  return <p>{item.kind === 'object3d' ? '请在展厅空间中观察模型。' : item.content}</p>;
}

export function CourseExhibition({ compact = false }: { compact?: boolean }) {
  const cid = useCid();
  const role = useSession((s) => s.user?.role);
  const teacher = role === 'teacher';
  const q = useQuery({ queryKey: ['exhibition', cid], queryFn: () => api.exhibition.get(cid) });
  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <StateView kind="error" />;
  return <ExhibitionWorkspace key={cid} cid={cid} compact={compact} teacher={teacher} boards={q.data.boards} />;
}

function ExhibitionWorkspace({
  cid,
  compact,
  teacher,
  boards,
}: {
  cid: string;
  compact: boolean;
  teacher: boolean;
  boards: ExhibitionBoard[];
}) {
  const key = exhibitionKey(cid);
  const { pathname, search } = useLocation();
  const back = parentPage(pathname, !teacher, search) ?? `/c/${cid}/design/portal`;
  const { run, busy } = useAsyncAction();
  const [layout, setLayout] = useState(() => readEditor(key, INITIAL_LAYOUT));
  const [editing, setEditing] = useState(false);
  const [template, setTemplate] = useState(layout.template);
  const [templateTitle, setTemplateTitle] = useState(layout.title);
  const [current, setCurrent] = useState<ExhibitionBoard | null>(null);
  const [zone, setZone] = useState<string | null>(null);
  const [narration, setNarration] = useState(false);
  const [zoneName, setZoneName] = useState('');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [zoneSettings, setZoneSettings] = useState(defaultZone);
  const [pendingKind, setPendingKind] = useState<ElementKind>();
  const [movingItem, setMovingItem] = useState<ExhibitElement>();
  const [asset, setAsset] = useState<PracticeAsset>();
  const [assetOpen, setAssetOpen] = useState(false);
  const [stylesOpen, setStylesOpen] = useState(false);
  const [draft, setDraft] = useState<ElementDraft>();
  const [selectedStyle, setSelectedStyle] = useState(DEFAULT_BOARD_STYLE);
  const [selectedItem, setSelectedItem] = useState<ExhibitElement>();
  const [deleting, setDeleting] = useState<ExhibitElement>();
  const [file, setFile] = useState<File>();
  const [generating, setGenerating] = useState(false);
  const zones = useMemo(() => Array.from(new Set(boards.map((board) => board.zone))), [boards]);
  const activeZone = zoneName || zones[0] || '';
  const path = useMemo(
    () =>
      boards
        .filter((b) => b.pathOrder != null)
        .slice()
        .sort((a, b) => a.pathOrder! - b.pathOrder!),
    [boards],
  );
  useEffect(() => {
    let active = true;
    void loadEditor(cid, key, INITIAL_LAYOUT).then((saved) => {
      if (active) { setLayout(saved); setTemplate(saved.template); setTemplateTitle(saved.title); }
    }).catch(() => undefined);
    return () => { active = false; };
  }, [cid, key]);
  const narrationAudio = useNarration(zone, layout, boards, narration);
  useEffect(() => {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const readVoices = () =>
      setVoices(synth.getVoices().filter((voice) => voice.localService && voice.lang.toLowerCase().startsWith('zh')));
    readVoices();
    synth.addEventListener('voiceschanged', readVoices);
    return () => synth.removeEventListener('voiceschanged', readVoices);
  }, []);
  useEffect(() => {
    setZoneSettings(
      layout.zones[activeZone] ?? { ...defaultZone, text: boards.find((b) => b.zone === activeZone)?.narration ?? '' },
    );
  }, [activeZone, layout.zones, boards]);

  function write(next: ExhibitionLayout, message = '已保存') {
    return run(async () => {
      await saveEditor(cid, key, next);
      setLayout(next);
      return next;
    }, message);
  }
  function place(point: Pick<ExhibitElement, 'x' | 'z' | 'yaw'>, droppedType?: string) {
    if (!teacher || !editing) return;
    if (!droppedType && movingItem) {
      setDraft({ ...movingItem, ...point });
      setMovingItem(undefined);
      return;
    }
    const kind = elements.find(([value]) => value === droppedType)?.[0] ?? pendingKind;
    if (!kind) return;
    setDraft({
      ...point,
      kind,
      title: asset?.name ?? ELEMENT_LABEL[kind],
      content: '',
      style: kind === 'film' ? defaultStyleFor(kind) : selectedStyle,
    });
    setFile(undefined);
    setPendingKind(undefined);
  }
  async function saveItem() {
    if (!draft || !teacher || !draft.title.trim()) return;
    await run(async () => {
      const id = draft.id ?? newEditorId();
      let mediaKey = draft.mediaKey;
      if (file || asset) {
        const source = file || (await (await fetch(assetArtwork(asset!))).blob());
        if (source.size > assetLimit) throw new Error('展厅素材超过 40 MB。');
        if (file && !ACCEPT[draft.kind]?.split(',').some((extension) => file.name.toLowerCase().endsWith(extension))) {
          throw new Error('素材格式不受支持，请按上传区的格式要求选择文件。');
        }
        mediaKey = `${key}.${id}.${newEditorId()}`;
        if (!(await putMedia(mediaKey, source)).persisted) throw new Error('浏览器无法保存展厅素材。');
      }
      const item = { ...draft, id, mediaKey, title: draft.title.trim(), content: draft.content.trim() };
      const next = {
        ...layout,
        items: layout.items.some((x) => x.id === id)
          ? layout.items.map((x) => (x.id === id ? item : x))
          : [...layout.items, item],
      };
      await saveEditor(cid, key, next);
      setLayout(next);
      setDraft(undefined);
      setAsset(undefined);
      setFile(undefined);
    }, '展厅元素已保存');
  }
  async function deploy() {
    await run(async () => {
      await api.portal.save(cid, { published: true, embedded: true });
      const next = { ...layout, deployed: true };
      await saveEditor(cid, key, next);
      setLayout(next);
    }, '展厅已部署到课程门户');
  }
  const missingContent =
    draft &&
    (draft.kind === 'text'
      ? !draft.content.trim()
      : !file && !asset && !draft.mediaKey && !safeMediaUrl(draft.content));
  return (
    <div className="exhibition-page" style={compact ? { padding: 12 } : undefined}>
      <PageHeader
        title={layout.title}
        sub={`${boards.length} 块展板・${zones.length} 个展区・${BOARD_STYLES.length} 种样式`}
        actions={
          <>
            <Link className="btn" to={back}>
              {back.endsWith('/exhibition') ? '返回展厅' : '返回门户'}
            </Link>
            {!compact && (
              <Link className="btn" to={`/m/exhibition/${cid}?from=exhibition`}>
                移动布局
              </Link>
            )}
            {teacher && !compact && (
              <button className="btn btn-primary" onClick={() => setEditing(!editing)}>
                {editing ? '结束布展' : '布展编辑'}
              </button>
            )}
          </>
        }
      />
      {!layout.deployed && !teacher ? (
        <StateView kind="empty" title="展厅正在布展" />
      ) : (
        <>
          <div className={editing ? 'exhibition-editor-layout' : 'stack'}>
            {editing && (
              <div className="stack" style={{ minWidth: 0 }}>
                <Card title="空间模板">
                  <div className="stack">
                    <Field label="展厅名称">
                      <input
                        className="input"
                        value={templateTitle}
                        onChange={(e) => setTemplateTitle(e.target.value)}
                      />
                    </Field>
                    <Field label="空间模板">
                      <select className="select" value={template} onChange={(e) => setTemplate(e.target.value)}>
                        {EXHIBITION_TEMPLATES.map((item) => (
                          <option key={item.name}>{item.name}</option>
                        ))}
                      </select>
                    </Field>
                    <button className="btn" disabled={!templateTitle.trim()} onClick={() => setGenerating(true)}>
                      套用空间模板
                    </button>
                    <button className="btn btn-primary" disabled={busy} onClick={deploy}>
                      部署到课程门户
                    </button>
                  </div>
                </Card>
                <Card title="布展元素">
                  <p className="caption">拖入展厅，或选择元素后点击展厅地面。</p>
                  <div className="btn-row">
                    {elements.map(([kind, label]) => (
                      <button
                        key={kind}
                        className={cx('btn btn-sm', pendingKind === kind && 'btn-primary')}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/x-course-exhibit', kind);
                          e.dataTransfer.effectAllowed = 'copy';
                          setAsset(undefined);
                        }}
                        onClick={() => {
                          setAsset(undefined);
                          setMovingItem(undefined);
                          setPendingKind(kind);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="btn-row" style={{ marginTop: 8 }}>
                    <button className="btn btn-sm" onClick={() => setStylesOpen(true)}>
                      样式库（{BOARD_STYLES.length}）
                    </button>
                    <button className="btn btn-sm" onClick={() => setAssetOpen(true)}>
                      公共素材库
                    </button>
                  </div>
                </Card>
                <Card title="展区讲解">
                  <div className="stack">
                    <Field label="展区">
                      <select className="select" value={activeZone} onChange={(e) => setZoneName(e.target.value)}>
                        {zones.map((name) => (
                          <option key={name}>{name}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="讲解词">
                      <textarea
                        className="textarea"
                        value={zoneSettings.text}
                        onChange={(e) => setZoneSettings({ ...zoneSettings, text: e.target.value })}
                      />
                    </Field>
                    <Field label="本机音色">
                      <select
                        className="select"
                        value={zoneSettings.voice}
                        onChange={(e) => setZoneSettings({ ...zoneSettings, voice: e.target.value })}
                      >
                        <option value="">默认中文音色</option>
                        {voices.map((voice) => (
                          <option key={voice.voiceURI} value={voice.voiceURI}>
                            {voice.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="讲解风格">
                      <select
                        className="select"
                        value={zoneSettings.delivery}
                        onChange={(e) =>
                          setZoneSettings({ ...zoneSettings, delivery: e.target.value as ExhibitZone['delivery'] })
                        }
                      >
                        {['自然', '慢速', '轻快'].map((label) => (
                          <option key={label}>{label}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="触发条件">
                      <select
                        className="select"
                        value={zoneSettings.trigger}
                        onChange={(e) =>
                          setZoneSettings({ ...zoneSettings, trigger: e.target.value as ExhibitZone['trigger'] })
                        }
                      >
                        <option>进入</option>
                        <option>停留</option>
                      </select>
                    </Field>
                    {zoneSettings.trigger === '停留' && (
                      <Field label="停留秒数">
                        <input
                          className="input"
                          type="number"
                          min="1"
                          max="60"
                          value={zoneSettings.seconds}
                          onChange={(e) =>
                            setZoneSettings({
                              ...zoneSettings,
                              seconds: Math.max(1, Math.min(60, Number(e.target.value))),
                            })
                          }
                        />
                      </Field>
                    )}
                    <button
                      className="btn"
                      disabled={!activeZone || !zoneSettings.text.trim() || busy}
                      onClick={() => write({ ...layout, zones: { ...layout.zones, [activeZone]: zoneSettings } })}
                    >
                      保存展区讲解
                    </button>
                  </div>
                </Card>
              </div>
            )}
            <div className="stack" style={{ minWidth: 0 }}>
              <ExhibitionScene
                boards={boards}
                layout={layout}
                height={compact ? 320 : 520}
                compact={compact}
                onBoard={setCurrent}
                onZone={setZone}
                onItem={setSelectedItem}
                placing={editing && !!(pendingKind || movingItem)}
                onPlace={place}
              />
              <Card title={current?.title ?? '展区讲解'} meta={zone ?? '进入展区后开始讲解'}>
                {current && <p>{layout.zones[current.zone]?.text || current.narration}</p>}
                <div className="btn-row">
                  <button className="btn" onClick={() => setNarration(!narration)}>
                    {narration ? '关闭语音讲解' : '开启语音讲解'}
                  </button>
                  {!voices.length && <span className="caption">可播放随课程提供的四段讲解。自定义讲解词需要本机中文音色。</span>}
                </div>
                <audio ref={narrationAudio} preload="none" aria-label="展区语音讲解" />
              </Card>
              {editing && layout.items.length > 0 && (
                <Card title="已布展元素">
                  <div className="stack">
                    {layout.items.map((item) => (
                      <div className="between" key={item.id}>
                        <span>
                          {item.title} · {ELEMENT_LABEL[item.kind]}
                        </span>
                        <div className="btn-row">
                          <button
                            className="btn btn-sm"
                            onClick={() => {
                              setFile(undefined);
                              setAsset(undefined);
                              setPendingKind(undefined);
                              setMovingItem(item);
                            }}
                          >
                            调整位置
                          </button>
                          <button
                            className="btn btn-sm"
                            onClick={() => {
                              setDraft(item);
                              setFile(undefined);
                              setAsset(undefined);
                            }}
                          >
                            编辑
                          </button>
                          <button className="btn btn-sm danger" onClick={() => setDeleting(item)}>
                            删除
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          </div>
          <Card title="导览展板">
            <div className="grid grid-4">
              {path.map((board) => (
                <div key={board.id}>
                  <b>{board.title}</b>
                  <p className="caption">{board.brief}</p>
                </div>
              ))}
            </div>
          </Card>
        </>
      )}
      <Modal open={assetOpen} title="公共素材库" wide onClose={() => setAssetOpen(false)}>
        <PublicMaterials
          cid={cid}
          onUse={(item) => {
            setAsset(item);
            setPendingKind('picture');
            setAssetOpen(false);
          }}
        />
      </Modal>
      <Modal
        open={stylesOpen}
        title={`展板样式库（${BOARD_STYLES.length} 种）`}
        wide
        onClose={() => setStylesOpen(false)}
      >
        <div className="grid grid-4">
          {BOARD_STYLES.map((style) => (
            <button
              key={style.id}
              className="exhibition-style"
              style={{ background: style.surface, color: style.color, borderColor: style.color }}
              onClick={() => {
                setSelectedStyle(style.id);
                setStylesOpen(false);
              }}
            >
              {style.id}
            </button>
          ))}
        </div>
      </Modal>
      <Modal
        open={!!draft}
        title={draft ? `编辑${ELEMENT_LABEL[draft.kind]}` : ''}
        onClose={() => {
          setDraft(undefined);
          setFile(undefined);
          setAsset(undefined);
        }}
        footer={
          <button
            className="btn btn-primary"
            disabled={busy || !draft?.title.trim() || !!missingContent}
            onClick={saveItem}
          >
            保存到展厅
          </button>
        }
      >
        {draft && (
          <div className="stack">
            <Field label="元素标题">
              <input
                className="input"
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              />
            </Field>
            <Field label="展板样式">
              <select
                className="select"
                value={draft.style}
                onChange={(e) => setDraft({ ...draft, style: e.target.value })}
              >
                {BOARD_STYLES.map((style) => (
                  <option key={style.id}>{style.id}</option>
                ))}
              </select>
            </Field>
            {draft.kind === 'text' ? (
              <Field label="展板正文">
                <textarea
                  className="textarea"
                  value={draft.content}
                  onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                />
              </Field>
            ) : (
              <Field label="资源链接">
                <input
                  className="input"
                  type="url"
                  value={draft.content}
                  onChange={(e) => setDraft({ ...draft, content: e.target.value, mediaKey: undefined })}
                />
              </Field>
            )}
            {ACCEPT[draft.kind] && (
              <FileDropzone
                accept={ACCEPT[draft.kind]!}
                maxSize={assetLimit}
                label="导入本地素材"
                hint={`${ACCEPT[draft.kind]}，文件不超过 40 MB`}
                progress={file || asset || draft.mediaKey ? 100 : undefined}
                onFile={setFile}
              />
            )}
            {asset && <img alt={asset.name} src={assetArtwork(asset)} style={{ width: '100%', maxWidth: 320 }} />}
            {file && <p className="caption">{file.name}</p>}
          </div>
        )}
      </Modal>
      <Modal open={!!selectedItem} title={selectedItem?.title} onClose={() => setSelectedItem(undefined)}>
        {selectedItem && <ExhibitContent item={selectedItem} />}
      </Modal>
      <ConfirmDialog
        busy={busy}
        open={generating}
        title="套用空间模板"
        impact="替换展厅空间，保留课程展板和展区讲解。已布展的自定义元素将移除。"
        confirmText="套用模板"
        onCancel={() => setGenerating(false)}
        onConfirm={async () => {
          if (
            await write(
              { ...layout, template, title: templateTitle.trim(), items: [], deployed: false },
              '已建立展厅空间',
            )
          )
            setGenerating(false);
        }}
      />
      <ConfirmDialog
        busy={busy}
        open={!!deleting}
        title="删除布展元素"
        danger
        impact={`从展厅移除“${deleting?.title ?? ''}”。`}
        confirmText="删除"
        onCancel={() => setDeleting(undefined)}
        onConfirm={async () => {
          if (await write({ ...layout, items: layout.items.filter((item) => item.id !== deleting?.id) }))
            setDeleting(undefined);
        }}
      />
      {compact && (
        <footer className="caption" style={{ textAlign: 'center' }}>
          {PRODUCT.name} {PRODUCT.version}
        </footer>
      )}
    </div>
  );
}
