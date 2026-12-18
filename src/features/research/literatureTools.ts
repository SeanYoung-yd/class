import type { Literature } from '@/types/domain';

export interface Passage { title: string; text: string; page?: number; id?: string }
export interface ExternalReference { title: string; content?: string; url?: string; meta: string }

export function extractDigest(literature: Literature) {
  return literature.pages.map((page) => ({ chapter: page.title, text: page.summary || page.paragraphs[0] || '', page: page.pageNo })).filter((page) => page.text);
}

export function relevantPassages(question: string, passages: Passage[]) {
  const clean = question.toLowerCase().replace(/研究问题|是什么|有哪些|的关系|请说明|帮我|如何|[\p{P}\s]/gu, '');
  const words = new Set(question.toLowerCase().match(/[a-z]{3,}/g) ?? []);
  for (let index = 0; index < clean.length - 1; index += 1) if (/\p{Script=Han}{2}/u.test(clean.slice(index, index + 2))) words.add(clean.slice(index, index + 2));
  return passages.map((passage) => {
    const body = `${passage.title} ${passage.text}`.toLowerCase();
    let score = 0;
    for (const word of words) if (body.includes(word)) score += word.length;
    return { ...passage, score };
  }).filter((passage) => passage.score > 0).sort((a, b) => b.score - a.score).slice(0, 5);
}

export function literaturePassages(literature: Literature) {
  return literature.pages.flatMap((page) => page.paragraphs.map((text) => ({ title: `${literature.title} · ${page.title}`, page: page.pageNo, id: literature.id, text })));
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
