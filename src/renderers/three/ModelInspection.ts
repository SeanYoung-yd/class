import * as THREE from 'three';
import { collectModelParts, type RenderedPart } from './ModelGeometry';

export interface ModelInspection {
  parts: RenderedPart[];
  overview: () => string;
  thumbnail: (id: string) => Promise<Blob | null>;
  video: (id: string) => Promise<Blob>;
}

async function webpFrame(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.86));
  if (blob?.type !== 'image/webp') throw new Error('当前浏览器无法生成部件视频，可上传现有视频。');
  const buffer = await blob.arrayBuffer();
  const view = new DataView(buffer);
  for (let offset = 12; offset + 8 <= view.byteLength;) {
    const size = view.getUint32(offset + 4, true);
    if (offset + 8 + size > view.byteLength) break;
    if (view.getUint32(offset) === 0x56503820) return new Uint8Array(buffer, offset + 8, size);
    offset += 8 + size + (size % 2);
  }
  throw new Error('当前浏览器未能编码部件视频画面。');
}

export function inspectScene(renderer: THREE.WebGLRenderer, content: THREE.Object3D): ModelInspection {
  const parts = collectModelParts(content);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe6edf4);
  scene.add(new THREE.HemisphereLight(0xf0f5ff, 0x687483, 2));
  const light = new THREE.DirectionalLight(0xffffff, 3);
  light.position.set(3, 6, 5);
  scene.add(light);

  function render(objects: THREE.Object3D[], bounds: THREE.Box3, width: number, height: number, labels: RenderedPart[], angle = 0.45) {
    const camera = new THREE.PerspectiveCamera(38, width / height, 0.01, 100);
    const center = bounds.getCenter(new THREE.Vector3());
    const distance = Math.max(0.15, bounds.getSize(new THREE.Vector3()).length() * 1.45);
    const view = new THREE.Vector3(Math.sin(angle), 0.36, Math.cos(angle)).normalize();
    camera.position.copy(center).addScaledVector(view, distance);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    const oldRatio = renderer.getPixelRatio();
    const oldSize = renderer.getSize(new THREE.Vector2());
    const snapshots = objects.map((object) => {
      const copy = object.clone(false);
      copy.matrixAutoUpdate = false;
      copy.matrix.copy(object.matrixWorld);
      scene.add(copy);
      return copy;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    try {
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      renderer.render(scene, camera);
      ctx?.drawImage(renderer.domElement, 0, 0);
    } finally {
      scene.remove(...snapshots);
      renderer.setPixelRatio(oldRatio);
      renderer.setSize(oldSize.x, oldSize.y, false);
    }
    if (ctx) {
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const part of labels) {
        const projected = part.world.clone().project(camera);
        const x = (projected.x + 1) * width / 2;
        const y = (1 - projected.y) * height / 2;
        ctx.fillStyle = '#203d62';
        ctx.beginPath();
        ctx.arc(x, y, 11, 0, 2 * Math.PI);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(part.descriptor.id.slice(5), x, y);
      }
    }
    return canvas;
  }

  return {
    parts,
    overview() {
      const bounds = new THREE.Box3().setFromObject(content);
      return render(parts.map(({ mesh }) => mesh), bounds, 720, 520, parts).toDataURL('image/jpeg', 0.82);
    },
    async thumbnail(id) {
      const part = parts.find(({ descriptor }) => descriptor.id === id);
      if (!part) return null;
      const canvas = render([part.mesh], part.bounds, 360, 250, []);
      return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
    },
    async video(id) {
      const part = parts.find(({ descriptor }) => descriptor.id === id);
      if (!part) throw new Error('当前热点未关联可录制的部件。');
      const { BufferTarget, EncodedPacket, EncodedVideoPacketSource, Output, WebMOutputFormat } = await import('mediabunny');
      const width = 480;
      const height = 320;
      const frameRate = 12;
      const frameCount = 30;
      const target = new BufferTarget();
      const output = new Output({ format: new WebMOutputFormat(), target });
      const source = new EncodedVideoPacketSource('vp8');
      output.addVideoTrack(source, { frameRate });
      await output.start();
      try {
        for (let frame = 0; frame < frameCount; frame++) {
          const angle = 0.45 + Math.PI * 2 * frame / frameCount;
          const snapshot = render([part.mesh], part.bounds, width, height, [], angle);
          const packet = new EncodedPacket(await webpFrame(snapshot), 'key', frame / frameRate, 1 / frameRate);
          await source.add(packet, frame === 0 ? { decoderConfig: { codec: 'vp8', codedWidth: width, codedHeight: height } } : undefined);
        }
        await output.finalize();
      } catch (error) {
        await output.cancel();
        throw error;
      }
      if (!target.buffer?.byteLength) throw new Error('未生成可播放的模型视频。');
      return new Blob([target.buffer], { type: 'video/webm' });
    }
  };
}
