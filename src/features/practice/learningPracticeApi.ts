import { request } from '@/api/client';
import type { Ladder, PracticeConfig, PracticeRole, PracticeRun, Question, WorkFile } from '@/domain/learningPractice';

export type CompletedReport = { studentId: string; name: string; run: PracticeRun };
export type PracticeView = {
  config: PracticeConfig | null;
  revision: number;
  courseName: string;
  run?: PracticeRun;
  reports?: CompletedReport[];
};
export type PracticeSources = {
  documents: { id: string; name: string }[];
  questions: { id: string; name: string; type: string }[];
  roles: PracticeRole[];
};
export type PracticeRequest = ReturnType<typeof practiceApi>;

export function practiceApi(cid: string, point: string) {
  const path = '/courses/' + encodeURIComponent(cid) + '/taskpoints/' + encodeURIComponent(point) + '/learning-practice';
  const stamp = (run: PracticeRun) => ({ revision: run.revision, version: run.version, node: run.current });
  const options = { timeoutMs: 95_000 };
  return {
    read: () => request<PracticeView>('GET', path),
    save: (revision: number, config: PracticeConfig) => request<PracticeView>('PUT', path, { revision, config }),
    courseRoles: () => request<PracticeRole[]>('GET', path + '/course-roles'),
    saveCourseRoles: (roles: PracticeRole[]) => request<PracticeRole[]>('PUT', path + '/course-roles', { roles }),
    sources: () => request<PracticeSources>('GET', path + '/sources'),
    questions: (data: { config: Ladder; excerpt?: string; fileName?: string; documentId?: string; questionIds?: string[] }) =>
      request<{ questions: Question[]; label: string; origin: 'bank' | 'model' | 'extract' | 'preset' }>('POST', path + '/questions', data, options),
    answer: (run: PracticeRun, response: string, file?: WorkFile) => request<PracticeView>('POST', path + '/answer', { ...stamp(run), response, file }, options),
    dialogue: (run: PracticeRun, response: string) => request<PracticeView>('POST', path + '/dialogue', { ...stamp(run), response }, options),
    assist: (run: PracticeRun, mode: 'hint' | 'rewrite' | 'continue', text: string) =>
      request<{ text: string; source: 'model' | 'rules' }>('POST', path + '/assist', { ...stamp(run), mode, text }, options),
    restart: (run: PracticeRun) => request<PracticeView>('POST', path + '/restart', stamp(run)),
  };
}
