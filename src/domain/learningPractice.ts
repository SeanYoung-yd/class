import { z } from 'zod';

const title = z.string().trim().min(1).max(120);
const text = z.string().trim().min(1).max(4000);
const optionalText = z.string().trim().max(4000);
const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/);
const score = z.number().int().min(0).max(100);

export const practiceLabels = { ladder: '思维阶梯任务', story: '互动故事实践任务', chain: '任务链实践任务' } as const;
export const difficulties = ['简单', '较为简单', '适中', '较为困难', '困难'] as const;
export const questionSources = { model: '模型出题', attachment: '附件出题', knowledge: '知识库出题', bank: '题库出题' } as const;
export const nodeTypes = { dialog: '情景对话', upload: '上传作品', practice: 'AI 实践' } as const;
export const outputFields = { response: '提交内容', score: '节点得分', feedback: '节点评语' } as const;

const task = { title, published: z.boolean() };
export const questionSchema = z.object({ prompt: text, options: z.array(title).max(8), answer: text });
const ladder = z.object({
  ...task, kind: z.literal('ladder'), core: text, tags: z.array(title).max(12),
  mode: z.enum(['quiz', 'open']), difficulty: z.enum(difficulties), threshold: z.number().int().min(1).max(100),
  source: z.enum(['model', 'attachment', 'knowledge', 'bank']), sourceName: z.string().max(240),
  dimensions: z.array(z.object({
    id, name: title, points: z.array(title).min(1).max(5), question: questionSchema,
  })).min(1).max(5),
});

export const conditionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('submit') }),
  z.object({ kind: z.literal('keyword'), value: title }),
  z.object({ kind: z.literal('score'), value: score }),
  z.object({ kind: z.literal('turns'), value: z.number().int().min(1).max(20) }),
]);
export const edgeSchema = z.object({ id, from: id, to: id, condition: conditionSchema });
export const roleSchema = z.object({ id, name: title, identity: title, personality: title, avatar: z.string().trim().max(240), agent: z.boolean() });

const story = z.object({
  ...task, kind: z.literal('story'), roles: z.array(roleSchema).min(3).max(10),
  chapters: z.array(z.object({ id, title, plot: text, points: z.array(title).min(1).max(10), condition: conditionSchema })).min(1).max(12),
  edges: z.array(edgeSchema).max(30),
  achievements: z.array(z.object({ id, path: z.array(id).min(1).max(12), title, icon: z.string().trim().min(1).max(12) })).max(12),
});

const node = z.object({
  id, title, type: z.enum(['dialog', 'upload', 'practice']), roles: z.array(id).max(12),
  memory: optionalText, requirements: text, plot: optionalText, opening: optionalText,
  hint: optionalText, rubric: text, condition: conditionSchema,
  x: z.number().min(0).max(750), y: z.number().min(0).max(650),
});

const chain = z.object({
  ...task, kind: z.literal('chain'), overview: text, roles: z.array(roleSchema).max(12),
  nodes: z.array(node).min(1).max(12), edges: z.array(edgeSchema).max(30),
  mappings: z.array(z.object({
    id, from: id, to: id, output: z.enum(['response', 'score', 'feedback']), input: title,
  })).max(36),
  criteria: text,
});

export const practiceSchema = z.discriminatedUnion('kind', [ladder, story, chain]);
export type PracticeConfig = z.infer<typeof practiceSchema>;
export type PracticeKind = PracticeConfig['kind'];
export type Ladder = z.infer<typeof ladder>;
export type Story = z.infer<typeof story>;
export type Chain = z.infer<typeof chain>;
export type Condition = z.infer<typeof conditionSchema>;
export type Edge = z.infer<typeof edgeSchema>;
export type PracticeRole = z.infer<typeof roleSchema>;
export type ChainNode = z.infer<typeof node>;
export type Question = z.infer<typeof questionSchema>;

export type StoredPractice = { revision: number; config: PracticeConfig };
export type Turn = { role: string; text: string };
export type WorkFile = { name: string; storageKey: string };
export type PracticeResult = {
  node: string;
  response: string;
  score: number;
  feedback: string;
  passed: boolean;
  source?: 'model' | 'rules';
  file?: WorkFile;
};
export type PracticeRun = {
  revision: number;
  version: number;
  path: string[];
  current: string | null;
  turns: Record<string, Turn[]>;
  results: PracticeResult[];
  achievements: string[];
  memory: Record<string, string>;
};

export function conditionLabel(condition: Condition) {
  switch (condition.kind) {
    case 'submit': return '提交后完成';
    case 'keyword': return '包含关键词「' + condition.value + '」';
    case 'score': return '得分 ≥ ' + condition.value;
    case 'turns': return '对话 ≥ ' + condition.value + ' 轮';
  }
}

