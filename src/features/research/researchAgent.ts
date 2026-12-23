import type { LiteratureFigure } from '@/types/domain';

export const skills = {
  research: { label: '深度研究', icon: '研', detail: '按问题检索来源，生成带引文的研究报告' },
  slides: { label: 'PPT', icon: 'P', detail: '按章节提炼要点，生成可编辑的幻灯片' },
  website: { label: '网站', icon: 'W', detail: '生成可独立打开的研究展示网页' },
  blog: { label: '博客', icon: 'B', detail: '生成带标题、要点和参考文献的博客草稿' }
} as const;
export type Skill = keyof typeof skills;
export const skillIds = Object.keys(skills) as Skill[];

export const sources = {
  academic: '学术资源',
  institution: '机构知识库',
  web: '网络资源',
  chain: '知识星链',
  attachment: '上传资料'
} as const;
export const sourceIds = ['academic', 'institution', 'web'] as const;
export type Source = keyof typeof sources;
export type SourceId = typeof sourceIds[number];

export type Intent = { label: string; skills: Skill[] };
export function identifyIntent(text: string, explicit?: Skill): Intent {
  if (explicit) return { label: skills[explicit].label, skills: explicit === 'research' ? ['research'] : ['research', explicit] };
  const outputs: Skill[] = [];
  if (/ppt|幻灯片|演示文稿/i.test(text)) outputs.push('slides');
  if (/网站|网页|html/i.test(text)) outputs.push('website');
  if (/博客|blog/i.test(text)) outputs.push('blog');
  return { label: outputs.length ? outputs.map((skill) => skills[skill].label).join('、') : skills.research.label, skills: ['research', ...outputs] };
}

export type Reference = { id: string; title: string; source: Source; location?: string; link?: string; excerpt: string };
export type SectionResult = {
  question: string;
  findings: string;
  conclusion: string;
  references: Reference[];
  mode: 'evidence' | 'model';
  events: { label: string; detail: string }[];
};
export type OutlineItem = { id: string; level: 1 | 2 | 3; title: string };
export type Topic = { id: string; question: string };
export type TaskEdit = { topics: Topic[]; message: string };
export type SearchInput = {
  topic: string; question: string; sources: SourceId[]; chainId: string;
  documents: { title: string; text: string }[];
  image?: { title: string; data: string };
};
export type GenerationItem = { id: string; question: string; title: string; level: 1 | 2 | 3 };
export type GenerationStart = {
  id: string;
  plan: GenerationItem[];
  mode: Draft['mode'];
  intent: Intent;
  input: Omit<SearchInput, 'question'>;
};
export type GenerationStatus = 'running' | 'pausing' | 'paused' | 'error' | 'done' | 'cancelled';
export type GenerationSnapshot = Omit<GenerationStart, 'input'> & {
  status: GenerationStatus;
  revision: number;
  current: string;
  topic: string;
  searchSources: SourceId[];
  chainId: string;
  attachmentNames: string[];
  results: Draft['results'];
  report: Draft['report'];
  error?: string;
};
export type ResearchOptions = {
  chains: { id: string; name: string; count: number }[];
  model: boolean;
  connector: { name: string; available: boolean };
};
export type Block = {
  id: string;
  kind: 'text' | 'heading' | 'list' | 'equation' | 'figure';
  text: string;
  level?: 1 | 2 | 3;
  style?: 'normal' | 'bold' | 'italic';
  referenceIds?: string[];
  figure?: LiteratureFigure;
};

export type Draft = {
  topic: string;
  prompt: string;
  mode: 'task' | 'outline';
  searchSources: SourceId[];
  chainId: string;
  pinned: Skill[];
  intent: Intent | null;
  topics: Topic[];
  outline: OutlineItem[];
  results: Record<string, SectionResult>;
  report: { title: string; blocks: Block[]; references: Reference[] } | null;
  mcpMode: 'off' | 'preset' | 'live';
  mcpTools: { name: string; description: string }[];
  generation?: { id: string; revision: number; hidden?: boolean };
};

export function newDraft(): Draft {
  return {
    topic: '', prompt: '', mode: 'task', searchSources: ['academic', 'institution'], chainId: '',
    pinned: ['research'], intent: null, topics: [], outline: [], results: {}, report: null, mcpMode: 'off', mcpTools: []
  };
}

export function newId() { return crypto.randomUUID(); }

