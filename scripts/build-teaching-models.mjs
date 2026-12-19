import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

const output = fileURLToPath(new URL('../public/samples/teaching-models/', import.meta.url));
const exporter = new GLTFExporter();

// The exporter uses FileReader in browsers. The original geometry has no textures.
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    void blob.arrayBuffer().then((result) => {
      this.result = result;
      this.onloadend?.();
    });
  }
};

const material = (color, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness: 0.58 });

function mesh(parent, geometry, color, layer, x, y, z) {
  const item = new THREE.Mesh(geometry, color);
  item.position.set(x, y, z);
  item.userData.layer = layer;
  parent.add(item);
  return item;
}
function box(parent, color, layer, [sx, sy, sz], [x, y, z]) {
  return mesh(parent, new THREE.BoxGeometry(sx, sy, sz), color, layer, x, y, z);
}
function cylinder(parent, color, layer, radius, height, [x, y, z], sides = 36) {
  return mesh(parent, new THREE.CylinderGeometry(radius, radius, height, sides), color, layer, x, y, z);
}
function action(name, track, values) {
  return new THREE.AnimationClip(name, 2.4, [
    new THREE.VectorKeyframeTrack(track, [0, 0.9, 1.5, 2.4], values),
  ]);
}

function createFlashlight() {
  const scene = new THREE.Scene();
  const body = material(0x245a72);
  const bezel = material(0x1a2c36, 0.45);
  const lens = material(0xb9dfe5, 0.35);
  const switchColor = material(0xed9844);
  const grip = material(0x386e80);
  const foot = material(0x959eaf);
  const table = material(0x405c79);
  box(scene, table, 'structure', [1.9, 0.16, 1.7], [0, 0.08, 0]);
  cylinder(scene, body, 'structure', 0.31, 1.55, [0, 0.99, 0]);
  cylinder(scene, bezel, 'surface', 0.36, 0.2, [0, 0.27, 0], 16);
  cylinder(scene, bezel, 'surface', 0.47, 0.49, [0, 1.86, 0], 16);
  cylinder(scene, lens, 'trace', 0.38, 0.06, [0, 2.14, 0]);
  cylinder(scene, foot, 'trace', 0.245, 0.026, [0, 2.18, 0]);
  for (let index = 0; index < 6; index++) {
    cylinder(scene, grip, 'surface', 0.325, 0.035, [0, 0.52 + index * 0.115, 0]);
  }
  const button = box(scene, switchColor, 'trace', [0.24, 0.22, 0.09], [0, 1.29, 0.33]);
  button.name = 'switch_cap';
  const clip = action('开关按压示意', 'switch_cap.position', [
    0, 1.29, 0.33, 0, 1.29, 0.305, 0, 1.29, 0.305, 0, 1.29, 0.33,
  ]);
  return [scene, [clip]];
}

function createScale() {
  const scene = new THREE.Scene();
  const tray = material(0x4b6b79);
  const materialWhite = material(0xeaf0ed);
  const tick = material(0x213545);
  const mark = material(0x8ba9a9);
  const tab = material(0xde8443);
  box(scene, tray, 'structure', [3, 0.16, 2.5], [0, 0.08, 0]);
  box(scene, materialWhite, 'surface', [2.67, 0.07, 0.43], [0, 0.2, 0.87]);
  box(scene, materialWhite, 'surface', [0.43, 0.07, 1.88], [-1.115, 0.2, -0.285]);
  box(scene, mark, 'trace', [0.29, 0.01, 0.28], [-1.115, 0.241, 0.87]);
  for (let index = 0; index < 20; index++) {
    const size = index % 5 === 0 ? 0.2 : 0.12;
    box(scene, tick, 'trace', [0.02, 0.012, size], [-0.85 + index * 0.108, 0.245, 1.07 - size / 2]);
  }
  for (let index = 0; index < 15; index++) {
    const size = index % 5 === 0 ? 0.2 : 0.12;
    box(scene, tick, 'trace', [size, 0.012, 0.02], [-1.316 + size / 2, 0.245, 0.55 - index * 0.116]);
  }
  for (let index = 0; index < 7; index++) {
    box(scene, index % 2 ? tick : mark, 'trace', [0.24, 0.012, 0.08], [-0.74 + index * 0.29, 0.245, 0.72]);
  }
  const slide = box(scene, tab, 'trace', [0.09, 0.064, 0.17], [-0.76, 0.268, 0.86]);
  slide.name = 'scale_cursor';
  const clip = action('沿刻度移动游标', 'scale_cursor.position', [
    -0.76, 0.268, 0.86, 0.66, 0.268, 0.86, 0.66, 0.268, 0.86, -0.76, 0.268, 0.86,
  ]);
  return [scene, [clip]];
}

function createSampleTube() {
  const scene = new THREE.Scene();
  const holder = material(0x315479);
  const body = material(0xb3d2d7, 0.08);
  const cap = material(0xde7d50);
  const accent = material(0x8e4c3e);
  const white = material(0xf2eddc);
  const mark = material(0x325e82);
  cylinder(scene, holder, 'structure', 0.62, 0.27, [0, 0.135, 0], 36);
  cylinder(scene, body, 'structure', 0.37, 1.62, [0, 1.04, 0], 40);
  cylinder(scene, cap, 'surface', 0.45, 0.38, [0, 1.99, 0], 32);
  cylinder(scene, accent, 'trace', 0.455, 0.07, [0, 1.84, 0], 32);
  box(scene, white, 'surface', [0.55, 0.57, 0.065], [0, 1.14, 0.353]);
  for (let index = 0; index < 3; index++) {
    box(scene, mark, 'trace', [0.34 - index * 0.04, 0.05, 0.015], [0, 1.31 - index * 0.16, 0.39]);
  }
  const pointer = box(scene, white, 'trace', [0.07, 0.09, 0.06], [0, 2.02, 0.45]);
  pointer.name = 'cap_pointer';
  const clip = action('标示盖口位置', 'cap_pointer.position', [
    0, 2.02, 0.45, 0, 2.17, 0.46, 0, 2.17, 0.46, 0, 2.02, 0.45,
  ]);
  return [scene, [clip]];
}

for (const [slug, create] of [
  ['flashlight', createFlashlight],
  ['scale', createScale],
  ['sample-tube', createSampleTube],
]) {
  const [scene, animations] = create();
  const data = await exporter.parseAsync(scene, { binary: true, animations });
  const destination = join(output, slug, 'model.glb');
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, Buffer.from(data));
  const bounds = new THREE.Box3().setFromObject(scene);
  console.log(slug, data.byteLength, bounds.min.toArray(), bounds.max.toArray());
}