export function matchesCondition(condition: Condition, response: string, score: number, turns: number) {
  if (condition.kind === 'keyword') return response.toLocaleLowerCase().includes(condition.value.toLocaleLowerCase());
  if (condition.kind === 'score') return score >= condition.value;
  if (condition.kind === 'turns') return turns >= condition.value;
  return true;
}

function unique(ids: string[]) { return new Set(ids).size === ids.length; }

export function validatePractice(config: PracticeConfig): string | undefined {
  if (config.kind === 'ladder') {
    if (!unique(config.dimensions.map(({ id }) => id))) return '认知维度编号重复';
    if (config.mode === 'quiz' && config.dimensions.some(({ question }) => (
      question.options.length < 2 || !unique(question.options) || !question.options.includes(question.answer)
    ))) return '每道客观题须有至少两个不同选项，且正确答案须等于其中一个选项';
    return;
  }
  const entries = config.kind === 'story' ? config.chapters : config.nodes;
  const ids = entries.map(({ id }) => id);
  if (!unique(ids) || !unique(config.roles.map(({ id }) => id)) || !unique(config.edges.map(({ id }) => id))) {
    return '节点、角色或连线编号重复';
  }
  if (config.kind === 'story' && (config.roles.filter((role) => !role.agent).length !== 1 || config.roles.filter((role) => role.agent).length < 2)) {
    return '请设置一名学生角色与至少两名智能体角色';
  }

  const children = new Map(ids.map((item) => [item, [] as string[]]));
  for (const { from, to } of config.edges) {
    if (!children.has(from) || !children.has(to)) return '连线引用了不存在的节点';
    children.get(from)!.push(to);
  }
  const visited = new Set<string>();
  const stack = new Set<string>();
  function visit(current: string): boolean {
    if (stack.has(current)) return false;
    if (visited.has(current)) return true;
    stack.add(current);
    for (const next of children.get(current) ?? []) if (!visit(next)) return false;
    stack.delete(current);
    visited.add(current);
    return true;
  }
  if (!visit(ids[0])) return '流程连线不能形成循环';
  if (visited.size < ids.length) return '所有节点均须从第一个节点可达';

  if (config.kind === 'story') {
    if (!unique(config.achievements.map(({ id }) => id)) || config.achievements.some(({ path }) => (
      path[0] !== ids[0] || !children.has(path[path.length - 1]) || children.get(path[path.length - 1])!.length > 0 ||
      path.slice(1).some((next, index) => !children.get(path[index])?.includes(next))
    ))) return '成就卡须绑定从起始章节到结局的有效路径';
  } else {
    if (config.nodes.some(({ roles }) => roles.some((role) => !config.roles.some(({ id }) => id === role)))) return '节点引用了不存在的角色';
    for (const mapping of config.mappings) {
      if (!children.has(mapping.from) || !children.has(mapping.to) || mapping.from === mapping.to) return '记忆映射须引用两个有效节点';
      const queue = [...children.get(mapping.from)!];
      const seen = new Set<string>();
      while (queue.length) {
        const item = queue.shift()!;
        if (seen.has(item)) continue;
        seen.add(item);
        queue.push(...children.get(item)!);
      }
      if (!seen.has(mapping.to)) return '记忆输入只能引用存在下游路径的上游节点';
    }
    if (!unique(config.mappings.map(({ to, input }) => to + ':' + input))) return '同一节点的记忆输入名称不能重复';
  }
}

export function initialRun({ revision, config }: StoredPractice): PracticeRun {
  const current = config.kind === 'ladder' ? config.dimensions[0].id : config.kind === 'story' ? config.chapters[0].id : config.nodes[0].id;
  return { revision, version: 0, current, path: [current], turns: {}, results: [], achievements: [], memory: {} };
}

export function currentMemory(config: Chain, next: string | null, results: PracticeResult[]) {
  return Object.fromEntries(config.mappings.flatMap(({ from, to, output, input }) => {
    const result = [...results].reverse().find((entry) => entry.node === from && entry.passed);
    return to === next && result ? [[input, String(result[output])]] : [];
  }));
}

export function latestResults(run: PracticeRun) {
  return run.path.flatMap((id) => {
    const result = [...run.results].reverse().find((entry) => entry.node === id && entry.passed) ?? [...run.results].reverse().find((entry) => entry.node === id);
    return result ? [result] : [];
  });
}

export function averageScore(results: PracticeResult[], decimalPlaces = 0) {
  const scale = 10 ** decimalPlaces;
  return results.length ? Math.round(results.reduce((sum, entry) => sum + entry.score, 0) / results.length * scale) / scale : 0;
}
