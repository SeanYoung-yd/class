import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { ModelSpec } from '@/domain/model3d';
import { buildModelGeometry } from './ModelGeometry';
import { disposeModel } from './ModelViewer';

export async function exportModelSpec(spec: ModelSpec) {
  const model = buildModelGeometry(spec);
  try {
    const buffer = await new GLTFExporter().parseAsync(model, { binary: true });
    if (!(buffer instanceof ArrayBuffer)) throw new Error('无法导出三维模型。');
    return new Blob([buffer], { type: 'model/gltf-binary' });
  } finally {
    disposeModel(model);
  }
}
