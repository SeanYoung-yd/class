import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { MaterialBadge } from '@/components/ui';

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')));
  } catch { return false; }
}

function disposeScene(scene: THREE.Scene) {
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(material)) material.forEach((m) => m.dispose());
    else material?.dispose();
    const texture = (material as any)?.map as THREE.Texture | undefined;
    texture?.dispose();
  });
}

function makeRenderer(host: HTMLDivElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
  renderer.setSize(host.clientWidth || 640, host.clientHeight || 420);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  renderer.domElement.style.touchAction = 'none';
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  host.appendChild(renderer.domElement);
  return renderer;
}

function baseLights(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight(0xe8f1ff, 0x27384a, 1.35));
  const dir = new THREE.DirectionalLight(0xffffff, 2.1);
  dir.position.set(4, 7, 5);
  dir.castShadow = true;
  dir.shadow.mapSize.set(1024, 1024);
  scene.add(dir);
  const fill = new THREE.DirectionalLight(0xbcd8ff, 0.7);
  fill.position.set(-5, 3, -4);
  scene.add(fill);
}

function SceneFallback({ title, reason }: { title: string; reason: string }) {
  return <div className="scene-fallback" role="status">
    <b>{title}</b>
    <div className="caption" style={{ marginTop: 6 }}>{reason}</div>
    <div className="caption" style={{ marginTop: 6 }}>可以使用右侧列表查看模型与热点信息。</div>
  </div>;
}

function labelTexture(title: string, subtitle: string, tone = '#1F4E8C') {
  const canvas = document.createElement('canvas');
  canvas.width = 768; canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#F7FAFE'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = tone; ctx.fillRect(0, 0, 18, canvas.height);
  ctx.fillStyle = '#1F2937'; ctx.font = '600 42px "Microsoft YaHei", sans-serif';
  wrapText(ctx, title, 56, 96, 650, 52);
  ctx.fillStyle = '#6B7280'; ctx.font = '26px "Microsoft YaHei", sans-serif';
  wrapText(ctx, subtitle, 56, 250, 650, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
  let line = ''; let row = 0;
  for (const ch of text) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) { ctx.fillText(line, x, y + row * lineHeight); line = ch; row += 1; }
    else line = test;
  }
  if (line) ctx.fillText(line, x, y + row * lineHeight);
}

