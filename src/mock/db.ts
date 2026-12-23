import type { AnswerSheet, DB, ProctorEvent } from '@/types/domain';
import { createSeed } from '@/data/seed';
import { appendAudit, applyOverrides, buildDb, readStore, resetStore, writeStore, type DemoStore } from './persistence';
import { broadcast } from './events';

let current: DB = buildDb();
let version = 1;

export function getDb(): DB { return current; }
export function getVersion() { return version; }
export type CollectionKey = Exclude<keyof DB, 'meta' | 'notificationsRead'>;

function store(): DemoStore { return readStore(); }
function persist(store: DemoStore, examWrite = false) { writeStore(store, examWrite); }

export function reloadDb() {
  current = buildDb();
  version += 1;
}
export function patchItem<K extends CollectionKey>(coll: K, id: string, patch: Record<string, unknown>, audit?: { actor: string; action: string; detail?: string }) {
  const arr = current[coll] as unknown as any[];
  const idx = arr.findIndex((x) => x.id === id || x.code === id);
  if (idx < 0) throw new Error(`NOT_FOUND:${String(coll)}/${id}`);
  const next = { ...arr[idx], ...patch };
  const s = store();
  s.overrides.entities[`${String(coll)}/${id}`] = next;
  if (audit) appendAudit(s, { actor: audit.actor, action: audit.action, target: `${String(coll)}/${id}`, detail: audit.detail ?? '' });
  persist(s, coll === 'exams' || coll === 'papers' || coll === 'answerSheets');
  arr[idx] = next;
  version += 1;
  broadcast({ type: 'entity.updated', entity: String(coll), id });
  return next;
}
export function createItem<K extends CollectionKey, T extends { id: string }>(coll: K, item: T, audit?: { actor: string; action: string; detail?: string }) {
  const arr = current[coll] as unknown as any[];
  const s = store();
  s.overrides.created[String(coll)] = [...(s.overrides.created[String(coll)] ?? []), item];
  if (audit) appendAudit(s, { actor: audit.actor, action: audit.action, target: `${String(coll)}/${item.id}`, detail: audit.detail ?? '' });
  persist(s, coll === 'exams' || coll === 'papers' || coll === 'answerSheets');
  arr.push(item);
  version += 1;
  broadcast({ type: 'entity.created', entity: String(coll), id: item.id });
  return item;
}
export function createItems<K extends CollectionKey, T extends { id: string }>(coll: K, items: T[], audit: { actor: string; action: string; detail: string }) {
  const collName = String(coll);
  const s = store();
  s.overrides.created[collName] = [...(s.overrides.created[collName] ?? []), ...items];
  appendAudit(s, { ...audit, target: collName });
  persist(s, coll === 'papers');
  (current[coll] as unknown as T[]).push(...items);
  version += 1;
  broadcast({ type: 'collection.updated', entity: collName });
}
export function recordExamProgress(event: ProctorEvent, change: { examAttempts: NonNullable<DB['meta']['examAttempts']> } | { sheet: AnswerSheet }) {
  const s = store();
  const created = s.overrides.created;
  if ('sheet' in change) created.answerSheets = [...(created.answerSheets ?? []), change.sheet];
  else s.overrides.meta = { ...s.overrides.meta, ...change };
  created.proctorEvents = [...(created.proctorEvents ?? []), event];
  persist(s, true);
  if ('sheet' in change) current.answerSheets.push(change.sheet);
  else Object.assign(current.meta, change);
  current.proctorEvents.push(event);
  version += 1;
  broadcast({ type: 'entity.created', entity: 'proctorEvents', id: event.id });
}
export function deleteItem<K extends CollectionKey>(coll: K, id: string, audit?: { actor: string; action: string; detail?: string }) {
  const arr = current[coll] as unknown as any[];
  const idx = arr.findIndex((x) => x.id === id || x.code === id);
  if (idx < 0) return;
  arr.splice(idx, 1);
  const s = store();
  const key = String(coll);
  s.overrides.created[key] = (s.overrides.created[key] ?? []).filter((item) => (item as { id: string }).id !== id);
  delete s.overrides.entities[`${key}/${id}`];
  s.overrides.deleted[String(coll)] = [...(s.overrides.deleted[String(coll)] ?? []), id];
  if (audit) appendAudit(s, { actor: audit.actor, action: audit.action, target: `${String(coll)}/${id}`, detail: audit.detail ?? '' });
  persist(s);
  version += 1;
  broadcast({ type: 'entity.deleted', entity: String(coll), id });
}
export function replaceCollection<K extends CollectionKey>(coll: K, items: { id: string }[], audit?: { actor: string; action: string; detail?: string }) {
  const arr = current[coll] as unknown as any[];
  const oldIds = arr.map((x) => x.id);
  arr.splice(0, arr.length, ...items);
  const s = store();
  s.overrides.deleted[String(coll)] = [...new Set([...(s.overrides.deleted[String(coll)] ?? []), ...oldIds])];
  s.overrides.created[String(coll)] = items as unknown[];
  for (const key of Object.keys(s.overrides.entities)) {
    if (key.startsWith(`${String(coll)}/`)) delete s.overrides.entities[key];
  }
  if (audit) appendAudit(s, { actor: audit.actor, action: audit.action, target: String(coll), detail: audit.detail ?? '' });
  persist(s);
  version += 1;
  broadcast({ type: 'collection.updated', entity: String(coll) });
}
export function patchMeta(patch: Record<string, unknown>) {
  const s = store();
  s.overrides.meta = { ...(s.overrides.meta ?? {}), ...patch };
  persist(s, Object.prototype.hasOwnProperty.call(patch, 'examAttempts'));
  Object.assign(current.meta, patch);
  version += 1;
  broadcast({ type: 'meta.updated' });
}
export function addAudit(actor: string, action: string, target: string, detail = '') {
  const s = store(); appendAudit(s, { actor, action, target, detail }); persist(s);
}
export function getAudit() { return readStore().audit; }
export function resetAll() {
  resetStore();
  current = createSeed();
  version += 1;
  broadcast({ type: 'data.reset' });
  return current;
}
const COURSE_COLLECTIONS = new Set<string>([
  'courses', 'chapters', 'kps', 'kpRelations', 'graphs', 'problems',
  'jobGroups', 'jobs', 'projects', 'tasks', 'taskPoints', 'taskGroups', 'gates', 'tiers',
  'resources', 'videoAssets', 'assetSpecs', 'documents', 'decks', 'pptxDecks', 'mediaDocs',
  'models', 'practiceAssets', 'questions', 'boards', 'enrollmentCampaigns',
  'publicItems', 'chains', 'deliverables', 'literatures'
]);
const COURSE_META = new Set([
  'designWorkspace', 'taskPublishing', 'resourceMetadata', 'kbLibraries', 'kbSettings',
  'kbSync', 'portals', 'attendancePolicy', 'dedupSources', 'mediaMetadata', 'courseEditors', 'learningPractices', 'learningPracticeCourseRoles'
]);

