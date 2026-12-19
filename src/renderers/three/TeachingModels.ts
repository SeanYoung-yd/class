import * as THREE from 'three';

type Layer = 'structure' | 'surface' | 'trace';
type Dimensions = [width: number, height: number, depth: number];
type Position = [x: number, y: number, z: number];

function box(parent: THREE.Group, material: THREE.Material, layer: Layer, size: Dimensions, position: Position) {
  const part = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  part.position.set(...position);
  part.userData.layer = layer;
  parent.add(part);
}

function matte(color: number) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
}

function evidenceMarker() {
  const model = new THREE.Group();
  const yellow = matte(0xe5af18);
  const edge = matte(0x956627);
  const ink = new THREE.MeshBasicMaterial({ color: 0x242939 });

  for (const side of [-1, 1]) {
    const face = new THREE.Group();
    face.rotation.set(-0.36, side < 0 ? Math.PI : 0, 0, 'YXZ');
    face.position.set(0, 1.08, side * 0.33);
    model.add(face);
    box(face, yellow, 'structure', [1.6, 1.95, 0.09], [0, 0, 0]);
    box(face, edge, 'surface', [1.6, 0.10, 0.11], [0, -0.88, 0]);
    for (const y of [-0.39, 0.43]) {
      box(face, ink, 'trace', [0.44, 0.11, 0.014], [-0.28, y, 0.055]);
    }
    for (const x of [-0.50, -0.06, 0.34]) {
      box(face, ink, 'trace', [0.11, 0.88, 0.014], [x, 0.02, 0.055]);
    }
    box(face, ink, 'trace', [0.40, 0.11, 0.014], [0.34, -0.39, 0.055]);
    box(face, ink, 'trace', [0.19, 0.11, 0.014], [0.30, 0.43, 0.055]);
    box(model, edge, 'surface', [1.64, 0.11, 0.24], [0, 0.09, side * 0.66]);
  }

  return model;
}

function measurementScale() {
  const model = new THREE.Group();
  const support = matte(0x52667c);
  const white = matte(0xe6eaf2);
  const ink = new THREE.MeshBasicMaterial({ color: 0x192b40 });
  const zero = new THREE.MeshBasicMaterial({ color: 0x346995 });

  box(model, support, 'structure', [3.02, 0.41, 2.43], [0, 0.21, -0.18]);
  box(model, white, 'surface', [2.71, 0.06, 0.36], [0, 0.45, 0.66]);
  box(model, white, 'surface', [0.36, 0.06, 1.88], [-1.175, 0.45, -0.46]);
  box(model, zero, 'trace', [0.21, 0.008, 0.21], [-1.175, 0.485, 0.66]);

  for (let index = 0; index < 23; index++) {
    const x = -0.98 + index * 0.102;
    const length = index % 5 === 0 ? 0.17 : 0.075;
    box(model, ink, 'trace', [0.019, 0.008, length], [x, 0.485, 0.81 - length / 2]);
  }
  for (let index = 0; index < 18; index++) {
    const z = 0.43 - index * 0.101;
    const length = index % 5 === 0 ? 0.17 : 0.075;
    box(model, ink, 'trace', [length, 0.008, 0.019], [-1.32 + length / 2, 0.485, z]);
  }
  for (let index = 0; index < 7; index++) {
    const x = -0.86 + index * 0.31;
    box(model, index % 2 ? ink : zero, 'trace', [0.28, 0.008, 0.078], [x, 0.485, 0.53]);
  }
  for (let index = 0; index < 5; index++) {
    const z = 0.27 - index * 0.34;
    box(model, index % 2 ? ink : zero, 'trace', [0.078, 0.008, 0.31], [-1.05, 0.485, z]);
  }

  return model;
}

function classroom() {
  const model = new THREE.Group();
  const floor = matte(0x7897a5);
  const walls = matte(0xd5dfe7);
  const baseline = matte(0x527797);
  const wood = matte(0xce8e4b);
  const frame = matte(0x435a68);
  const seats = matte(0x517faf);
  const board = matte(0x24605a);
  const white = matte(0xf5f7f5);

  box(model, floor, 'structure', [4.25, 0.19, 3.6], [0, 0.10, 0]);
  box(model, walls, 'structure', [3.01, 2.05, 0.12], [-0.60, 1.22, -1.74]);
  box(model, walls, 'structure', [0.26, 2.05, 0.12], [1.98, 1.22, -1.74]);
  box(model, walls, 'structure', [1.21, 0.40, 0.12], [1.44, 2.04, -1.74]);
  box(model, walls, 'structure', [0.13, 0.70, 3.48], [-2.06, 0.55, 0]);
  box(model, baseline, 'surface', [4.15, 0.07, 0.09], [0, 0.22, 1.74]);
  box(model, wood, 'surface', [0.77, 1.61, 0.10], [1.45, 0.99, -1.69]);
  box(model, frame, 'surface', [1.94, 0.91, 0.10], [-0.4, 1.60, -1.64]);
  box(model, board, 'surface', [1.79, 0.76, 0.025], [-0.4, 1.6, -1.575]);
  for (const [y, length] of [[1.74, 0.78], [1.58, 0.59], [1.42, 0.70]]) {
    box(model, white, 'trace', [length, 0.023, 0.008], [-0.69, y, -1.56]);
  }
  box(model, white, 'trace', [0.23, 0.045, 0.010], [1.45, 1.27, -1.63]);
  box(model, wood, 'surface', [0.89, 0.12, 0.47], [-0.61, 0.77, -1.13]);
  box(model, frame, 'structure', [0.77, 0.55, 0.37], [-0.61, 0.46, -1.13]);

  for (const x of [-0.75, 0.75]) {
    for (const z of [-0.45, 0.34, 1.13]) {
      box(model, wood, 'surface', [0.68, 0.085, 0.43], [x, 0.72, z]);
      for (const edge of [-0.27, 0.27]) {
        box(model, frame, 'structure', [0.05, 0.46, 0.38], [x + edge, 0.44, z]);
      }
      box(model, seats, 'surface', [0.40, 0.07, 0.33], [x, 0.50, z + 0.34]);
      box(model, seats, 'surface', [0.41, 0.35, 0.065], [x, 0.66, z + 0.50]);
      box(model, frame, 'structure', [0.28, 0.27, 0.27], [x, 0.33, z + 0.34]);
    }
  }

  return model;
}

const models = new Map<string, () => THREE.Group>([
  ['MODEL-SIM-MARKER', evidenceMarker],
  ['MODEL-SIM-SCALE', measurementScale],
  ['MODEL-SIM-CLASSROOM', classroom],
]);

export function createSupplementalModel(id: string) {
  return models.get(id)?.();
}
