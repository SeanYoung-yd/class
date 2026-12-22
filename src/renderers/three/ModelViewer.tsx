import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createSupplementalModel } from './TeachingModels';
import type { ModelSpec, TeachingHotspot } from '@/domain/model3d';
import { buildModelGeometry, hotspotCoordinates, normalizeModel } from './ModelGeometry';
import { inspectScene, type ModelInspection } from './ModelInspection';

export type { TeachingHotspot } from '@/domain/model3d';
export interface ModelAnimation {
  name: string;
  title: string;
  enabled: boolean;
}

export async function readModelFile(blob: Blob) {
  const buffer = await blob.arrayBuffer();
  try {
    const view = new DataView(buffer);
    const binary = view.getUint32(0, true) === 0x46546c67;
    const jsonBytes = binary ? new Uint8Array(buffer, 20, view.getUint32(12, true)) : new Uint8Array(buffer);
    const json = JSON.parse(new TextDecoder().decode(jsonBytes));
    const references = [...(json.buffers ?? []), ...(json.images ?? [])];
    if (references.some((item) => item.uri && !String(item.uri).startsWith('data:'))) {
      throw new Error('模型引用了外部文件，请将纹理和资源嵌入模型后重新上传。');
    }
    if (!Array.isArray(json.meshes) || !json.meshes.length) throw new Error('文件中没有可显示的三维模型。');
    return buffer;
  } catch (error) {
    if (error instanceof Error && /[\u4e00-\u9fa5]/.test(error.message)) throw error;
    throw new Error('模型文件无法读取，请重新导出有效的 GLB 或 GLTF 文件。');
  }
}
interface ModelSceneProps {
  model: { id: string; name: string; category: string; hotspots: TeachingHotspot[]; templateId?: string; spec?: ModelSpec };
  selectedId?: string;
  focusRevision?: number;
  onSelect?: (h: TeachingHotspot) => void;
  height?: number;
  background?: string;
  sourceBlob?: Blob | null;
  placing?: boolean;
  onPlace?: (point: { x: number; y: number; z: number }) => void;
  onAnimations?: (animations: ModelAnimation[]) => void;
  onInspection?: (inspection?: ModelInspection) => void;
  animation?: { name: string; repeat: boolean; playing: boolean; revision: number };
}

export function disposeModel(root: THREE.Object3D) {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    mesh.geometry?.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    materials.forEach((material) => {
      Object.values(material).forEach((value) => {
        if (value instanceof THREE.Texture) value.dispose();
      });
      material.dispose();
    });
  });
}