/* ------------------------------------------------------------------ */
/* 3D 模型详情：360° 旋转、缩放、层显隐、热点投影                       */
/* ------------------------------------------------------------------ */
export function ModelScene({ model, selectedId, onSelect, height = 460 }: { model: { id: string; name: string; category: string; hotspots: { id: string; name: string; x: number; y: number; z: number; intro: string; media: string }[] }; selectedId?: string; onSelect?: (h: any) => void; height?: number }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<{ zoom: (d: number) => void; reset: () => void; setLayer: (l: string, on: boolean) => void; setAuto: (v: boolean) => void } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [positions, setPositions] = useState<{ id: string; x: number; y: number }[]>([]);
  const [zoomLabel, setZoomLabel] = useState('1.0×');
  const [layer, setLayer] = useState({ structure: true, surface: true, trace: true });
  const [auto, setAuto] = useState(false);
  const [sceneStatus, setSceneStatus] = useState('三维模型已加载，可拖拽旋转、滚轮缩放');

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (!supportsWebGL()) { setError('当前浏览器未启用 WebGL，三维查看暂不可用'); return; }
    let renderer: THREE.WebGLRenderer;
    try { renderer = makeRenderer(host); } catch { setError('三维渲染初始化失败，请更新浏览器后重试'); return; }
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0d1b2a);
    scene.fog = new THREE.Fog(0x0d1b2a, 12, 30);
    baseLights(scene);
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    const root = new THREE.Group(); scene.add(root);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(7, 64), new THREE.MeshStandardMaterial({ color: 0x15293d, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.02; scene.add(floor);
    const grid = new THREE.GridHelper(14, 28, 0x2b4b6b, 0x1c3349); grid.position.y = 0; scene.add(grid);

    const part = (mesh: THREE.Object3D, tag: string) => { mesh.userData.layer = tag; root.add(mesh); return mesh; };
    const id = model.id;
    if (id === 'MODEL-001' || model.category === '痕迹物证') {
      part(new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.8, 0.16), new THREE.MeshStandardMaterial({ color: 0x8a6a4b, roughness: 0.7 })), 'structure').position.set(0, 1.4, 0);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 3.0, 0.12), new THREE.MeshStandardMaterial({ color: 0x5f4632, roughness: 0.8 }));
      frame.position.set(0, 1.5, -0.1); part(frame, 'structure');
      const lock = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.16, 24), new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.8, roughness: 0.3 }));
      lock.rotation.x = Math.PI / 2; lock.position.set(0.45, 1.55, 0.14); part(lock, 'surface');
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.025, 12, 24), new THREE.MeshStandardMaterial({ color: 0xd8b24a, metalness: 0.9, roughness: 0.25 }));
      handle.position.set(0.45, 1.28, 0.2); part(handle, 'surface');
      for (let i = 0; i < 7; i += 1) {
        const scratch = new THREE.Mesh(new THREE.BoxGeometry(0.26 + i * 0.03, 0.006, 0.012), new THREE.MeshStandardMaterial({ color: 0xe7d9b0 }));
        scratch.position.set(0.52, 1.52 + i * 0.018, 0.23); scratch.rotation.z = -0.2 + i * 0.08; part(scratch, 'trace');
      }
      const dust = new THREE.Mesh(new THREE.CircleGeometry(0.5, 32), new THREE.MeshStandardMaterial({ color: 0x6d5f4b, transparent: true, opacity: 0.45 }));
      dust.rotation.x = -Math.PI / 2; dust.position.set(0.4, 0.01, 0.8); part(dust, 'trace');
    } else if (id === 'MODEL-002' || model.category === '现场重建') {
      part(new THREE.Mesh(new THREE.BoxGeometry(5, 0.1, 4), new THREE.MeshStandardMaterial({ color: 0x34495e, roughness: 0.9 })), 'structure').position.y = 0.02;
      const blood = new THREE.MeshStandardMaterial({ color: 0x7e1d1d, roughness: 0.55, transparent: true, opacity: 0.85 });
      [[0.4, 0.4, 0.9], [-1.2, 0.8, 0.45], [1.5, -0.6, 0.55], [0.1, -1.2, 0.3]].forEach(([x, z, r]) => {
        const drop = new THREE.Mesh(new THREE.CircleGeometry(r, 36), blood);
        drop.rotation.x = -Math.PI / 2; drop.position.set(x, 0.08, z); part(drop, 'trace');
      });
      const table = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 0.9), new THREE.MeshStandardMaterial({ color: 0xb08b5b, roughness: 0.7 }));
      table.position.set(-1.8, 0.75, -1.2); part(table, 'structure');
      for (const [x, z] of [[-2.6, -1.6], [-1, -1.6], [-2.6, -0.8], [-1, -0.8]]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.75, 0.08), new THREE.MeshStandardMaterial({ color: 0x84633f })); leg.position.set(x, 0.37, z); part(leg, 'structure'); }
      const tape = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.02, 0.03), new THREE.MeshStandardMaterial({ color: 0xd6b23a })); tape.position.set(0, 0.06, 1.7); part(tape, 'surface');
    } else if (id === 'MODEL-003' || model.category === '工具痕迹') {
      part(new THREE.Mesh(new THREE.BoxGeometry(4, 0.08, 3), new THREE.MeshStandardMaterial({ color: 0x4a5b46, roughness: 0.95 })), 'structure').position.y = 0.02;
      const sole = new THREE.Mesh(new THREE.CircleGeometry(0.55, 32), new THREE.MeshStandardMaterial({ color: 0x2c2925, roughness: 0.9 }));
      sole.scale.set(0.75, 1.55, 1); sole.rotation.x = -Math.PI / 2; sole.position.set(0, 0.09, 0.1); part(sole, 'trace');
      const heel = new THREE.Mesh(new THREE.CircleGeometry(0.3, 24), new THREE.MeshStandardMaterial({ color: 0x2c2925 }));
      heel.scale.set(0.8, 1, 1); heel.rotation.x = -Math.PI / 2; heel.position.set(0, 0.09, -0.7); part(heel, 'trace');
      for (let i = 0; i < 5; i += 1) {
        const toe = new THREE.Mesh(new THREE.CircleGeometry(0.11, 16), new THREE.MeshStandardMaterial({ color: 0x2c2925 }));
        toe.rotation.x = -Math.PI / 2; toe.position.set((i - 2) * 0.18, 0.09, 1.0 + Math.abs(i - 2) * 0.04); part(toe, 'trace');
      }
      const ruler = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.02, 0.12), new THREE.MeshStandardMaterial({ color: 0xd9c07a }));
      ruler.position.set(0, 0.11, -1.1); part(ruler, 'surface');
    } else {
      part(new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.25, 48), new THREE.MeshStandardMaterial({ color: 0x2a4a66, roughness: 0.75 })), 'structure').position.y = 0.12;
      part(new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 1), new THREE.MeshStandardMaterial({ color: 0x4f83b8, metalness: 0.25, roughness: 0.4, flatShading: true })), 'surface').position.y = 1.5;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.03, 12, 64), new THREE.MeshStandardMaterial({ color: 0xc9a227 }));
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.95; part(ring, 'trace');
    }

    const hsMaterial = new THREE.MeshBasicMaterial({ color: 0xc9a227 });
    model.hotspots.forEach((h) => {
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 16), hsMaterial);
      sphere.position.set(h.x * 2.2, 1.3 + h.y * 1.6, h.z * 2.2);
      sphere.userData.hotspotId = h.id; root.add(sphere);
    });

    let yaw = 0.45, pitch = 0.28, radius = 6.2, autoSpeed = 0;
    let raf = 0; let alive = true; let last = performance.now();
    const target = new THREE.Vector3(0, 1.2, 0);
    function resize() {
      const w = host!.clientWidth || 640; const h = host!.clientHeight || height;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    const ro = new ResizeObserver(resize); ro.observe(host); resize();

    function frame(now: number) {
      if (!alive) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (autoSpeed) yaw += autoSpeed * dt;
      camera.position.set(Math.sin(yaw) * Math.cos(pitch) * radius, Math.sin(pitch) * radius + 1.2, Math.cos(yaw) * Math.cos(pitch) * radius);
      camera.lookAt(target);
      renderer.render(scene, camera);
      if (now % 2 < 1.1) {
        const next: { id: string; x: number; y: number }[] = [];
        model.hotspots.forEach((h, i) => {
          const v = root.children.filter((c) => c.userData.hotspotId)[i]?.position;
          if (!v) return;
          const p = v.clone().project(camera);
          next.push({ id: h.id, x: ((p.x + 1) / 2) * 100, y: ((1 - p.y) / 2) * 100 });
        });
        setPositions(next);
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    const canvas = renderer.domElement;
    let dragging = false; let lx = 0; let ly = 0;
    const onDown = (e: PointerEvent) => { dragging = true; lx = e.clientX; ly = e.clientY; canvas.setPointerCapture(e.pointerId); setSceneStatus('正在旋转模型'); };
    const onMove = (e: PointerEvent) => { if (!dragging) return; yaw -= (e.clientX - lx) * 0.008; pitch = Math.max(-0.2, Math.min(1.15, pitch + (e.clientY - ly) * 0.006)); lx = e.clientX; ly = e.clientY; };
    const onUp = () => { dragging = false; setSceneStatus('旋转结束'); };
    const onWheel = (e: WheelEvent) => { e.preventDefault(); radius = Math.max(2.6, Math.min(12, radius + e.deltaY * 0.004)); setZoomLabel(`${(6.2 / radius).toFixed(1)}×`); };
    canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp); canvas.addEventListener('wheel', onWheel, { passive: false });
    const onKey = (e: KeyboardEvent) => {
      if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','Home'].includes(e.key)) {
        e.preventDefault();
        if (e.key === 'ArrowLeft') yaw -= 0.12; if (e.key === 'ArrowRight') yaw += 0.12;
        if (e.key === 'ArrowUp') pitch = Math.min(1.15, pitch + 0.08); if (e.key === 'ArrowDown') pitch = Math.max(-0.2, pitch - 0.08);
        if (e.key === '+' || e.key === '=') { radius = Math.max(2.6, radius - 0.5); setZoomLabel(`${(6.2 / radius).toFixed(1)}×`); }
        if (e.key === '-') { radius = Math.min(12, radius + 0.5); setZoomLabel(`${(6.2 / radius).toFixed(1)}×`); }
        if (e.key === 'Home') { yaw = 0.45; pitch = 0.28; radius = 6.2; setZoomLabel('1.0×'); }
        setSceneStatus('已用键盘调整视角');
      }
    };
    host.addEventListener('keydown', onKey);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setError('三维上下文暂时丢失，请点击重试'); });
    canvas.addEventListener('webglcontextrestored', () => setError(null));

    apiRef.current = {
      zoom: (d) => { radius = Math.max(2.6, Math.min(12, radius + d)); setZoomLabel(`${(6.2 / radius).toFixed(1)}×`); },
      reset: () => { yaw = 0.45; pitch = 0.28; radius = 6.2; setZoomLabel('1.0×'); },
      setLayer: (l, on) => { root.children.forEach((c) => { if (c.userData.layer === l) c.visible = on; }); },
      setAuto: (v) => { autoSpeed = v ? 0.22 : 0; }
    };
    return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); host.removeEventListener('keydown', onKey); canvas.removeEventListener('webglcontextlost', () => {}); disposeScene(scene); renderer.dispose(); if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement); apiRef.current = null; };
  }, [model.id]);

  useEffect(() => { apiRef.current?.setLayer('structure', layer.structure); apiRef.current?.setLayer('surface', layer.surface); apiRef.current?.setLayer('trace', layer.trace); }, [layer]);
  useEffect(() => { apiRef.current?.setAuto(auto); }, [auto]);

  return <div className="scene-card">
    <div className="three-host" ref={hostRef} style={{ height }} role="application" aria-label={`${model.name} 三维模型，可拖拽旋转、滚轮缩放、方向键调整视角`} tabIndex={0}>
      {error && <SceneFallback title="三维查看暂不可用" reason={error} />}
      {!error && positions.map((p, i) => {
        const h = model.hotspots[i]; if (!h) return null;
        return <button key={h.id} className={`hs-dot ${selectedId === h.id ? 'active' : ''}`} style={{ left: `${p.x}%`, top: `${p.y}%` }} onClick={() => onSelect?.(h)} aria-label={`热点：${h.name}`} title={h.name}>{i + 1}</button>;
      })}
      {!error && <div className="scene-hint" aria-hidden="true">拖拽旋转 · 滚轮缩放 · 方向键调整</div>}
      <span className="sr-only" aria-live="polite">{sceneStatus}</span>
    </div>
    {!error && <div className="scene-toolbar">
      <div className="btn-row">
        <button className="btn btn-sm" onClick={() => apiRef.current?.zoom(-0.8)} aria-label="放大模型">放大 +</button>
        <button className="btn btn-sm" onClick={() => apiRef.current?.zoom(0.8)} aria-label="缩小模型">缩小 −</button>
        <button className="btn btn-sm" onClick={() => apiRef.current?.reset()}>复位</button>
        <button className={auto ? 'btn btn-sm btn-primary' : 'btn btn-sm'} aria-pressed={auto} onClick={() => setAuto((v) => !v)}>{auto ? '停止自动旋转' : '自动旋转'}</button>
        <span className="caption">缩放 {zoomLabel}</span>
      </div>
      <div className="btn-row" role="group" aria-label="图层显示">
        {(['structure', 'surface', 'trace'] as const).map((l) => <label key={l} className="check"><input type="checkbox" checked={layer[l]} onChange={(e) => setLayer({ ...layer, [l]: e.target.checked })} />{l === 'structure' ? '结构' : l === 'surface' ? '表面' : '痕迹'}</label>)}
      </div>
    </div>}
  </div>;
}

