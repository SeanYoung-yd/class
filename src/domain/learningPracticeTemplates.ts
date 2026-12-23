import type { Chain, ChainNode, Ladder, PracticeConfig, PracticeKind, PracticeRole, Story } from '@/domain/learningPractice';

export const practiceId = () => crypto.randomUUID();

const roles: PracticeRole[] = [
  { id: 'learner', name: '陈雨', identity: '记录员', personality: '细心、擅长归纳', avatar: '陈', agent: false },
  { id: 'mentor', name: '林老师', identity: '课程导师', personality: '善于追问判断依据', avatar: '林', agent: true },
  { id: 'archivist', name: '周宁', identity: '档案管理员', personality: '重视编号、来源与交接', avatar: '周', agent: true },
];

export function blankNode(title: string, index: number): ChainNode {
  return {
    id: practiceId(), title, type: 'dialog', roles: [], memory: '', requirements: '说明你完成任务的过程和依据。',
    plot: '', opening: '', hint: '', rubric: '依据、记录、复核', condition: { kind: 'submit' },
    x: 30 + (index % 4) * 208, y: 35 + Math.floor(index / 4) * 130,
  };
}

export function ladderTemplate(title: string): Ladder {
  return {
    kind: 'ladder', title, published: false, core: '如何形成可复核的材料归档记录？', tags: ['资料规范', '综合实践'],
    mode: 'quiz', difficulty: '适中', threshold: 80, source: 'model', sourceName: '',
    dimensions: [
      { id: 'd1', name: '来源与识别', points: ['来源核对', '材料编号'], question: {
        prompt: '归档前应优先确认什么？', options: ['材料来源与唯一编号', '材料封面颜色', '文件名称长短'], answer: '材料来源与唯一编号',
      } },
      { id: 'd2', name: '交接与复核', points: ['交接时间', '签收人'], question: {
        prompt: '哪一项最有助于复核交接过程？', options: ['交接时间、交接人及签收记录', '临时存放柜的颜色', '文件名的字体'], answer: '交接时间、交接人及签收记录',
      } },
      { id: 'd3', name: '综合应用', points: ['异常说明', '补充记录'], question: {
        prompt: '发现归档记录有缺项时，哪种做法合适？', options: ['保留原记录并说明补充原因', '删除原记录', '直接猜测缺失信息'], answer: '保留原记录并说明补充原因',
      } },
    ],
  };
}

function storyTemplate(title: string): Story {
  return {
    kind: 'story', title, published: false, roles: roles.map((role) => ({ ...role })),
    chapters: [
      { id: 'start', title: '收到一份待归档材料', plot: '教学团队收到一份待归档的课程访谈记录。先与导师和管理员交流，然后选择「核对来源」或「整理交接」作为处理方向。', points: ['来源核对', '材料交接'], condition: { kind: 'submit' } },
      { id: 'source', title: '核查材料来源', plot: '你找到提供者和记录日期。请说明如何核对两项信息，并记录核对依据。', points: ['来源核对'], condition: { kind: 'submit' } },
      { id: 'handover', title: '整理交接清单', plot: '请按编号、交接人、签收时间整理清单，并说明遇到缺项时如何记录。', points: ['交接记录'], condition: { kind: 'submit' } },
    ],
    edges: [
      { id: 'e1', from: 'start', to: 'source', condition: { kind: 'keyword', value: '核对来源' } },
      { id: 'e2', from: 'start', to: 'handover', condition: { kind: 'keyword', value: '整理交接' } },
    ],
    achievements: [
      { id: 'a1', path: ['start', 'source'], title: '来源核验员', icon: '🔍' },
      { id: 'a2', path: ['start', 'handover'], title: '档案整理员', icon: '📁' },
    ],
  };
}

function chainTemplate(title: string): Chain {
  return {
    kind: 'chain', title, published: false, roles: [{ ...roles[1], id: 'chain-mentor' }],
    overview: '把课堂访谈材料整理成可复核的归档记录。完成咨询节点后，根据判断进入上传或补充说明。', criteria: '综合得分为实际完成节点得分的平均值。重点考查来源记录、交接信息和复核依据。',
    nodes: [
      { ...blankNode('梳理材料信息', 0), id: 'dialog', x: 30, y: 130, type: 'dialog', roles: ['chain-mentor'], memory: '接收本次任务提交的课程上下文', requirements: '说明材料来源和编号，并根据情况选择「完整归档」或「补充说明」。', plot: '课后访谈文字记录已提交，导师正在审核材料是否可以归档。', opening: '请先说明材料的来源和编号。', hint: '想一想哪些信息能帮助他人复核。', rubric: '来源、编号、复核' },
      { ...blankNode('提交归档作品', 1), id: 'upload', x: 370, y: 34, type: 'upload', requirements: '上传归档清单，并简述交接记录。', rubric: '编号、交接、签收' },
      { ...blankNode('撰写补充说明', 2), id: 'practice', x: 370, y: 250, type: 'practice', requirements: '写明缺失信息、补充依据和复核步骤。', rubric: '缺失、依据、复核' },
      { ...blankNode('核对复核记录', 3), id: 'final', x: 688, y: 130, type: 'practice', requirements: '根据上游记录汇总材料编号、来源与复核结论。', rubric: '编号、来源、复核' },
    ],
    edges: [
      { id: 'e1', from: 'dialog', to: 'upload', condition: { kind: 'keyword', value: '完整归档' } },
      { id: 'e2', from: 'dialog', to: 'practice', condition: { kind: 'keyword', value: '补充说明' } },
      { id: 'e3', from: 'upload', to: 'final', condition: { kind: 'submit' } },
      { id: 'e4', from: 'practice', to: 'final', condition: { kind: 'submit' } },
    ],
    mappings: [
      { id: 'm1', from: 'dialog', to: 'upload', output: 'response', input: '材料信息' },
      { id: 'm2', from: 'dialog', to: 'practice', output: 'response', input: '待补充事项' },
      { id: 'm3', from: 'upload', to: 'final', output: 'response', input: '归档文件说明' },
      { id: 'm4', from: 'practice', to: 'final', output: 'feedback', input: '补充说明评价' },
    ],
  };
}

export function practiceTemplate(kind: PracticeKind, fallbackTitle: string): PracticeConfig {
  const title = fallbackTitle.trim() || (kind === 'ladder' ? '材料归档思维阶梯' : kind === 'story' ? '资料室的一天' : '归档记录协作任务链');
  return kind === 'ladder' ? ladderTemplate(title) : kind === 'story' ? storyTemplate(title) : chainTemplate(title);
}