export function createTeachingModel(category: string, id: string) {
  const supplemental = createSupplementalModel(id);
  if (supplemental) return supplemental;
  const root = new THREE.Group();
  const index = Number(id.match(/\d+/)?.[0] ?? 1);
  const metal = new THREE.MeshStandardMaterial({ color: 0xb8c5d0, metalness: 0.75, roughness: 0.3 });
  const wood = new THREE.MeshStandardMaterial({
    color: new THREE.Color().setHSL((index % 20) / 100 + 0.06, 0.35, 0.35),
    roughness: 0.8,
  });
  function add(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    layer: string,
  ) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.userData.layer = layer;
    root.add(mesh);
    return mesh;
  }
  if (id === 'MODEL-003' || category === '足迹物证') {
    add(new THREE.BoxGeometry(2.5, 0.15, 3.8), wood, 0, 0.04, 0, 'structure');
    const sole = new THREE.Shape();
    sole.moveTo(-0.36, -1.25);
    sole.bezierCurveTo(-0.68, -0.65, -0.4, -0.14, -0.6, 0.4);
    sole.bezierCurveTo(-0.8, 1.3, -0.24, 1.64, 0.25, 1.52);
    sole.bezierCurveTo(0.83, 1.38, 0.69, 0.65, 0.52, 0.33);
    sole.bezierCurveTo(0.27, -0.23, 0.63, -0.69, 0.32, -1.25);
    sole.quadraticCurveTo(0, -1.45, -0.36, -1.25);
    const print = add(
      new THREE.ExtrudeGeometry(sole, { depth: 0.06, bevelEnabled: false }),
      metal,
      0,
      0.12,
      0,
      'surface',
    );
    print.rotation.x = -Math.PI / 2;
    for (let index = 0; index < 9; index++) {
      const tread = add(
        new THREE.BoxGeometry(index % 2 === 0 ? 0.73 : 0.58, 0.025, 0.09),
        wood,
        0,
        0.2,
        -1.18 + index * 0.28,
        'trace',
      );
      tread.rotation.y = index % 2 === 0 ? 0.18 : -0.18;
    }
  } else if (category === '现场重建') {
    add(new THREE.BoxGeometry(4, 0.12, 3.2), wood, 0, 0.06, 0, 'structure');
    add(new THREE.BoxGeometry(4, 2.5, 0.1), wood, 0, 1.25, -1.6, 'structure');
    add(new THREE.BoxGeometry(1.4, 0.14, 0.8), metal, -0.9, 0.85, -0.8, 'surface');
    [
      [-0.7, 0.5, 0.5],
      [0.7, -0.5, 0.3],
      [-0.1, -0.7, 0.15],
    ].forEach(([x, z, r]) => {
      const stain = add(
        new THREE.CircleGeometry(r, 36),
        new THREE.MeshStandardMaterial({ color: 0x7d2528 }),
        x,
        0.13,
        z,
        'trace',
      );
      stain.rotation.x = -Math.PI / 2;
    });
  } else if (category === '工具痕迹') {
    add(new THREE.BoxGeometry(0.7, 0.15, 2.8), metal, 0, 0.8, 0, 'structure');
    const handle = add(new THREE.CylinderGeometry(0.15, 0.15, 1.2, 32), wood, 0, 0.8, 1.65, 'surface');
    handle.rotation.x = Math.PI / 2;
    for (let i = 0; i < 12; i++) add(new THREE.BoxGeometry(0.5, 0.006, 0.02), wood, 0, 0.88, -0.7 + i * 0.09, 'trace');
  } else if (category === '生物物证') {
    const plate = add(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 64), metal, 0, 0.12, 0, 'structure');
    plate.material = new THREE.MeshPhysicalMaterial({
      color: 0xb2e0ed,
      transparent: true,
      opacity: 0.45,
      roughness: 0.2,
    });
    add(new THREE.CapsuleGeometry(0.12, 1.8, 12, 24), wood, 0, 1.1, 0, 'surface').rotation.z = 0.45;
    for (let i = 0; i < 18; i++)
      add(
        new THREE.SphereGeometry(0.035, 12, 12),
        metal,
        Math.sin(i) * 0.12,
        1.6 + (i % 5) * 0.05,
        Math.cos(i) * 0.12,
        'trace',
      );
  } else {
    add(new THREE.BoxGeometry(1.8, 2.8, 0.14), wood, 0, 1.4, 0, 'structure');
    const lock = add(new THREE.CylinderGeometry(0.15, 0.15, 0.18, 40), metal, 0.48, 1.5, 0.17, 'surface');
    lock.rotation.x = Math.PI / 2;
    add(new THREE.TorusGeometry(0.14, 0.025, 16, 40), metal, 0.48, 1.22, 0.2, 'surface');
    for (let i = 0; i < 10; i++)
      add(new THREE.BoxGeometry(0.28 + i * 0.01, 0.008, 0.018), metal, 0.5, 1.43 + i * 0.02, 0.25, 'trace').rotation.z =
        i * 0.05 - 0.2;
  }
  return root;
}

