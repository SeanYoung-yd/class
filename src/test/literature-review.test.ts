import { describe, expect, it } from 'vitest';
import { HANDOUT_PAGES } from '@/data/handout';
import { mockRequest } from '@/mock/router';
import type { SessionUser } from '@/types/domain';

const cid = 'COURSE-CSI-001';
const session: SessionUser = { name: '教师', userId: 'T-01', account: 'T-01', role: 'teacher', studentId: null, courseIds: [cid], expiresAt: new Date(Date.now() + 60000).toISOString() };
const url = '/courses/' + cid + '/research/literatures/LIT-001';
const call = (method: string, suffix: string, body?: unknown, query = {}) => mockRequest(method, url + suffix, body, query, session) as Promise<any>;

describe('课程讲义阅读工具', () => {
  it('返回可查到的原文段落和实体出现位置', async () => {
    const { data: answer } = await call('POST', '/ask', { question: '保管链应记录哪些环节？' });
    expect(answer.citations.length).toBeGreaterThan(0);
    for (const citation of answer.citations) expect(HANDOUT_PAGES[citation.page - 1].paragraphs[citation.paragraph]).toContain(citation.quote);
    const { data: wordcloud } = await call('GET', '/wordcloud', undefined, { type: 'place' });
    const term = wordcloud.terms.find((entry: { term: string }) => entry.term === '昆明');
    expect(term.count).toBeGreaterThan(0);
    expect(term.locations).toHaveLength(term.count);
    for (const hit of term.locations) expect(HANDOUT_PAGES[hit.page - 1].paragraphs[hit.paragraph].slice(hit.offset)).toMatch(/^昆明/);
  });

  it('章节摘要、Markdown 和筛选试题使用一致的页码和原文', async () => {
    const { data: digest } = await call('GET', '/summary');
    expect(digest.summaries).toHaveLength(HANDOUT_PAGES.length);
    const chapter = digest.summaries[6];
    expect(digest.markdown).toContain('## ' + chapter.chapter);
    expect(digest.markdown).toContain('第 ' + chapter.page + ' 页');
    const { data: quizzes } = await call('GET', '/quizzes', undefined, { chapter: chapter.chapter });
    expect(quizzes.items).toHaveLength(2);
    for (const quiz of quizzes.items) {
      expect(quiz.chapter).toBe(chapter.chapter);
      expect(quiz.page).toBe(chapter.page);
      expect(quiz.answer).toBe(HANDOUT_PAGES[quiz.page - 1].paragraphs[quiz.paragraph]);
    }
  });
});
