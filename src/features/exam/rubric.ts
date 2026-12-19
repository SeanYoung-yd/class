import type { RubricPoint } from '@/types/domain';

const typoPairs = [
  ['以法', '依法'],
  ['笔绿', '笔录'],
  ['证剧', '证据'],
  ['侦察机关', '侦查机关'],
  ['权力保障', '权利保障'],
  ['侦察终结', '侦查终结'],
  ['封村', '封存'],
  ['物正', '物证'],
  ['建定意见', '鉴定意见'],
  ['原始壮态', '原始状态'],
  ['嫌疑仁', '嫌疑人']
];

const roundScore = (value: number) => Math.round(value * 10) / 10;

function quoteFromAnswer(answer: string) {
  const meaningful = (part: string) => (part.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= 8;
  const sentences = answer.split(/(?<=[。！？!?；;])|\n+/u).map((part) => part.trim()).filter(meaningful);
  if (sentences.length > 1) return [...new Set(sentences)];
  const clauses = answer.split(/(?<=[，,。！？!?；;])|\n+/u).map((part) => part.trim()).filter(meaningful);
  return [...new Set(clauses.length > 1 ? clauses : sentences)];
}

const sentenceGuidance = [
  { terms: ['审批', '依法', '程序', '告知'], comment: '交代了适用程序。可补充启动条件、执行主体以及程序完成的记录。' },
  { terms: ['固定', '提取', '封装', '保全', '送检'], comment: '写到了材料的固定或流转。可说明各环节的顺序及对应的记录。' },
  { terms: ['核对', '签名', '时间', '笔录', '记录', '编号'], comment: '列出了可核验的记录项。可再写清由谁确认以及记录异常的方式。' },
  { terms: ['因为', '依据', '理由', '原因'], comment: '尝试解释选择处理方式的依据。建议把这一依据与题干中的具体事实对应。' },
  { terms: ['未能', '无法', '防止', '避免', '限制'], comment: '指出了操作限制或风险。可补充限制下需要保留的记录与后续核验动作。' }
];

export function gradeWithRubric(answer: string, rubric: RubricPoint[]) {
  const points = rubric.map((point) => {
    const hits = point.keywords.filter((keyword) => answer.includes(keyword));
    const ratio = point.keywords.length ? hits.length / point.keywords.length : 0;
    return { point: point.point, max: point.max, score: roundScore(point.max * ratio), reason: hits.length ? '匹配 ' + hits.join('、') : '未找到该得分点的依据' };
  });
  const total = roundScore(points.reduce((sum, point) => sum + point.score, 0));
  const corrections = typoPairs.filter(([original]) => answer.includes(original)).map(([original, suggestion]) => ({ original, suggestion }));
  const sentences = quoteFromAnswer(answer);

  const coverage = (pattern: RegExp) => Math.min(1, new Set(answer.match(pattern) ?? []).size / 2);
  const ratioOfCoveredPoints = rubric.length ? points.filter((point) => point.score > 0).length / rubric.length : 0;
  const definitions = [
    { name: '内容', parts: [
      { name: '题目要求覆盖', max: 11, ratio: ratioOfCoveredPoints, advice: '通读题干，逐项回应情境中的任务和作答要求。' },
      { name: '事实与细节', max: 9, ratio: coverage(/时间|人员|地点|材料|事项|对象/g), advice: '补充题干中相关的对象、时间和材料细节。' }
    ] },
    { name: '程序', parts: [
      { name: '适用条件', max: 9, ratio: coverage(/依法|审批|程序|条件|规范/g), advice: '写明每项操作的程序依据和适用条件。' },
      { name: '程序记录', max: 9, ratio: coverage(/记录|笔录|签名|见证/g), advice: '明确需要制作的记录及其签名或核对要求。' }
    ] },
    { name: '证据', parts: [
      { name: '材料核验', max: 9, ratio: coverage(/核对|核查|固定|提取|验证/g), advice: '说明如何核验材料来源、内容和编号。' },
      { name: '材料保全', max: 9, ratio: coverage(/保管链|保全|封装|送检|移交/g), advice: '补充材料保全和交接方式，以及相应责任人。' }
    ] },
    { name: '论证', parts: [
      { name: '理由阐释', max: 8, ratio: coverage(/因为|依据|理由|原因|以便|从而/g), advice: '给出判断依据，并说明题干事实如何支持该判断。' },
      { name: '风险与限制', max: 8, ratio: coverage(/避免|风险|未能|无法|限制|防止/g), advice: '说明尚未核实的事项、风险或结论的适用范围。' }
    ] },
    { name: '结构', parts: [
      { name: '层次划分', max: 7, ratio: Math.min(1, sentences.length / 3), advice: '把步骤、记录要求和限制分句说明。' },
      { name: '顺序衔接', max: 7, ratio: coverage(/首先|其次|然后|最后|之后|同时|再/g), advice: '用顺序词说明各项处理的先后及衔接关系。' }
    ] },
    { name: '语言', parts: [
      { name: '术语与用字', max: 7, ratio: sentences.length ? Math.max(0, 1 - corrections.length / 4) : 0, advice: '按错字清单检查用字，并统一术语。' },
      { name: '书面表达', max: 7, ratio: sentences.length ? sentences.filter((sentence) => sentence.length <= 64).length / sentences.length : 0, advice: '将累积多个动作的长句拆开，写清各动作主语。' }
    ] }
  ];
  const subdimensions = definitions.flatMap(({ name, parts }) => parts.map((part) => ({
    name: part.name,
    dimension: name,
    score: roundScore(part.ratio * part.max),
    max: part.max
  })));
  const dimensions = definitions.map(({ name, parts }) => ({
    name,
    score: roundScore(subdimensions.filter((part) => part.dimension === name).reduce((sum, part) => sum + part.score, 0)),
    max: parts.reduce((sum, part) => sum + part.max, 0)
  }));
  const dimensionTotal = roundScore(dimensions.reduce((sum, dimension) => sum + dimension.score, 0));

  const highlights = sentences.map((sentence, index) => {
    const cues = sentenceGuidance.map((entry) => ({ ...entry, hits: entry.terms.filter((term) => sentence.includes(term)) })).sort((a, b) => b.hits.length - a.hits.length);
    const best = cues[0];
    const related = rubric.find((point) => point.keywords.some((keyword) => sentence.includes(keyword)));
    const comment = best.hits.length
      ? '命中“' + best.hits.join('、') + '”。' + best.comment
      : related
        ? '对应“' + related.point + '”得分点。可引用题干中的具体情况补充理由。'
        : '可补充这句话对应的操作对象及记录要求，并与题干中的具体情境建立联系。';
    return { sentence, comment, index, score: best.hits.length + Number(Boolean(related)) };
  }).sort((a, b) => b.score - a.score).slice(0, 3).sort((a, b) => a.index - b.index).map(({ sentence, comment }) => ({ sentence, comment }));
  const improvements = definitions.flatMap(({ parts }) => parts)
    .filter((part) => part.ratio < 1)
    .sort((a, b) => b.max * (1 - b.ratio) - a.max * (1 - a.ratio))
    .slice(0, 3).map(({ advice }) => advice);

  return { points, total, dimensionTotal, dimensions, subdimensions, feedback: { highlights, corrections, improvements } };
}
