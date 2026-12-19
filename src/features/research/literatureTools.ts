import type { Literature, LiteraturePage } from '@/types/domain';

export interface Passage { title: string; text: string; page?: number; id?: string; paragraph?: number; chapter?: string }
export interface ExternalReference { title: string; content?: string; url?: string; meta: string }

export function extractDigest(literature: Literature) {
  return literature.pages.map((page) => ({ chapter: chapterTitle(page), text: page.summary || page.paragraphs[0] || '', page: page.pageNo })).filter((page) => page.text);
}

export function relevantPassages(question: string, passages: Passage[]) {
  const clean = question.toLowerCase().replace(/研究问题|是什么|有哪些|的关系|请说明|帮我|如何|[\p{P}\s]/gu, '');
  const words = new Set(question.toLowerCase().match(/[a-z]{3,}/g) ?? []);
  for (let index = 0; index < clean.length - 1; index += 1) if (/\p{Script=Han}{2}/u.test(clean.slice(index, index + 2))) words.add(clean.slice(index, index + 2));
  return passages.map((passage) => {
    const body = `${passage.chapter ?? passage.title} ${passage.text}`.toLowerCase();
    let score = 0;
    for (const word of words) if (body.includes(word)) score += word.length;
    return { ...passage, score };
  }).filter((passage) => passage.score > 0).sort((a, b) => b.score - a.score).slice(0, 5);
}

export function literaturePassages(literature: Literature) {
  return literature.pages.flatMap((page) => page.paragraphs.map((text, paragraph) => ({ title: `${literature.title} · ${page.title}`, chapter: chapterTitle(page), page: page.pageNo, id: literature.id, text, paragraph })));
}

export function parseReferences(text: string): ExternalReference[] {
  const ris = text.split(/(?=^TY\s{2}-\s)/m).flatMap((record) => {
    const title = record.match(/^(?:TI|T1)\s{2}-\s*(.+)$/m)?.[1]?.trim();
    if (!title) return [];
    const authors = [...record.matchAll(/^AU\s{2}-\s*(.+)$/gm)].map((match) => match[1].trim());
    const year = record.match(/^(?:PY|Y1)\s{2}-\s*(\d{4})/m)?.[1];
    return [{ title, meta: [...authors, year].filter(Boolean).join(' · ') || 'RIS', url: safeUrl(record.match(/^UR\s{2}-\s*(.+)$/m)?.[1]) }];
  });
  if (ris.length) return ris;
  return text.split(/(?=^\s*@\w+\s*\{)/m).flatMap((record) => {
    const field = (name: string) => record.match(new RegExp(`\\b${name}\\s*=\\s*(?:\\{([^}]*)\\}|"([^"]*)")`, 'i'))?.slice(1).find(Boolean)?.trim();
    const title = field('title');
    return title ? [{ title, meta: [field('author'), field('year')].filter(Boolean).join(' · ') || 'BibTeX', url: safeUrl(field('url')) }] : [];
  });
}

export function safeUrl(value?: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return /^(https?):$/.test(url.protocol) && !url.username && !url.password ? url.href : undefined;
  } catch { return undefined; }
}
export const entityKinds = { person: '人物', org: '机构', place: '地名' } as const;
export type EntityKind = keyof typeof entityKinds;

const entityTerms: Record<EntityKind, string[]> = {
  person: ['先期到达现场的民警', '见证人', '被访问人', '讯问人', '侦查员', '发现人', '被害人', '报案人', '犯罪嫌疑人'],
  org: ['云南警官学院', '公安机关', '人民检察院', '人民法院'],
  place: ['昆明', '玉溪']
};

export function chapterTitle(page: LiteraturePage) {
  return page.title.replace(/^\d+\.\s*/, '');
}

export function foundTerms(literature: Literature) {
  return (Object.keys(entityTerms) as EntityKind[]).flatMap((type) => entityTerms[type].map((term) => {
    const locations = literature.pages.flatMap((page) => page.paragraphs.flatMap((paragraph, index) => {
      const offsets: number[] = [];
      for (let at = paragraph.indexOf(term); at >= 0; at = paragraph.indexOf(term, at + term.length)) offsets.push(at);
      return offsets.map((offset) => ({ page: page.pageNo, paragraph: index, offset, text: paragraph }));
    }));
    return { type, term, locations, count: locations.length, pages: [...new Set(locations.map(({ page }) => page))], context: locations[0]?.text ?? '' };
  })).filter((entity) => entity.count).sort((a, b) => b.count - a.count);
}

export type LiteratureEntity = ReturnType<typeof foundTerms>[number];

export function chapterMarkdown(title: string, chapters: ReturnType<typeof extractDigest>) {
  return ['# ' + title, ...chapters.map((chapter) => '## ' + chapter.chapter + '\n\n' + chapter.text + '\n\n> 第 ' + chapter.page + ' 页')].join('\n\n');
}

export function chapterQuizzes(literature: Literature) {
  return literature.pages.flatMap((page) => {
    const chapter = chapterTitle(page);
    const zh = literature.language === 'zh';
    return page.paragraphs.map((answer, index) => ({
      id: literature.id + '-' + page.pageNo + '-' + index,
      chapter,
      type: '简答题',
      stem: index === 0
        ? (zh ? '结合原文，概括“' + chapter + '”的主要内容及要求。' : 'Summarize the main points in ‘' + chapter + '’.')
        : (zh ? '“' + chapter + '”还提出了哪些具体要求？结合本章第 ' + (index + 1) + ' 段说明。' : 'Explain the additional considerations in paragraph ' + (index + 1) + ' of ‘' + chapter + '’.'),
      options: [],
      answer,
      page: page.pageNo,
      paragraph: index
    }));
  });
}