/* ------------------------------------------------------------------ */
/* 虚拟展厅：40 展板三维空间、自动导览与自由漫游                        */
/* ------------------------------------------------------------------ */
export function ExhibitionScene({ boards, height = 520, onBoard, compact = false }: { boards: any[]; height?: number; onBoard?: (b: any) => void; compact?: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<{ setMode: (m: 'tour' | 'free') => void; replay: () => void; pause: (v: boolean) => void } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'tour' | 'free'>('tour');
  const [paused, setPaused] = useState(false);
  const [current, setCurrent] = useState<any>(null);
  const [progress, setProgress] = useState(0);
  const [sceneStatus, setSceneStatus] = useState('三维展厅已加载，自动导览从入口开始');

  useEffect(() => {
    const host = hostRef.current; if (!host) return;
    if (!supportsWebGL()) { setError('当前浏览器未启用 WebGL，三维展厅暂不可用'); return; }
    let renderer: THREE.WebGLRenderer;
    try { renderer = makeRenderer(host); } catch { setError('三维渲染初始化失败，请更新浏览器后重试'); return; }
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x081521); scene.fog = new THREE.Fog(0x081521, 18, 42);
    baseLights(scene);
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(32, 44), new THREE.MeshStandardMaterial({ color: 0x1b2d3d, roughness: 0.85, metalness: 0.1 }));
    floor.rotation.x = -Math.PI / 2; scene.add(floor);
    const grid = new THREE.GridHelper(44, 44, 0x2c4c66, 0x1d3548); grid.position.y = 0.01; scene.add(grid);
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x22384d, roughness: 0.9, side: THREE.DoubleSide });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(32, 8), wallMat); back.position.set(0, 4, -22); scene.add(back);
    const left = new THREE.Mesh(new THREE.PlaneGeometry(44, 8), wallMat); left.rotation.y = Math.PI / 2; left.position.set(-16, 4, 0); scene.add(left);
    const right = left.clone(); right.position.x = 16; right.rotation.y = -Math.PI / 2; scene.add(right);

    const zones = ['现场勘查', '侦查措施', '讯问规范', '证据审查'];
    const boardMeshes: { board: any; mesh: THREE.Group; pos: THREE.Vector3 }[] = [];
    const pathBoards = boards.filter((b) => b.pathOrder != null).sort((a, b) => a.pathOrder - b.pathOrder);
    const freeBoards = boards.filter((b) => b.pathOrder == null);

    function addBoard(board: any, pos: THREE.Vector3, rotY: number) {
      const group = new THREE.Group();
      const frame = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.1, 0.1), new THREE.MeshStandardMaterial({ color: 0x0f2133, metalness: 0.2, roughness: 0.6 }));
      group.add(frame);
      const texture = labelTexture(board.title, `${board.zone} · ${board.id}`, board.pathOrder != null ? '#C9A227' : '#2E7DD1');
      const face = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.9), new THREE.MeshBasicMaterial({ map: texture }));
      face.position.z = 0.06; group.add(face);
      const light = new THREE.PointLight(0x9fc7ff, compact ? 4 : 8, 7); light.position.set(0, 0.9, 1.2); group.add(light);
      group.position.copy(pos); group.rotation.y = rotY; scene.add(group);
      boardMeshes.push({ board, mesh: group, pos });
    }

    const zoneIndex: Record<string, number> = { 现场勘查: 0, 侦查措施: 1, 讯问规范: 2, 证据审查: 3 };
    pathBoards.forEach((b, i) => {
      const z = -14 + i * 8.5;
      addBoard(b, new THREE.Vector3(i % 2 === 0 ? -5.2 : 5.2, 1.9, z), i % 2 === 0 ? Math.PI / 2 : -Math.PI / 2);
    });
    freeBoards.forEach((b, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      const row = Math.floor(i / 2);
      const z = -18 + (row % 10) * 3.8;
      addBoard(b, new THREE.Vector3(side * 15.4, 1.9, z), side === -1 ? Math.PI / 2 : -Math.PI / 2);
    });

    let camX = 0, camZ = 16, yaw = 0, pitch = 0;
    let tourIndex = 0, tourT = 0, tourPaused = false, modeNow: 'tour' | 'free' = 'tour';
    const tourPoints = pathBoards.map((_, i) => ({ x: i % 2 === 0 ? -1.2 : 1.2, z: -14 + i * 8.5 + 3.2, target: pathBoards[i] }));
    let nearest: any = null;
    let alive = true; let raf = 0; let last = performance.now();
    const keys = new Set<string>();
    function resize() { const w = host!.clientWidth || 640; const h = host!.clientHeight || height; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
    const ro = new ResizeObserver(resize); ro.observe(host); resize();

    function frame(now: number) {
      if (!alive) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (modeNow === 'tour' && !tourPaused) {
        tourT += dt;
        const point = tourPoints[Math.min(tourIndex, tourPoints.length - 1)];
        if (point) {
          camX += (point.x - camX) * Math.min(1, dt * 1.4); camZ += (point.z - camZ) * Math.min(1, dt * 1.2);
          const dx = (point.target ? (point.target.pathOrder % 2 === 0 ? -5.2 : 5.2) : 0) - camX;
          const dz = (point.target ? (-14 + (point.target.pathOrder - 1) * 8.5) : 0) - camZ;
          yaw = Math.atan2(-dx, -dz);
          if (tourT > 4.2) { tourT = 0; tourIndex = (tourIndex + 1) % Math.max(1, tourPoints.length); }
          const pct = Math.round(((tourIndex + Math.min(1, tourT / 4.2)) / Math.max(1, tourPoints.length)) * 100); setProgress((prev) => prev === pct ? prev : pct);
        }
      } else {
        const speed = keys.has('shift') ? 9 : 5;
        if (keys.has('w') || keys.has('arrowup')) { camX += Math.sin(yaw) * speed * dt; camZ += Math.cos(yaw) * speed * dt; }
        if (keys.has('s') || keys.has('arrowdown')) { camX -= Math.sin(yaw) * speed * dt; camZ -= Math.cos(yaw) * speed * dt; }
        if (keys.has('a')) camX -= Math.cos(yaw) * speed * dt;
        if (keys.has('d')) camX += Math.cos(yaw) * speed * dt;
        if (keys.has('arrowleft')) yaw += dt * 1.6;
        if (keys.has('arrowright')) yaw -= dt * 1.6;
        camX = Math.max(-14, Math.min(14, camX)); camZ = Math.max(-20, Math.min(20, camZ));
      }
      camera.position.set(camX, 1.7, camZ);
      camera.rotation.order = 'YXZ'; camera.rotation.y = yaw; camera.rotation.x = pitch;
      let best: { board: any; dist: number } | null = null;
      for (const b of boardMeshes) { const d = Math.hypot(b.pos.x - camX, b.pos.z - camZ); if (!best || d < best.dist) best = { board: b.board, dist: d }; }
      if (best && best.dist < 5.2) {
        if (nearest?.id !== best.board.id) { nearest = best.board; setCurrent(best.board); onBoard?.(best.board); }
      } else if (modeNow === 'tour' && pathBoards[tourIndex] && nearest?.id !== pathBoards[tourIndex].id) {
        nearest = pathBoards[tourIndex]; setCurrent(nearest); onBoard?.(nearest);
      }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    const canvas = renderer.domElement;
    let dragging = false; let lx = 0; let ly = 0;
    const onDown = (e: PointerEvent) => { dragging = true; lx = e.clientX; ly = e.clientY; canvas.setPointerCapture(e.pointerId); };
    const onMove = (e: PointerEvent) => { if (!dragging) return; yaw -= (e.clientX - lx) * 0.005; pitch = Math.max(-0.5, Math.min(0.4, pitch + (e.clientY - ly) * 0.003)); lx = e.clientX; ly = e.clientY; };
    const onUp = () => { dragging = false; };
    const onWheel = (e: WheelEvent) => { e.preventDefault(); camX += Math.sin(yaw) * e.deltaY * 0.01; camZ += Math.cos(yaw) * e.deltaY * 0.01; };
    canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp); canvas.addEventListener('wheel', onWheel, { passive: false });
    const kd = (e: KeyboardEvent) => { const k = e.key.toLowerCase(); keys.add(k); if (['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d'].includes(k)) e.preventDefault(); };
    const ku = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setError('三维上下文暂时丢失，请重试'); });

    apiRef.current = {
      setMode: (m) => { modeNow = m; setMode(m); if (m === 'free') { setPaused(false); tourPaused = false; } },
      replay: () => { tourIndex = 0; tourT = 0; tourPaused = false; modeNow = 'tour'; setMode('tour'); setPaused(false); setProgress(0); },
      pause: (v) => { tourPaused = v; setPaused(v); }
    };
    return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); disposeScene(scene); renderer.dispose(); if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement); apiRef.current = null; };
  }, [boards.length]);

  return <div className="scene-card exhibition-scene">
    <div className="three-host" ref={hostRef} style={{ height }} role="application" aria-label="三维虚拟展厅，可拖拽转向、WASD 或方向键移动" tabIndex={0}>
      {error && <SceneFallback title="三维展厅暂不可用" reason={error} />}
      {!error && <div className="scene-hint" aria-hidden="true">{mode === 'tour' ? `自动导览 · 第 ${current?.pathOrder ?? 1} 条路径 / 共 4 条` : '自由漫游 · WASD 移动 · 拖拽转向'}</div>}
      {!error && current && <div className="board-caption"><span className="tag gold">{current.pathOrder != null ? `第 ${current.pathOrder} 条路径` : '自由展区'}</span><b>{current.title}</b><div className="caption">{current.brief}</div></div>}
      <span className="sr-only" aria-live="polite">{sceneStatus}</span>
    </div>
    {!error && <div className="scene-toolbar">
      <div className="btn-row">
        <button className={mode === 'tour' ? 'btn btn-sm btn-primary' : 'btn btn-sm'} onClick={() => { apiRef.current?.setMode('tour'); setSceneStatus('已切换到自动导览'); }}>自动导览</button>
        <button className={mode === 'free' ? 'btn btn-sm btn-primary' : 'btn btn-sm'} onClick={() => { apiRef.current?.setMode('free'); setSceneStatus('已切换到自由漫游'); }}>自由漫游</button>
        {mode === 'tour' && <button className="btn btn-sm" onClick={() => apiRef.current?.pause(!paused)}>{paused ? '继续' : '暂停'}</button>}
        <button className="btn btn-sm" onClick={() => { apiRef.current?.replay(); setSceneStatus('导览已重新开始'); }}>重播</button>
        <button className="btn btn-sm" onClick={() => { setMode('free'); apiRef.current?.setMode('free'); }}>前进</button>
      </div>
      <div className="tour-progress" style={{ width: 160 }} aria-label="导览进度"><span style={{ width: `${progress}%` }} /></div>
    </div>}
  </div>;
}