export function resetLearningData() {
  const source = readStore().overrides;
  const next = readStore();
  next.audit = [];
  next.overrides = {
    entities: Object.fromEntries(Object.entries(source.entities).filter(([key]) => COURSE_COLLECTIONS.has(key.split('/')[0]))),
    created: Object.fromEntries(Object.entries(source.created).filter(([key]) => COURSE_COLLECTIONS.has(key))),
    deleted: Object.fromEntries(Object.entries(source.deleted).filter(([key]) => COURSE_COLLECTIONS.has(key))),
    meta: Object.fromEntries(Object.entries(source.meta ?? {}).filter(([key]) => COURSE_META.has(key)))
  };
  writeStore(next);
  current = applyOverrides(createSeed(), next);
  version += 1;
  broadcast({ type: 'data.reset' });
  return current;
}
export function counts() {
  const db = current;
  return {
    kps: db.kps.length, nodes: db.graphs[0]?.nodes.length ?? 0, edges: db.graphs[0]?.edges.length ?? 0,
    projects: db.projects.length, tasks: db.tasks.length, taskPoints: db.taskPoints.length,
    gatePoints: db.taskPoints.filter((t) => t.gateGroupIds.length > 0).length, groups: db.taskGroups.length,
    tiers: db.tiers.length, chunks: db.documents.reduce((s, d) => s + d.chunks.length, 0), public: db.publicItems.length,
    models: db.models.length, assets: db.practiceAssets.length, questions: db.questions.length, students: db.students.length,
    warnings: db.warnings.length, literatures: db.literatures.length, chains: db.chains.length, boards: db.boards.length,
    pathBoards: db.boards.filter((b) => b.pathOrder != null).length, records: db.records.length, scores: db.scores.length,
    seeds: db.students.length, submitted: db.progress.filter((p) => p.status === 'completed').length
  };
}
export function applyExternal(store: DemoStore) {
  current = applyOverrides(createSeed(), store);
  version += 1;
}
