import type { DB } from '@/types/domain';
import type { TaskResourceEntry, TaskResourceKind, TaskResourcePage, TaskResourceRef } from '@/domain/taskResources';

export function taskResourceCatalog(db: DB, courseIds: string[]): TaskResourceEntry[] {
  const courses = new Map(db.courses.filter(({ id }) => courseIds.includes(id)).map(({ id, name }) => [id, name]));
  function entries(kind: TaskResourceKind, source: { id: string; courseId: string; name: string }[]) {
    return source.flatMap(({ id, courseId, name }) => {
      const courseName = courses.get(courseId);
      return courseName ? [{ kind, id, courseId, name, courseName }] : [];
    });
  }
  return [
    ...entries('knowledge', db.documents),
    ...entries('slides', [...db.decks, ...db.pptxDecks]),
    ...entries('document', db.mediaDocs.filter(({ status }) => status === 'published')),
    ...entries('video', db.videoAssets.filter(({ file, bundledUrl }) => file || bundledUrl))
  ];
}

export function taskResourcePages(db: DB, ref: TaskResourceRef, student: boolean): TaskResourcePage[] {
  const matches = (item: { id: string; courseId: string }) => item.id === ref.id && item.courseId === ref.courseId;
  if (ref.kind === 'knowledge') {
    return db.documents.find(matches)?.chunks.map(({ title, content }) => ({ title, text: content })) ?? [];
  }
  if (ref.kind === 'slides') {
    const pptx = db.pptxDecks.find(matches);
    if (pptx) return pptx.slides.map(({ title, blocks }) => ({
      title,
      text: blocks.map((block) => block.text ?? block.rows?.map((row) => row.join(' ｜ ')).join('\n') ?? block.alt ?? '').filter(Boolean).join('\n')
    }));
    const deck = db.decks.find(matches);
    if (!deck) return [];
    return deck.pages.filter(({ pageNo }) => !student || (pageNo >= deck.startPage && pageNo <= deck.endPage))
      .map(({ title, body }) => ({ title, text: body.join('\n') }));
  }
  return [];
}
