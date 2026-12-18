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

export { ModelScene } from './ModelViewer';

export { ExhibitionScene } from './ExhibitionViewer';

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