export function makeTopics(topic: string): Topic[] {
  const facets = ['定义与研究现状', '研究方法与证据', '结果、局限与应用'];
  return facets.map((facet) => ({ id: newId(), question: topic + ' · ' + facet }));
}

export function makeOutline(): OutlineItem[] {
  return [
    { id: newId(), level: 1, title: '研究背景' },
    { id: newId(), level: 2, title: '研究范围与核心概念' },
    { id: newId(), level: 3, title: '相关文献与术语' },
    { id: newId(), level: 1, title: '证据、方法与讨论' },
    { id: newId(), level: 2, title: '结论与局限' }
  ];
}

export function editTopics(topics: Topic[], command: string): TaskEdit {
  const match = command.trim().match(/^(?:请|帮我)?\s*(?:将|把)?\s*(新增|增加|添加|删除|移除|修改|替换|改写)\s*(?:第\s*)?([0-9一二三四五六七八九十]+)?\s*(?:项(?:任务)?|条|个(?:任务)?|任务)?\s*[，,：:\s]*(?:为|成|关于)?\s*(.*)$/u);
  if (!match) throw new Error('可输入“新增 研究样本的局限”“删除第 2 项”或“修改第 1 项为 研究范围”。');
  const [, action, position, text] = match;
  const clean = text.trim().replace(/^[「“"]|[」”"]$/gu, '').slice(0, 240);
  if (['新增', '增加', '添加'].includes(action)) {
    if (topics.length >= 10 || !clean) throw new Error('每份研究最多 10 项任务。请填写新增任务的问题。');
    return { topics: [...topics, { id: newId(), question: clean }], message: '已新增任务「' + clean + '」。' };
  }
  const ordinal = position ? (Number(position) || '一二三四五六七八九十'.indexOf(position) + 1) : 0;
  const index = ordinal ? ordinal - 1 : topics.findIndex((item) => item.question === clean);
  if (!topics[index]) throw new Error('未找到对应任务，请输入任务序号。');
  if (['删除', '移除'].includes(action)) {
    return { topics: topics.filter((_, i) => i !== index), message: '已删除任务「' + topics[index].question + '」。' };
  }
  if (!clean || !ordinal) throw new Error('请填写修改后的问题，例如“修改第 1 项为 研究范围”。');
  return { topics: topics.map((item, i) => i === index ? { ...item, question: clean } : item), message: '已修改第 ' + (index + 1) + ' 项任务。' };
}

export function reportFromResults(title: string, sections: { title: string; level: 1 | 2 | 3; result: SectionResult }[]): NonNullable<Draft['report']> {
  const references = [...new Map(sections.flatMap(({ result }) => result.references).map((ref) => [ref.id, ref])).values()];
  const blocks: Block[] = sections.flatMap(({ title: heading, level, result }) => [
    { id: newId(), kind: 'heading', level, text: heading },
    { id: newId(), kind: 'text', text: result.findings, referenceIds: result.references.map((ref) => ref.id) },
    { id: newId(), kind: 'text', text: result.conclusion }
  ]);
  const covered = sections.filter(({ result }) => result.references.length > 0).length;
  const grouped = Object.entries(sources).flatMap(([key, label]) => {
    const value = references.filter((ref) => ref.source === key).length;
    return value ? [{ label, value }] : [];
  });
  if (grouped.length) {
    blocks.push({ id: newId(), kind: 'figure', text: '图 1　引文来源分布', figure: { kind: 'bar', title: '图 1　引文来源分布', data: grouped, unit: '条' } });
  }
  blocks.push({ id: newId(), kind: 'equation', text: '证据覆盖率 = 已有参考文献的章节数 ÷ 章节总数 = ' + covered + ' ÷ ' + sections.length + ' = ' + Math.round(covered / Math.max(1, sections.length) * 100) + '%' });
  const rows = sections.map(({ title: sectionTitle, result }) => [sectionTitle, String(result.references.length)]);
  blocks.push({ id: newId(), kind: 'figure', text: '表 1　分节引文统计', figure: { kind: 'table', title: '表 1　分节引文统计', columns: ['章节', '引文数量'], rows } });
  return { title, blocks, references };
}

export function citationLabels(ids: string[] | undefined, references: Reference[]) {
  return (ids ?? []).flatMap((id) => {
    const index = references.findIndex((ref) => ref.id === id);
    return index < 0 ? [] : ['[' + (index + 1) + ']'];
  }).join('');
}

export function referenceLabel(reference: Reference) {
  return reference.title + '［' + sources[reference.source] + '］' + (reference.location ? '，' + reference.location : '');
}
