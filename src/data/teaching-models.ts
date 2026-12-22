import type { Model3D } from '@/types/domain';
import bundledModels from './bundled-teaching-models.json';
import { publicModelCatalog } from './public-model-catalog';

export const TEACHING_EQUIPMENT_CATEGORY = '教学器材';
export const PUBLIC_MODEL_CATEGORIES = [...new Set(publicModelCatalog.map(({ category }) => category))];

type SampleHotspot = {
  name: string;
  point: [x: number, y: number, z: number];
  intro: string;
  imageUrl?: string;
  audioUrl?: string;
  linkUrl?: string;
};

const samples: (Pick<Model3D, 'id' | 'name' | 'category' | 'description'> & { hotspots: SampleHotspot[] })[] = [
  {
    id: 'MODEL-SIM-MARKER',
    name: '证物编号牌',
    category: TEACHING_EQUIPMENT_CATEGORY,
    description: '独立建模的黄色折叠编号牌，用于课堂观察编号面与支撑结构。',
    hotspots: [
      { name: '编号面', point: [0.41, 1.34, 0.33], intro: '面板上的数字用于对应练习记录中的同一件物品。' },
      { name: '折叠底座', point: [0.62, 0.16, 0.76], intro: '折叠的两面形成支撑，转动模型可以观察底部轮廓。' },
    ],
  },
  {
    id: 'MODEL-SIM-SCALE',
    name: 'L 形教学比例尺',
    category: TEACHING_EQUIPMENT_CATEGORY,
    description: '带双向刻线和黑白对比块的教学模型，可观察直角与两侧刻度。',
    hotspots: [
      { name: '零点基准', point: [-1.12, 0.53, 0.68], intro: '两条刻度边在这里相交，可用来说明双向尺寸的读法。' },
      { name: '长边刻度', point: [0.8, 0.53, 0.66], intro: '在课堂示意中，长短刻线用来区分不同间隔。' },
      { name: '短边刻度', point: [-1.16, 0.53, -0.51], intro: '与长边刻度垂直，转动模型可比较两边的方向。' },
    ],
  },
  {
    id: 'MODEL-SIM-CLASSROOM',
    name: '教室空间模型',
    category: '现场重建',
    description: '带黑板、课桌椅和入口的开放式教室，用于空间方位与物体关系教学。',
    hotspots: [
      { name: '黑板', point: [-0.4, 1.65, -1.62], intro: '面向课桌的黑板可作为辨认教室前方的参照。' },
      { name: '学生座位', point: [0.7, 0.75, 0.76], intro: '转到俯视角，可以比较课桌、过道和教室边界的相对位置。' },
      { name: '教室入口', point: [1.48, 0.94, -1.61], intro: '入口与黑板位于同一侧，可观察两者在平面上的相对位置。' },
    ],
  },
];

function bundledModelPath(slug: string) {
  return './samples/teaching-models/' + slug;
}

export function getBundledModelFile(id: string) {
  const model = bundledModels.find((item) => item.id === id);
  return model ? bundledModelPath(model.slug) + '/model.glb' : undefined;
}

export function isTeachingModel(id: string): boolean {
  return !!getBundledModelFile(id) || samples.some((sample) => sample.id === id);
}

export function createPublicModels(courseId: string): Model3D[] {
  const examples: [string, string, string, string[]][] = [
    ['MODEL-001', '入户门锁痕迹模型', '痕迹物证', ['门锁结构', '锁芯痕迹', '把手接触面', '门框擦痕', '地面足迹', '入口方向', '光照条件', '提取要点']],
    ['MODEL-002', '现场血迹分布模型', '现场重建', ['门锁结构', '锁芯痕迹', '把手接触面', '门框擦痕', '地面足迹', '入口方向', '光照条件', '提取要点']],
    ['MODEL-003', '足迹提取模型', '工具痕迹', ['门锁结构', '锁芯痕迹', '把手接触面', '门框擦痕', '地面足迹', '入口方向', '光照条件', '提取要点']]
  ];
  const legacy = examples.map(([id, name, category, names], index): Model3D => ({
    id, courseId, name, category, description: `${name}，支持旋转、缩放与热点查看。`, rich: true, aiGenerated: false,
    templateId: index < 2 ? `TPL-${index + 1}` : undefined,
    hotspots: names.map((label, h) => ({
      id: `HS-${index + 1}-${h + 1}`, name: label,
      x: Math.cos(h / 8 * Math.PI * 2) * 0.6, y: Math.sin(h / 8 * Math.PI * 2) * 0.4, z: 0.5,
      intro: `${label}的知识说明。`, media: h % 2 === 0 ? '图文' : '音视频'
    }))
  }));
  return [...createTeachingModels(courseId), ...legacy, ...publicModelCatalog.map(({ id, category, spec }) => ({
    id, category, spec, courseId, name: spec.name, description: spec.description, hotspots: [], rich: true
  }))];
}

export function createTeachingModels(courseId: string): Model3D[] {
  const bundled = bundledModels.map(({ slug, hotspots, ...model }) => ({
    ...model,
    hotspots: hotspots.map(({ slug: spotSlug, point, name, intro, linkUrl }): SampleHotspot => {
      const prefix = bundledModelPath(slug) + '/' + spotSlug;
      return {
        point: [point[0], point[1], point[2]],
        name,
        intro,
        linkUrl,
        imageUrl: prefix + '.png',
        audioUrl: prefix + '.wav',
      };
    }),
  }));

  return [...bundled, ...samples].map(({ hotspots, ...model }) => ({
    ...model,
    courseId,
    rich: true,
    hotspots: hotspots.map(({ point: [x, y, z], ...hotspot }, index) => ({
      ...hotspot,
      id: model.id + '-HS-' + (index + 1),
      x: x / 2.2,
      y: (y - 1.3) / 1.6,
      z: z / 2.2,
      media: '图文',
    })),
  }));
}
