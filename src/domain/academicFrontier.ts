import { z } from 'zod';

export const frontierTopics = ['开放科学', '人工智能', '信息检索', '研究方法', '课程教学'] as const;
export type FrontierTopic = typeof frontierTopics[number];

export const preprintSources = {
  arxiv: { label: 'arXiv', url: 'https://arxiv.org/', prefix: '10.48550' },
  biorxiv: { label: 'bioRxiv', url: 'https://www.biorxiv.org/', prefix: '10.1101' },
  medrxiv: { label: 'medRxiv', url: 'https://www.medrxiv.org/', prefix: '10.1101' },
  researchsquare: { label: 'ResearchSquare', url: 'https://www.researchsquare.com/', prefix: '10.21203' },
  preprints: { label: 'preprints', url: 'https://www.preprints.org/', prefix: '10.20944' }
} as const;
export type PreprintSource = keyof typeof preprintSources;
export const preprintSourceIds = Object.keys(preprintSources) as PreprintSource[];
export const normalizeDoi = (value: string) => value.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').trim();
export function doiUrl(value: string) {
  return /^10\.\d{4,9}\/\S+$/i.test(value) ? 'https://doi.org/' + value.split('/').map(encodeURIComponent).join('/') : undefined;
}

export interface FrontierPaper {
  id: string;
  title: string;
  authors: string;
  language: string;
  source: string;
  published?: string;
  doi?: string;
  url?: string;
  literatureId?: string;
  journalId?: string;
  conferenceId?: string;
  preprint?: PreprintSource;
  preset?: boolean;
  chineseSummary?: string;
  topics: readonly FrontierTopic[];
  abstract?: string;
  highlights?: { viewpoint: string; method: string; conclusion: string };
}

export const readingColumns = [
  { key: 'viewpoint', title: '观点对比' },
  { key: 'method', title: '方法对比' },
  { key: 'conclusion', title: '结论对比' },
  { key: 'summary', title: '摘要总结' }
] as const;
export const readingRowSchema = z.object({
  id: z.string(),
  viewpoint: z.string().min(1).max(1200),
  method: z.string().min(1).max(1200),
  conclusion: z.string().min(1).max(1200),
  summary: z.string().min(1).max(1600)
});
export type FrontierReadingRow = z.infer<typeof readingRowSchema>;
export const insightRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('compare'), ids: z.array(z.string().max(200)).min(1).max(5), papers: z.array(z.object({
    id: z.string().max(200), title: z.string().max(500), authors: z.string().max(500),
    abstract: z.string().max(5000).optional(), doi: z.string().max(220).optional()
  })).max(5).default([]) }),
  z.object({ action: z.literal('translate'), id: z.string().max(200), title: z.string().max(500), abstract: z.string().max(5000).optional() }),
  z.object({ action: z.literal('recommend'), topics: z.array(z.enum(frontierTopics)).max(5),
    profile: z.array(z.enum(frontierTopics)).max(5), papers: z.array(z.object({
      id: z.string().max(200), title: z.string().max(500), source: z.string().max(200), tracked: z.boolean()
    })).min(1).max(8) }),
  z.object({ action: z.literal('chat'), subject: z.enum(['journal', 'scholar']), id: z.string().max(140), question: z.string().trim().min(1).max(600) })
]);
export type FrontierInsightRequest = z.input<typeof insightRequestSchema>;
export const recommendationSchema = z.object({
  recommendations: z.array(z.object({ id: z.string(), reason: z.string().trim().min(1).max(200) })).max(8)
});
export type FrontierSuggestion = z.infer<typeof recommendationSchema>['recommendations'][number];
export type FrontierInsight = { source: 'model' | 'source'; rows: FrontierReadingRow[] }
  | { source: 'model' | 'source'; text: string }
  | { source: 'model' | 'source'; recommendations: FrontierSuggestion[] };

export interface FrontierRecommendation {
  paper: FrontierPaper;
  matched: FrontierTopic[];
  fromHistory: FrontierTopic[];
  tracked: boolean;
  score: number;
}

export function rankFrontier(papers: readonly FrontierPaper[], topics: readonly FrontierTopic[], reads: Partial<Record<FrontierTopic, number>>, trackedPapers: ReadonlySet<string>) {
  return papers.map((paper): FrontierRecommendation => {
    const matched = paper.topics.filter((tag) => topics.includes(tag));
    const fromHistory = paper.topics.filter((tag) => (reads[tag] ?? 0) > 0);
    const tracked = trackedPapers.has(paper.id);
    const score = matched.length * 8 + fromHistory.reduce((total, tag) => total + Math.min(reads[tag] ?? 0, 5), 0) + (tracked ? 12 : 0);
    return { paper, matched, fromHistory, tracked, score };
  }).sort((a, b) => b.score - a.score || (b.paper.published ?? '').localeCompare(a.paper.published ?? ''));
}

export function filterFrontierConferences<T extends { date: string; topics: readonly FrontierTopic[] }>(
  items: readonly T[], start: string, end: string, topic: FrontierTopic | ''
) {
  return items.filter((item) => (!start || item.date >= start) && (!end || item.date <= end) && (!topic || item.topics.includes(topic)));
}
