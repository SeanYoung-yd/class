import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ExhibitionBoard } from '@/types/domain';
import { getMedia } from '@/lib/mediaStore';
import { safeMediaUrl } from './editorStorage';

export const ELEMENT_LABEL = {
  picture: '图片',
  film: '视频',
  text: '文字',
  website: '网页',
  object3d: '3D 模型',
} as const;
export type ElementKind = keyof typeof ELEMENT_LABEL;
export interface ExhibitElement {
  id: string;
  kind: ElementKind;
  title: string;
  content: string;
  x: number;
  z: number;
  yaw: number;
  style: string;
  mediaKey?: string;
}
export interface ExhibitZone {
  text: string;
  voice: string;
  delivery: '自然' | '慢速' | '轻快';
  trigger: '进入' | '停留';
  seconds: number;
}
export interface ExhibitionLayout {
  template: string;
  title: string;
  items: ExhibitElement[];
  zones: Record<string, ExhibitZone>;
  deployed: boolean;
}
export const EXHIBITION_TEMPLATES = [
  { name: '中央长廊', width: 28, depth: 66, wall: 0x29445c, floor: 0x202d39, wide: 4.5 },
  { name: '开阔展馆', width: 40, depth: 60, wall: 0xb9c7d7, floor: 0x6a7987, wide: 7 },
  { name: '暖光专题馆', width: 32, depth: 72, wall: 0x5d503e, floor: 0x332c28, wide: 5.5 },
];
export const INITIAL_LAYOUT: ExhibitionLayout = {
  template: EXHIBITION_TEMPLATES[0].name,
  title: '刑事侦查学三维虚拟展厅',
  items: [],
  zones: {},
  deployed: true,
};
const PALETTES = [
  { name: '藏蓝', color: '#183b69', surface: '#edf4fd' },
  { name: '杉绿', color: '#275743', surface: '#ebf4ef' },
  { name: '赭石', color: '#804e2b', surface: '#f7ede2' },
  { name: '烟紫', color: '#54396e', surface: '#f2edf7' },
  { name: '灰蓝', color: '#334d5e', surface: '#eff3f5' },
];
const BOARD_FORMATS = ['标题边栏', '居中题签', '全幅封面', '分栏图文', '上下图文', '内容摘要', '宽屏视频', '竖屏视频'];
export const BOARD_STYLES = PALETTES.flatMap((palette) =>
  BOARD_FORMATS.map((format, index) => ({ ...palette, id: `${palette.name} · ${format}`, format, index })),
);
export const DEFAULT_BOARD_STYLE = BOARD_STYLES[0].id;

type Point = { x: number; z: number; yaw: number };
type ItemAction = (item: ExhibitElement) => void;
interface SceneProps {
  boards: ExhibitionBoard[];
  layout?: ExhibitionLayout;
  height?: number;
  compact?: boolean;
  onBoard?: (board: ExhibitionBoard | null) => void;
  onZone?: (zone: string | null) => void;
  onItem?: ItemAction;
  onPlace?: (point: Point, itemType?: string) => void;
  placing?: boolean;
}
interface CollisionBox {
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
}

