import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createTeachingModel } from './ModelViewer';

const shapes = [
  { pattern: /足迹|鞋底/, category: '足迹物证' },
  { pattern: /门锁|门框|锁芯|痕迹/, category: '痕迹物证' },
  { pattern: /现场|血迹|房间|重建/, category: '现场重建' },
  { pattern: /工具|起子|螺丝刀|撬/, category: '工具痕迹' },
  { pattern: /生物|纤维|毛发|试管/, category: '生物物证' },
];
const colors = [
  { pattern: /红|赤/, value: 0xb44b45 },
  { pattern: /蓝/, value: 0x3878bc },
  { pattern: /绿/, value: 0x3f8066 },
  { pattern: /黄|金/, value: 0xc5a353 },
  { pattern: /黑/, value: 0x293440 },
  { pattern: /白|银/, value: 0xd5dfe6 },
];

function fromText(text: string, category: string, modelId: string) {
  const shape = shapes.find((item) => item.pattern.test(text));
  const model = createTeachingModel(shape?.category ?? category, modelId);
  const color = colors.find((item) => item.pattern.test(text));
  const width = /加宽|宽型/.test(text) ? 1.4 : /窄型/.test(text) ? 0.78 : 1;
  const height = /加高|高型/.test(text) ? 1.4 : /矮型/.test(text) ? 0.78 : 1;
  model.scale.set(width, height, /厚型|加厚/.test(text) ? 1.45 : 1);
  if (color)
    model.traverse((object) => {
      if (
        object instanceof THREE.Mesh &&
        object.material instanceof THREE.MeshStandardMaterial &&
        object.userData.layer === 'structure'
      ) {
        object.material.color.setHex(color.value);
      }
    });
  return model;
}

async function fromImage(file: File) {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('无法读取参考图片，请选择有效的 PNG 或 JPEG 文件。');
  });
  const resolution = 28;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round((image.width / Math.max(image.width, image.height)) * resolution));
  canvas.height = Math.max(1, Math.round((image.height / Math.max(image.width, image.height)) * resolution));
  const context = canvas.getContext('2d')!;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const cells: THREE.BufferGeometry[] = [];
  const cellSize = 3 / resolution;
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const at = (y * canvas.width + x) * 4;
      if (pixels[at + 3] < 34) continue;
      const color = new THREE.Color().setRGB(
        pixels[at] / 255,
        pixels[at + 1] / 255,
        pixels[at + 2] / 255,
        THREE.SRGBColorSpace,
      );
      const depth = 0.06 + ((pixels[at] * 0.2126 + pixels[at + 1] * 0.7152 + pixels[at + 2] * 0.0722) / 255) * 0.38;
      const cell = new THREE.BoxGeometry(cellSize, cellSize, depth);
      cell.translate((x - (canvas.width - 1) / 2) * cellSize, (canvas.height - y - 0.5) * cellSize, depth / 2);
      const vertexCount = cell.getAttribute('position').count;
      const vertexColors = new Float32Array(vertexCount * 3);
      for (let index = 0; index < vertexCount; index++) color.toArray(vertexColors, index * 3);
      cell.setAttribute('color', new THREE.BufferAttribute(vertexColors, 3));
      cells.push(cell);
    }
  }
  if (!cells.length) throw new Error('参考图片没有可建模的不透明区域。');
  const geometry = mergeGeometries(cells);
  cells.forEach((cell) => cell.dispose());
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
}

export async function buildTeachingModel(input: string | File, category: string, modelId: string) {
  const mesh = typeof input === 'string' ? fromText(input, category, modelId) : await fromImage(input);
  try {
    const buffer = await new GLTFExporter().parseAsync(mesh, { binary: true });
    if (!(buffer instanceof ArrayBuffer)) throw new Error('无法导出三维模型。');
    return new Blob([buffer], { type: 'model/gltf-binary' });
  } finally {
    mesh.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => material.dispose());
    });
  }
}
