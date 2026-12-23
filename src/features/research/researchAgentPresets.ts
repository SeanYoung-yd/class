import type { Reference, ResearchOptions, SectionResult } from './researchAgent';

export const presetReferences: Reference[] = [
  {
    id: 'preset:electronic-evidence',
    title: '电子证据审查读书笔记',
    source: 'academic',
    location: '平台预设资料',
    excerpt: '电子证据审查可从来源、采集记录、保管交接和检查结果四方面核对。对缺失的记录应标明原因与影响，并说明结论使用的条件。'
  },
  {
    id: 'preset:assessment',
    title: '形成性评价课程研讨提纲',
    source: 'institution',
    location: '平台预设资料',
    excerpt: '形成性评价可在课程活动中收集过程证据。研究设计可将课前与课后表现、任务量规得分和学生反思并列比较，每类证据单独说明用途与局限。'
  },
  {
    id: 'preset:source-check',
    title: '课堂文献来源核验指南',
    source: 'web',
    location: '平台预设资料',
    excerpt: '核验引文时，应确认作者、题名、发布时间及原文位置。导师审核时可按研究主张、来源片段与阅读批注建立对应关系，再判断资料能否支持研究结论。'
  }
];

export const presetConnector: ResearchOptions['connector'] = { name: '课程研究工具服务', available: false };
export const presetTools = [
  { name: '数据分析', description: '统计样本数、平均值、最大值和最小值。' },
  { name: '图片生成', description: '将输入数列转换为可下载的 PNG 图。' },
  { name: '表格生成', description: '把行列数据转换为 CSV。' }
];

export function makePresetRewrite(value: string, action: '润色' | '缩写' | '扩写') {
  const cleaned = value.trim().replace(/[ \t]+/gu, ' ').replace(/\n{3,}/gu, '\n\n');
  if (action === '润色') {
    const restated = cleaned.replace(/的话呢|然后呢|就是说/gu, '').replace(/因而\s*/gu, '因此，').replace(/但是\s*/gu, '但是，').replace(/，，+/gu, '，');
    return /[。！？.!?]$/u.test(restated) ? restated : restated + '。';
  }
  if (action === '缩写') {
    const lines = cleaned.split(/(?<=[。！？.!?])\s+|(?<=[。！？])|[\r\n]+/u).filter(Boolean);
    const short = lines.length > 1 ? lines.slice(0, Math.max(1, Math.ceil(lines.length / 2))).join(' ') : cleaned.split(/[，；、]/u).filter(Boolean).slice(0, 2).join('，');
    const citations = (cleaned.match(/\[\d+\]/gu) ?? []).filter((label) => !short.includes(label));
    return short + [...new Set(citations)].join('');
  }
  return cleaned + '\n\n上述判断以正文列出的研究资料为依据。撰写时应区分资料提供的事实、研究者据此作出的解释，以及仍需确认的问题。';
}

export function presetResearchResult(): Pick<SectionResult, 'findings' | 'conclusion'> {
  return {
    findings: '所选资源暂未返回与问题匹配的原文。可依次记录检索关键词、纳入标准和证据出处，再根据资料比较结论。',
    conclusion: '当前证据不足，报告保留待核查问题。'
  };
}
