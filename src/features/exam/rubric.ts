import type { RubricPoint } from '@/types/domain';

export function gradeWithRubric(answer: string, rubric: RubricPoint[]) {
  const points = rubric.map((point) => {
    const hits = point.keywords.filter((keyword) => answer.includes(keyword));
    const ratio = point.keywords.length ? hits.length / point.keywords.length : 0;
    return { point: point.point, max: point.max, score: Math.round(point.max * ratio * 10) / 10, reason: hits.length ? `匹配 ${hits.join('、')}` : '未找到该得分点的依据' };
  });
  const total = Math.round(points.reduce((sum, point) => sum + point.score, 0) * 10) / 10;
  const definitions = [
    { name: '内容准确', criteria: [['核心概念', ['证据', '现场', '侦查']], ['事实表述', ['记录', '核实', '查明']]] },
    { name: '程序规范', criteria: [['程序合法', ['依法', '程序', '审批']], ['手续完整', ['笔录', '签名', '见证']]] },
    { name: '证据意识', criteria: [['证据固定', ['固定', '提取', '保全']], ['保管衔接', ['保管链', '封装', '送检']]] },
    { name: '分析论证', criteria: [['理由阐述', ['因为', '依据', '保证']], ['问题分析', ['审查', '判断', '分析']]] },
    { name: '权利保障', criteria: [['权利保护', ['权利', '保障', '合法']], ['风险防控', ['安全', '防止', '避免']]] },
    { name: '表达结构', criteria: [['层次衔接', ['首先', '其次', '同时', '并']], ['书面表达', ['应当', '必须', '需要']]] }
  ];
  const subdimensions = definitions.flatMap((dimension) => dimension.criteria.map(([name, keywords]) => ({ name: name as string, dimension: dimension.name, score: Math.round((keywords as string[]).filter((word) => answer.includes(word)).length / (keywords as string[]).length * 100) / 10, max: 10 })));
  const dimensions = definitions.map((definition) => ({ name: definition.name, score: Math.round(subdimensions.filter((part) => part.dimension === definition.name).reduce((sum, part) => sum + part.score, 0) * 10) / 10, max: 20 }));
  const sentences = answer.split(/(?<=[。！？；])/).filter((sentence) => sentence.trim());
  const highlights = sentences.filter((sentence) => /依法|证据|权利|保管链/.test(sentence)).slice(0, 3).map((sentence) => ({ sentence, comment: '表述涉及程序、证据或权利保障，可结合案件事实进一步展开。' }));
  const spellings = [['以法', '依法'], ['笔绿', '笔录'], ['证剧', '证据'], ['侦察机关', '侦查机关'], ['权力保障', '权利保障']];
  const corrections = spellings.filter(([original]) => answer.includes(original)).map(([original, suggestion]) => ({ original, suggestion }));
  return { points, total, dimensions, subdimensions, feedback: { highlights, corrections } };
}
