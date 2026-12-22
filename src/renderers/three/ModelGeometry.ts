import * as THREE from 'three';
import { MODEL_PART_LIMIT, type InspectModel, type ModelSpec, type TeachingHotspot } from '@/domain/model3d';

export function buildModelGeometry(spec: ModelSpec) {
  const root = new THREE.Group();
  root.name = spec.name;
  for (const part of spec.parts) {
    const geometries = {
      box: () => new THREE.BoxGeometry(1, 1, 1),
      sphere: () => new THREE.SphereGeometry(0.5, 32, 20),
      cylinder: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 32),
      cone: () => new THREE.ConeGeometry(0.5, 1, 32),
      torus: () => new THREE.TorusGeometry(0.36, 0.14, 16, 40),
      capsule: () => new THREE.CapsuleGeometry(0.25, 0.5, 8, 20),
      prism: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 3)
    };
    const geometry = geometries[part.shape]();
    geometry.computeBoundingBox();
    const bounds = geometry.boundingBox!;
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    geometry.translate(-center.x, -center.y, -center.z);
    geometry.scale(part.size[0] / size.x, part.size[1] / size.y, part.size[2] / size.z);
    const opacity = part.opacity ?? 1;
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      color: part.color, opacity, transparent: opacity < 1, depthWrite: opacity === 1, roughness: 0.62
    }));
    mesh.name = part.name;
    mesh.userData.intro = part.intro;
    mesh.userData.layer = 'structure';
    mesh.position.fromArray(part.position);
    if (part.rotation) mesh.rotation.set(...part.rotation.map(THREE.MathUtils.degToRad) as [number, number, number]);
    root.add(mesh);
  }
  return root;
}

export function normalizeModel(content: THREE.Object3D) {
  const root = new THREE.Group();
  root.add(content);
  const bounds = new THREE.Box3().setFromObject(content);
  if (bounds.isEmpty()) return root;
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = 3 / Math.max(size.x, size.y, size.z, 0.01);
  root.scale.setScalar(scale);
  root.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
  return root;
}

export function hotspotCoordinates(point: THREE.Vector3) {
  return { x: point.x / 2.2, y: (point.y - 1.3) / 1.6, z: point.z / 2.2 };
}

const directions = [
  new THREE.Vector3(0.4, 0.5, 1).normalize(),
  new THREE.Vector3(-1, 0.55, 0.25).normalize(),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, 0, -1)
];

function meshPoint(mesh: THREE.Mesh, center: THREE.Vector3, distance: number) {
  for (const view of directions) {
    const ray = new THREE.Raycaster(center.clone().addScaledVector(view, distance), view.clone().negate());
    const hit = ray.intersectObject(mesh, false)[0];
    if (hit) return hit.point;
  }
  const vertices = mesh.geometry.getAttribute('position');
  const point = new THREE.Vector3();
  const best = new THREE.Vector3();
  let nearest = Infinity;
  for (let i = 0; i < vertices.count; i += Math.max(1, Math.floor(vertices.count / 2000))) {
    point.fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld);
    const distanceToCenter = point.distanceToSquared(center);
    if (distanceToCenter < nearest) {
      nearest = distanceToCenter;
      best.copy(point);
    }
  }
  return best;
}

export interface RenderedPart {
  descriptor: InspectModel['parts'][number];
  point: Pick<TeachingHotspot, 'x' | 'y' | 'z'>;
  world: THREE.Vector3;
  intro?: string;
  mesh: THREE.Mesh;
  bounds: THREE.Box3;
}

export function collectModelParts(content: THREE.Object3D): RenderedPart[] {
  content.updateWorldMatrix(true, true);
  const meshes: { mesh: THREE.Mesh; bounds: THREE.Box3; extent: number; index: number }[] = [];
  let index = 0;
  content.traverseVisible((object) => {
    if (!(object instanceof THREE.Mesh) || !object.geometry.getAttribute('position')?.count) return;
    index++;
    object.geometry.computeBoundingBox();
    const bounds = object.geometry.boundingBox!.clone().applyMatrix4(object.matrixWorld);
    const extent = bounds.getSize(new THREE.Vector3()).length();
    if (Number.isFinite(extent) && extent > 0.001) meshes.push({ mesh: object, bounds, extent, index });
  });
  return meshes.sort((a, b) => b.extent - a.extent).slice(0, MODEL_PART_LIMIT)
    .sort((a, b) => a.index - b.index)
    .map(({ mesh, bounds, extent, index }) => {
      const position = bounds.getCenter(new THREE.Vector3());
      const world = meshPoint(mesh, position, extent * 2);
      const name = mesh.name || mesh.parent?.name || '';
      return {
        descriptor: {
          id: `part-${index}`, name: name.slice(0, 120),
          position: position.toArray(), size: bounds.getSize(new THREE.Vector3()).toArray()
        },
        point: hotspotCoordinates(world),
        world, intro: typeof mesh.userData.intro === 'string' ? mesh.userData.intro : undefined, mesh, bounds
      };
    });
}