function boardTexture(title: string, brief: string, styleId: string, video: boolean) {
  const style = BOARD_STYLES.find((s) => s.id === styleId) ?? BOARD_STYLES[0];
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = style.surface;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = style.color;
  const cover = style.index === 2 || style.index >= 6;
  if (cover) ctx.fillRect(0, 0, canvas.width, canvas.height);
  else if (style.index === 0) ctx.fillRect(0, 0, 14, canvas.height);
  else if (style.index === 1) ctx.fillRect(0, 0, canvas.width, 12);
  else if (style.index === 3) ctx.fillRect(0, 0, 144, canvas.height);
  else if (style.index === 4) ctx.fillRect(0, 0, canvas.width, 82);
  else ctx.fillRect(26, 28, 62, 6);
  const startX = style.index === 3 ? 168 : 36;
  const startY = style.index === 4 ? 125 : 94;
  function write(value: string, x: number, y: number, width: number, lineHeight: number, maxLines: number) {
    let line = '',
      count = 0;
    for (const char of value) {
      if (ctx.measureText(line + char).width > width) {
        ctx.fillText(line, x, y + count * lineHeight);
        if (++count >= maxLines) return;
        line = char;
      } else line += char;
    }
    ctx.fillText(line, x, y + count * lineHeight);
  }
  ctx.fillStyle = cover ? '#ffffff' : style.color;
  ctx.font = 'bold 35px sans-serif';
  if (style.index === 1) ctx.textAlign = 'center';
  write(title, style.index === 1 ? 256 : startX, startY, 460 - startX, 41, 2);
  if (video) {
    ctx.beginPath();
    ctx.moveTo(238, 164);
    ctx.lineTo(238, 216);
    ctx.lineTo(282, 190);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.font = '20px sans-serif';
    write(brief, style.index === 1 ? 256 : startX, startY + 92, 465 - startX, 27, 3);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function disposeObject(object: THREE.Object3D) {
  object.traverse((node) => {
    const mesh = node as THREE.Mesh;
    mesh.geometry?.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    materials.forEach((material) => {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
      material.dispose();
    });
  });
}

export function ExhibitionScene(props: SceneProps) {
  const { boards, layout = INITIAL_LAYOUT, height = 520, compact = false } = props;
  const hostRef = useRef<HTMLDivElement>(null);
  const callbacks = useRef(props);
  callbacks.current = props;
  const controls = useRef<{
    mode: (value: 'tour' | 'free') => void;
    pause: (value: boolean) => void;
    replay: () => void;
    motion: (key: string, held: boolean) => void;
  }>();
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'tour' | 'free'>('tour');
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [nearBoard, setNearBoard] = useState<ExhibitionBoard | null>(null);
  const [nearZone, setNearZone] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const template = EXHIBITION_TEMPLATES.find((t) => t.name === layout.template) ?? EXHIBITION_TEMPLATES[0];
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      setError('当前设备无法启动三维渲染，请启用浏览器硬件加速后重新进入。');
      return;
    }
    const canvas = renderer.domElement;
    canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
    renderer.setPixelRatio(Math.min(compact ? 1 : 1.5, devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(canvas);
    setError('');
    setMode('tour');
    setPaused(false);
    setProgress(0);
    setNearBoard(null);
    setNearZone(null);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(template.wall);
    scene.fog = new THREE.Fog(template.wall, 28, 85);
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 120);
    scene.add(new THREE.HemisphereLight(0xefefff, 0x2d3f51, 2.4));
    const light = new THREE.DirectionalLight(0xffffff, 1.7);
    light.position.set(1, 8, 2);
    scene.add(light);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(template.width, template.depth),
      new THREE.MeshStandardMaterial({ color: template.floor }),
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    const grid = new THREE.GridHelper(template.depth, Math.round(template.depth / 2), 0x71879f, 0x516374);
    grid.scale.x = template.width / template.depth;
    grid.position.y = 0.005;
    scene.add(grid);
    const wall = new THREE.MeshStandardMaterial({ color: template.wall, side: THREE.DoubleSide });
    for (const [x, z, width, rotation] of [
      [0, -template.depth / 2, template.width, 0],
      [0, template.depth / 2, template.width, Math.PI],
      [-template.width / 2, 0, template.depth, Math.PI / 2],
      [template.width / 2, 0, template.depth, -Math.PI / 2],
    ]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, 6), wall);
      panel.position.set(x, 3, z);
      panel.rotation.y = rotation;
      scene.add(panel);
    }
    const path = boards
      .filter((board) => board.pathOrder != null)
      .slice()
      .sort((a, b) => a.pathOrder! - b.pathOrder!);
    const sides = boards.filter((board) => board.pathOrder == null);
    const boardLocations: { board: ExhibitionBoard; point: Point }[] = [];
    const collision: CollisionBox[] = [];
    const selectable = new Map<THREE.Object3D, ExhibitElement>();
    const objectUrls: string[] = [];
    const videos: HTMLVideoElement[] = [];
    const videoTextures: THREE.VideoTexture[] = [];
    let alive = true;
    function addPanel(title: string, brief: string, point: Point, styleId: string, item?: ExhibitElement) {
      const style = BOARD_STYLES.find((s) => s.id === styleId) ?? BOARD_STYLES[0];
      const width = style.index === 7 ? 1.45 : style.index === 6 ? 3.2 : 2.8;
      const height = style.index === 7 ? 2.25 : style.index === 6 ? 1.55 : 1.8;
      const group = new THREE.Group();
      group.position.set(point.x, 1.6, point.z);
      group.rotation.y = point.yaw;
      scene.add(group);
      group.add(
        new THREE.Mesh(
          new THREE.BoxGeometry(width + 0.14, height + 0.14, 0.12),
          new THREE.MeshStandardMaterial({ color: style.color }),
        ),
      );
      const material = new THREE.MeshBasicMaterial({
        map: boardTexture(title, brief, style.id, item?.kind === 'film'),
      });
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
      screen.position.z = 0.065;
      group.add(screen);
      const halfWidth = (Math.abs(Math.cos(point.yaw)) * width) / 2 + Math.abs(Math.sin(point.yaw)) * 0.08;
      const halfDepth = (Math.abs(Math.sin(point.yaw)) * width) / 2 + Math.abs(Math.cos(point.yaw)) * 0.08;
      collision.push({ x: point.x, z: point.z, halfWidth, halfDepth });
      if (item) selectable.set(group, item);
      return { group, material };
    }
    path.forEach((board, index) => {
      const side = index % 2 === 0 ? -1 : 1;
      const point = {
        x: side * template.wide,
        z: template.depth / 2 - 9 - (index * (template.depth - 14)) / Math.max(path.length, 1),
        yaw: side === -1 ? Math.PI / 2 : -Math.PI / 2,
      };
      boardLocations.push({ board, point });
      addPanel(board.title, board.brief, point, BOARD_STYLES[index % BOARD_STYLES.length].id);
    });
    sides.forEach((board, index) => {
      const side = index % 2 === 0 ? -1 : 1;
      const point = {
        x: side * (template.width / 2 - 0.16),
        z:
          template.depth / 2 -
          3 -
          (Math.floor(index / 2) * (template.depth - 6)) / Math.max(1, Math.ceil(sides.length / 2) - 1),
        yaw: side === -1 ? Math.PI / 2 : -Math.PI / 2,
      };
      boardLocations.push({ board, point });
      addPanel(board.title, board.brief, point, BOARD_STYLES[(index + 8) % BOARD_STYLES.length].id);
    });
    function sourceFor(item: ExhibitElement) {
      if (!item.mediaKey) return Promise.resolve(safeMediaUrl(item.content));
      return getMedia(item.mediaKey).then((blob) => {
        if (!alive || !blob) return '';
        const url = URL.createObjectURL(blob);
        objectUrls.push(url);
        return url;
      });
    }
    layout.items.forEach((item) => {
      const { group, material } = addPanel(
        item.title,
        item.kind === 'text' ? item.content : ELEMENT_LABEL[item.kind],
        item,
        item.style,
        item,
      );
      if (item.kind === 'picture')
        void sourceFor(item).then((url) => {
          if (!alive || !url) return;
          new THREE.TextureLoader().load(
            url,
            (texture) => {
              if (!alive) {
                texture.dispose();
                return;
              }
              texture.colorSpace = THREE.SRGBColorSpace;
              material.map?.dispose();
              material.map = texture;
              material.needsUpdate = true;
            },
            undefined,
            () => undefined,
          );
        });
      if (item.kind === 'film')
        void sourceFor(item).then((url) => {
          if (!alive || !url) return;
          const video = document.createElement('video');
          video.crossOrigin = 'anonymous';
          video.src = url;
          video.muted = true;
          video.loop = true;
          video.playsInline = true;
          video.preload = 'metadata';
          videos.push(video);
          group.userData.video = video;
          const texture = new THREE.VideoTexture(video);
          videoTextures.push(texture);
          texture.colorSpace = THREE.SRGBColorSpace;
          video.addEventListener(
            'playing',
            () => {
              if (!alive) return;
              material.map?.dispose();
              material.map = texture;
              material.needsUpdate = true;
            },
            { once: true },
          );
        });
      if (item.kind === 'object3d')
        void sourceFor(item).then((url) => {
          if (!alive || !url) return;
          new GLTFLoader().load(
            url,
            (gltf) => {
              if (!alive) {
                disposeObject(gltf.scene);
                return;
              }
              const box = new THREE.Box3().setFromObject(gltf.scene);
              const extent = box.getSize(new THREE.Vector3());
              const center = box.getCenter(new THREE.Vector3());
              const scale = 1.5 / Math.max(0.01, extent.x, extent.y, extent.z);
              gltf.scene.scale.setScalar(scale);
              gltf.scene.position.copy(center.multiplyScalar(-scale));
              gltf.scene.position.z += 0.8;
              group.add(gltf.scene);
            },
            undefined,
            () => undefined,
          );
        });
    });
    const pressed = new Set<string>();
    const raycaster = new THREE.Raycaster();
    let x = 0,
      z = template.depth / 2 - 3,
      yaw = 0,
      pitch = 0;
    let raf = 0,
      last = performance.now(),
      tourTime = 0,
      tourIndex = 0,
      stopped = false,
      sceneMode: 'tour' | 'free' = 'tour';
    let previousBoard: string | undefined,
      previousZone: string | null = null;
    function move(dx: number, dz: number) {
      function allowed(nextX: number, nextZ: number) {
        return (
          Math.abs(nextX) < template.width / 2 - 0.5 &&
          Math.abs(nextZ) < template.depth / 2 - 0.5 &&
          !collision.some(
            (box) => Math.abs(nextX - box.x) < box.halfWidth + 0.35 && Math.abs(nextZ - box.z) < box.halfDepth + 0.35,
          )
        );
      }
      if (allowed(x + dx, z)) x += dx;
      if (allowed(x, z + dz)) z += dz;
    }
    function freeMove(dt: number) {
      const stride = dt * 6;
      const forward =
        (pressed.has('w') || pressed.has('arrowup') ? 1 : 0) - (pressed.has('s') || pressed.has('arrowdown') ? 1 : 0);
      const side = (pressed.has('d') ? 1 : 0) - (pressed.has('a') ? 1 : 0);
      move(
        (-Math.sin(yaw) * forward + Math.cos(yaw) * side) * stride,
        (-Math.cos(yaw) * forward - Math.sin(yaw) * side) * stride,
      );
      if (pressed.has('arrowleft')) yaw += dt * 1.6;
      if (pressed.has('arrowright')) yaw -= dt * 1.6;
    }
    function tourMove(dt: number) {
      const target = boardLocations[tourIndex];
      if (!target || tourIndex >= path.length || stopped) return;
      const { point } = target;
      const dx = -x,
        dz = point.z - z;
      move(dx * Math.min(1, dt * 1.8), dz * Math.min(1, dt * 1.4));
      const targetYaw = Math.atan2(x - point.x, z - point.z);
      const difference = Math.atan2(Math.sin(targetYaw - yaw), Math.cos(targetYaw - yaw));
      yaw += difference * dt * 2.7;
      pitch *= 1 - dt * 3;
      tourTime += dt;
      if (tourTime >= 8) {
        tourTime = 0;
        tourIndex = (tourIndex + 1) % path.length;
      }
      setProgress(Math.round(((tourIndex + tourTime / 8) / path.length) * 100));
    }
    function resize() {
      const width = host!.clientWidth || 640;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    function draw(now: number) {
      if (!alive) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (sceneMode === 'tour') tourMove(dt);
      else freeMove(dt);
      camera.position.set(x, 1.65, z);
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      let current: ExhibitionBoard | null = null;
      let distance = template.wide + 1.6;
      for (const location of boardLocations) {
        const next = Math.hypot(location.point.x - x, location.point.z - z);
        if (next < distance) {
          distance = next;
          current = location.board;
        }
      }
      if (current?.id !== previousBoard) {
        previousBoard = current?.id;
        setNearBoard(current);
        callbacks.current.onBoard?.(current);
      }
      const zone = current?.zone ?? null;
      if (zone !== previousZone) {
        previousZone = zone;
        setNearZone(zone);
        callbacks.current.onZone?.(zone);
      }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(draw);
    }
    raf = requestAnimationFrame(draw);
    function setSceneMode(value: 'tour' | 'free') {
      sceneMode = value;
      setMode(value);
      stopped = false;
      setPaused(false);
    }
    function seek(clientX: number, clientY: number) {
      const rect = canvas.getBoundingClientRect();
      raycaster.setFromCamera(
        new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, (-(clientY - rect.top) / rect.height) * 2 + 1),
        camera,
      );
    }
    function place(clientX: number, clientY: number, itemType?: string) {
      seek(clientX, clientY);
      const onFloor = raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
      const point =
        onFloor && Math.hypot(onFloor.x - x, onFloor.z - z) < 12
          ? onFloor
          : new THREE.Vector3(x - Math.sin(yaw) * 4, 0, z - Math.cos(yaw) * 4);
      callbacks.current.onPlace?.(
        {
          x: THREE.MathUtils.clamp(point.x, -template.width / 2 + 1.6, template.width / 2 - 1.6),
          z: THREE.MathUtils.clamp(point.z, -template.depth / 2 + 1.6, template.depth / 2 - 1.6),
          yaw,
        },
        itemType,
      );
    }
    let dragging = false,
      originX = 0,
      originY = 0,
      lastX = 0,
      lastY = 0;
    function down(e: PointerEvent) {
      host!.focus();
      dragging = true;
      originX = lastX = e.clientX;
      originY = lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    }
    function pointerMove(e: PointerEvent) {
      if (!dragging) return;
      if (Math.hypot(e.clientX - originX, e.clientY - originY) > 4 && sceneMode === 'tour') setSceneMode('free');
      yaw -= (e.clientX - lastX) * 0.006;
      pitch = THREE.MathUtils.clamp(pitch - (e.clientY - lastY) * 0.005, -0.7, 0.7);
      lastX = e.clientX;
      lastY = e.clientY;
    }
    function up(e: PointerEvent) {
      dragging = false;
      if (Math.hypot(e.clientX - originX, e.clientY - originY) > 6) return;
      if (callbacks.current.placing) {
        place(e.clientX, e.clientY);
        return;
      }
      seek(e.clientX, e.clientY);
      const hit = raycaster.intersectObjects(Array.from(selectable.keys()), true)[0];
      let object: THREE.Object3D | undefined = hit?.object;
      while (object && !selectable.has(object)) object = object.parent ?? undefined;
      if (object) {
        const video = object.userData.video as HTMLVideoElement | undefined;
        if (video) {
          if (video.paused) void video.play().catch(() => undefined);
          else video.pause();
        }
        callbacks.current.onItem?.(selectable.get(object)!);
      }
    }
    function wheel(e: WheelEvent) {
      e.preventDefault();
      if (sceneMode === 'tour') setSceneMode('free');
      const step = Math.sign(e.deltaY) * 0.55;
      move(Math.sin(yaw) * step, Math.cos(yaw) * step);
    }
    function keyDown(e: KeyboardEvent) {
      const key = e.key.toLowerCase();
      if (!['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(key)) return;
      e.preventDefault();
      if (sceneMode === 'tour') setSceneMode('free');
      pressed.add(key);
    }
    function keyUp(e: KeyboardEvent) {
      pressed.delete(e.key.toLowerCase());
    }
    function release() {
      pressed.clear();
      dragging = false;
    }
    function drop(e: DragEvent) {
      e.preventDefault();
      place(e.clientX, e.clientY, e.dataTransfer?.getData('application/x-course-exhibit'));
    }
    function allowDrop(e: DragEvent) {
      if (e.dataTransfer?.types.includes('application/x-course-exhibit')) e.preventDefault();
    }
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', pointerMove);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('wheel', wheel, { passive: false });
    canvas.addEventListener('dragover', allowDrop);
    canvas.addEventListener('drop', drop);
    host.addEventListener('keydown', keyDown);
    host.addEventListener('keyup', keyUp);
    host.addEventListener('blur', release);
    controls.current = {
      mode: setSceneMode,
      pause: (value) => {
        stopped = value;
        setPaused(value);
      },
      replay: () => {
        x = 0;
        z = template.depth / 2 - 3;
        yaw = 0;
        pitch = 0;
        tourIndex = 0;
        tourTime = 0;
        setSceneMode('tour');
      },
      motion: (key, held) => {
        if (held) {
          if (sceneMode === 'tour') setSceneMode('free');
          pressed.add(key);
        } else pressed.delete(key);
      },
    };
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      observer.disconnect();
      host.removeEventListener('keydown', keyDown);
      host.removeEventListener('keyup', keyUp);
      host.removeEventListener('blur', release);
      videos.forEach((video) => {
        video.pause();
        video.removeAttribute('src');
        video.load();
      });
      videoTextures.forEach((texture) => texture.dispose());
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
      callbacks.current.onZone?.(null);
      disposeObject(scene);
      renderer.dispose();
      canvas.remove();
      controls.current = undefined;
    };
  }, [boards, layout.template, layout.items, height, compact]);

  return (
    <div className="scene-card exhibition-scene">
      <div
        className="three-host"
        ref={hostRef}
        style={{ height }}
        role="application"
        aria-label="三维展厅，可拖拽转向，方向键移动"
        tabIndex={0}
      >
        {error && (
          <div className="scene-fallback" role="alert">
            {error}
          </div>
        )}
        {!error && (
          <div className="scene-hint">
            {props.placing ? '点击地面放置元素' : mode === 'tour' ? '自动导览' : '方向键移动 · 拖拽转向'}
          </div>
        )}
        {nearBoard && (
          <div className="board-caption">
            <span className="tag gold">{nearZone}</span>
            <b>{nearBoard.title}</b>
            <div className="caption">{nearBoard.brief}</div>
          </div>
        )}
      </div>
      {!error && (
        <div className="scene-toolbar">
          <div className="btn-row">
            <button
              className={`btn btn-sm ${mode === 'tour' ? 'btn-primary' : ''}`}
              onClick={() => controls.current?.mode('tour')}
            >
              自动导览
            </button>
            <button
              className={`btn btn-sm ${mode === 'free' ? 'btn-primary' : ''}`}
              onClick={() => controls.current?.mode('free')}
            >
              自由漫游
            </button>
            {mode === 'tour' && (
              <>
                <button className="btn btn-sm" onClick={() => controls.current?.pause(!paused)}>
                  {paused ? '继续导览' : '暂停导览'}
                </button>
                <button className="btn btn-sm" onClick={() => controls.current?.replay()}>
                  重播
                </button>
              </>
            )}
            {(
              [
                ['w', '前进'],
                ['s', '后退'],
                ['arrowleft', '左转'],
                ['arrowright', '右转'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                className="btn btn-sm"
                style={{ touchAction: 'none' }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  controls.current?.motion(key, true);
                }}
                onPointerUp={() => controls.current?.motion(key, false)}
                onPointerCancel={() => controls.current?.motion(key, false)}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    controls.current?.motion(key, true);
                  }
                }}
                onKeyUp={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') controls.current?.motion(key, false);
                }}
                onBlur={() => controls.current?.motion(key, false)}
              >
                {label}
              </button>
            ))}
          </div>
          {mode === 'tour' && (
            <div className="tour-progress" style={{ width: 120 }} aria-label={`导览进度 ${progress}%`}>
              <span style={{ width: `${progress}%` }} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