/* ------------------------------------------------------------------ */
/* AI 实践空间：第一人称三维房间移动                                     */
/* ------------------------------------------------------------------ */
export function PracticeScene({ onPosition, onNearChange, height = 420 }: { onPosition?: (p: { x: number; z: number; heading: number }) => void; onNearChange?: (near: boolean) => void; height?: number }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<{ move: (dx: number, dz: number) => void; turn: (d: number) => void; reset: () => void } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pos, setPos] = useState({ x: 0, z: 5, heading: 0 });
  const [near, setNear] = useState(false);
  const [sceneStatus, setSceneStatus] = useState('三维实践场景已加载，可移动接近智能体');

  useEffect(() => {
    const host = hostRef.current; if (!host) return;
    if (!supportsWebGL()) { setError('当前浏览器未启用 WebGL，三维场景暂不可用'); return; }
    let renderer: THREE.WebGLRenderer;
    try { renderer = makeRenderer(host); } catch { setError('三维渲染初始化失败，请更新浏览器后重试'); return; }
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0d1b2a); scene.fog = new THREE.Fog(0x0d1b2a, 12, 28);
    baseLights(scene);
    const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 80);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 20), new THREE.MeshStandardMaterial({ color: 0x2b3a45, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; scene.add(floor);
    const grid = new THREE.GridHelper(24, 24, 0x3e617d, 0x284255); grid.position.y = 0.01; scene.add(grid);
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x334b5e, roughness: 0.9, side: THREE.DoubleSide });
    const walls = [[0, 2.5, -9, 24, 5, 0.2, 0], [-11, 2.5, 0, 0.2, 5, 20, Math.PI / 2], [11, 2.5, 0, 0.2, 5, 20, Math.PI / 2]];
    walls.forEach(([x, y, z, w, h, d, ry]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); });
    const zoneColors: Record<string, number> = { 现场保护: 0xc9a227, 现场访问: 0x2e7dd1, 痕迹提取: 0xb5651d, 证据固定: 0x1e8e5a, 原始状态: 0x8e6bbf, 复盘总结: 0xc0392b };
    Object.entries(zoneColors).forEach(([name, color], i) => {
      const zone = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 2.4), new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.35 }));
      zone.position.set(-7.5 + (i % 3) * 5.2, 0.04, -5.5 + Math.floor(i / 3) * 4.2); scene.add(zone);
      const label = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.5), new THREE.MeshBasicMaterial({ map: labelTexture(name, '实践情境', `#${color.toString(16).padStart(6, '0')}`), transparent: true }));
      label.rotation.x = -Math.PI / 2; label.position.set(zone.position.x, 0.09, zone.position.z + 1.0); scene.add(label);
    });
    const agent = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 1.1, 24), new THREE.MeshStandardMaterial({ color: 0x2e7dd1 }));
    body.position.y = 0.55; agent.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 16), new THREE.MeshStandardMaterial({ color: 0xe9c9a8 }));
    head.position.y = 1.35; agent.add(head);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.03, 8, 48), new THREE.MeshBasicMaterial({ color: 0xc9a227 }));
    halo.rotation.x = -Math.PI / 2; halo.position.y = 1.7; agent.add(halo);
    agent.position.set(3.5, 0, -3.5); scene.add(agent);
    const agentLight = new THREE.PointLight(0x9fc7ff, 8, 8); agentLight.position.set(3.5, 2.4, -3.5); scene.add(agentLight);

    let x = 0, z = 5, heading = 0, pitch = 0;
    let alive = true; let raf = 0; let last = performance.now(); let lastReport = 0; let lastNear: boolean | null = null;
    const keys = new Set<string>();
    function resize() { const w = host!.clientWidth || 640; const h = host!.clientHeight || height; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
    const ro = new ResizeObserver(resize); ro.observe(host); resize();
    function frame(now: number) {
      if (!alive) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const speed = 4;
      if (keys.has('w') || keys.has('arrowup')) { x += Math.sin(heading) * speed * dt; z += Math.cos(heading) * speed * dt; }
      if (keys.has('s') || keys.has('arrowdown')) { x -= Math.sin(heading) * speed * dt; z -= Math.cos(heading) * speed * dt; }
      if (keys.has('a')) x -= Math.cos(heading) * speed * dt;
      if (keys.has('d')) x += Math.cos(heading) * speed * dt;
      if (keys.has('arrowleft')) heading += dt * 1.4;
      if (keys.has('arrowright')) heading -= dt * 1.4;
      x = Math.max(-9.5, Math.min(9.5, x)); z = Math.max(-7.5, Math.min(7.5, z));
      camera.position.set(x, 1.6, z); camera.rotation.order = 'YXZ'; camera.rotation.y = heading; camera.rotation.x = pitch;
      const d = Math.hypot(x - 3.5, z + 3.5); const isNear = d <= 2.6;
      agent.rotation.y = Math.atan2(x - 3.5, z + 3.5);
      if (now - lastReport > 140) { lastReport = now; setPos({ x, z, heading }); onPosition?.({ x, z, heading }); }
      if (lastNear !== isNear) { lastNear = isNear; setNear(isNear); onNearChange?.(isNear); }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    const canvas = renderer.domElement;
    let dragging = false; let lx = 0; let ly = 0;
    const onDown = (e: PointerEvent) => { dragging = true; lx = e.clientX; ly = e.clientY; canvas.setPointerCapture(e.pointerId); };
    const onMove = (e: PointerEvent) => { if (!dragging) return; heading -= (e.clientX - lx) * 0.005; pitch = Math.max(-0.5, Math.min(0.4, pitch + (e.clientY - ly) * 0.003)); lx = e.clientX; ly = e.clientY; };
    const onUp = () => { dragging = false; };
    canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp);
    const kd = (e: KeyboardEvent) => { const k = e.key.toLowerCase(); keys.add(k); if (['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d'].includes(k)) e.preventDefault(); };
    const ku = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setError('三维上下文暂时丢失，请重试'); });
    apiRef.current = {
      move: (dx, dz) => { x = Math.max(-9.5, Math.min(9.5, x + dx)); z = Math.max(-7.5, Math.min(7.5, z + dz)); },
      turn: (d) => { heading += d; },
      reset: () => { x = 0; z = 5; heading = 0; pitch = 0; }
    };
    return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); disposeScene(scene); renderer.dispose(); if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement); apiRef.current = null; };
  }, []);

  return <div className="scene-card">
    <div className="three-host" ref={hostRef} style={{ height }} role="application" aria-label="AI 实践三维场景，WASD 移动，拖拽转向，接近智能体后可对话" tabIndex={0}>
      {error && <SceneFallback title="三维场景暂不可用" reason={error} />}
      {!error && <div className="scene-hint" aria-hidden="true">WASD / 方向键移动 · 拖拽转向</div>}
      {!error && <div className="mini-map" aria-hidden="true"><span className="agent-dot" style={{ left: `${((3.5 + 10) / 20) * 100}%`, top: `${((3.5 + 8) / 16) * 100}%` }} /><span className="cam-dot" style={{ left: `${((pos.x + 10) / 20) * 100}%`, top: `${((pos.z + 8) / 16) * 100}%` }} /></div>}
      <span className="sr-only" aria-live="polite">{sceneStatus}；当前位置 {Math.round(pos.x)}, {Math.round(pos.z)}；{near ? '已接近智能体' : '尚未接近智能体'}</span>
    </div>
    {!error && <div className="scene-toolbar">
      <div className="btn-row">
        <button className="btn btn-sm" onClick={() => apiRef.current?.move(Math.sin(pos.heading) * 1.2, Math.cos(pos.heading) * 1.2)}>前进</button>
        <button className="btn btn-sm" onClick={() => apiRef.current?.move(-Math.sin(pos.heading) * 1.2, -Math.cos(pos.heading) * 1.2)}>后退</button>
        <button className="btn btn-sm" onClick={() => apiRef.current?.turn(-Math.PI / 8)}>左转</button>
        <button className="btn btn-sm" onClick={() => apiRef.current?.turn(Math.PI / 8)}>右转</button>
        <button className="btn btn-sm" onClick={() => apiRef.current?.reset()}>复位</button>
        <span className={near ? 'tag green' : 'tag gray'}>{near ? '已接近智能体，可对话' : '距离智能体较远'}</span>
      </div>
      <span className="caption">位置 {Math.round(pos.x)}, {Math.round(pos.z)} · 朝向 {Math.round((pos.heading * 180 / Math.PI + 360) % 360)}°</span>
    </div>}
  </div>;
}