export function ModelScene(props: ModelSceneProps) {
  const { model, selectedId, height = 460, background = '深海蓝', sourceBlob, animation } = props;
  const hostRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const controller = useRef<{
    focus: (h?: TeachingHotspot) => void;
    updateHotspots: () => void;
    background: (value: string) => void;
    zoom: (delta: number) => void;
    reset: () => void;
    auto: (enabled: boolean) => void;
    layer: (name: string, visible: boolean) => void;
    animate: (value: ModelSceneProps['animation']) => void;
  } | null>(null);
  const [error, setError] = useState('');
  const [dots, setDots] = useState<{ id: string; x: number; y: number }[]>([]);
  const [auto, setAuto] = useState(false);
  const [layers, setLayers] = useState({ structure: true, surface: true, trace: true });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      setError('当前设备无法启动三维渲染，请启用浏览器硬件加速后重新进入。');
      return;
    }
    setError('');
    renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xf0f5ff, 0x344052, 2));
    const light = new THREE.DirectionalLight(0xffffff, 3);
    light.position.set(4, 7, 5);
    scene.add(light);
    const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100);
    const root = new THREE.Group();
    scene.add(root);
    let content = sourceBlob ? new THREE.Group() : model.spec
      ? normalizeModel(buildModelGeometry(model.spec))
      : createTeachingModel(model.category, model.templateId?.startsWith('MODEL-') ? model.templateId : model.id);
    root.add(content);
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(6, 64),
      new THREE.MeshStandardMaterial({ color: 0x27394c, roughness: 0.9 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.04;
    scene.add(ground);
    const markers = new THREE.Group();
    scene.add(markers);
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0xffc53d, transparent: true, opacity: 0.35, depthWrite: false }),
    );
    halo.visible = false;
    scene.add(halo);
    const target = new THREE.Vector3(0, 1.2, 0),
      desiredTarget = target.clone();
    let yaw = 0.45,
      pitch = 0.25,
      radius = 6.2,
      desiredRadius = 6.2,
      desiredYaw = yaw,
      desiredPitch = pitch,
      automatic = false,
      alive = true,
      raf = 0,
      last = performance.now(),
      lastDots = 0;
    let mixer: THREE.AnimationMixer | null = null;
    let clips: THREE.AnimationClip[] = [];
    let activeAction: THREE.AnimationAction | null = null;
    function updateHotspots() {
      while (markers.children.length) {
        const child = markers.children[0];
        markers.remove(child);
        disposeModel(child);
      }
      propsRef.current.model.hotspots.forEach((h) => {
        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(0.045, 16, 16),
          new THREE.MeshBasicMaterial({ color: 0xffc53d }),
        );
        dot.position.set(h.x * 2.2, 1.3 + h.y * 1.6, h.z * 2.2);
        dot.userData.hotspotId = h.id;
        markers.add(dot);
      });
    }
    function focus(h?: TeachingHotspot) {
      if (!h) return;
      const point = new THREE.Vector3(h.x * 2.2, 1.3 + h.y * 1.6, h.z * 2.2);
      desiredTarget.copy(point);
      desiredRadius = 3.4;
      const angle = Math.atan2(point.x, point.z);
      desiredYaw = yaw + Math.atan2(Math.sin(angle - yaw), Math.cos(angle - yaw));
      desiredPitch = 0.2;
      halo.position.copy(point);
      halo.visible = true;
    }
    function setBackground(value: string) {
      const colors: Record<string, number> = { 深海蓝: 0x0d1b2a, 明亮展室: 0xe7edf4, 暖色课堂: 0xddd0bb };
      scene.background = new THREE.Color(colors[value] ?? 0x0d1b2a);
    }
    function play(value: ModelSceneProps['animation']) {
      if (!mixer || !value) return;
      const clip = clips.find((item) => item.name === value.name);
      if (!clip) return;
      if (!value.playing) {
        if (activeAction) activeAction.paused = true;
        return;
      }
      activeAction?.stop();
      activeAction = mixer.clipAction(clip);
      activeAction.reset();
      activeAction.paused = false;
      activeAction.setLoop(value.repeat ? THREE.LoopRepeat : THREE.LoopOnce, value.repeat ? Infinity : 1);
      activeAction.clampWhenFinished = true;
      activeAction.play();
    }
    if (sourceBlob) {
      readModelFile(sourceBlob)
        .then((buffer) => new GLTFLoader().parseAsync(buffer, ''))
        .then((gltf) => {
          if (!alive) {
            disposeModel(gltf.scene);
            return;
          }
          root.remove(content);
          disposeModel(content);
          content = normalizeModel(gltf.scene);
          root.add(content);
          clips = gltf.animations;
          mixer = new THREE.AnimationMixer(gltf.scene);
          propsRef.current.onInspection?.(inspectScene(renderer, content));
          propsRef.current.onAnimations?.(
            clips.map((clip, index) => ({
              name: clip.name || `动作 ${index + 1}`,
              title: clip.name || `动作 ${index + 1}`,
              enabled: true,
            })),
          );
          focus(propsRef.current.model.hotspots.find((h) => h.id === propsRef.current.selectedId));
          play(propsRef.current.animation);
        })
        .catch(() => {
          if (alive) setError('模型无法读取，请上传包含纹理的 GLB 文件或内嵌资源的 GLTF 文件。');
        });
    } else {
      if (propsRef.current.onInspection) propsRef.current.onInspection(inspectScene(renderer, content));
      propsRef.current.onAnimations?.([]);
    }
    updateHotspots();
    setBackground(propsRef.current.background ?? '深海蓝');
    function resize() {
      const width = host!.clientWidth || 640;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    function frame(now: number) {
      if (!alive) return;
      const delta = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (automatic) desiredYaw += delta * 0.24;
      yaw += (desiredYaw - yaw) * 0.12;
      pitch += (desiredPitch - pitch) * 0.12;
      radius += (desiredRadius - radius) * 0.12;
      target.lerp(desiredTarget, 0.12);
      camera.position.set(
        target.x + Math.sin(yaw) * Math.cos(pitch) * radius,
        target.y + Math.sin(pitch) * radius,
        target.z + Math.cos(yaw) * Math.cos(pitch) * radius,
      );
      camera.lookAt(target);
      mixer?.update(delta);
      halo.scale.setScalar(1 + Math.sin(now * 0.004) * 0.1);
      renderer.render(scene, camera);
      if (now - lastDots > 70) {
        lastDots = now;
        setDots(
          markers.children.flatMap((marker) => {
            const p = marker.position.clone().project(camera);
            return p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1
              ? [{ id: marker.userData.hotspotId, x: (p.x + 1) * 50, y: (1 - p.y) * 50 }]
              : [];
          }),
        );
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    const canvas = renderer.domElement;
    let dragging = false,
      startX = 0,
      startY = 0,
      lastX = 0,
      lastY = 0;
    function contextLost(event: Event) {
      event.preventDefault();
      setError('三维渲染已中断，等待浏览器恢复。');
    }
    function contextRestored() {
      setError('');
    }
    function down(e: PointerEvent) {
      host!.focus();
      dragging = true;
      startX = lastX = e.clientX;
      startY = lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    }
    function move(e: PointerEvent) {
      if (!dragging) return;
      desiredYaw -= (e.clientX - lastX) * 0.008;
      desiredPitch = Math.max(-1.4, Math.min(1.4, desiredPitch + (e.clientY - lastY) * 0.006));
      lastX = e.clientX;
      lastY = e.clientY;
    }
    function up(e: PointerEvent) {
      dragging = false;
      if (propsRef.current.placing && Math.hypot(e.clientX - startX, e.clientY - startY) < 6) {
        const rect = canvas.getBoundingClientRect();
        const pointer = new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          (-(e.clientY - rect.top) / rect.height) * 2 + 1,
        );
        const ray = new THREE.Raycaster();
        ray.setFromCamera(pointer, camera);
        const hit = ray.intersectObject(content, true)[0];
        if (hit) propsRef.current.onPlace?.(hotspotCoordinates(hit.point));
      }
    }
    function wheel(e: WheelEvent) {
      e.preventDefault();
      desiredRadius = Math.max(0.5, Math.min(15, desiredRadius + e.deltaY * 0.005));
    }
    function key(e: KeyboardEvent) {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      if (e.key === 'ArrowLeft') desiredYaw -= 0.15;
      if (e.key === 'ArrowRight') desiredYaw += 0.15;
      if (e.key === 'ArrowUp') desiredPitch = Math.min(1.4, desiredPitch + 0.1);
      if (e.key === 'ArrowDown') desiredPitch = Math.max(-1.4, desiredPitch - 0.1);
    }
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', wheel, { passive: false });
    host.addEventListener('keydown', key);
    canvas.addEventListener('webglcontextlost', contextLost);
    canvas.addEventListener('webglcontextrestored', contextRestored);
    controller.current = {
      focus,
      updateHotspots,
      background: setBackground,
      zoom: (delta) => {
        desiredRadius = Math.max(0.5, Math.min(15, desiredRadius + delta));
      },
      reset: () => {
        desiredYaw = 0.45;
        desiredPitch = 0.25;
        desiredRadius = 6.2;
        desiredTarget.set(0, 1.2, 0);
      },
      auto: (value) => {
        automatic = value;
      },
      layer: (name, visible) => {
        content.traverse((object) => {
          if (object.userData.layer === name) object.visible = visible;
        });
      },
      animate: play,
    };
    focus(propsRef.current.model.hotspots.find((h) => h.id === propsRef.current.selectedId));
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      observer.disconnect();
      host.removeEventListener('keydown', key);
      mixer?.stopAllAction();
      propsRef.current.onInspection?.(undefined);
      disposeModel(scene);
      renderer.dispose();
      canvas.removeEventListener('webglcontextlost', contextLost);
      canvas.removeEventListener('webglcontextrestored', contextRestored);
      canvas.remove();
      controller.current = null;
    };
  }, [model.id, model.spec, sourceBlob, height]);
  useEffect(() => {
    controller.current?.updateHotspots();
  }, [model.hotspots]);
  useEffect(() => {
    controller.current?.focus(model.hotspots.find((h) => h.id === selectedId));
  }, [selectedId, props.focusRevision]);
  useEffect(() => {
    controller.current?.background(background);
  }, [background]);
  useEffect(() => {
    controller.current?.animate(animation);
  }, [animation]);
  useEffect(() => {
    controller.current?.auto(auto);
  }, [auto]);
  useEffect(() => {
    Object.entries(layers).forEach(([name, visible]) => controller.current?.layer(name, visible));
  }, [layers]);
  return (
    <div className="scene-card">
      <div
        ref={hostRef}
        className="three-host"
        tabIndex={0}
        style={{ height, position: 'relative' }}
        role="application"
        aria-label="三维模型，拖拽旋转，滚轮缩放，点击热点定位"
      >
        {error && (
          <div className="scene-fallback" role="alert">
            {error}
          </div>
        )}
        {!props.placing && dots.map((dot, index) => (
          <button
            key={dot.id}
            className={`hs-dot ${selectedId === dot.id ? 'active' : ''}`}
            style={{ left: `${dot.x}%`, top: `${dot.y}%` }}
            onClick={() => {
              const hotspot = model.hotspots.find((h) => h.id === dot.id);
              if (hotspot) props.onSelect?.(hotspot);
            }}
            aria-label={`定位热点 ${model.hotspots.find((h) => h.id === dot.id)?.name ?? index + 1}`}
          >
            {model.hotspots.findIndex((h) => h.id === dot.id) + 1}
          </button>
        ))}
        <div className="scene-hint">
          {props.placing ? '点击模型表面设置热点' : '拖拽旋转 · 滚轮缩放 · 点击热点定位'}
        </div>
      </div>
      <div className="scene-toolbar">
        <div className="btn-row">
          <button className="btn btn-sm" onClick={() => controller.current?.zoom(-0.7)}>
            放大
          </button>
          <button className="btn btn-sm" onClick={() => controller.current?.zoom(0.7)}>
            缩小
          </button>
          <button className="btn btn-sm" onClick={() => controller.current?.reset()}>
            复位
          </button>
          <button className="btn btn-sm" onClick={() => setAuto(!auto)}>
            {auto ? '停止旋转' : '自动旋转'}
          </button>
        </div>
        <div className="btn-row">
          {Object.entries(layers).map(([name, visible]) => (
            <label className="check" key={name}>
              <input
                type="checkbox"
                checked={visible}
                onChange={(e) => setLayers({ ...layers, [name]: e.target.checked })}
              />
              {name === 'structure' ? '结构' : name === 'surface' ? '表面' : '痕迹'}
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
