/// <reference lib="es2022.intl" />

import type { Literature, LiteraturePage } from '@/types/domain';
import { chapterTitle } from './literatureTools';

export type LiteratureEvidence = { page: number; quote: string } & (
  | { kind: 'paragraph'; paragraph: number }
  | { kind: 'figure'; title: string }
);

export interface LiteratureConceptMap {
  title: string;
  chapters: {
    page: number;
    title: string;
    concepts: { label: string; evidence: LiteratureEvidence }[];
    relations: { from: string; to: string; kind: '原文同句' | '图示顺序'; evidence: LiteratureEvidence }[];
  }[];
}

const stopWords = new Set(
  '本章 课程 讲义 进行 可以 应当 必须 应该 采用 根据 通过 避免 保证 包括 记录 要求 情况 相关 以及 明确 重点 主要 等等 内容 步骤 方式 容易 相应 同时 should must with from into about focus based which where have that their then immediately'.split(' ')
);

function keywords(text: string, segmenter?: Intl.Segmenter) {
  const words = segmenter ? Array.from(segmenter.segment(text), ({ segment, isWordLike }) => isWordLike ? segment : '')
    : (text.match(/[a-z]{4,}|\p{Script=Han}{2,}/giu) ?? []);
  return words.filter((word) => /^(?:\p{Script=Han}{2,10}|[a-z]{4,})$/iu.test(word) && !stopWords.has(word.toLowerCase()));
}

function chapterConcepts(page: LiteraturePage, segmenter?: Intl.Segmenter): LiteratureConceptMap['chapters'][number] {
  const title = chapterTitle(page);
  const sentences = page.paragraphs.flatMap((text, paragraph) =>
    (text.match(/[^。！？.!?；;]+[。！？.!?；;]*/g) ?? [])
      .map((value): LiteratureEvidence => ({ kind: 'paragraph', page: page.pageNo, paragraph, quote: value.trim() }))
      .filter(({ quote }) => quote)
  );
  const ranks = new Map<string, { label: string; weight: number; evidence: LiteratureEvidence }>();
  function add(label: string, weight: number, evidence: LiteratureEvidence) {
    const key = label.toLowerCase();
    const current = ranks.get(key);
    ranks.set(key, current ? { ...current, weight: current.weight + weight } : { label, weight, evidence });
  }

  const figure = page.figure;
  const figureLabels = figure?.steps ?? figure?.data?.map(({ label }) => label) ?? figure?.rows?.map(([label]) => label) ?? [];
  if (figure) {
    for (const label of new Set(figureLabels)) {
      add(label, 5, { kind: 'figure', page: page.pageNo, title: figure.title, quote: label });
    }
  }
  const titlePhrases = title.split(/[：:，、；\s与和及的]/u)
    .filter((phrase) => /^\p{Script=Han}{2,10}$/u.test(phrase) && !stopWords.has(phrase));
  const titleWords = new Set([...keywords(title, segmenter), ...titlePhrases].map((item) => item.toLowerCase()));
  const preferredLabels = new Set([...figureLabels, ...titlePhrases]);
  const wordsBySentence = sentences.map((evidence) => {
    const matches = [...preferredLabels].filter((label) => evidence.quote.includes(label));
    const segments = keywords(evidence.quote, segmenter)
      .filter((word) => !matches.some((label) => label !== word && label.includes(word)));
    const words = new Map([...matches, ...segments].map((word) => [word.toLowerCase(), word]));
    for (const [key, label] of words) add(label, titleWords.has(key) ? 4 : 1, evidence);
    return { words, evidence };
  });
  const concepts = [...ranks.values()]
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 10)
    .map(({ label, evidence }) => ({ label, evidence }));
  const relations: LiteratureConceptMap['chapters'][number]['relations'] = [];
  const related = new Set<string>();
  if (figure?.kind === 'flow') {
    const steps = figure.steps ?? [];
    for (let index = 1; index < steps.length; index += 1) {
      const from = steps[index - 1];
      const to = steps[index];
      relations.push({ from, to, kind: '图示顺序', evidence: { kind: 'figure', page: page.pageNo, title: figure.title, quote: from + ' → ' + to } });
    }
  }
  for (const { words, evidence } of wordsBySentence) {
    const [from, to] = concepts.filter(({ label }) => words.has(label.toLowerCase())).map(({ label }) => label);
    if (!from || !to) continue;
    const key = JSON.stringify([from, to].sort());
    if (related.has(key)) continue;
    related.add(key);
    relations.push({ from, to, kind: '原文同句', evidence });
    if (related.size === 4) break;
  }
  return { page: page.pageNo, title, concepts, relations };
}

export function extractLiteratureConcepts(literature: Literature, page?: number): LiteratureConceptMap {
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(literature.language, { granularity: 'word' }) : undefined;
  return {
    title: literature.title,
    chapters: literature.pages.filter((chapter) => page === undefined || chapter.pageNo === page)
      .map((chapter) => chapterConcepts(chapter, segmenter))
  };
}

export function literatureConceptMarkdown(map: LiteratureConceptMap) {
  return ['# ' + map.title, ...map.chapters.map((chapter) => [
    '## ' + chapter.title,
    '> 第 ' + chapter.page + ' 页',
    ...chapter.concepts.map(({ label, evidence }) => '- ' + label + '（' + literatureEvidenceLabel(evidence) + '）'),
    ...chapter.relations.map(({ from, to, kind, evidence }) =>
      '- ' + from + ' ' + kind + ' ' + to + '（' + literatureEvidenceLabel(evidence) + '）\n  > ' + evidence.quote)
  ].join('\n\n'))].join('\n\n');
}

export function literatureEvidenceLabel(evidence: LiteratureEvidence) {
  const page = '第 ' + evidence.page + ' 页';
  return evidence.kind === 'paragraph' ? page + '第 ' + (evidence.paragraph + 1) + ' 段' : page + '图示《' + evidence.title + '》';
}
