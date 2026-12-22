import type { Literature } from '@/types/domain';

export const englishDemoParagraphs = [
  'Criminal investigation is an applied discipline that studies the patterns of investigative activity, investigative measures and the use of evidence.',
  'Scene protection is the starting point of investigation. Officers should immediately define the protected area, set up cordons and record the original condition of the scene.',
  'Evidence review should focus on legality, authenticity and relevance, and weak links in the evidence chain should be strengthened.',
] as const;

const chineseParagraphs = [
  '刑事侦查学是一门应用学科，研究侦查活动的规律、侦查措施以及证据的运用。',
  '现场保护是侦查工作的起点。侦查人员应立即划定保护范围、设置警戒线，并记录现场的原始状态。',
  '证据审查应当围绕合法性、真实性和关联性展开，并对证据链中的薄弱环节予以补强。',
];

const translations = new Map<string, string>(
  englishDemoParagraphs.map((source, index) => [source, chineseParagraphs[index]]),
);

export function englishDemoTranslation(pages: Literature['pages']): Literature['translation'] {
  return pages.flatMap(({ pageNo, paragraphs }) => paragraphs.flatMap((source) => {
    const target = translations.get(source);
    return target ? [{ page: pageNo, source, target }] : [];
  }));
}
